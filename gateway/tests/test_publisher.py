from __future__ import annotations

from dataclasses import replace
from types import SimpleNamespace

from gateway.config import GatewayConfig
from gateway.models import build_payload, parse_arduino_message
from gateway.mqtt_publisher import MqttPublisher


class FakeClient:
    def __init__(self) -> None:
        self.published: list[tuple[str, str, int]] = []
        self.loop_started = False
        self.stopped = False
        self.disconnected = False

    def tls_set(self, **kwargs: object) -> None:
        self.tls_options = kwargs

    def reconnect_delay_set(self, **kwargs: object) -> None:
        self.reconnect_options = kwargs

    def connect_async(self, endpoint: str, port: int, keepalive: int) -> None:
        self.endpoint = endpoint
        self.port = port
        self.keepalive = keepalive

    def loop_start(self) -> None:
        self.loop_started = True

    def loop_stop(self) -> None:
        self.stopped = True

    def disconnect(self) -> None:
        self.disconnected = True

    def publish(self, topic: str, payload: str, qos: int) -> SimpleNamespace:
        self.published.append((topic, payload, qos))
        return SimpleNamespace(rc=0)


def make_payload() -> object:
    return build_payload(
        parse_arduino_message('{"mq135_adc":100,"temperature_c":21.0,"humidity_pct":48.0}'),
        "airsense-uno-01",
    )


def test_enqueue_discards_oldest_when_queue_is_full(config: GatewayConfig) -> None:
    publisher = MqttPublisher(
        replace(config, queue_max_size=2),
        client_factory=FakeClient,
        sleep=lambda _: None,
    )
    first = make_payload()
    second = make_payload()
    third = make_payload()

    publisher.enqueue(first)
    publisher.enqueue(second)
    publisher.enqueue(third)

    assert [item.ingest_key for item in publisher._queue] == [second.ingest_key, third.ingest_key]


def test_start_configures_tls_and_reconnect(config: GatewayConfig) -> None:
    client = FakeClient()
    publisher = MqttPublisher(config, client_factory=lambda: client, sleep=lambda _: None)

    publisher.start()
    publisher.stop()

    assert client.loop_started is True
    assert client.stopped is True
    assert client.disconnected is True
    assert client.endpoint == config.iot_endpoint
    assert client.port == config.iot_port
    assert client.reconnect_options == {
        "min_delay": config.mqtt_reconnect_min_delay_seconds,
        "max_delay": config.mqtt_reconnect_max_delay_seconds,
    }
