from __future__ import annotations

import json
import math
import threading
import time
from collections import deque
from datetime import datetime, timezone
from typing import Callable, Protocol

import serial
from pydantic import ValidationError

from .config import SerialConfig
from .models import ArduinoMessage, ArduinoState, SensorReading, Trends

OnReading = Callable[[SensorReading], None]
Clock = Callable[[], datetime]
SerialFactory = Callable[..., "SerialPort"]


class SerialPort(Protocol):
    is_open: bool

    def readline(self) -> bytes: ...

    def close(self) -> None: ...


TREND_WINDOW = 6
TREND_THRESHOLDS = {"mq135": 15.0, "temperature": 0.3, "humidity": 0.5}
TEMPERATURE_RANGE = (-40.0, 100.0)
HUMIDITY_RANGE = (0.0, 100.0)


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def iso_utc(instant: datetime) -> str:
    return instant.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def derive_trend(history: deque[float], threshold: float) -> str:
    if len(history) < TREND_WINDOW:
        return "STABLE"
    samples = list(history)
    recent = samples[-3:]
    previous = samples[-TREND_WINDOW:-3]
    delta = sum(recent) / 3 - sum(previous) / 3
    if delta > threshold:
        return "INCREASING"
    if delta < -threshold:
        return "DECREASING"
    return "STABLE"


class SerialReader:
    def __init__(
        self,
        config: SerialConfig,
        on_reading: OnReading,
        *,
        serial_factory: SerialFactory | None = None,
        clock: Clock | None = None,
        sleep: Callable[[float], None] | None = None,
    ) -> None:
        self._config = config
        self._on_reading = on_reading
        self._serial_factory: SerialFactory = serial_factory or serial.Serial
        self._clock = clock or utc_now
        self._sleep = sleep or time.sleep
        self._serial: SerialPort | None = None
        self._thread: threading.Thread | None = None
        self._running = False
        self._lock = threading.RLock()
        self._buffer = ""
        self._latest: SensorReading | None = None
        self._last_valid_at: datetime | None = None
        self._last_temperature: float | None = None
        self._last_humidity: float | None = None
        self._first_reading_at: datetime | None = None
        self._device_id: str | None = None
        self._history: dict[str, deque[float]] = {
            "mq135": deque(maxlen=TREND_WINDOW),
            "temperature": deque(maxlen=TREND_WINDOW),
            "humidity": deque(maxlen=TREND_WINDOW),
        }
        self._state: ArduinoState = "disconnected"

    def start(self) -> None:
        with self._lock:
            if self._running:
                return
            self._running = True
            self._thread = threading.Thread(
                target=self._run, name="airsense-serial-reader", daemon=True
            )
            self._thread.start()

    def stop(self, timeout: float = 3.0) -> None:
        with self._lock:
            if not self._running:
                return
            self._running = False
            thread = self._thread
        self._close_serial()
        if thread is not None:
            thread.join(timeout=timeout)
        with self._lock:
            self._state = "disconnected"
            self._thread = None

    @property
    def is_running(self) -> bool:
        with self._lock:
            return self._running

    @property
    def thread_alive(self) -> bool:
        with self._lock:
            return self._thread is not None and self._thread.is_alive()

    def get_latest(self) -> SensorReading | None:
        with self._lock:
            return self._latest

    def get_device_id(self) -> str | None:
        with self._lock:
            return self._device_id

    def get_status(self) -> tuple[ArduinoState, bool, str | None, bool]:
        with self._lock:
            state = self._state
            serial_open = self._serial is not None and bool(self._serial.is_open)
            last_timestamp = iso_utc(self._last_valid_at) if self._last_valid_at else None
            stale = (
                self._last_valid_at is not None
                and (self._clock() - self._last_valid_at).total_seconds()
                > self._config.stale_after_seconds
            )
            return state, serial_open, last_timestamp, stale

    def _run(self) -> None:
        while self._running:
            try:
                if not self._serial_open():
                    self._connect()
                    if not self._serial_open():
                        self._sleep(self._config.reconnect_delay_seconds)
                        continue
                chunk = self._serial.readline()
                if chunk:
                    self._consume(chunk)
                else:
                    self._sleep(0.01)
            except (serial.SerialException, OSError):
                self._handle_serial_error()
                self._sleep(self._config.reconnect_delay_seconds)
            except Exception:
                self._sleep(self._config.reconnect_delay_seconds)

    def _serial_open(self) -> bool:
        with self._lock:
            return self._serial is not None and bool(self._serial.is_open)

    def _connect(self) -> None:
        with self._lock:
            self._state = "reconnecting"
        try:
            port = self._serial_factory(
                port=self._config.port,
                baudrate=self._config.baudrate,
                timeout=self._config.read_timeout_seconds,
            )
        except (serial.SerialException, OSError):
            with self._lock:
                self._state = "disconnected"
            return
        with self._lock:
            self._serial = port
            self._buffer = ""
            self._state = "awaiting_data"

    def _close_serial(self) -> None:
        with self._lock:
            port = self._serial
            self._serial = None
        if port is not None:
            try:
                port.close()
            except (serial.SerialException, OSError):
                pass

    def _handle_serial_error(self) -> None:
        self._close_serial()
        with self._lock:
            self._state = "disconnected"

    def _consume(self, chunk: bytes) -> None:
        text = chunk.decode("utf-8", errors="replace")
        emitted: list[SensorReading] = []
        with self._lock:
            self._buffer += text
            while "\n" in self._buffer:
                raw_line, self._buffer = self._buffer.split("\n", 1)
                line = raw_line.strip()
                if line:
                    reading = self._parse_line(line)
                    if reading is not None:
                        emitted.append(reading)
        for reading in emitted:
            self._on_reading(reading)

    def _optional_number(
        self, value: float | None, bounds: tuple[float, float]
    ) -> float | None:
        if value is None or not math.isfinite(value):
            return None
        low, high = bounds
        if not low <= value <= high:
            return None
        return round(value, 1)

    def _parse_line(self, line: str) -> SensorReading | None:
        try:
            payload = json.loads(line)
        except (json.JSONDecodeError, ValueError):
            return None
        if not isinstance(payload, dict):
            return None
        try:
            message = ArduinoMessage.model_validate(payload)
        except ValidationError:
            return None

        self._device_id = message.device_id
        now = self._clock()
        temperature = self._optional_number(message.temperature_c, TEMPERATURE_RANGE)
        humidity = self._optional_number(message.humidity_pct, HUMIDITY_RANGE)

        if temperature is not None:
            self._last_temperature = temperature
            self._history["temperature"].append(temperature)
        if humidity is not None:
            self._last_humidity = humidity
            self._history["humidity"].append(humidity)
        self._history["mq135"].append(float(message.mq135_adc))

        if self._first_reading_at is None:
            self._first_reading_at = now
        uptime = (now - self._first_reading_at).total_seconds()
        sensor_state = "WARMING_UP" if uptime < self._config.warmup_seconds else "AVAILABLE"

        reading = SensorReading(
            mq135=message.mq135_adc,
            temperature=self._last_temperature,
            humidity=self._last_humidity,
            timestamp=iso_utc(now),
            connectionStatus="CONNECTED",
            sensorState=sensor_state,
            trends=Trends(
                mq135=derive_trend(self._history["mq135"], TREND_THRESHOLDS["mq135"]),
                temperature=derive_trend(
                    self._history["temperature"], TREND_THRESHOLDS["temperature"]
                ),
                humidity=derive_trend(self._history["humidity"], TREND_THRESHOLDS["humidity"]),
            ),
        )
        self._latest = reading
        self._last_valid_at = now
        self._state = "connected"
        return reading
