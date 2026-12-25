"""The real server with a stand-in for Claude. The game's browser tests start it:

uv run uvicorn tests.fake_server:app --port 8100
"""

from app.main import app, get_provider
from tests.fake_claude import play_along, provider

app.dependency_overrides[get_provider] = lambda: provider(play_along)
