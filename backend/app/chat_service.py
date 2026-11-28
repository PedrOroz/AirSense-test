from __future__ import annotations

from typing import Any

import httpx


class ChatError(Exception):
    def __init__(self, code: str, message: str, status_code: int) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


class ChatService:
    def __init__(
        self,
        api_url: str | None,
        timeout_seconds: float = 30.0,
        client: httpx.AsyncClient | None = None,
    ) -> None:
        self.api_url = api_url.rstrip("/") if api_url else None
        self.timeout_seconds = timeout_seconds
        self._client = client

    async def ask(
        self,
        message: str,
        history: list[dict[str, str]] | None = None,
        device_id: str | None = None,
    ) -> dict[str, str]:
        if not self.api_url:
            raise ChatError(
                "CHAT_UNAVAILABLE",
                "The chatbot upstream is not configured",
                503,
            )

        payload: dict[str, Any] = {
            "message": message,
            "history": history or [],
        }
        if device_id:
            payload["device_id"] = device_id

        endpoint = f"{self.api_url}/chat"
        try:
            if self._client is not None:
                response = await self._client.post(
                    endpoint,
                    json=payload,
                    timeout=self.timeout_seconds,
                )
            else:
                async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
                    response = await client.post(endpoint, json=payload)
        except httpx.TimeoutException as exc:
            raise ChatError("CHAT_TIMEOUT", "The chatbot did not respond in time", 504) from exc
        except httpx.HTTPError as exc:
            raise ChatError("CHAT_UPSTREAM_ERROR", "The chatbot upstream is unreachable", 502) from exc

        if response.status_code == 429:
            raise ChatError("CHAT_RATE_LIMITED", "The chatbot is rate limited", 429)
        if response.status_code != 200:
            raise ChatError(
                "CHAT_UPSTREAM_ERROR",
                f"The chatbot upstream returned HTTP {response.status_code}",
                502,
            )

        try:
            body = response.json()
        except ValueError as exc:
            raise ChatError(
                "CHAT_INVALID_RESPONSE",
                "The chatbot returned invalid JSON",
                502,
            ) from exc

        reply = body.get("reply") if isinstance(body, dict) else None
        if not isinstance(reply, str) or not reply.strip():
            raise ChatError(
                "CHAT_INVALID_RESPONSE",
                "The chatbot returned an empty reply",
                502,
            )
        return {"reply": reply.strip()}
