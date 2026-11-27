from __future__ import annotations

import pytest

from gateway.config import GatewayConfig


@pytest.fixture
def config() -> GatewayConfig:
    return GatewayConfig(
        arduino_port="COM12",
        baudrate=115200,
        read_timeout_seconds=1.0,
        reconnect_delay_seconds=1.0,
        iot_endpoint="example-ats.iot.us-east-1.amazonaws.com",
        iot_port=8883,
        iot_topic="airsense/measurements/airsense-uno-01",
        client_id="airsense-uno-01",
        cert_path="cert.pem",
        key_path="key.pem",
        ca_path="ca.pem",
        default_device_id="airsense-uno-01",
        queue_max_size=100,
        publish_qos=1,
        mqtt_reconnect_min_delay_seconds=1,
        mqtt_reconnect_max_delay_seconds=60,
        log_level="INFO",
    )
