"""What the AI is asked to return, and the checks that turn it into a reply for the game.

Structured outputs fix the shape but not text length, list size or who is in the crew.
Small faults are repaired here. Anything worse raises BadDraft, and the game uses canned lines.
"""

import logging
from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator, Field

from app.content import COMPANIONS
from app.schemas import (
    EXCUSE_LENGTH,
    LINE_LENGTH,
    MAX_LINES,
    CompanionId,
    Conviction,
    ExcusesReply,
    ExcusesRequest,
    HuddleReply,
    HuddleRequest,
    Line,
    Mood,
    OptionId,
    Stance,
    Target,
)

log = logging.getLogger("jailbreak")

MIN_LINES = 3
MAX_OPENING_LINES = 4


class BadDraft(Exception):
    pass


# Fixed values can come back in another case, such as "Granny" for "granny".
_lower = BeforeValidator(lambda value: value.lower() if isinstance(value, str) else value)
_upper = BeforeValidator(lambda value: value.upper() if isinstance(value, str) else value)


class StanceDraft(BaseModel):
    companion: Annotated[CompanionId, _lower]
    why: str = Field(description="At most 8 words: what keeps them or moves them this round")
    says_option: Annotated[OptionId, _upper]
    conviction: Conviction


class LineDraft(BaseModel):
    speaker: Annotated[CompanionId, _lower]
    to: Annotated[Target, _lower]
    speaker_backs: Annotated[OptionId, _upper] = Field(
        description="What the speaker backs at the end of this round. The text must fit it."
    )
    text: str
    mood: Annotated[Mood, _lower]


class HuddleDraft(BaseModel):
    """In thinking order: judge the message, settle who is persuaded, then write what they say.

    The game never sees `player_argument`, `why` or `speaker_backs`. They only make the rest
    more consistent.
    """

    player_argument: Literal["none", "weak", "good"]
    stances: list[StanceDraft]
    lines: list[LineDraft]


class ExcuseDraft(BaseModel):
    companion: Annotated[CompanionId, _lower]
    text: str


class ExcusesDraft(BaseModel):
    excuses: list[ExcuseDraft]


def shorten(text: str, limit: int) -> str:
    """Tidies spacing, and cuts long text after a whole word."""
    text = " ".join(text.split())
    if len(text) <= limit:
        return text
    cut = text[: limit - 1]
    if not text[limit - 1].isspace() and " " in cut:
        cut = cut.rsplit(" ", 1)[0]
    return cut.rstrip(" ,;:.-") + "…"


def finish_huddle(draft: HuddleDraft, request: HuddleRequest) -> HuddleReply:
    crew = request.stances
    stances = {
        s.companion: Stance(says_option=s.says_option, conviction=s.conviction)
        for s in draft.stances
    }
    if set(stances) != set(crew) or len(draft.stances) != len(crew):
        raise BadDraft("stances don't cover the crew exactly once")

    lines = []
    for line in draft.lines:
        text = shorten(line.text, LINE_LENGTH)
        if line.speaker not in crew:
            raise BadDraft("a line from someone outside the crew")
        if not text:
            continue
        known = line.to in crew or line.to in ("player", "all")
        to = line.to if known and line.to != line.speaker else "all"
        lines.append(Line(speaker=line.speaker, to=to, text=text, mood=line.mood))
    said = {line.text for past in request.history for line in past.lines}
    fresh = [line for line in lines if line.text not in said]
    if len(fresh) >= MIN_LINES:
        lines = fresh
    lines = lines[: MAX_OPENING_LINES if request.round == 0 else MAX_LINES]
    if len(lines) < MIN_LINES:
        raise BadDraft("too few lines")
    if not any(line.to in crew for line in lines):
        # The prompt asks for this. A round without it is still better than canned lines.
        for line in lines:
            named = [c for c in crew if c != line.speaker and COMPANIONS[c]["short"] in line.text]
            if named:
                line.to = named[0]
                break
        else:
            log.info("nobody answers another companion")

    speakers = {line.speaker for line in lines}
    for companion, option in crew.items():
        # The opening choices are the game's. After that, a change of mind has to be heard.
        if request.round == 0 or companion not in speakers:
            stances[companion].says_option = option
    return HuddleReply(lines=lines, stances=stances)


def finish_excuses(draft: ExcusesDraft, request: ExcusesRequest) -> ExcusesReply:
    given = {e.companion: shorten(e.text, EXCUSE_LENGTH) for e in draft.excuses}
    excuses = {flake.companion: given.get(flake.companion, "") for flake in request.flakes}
    if not all(excuses.values()):
        raise BadDraft("an excuse is missing")
    return ExcusesReply(excuses=excuses)
