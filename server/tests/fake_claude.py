"""A stand-in for the Claude API. Everything else, the real SDK included, runs as normal.

`tests/fake_server.py` serves the game with it, for browser tests.
"""

import json
from collections.abc import Callable
from typing import Any

import anthropic
import httpx2

from app.provider import Claude


def message(content: str, stop_reason: str = "end_turn") -> dict[str, Any]:
    return {
        "id": "msg_test",
        "type": "message",
        "role": "assistant",
        "model": "claude-haiku-5-5",
        "content": [
            {"type": "thinking", "thinking": "", "signature": "x"},
            {"type": "text", "text": content},
        ],
        "stop_reason": stop_reason,
        "stop_sequence": None,
        "usage": {"input_tokens": 100, "output_tokens": 50},
    }


def provider(answer: Callable[[dict[str, Any]], Any]) -> Claude:
    """`answer` gets the request body and returns a response, a message or a draft to send."""

    async def handle(request: httpx2.Request) -> httpx2.Response:
        result = answer(json.loads(request.content))
        if hasattr(result, "__await__"):
            result = await result
        if isinstance(result, httpx2.Response):
            return result
        if "type" not in result:
            result = message(json.dumps(result))
        return httpx2.Response(200, json=result)

    client = anthropic.AsyncAnthropic(
        api_key="test",
        base_url="https://claude.test",
        max_retries=0,
        http_client=anthropic.DefaultAsyncHttpxClient(transport=httpx2.MockTransport(handle)),
    )
    return Claude("claude-haiku-5-5", client)


def data_in(body: dict[str, Any]) -> dict[str, Any]:
    text = body["messages"][0]["content"] if "messages" in body else body["input"]
    return json.loads(text.split("<huddle>\n")[1].split("\n</huddle>")[0])


def play_along(body: dict[str, Any]) -> dict[str, Any]:
    """A plain valid answer to any prompt. Once the player speaks, the first companion switches."""
    data = data_in(body)
    if "broken_promises" in data:
        return {
            "excuses": [
                {"companion": flake["companion"], "text": f"Live excuse {flake['promised'][0]}."}
                for flake in data["broken_promises"]
            ]
        }
    stances = {id: plan[0] for id, plan in data["crew_and_what_they_back_now"].items()}
    crew = list(stances)
    if "player_says" in data:
        stances[crew[0]] = "B"
    turn = len(data.get("earlier", []))
    return {
        "player_argument": "good" if "player_says" in data else "none",
        "stances": [
            {"companion": id, "why": "It suits them.", "says_option": option, "conviction": 2}
            for id, option in stances.items()
        ],
        "lines": [
            {
                "speaker": id,
                "to": crew[(i + 1) % 4],
                "speaker_backs": stances[id],
                "text": f"Live line {turn}-{i}.",
                "mood": "smug",
            }
            for i, id in enumerate(crew)
        ],
    }
