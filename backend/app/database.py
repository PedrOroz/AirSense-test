from __future__ import annotations

import os
import sqlite3
from pathlib import Path

SCHEMA_VERSION = 1

INIT_SQL = """
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sensor_readings (
    id TEXT PRIMARY KEY,
    device_id TEXT NOT NULL,
    mq135_adc INTEGER NOT NULL CHECK (mq135_adc >= 0 AND mq135_adc <= 1023),
    temperature_c REAL NULL CHECK (temperature_c IS NULL OR (temperature_c >= -40.0 AND temperature_c <= 100.0)),
    humidity_pct REAL NULL CHECK (humidity_pct IS NULL OR (humidity_pct >= 0.0 AND humidity_pct <= 100.0)),
    measured_at TEXT NOT NULL,
    received_at TEXT NOT NULL,
    source TEXT NOT NULL CHECK (source = 'real'),
    ingest_key TEXT NOT NULL UNIQUE
);

CREATE INDEX IF NOT EXISTS idx_sensor_readings_measured_at
    ON sensor_readings (measured_at DESC);

CREATE INDEX IF NOT EXISTS idx_sensor_readings_device_measured_at
    ON sensor_readings (device_id, measured_at DESC);
"""


def resolve_db_path(raw_path: str, base_dir: Path | None = None) -> Path:
    p = Path(raw_path)
    if p.is_absolute():
        return p
    root = base_dir or Path(__file__).resolve().parent.parent
    return (root / p).resolve()


def get_connection(db_path: Path | str, busy_timeout_ms: int = 5000) -> sqlite3.Connection:
    path = Path(db_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), timeout=busy_timeout_ms / 1000.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute(f"PRAGMA busy_timeout = {int(busy_timeout_ms)};")
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db(db_path: Path | str, busy_timeout_ms: int = 5000) -> None:
    path = Path(db_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with get_connection(path, busy_timeout_ms) as conn:
        conn.executescript(INIT_SQL)
        cursor = conn.execute("SELECT MAX(version) FROM schema_migrations;")
        row = cursor.fetchone()
        current_version = row[0] if row and row[0] is not None else 0
        if current_version < SCHEMA_VERSION:
            from datetime import datetime, timezone
            now = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
            conn.execute(
                "INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?);",
                (SCHEMA_VERSION, now),
            )
            conn.commit()
