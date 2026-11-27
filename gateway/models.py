from __future__ import annotations

import json
import math
import uuid
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from typing import Any


class MessageValidationError(ValueError):
    pass


@dataclass(frozen=True)
class ArduinoMessage:
    device_id: str | None
    mq135_adc: int
    temperature_c: float | None
    humidity_pct: float | None


@dataclass(frozen=True)
class ReadingPayload:
    id: str
    device_id: str
    mq135_adc: int
    temperature_c: float | None
    humidity_pct: float | None
    measured_at: str
    received_at: str
    source: str
    ingest_key: str

    def to_json(self) -> str:
        return json.dumps(asdict(self), separators=(",", ":"))


def iso_utc(instant: datetime) -> str:
    return instant.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _number(value: Any, field: str, minimum: float, maximum: float) -> float | None:
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise MessageValidationError(f"{field} must be a number")
    numeric = float(value)
    if not math.isfinite(numeric):
        raise MessageValidationError(f"{field} must be finite")
    if numeric < minimum or numeric > maximum:
        raise MessageValidationError(f"{field} must be between {minimum} and {maximum}")
    return round(numeric, 1)


def parse_arduino_message(raw: str) -> ArduinoMessage:
    try:
        message = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise MessageValidationError("message is not valid JSON") from exc

    if not isinstance(message, dict):
        raise MessageValidationError("message must be a JSON object")

    mq135_adc = message.get("mq135_adc", message.get("mq135"))
    if isinstance(mq135_adc, bool) or not isinstance(mq135_adc, int):
        raise MessageValidationError("mq135_adc must be an integer")
    if mq135_adc < 0 or mq135_adc > 1023:
        raise MessageValidationError("mq135_adc must be between 0 and 1023")

    device_id = message.get("device_id")
    if device_id is not None:
        if not isinstance(device_id, str) or not device_id.strip():
            raise MessageValidationError("device_id must be a non-empty string")
        device_id = device_id.strip()

    return ArduinoMessage(
        device_id=device_id,
        mq135_adc=mq135_adc,
        temperature_c=_number(
            message.get("temperature_c", message.get("temperature")),
            "temperature_c",
            -40.0,
            100.0,
        ),
        humidity_pct=_number(
            message.get("humidity_pct", message.get("humidity")),
            "humidity_pct",
            0.0,
            100.0,
        ),
    )


def build_payload(
    message: ArduinoMessage,
    default_device_id: str,
    now: datetime | None = None,
) -> ReadingPayload:
    timestamp = iso_utc(now or datetime.now(timezone.utc))
    return ReadingPayload(
        id=str(uuid.uuid4()),
        device_id=message.device_id or default_device_id,
        mq135_adc=message.mq135_adc,
        temperature_c=message.temperature_c,
        humidity_pct=message.humidity_pct,
        measured_at=timestamp,
        received_at=timestamp,
        source="physical",
        ingest_key=str(uuid.uuid4()),
    )
