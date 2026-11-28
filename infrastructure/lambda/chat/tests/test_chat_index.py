from __future__ import annotations

import importlib.util
import json
from pathlib import Path
from typing import Any

import pytest

MODULE_PATH = Path(__file__).resolve().parents[1] / "index.py"
SPEC = importlib.util.spec_from_file_location("chat_index", MODULE_PATH)
assert SPEC is not None and SPEC.loader is not None
chat = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(chat)


class Payload:
    def __init__(self, value: Any) -> None:
        self._value = json.dumps(value).encode("utf-8")

    def read(self) -> bytes:
        return self._value


class FakeBedrock:
    def __init__(self, responses: list[dict[str, Any]]) -> None:
        self.responses = responses
        self.calls: list[dict[str, Any]] = []

    def converse(self, **kwargs: Any) -> dict[str, Any]:
        self.calls.append(kwargs)
        return self.responses.pop(0)


class FakeLambda:
    def __init__(self, result: dict[str, Any]) -> None:
        self.result = result
        self.calls: list[dict[str, Any]] = []

    def invoke(self, **kwargs: Any) -> dict[str, Any]:
        self.calls.append(kwargs)
        return {"Payload": Payload(self.result)}


@pytest.fixture(autouse=True)
def env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("BEDROCK_MODEL_ID", "us.anthropic.claude-haiku-4-5-20251001-v1:0")
    monkeypatch.setenv("QUERY_FUNCTION_NAME", "airsense-api-read")
    monkeypatch.setenv("DEFAULT_DEVICE_ID", "airsense-uno-01")
    monkeypatch.setenv("CORS_ALLOWED_ORIGINS", "http://localhost:5173,https://*.cloudfront.net")


def api_event(body: dict[str, Any] | None = None, *, method: str = "POST", origin: str = "http://localhost:5173") -> dict[str, Any]:
    return {
        "requestContext": {"http": {"method": method}},
        "headers": {"content-type": "application/json", "origin": origin},
        "body": json.dumps(body if body is not None else {"message": "hola"}),
    }


def text_response(text: str) -> dict[str, Any]:
    return {
        "stopReason": "end_turn",
        "output": {"message": {"role": "assistant", "content": [{"text": text}]}},
    }


def tool_response(name: str, tool_input: dict[str, Any]) -> dict[str, Any]:
    return {
        "stopReason": "tool_use",
        "output": {
            "message": {
                "role": "assistant",
                "content": [
                    {
                        "toolUse": {
                            "toolUseId": "tool-1",
                            "name": name,
                            "input": tool_input,
                        }
                    }
                ],
            }
        },
    }


def patch_clients(monkeypatch: pytest.MonkeyPatch, bedrock: FakeBedrock, query: FakeLambda) -> None:
    clients = {"bedrock-runtime": bedrock, "lambda": query}
    monkeypatch.setattr(chat, "client", lambda service: clients[service])


def test_handler_returns_model_reply(monkeypatch: pytest.MonkeyPatch) -> None:
    bedrock = FakeBedrock([text_response("Hola, el índice es 92.")])
    patch_clients(monkeypatch, bedrock, FakeLambda({}))

    result = chat.handler(api_event(), None)

    assert result["statusCode"] == 200
    assert json.loads(result["body"]) == {"reply": "Hola, el índice es 92."}
    assert result["headers"]["Access-Control-Allow-Origin"] == "http://localhost:5173"
    call = bedrock.calls[0]
    assert call["modelId"] == "us.anthropic.claude-haiku-4-5-20251001-v1:0"
    assert call["inferenceConfig"]["maxTokens"] == 512
    assert "Español" in call["system"][0]["text"] or "español" in call["system"][0]["text"]
    assert len(call["toolConfig"]["tools"]) == 4
    assert call["messages"][-1] == {"role": "user", "content": [{"text": "hola"}]}


def test_handler_executes_tool_and_returns_final_reply(monkeypatch: pytest.MonkeyPatch) -> None:
    bedrock = FakeBedrock(
        [tool_response("get_latest_reading", {}), text_response("La última lectura es 92.")]
    )
    query = FakeLambda(
        {
            "statusCode": 200,
            "body": json.dumps({"mq135_adc": 92, "temperature_c": None, "device_id": "airsense-uno-01"}),
        }
    )
    patch_clients(monkeypatch, bedrock, query)

    result = chat.handler(api_event({"message": "¿qué marca el sensor?"}), None)

    assert result["statusCode"] == 200
    assert json.loads(result["body"])["reply"] == "La última lectura es 92."
    assert len(bedrock.calls) == 2
    assert json.loads(query.calls[0]["Payload"]) == {
        "action": "get_latest",
        "device_id": "airsense-uno-01",
    }
    final_messages = bedrock.calls[1]["messages"]
    assert final_messages[-1]["role"] == "user"
    assert "toolResult" in final_messages[-1]["content"][0]
    assert "92" in final_messages[-1]["content"][0]["toolResult"]["content"][0]["text"]


def test_handler_limits_conversation_history(monkeypatch: pytest.MonkeyPatch) -> None:
    bedrock = FakeBedrock([text_response("Respuesta.")])
    patch_clients(monkeypatch, bedrock, FakeLambda({}))
    history = [
        {"role": "user" if index % 2 == 0 else "assistant", "text": f"mensaje-{index}"}
        for index in range(14)
    ]

    result = chat.handler(api_event({"message": "actual", "history": history}), None)

    assert result["statusCode"] == 200
    messages = bedrock.calls[0]["messages"]
    assert len(messages) == 11
    assert messages[0]["content"][0]["text"] == "mensaje-4"
    assert messages[-1]["content"][0]["text"] == "actual"


def test_handler_rejects_empty_message(monkeypatch: pytest.MonkeyPatch) -> None:
    patch_clients(monkeypatch, FakeBedrock([]), FakeLambda({}))

    result = chat.handler(api_event({"message": "   "}), None)

    assert result["statusCode"] == 400
    assert json.loads(result["body"])["error"] == "message must be a non-empty string"


def test_handler_returns_502_on_bedrock_failure(monkeypatch: pytest.MonkeyPatch) -> None:
    def fail(service: str) -> Any:
        raise RuntimeError("bedrock unavailable")

    monkeypatch.setattr(chat, "client", fail)

    result = chat.handler(api_event(), None)

    assert result["statusCode"] == 502
    assert json.loads(result["body"]) == {"error": "No se pudo generar la respuesta"}


def test_options_returns_cors_headers() -> None:
    result = chat.handler(api_event(method="OPTIONS"), None)

    assert result["statusCode"] == 204
    assert result["headers"]["Access-Control-Allow-Methods"] == "POST,OPTIONS"
    assert result["headers"]["Access-Control-Allow-Origin"] == "http://localhost:5173"


def test_disallowed_origin_has_no_cors_headers(monkeypatch: pytest.MonkeyPatch) -> None:
    bedrock = FakeBedrock([text_response("Hola.")])
    patch_clients(monkeypatch, bedrock, FakeLambda({}))

    result = chat.handler(api_event(origin="https://evil.example"), None)

    assert result["statusCode"] == 200
    assert "Access-Control-Allow-Origin" not in result["headers"]
