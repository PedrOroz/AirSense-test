from __future__ import annotations

import os
from dataclasses import dataclass

from dotenv import load_dotenv

load_dotenv()


def _int_env(name: str, default: int) -> int:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        return int(raw)
    except ValueError as exc:
        raise ValueError(f"{name} must be an integer, got {raw!r}") from exc


def _float_env(name: str, default: float) -> float:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        return float(raw)
    except ValueError as exc:
        raise ValueError(f"{name} must be a number, got {raw!r}") from exc


def _bool_env(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    value = raw.strip().lower()
    if value in ("1", "true", "yes", "on"):
        return True
    if value in ("0", "false", "no", "off"):
        return False
    raise ValueError(f"{name} must be a boolean, got {raw!r}")


@dataclass(frozen=True)
class SerialConfig:
    port: str
    baudrate: int
    read_timeout_seconds: float = 1.0
    reconnect_delay_seconds: float = 1.0
    stale_after_seconds: float = 30.0
    warmup_seconds: float = 30.0


@dataclass(frozen=True)
class ApiConfig:
    host: str = "127.0.0.1"
    port: int = 8000


@dataclass(frozen=True)
class DatabaseConfig:
    path: str = "data/airsense.db"
    default_device_id: str = "airsense-default"
    queue_max_size: int = 5000
    batch_size: int = 50
    busy_timeout_ms: int = 5000


@dataclass(frozen=True)
class ChatConfig:
    api_url: str | None = None
    timeout_seconds: float = 30.0


@dataclass(frozen=True)
class IotConfig:
    enabled: bool = False
    endpoint: str = ""
    port: int = 8883
    topic: str = ""
    client_id: str = ""
    cert_path: str = ""
    key_path: str = ""
    ca_path: str = ""
    qos: int = 1
    queue_max_size: int = 100
    reconnect_min_delay_seconds: int = 1
    reconnect_max_delay_seconds: int = 60


@dataclass(frozen=True)
class Settings:
    serial: SerialConfig
    api: ApiConfig
    database: DatabaseConfig
    chat: ChatConfig
    iot: IotConfig


def load_settings() -> Settings:
    iot = IotConfig(
        enabled=_bool_env("IOT_PUBLISH_ENABLED", False),
        endpoint=(os.getenv("IOT_ENDPOINT") or "").strip(),
        port=_int_env("IOT_PORT", 8883),
        topic=(os.getenv("IOT_TOPIC") or f"airsense/measurements/{os.getenv('DEFAULT_DEVICE_ID', 'airsense-default')}").strip(),
        client_id=(os.getenv("IOT_CLIENT_ID") or os.getenv("DEFAULT_DEVICE_ID") or "airsense-default").strip(),
        cert_path=(os.getenv("IOT_CERT_PATH") or "").strip(),
        key_path=(os.getenv("IOT_KEY_PATH") or "").strip(),
        ca_path=(os.getenv("IOT_CA_PATH") or "").strip(),
        qos=_int_env("IOT_QOS", 1),
        queue_max_size=_int_env("IOT_QUEUE_MAX_SIZE", 100),
        reconnect_min_delay_seconds=_int_env("MQTT_RECONNECT_MIN_DELAY_SECONDS", 1),
        reconnect_max_delay_seconds=_int_env("MQTT_RECONNECT_MAX_DELAY_SECONDS", 60),
    )
    if iot.enabled and not all((iot.endpoint, iot.cert_path, iot.key_path, iot.ca_path)):
        raise ValueError("IOT_ENDPOINT, IOT_CERT_PATH, IOT_KEY_PATH and IOT_CA_PATH are required when IOT_PUBLISH_ENABLED is true")

    return Settings(
        serial=SerialConfig(
            port=os.getenv("ARDUINO_PORT", "COM12"),
            baudrate=_int_env("ARDUINO_BAUDRATE", 115200),
            read_timeout_seconds=_float_env("ARDUINO_READ_TIMEOUT_SECONDS", 1.0),
            reconnect_delay_seconds=_float_env("ARDUINO_RECONNECT_DELAY_SECONDS", 1.0),
            stale_after_seconds=_float_env("STALE_AFTER_SECONDS", 30.0),
            warmup_seconds=_float_env("WARMUP_SECONDS", 30.0),
        ),
        api=ApiConfig(
            host=os.getenv("API_HOST", "127.0.0.1"),
            port=_int_env("API_PORT", 8000),
        ),
        database=DatabaseConfig(
            path=os.getenv("DATABASE_PATH", "data/airsense.db"),
            default_device_id=os.getenv("DEFAULT_DEVICE_ID", "airsense-default"),
            queue_max_size=_int_env("DATABASE_QUEUE_MAX_SIZE", 5000),
            batch_size=_int_env("DATABASE_BATCH_SIZE", 50),
            busy_timeout_ms=_int_env("DATABASE_BUSY_TIMEOUT_MS", 5000),
        ),
        chat=ChatConfig(
            api_url=(os.getenv("CHAT_API_URL") or "").strip() or None,
            timeout_seconds=_float_env("CHAT_TIMEOUT_SECONDS", 30.0),
        ),
        iot=iot,
    )
