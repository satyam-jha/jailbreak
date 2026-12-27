"""The only file that talks to an AI service. AI_MODEL picks which one: Claude or Gemini."""

import asyncio
import logging
import os
import time
from abc import ABC, abstractmethod
from pathlib import Path
from typing import Any, NamedTuple

import anthropic
import httpx2
from pydantic import BaseModel, ValidationError

from app.prompts import SYSTEM

DEFAULT_MODEL = "claude-haiku-5-5"
TIMEOUT_SECONDS = 10
RETRY_SECONDS = 0.5
# Covers thinking plus the reply. Only tokens actually used are billed.
MAX_TOKENS = 4000

log = logging.getLogger("jailbreak")


class NoReply(Exception):
    """The AI gave nothing usable. The game carries on with canned lines."""


class Reply[T](NamedTuple):
    draft: T | None
    finished: bool
    stop: str
    # Prompt tokens, how many of those came from the cache, and thinking plus the reply.
    input: int
    cached: int
    output: int


class Provider(ABC):
    def __init__(self, model: str):
        self.model = model

    async def write[T: BaseModel](self, prompt: str, draft: type[T], label: str) -> T:
        """Asks the AI, and keeps a copy of both sides if AI_LOG_FILE is set."""
        started = time.monotonic()
        got = ""
        try:
            answer = await self._write(prompt, draft, label)
            got = answer.model_dump_json(indent=1)
            return answer
        except NoReply as error:
            got = f"NOTHING USABLE: {error}\n{error.__cause__ or ''}"
            raise
        finally:
            seconds = time.monotonic() - started
            _keep(f"{label} model={self.model} seconds={seconds:.1f}", prompt, got)

    async def _write[T: BaseModel](self, prompt: str, draft: type[T], label: str) -> T:
        started = time.monotonic()
        try:
            # A total limit. The clients' own timeouts only limit each wait for data.
            async with asyncio.timeout(TIMEOUT_SECONDS):
                reply = await self._ask(prompt, draft)
        except TimeoutError as error:
            raise NoReply(f"no answer in {TIMEOUT_SECONDS} s") from error
        except ValidationError as error:
            # Leaves out the text itself, which can hold what the player typed.
            raise NoReply(f"reply didn't fit the schema ({error.error_count()} errors)") from error

        log.info(
            "%s model=%s ms=%d input=%d cached=%d output=%d stop=%s",
            label,
            self.model,
            (time.monotonic() - started) * 1000,
            reply.input,
            reply.cached,
            reply.output,
            reply.stop,
        )
        if not reply.finished or reply.draft is None:
            raise NoReply(f"stopped early: {reply.stop}")
        return reply.draft

    @abstractmethod
    async def _ask[T: BaseModel](self, prompt: str, draft: type[T]) -> Reply[T]: ...


class Claude(Provider):
    def __init__(self, model: str, client: anthropic.AsyncAnthropic | None = None):
        super().__init__(model)
        self._client = client

    async def _ask[T: BaseModel](self, prompt: str, draft: type[T]) -> Reply[T]:
        try:
            response = await self._connect().messages.parse(
                model=self.model,
                max_tokens=MAX_TOKENS,
                system=[{"type": "text", "text": SYSTEM, "cache_control": {"type": "ephemeral"}}],
                messages=[{"role": "user", "content": prompt}],
                thinking={"type": "adaptive"},
                output_config={"effort": "low"},
                output_format=draft,
            )
        except anthropic.APIStatusError as error:
            raise NoReply(f"{type(error).__name__} {error.status_code}") from error
        except anthropic.AnthropicError as error:
            raise NoReply(type(error).__name__) from error
        except TypeError as error:
            # What the SDK raises when it finds no API key and no sign-in.
            if "authentication" not in str(error):
                raise
            raise NoReply("no Claude credentials, see server/.env.example") from error

        usage = response.usage
        cached = usage.cache_read_input_tokens or 0
        return Reply(
            draft=response.parsed_output,
            finished=response.stop_reason == "end_turn",
            stop=str(response.stop_reason),
            input=usage.input_tokens + (usage.cache_creation_input_tokens or 0) + cached,
            cached=cached,
            output=usage.output_tokens,
        )

    def _connect(self) -> anthropic.AsyncAnthropic:
        if self._client is None:
            # With no AI_API_KEY, the SDK looks for a sign-in from `ant auth login`.
            # No retries: a second try wouldn't fit in the time limit.
            self._client = anthropic.AsyncAnthropic(
                api_key=os.environ.get("AI_API_KEY") or None, max_retries=0
            )
        return self._client


class Gemini(Provider):
    """One plain request: https://aistudio.google.com/api-reference/interactions-api"""

    URL = "https://generativelanguage.googleapis.com/v1beta/interactions"

    def __init__(self, model: str, key: str | None, client: httpx2.AsyncClient | None = None):
        super().__init__(model)
        self._key = key
        self._client = client or httpx2.AsyncClient(timeout=TIMEOUT_SECONDS)

    async def _ask[T: BaseModel](self, prompt: str, draft: type[T]) -> Reply[T]:
        if not self._key:
            raise NoReply("no GEMINI_API_KEY, see server/.env.example")
        try:
            response = await self._post(
                {
                    "model": self.model,
                    "system_instruction": SYSTEM,
                    "input": prompt,
                    "response_format": {
                        "type": "text",
                        "mime_type": "application/json",
                        "schema": draft.model_json_schema(),
                    },
                    "generation_config": {
                        "thinking_level": "low",
                        "max_output_tokens": MAX_TOKENS,
                    },
                    # Otherwise Google keeps each request for later retrieval.
                    "store": False,
                }
            )
            body = response.json()
        except httpx2.HTTPError as error:
            raise NoReply(type(error).__name__) from error
        except ValueError as error:
            raise NoReply(f"Gemini {response.status_code}, not JSON") from error
        if response.status_code != 200:
            raise NoReply(f"Gemini {response.status_code} {_reason(body)}")

        try:
            stop = body["status"]
            usage = body.get("usage", {})
            text = "".join(
                part["text"]
                for step in body.get("steps", [])
                if step["type"] == "model_output"
                for part in step.get("content", [])
                if part["type"] == "text"
            )
            finished = stop == "completed"
            return Reply(
                draft=draft.model_validate_json(text) if finished and text else None,
                finished=finished,
                stop=stop,
                input=usage.get("total_input_tokens", 0),
                cached=usage.get("total_cached_tokens", 0),
                output=usage.get("total_output_tokens", 0) + usage.get("total_thought_tokens", 0),
            )
        except (AttributeError, KeyError, TypeError) as error:
            raise NoReply("Gemini sent an answer in an unknown form") from error

    async def _post(self, body: dict[str, Any]) -> httpx2.Response:
        headers = {"x-goog-api-key": self._key or "", "Api-Revision": "2026-05-20"}
        response = await self._client.post(self.URL, headers=headers, json=body)
        if response.status_code == 503:
            # Google is briefly overloaded, and says so quickly. The total time limit still holds.
            await asyncio.sleep(RETRY_SECONDS)
            response = await self._client.post(self.URL, headers=headers, json=body)
        return response


def _keep(title: str, sent: str, got: str) -> None:
    """For development only: the file holds what players typed. It never holds a key.

    The system prompt is left out, because it is the same every time. See app/prompts.py.
    """
    name = os.environ.get("AI_LOG_FILE")
    if not name:
        return
    now = time.strftime("%Y-%m-%d %H:%M:%S")
    entry = f"===== {now} {title}\n\n--- SENT\n{sent}\n\n--- GOT BACK\n{got}\n\n\n"
    try:
        with (Path(__file__).parents[1] / name).open("a", encoding="utf-8") as file:
            file.write(entry)
    except OSError as error:
        log.warning("Could not write AI_LOG_FILE: %s", error)


def _reason(body: Any) -> str:
    """The short code from a Google error, such as API_KEY_INVALID or quota_exceeded.

    Not the message, which could repeat what was sent.
    """
    try:
        error = (body[0] if isinstance(body, list) else body)["error"]
        for detail in error.get("details", []):
            if "reason" in detail:
                return str(detail["reason"])
        return str(error.get("status") or error["code"])
    except (AttributeError, IndexError, KeyError, TypeError):
        return "unknown error"


def choose_provider() -> Provider:
    model = os.environ.get("AI_MODEL") or DEFAULT_MODEL
    if model.startswith("claude-"):
        return Claude(model)
    if model.startswith("gemini-"):
        return Gemini(model, os.environ.get("GEMINI_API_KEY"))
    raise ValueError(f"AI_MODEL must start with claude- or gemini-, not {model!r}")
