import pytest


@pytest.fixture(autouse=True)
def no_ai_log(monkeypatch: pytest.MonkeyPatch) -> None:
    """Keeps test traffic out of the developer's own AI log."""
    monkeypatch.delenv("AI_LOG_FILE", raising=False)
