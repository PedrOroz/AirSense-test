from __future__ import annotations

import importlib.util
import json
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest

INDEX_PATH = Path(__file__).resolve().parents[1] / "index.py"
SPEC = importlib.util.spec_from_file_location("query_index", INDEX_PATH)
index = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(index)


class FakeTable:
    def __init__(self, items: list[dict[str, Any]]) -> None:
        self.items = items

    def query(self, **kwargs: Any) -> dict[str, Any]:
        items = sorted(
            self.items,
            key=lambda item: item["measured_at"],
            reverse=not kwargs.get("ScanIndexForward", True),
        )
        limit = kwargs.get("Limit")
        if limit:
            items = items[:limit]
        return {"Items": [dict(item) for item in items]}

    def scan(self, **kwargs: Any) -> dict[str, Any]:
        return {"Items": [dict(item) for item in self.items]}


def iso(instant: datetime) -> str:
    return instant.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def make_item(
    number: int,
    measured_at: str,
    *,
    adc: int = 100,
    temperature: float | None = 20.0,
    humidity: float | None = 50.0,
    device_id: str = "airsense-uno-01",
) -> dict[str, Any]:
    return {
        "id": f"id-{number}",
        "device_id": device_id,
        "mq135_adc": Decimal(adc),
        "temperature_c": None if temperature is None else Decimal(str(temperature)),
        "humidity_pct": None if humidity is None else Decimal(str(humidity)),
        "measured_at": measured_at,
        "received_at": measured_at,
        "source": "physical",
        "ingest_key": f"ingest-{number}",
    }


def patch_table(monkeypatch: pytest.MonkeyPatch, table: FakeTable) -> None:
    monkeypatch.setenv("READINGS_TABLE_NAME", "airsense_readings")
    monkeypatch.setenv("DEFAULT_DEVICE_ID", "airsense-uno-01")
    monkeypatch.setenv(
        "CORS_ALLOWED_ORIGINS",
        "https://*.cloudfront.net,http://localhost:5173",
    )
    monkeypatch.setattr(
        index.boto3,
        "resource",
        lambda service: SimpleNamespace(Table=lambda name: table),
    )


def api_event(
    path: str,
    params: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
) -> dict[str, Any]:
    return {
        "rawPath": path,
        "queryStringParameters": params or {},
        "headers": headers or {},
        "body": None,
    }


def json_body(response: dict[str, Any]) -> Any:
    return json.loads(response["body"])


def test_health_returns_ok(monkeypatch: pytest.MonkeyPatch) -> None:
    patch_table(monkeypatch, FakeTable([]))

    response = index.handler(api_event("/api/health"), None)

    assert response["statusCode"] == 200
    assert json_body(response)["status"] == "ok"


def test_latest_maps_source_and_sensor_aliases(monkeypatch: pytest.MonkeyPatch) -> None:
    now = datetime.now(timezone.utc)
    table = FakeTable(
        [
            make_item(1, iso(now - timedelta(minutes=2)), adc=100),
            make_item(2, iso(now), adc=200, temperature=23.5),
        ]
    )
    patch_table(monkeypatch, table)

    response = index.handler(api_event("/api/sensors/latest"), None)
    body = json_body(response)

    assert response["statusCode"] == 200
    assert body["mq135_adc"] == 200
    assert body["mq135"] == 200
    assert body["temperature_c"] == 23.5
    assert body["source"] == "real"
    assert body["connectionStatus"] == "CONNECTED"


def test_history_paginates_and_preserves_nulls(monkeypatch: pytest.MonkeyPatch) -> None:
    now = datetime.now(timezone.utc)
    table = FakeTable(
        [
            make_item(1, iso(now - timedelta(minutes=2)), temperature=None, humidity=None),
            make_item(2, iso(now - timedelta(minutes=1)), adc=150),
        ]
    )
    patch_table(monkeypatch, table)

    response = index.handler(
        api_event("/api/history/readings", {"limit": "1", "offset": "0"}),
        None,
    )
    body = json_body(response)

    assert body["total"] == 2
    assert len(body["items"]) == 1
    assert body["items"][0]["temperature_c"] is None
    assert body["items"][0]["humidity_pct"] is None
    assert body["items"][0]["source"] == "real"
    assert body["has_more"] is True


def test_stats_exclude_null_values(monkeypatch: pytest.MonkeyPatch) -> None:
    now = datetime.now(timezone.utc)
    table = FakeTable(
        [
            make_item(1, iso(now - timedelta(minutes=2)), adc=100, temperature=None, humidity=40),
            make_item(2, iso(now - timedelta(minutes=1)), adc=200, temperature=24, humidity=50),
        ]
    )
    patch_table(monkeypatch, table)

    response = index.handler(api_event("/api/history/stats"), None)
    body = json_body(response)

    assert body["total_readings"] == 2
    assert body["metrics"]["mq135"]["avg"] == 150.0
    assert body["metrics"]["mq135_adc"]["max"] == 200.0
    assert body["metrics"]["temperature"]["count"] == 1
    assert body["metrics"]["temperature_c"]["avg"] == 24.0
    assert body["metrics"]["humidity"]["min"] == 40.0


def test_status_is_online_for_recent_reading(monkeypatch: pytest.MonkeyPatch) -> None:
    now = datetime.now(timezone.utc)
    table = FakeTable([make_item(1, iso(now - timedelta(seconds=30)))])
    patch_table(monkeypatch, table)

    response = index.handler(api_event("/api/sensors/status"), None)
    body = json_body(response)

    assert body["device_id"] == "airsense-uno-01"
    assert body["online"] is True
    assert body["last_measured_at"].endswith("Z")


def test_export_csv_uses_expected_header(monkeypatch: pytest.MonkeyPatch) -> None:
    now = datetime.now(timezone.utc)
    table = FakeTable([make_item(1, iso(now), adc=321, temperature=22.5, humidity=None)])
    patch_table(monkeypatch, table)

    response = index.handler(api_event("/api/history/export"), None)

    assert response["statusCode"] == 200
    assert response["headers"]["Content-Type"] == "text/csv; charset=utf-8"
    assert response["body"].startswith(
        "device_id,mq135_adc,temperature_c,humidity_pct,measured_at,source\n"
    )
    assert ",321,22.5,," in response["body"]
    assert ",real\n" in response["body"]


def test_invalid_limit_returns_400(monkeypatch: pytest.MonkeyPatch) -> None:
    patch_table(monkeypatch, FakeTable([]))

    response = index.handler(api_event("/api/history/readings", {"limit": "501"}), None)

    assert response["statusCode"] == 400
    assert "limit" in json_body(response)["error"]


def test_cors_header_is_returned_for_cloudfront_origin(monkeypatch: pytest.MonkeyPatch) -> None:
    patch_table(monkeypatch, FakeTable([]))

    response = index.handler(
        api_event(
            "/api/health",
            headers={"Origin": "https://example123.cloudfront.net"},
        ),
        None,
    )

    assert response["headers"]["Access-Control-Allow-Origin"] == "https://example123.cloudfront.net"
    assert response["headers"]["Vary"] == "Origin"
