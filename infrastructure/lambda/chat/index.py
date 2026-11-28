from __future__ import annotations

import base64
import binascii
import fnmatch
import json
import logging
import os
from typing import Any

import boto3
from botocore.config import Config

DEFAULT_ALLOWED_ORIGINS = (
    "http://localhost,https://localhost,"
    "http://localhost:5173,https://localhost:5173,"
    "http://localhost:8001,https://localhost:8001,"
    "https://*.cloudfront.net"
)
SYSTEM_PROMPT = (
    "Eres el asistente de AirSense, una aplicación de monitorización ambiental de un aula. "
    "Responde siempre en español, de forma breve y clara. "
    "Usa las herramientas disponibles cuando el usuario pida datos de sensores; no inventes lecturas. "
    "Distingue explícitamente los datos medidos de las explicaciones generales. "
    "mq135_adc es un índice analógico crudo entre 0 y 1023: NUNCA lo conviertas a ppm, CO2 ni AQI. "
    "Cuando temperatura_c o humidity_pct sean null, indica que esa lectura no está disponible; no la sustituyas por cero. "
    "Si una herramienta falla o no hay lecturas, explícalo sin inventar valores."
)
MAX_BODY_BYTES = 32 * 1024
MAX_MESSAGE_CHARS = 4000
MAX_HISTORY_MESSAGES = 10
MAX_TOOL_ROUNDS = 4
MAX_TOKENS = 512
MAX_TOOL_RESULT_CHARS = 8000
DEFAULT_DEVICE_ID = "airsense-uno-01"

TOOLS: list[dict[str, Any]] = [
    {
        "toolSpec": {
            "name": "get_latest_reading",
            "description": "Devuelve la lectura más reciente del sensor.",
            "inputSchema": {
                "json": {
                    "type": "object",
                    "properties": {},
                    "additionalProperties": False,
                }
            },
        }
    },
    {
        "toolSpec": {
            "name": "get_reading_history",
            "description": "Devuelve lecturas históricas paginadas, opcionalmente entre dos fechas ISO 8601.",
            "inputSchema": {
                "json": {
                    "type": "object",
                    "properties": {
                        "start": {"type": "string", "description": "Inicio ISO 8601"},
                        "end": {"type": "string", "description": "Fin ISO 8601"},
                        "limit": {"type": "integer", "minimum": 1, "maximum": 100},
                    },
                    "additionalProperties": False,
                }
            },
        }
    },
    {
        "toolSpec": {
            "name": "get_statistics",
            "description": "Devuelve estadísticas de mq135_adc, temperatura y humedad en un intervalo.",
            "inputSchema": {
                "json": {
                    "type": "object",
                    "properties": {
                        "start": {"type": "string", "description": "Inicio ISO 8601"},
                        "end": {"type": "string", "description": "Fin ISO 8601"},
                    },
                    "additionalProperties": False,
                }
            },
        }
    },
    {
        "toolSpec": {
            "name": "get_device_status",
            "description": "Devuelve el estado actual del dispositivo y la hora de su última lectura.",
            "inputSchema": {
                "json": {
                    "type": "object",
                    "properties": {},
                    "additionalProperties": False,
                }
            },
        }
    },
]

TOOL_ACTIONS = {
    "get_latest_reading": "get_latest",
    "get_reading_history": "get_history",
    "get_statistics": "get_stats",
    "get_device_status": "get_device_status",
}

logger = logging.getLogger()
logger.setLevel(os.getenv("LOG_LEVEL", "INFO"))


class ValidationError(ValueError):
    pass


def get_header(headers: Any, name: str) -> str | None:
    if not isinstance(headers, dict):
        return None
    for key, value in headers.items():
        if isinstance(key, str) and key.lower() == name.lower():
            return value if isinstance(value, str) else None
    return None


def allowed_origins() -> list[str]:
    raw = os.getenv("CORS_ALLOWED_ORIGINS", DEFAULT_ALLOWED_ORIGINS)
    return [origin.strip() for origin in raw.split(",") if origin.strip()]


def cors_headers(event: Any) -> dict[str, str]:
    origin = get_header(event.get("headers") if isinstance(event, dict) else None, "origin")
    if not origin:
        return {}
    for allowed in allowed_origins():
        if allowed == "*" or allowed == origin or fnmatch.fnmatchcase(origin, allowed):
            return {
                "Access-Control-Allow-Origin": origin,
                "Vary": "Origin",
                "Access-Control-Allow-Methods": "POST,OPTIONS",
                "Access-Control-Allow-Headers": "Content-Type,Authorization",
            }
    return {}


def response(status_code: int, body: Any, event: Any) -> dict[str, Any]:
    return {
        "statusCode": status_code,
        "headers": {"Content-Type": "application/json", **cors_headers(event)},
        "body": json.dumps(body, separators=(",", ":"), default=str),
    }


def parse_body(event: dict[str, Any]) -> dict[str, Any]:
    body = event.get("body")
    if isinstance(body, dict):
        return body
    if not isinstance(body, str) or not body.strip():
        raise ValidationError("request body is required")
    raw = body.encode("utf-8")
    if event.get("isBase64Encoded"):
        try:
            raw = base64.b64decode(body, validate=True)
        except (ValueError, binascii.Error) as exc:
            raise ValidationError("request body is not valid base64") from exc
    if len(raw) > MAX_BODY_BYTES:
        raise ValidationError("request body is too large")
    try:
        parsed = json.loads(raw)
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ValidationError("request body is not valid JSON") from exc
    if not isinstance(parsed, dict):
        raise ValidationError("request body must be a JSON object")
    return parsed


def validate_request(payload: dict[str, Any]) -> tuple[str, list[dict[str, str]], str]:
    message = payload.get("message")
    if not isinstance(message, str) or not message.strip():
        raise ValidationError("message must be a non-empty string")
    message = message.strip()
    if len(message) > MAX_MESSAGE_CHARS:
        raise ValidationError("message is too long")

    history: list[dict[str, str]] = []
    raw_history = payload.get("history", [])
    if raw_history is None:
        raw_history = []
    if not isinstance(raw_history, list):
        raise ValidationError("history must be a list")
    for item in raw_history[-MAX_HISTORY_MESSAGES:]:
        if not isinstance(item, dict):
            raise ValidationError("history items must be objects")
        role = item.get("role")
        text = item.get("text", item.get("content"))
        if role not in ("user", "assistant") or not isinstance(text, str) or not text.strip():
            raise ValidationError("history items need a valid role and text")
        history.append({"role": role, "text": text.strip()[:MAX_MESSAGE_CHARS]})

    device_id = payload.get("device_id", os.getenv("DEFAULT_DEVICE_ID", DEFAULT_DEVICE_ID))
    if not isinstance(device_id, str) or not device_id.strip():
        raise ValidationError("device_id must be a non-empty string")
    return message, history, device_id.strip()


def clean_tool_input(name: str, arguments: Any) -> dict[str, Any]:
    if arguments is None:
        return {}
    if not isinstance(arguments, dict):
        raise ValidationError("tool arguments must be an object")
    allowed = {
        "get_latest_reading": set(),
        "get_reading_history": {"start", "end", "limit"},
        "get_statistics": {"start", "end"},
        "get_device_status": set(),
    }.get(name)
    if allowed is None:
        raise ValidationError(f"unsupported tool: {name}")
    unknown = set(arguments) - allowed
    if unknown:
        raise ValidationError("unsupported tool argument")
    cleaned: dict[str, Any] = {}
    for key, value in arguments.items():
        if key == "limit":
            if isinstance(value, bool) or not isinstance(value, int) or not 1 <= value <= 100:
                raise ValidationError("limit must be an integer between 1 and 100")
            cleaned[key] = value
        elif not isinstance(value, str) or len(value) > 100:
            raise ValidationError(f"{key} must be a short string")
        else:
            cleaned[key] = value
    return cleaned


def invoke_query(action: str, arguments: dict[str, Any], device_id: str) -> Any:
    payload: dict[str, Any] = {"action": action, "device_id": device_id}
    if action in ("get_history", "get_stats"):
        for key in ("start", "end"):
            if key in arguments:
                payload[key] = arguments[key]
    if action == "get_history":
        payload["limit"] = arguments.get("limit", 100)

    result = client("lambda").invoke(
        FunctionName=os.environ["QUERY_FUNCTION_NAME"],
        InvocationType="RequestResponse",
        Payload=json.dumps(payload),
    )
    raw = result["Payload"].read()
    parsed = json.loads(raw) if isinstance(raw, (bytes, str)) else raw
    if parsed.get("statusCode") != 200:
        raise RuntimeError("query function returned an error")
    body = parsed.get("body")
    if isinstance(body, str):
        return json.loads(body)
    return body


def run_tool(name: str, arguments: Any, device_id: str) -> Any:
    action = TOOL_ACTIONS.get(name)
    if not action:
        raise ValidationError(f"unsupported tool: {name}")
    cleaned = clean_tool_input(name, arguments)
    return invoke_query(action, cleaned, device_id)


def client(service: str) -> Any:
    return boto3.client(service, config=Config(retries={"max_attempts": 5, "mode": "adaptive"}))


def converse(messages: list[dict[str, Any]], device_id: str) -> str:
    bedrock = client("bedrock-runtime")
    current = list(messages)
    for _ in range(MAX_TOOL_ROUNDS):
        result = bedrock.converse(
            modelId=os.environ["BEDROCK_MODEL_ID"],
            system=[{"text": SYSTEM_PROMPT}],
            messages=current,
            inferenceConfig={"maxTokens": MAX_TOKENS, "temperature": 0.3},
            toolConfig={"tools": TOOLS},
        )
        if result.get("stopReason") != "tool_use":
            for block in result.get("output", {}).get("message", {}).get("content", []):
                if isinstance(block, dict) and isinstance(block.get("text"), str):
                    return block["text"].strip()
            return ""

        assistant_message = result["output"]["message"]
        current.append(assistant_message)
        results: list[dict[str, Any]] = []
        for block in assistant_message.get("content", []):
            if not isinstance(block, dict) or "toolUse" not in block:
                continue
            use = block["toolUse"]
            tool_use_id = use.get("toolUseId")
            try:
                value = run_tool(use.get("name"), use.get("input"), device_id)
            except Exception as exc:
                logger.warning("chat tool failed tool=%s error=%s", use.get("name"), exc)
                value = {"error": "No se pudo consultar el dato solicitado."}
            results.append({"toolResult": {"toolUseId": tool_use_id, "content": [{"text": json.dumps(value, default=str)[:MAX_TOOL_RESULT_CHARS]}]}})
        current.append({"role": "user", "content": results})
    return ""


def handler(event: Any, context: Any) -> dict[str, Any]:
    event = event if isinstance(event, dict) else {}
    request_context = event.get("requestContext") if isinstance(event.get("requestContext"), dict) else {}
    http = request_context.get("http") if isinstance(request_context.get("http"), dict) else {}
    method = str(http.get("method") or event.get("httpMethod") or "POST").upper()
    if method == "OPTIONS":
        return response(204, {}, event)
    if method != "POST":
        return response(405, {"error": "method not allowed"}, event)

    content_type = get_header(event.get("headers"), "content-type")
    if content_type and "application/json" not in content_type.lower():
        return response(415, {"error": "content-type must be application/json"}, event)

    try:
        payload = parse_body(event)
        message, history, device_id = validate_request(payload)
        messages = [{"role": item["role"], "content": [{"text": item["text"]}]} for item in history]
        messages.append({"role": "user", "content": [{"text": message}]})
        text = converse(messages, device_id)
        if not text:
            text = "No pude generar una respuesta en este momento. Inténtalo de nuevo."
        return response(200, {"reply": text}, event)
    except ValidationError as exc:
        return response(400, {"error": str(exc)}, event)
    except Exception:
        logger.exception("chat request failed")
        return response(502, {"error": "No se pudo generar la respuesta"}, event)
