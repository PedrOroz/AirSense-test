from __future__ import annotations

import logging
import threading
import time
from typing import Any

from gateway.config import GatewayConfig
from gateway.models import MessageValidationError, build_payload, parse_arduino_message

logger = logging.getLogger(__name__)


class SerialReader:
    def __init__(
        self,
        config: GatewayConfig,
        on_reading: Any,
        serial_factory: Any | None = None,
        sleep: Any = time.sleep,
    ) -> None:
        self._config = config
        self._on_reading = on_reading
        self._serial_factory = serial_factory
        self._sleep = sleep
        self._running = False
        self._thread = threading.Thread(target=self._run, name="serial-reader", daemon=True)

    def start(self) -> None:
        if self._running:
            return
        self._running = True
        self._thread.start()

    def stop(self) -> None:
        self._running = False
        if self._thread.is_alive():
            self._thread.join(timeout=5)

    def _factory(self) -> Any:
        if self._serial_factory is not None:
            return self._serial_factory
        import serial

        return serial.Serial

    def _run(self) -> None:
        factory = self._factory()
        while self._running:
            try:
                with factory(
                    port=self._config.arduino_port,
                    baudrate=self._config.baudrate,
                    timeout=self._config.read_timeout_seconds,
                    write_timeout=1,
                ) as connection:
                    logger.info(
                        "serial connected port=%s baudrate=%s",
                        self._config.arduino_port,
                        self._config.baudrate,
                    )
                    while self._running:
                        raw = connection.readline()
                        if not raw:
                            continue
                        self._handle_line(raw)
            except Exception as exc:
                logger.error(
                    "serial connection failed port=%s: %s",
                    self._config.arduino_port,
                    exc,
                )
                self._sleep(self._config.reconnect_delay_seconds)

    def _handle_line(self, raw: Any) -> None:
        if isinstance(raw, bytes):
            text = raw.decode("utf-8", errors="replace").strip()
        else:
            text = str(raw).strip()
        if not text:
            return

        try:
            message = parse_arduino_message(text)
        except MessageValidationError as exc:
            logger.warning("invalid serial message: %s | %s", exc, text)
            return

        payload = build_payload(message, self._config.default_device_id)
        self._on_reading(payload)
