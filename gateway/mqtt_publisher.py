from __future__ import annotations

import logging
import ssl
import threading
import time
from collections import deque
from typing import Any

from gateway.config import GatewayConfig
from gateway.models import ReadingPayload

logger = logging.getLogger(__name__)


def _reason_value(reason: Any) -> int:
    try:
        return int(getattr(reason, "value", reason))
    except (TypeError, ValueError):
        return -1


class MqttPublisher:
    def __init__(
        self,
        config: GatewayConfig,
        client_factory: Any | None = None,
        sleep: Any = time.sleep,
    ) -> None:
        self._config = config
        self._client_factory = client_factory
        self._sleep = sleep
        self._queue: deque[ReadingPayload] = deque(maxlen=config.queue_max_size)
        self._lock = threading.Lock()
        self._connected = threading.Event()
        self._running = False
        self._client: Any | None = None
        self._worker_thread = threading.Thread(
            target=self._worker,
            name="mqtt-publisher",
            daemon=True,
        )

    def start(self) -> None:
        if self._running:
            return
        self._running = True
        self._prepare_client()
        self._worker_thread.start()

    def stop(self) -> None:
        if not self._running:
            return
        self._running = False
        if self._worker_thread.is_alive():
            self._worker_thread.join(timeout=5)
        if self._client is not None:
            loop_stop = getattr(self._client, "loop_stop", None)
            disconnect = getattr(self._client, "disconnect", None)
            if callable(loop_stop):
                loop_stop()
            if callable(disconnect):
                disconnect()

    def enqueue(self, payload: ReadingPayload) -> None:
        with self._lock:
            if len(self._queue) == self._queue.maxlen:
                dropped = self._queue.popleft()
                logger.warning(
                    "publish queue full; dropped ingest_key=%s",
                    dropped.ingest_key,
                )
            self._queue.append(payload)

    def _create_client(self) -> Any:
        if self._client_factory is not None:
            return self._client_factory()
        import paho.mqtt.client as mqtt

        return mqtt.Client(
            callback_api_version=mqtt.CallbackAPIVersion.VERSION2,
            client_id=self._config.client_id,
            protocol=mqtt.MQTTv311,
        )

    def _prepare_client(self) -> None:
        try:
            self._client = self._create_client()
            self._configure_callbacks(self._client)
            self._client.tls_set(
                ca_certs=self._config.ca_path,
                certfile=self._config.cert_path,
                keyfile=self._config.key_path,
                tls_version=ssl.PROTOCOL_TLS_CLIENT,
            )
            self._client.reconnect_delay_set(
                min_delay=self._config.mqtt_reconnect_min_delay_seconds,
                max_delay=self._config.mqtt_reconnect_max_delay_seconds,
            )
            self._client.connect_async(
                self._config.iot_endpoint,
                self._config.iot_port,
                keepalive=60,
            )
            self._client.loop_start()
            logger.info(
                "mqtt connecting endpoint=%s port=%s topic=%s",
                self._config.iot_endpoint,
                self._config.iot_port,
                self._config.iot_topic,
            )
        except Exception:
            self._connected.clear()
            logger.exception("mqtt setup failed; readings will be buffered")

    def _configure_callbacks(self, client: Any) -> None:
        client.on_connect = self._on_connect
        client.on_disconnect = self._on_disconnect

    def _on_connect(
        self,
        client: Any,
        userdata: Any,
        flags: Any,
        reason_code: Any,
        properties: Any | None = None,
    ) -> None:
        if _reason_value(reason_code) == 0:
            self._connected.set()
            logger.info("mqtt connected")
        else:
            self._connected.clear()
            logger.error("mqtt connect rejected reason=%s", reason_code)

    def _on_disconnect(
        self,
        client: Any,
        userdata: Any,
        disconnect_flags: Any,
        reason_code: Any,
        properties: Any | None = None,
    ) -> None:
        self._connected.clear()
        logger.warning("mqtt disconnected reason=%s", reason_code)

    def _worker(self) -> None:
        while self._running:
            payload: ReadingPayload | None = None
            with self._lock:
                if self._connected.is_set() and self._queue:
                    payload = self._queue.popleft()

            if payload is None:
                self._sleep(0.1)
                continue

            try:
                info = self._client.publish(
                    self._config.iot_topic,
                    payload.to_json(),
                    qos=self._config.publish_qos,
                )
                if _reason_value(getattr(info, "rc", 0)) != 0:
                    raise RuntimeError(f"publish failed rc={getattr(info, 'rc', 'unknown')}")
                logger.info(
                    "published reading ingest_key=%s topic=%s qos=%s",
                    payload.ingest_key,
                    self._config.iot_topic,
                    self._config.publish_qos,
                )
            except Exception as exc:
                self._requeue_front(payload)
                logger.warning(
                    "publish failed ingest_key=%s: %s",
                    payload.ingest_key,
                    exc,
                )

    def _requeue_front(self, payload: ReadingPayload) -> None:
        with self._lock:
            self._queue.appendleft(payload)
