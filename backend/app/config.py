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
class Settings:
    serial: SerialConfig
    api: ApiConfig


def load_settings() -> Settings:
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
    )
