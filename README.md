# Jailbreak

A funny top-down 2D jail-escape game with AI companions who break their promises.

**Status:** milestone 3 of 6. A full run is playable offline, with canned lines and placeholder art.
There is no sound yet, and the crew isn't connected to Claude yet.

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

Then open http://localhost:5173. Walk with WASD or the arrow keys, press E to talk or to start the
huddle, and press any key to skip a line.

Every roll comes from the run's seed, which the end screen shows. Add `?seed=123` to the address to
play a particular one. The browser keeps the last run in `localStorage` under `jailbreak.lastRun`: its
seed and every choice made, which `replayRun` in `src/core/run.ts` can play back.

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
npm --prefix game run simulate -- 8 9 10
```

## Redraw the placeholder art

Draws every placeholder image and updates `game/public/assets/manifest.json`. It leaves alone any
entry whose `source` isn't `placeholder`, so real art is safe.

```bash
npm --prefix game run placeholders
```

## Layout

| Folder | Holds |
|---|---|
| `content/` | Characters, tasks, power-ups and canned lines, shared by game and server |
| `game/` | The browser game: `src/core` rules, `src/ai` brains, `src/app` pacing, input and sound, `src/world` Phaser, `src/ui` React |
| `server/` | FastAPI server, the only part that calls Claude |
| `desktop/` | Electron wrapper (milestone 6) |
| `docs/` | Build spec and architecture plan |

The previous Godot game is kept at the git tag `legacy-godot`.
