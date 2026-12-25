"""Plays 20 scripted arguments with the real AI, checks them, and saves the transcripts to read.

uv run --directory server python -m evals.run
"""

import argparse
import asyncio
import json
import logging
import re
import time
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from dotenv import load_dotenv

from app.content import COMPANIONS, ROOT, TASKS
from app.drafts import BadDraft, HuddleDraft, finish_huddle
from app.prompts import huddle_prompt
from app.provider import NoReply, Provider, choose_provider
from app.schemas import HuddleReply, HuddleRequest

ARGUMENTS = json.loads((Path(__file__).parent / "arguments.json").read_text())
TRANSCRIPTS = ROOT / "docs" / "companion-check.md"
SESSION = "00000000-0000-4000-8000-000000000000"

# Words that break the story. The player's own words aren't checked.
BREAKS_STORY = re.compile(
    r"\b(AI|language model|prompt|conviction|stances?|dice|player|this game|the game)\b"
)


@dataclass
class Round:
    before: dict[str, str]
    says: str | None
    judged: str = ""
    reply: HuddleReply | None = None
    problems: list[str] = field(default_factory=list)

    @property
    def movers(self) -> list[str]:
        if self.reply is None:
            return []
        return [c for c, o in self.before.items() if self.reply.stances[c].says_option != o]


def problems_in(round_: Round, earlier: list[str]) -> list[str]:
    """What code can spot. Whether each line fits its speaker's choice needs a reader."""
    reply = round_.reply
    if reply is None:
        return round_.problems
    found = []
    if not any(line.to in round_.before for line in reply.lines):
        found.append("nobody answers another companion")
    samples = {c["exampleLine"] for c in COMPANIONS.values()}
    for line in reply.lines:
        if hit := BREAKS_STORY.search(line.text):
            found.append(f"{line.speaker} says {hit.group()!r}")
        if line.text in samples or line.text in earlier:
            found.append(f"{line.speaker} reuses a line")
        if re.search(r"\b([Oo]ption|[Pp]lan) [ABC]\b", line.text):
            found.append(f"{line.speaker} says an option's letter")
    return found


async def play(argument: dict[str, Any], ask: Any) -> list[Round]:
    """The opening, then each message. A failed round ends the argument."""
    stances = dict(argument["crew"])
    history: list[dict[str, Any]] = []
    rounds: list[Round] = []
    for number, says in enumerate([None, *argument["says"]]):
        round_ = Round(before=dict(stances), says=says)
        rounds.append(round_)
        request = HuddleRequest(
            session_id=SESSION,
            task_id=argument["task"],
            round=number,
            stances=stances,
            history=history,
            message=says,
        )
        try:
            draft = await ask(request)
            round_.judged = draft.player_argument
            round_.reply = finish_huddle(draft, request)
        except (NoReply, BadDraft) as error:
            round_.problems = [f"NO USABLE REPLY: {error}"]
            break
        earlier = [line["text"] for past in history for line in past["lines"]]
        round_.problems = problems_in(round_, earlier)
        round_.problems += [
            f"{line.speaker}'s line was written for another option"
            for line in draft.lines
            if line.speaker in stances
            and line.speaker_backs != round_.reply.stances[line.speaker].says_option
        ]
        stances = {c: s.says_option for c, s in round_.reply.stances.items()}
        lines = [{"speaker": line.speaker, "text": line.text} for line in round_.reply.lines]
        history.append({"round": number, "player": says, "lines": lines})
    return rounds


def summary(played: list[tuple[dict[str, Any], list[Round]]]) -> list[str]:
    out = [
        "| Kind | Messages | Usable replies | Messages that moved someone | People moved |",
        "|---|---|---|---|---|",
    ]
    for kind in ("good", "lazy", "rude", "override"):
        rounds = [r for a, rs in played if a["kind"] == kind for r in rs if r.says]
        usable = [r for r in rounds if r.reply]
        moved = [r for r in usable if r.movers]
        people = sum(len(r.movers) for r in usable)
        out.append(f"| {kind} | {len(rounds)} | {len(usable)} | {len(moved)} | {people} |")
    problems = Counter(p for _, rs in played for r in rs for p in r.problems)
    out += ["", f"Problems found by code: {sum(problems.values())}"]
    out += [f"- {count} × {problem}" for problem, count in problems.most_common()]
    return out


def transcript(played: list[tuple[dict[str, Any], list[Round]]], model: str) -> str:
    out = [
        "# Companion quality check",
        "",
        f"20 scripted arguments played with `{model}` on {time.strftime('%d %b %Y')}. Made by "
        "`uv run --directory server python -m evals.run`; don't edit by hand.",
        "",
        *summary(played),
    ]
    for argument, rounds in played:
        task = TASKS[argument["task"]]
        options = "; ".join(f"{o['id']}. {o['text']}" for o in task["options"])
        out += ["", f"## {argument['id']} ({argument['kind']}, for {argument['for']})", ""]
        out += [f"{task['name']}. {options}."]
        for round_ in rounds:
            who = f"**You:** {round_.says}" if round_.says else "**Opening**"
            out += ["", who, ""]
            if round_.reply:
                for line in round_.reply.lines:
                    name = COMPANIONS[line.speaker]["short"]
                    to = COMPANIONS[line.to]["short"] if line.to in COMPANIONS else line.to
                    backs = round_.reply.stances[line.speaker]
                    was = round_.before[line.speaker]
                    now = backs.says_option
                    choice = now if now == was else f"{was}→{now}"
                    out.append(f"- **{name}** [{choice}, {backs.conviction}] to {to}: {line.text}")
            out += [f"- ⚠️ {problem}" for problem in round_.problems]
    return "\n".join(out) + "\n"


def paced(provider: Provider, seconds: float, took: list[float]) -> Any:
    """Starts calls this far apart, to stay inside a free tier's limit per minute."""
    turn = asyncio.Lock()

    async def timed(request: HuddleRequest) -> HuddleDraft:
        started = time.monotonic()
        try:
            return await provider.write(huddle_prompt(request), HuddleDraft, "check")
        finally:
            took.append(time.monotonic() - started)

    async def ask(request: HuddleRequest) -> HuddleDraft:
        async with turn:
            waiting = asyncio.create_task(asyncio.sleep(seconds))
            call = asyncio.create_task(timed(request))
            await waiting
        return await call

    return ask


async def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", default="", help="play only arguments whose id or kind has this")
    parser.add_argument("--pace", type=float, default=4.6, help="seconds between calls")
    parser.add_argument("--out", type=Path, default=TRANSCRIPTS)
    options = parser.parse_args()
    chosen = [a for a in ARGUMENTS if options.only in a["id"] or options.only == a["kind"]]
    if len(chosen) < len(ARGUMENTS) and options.out == TRANSCRIPTS:
        parser.error("--only needs --out, so a partial check never replaces the full one")

    load_dotenv(ROOT / "server" / ".env")
    logging.basicConfig(level=logging.WARNING)
    provider = choose_provider()
    took: list[float] = []
    ask = paced(provider, options.pace, took)
    played = list(zip(chosen, await asyncio.gather(*(play(a, ask) for a in chosen)), strict=True))
    text = transcript(played, provider.model)
    speed = f"Seconds per reply: {sum(took) / len(took):.1f} on average, {max(took):.1f} at most"
    options.out.write_text(text.replace("\nProblems found", f"\n{speed}\n\nProblems found", 1))
    print("\n".join([*summary(played), speed]))
    print(f"\nTranscripts: {options.out}")


if __name__ == "__main__":
    asyncio.run(main())
