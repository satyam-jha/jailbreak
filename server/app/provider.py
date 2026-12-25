"""The only file that talks to Claude."""

import asyncio
import logging
import os
import time

import anthropic
from pydantic import BaseModel, ValidationError

from app.prompts import SYSTEM

DEFAULT_MODEL = "claude-haiku-5-5"
TIMEOUT_SECONDS = 10
# Covers thinking plus the reply. Only tokens actually used are billed.
MAX_TOKENS = 4000

log = logging.getLogger("jailbreak")


class NoReply(Exception):
    """Claude gave nothing usable. The game carries on with canned lines."""


class Provider:
    def __init__(self, client: anthropic.AsyncAnthropic | None = None, model: str | None = None):
        self._client = client
        self._model = model or os.environ.get("AI_MODEL") or DEFAULT_MODEL

    async def write[T: BaseModel](self, prompt: str, draft: type[T], label: str) -> T:
        started = time.monotonic()
        try:
            # A total limit. The SDK's own timeout only limits each wait for data.
            async with asyncio.timeout(TIMEOUT_SECONDS):
                response = await self._connect().messages.parse(
                    model=self._model,
                    max_tokens=MAX_TOKENS,
                    system=[
                        {"type": "text", "text": SYSTEM, "cache_control": {"type": "ephemeral"}}
                    ],
                    messages=[{"role": "user", "content": prompt}],
                    thinking={"type": "adaptive"},
                    output_config={"effort": "low"},
                    output_format=draft,
                )
        except TimeoutError as error:
            raise NoReply(f"no answer in {TIMEOUT_SECONDS} s") from error
        except ValidationError as error:
            # Leaves out the text itself, which can hold what the player typed.
            raise NoReply(f"reply didn't fit the schema ({error.error_count()} errors)") from error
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
        log.info(
            "%s model=%s ms=%d input=%d cache_write=%d cache_read=%d output=%d stop=%s",
            label,
            self._model,
            (time.monotonic() - started) * 1000,
            usage.input_tokens,
            usage.cache_creation_input_tokens or 0,
            usage.cache_read_input_tokens or 0,
            usage.output_tokens,
            response.stop_reason,
        )
        if response.stop_reason != "end_turn" or response.parsed_output is None:
            raise NoReply(f"stopped early: {response.stop_reason}")
        return response.parsed_output

    def _connect(self) -> anthropic.AsyncAnthropic:
        if self._client is None:
            # With no AI_API_KEY, the SDK looks for a sign-in from `ant auth login`.
            # No retries: a second try wouldn't fit in the time limit.
            self._client = anthropic.AsyncAnthropic(
                api_key=os.environ.get("AI_API_KEY") or None, max_retries=0
            )
        return self._client
