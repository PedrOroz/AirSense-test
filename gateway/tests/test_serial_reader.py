from __future__ import annotations

import logging

from gateway.config import GatewayConfig
from gateway.models import ReadingPayload
from gateway.serial_reader import SerialReader


def test_handle_line_enqueues_valid_reading(
    config: GatewayConfig,
    caplog: object,
) -> None:
    captured: list[ReadingPayload] = []
    reader = SerialReader(config, captured.append, serial_factory=lambda: None, sleep=lambda _: None)

    with caplog.at_level(logging.WARNING):
        reader._handle_line(b'{"mq135_adc":321,"temperature_c":22.4,"humidity_pct":47.8}\n')

    assert len(captured) == 1
    assert captured[0].mq135_adc == 321
    assert captured[0].device_id == "airsense-uno-01"
    assert "invalid serial message" not in caplog.text


def test_handle_line_logs_invalid_reading(config: GatewayConfig, caplog: object) -> None:
    captured: list[ReadingPayload] = []
    reader = SerialReader(config, captured.append, serial_factory=lambda: None, sleep=lambda _: None)

    with caplog.at_level(logging.WARNING):
        reader._handle_line(b'{"mq135_adc":4096}')

    assert captured == []
    assert "invalid serial message" in caplog.text
    assert '{"mq135_adc":4096}' in caplog.text
