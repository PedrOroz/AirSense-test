from __future__ import annotations

import asyncio

import httpx
import pytest
from fastapi.testclient import TestClient

from app.chat_service import ChatError, ChatService
from app.main import app


@pytest.fixture
def chat_client():
    original = app.state.chat
    captured: dict[str, object] = {}

    def make(handler) -> TestClient:
        async_client = httpx.AsyncClient(
            transport=httpx.MockTransport(handler),
            base_url="https://chat.example",
        )
        app.state.chat = ChatService("https://chat.example/", client=async_client)
        client = TestClient(app)
        captured["async_client"] = async_client
        return client

    yield make, captured

    app.state.chat = original
    async_client = captured.get("async_client")
    if isinstance(async_client, httpx.AsyncClient):
        asyncio.run(async_client.aclose())


def test_chat_forwards_message_history_and_device(chat_client) -> None:
    seen: dict[str, object] = {}

    async def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        seen["body"] = request.content.decode("utf-8")
        return httpx.Response(200, json={"reply": "  La lectura es 105.  "})

    make, _ = chat_client
    client = make(handler)
    response = client.post(
        "/api/chat",
        json={
            "message": "¿Cuál es la lectura?",
            "history": [{"role": "user", "text": "Hola"}],
            "device_id": "airsense-uno-01",
        },
    )

    assert response.status_code == 200
    assert response.json() == {"reply": "La lectura es 105."}
    assert seen["url"] == "https://chat.example/chat"
    assert '"device_id":"airsense-uno-01"' in str(seen["body"])


def test_chat_rejects_empty_message(chat_client) -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        raise AssertionError("upstream should not be called")

    make, _ = chat_client
    client = make(handler)
    response = client.post("/api/chat", json={"message": ""})
    assert response.status_code == 422


def test_chat_maps_upstream_rate_limit(chat_client) -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, json={"detail": "slow down"})

    make, _ = chat_client
    client = make(handler)
    response = client.post("/api/chat", json={"message": "Hola"})
    assert response.status_code == 429
    assert response.json()["code"] == "CHAT_RATE_LIMITED"


def test_chat_maps_invalid_upstream_reply(chat_client) -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"unexpected": "payload"})

    make, _ = chat_client
    client = make(handler)
    response = client.post("/api/chat", json={"message": "Hola"})
    assert response.status_code == 502
    assert response.json()["code"] == "CHAT_INVALID_RESPONSE"


def test_chat_service_without_upstream_raises_chat_error() -> None:
    service = ChatService(None)
    with pytest.raises(ChatError) as excinfo:
        asyncio.run(service.ask("Hola"))
    assert excinfo.value.code == "CHAT_UNAVAILABLE"
    assert excinfo.value.status_code == 503
