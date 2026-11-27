from __future__ import annotations

import json
import time as time_module
from datetime import datetime, timedelta, timezone

import pytest
import serial

from app.config import SerialConfig
from app.models import SensorReading
from app.serial_reader import SerialReader, derive_trend

BASE_CONFIG = SerialConfig(
    port="COM12",
    baudrate=115200,
    read_timeout_seconds=0.01,
    reconnect_delay_seconds=0.01,
    stale_after_seconds=1.0,
    warmup_seconds=30.0,
)

VALID_LINE = json.dumps(
    {
        "device_id": "airsense-01",
        "mq135_adc": 195,
        "temperature_c": 25.4,
        "humidity_pct": 48.2,
    }
).encode()


class FakeSerial:
    def __init__(
        self,
        lines: list[bytes] | None = None,
        *,
        raises: Exception | None = None,
        opens: bool = True,
    ) -> None:
        self.is_open = opens
        self.lines = list(lines or [])
        self.raises = raises
        self.closed = False

    def readline(self) -> bytes:
        if self.raises is not None:
            error = self.raises
            self.raises = None
            self.is_open = False
            raise error
        if self.lines:
            return self.lines.pop(0)
        return b""

    def close(self) -> None:
        self.is_open = False
        self.closed = True


class FakeFactory:
    def __init__(self, ports: list[FakeSerial]) -> None:
        self.ports = ports
        self.calls = 0

    def __call__(self, **kwargs: object) -> FakeSerial:
        index = min(self.calls, len(self.ports) - 1)
        self.calls += 1
        return self.ports[index]


def wait_until(predicate, timeout: float = 2.0) -> None:
    deadline = time_module.monotonic() + timeout
    while time_module.monotonic() < deadline:
        if predicate():
            return
        time_module.sleep(0.002)
    raise AssertionError("condition not met before timeout")


def make_reader(
    lines: list[bytes] | None = None,
    *,
    config: SerialConfig = BASE_CONFIG,
    clock=None,
    factory: FakeFactory | None = None,
):
    emitted: list[SensorReading] = []
    port = FakeSerial(lines)
    fake_factory = factory or FakeFactory([port])
    reader = SerialReader(
        config,
        emitted.append,
        serial_factory=fake_factory,
        clock=clock,
        sleep=lambda _: time_module.sleep(0.001),
    )
    return reader, fake_factory, emitted


def test_valid_reading_from_all_sensors() -> None:
    reader, factory, emitted = make_reader([VALID_LINE + b"\n"])
    reader.start()
    try:
        wait_until(lambda: len(emitted) == 1)
    finally:
        reader.stop()

    reading = emitted[0]
    assert reading.mq135 == 195
    assert reading.temperature == 25.4
    assert reading.humidity == 48.2
    assert reading.timestamp.endswith("Z")
    assert reading.connectionStatus == "CONNECTED"
    assert reading.sensorState == "WARMING_UP"
    assert all(trend == "STABLE" for trend in reading.trends.model_dump().values())
    assert factory.calls == 1


def test_mq135_valid_with_null_dht11() -> None:
    line = json.dumps(
        {"mq135_adc": 300, "temperature_c": None, "humidity_pct": None}
    ).encode()
    reader, _, emitted = make_reader([line + b"\n"])
    reader.start()
    try:
        wait_until(lambda: len(emitted) == 1)
    finally:
        reader.stop()

    reading = emitted[0]
    assert reading.mq135 == 300
    assert reading.temperature is None
    assert reading.humidity is None


def test_last_valid_dht11_value_is_retained() -> None:
    null_line = json.dumps(
        {"mq135_adc": 310, "temperature_c": None, "humidity_pct": None}
    ).encode()
    reader, _, emitted = make_reader([VALID_LINE + b"\n", null_line + b"\n"])
    reader.start()
    try:
        wait_until(lambda: len(emitted) == 2)
    finally:
        reader.stop()

    assert emitted[1].mq135 == 310
    assert emitted[1].temperature == 25.4
    assert emitted[1].humidity == 48.2


def test_null_never_becomes_zero() -> None:
    line = json.dumps({"mq135_adc": 100, "temperature_c": 0, "humidity_pct": 0}).encode()
    reader, _, emitted = make_reader([line + b"\n"])
    reader.start()
    try:
        wait_until(lambda: len(emitted) == 1)
    finally:
        reader.stop()

    assert emitted[0].temperature == 0.0
    assert emitted[0].humidity == 0.0
    null_reader, _, null_emitted = make_reader(
        [json.dumps({"mq135_adc": 101, "temperature_c": None}).encode() + b"\n"]
    )
    null_reader.start()
    try:
        wait_until(lambda: len(null_emitted) == 1)
    finally:
        null_reader.stop()
    assert null_emitted[0].temperature is None


def test_out_of_range_dht11_is_unavailable_not_zero() -> None:
    line = json.dumps(
        {"mq135_adc": 200, "temperature_c": 999, "humidity_pct": -5}
    ).encode()
    reader, _, emitted = make_reader([line + b"\n"])
    reader.start()
    try:
        wait_until(lambda: len(emitted) == 1)
    finally:
        reader.stop()

    assert emitted[0].mq135 == 200
    assert emitted[0].temperature is None
    assert emitted[0].humidity is None


def test_malformed_json_is_discarded() -> None:
    reader, _, emitted = make_reader([b"{not json}\n", VALID_LINE + b"\n"])
    reader.start()
    try:
        wait_until(lambda: len(emitted) == 1)
    finally:
        reader.stop()

    assert len(emitted) == 1
    assert emitted[0].mq135 == 195


def test_missing_required_field_discards_message() -> None:
    missing = json.dumps({"temperature_c": 22.0, "humidity_pct": 50.0}).encode()
    invalid_adc = json.dumps({"mq135_adc": 2000}).encode()
    reader, _, emitted = make_reader(
        [missing + b"\n", invalid_adc + b"\n", VALID_LINE + b"\n"]
    )
    reader.start()
    try:
        wait_until(lambda: len(emitted) == 1)
    finally:
        reader.stop()

    assert len(emitted) == 1
    assert emitted[0].mq135 == 195


def test_partial_line_is_buffered_until_newline() -> None:
    split_at = VALID_LINE.rfind(b"}")
    reader, _, emitted = make_reader([VALID_LINE[:split_at], VALID_LINE[split_at:] + b"\n"])
    reader.start()
    try:
        wait_until(lambda: len(emitted) == 1)
    finally:
        reader.stop()

    assert emitted[0].mq135 == 195


def test_disconnect_and_reconnect() -> None:
    broken = FakeSerial([], raises=serial.SerialException("port removed"))
    healthy = FakeSerial([VALID_LINE + b"\n"])
    factory = FakeFactory([broken, healthy])
    reader, _, emitted = make_reader(factory=factory)
    reader.start()
    try:
        wait_until(lambda: len(emitted) == 1 and factory.calls == 2)
    finally:
        reader.stop()

    assert broken.closed is True
    assert factory.calls == 2
    assert emitted[0].mq135 == 195


def test_no_readings_emitted_while_disconnected() -> None:
    factory = FakeFactory([FakeSerial([]), FakeSerial([])])
    reader, _, emitted = make_reader(factory=factory)
    reader.start()
    try:
        time_module.sleep(0.05)
        state, serial_open, last_timestamp, stale = reader.get_status()
    finally:
        reader.stop()

    assert emitted == []
    assert state == "awaiting_data"
    assert serial_open is True
    assert last_timestamp is None
    assert stale is False


def test_stale_data_is_distinct_from_disconnection() -> None:
    now = [datetime(2026, 1, 1, 12, 0, 0, tzinfo=timezone.utc)]
    clock = lambda: now[0]
    reader, factory, emitted = make_reader([VALID_LINE + b"\n"], clock=clock)
    reader.start()
    try:
        wait_until(lambda: len(emitted) == 1)
        state, serial_open, last_timestamp, stale = reader.get_status()
        assert state == "connected"
        assert serial_open is True
        assert stale is False
        now[0] += timedelta(seconds=2)
        state, serial_open, last_timestamp, stale = reader.get_status()
        assert state == "connected"
        assert serial_open is True
        assert stale is True
        assert last_timestamp is not None
    finally:
        reader.stop()
    assert factory.calls == 1


def test_shutdown_closes_port_and_thread() -> None:
    reader, factory, _ = make_reader([VALID_LINE + b"\n"])
    reader.start()
    wait_until(lambda: factory.calls == 1)
    port = factory.ports[0]
    reader.stop()
    assert port.closed is True
    assert reader.thread_alive is False
    assert reader.is_running is False
    assert factory.calls == 1


def test_derive_trend_matches_existing_logic() -> None:
    from collections import deque

    assert derive_trend(deque([1.0, 2.0], maxlen=6), 0.3) == "STABLE"
    assert derive_trend(deque([1, 1, 1, 2, 3, 4], maxlen=6), 0.5) == "INCREASING"
    assert derive_trend(deque([4, 3, 2, 1, 1, 1], maxlen=6), 0.5) == "DECREASING"


def test_mq135_adc_is_validated_independently() -> None:
    missing_dht = json.dumps({"mq135_adc": 500}).encode()
    reader, _, emitted = make_reader([missing_dht + b"\n"])
    reader.start()
    try:
        wait_until(lambda: len(emitted) == 1)
    finally:
        reader.stop()
    assert emitted[0].mq135 == 500
    assert emitted[0].temperature is None
    assert emitted[0].humidity is None


def test_reader_is_idempotent_on_repeated_start() -> None:
    reader, factory, _ = make_reader([VALID_LINE + b"\n"])
    reader.start()
    reader.start()
    time_module.sleep(0.02)
    reader.stop()
    assert factory.calls == 1


@pytest.mark.parametrize("invalid", [b"[]\n", b"null\n", b'"text"\n'])
def test_non_object_json_is_discarded(invalid: bytes) -> None:
    reader, _, emitted = make_reader([invalid, VALID_LINE + b"\n"])
    reader.start()
    try:
        wait_until(lambda: len(emitted) == 1)
    finally:
        reader.stop()
    assert len(emitted) == 1
