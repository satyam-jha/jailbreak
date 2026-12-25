"""Only what differs from Claude. test_dialogue.py covers the rest, which both share."""

import asyncio
import json
from collections.abc import Iterator
from typing import Any

import httpx2
import pytest
from fastapi.testclient import TestClient

import app.provider as provider_module
from app.main import app, get_provider
from app.prompts import SYSTEM
from app.provider import Claude, Gemini, choose_provider
from tests.fake_claude import play_along
from tests.fake_gemini import interaction, provider
from tests.test_dialogue import CREW, EXCUSES, REACTION


@pytest.fixture
def client() -> Iterator[TestClient]:
    yield TestClient(app)
    app.dependency_overrides.clear()


def use(answer: Any, **options: Any) -> list[httpx2.Request]:
    seen: list[httpx2.Request] = []

    def record(request: httpx2.Request) -> Any:
        seen.append(request)
        return answer(request)

    fake = provider(record, **options)
    app.dependency_overrides[get_provider] = lambda: fake
    return seen


def good(request: httpx2.Request) -> dict[str, Any]:
    return play_along(json.loads(request.content))


def test_a_huddle_and_the_request_behind_it(client: TestClient) -> None:
    seen = use(good)
    response = client.post("/v1/huddle", json=REACTION)
    assert response.status_code == 200
    assert set(response.json()["stances"]) == set(CREW)
    assert len(response.json()["lines"]) == 4

    [request] = seen
    body = json.loads(request.content)
    assert request.headers["x-goog-api-key"] == "test-key"
    assert "test-key" not in str(request.url)
    assert body["store"] is False
    assert body["system_instruction"] == SYSTEM
    assert list(body["response_format"]["schema"]["properties"]) == [
        "player_argument",
        "stances",
        "lines",
    ]


def test_excuses(client: TestClient) -> None:
    use(good)
    response = client.post("/v1/excuses", json=EXCUSES)
    assert response.json() == {"excuses": {"granny": "Live excuse A."}}


def google_error(status: int, error: dict[str, Any], *, listed: bool = False) -> Any:
    body = {"error": error}
    return lambda _: httpx2.Response(status, json=[body] if listed else body)


BAD_KEY = {
    "code": 400,
    "message": "API key not valid.",
    "status": "INVALID_ARGUMENT",
    "details": [{"@type": "ErrorInfo", "reason": "API_KEY_INVALID"}, {"locale": "en-US"}],
}


@pytest.mark.parametrize(
    ("answer", "logged"),
    [
        (google_error(400, BAD_KEY, listed=True), "Gemini 400 API_KEY_INVALID"),
        (google_error(429, {"code": "quota_exceeded", "message": "x"}), "429 quota_exceeded"),
        (google_error(400, {"code": "safety", "message": "x"}), "Gemini 400 safety"),
        (lambda _: httpx2.Response(503, text="<html>"), "Gemini 503, not JSON"),
        (lambda _: httpx2.Response(500, json=["odd"]), "Gemini 500 unknown error"),
        (lambda _: httpx2.Response(200, json=["odd"]), "unknown form"),
        (lambda _: interaction('{"stances": [', "incomplete"), "stopped early: incomplete"),
        (lambda _: interaction("", "completed"), "stopped early: completed"),
        (lambda _: interaction("not json"), "didn't fit the schema"),
        (lambda _: interaction("{}"), "didn't fit the schema"),
    ],
)
def test_unusable_replies_become_502(
    client: TestClient, caplog: pytest.LogCaptureFixture, answer: Any, logged: str
) -> None:
    use(answer)
    assert client.post("/v1/huddle", json=REACTION).status_code == 502
    assert logged in caplog.text


def test_no_key_becomes_502_without_calling_google(
    client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    seen = use(good, key="")
    assert client.post("/v1/huddle", json=REACTION).status_code == 502
    assert "no GEMINI_API_KEY" in caplog.text
    assert seen == []


@pytest.mark.parametrize(("failures", "status"), [(1, 200), (2, 502)])
def test_an_overloaded_google_gets_one_more_try(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, failures: int, status: int
) -> None:
    monkeypatch.setattr(provider_module, "RETRY_SECONDS", 0)
    busy = google_error(503, {"code": "service_unavailable", "message": "x"})
    seen = use(lambda request: busy(request) if len(seen) <= failures else good(request))
    assert client.post("/v1/huddle", json=REACTION).status_code == status
    assert len(seen) == 2


def test_a_used_up_quota_is_not_tried_again(client: TestClient) -> None:
    seen = use(google_error(429, {"code": "quota_exceeded", "message": "x"}))
    assert client.post("/v1/huddle", json=REACTION).status_code == 502
    assert len(seen) == 1


def test_a_lost_connection_becomes_502(client: TestClient) -> None:
    def drop(_: Any) -> Any:
        raise httpx2.ConnectError("no internet")

    use(drop)
    assert client.post("/v1/huddle", json=REACTION).status_code == 502


def test_a_slow_answer_is_abandoned(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(provider_module, "TIMEOUT_SECONDS", 0.05)
    use(lambda _: asyncio.sleep(5, result=interaction("{}")))
    assert client.post("/v1/huddle", json=REACTION).status_code == 502


def test_logs_have_tokens_but_not_the_players_words_or_the_key(
    client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    use(good)
    client.post("/v1/huddle", json=REACTION)
    use(google_error(400, {"code": "safety", "message": REACTION["message"]}))
    client.post("/v1/huddle", json=REACTION)
    assert "input=100 cached=80 output=70" in caplog.text
    assert "lunch queue" not in caplog.text
    assert "test-key" not in caplog.text


@pytest.mark.parametrize(
    ("model", "kind"),
    [("", Claude), ("claude-haiku-5-5", Claude), ("gemini-3.5-flash-lite", Gemini)],
)
def test_the_model_name_picks_the_service(
    monkeypatch: pytest.MonkeyPatch, model: str, kind: type
) -> None:
    monkeypatch.setenv("AI_MODEL", model)
    assert type(choose_provider()) is kind


def test_an_unknown_model_stops_the_server_from_starting(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AI_MODEL", "gpt-5")
    get_provider.cache_clear()
    with pytest.raises(ValueError, match="gpt-5"), TestClient(app):
        pass
    get_provider.cache_clear()
