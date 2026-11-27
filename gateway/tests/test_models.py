from __future__ import annotations

from datetime import datetime, timezone

import pytest

from gateway.models import MessageValidationError, build_payload, parse_arduino_message


def test_parse_arduino_message_accepts_legacy_field_names() -> None:
    message = parse_arduino_message(
        '{"mq135":512,"temperature":23.456,"humidity":55.5,"device_id":"airsense-uno-01"}'
    )

    assert message.mq135_adc == 512
    assert message.temperature_c == 23.5
    assert message.humidity_pct == 55.5
    assert message.device_id == "airsense-uno-01"


def test_parse_arduino_message_rejects_out_of_range_adc() -> None:
    with pytest.raises(MessageValidationError, match="mq135_adc"):
        parse_arduino_message('{"mq135_adc":1024}')


def test_parse_arduino_message_rejects_invalid_json() -> None:
    with pytest.raises(MessageValidationError, match="valid JSON"):
        parse_arduino_message("not-json")


def test_build_payload_uses_physical_source_and_stable_device_id() -> None:
    message = parse_arduino_message('{"mq135_adc":42,"temperature_c":20.1,"humidity_pct":50.2}')
    now = datetime(2026, 11, 27, 12, 30, tzinfo=timezone.utc)

    payload = build_payload(message, "airsense-uno-01", now)

    assert payload.device_id == "airsense-uno-01"
    assert payload.source == "physical"
    assert payload.measured_at == "2026-11-27T12:30:00.000Z"
    assert payload.received_at == payload.measured_at
    assert payload.ingest_key != payload.id
