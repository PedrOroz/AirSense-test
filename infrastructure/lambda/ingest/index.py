from __future__ import annotations

import json
import logging
import math
import os
import time
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

import boto3
from boto3.dynamodb.conditions import Attr
from botocore.exceptions import ClientError

MQ135_MIN = 0
MQ135_MAX = 1023
TEMPERATURE_MIN = -40.0
TEMPERATURE_MAX = 100.0
HUMIDITY_MIN = 0.0
HUMIDITY_MAX = 100.0
MAX_ATTEMPTS = 3
TRANSIENT_ERROR_CODES = {
    "InternalServerError",
    "ProvisionedThroughputExceededException",
    "RequestLimitExceeded",
    "ServiceUnavailable",
    "ThrottlingException",
    "TransactionConflictException",
}

logger = logging.getLogger()
logger.setLevel(os.getenv("LOG_LEVEL", "INFO"))


class ValidationError(Exception):
    pass


def iso_utc(instant: datetime) -> str:
    return instant.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def utc_now_iso() -> str:
    return iso_utc(datetime.now(timezone.utc))


def normalize_timestamp(value: Any, field: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ValidationError(f"{field} must be a non-empty ISO 8601 string")
    raw = value.strip().replace("Z", "+00:00")
    try:
        instant = datetime.fromisoformat(raw)
    except ValueError as exc:
        raise ValidationError(f"{field} is not a valid ISO 8601 timestamp") from exc
    if instant.tzinfo is None:
        instant = instant.replace(tzinfo=timezone.utc)
    return iso_utc(instant)


def normalize_number(
    value: Any,
    field: str,
    minimum: float,
    maximum: float,
    *,
    nullable: bool = True,
    integer: bool = False,
) -> Decimal | int | None:
    if value is None:
        if nullable:
            return None
        raise ValidationError(f"{field} is required")
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValidationError(f"{field} must be a number")
    numeric = float(value)
    if not math.isfinite(numeric):
        raise ValidationError(f"{field} must be finite")
    if numeric < minimum or numeric > maximum:
        raise ValidationError(f"{field} must be between {minimum} and {maximum}")
    if integer:
        return int(value)
    return Decimal(str(numeric))


def normalize_text(value: Any, field: str, default: str | None = None) -> str:
    if value in (None, ""):
        if default is not None:
            return default
        raise ValidationError(f"{field} is required")
    if not isinstance(value, str) or not value.strip():
        raise ValidationError(f"{field} must be a non-empty string")
    return value.strip()


def validate_payload(payload: Any, default_device_id: str) -> dict[str, Any]:
    if not isinstance(payload, dict):
        raise ValidationError("payload must be a JSON object")

    mq135_adc = normalize_number(
        payload.get("mq135_adc"),
        "mq135_adc",
        MQ135_MIN,
        MQ135_MAX,
        nullable=False,
        integer=True,
    )
    temperature_c = normalize_number(
        payload.get("temperature_c"), "temperature_c", TEMPERATURE_MIN, TEMPERATURE_MAX
    )
    humidity_pct = normalize_number(
        payload.get("humidity_pct"), "humidity_pct", HUMIDITY_MIN, HUMIDITY_MAX
    )
    device_id = normalize_text(
        payload.get("device_id"), "device_id", default=default_device_id
    )
    measured_at = normalize_timestamp(payload.get("measured_at"), "measured_at")
    received_at = normalize_timestamp(payload.get("received_at"), "received_at")
    item_id = normalize_text(payload.get("id"), "id", default=str(uuid.uuid4()))
    ingest_key = normalize_text(
        payload.get("ingest_key"), "ingest_key", default=str(uuid.uuid4())
    )

    item: dict[str, Any] = {
        "id": item_id,
        "device_id": device_id,
        "mq135_adc": mq135_adc,
        "temperature_c": temperature_c,
        "humidity_pct": humidity_pct,
        "measured_at": measured_at,
        "received_at": received_at,
        "source": "physical",
        "ingest_key": ingest_key,
    }

    topic = payload.get("mqtt_topic") or payload.get("topic")
    if isinstance(topic, str) and topic.strip():
        item["mqtt_topic"] = topic.strip()[:512]

    return item


def extract_payload(record: Any) -> dict[str, Any]:
    if not isinstance(record, dict):
        raise ValidationError("record must be a JSON object")
    payload = record.get("payload", record)
    if isinstance(payload, str):
        try:
            payload = json.loads(payload)
        except json.JSONDecodeError as exc:
            raise ValidationError("payload is not valid JSON") from exc
    if not isinstance(payload, dict):
        raise ValidationError("payload must be a JSON object")
    return payload


def iter_records(event: Any) -> list[Any]:
    if isinstance(event, dict) and isinstance(event.get("records"), list):
        return event["records"]
    return [event]


def put_item_with_retry(table: Any, item: dict[str, Any]) -> str:
    for attempt in range(1, MAX_ATTEMPTS + 1):
        try:
            table.put_item(
                Item=item,
                ConditionExpression=Attr("ingest_key").not_exists(),
            )
            return "created"
        except ClientError as exc:
            code = exc.response.get("Error", {}).get("Code", "Unknown")
            if code == "ConditionalCheckFailedException":
                return "duplicate"
            if code in TRANSIENT_ERROR_CODES and attempt < MAX_ATTEMPTS:
                time.sleep(0.2 * (2 ** (attempt - 1)))
                continue
            raise


def emit_error_metric(reason: str) -> None:
    print(
        json.dumps(
            {
                "_aws": {
                    "Timestamp": int(time.time() * 1000),
                    "CloudWatchMetrics": [
                        {
                            "Namespace": "AirSense/IoT",
                            "Dimensions": [[]],
                            "Metrics": [{"Name": "IngestErrors", "Unit": "Count"}],
                        }
                    ],
                },
                "reason": reason,
                "value": 1,
            }
        )
    )


def log_success(item: dict[str, Any], outcome: str) -> None:
    logger.info(
        json.dumps(
            {
                "event": "reading_stored",
                "device_id": item["device_id"],
                "ingest_key": item["ingest_key"],
                "measured_at": item["measured_at"],
                "outcome": outcome,
            }
        )
    )


def handler(event: Any, context: Any) -> dict[str, Any]:
    table = boto3.resource("dynamodb").Table(os.environ["READINGS_TABLE_NAME"])
    default_device_id = os.getenv("DEFAULT_DEVICE_ID", "airsense-uno-01")
    results: list[dict[str, Any]] = []

    for record in iter_records(event):
        try:
            payload = extract_payload(record)
            item = validate_payload(payload, default_device_id)
            outcome = put_item_with_retry(table, item)
            log_success(item, outcome)
            results.append(
                {
                    "status": "ok",
                    "device_id": item["device_id"],
                    "ingest_key": item["ingest_key"],
                    "outcome": outcome,
                }
            )
        except ValidationError as exc:
            emit_error_metric("validation_error")
            logger.warning(
                json.dumps(
                    {
                        "event": "reading_rejected",
                        "reason": str(exc),
                        "record": record if isinstance(record, (str, int, float, bool)) or record is None else "object",
                    }
                )
            )
            results.append({"status": "error", "error": "validation", "reason": str(exc)})
        except ClientError as exc:
            code = exc.response.get("Error", {}).get("Code", "Unknown")
            emit_error_metric("dynamodb_error")
            logger.error(
                json.dumps(
                    {
                        "event": "dynamodb_write_failed",
                        "code": code,
                        "message": str(exc),
                    }
                )
            )
            results.append({"status": "error", "error": "dynamodb", "code": code})
        except Exception:
            emit_error_metric("unexpected_error")
            logger.exception("unexpected ingest failure")
            results.append({"status": "error", "error": "unexpected"})

    statuses = [result["status"] for result in results]
    if all(status == "ok" for status in statuses):
        status_code = 200
    elif "error" in statuses and any(
        result.get("error") != "validation" for result in results
    ):
        status_code = 500
    else:
        status_code = 400

    return {
        "statusCode": status_code,
        "body": json.dumps(
            {
                "processed": len(results),
                "succeeded": sum(1 for status in statuses if status == "ok"),
                "results": results,
            }
        ),
    }
