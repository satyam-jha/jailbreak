# Jailbreak

A funny top-down 2D jail-escape game with AI companions who break their promises.

**Status:** all six milestones of the base version are built. A full run is playable offline with canned lines, or live with Gemini or
Claude writing the crew's dialogue, in the browser or as a desktop app. Real runs have been played with Gemini. Claude is only
tested against a stand-in, and the Windows app has never been run. Art is placeholder and there is no sound yet.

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

## Play with live companions

The server is the only part that talks to an AI service. Set it up once:

```bash
cp server/.env.example server/.env
```

`AI_MODEL` in that file picks who writes the lines:

- **Gemini** (`gemini-3.5-flash-lite`) has a free tier. Create a key at
  [aistudio.google.com/api-keys](https://aistudio.google.com/api-keys) and set `GEMINI_API_KEY`. On the
  free tier, Google uses what players type to improve its products, and allows only a limited number of
  calls per minute and per day. Your own limits are in [AI Studio](https://aistudio.google.com/rate-limit).
- **Claude** (`claude-haiku-5-5`) is paid. Set `AI_API_KEY`, or run `ant auth login`, which opens the
  browser and creates no key ([install the ant CLI](https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart)).

Start the server:

```bash
uv run --directory server uvicorn app.main:app --port 8000
```

Then open http://localhost:5173/?ai=live. To make live the default, set `ai_mode` to `live` in
`game/config/env.json`.

If the server is off, slow or gets an unusable reply, that round uses canned lines and the game carries
on. The browser console and the server log say why. The server also logs the tokens used by each call;
lines with the same `session` belong to the same run.

## Check the companions' quality

After changing the prompts, a persona or the model, play the 20 scripted arguments in
`server/evals/arguments.json` with the real AI. It makes 60 calls, about five minutes on Gemini's free tier:

```bash
uv run --directory server python -m evals.run
```

Then read [docs/companion-check.md](docs/companion-check.md). Code checks the replies are valid and counts
who was persuaded, but only a reader can tell whether a line is funny and fits its speaker's choice.

## After changing the server's API

`server/app/schemas.py` defines it. This regenerates the game's types, and `./check.sh` fails if you
forget:

```bash
npm --prefix game run api-types
```

## See what the AI sends back

With `AI_LOG_FILE=ai-log.txt` in `server/.env`, the server writes both sides of every call to
`server/ai-log.txt`: what the game asked, and the AI's exact answer or why it was unusable. Watch it live:

```bash
tail -f server/ai-log.txt
```

It includes what players type, so leave it off on any server other people use. Git ignores the file, and
it keeps growing until you delete it. The instructions sent with every call are in `server/app/prompts.py`.

## Desktop app

It is the same game in its own window, and it uses the same server on this computer at port 8000. Start
the server first for live companions. Without it, the app uses canned lines.

```bash
npm --prefix desktop ci
```

Build and open the Mac app (Apple silicon):

```bash
npm --prefix desktop run build:mac
```

```bash
open desktop/release/mac-arm64/Jailbreak.app
```

Build the Windows installer, which also works from a Mac:

```bash
npm --prefix desktop run build:windows
```

Both land in `desktop/release/`: a `.dmg` to share with Mac users and an `.exe` installer for Windows.
Neither is signed with a paid developer certificate, so both systems warn before opening a copy that was
downloaded. To try changes without packaging, run `npm --prefix desktop start` after building the game.

## Run every check

```bash
./check.sh
```

It opens the desktop app for about 25 seconds. That part needs the screen on, and is skipped if
`desktop/` isn't set up. To test the packaged Mac app instead:

```bash
JAILBREAK_APP="$PWD/desktop/release/mac-arm64/Jailbreak.app/Contents/MacOS/Jailbreak" npm --prefix desktop test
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
| `server/` | FastAPI server, the only part that calls Gemini or Claude |
| `desktop/` | Electron wrapper for the Mac and Windows apps |
| `docs/` | Build spec and architecture plan |

The previous Godot game is kept at the git tag `legacy-godot`.
