from __future__ import annotations

import sqlite3
import threading
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from pydantic import ValidationError

from app.config import DatabaseConfig
from app.models import PersistableReading
from app.persistence_service import PersistenceService, parse_utc

CONFIG = DatabaseConfig(
    path="unused.db",
    default_device_id="airsense-default",
    queue_max_size=16,
    batch_size=2,
    busy_timeout_ms=500,
)


def make_reading(
    *,
    device_id: str = "airsense-01",
    mq135_adc: int = 195,
    temperature_c: float | None = 25.4,
    humidity_pct: float | None = 48.2,
    measured_at: str = "2026-01-01T12:00:00.000Z",
) -> PersistableReading:
    return PersistableReading(
        id=str(uuid.uuid4()),
        device_id=device_id,
        mq135_adc=mq135_adc,
        temperature_c=temperature_c,
        humidity_pct=humidity_pct,
        measured_at=measured_at,
        received_at=measured_at,
        source="real",
        ingest_key=str(uuid.uuid4()),
    )


@pytest.fixture
def service(tmp_path: Path):
    instance = PersistenceService(CONFIG, db_path=tmp_path / "airsense.db")
    instance.start()
    try:
        yield instance
    finally:
        instance.stop()
        # prevent the daemon worker from lingering when a test fails early
        instance.flush()


def commit(service: PersistenceService) -> None:
    assert service.flush(timeout=2.0) is True


def test_inserts_valid_reading(service: PersistenceService) -> None:
    reading = make_reading()
    service.enqueue(reading)
    commit(service)
    page = service.get_readings()
    assert page["total"] == 1
    assert page["items"][0]["id"] == reading.id
    assert page["items"][0]["mq135_adc"] == 195
    assert page["items"][0]["source"] == "real"


def test_persists_null_dht_values(service: PersistenceService) -> None:
    service.enqueue(make_reading(temperature_c=None, humidity_pct=None))
    commit(service)
    item = service.get_readings()["items"][0]
    assert item["temperature_c"] is None
    assert item["humidity_pct"] is None


def test_rejects_out_of_range_mq135() -> None:
    with pytest.raises(ValidationError):
        make_reading(mq135_adc=1024)


def test_rejects_simulated_source(service: PersistenceService) -> None:
    reading = make_reading()
    data = reading.model_dump()
    data["source"] = "simulated"
    with pytest.raises(ValidationError):
        PersistableReading.model_validate(data)


def test_data_survives_restart(tmp_path: Path) -> None:
    db_path = tmp_path / "airsense.db"
    first = PersistenceService(CONFIG, db_path=db_path)
    first.start()
    first.enqueue(make_reading())
    assert first.flush(timeout=2.0)
    first.stop()

    restarted = PersistenceService(CONFIG, db_path=db_path)
    try:
        assert restarted.get_readings()["total"] == 1
    finally:
        restarted.stop()


def test_filters_by_device_and_date(service: PersistenceService) -> None:
    service.enqueue(make_reading(device_id="airsense-01"))
    service.enqueue(
        make_reading(
            device_id="airsense-02",
            measured_at="2026-02-01T12:00:00.000Z",
        )
    )
    commit(service)
    by_device = service.get_readings(device_id="airsense-02")
    assert by_device["total"] == 1
    assert by_device["items"][0]["device_id"] == "airsense-02"

    by_date = service.get_readings(start="2026-02-01T00:00:00Z")
    assert by_date["total"] == 1
    assert by_date["items"][0]["device_id"] == "airsense-02"


def test_pagination(service: PersistenceService) -> None:
    for index in range(5):
        service.enqueue(
            make_reading(measured_at=f"2026-01-01T12:00:{index:02d}.000Z")
        )
    commit(service)
    first = service.get_readings(limit=2, offset=0)
    second = service.get_readings(limit=2, offset=2)
    assert first["total"] == 5
    assert len(first["items"]) == 2
    assert first["has_more"] is True
    assert second["items"][0]["measured_at"] == "2026-01-01T12:00:02.000Z"
    assert second["has_more"] is True


def test_identical_values_are_separate_records(service: PersistenceService) -> None:
    for _ in range(3):
        service.enqueue(make_reading())
    commit(service)
    assert service.get_readings()["total"] == 3


def test_stats_include_all_metrics(service: PersistenceService) -> None:
    service.enqueue(
        make_reading(mq135_adc=100, temperature_c=20.0, humidity_pct=40.0)
    )
    service.enqueue(
        make_reading(
            mq135_adc=300,
            temperature_c=None,
            humidity_pct=None,
            measured_at="2026-01-01T13:00:00.000Z",
        )
    )
    commit(service)
    stats = service.get_stats()
    assert stats["total_readings"] == 2
    assert stats["metrics"]["mq135"] == {
        "count": 2,
        "avg": 200.0,
        "min": 100,
        "max": 300,
    }
    assert stats["metrics"]["temperature"]["count"] == 1
    assert stats["metrics"]["temperature"]["avg"] == 20.0
    assert stats["metrics"]["humidity"]["count"] == 1


def test_null_only_metric_produces_null_stats(service: PersistenceService) -> None:
    service.enqueue(make_reading(temperature_c=None, humidity_pct=None))
    commit(service)
    stats = service.get_stats()
    assert stats["metrics"]["temperature"] == {
        "count": 0,
        "avg": None,
        "min": None,
        "max": None,
    }
    assert stats["metrics"]["mq135"]["count"] == 1


def test_export_csv(service: PersistenceService) -> None:
    service.enqueue(make_reading(temperature_c=None))
    commit(service)
    csv_text = service.export_csv()
    lines = csv_text.strip().splitlines()
    assert lines[0] == (
        "id,device_id,mq135_adc,temperature_c,humidity_pct,"
        "measured_at,received_at,source"
    )
    assert len(lines) == 2
    assert ",real" in lines[1]


def test_sqlite_error_is_notified(tmp_path: Path) -> None:
    errors: list[str] = []
    broken = PersistenceService(
        CONFIG,
        db_path=tmp_path / "broken.db",
        on_error=errors.append,
    )
    broken._path = tmp_path / "missing" / "locked.db"
    broken._path.parent.write_text("not a directory")
    broken.start()
    try:
        broken.enqueue(make_reading())
        assert broken.flush(timeout=2.0)
        assert errors
    finally:
        broken.stop()


def test_concurrent_writes_do_not_lose_readings(tmp_path: Path) -> None:
    config = DatabaseConfig(
        path="unused.db",
        queue_max_size=64,
        batch_size=2,
        busy_timeout_ms=500,
    )
    service = PersistenceService(config, db_path=tmp_path / "concurrent.db")
    service.start()
    try:
        def write(seed: int) -> None:
            for index in range(10):
                service.enqueue(
                    make_reading(
                        device_id=f"device-{seed}",
                        measured_at=(
                            datetime(2026, 1, 1, tzinfo=timezone.utc)
                            + timedelta(seconds=seed * 10 + index)
                        )
                        .isoformat(timespec="milliseconds")
                        .replace("+00:00", "Z"),
                    )
                )

        threads = [threading.Thread(target=write, args=(seed,)) for seed in range(3)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        assert service.flush(timeout=3.0)
        assert service.get_readings(limit=1000)["total"] == 30
    finally:
        service.stop()


def test_queue_overflow_discards_oldest_and_counts(service: PersistenceService) -> None:
    service.stop()
    for index in range(CONFIG.queue_max_size + 1):
        service.enqueue(
            make_reading(measured_at=f"2026-01-01T12:00:{index:02d}.000Z")
        )
    assert service.discarded_readings == 1
    assert service._queue.qsize() == CONFIG.queue_max_size
    service.start()
    commit(service)


def test_enqueue_does_not_block_reader(service: PersistenceService) -> None:
    import time

    started = time.perf_counter()
    for _ in range(100):
        service.enqueue(make_reading())
    elapsed = time.perf_counter() - started
    assert elapsed < 0.5


def test_parse_utc_normalizes_to_utc() -> None:
    assert parse_utc("2026-01-01T12:00:00Z") == "2026-01-01T12:00:00.000Z"
    assert parse_utc("2026-01-01T13:00:00+01:00") == "2026-01-01T12:00:00.000Z"
    assert parse_utc("") is None
    with pytest.raises(ValueError):
        parse_utc("not-a-date")


def test_init_db_is_idempotent(tmp_path: Path) -> None:
    db_path = tmp_path / "schema.db"
    first = PersistenceService(CONFIG, db_path=db_path)
    first.stop()
    second = PersistenceService(CONFIG, db_path=db_path)
    second.stop()
    conn = sqlite3.connect(db_path)
    try:
        version = conn.execute("SELECT MAX(version) FROM schema_migrations").fetchone()[0]
    finally:
        conn.close()
    assert version == 1
