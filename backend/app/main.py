from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import Settings, load_settings
from .models import (
    ArduinoStatus,
    BackendStatus,
    HealthStatus,
    ReadingsStatus,
    SensorReading,
    SensorStatus,
)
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


settings = load_settings()
hub = ReadingHub()
reader = SerialReader(settings.serial, hub.publish)


@asynccontextmanager
async def lifespan(app: FastAPI):
    hub.attach(asyncio.get_running_loop())
    app.state.reader.start()
    try:
        yield
    finally:
        app.state.reader.stop()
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
