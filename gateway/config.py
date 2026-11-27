from __future__ import annotations

import os
from dataclasses import dataclass

from dotenv import load_dotenv


def _env_str(name: str, default: str) -> str:
    return os.getenv(name, default).strip()


def _env_int(name: str, default: int, minimum: int | None = None, maximum: int | None = None) -> int:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    try:
        value = int(raw)
    except ValueError as exc:
        raise ValueError(f"{name} must be an integer") from exc
    if minimum is not None and value < minimum:
        raise ValueError(f"{name} must be at least {minimum}")
    if maximum is not None and value > maximum:
        raise ValueError(f"{name} must be at most {maximum}")
    return value


def _env_float(name: str, default: float, minimum: float | None = None) -> float:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    try:
        value = float(raw)
    except ValueError as exc:
        raise ValueError(f"{name} must be a number") from exc
    if minimum is not None and value < minimum:
        raise ValueError(f"{name} must be at least {minimum}")
    return value


@dataclass(frozen=True)
class GatewayConfig:
    arduino_port: str
    baudrate: int
    read_timeout_seconds: float
    reconnect_delay_seconds: float
    iot_endpoint: str
    iot_port: int
    iot_topic: str
    client_id: str
    cert_path: str
    key_path: str
    ca_path: str
    default_device_id: str
    queue_max_size: int
    publish_qos: int
    mqtt_reconnect_min_delay_seconds: int
    mqtt_reconnect_max_delay_seconds: int
    log_level: str

    @classmethod
    def from_env(cls) -> GatewayConfig:
        load_dotenv()

        default_device_id = _env_str("DEFAULT_DEVICE_ID", "airsense-uno-01")
        endpoint = _env_str("IOT_ENDPOINT", "")
        cert_path = _env_str("IOT_CERT_PATH", "")
        key_path = _env_str("IOT_KEY_PATH", "")
        ca_path = _env_str("IOT_CA_PATH", "")
        reconnect_min = _env_int("MQTT_RECONNECT_MIN_DELAY_SECONDS", 1, minimum=1)
        reconnect_max = _env_int("MQTT_RECONNECT_MAX_DELAY_SECONDS", 60, minimum=1)

        if not endpoint:
            raise ValueError("IOT_ENDPOINT is required")
        if not cert_path:
            raise ValueError("IOT_CERT_PATH is required")
        if not key_path:
            raise ValueError("IOT_KEY_PATH is required")
        if not ca_path:
            raise ValueError("IOT_CA_PATH is required")
        if reconnect_min > reconnect_max:
            raise ValueError("MQTT_RECONNECT_MIN_DELAY_SECONDS must be less than or equal to MQTT_RECONNECT_MAX_DELAY_SECONDS")

        return cls(
            arduino_port=_env_str("ARDUINO_PORT", "COM12"),
            baudrate=_env_int("ARDUINO_BAUDRATE", 115200, minimum=1),
            read_timeout_seconds=_env_float("ARDUINO_READ_TIMEOUT_SECONDS", 1.0, minimum=0.0),
            reconnect_delay_seconds=_env_float("ARDUINO_RECONNECT_DELAY_SECONDS", 1.0, minimum=0.0),
            iot_endpoint=endpoint,
            iot_port=_env_int("IOT_PORT", 8883, minimum=1, maximum=65535),
            iot_topic=_env_str("IOT_TOPIC", f"airsense/measurements/{default_device_id}"),
            client_id=_env_str("IOT_CLIENT_ID", default_device_id),
            cert_path=cert_path,
            key_path=key_path,
            ca_path=ca_path,
            default_device_id=default_device_id,
            queue_max_size=_env_int("GATEWAY_QUEUE_MAX_SIZE", 100, minimum=1),
            publish_qos=_env_int("MQTT_QOS", 1, minimum=0, maximum=2),
            mqtt_reconnect_min_delay_seconds=reconnect_min,
            mqtt_reconnect_max_delay_seconds=reconnect_max,
            log_level=_env_str("LOG_LEVEL", "INFO").upper(),
        )
