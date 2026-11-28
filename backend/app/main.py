from __future__ import annotations

import asyncio
import sqlite3
import uuid
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import FastAPI, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse

from gateway.config import GatewayConfig
from gateway.models import ReadingPayload
from gateway.mqtt_publisher import MqttPublisher

from .chat_service import ChatError, ChatService
from .config import Settings, load_settings
from .models import (
    ArduinoStatus,
    BackendStatus,
    ChatRequest,
    ChatResponse,
    HealthStatus,
    HistoryPageResponse,
    HistoryStatsResponse,
    HistorySummaryResponse,
    PersistableReading,
    ReadingsStatus,
    SensorReading,
    SensorStatus,
)
from .persistence_service import PersistenceService, parse_utc
from .serial_reader import SerialReader


class ReadingHub:
    def __init__(self) -> None:
        self._clients: set[WebSocket] = set()
        self._loop: asyncio.AbstractEventLoop | None = None

    def attach(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    def add(self, client: WebSocket) -> None:
        self._clients.add(client)

    def remove(self, client: WebSocket) -> None:
        self._clients.discard(client)

    def clear(self) -> None:
        self._clients.clear()
        self._loop = None

    @property
    def client_count(self) -> int:
        return len(self._clients)

    def publish(self, reading: SensorReading) -> None:
        if self._loop is None:
            return
        asyncio.run_coroutine_threadsafe(self._broadcast(reading), self._loop)

    async def _broadcast(self, reading: SensorReading) -> None:
        payload = reading.model_dump()
        disconnected = []
        for client in list(self._clients):
            try:
                await client.send_json(payload)
            except Exception:
                disconnected.append(client)
        for client in disconnected:
            self._clients.discard(client)


def build_mqtt_publisher(settings: Settings) -> MqttPublisher | None:
    if not settings.iot.enabled:
        return None
    gateway_config = GatewayConfig(
        arduino_port=settings.serial.port,
        baudrate=settings.serial.baudrate,
        read_timeout_seconds=settings.serial.read_timeout_seconds,
        reconnect_delay_seconds=settings.serial.reconnect_delay_seconds,
        iot_endpoint=settings.iot.endpoint,
        iot_port=settings.iot.port,
        iot_topic=settings.iot.topic,
        client_id=settings.iot.client_id,
        cert_path=settings.iot.cert_path,
        key_path=settings.iot.key_path,
        ca_path=settings.iot.ca_path,
        default_device_id=settings.database.default_device_id,
        queue_max_size=settings.iot.queue_max_size,
        publish_qos=settings.iot.qos,
        mqtt_reconnect_min_delay_seconds=settings.iot.reconnect_min_delay_seconds,
        mqtt_reconnect_max_delay_seconds=settings.iot.reconnect_max_delay_seconds,
        log_level="INFO",
    )
    return MqttPublisher(gateway_config)


def build_status(reader: SerialReader, settings: Settings) -> SensorStatus:
    state, serial_open, last_timestamp, stale = reader.get_status()
    return SensorStatus(
        backend=BackendStatus(status="running"),
        arduino=ArduinoStatus(port=settings.serial.port, state=state, serialOpen=serial_open),
        readings=ReadingsStatus(
            available=last_timestamp is not None,
            lastTimestamp=last_timestamp,
            stale=stale,
        ),
    )


HistoryMetric = Literal["mq135", "temperature", "humidity"]

settings = load_settings()
hub = ReadingHub()
persistence = PersistenceService(settings.database)
chat = ChatService(settings.chat.api_url, settings.chat.timeout_seconds)
mqtt_publisher = build_mqtt_publisher(settings)


def on_reading(reading: SensorReading) -> None:
    hub.publish(reading)
    device_id = settings.database.default_device_id
    persistable = PersistableReading(
        id=str(uuid.uuid4()),
        device_id=device_id,
        mq135_adc=reading.mq135,
        temperature_c=reading.temperature,
        humidity_pct=reading.humidity,
        measured_at=reading.timestamp,
        received_at=reading.timestamp,
        source="real",
        ingest_key=str(uuid.uuid4()),
    )
    app.state.persistence.enqueue(persistable)
    publisher = getattr(app.state, "mqtt_publisher", None)
    if publisher is not None:
        publisher.enqueue(
            ReadingPayload(
                id=persistable.id,
                device_id=persistable.device_id,
                mq135_adc=persistable.mq135_adc,
                temperature_c=persistable.temperature_c,
                humidity_pct=persistable.humidity_pct,
                measured_at=persistable.measured_at,
                received_at=persistable.received_at,
                source="physical",
                ingest_key=persistable.ingest_key,
            )
        )


reader = SerialReader(settings.serial, on_reading)


@asynccontextmanager
async def lifespan(app: FastAPI):
    hub.attach(asyncio.get_running_loop())
    app.state.persistence.start()
    publisher = getattr(app.state, "mqtt_publisher", None)
    if publisher is not None:
        publisher.start()
    app.state.reader.start()
    try:
        yield
    finally:
        app.state.reader.stop()
        if publisher is not None:
            publisher.stop()
        app.state.persistence.stop()
        hub.clear()


app = FastAPI(title="AirSense local sensor API", version="0.1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.state.settings = settings
app.state.hub = hub
app.state.reader = reader
app.state.persistence = persistence
app.state.chat = chat
app.state.mqtt_publisher = mqtt_publisher


def history_filters(
    device_id: str | None,
    start: str | None,
    end: str | None,
) -> tuple[str | None, str | None, str | None]:
    try:
        parsed_start = parse_utc(start)
        parsed_end = parse_utc(end)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if parsed_start and parsed_end and parsed_start > parsed_end:
        raise HTTPException(status_code=400, detail="start must not be after end")
    return device_id or None, parsed_start, parsed_end


@app.get("/api/health", response_model=HealthStatus)
def health() -> HealthStatus:
    return HealthStatus(status="ok")


@app.get("/api/sensors/latest", response_model=SensorReading)
def latest(request: Request):
    reading: SensorReading | None = request.app.state.reader.get_latest()
    if reading is None:
        return JSONResponse(
            status_code=503,
            content={
                "code": "NO_READING_AVAILABLE",
                "detail": "No valid reading received from Arduino yet",
            },
        )
    return reading.model_dump()


@app.get("/api/sensors/status", response_model=SensorStatus)
def status(request: Request) -> SensorStatus:
    return build_status(request.app.state.reader, request.app.state.settings)


@app.post("/api/chat", response_model=ChatResponse)
async def chat_message(request: Request, payload: ChatRequest) -> ChatResponse | JSONResponse:
    service: ChatService = request.app.state.chat
    try:
        return await service.ask(
            payload.message,
            [entry.model_dump() for entry in payload.history],
            payload.device_id,
        )
    except ChatError as exc:
        return JSONResponse(
            status_code=exc.status_code,
            content={"code": exc.code, "detail": exc.message},
        )


@app.get("/api/history/readings", response_model=HistoryPageResponse)
def history_readings(
    request: Request,
    device_id: str | None = None,
    start: str | None = None,
    end: str | None = None,
    metric: HistoryMetric | None = None,
    limit: int = Query(default=100, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
) -> HistoryPageResponse:
    device_id, parsed_start, parsed_end = history_filters(device_id, start, end)
    try:
        return request.app.state.persistence.get_readings(
            device_id=device_id,
            start=parsed_start,
            end=parsed_end,
            metric=metric,
            limit=limit,
            offset=offset,
        )
    except (sqlite3.Error, OSError) as exc:
        raise HTTPException(status_code=500, detail="history query failed") from exc


@app.get("/api/history/stats", response_model=HistoryStatsResponse)
def history_stats(
    request: Request,
    device_id: str | None = None,
    start: str | None = None,
    end: str | None = None,
) -> HistoryStatsResponse:
    device_id, parsed_start, parsed_end = history_filters(device_id, start, end)
    try:
        return request.app.state.persistence.get_stats(
            device_id=device_id,
            start=parsed_start,
            end=parsed_end,
        )
    except (sqlite3.Error, OSError) as exc:
        raise HTTPException(status_code=500, detail="history stats failed") from exc


@app.get("/api/history/export")
def history_export(
    request: Request,
    device_id: str | None = None,
    start: str | None = None,
    end: str | None = None,
    metric: HistoryMetric | None = None,
) -> StreamingResponse:
    device_id, parsed_start, parsed_end = history_filters(device_id, start, end)
    try:
        content = request.app.state.persistence.iter_export_csv(
            device_id=device_id,
            start=parsed_start,
            end=parsed_end,
            metric=metric,
        )
    except (sqlite3.Error, OSError) as exc:
        raise HTTPException(status_code=500, detail="history export failed") from exc
    return StreamingResponse(
        content=content,
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="airsense_history.csv"'},
    )


@app.get("/api/history/summary", response_model=HistorySummaryResponse)
def history_summary(
    request: Request,
    device_id: str | None = None,
) -> HistorySummaryResponse:
    try:
        return request.app.state.persistence.get_summary(device_id=device_id or None)
    except (sqlite3.Error, OSError) as exc:
        raise HTTPException(status_code=500, detail="history summary failed") from exc


@app.websocket("/ws/sensors")
async def sensors_socket(client: WebSocket) -> None:
    await client.accept()
    current_hub: ReadingHub = client.app.state.hub
    current_reader: SerialReader = client.app.state.reader
    current_hub.add(client)
    latest_reading = current_reader.get_latest()
    if latest_reading is not None:
        await client.send_json(latest_reading.model_dump())
    try:
        while True:
            await client.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        current_hub.remove(client)
