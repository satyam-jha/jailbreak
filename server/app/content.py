"""Characters, tasks and personas, loaded by id. The game never sends any of this text."""

import json
from pathlib import Path
from typing import Any

ROOT = Path(__file__).parents[2]


def _load(name: str) -> dict[str, Any]:
    return json.loads((ROOT / "content" / name).read_text(encoding="utf-8"))


_tasks = _load("tasks.json")

COMPANIONS: dict[str, dict[str, Any]] = {c["id"]: c for c in _load("characters.json")["companions"]}
TASKS: dict[str, dict[str, Any]] = {t["id"]: t for t in [*_tasks["tasks"], _tasks["final"]]}
PERSONAS: dict[str, str] = {
    id: (ROOT / "server" / "personas" / f"{id}.md").read_text(encoding="utf-8").strip()
    for id in COMPANIONS
}
