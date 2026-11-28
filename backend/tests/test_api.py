from __future__ import annotations

from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

from app import main as main_module
from app.main import app
from app.models import SensorReading, Trends
from app.serial_reader import iso_utc

SAMPLE = SensorReading(
    mq135=195,
    temperature=25.4,
    humidity=48.2,
    timestamp="2026-01-01T12:00:00.000Z",
    connectionStatus="CONNECTED",
    sensorState="AVAILABLE",
    trends=Trends(mq135="STABLE", temperature="STABLE", humidity="STABLE"),
)


class StubReader:
    def __init__(
        self,
        reading: SensorReading | None = None,
        status: tuple = ("awaiting_data", True, None, False),
    ) -> None:
        self.reading = reading
        self.status_tuple = status
        self.started = False
        self.stopped = False

    def start(self) -> None:
        self.started = True

    def stop(self) -> None:
        self.stopped = True

    def get_latest(self) -> SensorReading | None:
        return self.reading

    def get_status(self) -> tuple:
        return self.status_tuple

    def get_device_id(self) -> str | None:
        return "airsense-test"


class StubPublisher:
    def __init__(self) -> None:
        self.started = False
        self.stopped = False
        self.enqueued: list = []

    def start(self) -> None:
        self.started = True

    def stop(self) -> None:
        self.stopped = True

    def enqueue(self, payload) -> None:
        self.enqueued.append(payload)


class StubPersistence:
    def __init__(self) -> None:
        self.enqueued: list = []

    def enqueue(self, reading) -> None:
        self.enqueued.append(reading)


@pytest.fixture
def client_factory():
    created: list[tuple[TestClient, StubReader]] = []
    previous_publisher = app.state.mqtt_publisher
    app.state.mqtt_publisher = StubPublisher()

    def make(stub: StubReader | None = None) -> tuple[TestClient, StubReader]:
        main_module.app.state.hub.clear()
        stub = stub or StubReader()
        app.state.reader = stub
        client = TestClient(app)
        created.append((client, stub))
        return client, stub

    yield make

    for client, _ in created:
        client.close()
    app.state.reader = main_module.reader
    app.state.mqtt_publisher = previous_publisher
    main_module.app.state.hub.clear()


def test_health(client_factory) -> None:
    client, _ = client_factory()
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "airsense-backend"}


def test_latest_returns_reading(client_factory) -> None:
    client, _ = client_factory(StubReader(reading=SAMPLE))
    response = client.get("/api/sensors/latest")
    assert response.status_code == 200
    payload = response.json()
    assert payload["mq135"] == 195
    assert payload["temperature"] == 25.4
    assert payload["connectionStatus"] == "CONNECTED"
    assert payload["trends"]["mq135"] == "STABLE"


def test_latest_without_reading_reports_unavailable(client_factory) -> None:
    client, _ = client_factory(StubReader(reading=None))
    response = client.get("/api/sensors/latest")
    assert response.status_code == 503
    assert response.json()["code"] == "NO_READING_AVAILABLE"


def test_status_reports_distinct_states(client_factory) -> None:
    client, _ = client_factory(
        StubReader(
            reading=SAMPLE,
            status=("connected", True, "2026-01-01T12:00:00.000Z", False),
        )
    )
    payload = client.get("/api/sensors/status").json()
    assert payload["backend"]["status"] == "running"
    assert payload["arduino"]["state"] == "connected"
    assert payload["arduino"]["serialOpen"] is True
    assert payload["readings"]["available"] is True
    assert payload["readings"]["stale"] is False


def test_arduino_disconnected_while_websocket_connected(client_factory) -> None:
    client, _ = client_factory(
        StubReader(
            reading=SAMPLE,
            status=("disconnected", False, "2026-01-01T12:00:00.000Z", True),
        )
    )
    with client:
        with client.websocket_connect("/ws/sensors") as socket:
            initial = socket.receive_json()
            assert initial["mq135"] == 195
            payload = client.get("/api/sensors/status").json()
            assert payload["arduino"]["state"] == "disconnected"
            assert payload["arduino"]["serialOpen"] is False
            assert payload["readings"]["stale"] is True
            assert payload["backend"]["status"] == "running"


def test_arduino_connected_without_websocket_client(client_factory) -> None:
    client, _ = client_factory(
        StubReader(
            reading=SAMPLE,
            status=("connected", True, "2026-01-01T12:00:00.000Z", False),
        )
    )
    payload = client.get("/api/sensors/status").json()
    assert payload["arduino"]["state"] == "connected"
    assert main_module.hub.client_count == 0


def test_websocket_broadcast(client_factory) -> None:
    client, _ = client_factory(StubReader(reading=None))
    with client:
        with client.websocket_connect("/ws/sensors") as socket:
            assert main_module.hub.client_count == 1
            broadcast = SensorReading(
                mq135=210,
                temperature=None,
                humidity=None,
                timestamp=iso_utc(datetime(2026, 1, 1, 12, 1, tzinfo=timezone.utc)),
                connectionStatus="CONNECTED",
                sensorState="AVAILABLE",
                trends=Trends(mq135="STABLE", temperature="STABLE", humidity="STABLE"),
            )
            main_module.hub.publish(broadcast)
            received = socket.receive_json()
            assert received["mq135"] == 210
            assert received["temperature"] is None
            assert received["connectionStatus"] == "CONNECTED"
        assert main_module.hub.client_count == 0


def test_lifespan_starts_and_stops_reader(client_factory) -> None:
    client, stub = client_factory()
    publisher = app.state.mqtt_publisher
    with client:
        assert stub.started is True
        assert stub.stopped is False
        assert publisher.started is True
        assert publisher.stopped is False
    assert stub.stopped is True
    assert publisher.stopped is True


def test_on_reading_enqueues_mqtt_payload(client_factory) -> None:
    _client, _ = client_factory(StubReader(reading=SAMPLE))
    previous_persistence = app.state.persistence
    persistence = StubPersistence()
    app.state.persistence = persistence
    try:
        main_module.on_reading(SAMPLE)
    finally:
        app.state.persistence = previous_persistence

    assert len(persistence.enqueued) == 1
    publisher = app.state.mqtt_publisher
    assert len(publisher.enqueued) == 1
    stored = persistence.enqueued[0]
    published = publisher.enqueued[0]
    assert published.device_id == stored.device_id
    assert published.device_id == main_module.settings.database.default_device_id
    assert published.mq135_adc == stored.mq135_adc
    assert published.ingest_key == stored.ingest_key
