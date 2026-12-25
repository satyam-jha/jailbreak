import logging
import os
from functools import lru_cache
from pathlib import Path
from typing import Annotated

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.drafts import BadDraft, ExcusesDraft, HuddleDraft, finish_excuses, finish_huddle
from app.limits import check_limits
from app.prompts import excuses_prompt, huddle_prompt
from app.provider import NoReply, Provider
from app.schemas import ExcusesReply, ExcusesRequest, HuddleReply, HuddleRequest

load_dotenv(Path(__file__).parents[1] / ".env")

log = logging.getLogger("jailbreak")
log.setLevel(logging.INFO)
if not log.handlers:
    log.addHandler(logging.StreamHandler())

# The dev server and the finished build, on this machine.
LOCAL_GAME = "http://localhost:5173,http://localhost:4173"

app = FastAPI(title="Jailbreak dialogue server")
app.add_middleware(
    CORSMiddleware,
    allow_origins=(os.environ.get("ALLOWED_ORIGINS") or LOCAL_GAME).split(","),
    allow_methods=["GET", "POST"],
    allow_headers=["content-type"],
)


@lru_cache
def get_provider() -> Provider:
    return Provider()


ProviderDep = Annotated[Provider, Depends(get_provider)]


def _failed(label: str, error: Exception) -> HTTPException:
    log.warning("%s failed: %s", label, error)
    return HTTPException(502, "No usable reply")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/v1/huddle", dependencies=[Depends(check_limits)])
async def huddle(request: HuddleRequest, provider: ProviderDep) -> HuddleReply:
    label = f"huddle session={request.session_id} round={request.round}"
    try:
        draft = await provider.write(huddle_prompt(request), HuddleDraft, label)
        return finish_huddle(draft, request)
    except (NoReply, BadDraft) as error:
        raise _failed(label, error) from error


@app.post("/v1/excuses", dependencies=[Depends(check_limits)])
async def excuses(request: ExcusesRequest, provider: ProviderDep) -> ExcusesReply:
    label = f"excuses session={request.session_id}"
    try:
        draft = await provider.write(excuses_prompt(request), ExcusesDraft, label)
        return finish_excuses(draft, request)
    except (NoReply, BadDraft) as error:
        raise _failed(label, error) from error
