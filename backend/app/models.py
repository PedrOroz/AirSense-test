from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, field_validator

ConnectionStatus = Literal["CONNECTED", "SIMULATED", "DISCONNECTED"]
SensorState = Literal["WARMING_UP", "AVAILABLE", "DISCONNECTED"]
Trend = Literal["INCREASING", "STABLE", "DECREASING"]
ArduinoState = Literal["connected", "awaiting_data", "reconnecting", "disconnected"]

MQ135_MIN = 0
MQ135_MAX = 1023


class ArduinoMessage(BaseModel):
    model_config = {"extra": "ignore"}

    device_id: str | None = Field(default=None, strict=True)
    mq135_adc: int = Field(strict=True, ge=MQ135_MIN, le=MQ135_MAX)
    temperature_c: float | None = Field(default=None, strict=True)
    humidity_pct: float | None = Field(default=None, strict=True)

    @field_validator("temperature_c", "humidity_pct", mode="before")
    @classmethod
    def _numeric_or_leave(cls, value: object) -> object:
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            return value
        return float(value)


class Trends(BaseModel):
    mq135: Trend
    temperature: Trend
    humidity: Trend


class SensorReading(BaseModel):
    mq135: int = Field(
        description="Raw ADC integer (0–1023) — analog index only. Never ppm, CO2 or AQI."
    )
    temperature: float | None = Field(
        description="Degrees Celsius. Null means the DHT11 supplied no valid reading; never zero."
    )
    humidity: float | None = Field(
        description="Percent RH. Null means the DHT11 supplied no valid reading; never zero."
    )
    timestamp: str = Field(description="ISO 8601 instant of the MQ-135 reading.")
    connectionStatus: ConnectionStatus
    sensorState: SensorState
    trends: Trends


class BackendStatus(BaseModel):
    status: Literal["running"]
    service: Literal["airsense-backend"] = "airsense-backend"


class ArduinoStatus(BaseModel):
    port: str
    state: ArduinoState
    serialOpen: bool


class ReadingsStatus(BaseModel):
    available: bool
    lastTimestamp: str | None
    stale: bool


class SensorStatus(BaseModel):
    backend: BackendStatus
    arduino: ArduinoStatus
    readings: ReadingsStatus


class HealthStatus(BaseModel):
    status: Literal["ok"]
    service: Literal["airsense-backend"] = "airsense-backend"


class ChatHistoryEntry(BaseModel):
    model_config = {"extra": "forbid"}

    role: Literal["user", "assistant"]
    text: str = Field(min_length=1, max_length=4000)


class ChatRequest(BaseModel):
    model_config = {"extra": "forbid"}

    message: str = Field(min_length=1, max_length=4000)
    history: list[ChatHistoryEntry] = Field(default_factory=list, max_length=20)
    device_id: str | None = Field(default=None, max_length=128)


class ChatResponse(BaseModel):
    reply: str


class PersistableReading(BaseModel):
    model_config = {"extra": "forbid"}

    id: str = Field(description="UUID v4 identifier")
    device_id: str = Field(description="Identifier of the device reporting the measurement")
    mq135_adc: int = Field(ge=MQ135_MIN, le=MQ135_MAX, description="Raw ADC integer 0-1023")
    temperature_c: float | None = Field(default=None, description="Degrees Celsius or None if DHT11 unavailable")
    humidity_pct: float | None = Field(default=None, description="Percent RH or None if DHT11 unavailable")
    measured_at: str = Field(description="ISO 8601 UTC timestamp")
    received_at: str = Field(description="ISO 8601 UTC timestamp")
    source: Literal["real"] = "real"
    ingest_key: str = Field(description="Unique key to prevent duplicate writes on retry")


class HistoricalReading(BaseModel):
    id: str
    device_id: str
    mq135_adc: int
    temperature_c: float | None
    humidity_pct: float | None
    measured_at: str
    received_at: str
    source: Literal["real"]


class HistoryPageResponse(BaseModel):
    items: list[HistoricalReading]
    total: int
    limit: int
    offset: int
    has_more: bool


class MetricStats(BaseModel):
    count: int
    avg: float | None
    min: float | None
    max: float | None


class HistoryStatsResponse(BaseModel):
    device_id: str | None
    start: str | None
    end: str | None
    total_readings: int
    first_measured_at: str | None
    last_measured_at: str | None
    metrics: dict[str, MetricStats]


class HistorySummaryResponse(BaseModel):
    total_readings: int
    devices: list[str]
    first_measured_at: str | None
    last_measured_at: str | None
    latest_reading: HistoricalReading | None
    stats: dict[str, MetricStats]
