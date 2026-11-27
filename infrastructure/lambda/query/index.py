from __future__ import annotations

import csv
import fnmatch
import io
import json
import logging
import os
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any

import boto3
from boto3.dynamodb.conditions import Key

DEFAULT_PAGE_SIZE = 100
MAX_PAGE_SIZE = 500
ONLINE_WINDOW_SECONDS = 300
DEFAULT_ALLOWED_ORIGINS = (
    "http://localhost,https://localhost,"
    "http://localhost:5173,https://localhost:5173,"
    "http://localhost:8001,https://localhost:8001,"
    "https://*.cloudfront.net"
)

ROUTE_ACTIONS = {
    "/api/health": "health",
    "/health": "health",
    "/api/sensors/latest": "get_latest",
    "/readings/latest": "get_latest",
    "/api/sensors/status": "get_device_status",
    "/readings/status": "get_device_status",
    "/api/history/readings": "get_history",
    "/readings/history": "get_history",
    "/api/history/stats": "get_stats",
    "/readings/stats": "get_stats",
    "/api/history/summary": "get_summary",
    "/api/history/export": "export_csv",
    "/readings/export": "export_csv",
}

logger = logging.getLogger()
logger.setLevel(os.getenv("LOG_LEVEL", "INFO"))


class ValidationError(Exception):
    pass


def get_header(headers: Any, name: str) -> str | None:
    if not isinstance(headers, dict):
        return None
    for key, value in headers.items():
        if isinstance(key, str) and key.lower() == name.lower():
            return value if isinstance(value, str) else None
    return None


def allowed_origins() -> list[str]:
    raw = os.getenv("CORS_ALLOWED_ORIGINS", DEFAULT_ALLOWED_ORIGINS)
    return [origin.strip() for origin in raw.split(",") if origin.strip()]


def cors_headers(event: Any) -> dict[str, str]:
    origin = get_header(event.get("headers"), "origin")
    if not origin:
        return {}
    for allowed in allowed_origins():
        if allowed == "*" or allowed == origin or fnmatch.fnmatchcase(origin, allowed):
            return {
                "Access-Control-Allow-Origin": origin,
                "Vary": "Origin",
                "Access-Control-Allow-Methods": "GET,OPTIONS",
                "Access-Control-Allow-Headers": "Content-Type,Authorization",
            }
    return {}


def response(
    status_code: int,
    body: Any,
    event: Any,
    *,
    content_type: str = "application/json",
    raw: bool = False,
) -> dict[str, Any]:
    headers = {"Content-Type": content_type, **cors_headers(event)}
    payload = body if raw else json.dumps(body, separators=(",", ":"))
    return {
        "statusCode": status_code,
        "headers": headers,
        "body": payload,
    }


def iso_utc(instant: datetime) -> str:
    return instant.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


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


def parse_int(
    value: Any,
    field: str,
    default: int,
    minimum: int,
    maximum: int,
) -> int:
    if value in (None, ""):
        return default
    try:
        parsed = int(value)
    except (TypeError, ValueError) as exc:
        raise ValidationError(f"{field} must be an integer") from exc
    if parsed < minimum or parsed > maximum:
        raise ValidationError(f"{field} must be between {minimum} and {maximum}")
    return parsed


def map_source(value: Any) -> str:
    if value in ("physical", "real"):
        return "real"
    if isinstance(value, str) and value.strip():
        return value.strip()
    return "real"


def number(value: Any) -> float | int | None:
    if value is None:
        return None
    if isinstance(value, Decimal):
        if value == value.to_integral_value():
            return int(value)
        return float(value)
    return value


def normalize_item(item: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": str(item.get("id", "")),
        "device_id": str(item.get("device_id", "")),
        "mq135_adc": int(item.get("mq135_adc", 0)),
        "temperature_c": number(item.get("temperature_c")),
        "humidity_pct": number(item.get("humidity_pct")),
        "measured_at": str(item.get("measured_at", "")),
        "received_at": str(item.get("received_at", "")),
        "source": map_source(item.get("source")),
        "ingest_key": str(item.get("ingest_key", "")),
    }


def normalize_latest(reading: dict[str, Any]) -> dict[str, Any]:
    return {
        **reading,
        "mq135": reading["mq135_adc"],
        "temperature": reading["temperature_c"],
        "humidity": reading["humidity_pct"],
        "timestamp": reading["measured_at"],
        "connectionStatus": "CONNECTED",
        "sensorState": "AVAILABLE",
        "trends": {
            "mq135": "STABLE",
            "temperature": "STABLE",
            "humidity": "STABLE",
        },
    }


def body_object(event: Any) -> dict[str, Any]:
    body = event.get("body") if isinstance(event, dict) else None
    if not body:
        return {}
    if isinstance(body, dict):
        return body
    try:
        parsed = json.loads(body)
    except (json.JSONDecodeError, TypeError) as exc:
        raise ValidationError("request body is not valid JSON") from exc
    if not isinstance(parsed, dict):
        raise ValidationError("request body must be a JSON object")
    return parsed


def resolve_action(event: Any) -> str:
    body = body_object(event)
    params = event.get("queryStringParameters") if isinstance(event, dict) else None
    params = params if isinstance(params, dict) else {}

    for source in (body, params, event if isinstance(event, dict) else {}):
        if isinstance(source, dict) and source.get("action"):
            return str(source["action"])

    path = ""
    if isinstance(event, dict):
        path = str(event.get("rawPath") or event.get("path") or "").rstrip("/")
    return ROUTE_ACTIONS.get(path or "/", "")


def request_params(event: Any) -> dict[str, Any]:
    query = event.get("queryStringParameters") if isinstance(event, dict) else None
    query = query if isinstance(query, dict) else {}
    body = body_object(event)
    source = {**query, **body}

    device_id = source.get("device_id", source.get("device"))
    if device_id in (None, ""):
        device_id = os.getenv("DEFAULT_DEVICE_ID", "airsense-uno-01")
    if not isinstance(device_id, str) or not device_id.strip():
        raise ValidationError("device_id must be a non-empty string")

    start = normalize_timestamp(source["start"], "start") if source.get("start") else None
    end = normalize_timestamp(source["end"], "end") if source.get("end") else None
    if start and end and start > end:
        raise ValidationError("start must be before end")

    return {
        "device_id": device_id.strip(),
        "start": start,
        "end": end,
        "limit": parse_int(source.get("limit"), "limit", DEFAULT_PAGE_SIZE, 1, MAX_PAGE_SIZE),
        "offset": parse_int(source.get("offset"), "offset", 0, 0, 1000000),
    }


def key_condition(device_id: str, start: str | None, end: str | None) -> Any:
    condition = Key("device_id").eq(device_id)
    if start and end:
        return condition & Key("measured_at").between(start, end)
    if start:
        return condition & Key("measured_at").gte(start)
    if end:
        return condition & Key("measured_at").lte(end)
    return condition


def query_range(
    table: Any,
    device_id: str,
    start: str | None = None,
    end: str | None = None,
) -> list[dict[str, Any]]:
    params: dict[str, Any] = {
        "KeyConditionExpression": key_condition(device_id, start, end),
        "ScanIndexForward": True,
    }
    items: list[dict[str, Any]] = []
    while True:
        result = table.query(**params)
        items.extend(result.get("Items", []))
        last_key = result.get("LastEvaluatedKey")
        if not last_key:
            break
        params["ExclusiveStartKey"] = last_key
    return items


def query_latest(table: Any, device_id: str) -> dict[str, Any] | None:
    result = table.query(
        KeyConditionExpression=Key("device_id").eq(device_id),
        ScanIndexForward=False,
        Limit=1,
    )
    items = result.get("Items", [])
    return items[0] if items else None


def scan_all(table: Any) -> list[dict[str, Any]]:
    params: dict[str, Any] = {}
    items: list[dict[str, Any]] = []
    while True:
        result = table.scan(**params)
        items.extend(result.get("Items", []))
        last_key = result.get("LastEvaluatedKey")
        if not last_key:
            break
        params["ExclusiveStartKey"] = last_key
    return items


def numeric_stats(values: list[Any]) -> dict[str, Any]:
    numeric = [float(value) for value in values if value is not None]
    if not numeric:
        return {"count": 0, "avg": None, "min": None, "max": None}
    return {
        "count": len(numeric),
        "avg": round(sum(numeric) / len(numeric), 2),
        "min": round(min(numeric), 2),
        "max": round(max(numeric), 2),
    }


def get_latest(table: Any, params: dict[str, Any]) -> dict[str, Any]:
    item = query_latest(table, params["device_id"])
    if item is None:
        return {}
    return normalize_latest(normalize_item(item))


def get_history(table: Any, params: dict[str, Any]) -> dict[str, Any]:
    items = query_range(table, params["device_id"], params["start"], params["end"])
    offset = params["offset"]
    limit = params["limit"]
    page = items[offset : offset + limit]
    return {
        "items": [normalize_item(item) for item in page],
        "total": len(items),
        "limit": limit,
        "offset": offset,
        "has_more": offset + len(page) < len(items),
    }


def stats_from_items(normalized: list[dict[str, Any]], params: dict[str, Any]) -> dict[str, Any]:
    adc_stats = numeric_stats([item["mq135_adc"] for item in normalized])
    temperature_stats = numeric_stats([item["temperature_c"] for item in normalized])
    humidity_stats = numeric_stats([item["humidity_pct"] for item in normalized])
    metrics = {
        "mq135": adc_stats,
        "temperature": temperature_stats,
        "humidity": humidity_stats,
        "mq135_adc": adc_stats,
        "temperature_c": temperature_stats,
        "humidity_pct": humidity_stats,
    }
    return {
        "device_id": params["device_id"],
        "start": params["start"],
        "end": params["end"],
        "total_readings": len(normalized),
        "first_measured_at": normalized[0]["measured_at"] if normalized else None,
        "last_measured_at": normalized[-1]["measured_at"] if normalized else None,
        "metrics": metrics,
    }


def get_stats(table: Any, params: dict[str, Any]) -> dict[str, Any]:
    items = query_range(table, params["device_id"], params["start"], params["end"])
    return stats_from_items([normalize_item(item) for item in items], params)


def get_device_status(table: Any, params: dict[str, Any]) -> dict[str, Any]:
    item = query_latest(table, params["device_id"])
    if item is None:
        return {
            "device_id": params["device_id"],
            "last_measured_at": None,
            "last_received_at": None,
            "online": False,
        }

    normalized = normalize_item(item)
    timestamp = normalized["received_at"] or normalized["measured_at"]
    instant = datetime.fromisoformat(timestamp.replace("Z", "+00:00"))
    if instant.tzinfo is None:
        instant = instant.replace(tzinfo=timezone.utc)
    online = instant >= datetime.now(timezone.utc) - timedelta(seconds=ONLINE_WINDOW_SECONDS)
    return {
        "device_id": normalized["device_id"],
        "last_measured_at": normalized["measured_at"],
        "last_received_at": normalized["received_at"],
        "online": online,
    }


def get_summary(table: Any, params: dict[str, Any]) -> dict[str, Any]:
    items = [normalize_item(item) for item in scan_all(table)]
    items.sort(key=lambda item: item["measured_at"])
    stats = stats_from_items(items, params)
    return {
        "total_readings": len(items),
        "devices": sorted({item["device_id"] for item in items if item["device_id"]}),
        "first_measured_at": items[0]["measured_at"] if items else None,
        "last_measured_at": items[-1]["measured_at"] if items else None,
        "latest_reading": items[-1] if items else None,
        "stats": stats["metrics"],
    }


def export_csv(table: Any, params: dict[str, Any]) -> str:
    items = query_range(table, params["device_id"], params["start"], params["end"])
    output = io.StringIO()
    writer = csv.writer(output, lineterminator="\n")
    writer.writerow(
        [
            "device_id",
            "mq135_adc",
            "temperature_c",
            "humidity_pct",
            "measured_at",
            "source",
        ]
    )
    for item in items:
        reading = normalize_item(item)
        writer.writerow(
            [
                reading["device_id"],
                reading["mq135_adc"],
                "" if reading["temperature_c"] is None else reading["temperature_c"],
                "" if reading["humidity_pct"] is None else reading["humidity_pct"],
                reading["measured_at"],
                reading["source"],
            ]
        )
    return output.getvalue()


def dispatch(action: str, table: Any, params: dict[str, Any]) -> tuple[Any, str]:
    if action == "health":
        return {"status": "ok", "service": "airsense-query"}, "application/json"
    if action == "get_latest":
        return get_latest(table, params), "application/json"
    if action == "get_history":
        return get_history(table, params), "application/json"
    if action == "get_stats":
        return get_stats(table, params), "application/json"
    if action == "get_device_status":
        return get_device_status(table, params), "application/json"
    if action == "get_summary":
        return get_summary(table, params), "application/json"
    if action == "export_csv":
        return export_csv(table, params), "text/csv; charset=utf-8"
    raise ValidationError(f"unsupported action: {action}")


def handler(event: Any, context: Any) -> dict[str, Any]:
    try:
        action = resolve_action(event)
        if not action:
            raise ValidationError("unknown route")
        params = request_params(event)
        table_name = os.environ["READINGS_TABLE_NAME"]
        table = boto3.resource("dynamodb").Table(table_name)
        result, content_type = dispatch(action, table, params)
        return response(200, result, event, content_type=content_type, raw=action == "export_csv")
    except ValidationError as exc:
        return response(400, {"error": str(exc)}, event)
    except Exception:
        logger.exception("query request failed")
        return response(502, {"error": "Bad Gateway"}, event)
