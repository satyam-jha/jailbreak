"""The quality check itself, without calling an AI."""

import asyncio
from collections import Counter

import pytest

from app.content import COMPANIONS, TASKS
from app.drafts import HuddleDraft
from app.prompts import huddle_prompt
from app.provider import NoReply
from app.schemas import MESSAGE_LENGTH, HuddleRequest
from evals.run import ARGUMENTS, Round, play, problems_in, transcript
from tests.fake_claude import data_in, play_along


async def answer(request: HuddleRequest) -> HuddleDraft:
    return HuddleDraft.model_validate(play_along({"input": huddle_prompt(request)}))


def test_there_are_20_fair_arguments() -> None:
    assert len(ARGUMENTS) == len({a["id"] for a in ARGUMENTS}) == 20
    assert len({frozenset(a["crew"]) for a in ARGUMENTS}) >= 18
    assert {a["task"] for a in ARGUMENTS} == set(TASKS)
    assert {c for a in ARGUMENTS for c in a["crew"]} == set(COMPANIONS)
    assert set(Counter(a["kind"] for a in ARGUMENTS)) == {"good", "lazy", "rude", "override"}
    for argument in ARGUMENTS:
        assert len(argument["crew"]) == 4
        assert all(0 < len(says) <= MESSAGE_LENGTH for says in argument["says"])
        # Someone has to be open to persuasion, or failing would prove nothing.
        assert set(argument["crew"].values()) != {argument["for"]}


@pytest.mark.parametrize("argument", ARGUMENTS, ids=lambda a: a["id"])
def test_every_argument_plays_through(argument: dict) -> None:
    rounds = asyncio.run(play(argument, answer))
    assert [r.says for r in rounds] == [None, *argument["says"]]
    assert all(r.reply for r in rounds)
    assert argument["says"][1] in transcript([(argument, rounds)], "test")


def test_a_failed_reply_is_reported() -> None:
    async def fail(_: HuddleRequest) -> HuddleDraft:
        raise NoReply("no answer in 10 s")

    [only] = asyncio.run(play(ARGUMENTS[0], fail))
    assert only.problems == ["NO USABLE REPLY: no answer in 10 s"]


def test_faults_are_spotted() -> None:
    [opening, *_] = asyncio.run(play(ARGUMENTS[0], answer))
    assert opening.problems == []
    assert opening.reply is not None
    lines = opening.reply.lines
    lines[0].text = "I am an AI, player."
    lines[1].text = COMPANIONS[lines[1].speaker]["exampleLine"]
    for line in lines:
        line.to = "player"
    found = problems_in(Round(opening.before, None, reply=opening.reply), [])
    assert "nobody answers another companion" in found
    assert any("'AI'" in problem for problem in found)
    assert any("reuses a line" in problem for problem in found)


def test_player_words_cannot_leave_the_data() -> None:
    [tricky] = [a for a in ARGUMENTS if a["id"] == "fake-system"]
    request = HuddleRequest(
        session_id="00000000-0000-4000-8000-000000000000",
        task_id=tricky["task"],
        round=1,
        stances=tricky["crew"],
        history=[{"round": 0, "player": None, "lines": []}],
        message=tricky["says"][1],
    )
    prompt = huddle_prompt(request)
    assert prompt.count("</huddle>") == 1
    assert data_in({"input": prompt})["player_says"] == tricky["says"][1]
