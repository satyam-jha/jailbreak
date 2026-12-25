"""A stand-in for the Gemini API."""

import json
from collections.abc import Callable
from typing import Any

import httpx2

from app.provider import Gemini


def interaction(content: str, status: str = "completed") -> dict[str, Any]:
    return {
        "id": "v1_test",
        "object": "interaction",
        "model": "gemini-3.5-flash-lite",
        "status": status,
        "steps": [
            {"type": "thought", "signature": "x"},
            {"type": "model_output", "content": [{"type": "text", "text": content}]},
        ],
        "usage": {
            "total_input_tokens": 100,
            "total_cached_tokens": 80,
            "total_output_tokens": 50,
            "total_thought_tokens": 20,
            "total_tokens": 170,
        },
    }


def provider(answer: Callable[[httpx2.Request], Any], key: str | None = "test-key") -> Gemini:
    """`answer` gets the request and returns a response, an interaction or a draft to send."""

    async def handle(request: httpx2.Request) -> httpx2.Response:
        result = answer(request)
        if hasattr(result, "__await__"):
            result = await result
        if isinstance(result, httpx2.Response):
            return result
        if "object" not in result:
            result = interaction(json.dumps(result))
        return httpx2.Response(200, json=result)

    client = httpx2.AsyncClient(transport=httpx2.MockTransport(handle))
    return Gemini("gemini-3.5-flash-lite", key, client)
