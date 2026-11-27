from __future__ import annotations

import json
import sys
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from botocore.exceptions import ClientError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import index


class FakeTable:
    def __init__(self, existing: set[str] | None = None) -> None:
        self.items: dict[str, dict[str, Any]] = {}
        self.existing = existing or set()

    def put_item(self, Item: dict[str, Any], ConditionExpression: Any) -> None:
        assert ConditionExpression is not None
        key = Item["ingest_key"]
        if key in self.existing:
            raise ClientError(
                {
                    "Error": {
                        "Code": "ConditionalCheckFailedException",
                        "Message": "duplicate ingest_key",
                    }
                },
                "PutItem",
            )
        self.items[key] = Item


def patch_table(monkeypatch: pytest.MonkeyPatch, table: FakeTable) -> None:
    monkeypatch.setenv("READINGS_TABLE_NAME", "airsense_readings")
    monkeypatch.setenv("DEFAULT_DEVICE_ID", "airsense-uno-01")
    monkeypatch.setattr(
        index.boto3,
        "resource",
        lambda service: SimpleNamespace(Table=lambda name: table),
    )


def payload(**overrides: Any) -> dict[str, Any]:
    value: dict[str, Any] = {
        "id": "reading-1",
        "device_id": "airsense-uno-01",
        "mq135_adc": 512,
        "temperature_c": 23.5,
        "humidity_pct": 48.2,
        "measured_at": "2026-11-27T12:00:00Z",
        "received_at": "2026-11-27T12:00:01Z",
        "source": "simulated",
        "ingest_key": "ingest-1",
    }
    value.update(overrides)
    return value


def test_handler_writes_physical_reading(monkeypatch: pytest.MonkeyPatch) -> None:
    table = FakeTable()
    patch_table(monkeypatch, table)

    response = index.handler({"payload": payload()}, None)
    body = json.loads(response["body"])

    assert response["statusCode"] == 200
    assert body["succeeded"] == 1
    assert body["results"][0]["outcome"] == "created"
    item = table.items["ingest-1"]
    assert item["source"] == "physical"
    assert item["mq135_adc"] == 512
    assert item["temperature_c"] == Decimal("23.5")
    assert item["measured_at"] == "2026-11-27T12:00:00.000Z"


def test_handler_rejects_invalid_adc(monkeypatch: pytest.MonkeyPatch) -> None:
    table = FakeTable()
    patch_table(monkeypatch, table)

    response = index.handler({"payload": payload(mq135_adc=1024)}, None)
    body = json.loads(response["body"])

    assert response["statusCode"] == 400
    assert body["results"][0]["error"] == "validation"
    assert table.items == {}


def test_handler_treats_duplicate_key_as_success(monkeypatch: pytest.MonkeyPatch) -> None:
    table = FakeTable(existing={"ingest-1"})
    patch_table(monkeypatch, table)

    response = index.handler({"payload": payload()}, None)
    body = json.loads(response["body"])

    assert response["statusCode"] == 200
    assert body["results"][0]["outcome"] == "duplicate"
