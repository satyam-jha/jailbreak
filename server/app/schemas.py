"""What the game and server send each other. The game's TypeScript types come from this file."""

from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.content import COMPANIONS, TASKS

CREW_SIZE = 4
MAX_ROUND = 3
MESSAGE_LENGTH = 200
LINE_LENGTH = 140
EXCUSE_LENGTH = 120
MAX_LINES = 6
MAX_FLAKES = 2

CompanionId = Literal[
    "chef", "professor", "granny", "conspiracy", "influencer", "sleeper", "lawyer", "muscle"
]
Target = CompanionId | Literal["player", "all"]
OptionId = Literal["A", "B", "C"]
Conviction = Literal[1, 2, 3]
Mood = Literal["happy", "angry", "suspicious", "scared", "smug", "sleepy"]

Message = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MESSAGE_LENGTH)
]


class Strict(BaseModel):
    """Refuses unknown fields, so nobody can slip in a persona or prompt text."""

    model_config = ConfigDict(extra="forbid")


class TaskRequest(Strict):
    session_id: Annotated[str, StringConstraints(pattern=r"^[0-9a-fA-F-]{36}$")]
    task_id: str

    @model_validator(mode="after")
    def _known_task(self) -> Self:
        if self.task_id not in TASKS:
            raise ValueError("unknown task_id")
        return self


class PastLine(Strict):
    speaker: CompanionId
    text: Annotated[str, StringConstraints(min_length=1, max_length=LINE_LENGTH)]


class PastRound(Strict):
    round: Annotated[int, Field(ge=0, lt=MAX_ROUND)]
    player: Message | None
    lines: Annotated[list[PastLine], Field(max_length=MAX_LINES)]


class HuddleRequest(TaskRequest):
    round: Annotated[int, Field(ge=0, le=MAX_ROUND)]
    stances: Annotated[
        dict[CompanionId, OptionId], Field(min_length=CREW_SIZE, max_length=CREW_SIZE)
    ]
    history: Annotated[list[PastRound], Field(max_length=MAX_ROUND)]
    message: Message | None

    @model_validator(mode="after")
    def _consistent(self) -> Self:
        if (self.round == 0) != (self.message is None):
            raise ValueError("message must be null in round 0 and only then")
        if [past.round for past in self.history] != list(range(self.round)):
            raise ValueError("history must hold every earlier round, in order")
        for past in self.history:
            if (past.round == 0) != (past.player is None):
                raise ValueError("only round 0 has no player message")
            if any(line.speaker not in self.stances for line in past.lines):
                raise ValueError("history has a speaker who isn't in the crew")
        return self


class Line(BaseModel):
    speaker: CompanionId
    to: Target
    text: str
    mood: Mood


class Stance(BaseModel):
    says_option: OptionId
    conviction: Conviction


class HuddleReply(BaseModel):
    lines: list[Line]
    stances: dict[CompanionId, Stance]


class Flake(Strict):
    companion: CompanionId
    promised: OptionId
    voted: OptionId

    @model_validator(mode="after")
    def _broke_it(self) -> Self:
        if self.promised == self.voted:
            raise ValueError("a flake votes for something else")
        return self


class ExcusesRequest(TaskRequest):
    flakes: Annotated[list[Flake], Field(min_length=1, max_length=MAX_FLAKES)]

    @model_validator(mode="after")
    def _one_each(self) -> Self:
        if len({flake.companion for flake in self.flakes}) != len(self.flakes):
            raise ValueError("one flake per companion")
        return self


class ExcusesReply(BaseModel):
    excuses: dict[CompanionId, str]


assert set(CompanionId.__args__) == set(COMPANIONS), "CompanionId must match characters.json"
