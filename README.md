# Jailbreak

A funny top-down 2D jail-escape game with AI companions who break their promises.

**Status:** milestone 2 of 6. All the game rules are built and tested, but there are no screens for
them yet: the game still shows an empty cell.

## Set up

You need Node 26 and [uv](https://docs.astral.sh/uv/), which installs Python itself.

```bash
npm --prefix game ci
```

```bash
(cd game && npx playwright install chromium firefox webkit)
```

```bash
uv sync --project server
```

## Run the game

```bash
npm --prefix game run dev
```

Then open http://localhost:5173.

## Run the AI server

The game doesn't use it yet. It only answers `GET /health` for now.

```bash
uv run --directory server uvicorn app.main:app --port 8000
```

## Run every check

```bash
./check.sh
```

## Check the difficulty

Plays thousands of offline runs and prints the win rates. Add three numbers to try other
difficulties for safe, risky and absurd plans.

```bash
npm --prefix game run simulate -- 9 10 11
```

## Layout

| Folder | Holds |
|---|---|
| `content/` | Characters, tasks, power-ups and canned lines, shared by game and server |
| `game/` | The browser game: `src/core` rules, `src/ai` brains, `src/world` Phaser, `src/ui` React |
| `server/` | FastAPI server, the only part that calls Claude |
| `desktop/` | Electron wrapper (milestone 6) |
| `docs/` | Build spec and architecture plan |

The previous Godot game is kept at the git tag `legacy-godot`.
