from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import main as main_module
from app.config import DatabaseConfig
from app.persistence_service import PersistenceService


@pytest.fixture
def history_client(tmp_path: Path):
    previous = main_module.app.state.persistence
    service = PersistenceService(
        DatabaseConfig(path=str(tmp_path / "history.db"), queue_max_size=10, batch_size=5),
    )
    service.start()
    main_module.app.state.persistence = service
    client = TestClient(main_module.app)
    try:
        yield client, service
    finally:
        client.close()
        service.stop()
        main_module.app.state.persistence = previous


def test_readings_endpoint(history_client) -> None:
    client, service = history_client
    response = client.get("/api/history/readings")
    assert response.status_code == 200
    assert response.json() == {
        "items": [],
        "total": 0,
        "limit": 100,
        "offset": 0,
        "has_more": False,
    }


def test_readings_endpoint_validates_params(history_client) -> None:
    client, _ = history_client
    assert client.get("/api/history/readings", params={"limit": 0}).status_code == 422
    assert client.get("/api/history/readings", params={"limit": 1001}).status_code == 422
    bad_date = client.get("/api/history/readings", params={"start": "not-a-date"})
    assert bad_date.status_code == 400
    reversed_range = client.get(
        "/api/history/readings",
        params={"start": "2026-02-01T00:00:00Z", "end": "2026-01-01T00:00:00Z"},
    )
    assert reversed_range.status_code == 400


def test_stats_endpoint_null_metrics(history_client) -> None:
    client, _ = history_client
    response = client.get("/api/history/stats")
    assert response.status_code == 200
    payload = response.json()
    assert payload["total_readings"] == 0
    assert payload["first_measured_at"] is None
    assert payload["metrics"]["temperature"]["avg"] is None


def test_export_endpoint(history_client) -> None:
    client, _ = history_client
    response = client.get("/api/history/export")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/csv")
    assert "airsense_history.csv" in response.headers["content-disposition"]
    assert response.text.startswith(
        "id,device_id,mq135_adc,temperature_c,humidity_pct,"
        "measured_at,received_at,source"
    )


def test_summary_endpoint(history_client) -> None:
    client, _ = history_client
    response = client.get("/api/history/summary")
    assert response.status_code == 200
    payload = response.json()
    assert payload["total_readings"] == 0
    assert payload["devices"] == []
    assert payload["latest_reading"] is None


def test_existing_endpoints_still_work(history_client) -> None:
    client, _ = history_client
    assert client.get("/api/health").json()["status"] == "ok"
    assert client.get("/api/sensors/latest").status_code == 503
    assert client.get("/api/sensors/status").json()["backend"]["status"] == "running"


def test_real_reading_is_persisted_via_callback(history_client) -> None:
    from app.models import Trends
    from app.serial_reader import iso_utc

    client, service = history_client
    with client:
        main_module.on_reading(
            main_module.SensorReading(
                mq135=321,
                temperature=None,
                humidity=None,
                timestamp=iso_utc(datetime.now(timezone.utc)),
                connectionStatus="CONNECTED",
                sensorState="AVAILABLE",
                trends=Trends(mq135="STABLE", temperature="STABLE", humidity="STABLE"),
            )
        )
    assert service.flush(timeout=2.0)
    items = client.get("/api/history/readings").json()["items"]
    assert len(items) == 1
    assert items[0]["mq135_adc"] == 321
    assert items[0]["temperature_c"] is None
    assert items[0]["source"] == "real"
