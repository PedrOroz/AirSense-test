from __future__ import annotations

import csv
import io
import logging
import queue
import sqlite3
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable

from .config import DatabaseConfig
from .database import get_connection, init_db, resolve_db_path
from .models import PersistableReading

logger = logging.getLogger(__name__)

METRIC_COLUMNS = {
    "mq135": "mq135_adc",
    "temperature": "temperature_c",
    "humidity": "humidity_pct",
}

INSERT_SQL = """
INSERT INTO sensor_readings (
    id, device_id, mq135_adc, temperature_c, humidity_pct,
    measured_at, received_at, source, ingest_key
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(ingest_key) DO NOTHING;
"""

READING_COLUMNS = (
    "id",
    "device_id",
    "mq135_adc",
    "temperature_c",
    "humidity_pct",
    "measured_at",
    "received_at",
    "source",
)


def parse_utc(raw: str | None) -> str | None:
    if raw is None or raw.strip() == "":
        return None
    value = raw.strip().replace("Z", "+00:00")
    try:
        instant = datetime.fromisoformat(value)
    except ValueError as exc:
        raise ValueError(f"invalid ISO 8601 timestamp: {raw!r}") from exc
    if instant.tzinfo is None:
        instant = instant.replace(tzinfo=timezone.utc)
    return (
        instant.astimezone(timezone.utc)
        .isoformat(timespec="milliseconds")
        .replace("+00:00", "Z")
    )


class PersistenceService:
    def __init__(
        self,
        config: DatabaseConfig,
        *,
        db_path: Path | str | None = None,
        on_error: Callable[[str], None] | None = None,
    ) -> None:
        self._config = config
        self._path = resolve_db_path(str(db_path if db_path is not None else config.path))
        self._queue: queue.Queue[PersistableReading | None] = queue.Queue(
            maxsize=max(1, config.queue_max_size)
        )
        self._discarded = 0
        self._pending = 0
        self._lock = threading.Lock()
        self._running = False
        self._writing = False
        self._thread: threading.Thread | None = None
        self._on_error = on_error
        init_db(self._path, config.busy_timeout_ms)

    @property
    def db_path(self) -> Path:
        return self._path

    @property
    def discarded_readings(self) -> int:
        with self._lock:
            return self._discarded

    def start(self) -> None:
        with self._lock:
            if self._running:
                return
            self._running = True
            self._thread = threading.Thread(
                target=self._run, name="airsense-persistence-writer", daemon=True
            )
            self._thread.start()

    def stop(self, timeout: float = 5.0) -> None:
        with self._lock:
            if not self._running:
                return
            self._running = False
            thread = self._thread
        if thread is not None:
            thread.join(timeout=timeout)
        with self._lock:
            self._thread = None

    def enqueue(self, reading: PersistableReading) -> None:
        if reading.source != "real":
            logger.warning("refusing to persist non-real reading (source=%s)", reading.source)
            return
        try:
            self._queue.put_nowait(reading)
            return
        except queue.Full:
            pass
        try:
            self._queue.get_nowait()
        except queue.Empty:
            pass
        with self._lock:
            self._discarded += 1
            discarded = self._discarded
        logger.warning(
            "persistence queue full: discarded oldest pending reading (total discarded=%d)",
            discarded,
        )
        try:
            self._queue.put_nowait(reading)
        except queue.Full:
            with self._lock:
                self._discarded += 1
            self._report_error("persistence queue full: reading dropped")

    def flush(self, timeout: float = 5.0) -> bool:
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            with self._lock:
                idle = self._pending == 0 and not self._writing
            if idle and self._queue.empty():
                return True
            time.sleep(0.005)
        return False

    def _run(self) -> None:
        batch: list[PersistableReading] = []
        while True:
            with self._lock:
                running = self._running
            if not running and self._queue.empty() and not batch:
                break
            try:
                item = self._queue.get(timeout=0.05)
            except queue.Empty:
                if batch:
                    self._write_batch(batch)
                    with self._lock:
                        self._pending -= len(batch)
                    batch = []
                continue
            if item is None:
                break
            batch.append(item)
            with self._lock:
                self._pending += 1
            if len(batch) >= self._config.batch_size:
                self._write_batch(batch)
                with self._lock:
                    self._pending -= len(batch)
                batch = []
        if batch:
            self._write_batch(batch)
            with self._lock:
                self._pending -= len(batch)

    def _write_batch(self, readings: list[PersistableReading]) -> None:
        with self._lock:
            self._writing = True
        try:
            conn = get_connection(self._path, self._config.busy_timeout_ms)
            try:
                with conn:
                    conn.executemany(
                        INSERT_SQL,
                        [
                            (
                                reading.id,
                                reading.device_id,
                                reading.mq135_adc,
                                reading.temperature_c,
                                reading.humidity_pct,
                                reading.measured_at,
                                reading.received_at,
                                reading.source,
                                reading.ingest_key,
                            )
                            for reading in readings
                        ],
                    )
            finally:
                conn.close()
        except (sqlite3.Error, OSError) as exc:
            message = f"failed to persist {len(readings)} reading(s): {exc}"
            logger.exception(message)
            self._report_error(message)
        finally:
            with self._lock:
                self._writing = False

    def _report_error(self, message: str) -> None:
        if self._on_error is not None:
            try:
                self._on_error(message)
            except Exception:
                logger.exception("persistence error callback failed")

    def _connect(self):
        return get_connection(self._path, self._config.busy_timeout_ms)

    def _filters(
        self,
        *,
        device_id: str | None,
        start: str | None,
        end: str | None,
    ) -> tuple[list[str], list[object]]:
        clauses: list[str] = []
        params: list[object] = []
        if device_id:
            clauses.append("device_id = ?")
            params.append(device_id)
        if start:
            clauses.append("measured_at >= ?")
            params.append(start)
        if end:
            clauses.append("measured_at <= ?")
            params.append(end)
        return clauses, params

    def get_readings(
        self,
        *,
        device_id: str | None = None,
        start: str | None = None,
        end: str | None = None,
        metric: str | None = None,
        limit: int = 100,
        offset: int = 0,
    ) -> dict:
        clauses, params = self._filters(device_id=device_id, start=start, end=end)
        if metric and metric in METRIC_COLUMNS:
            clauses.append(f"{METRIC_COLUMNS[metric]} IS NOT NULL")
        where = f" WHERE {' AND '.join(clauses)}" if clauses else ""
        conn = self._connect()
        try:
            total = conn.execute(
                f"SELECT COUNT(*) FROM sensor_readings{where}", params
            ).fetchone()[0]
            rows = conn.execute(
                f"SELECT {', '.join(READING_COLUMNS)} FROM sensor_readings{where}"
                " ORDER BY measured_at ASC, rowid ASC LIMIT ? OFFSET ?",
                [*params, limit, offset],
            ).fetchall()
        finally:
            conn.close()
        items = [dict(row) for row in rows]
        return {
            "items": items,
            "total": int(total),
            "limit": limit,
            "offset": offset,
            "has_more": offset + len(items) < int(total),
        }

    def get_stats(
        self,
        *,
        device_id: str | None = None,
        start: str | None = None,
        end: str | None = None,
    ) -> dict:
        clauses, params = self._filters(device_id=device_id, start=start, end=end)
        where = f" WHERE {' AND '.join(clauses)}" if clauses else ""
        conn = self._connect()
        try:
            total = conn.execute(
                f"SELECT COUNT(*) FROM sensor_readings{where}", params
            ).fetchone()[0]
            bounds = conn.execute(
                f"SELECT MIN(measured_at), MAX(measured_at) FROM sensor_readings{where}", params
            ).fetchone()
            metrics: dict[str, dict] = {}
            for name, column in METRIC_COLUMNS.items():
                metric_clause = f"{column} IS NOT NULL"
                metric_where = (
                    f"{where} AND {metric_clause}" if clauses else f" WHERE {metric_clause}"
                )
                row = conn.execute(
                    f"SELECT COUNT({column}), AVG({column}), MIN({column}), MAX({column})"
                    f" FROM sensor_readings{metric_where}",
                    params,
                ).fetchone()
                metrics[name] = {
                    "count": int(row[0]),
                    "avg": row[1],
                    "min": row[2],
                    "max": row[3],
                }
        finally:
            conn.close()
        return {
            "device_id": device_id,
            "start": start,
            "end": end,
            "total_readings": int(total),
            "first_measured_at": bounds[0],
            "last_measured_at": bounds[1],
            "metrics": metrics,
        }

    def iter_export_csv(
        self,
        *,
        device_id: str | None = None,
        start: str | None = None,
        end: str | None = None,
        metric: str | None = None,
    ):
        clauses, params = self._filters(device_id=device_id, start=start, end=end)
        if metric and metric in METRIC_COLUMNS:
            clauses.append(f"{METRIC_COLUMNS[metric]} IS NOT NULL")
        where = f" WHERE {' AND '.join(clauses)}" if clauses else ""
        conn = self._connect()
        try:
            output = io.StringIO()
            writer = csv.writer(output, lineterminator="\n")
            writer.writerow(READING_COLUMNS)
            yield output.getvalue()
            cursor = conn.execute(
                f"SELECT {', '.join(READING_COLUMNS)} FROM sensor_readings{where}"
                " ORDER BY measured_at ASC, rowid ASC",
                params,
            )
            for row in cursor:
                output.seek(0)
                output.truncate(0)
                writer.writerow(
                    ["" if row[column] is None else row[column] for column in READING_COLUMNS]
                )
                yield output.getvalue()
        finally:
            conn.close()

    def export_csv(
        self,
        *,
        device_id: str | None = None,
        start: str | None = None,
        end: str | None = None,
        metric: str | None = None,
    ) -> str:
        return "".join(
            self.iter_export_csv(
                device_id=device_id, start=start, end=end, metric=metric
            )
        )

    def get_summary(self, *, device_id: str | None = None) -> dict:
        conn = self._connect()
        try:
            if device_id:
                devices = [
                    row[0]
                    for row in conn.execute(
                        "SELECT DISTINCT device_id FROM sensor_readings WHERE device_id = ?"
                        " ORDER BY device_id",
                        (device_id,),
                    ).fetchall()
                ]
                bounds = conn.execute(
                    "SELECT MIN(measured_at), MAX(measured_at), COUNT(*) FROM sensor_readings"
                    " WHERE device_id = ?",
                    (device_id,),
                ).fetchone()
                latest_row = conn.execute(
                    "SELECT * FROM sensor_readings WHERE device_id = ?"
                    " ORDER BY measured_at DESC, rowid DESC LIMIT 1",
                    (device_id,),
                ).fetchone()
            else:
                devices = [
                    row[0]
                    for row in conn.execute(
                        "SELECT DISTINCT device_id FROM sensor_readings ORDER BY device_id"
                    ).fetchall()
                ]
                bounds = conn.execute(
                    "SELECT MIN(measured_at), MAX(measured_at), COUNT(*) FROM sensor_readings"
                ).fetchone()
                latest_row = conn.execute(
                    "SELECT * FROM sensor_readings ORDER BY measured_at DESC, rowid DESC LIMIT 1"
                ).fetchone()
        finally:
            conn.close()
        latest = (
            {column: latest_row[column] for column in READING_COLUMNS} if latest_row else None
        )
        return {
            "total_readings": int(bounds[2]),
            "devices": devices,
            "first_measured_at": bounds[0],
            "last_measured_at": bounds[1],
            "latest_reading": latest,
            "stats": self.get_stats(device_id=device_id)["metrics"],
        }
