# Jailbreak: architecture plan

Status: accepted 26 Dec 2026. All six milestones are built. Real runs have been played with Gemini, not yet with Claude. The Windows app is untested.

This is a brand-new game. No code, content, names or art come from the old Godot project.

The "Jailbreak game base version build spec" still defines the rules, content, AI behaviour and assets. This plan replaces its Godot-specific parts with Phaser and TypeScript.

## 1. Summary

- **Game:** a browser game in TypeScript. Phaser draws the walkable rooms; React draws the chat, voting and cards.
- **AI server:** a small Python FastAPI app that stores no game state. It turns "crew + task + what the player said" into dialogue and stated promises.
- **AI companions:** one AI call writes the whole group's reaction. There are no autonomous agents, tools or loops.
- **Desktop:** the same browser build wrapped in Electron for macOS and Windows.
- **Offline first:** the whole game works with canned dialogue before any AI is connected.

## 2. Tech stack

Versions are the latest published on 26 Dec 2026. Lockfiles will pin them.

| Part | Choice | Why |
|---|---|---|
| Language | TypeScript 6, strict mode | Catches rule and data mistakes early. 7 is out, but the linter doesn't support it yet |
| Rooms and movement | Phaser 4.3, Arcade Physics | Sprites, tilemaps, collision, camera and audio built in |
| Interface | React 19 over the game canvas | Sharp text, scrolling chat, real text inputs and phone keyboards |
| Build | Vite 8 | Fast reload, static web output |
| Rule tests | Vitest 5 | Runs the rules without a browser |
| Full-run tests | Playwright | Plays the real game in Chrome, Firefox and WebKit (Safari's engine) |
| Desktop | Electron 45 with electron-builder | Same browser engine on both systems |
| Server | Python 3.12+, FastAPI, Pydantic 2 | Named in the spec |
| AI | Gemini (`gemini-3.5-flash-lite`) or Claude (`claude-haiku-5-5`), picked by `AI_MODEL` | Gemini has a free tier for development. Claude is the paid choice. Prompts, checks and fallback are shared |
| Python tooling | `uv`, `pytest`, `ruff` | Reproducible installs |

**Tools needed:** Node 26 LTS, and `uv`, which also installs the right Python.

**Why Electron and not Tauri:** Tauri makes smaller apps but uses a different browser engine on each system and needs Rust. Electron behaves the same everywhere.

## 3. System overview

```
Browser or Electron
  ui/      React: menu, draft, chat log, vote reveal, power-ups, end screen
  world/   Phaser: rooms, walking, companions, bubbles, badges
              |  both read state and send actions
              v
  core/    run state, rng, draft, vote, resolver, power-ups
           plain TypeScript: no Phaser, React or network
              |
  ai/      Brain interface
             MockBrain  canned lines, offline
             LiveBrain  HTTP, falls back to MockBrain
              |
              |  POST /v1/huddle, POST /v1/excuses, GET /health
              v
FastAPI server (no game state)
  schemas -> prompts -> provider -> validate/repair -> response
              |
              v
Gemini or Claude API (the keys exist only here)
```

Three boundaries matter:

1. **`core/` imports nothing visual.** A test can play a whole run in milliseconds. A lint rule enforces this.
2. **The rest of the game only knows `Brain`.** It can't tell whether a line came from an AI or a file.
3. **The server only returns words and stated promises.** It is never told about flake chances, dice or heat, so it can't leak them.

### Folder layout

```
jailbreak/
  CLAUDE.md              project rules
  content/               shared by game and server
    characters.json  tasks.json  powerups.json
    mock/                canned lines, one file per companion
  game/
    config/balance.json  all tuning numbers
    config/env.json      server URL and ai_mode: mock | live
    config/rooms.json    room layouts as text grids
    src/core/  src/ai/  src/app/  src/world/  src/ui/
    src/api/             types generated from the server
    public/assets/       art, audio, manifest.json
    tools/               placeholder generator, balance simulator
    tests/
  desktop/               Electron wrapper
  server/
    app/                 main, schemas, content, prompts, provider, drafts, limits
    personas/            one file per companion
    evals/               20 scripted arguments, played with the real AI
    tests/
    .env.example
  docs/
```

### Keeping two languages in sync

- **API shapes** are defined once, in Pydantic. FastAPI publishes them as OpenAPI, and `openapi-typescript` generates the game's types. A check fails if the generated file is stale.
- **Characters and tasks** live once in `content/`. The server reads the same task text the player sees.

### Run flow

One state machine in `core/` owns the order:

```
MENU -> PICK_CHARACTER -> DRAFT x4 -> ROOM -> HUDDLE -> VOTE -> RESOLVE
  RESOLVE -> POWERUP -> ROOM    after tasks 1-3
  RESOLVE -> END                after the final escape, or when heat reaches 5
```

### Movement

- Keys map to named actions (`move_up`, `interact`), so touch controls can be added later.
- Opening any text box turns off Phaser's keyboard input, so typing "w" never moves the character.
- Companions find their way on the 16 px tile grid. Doorway tiles are off limits as stopping places. A companion stuck for 2 seconds is moved next to the player.

### Screen size

The world is drawn at 640 × 360 and scaled with nearest-neighbour filtering. React text sits above it at the screen's full resolution, so pixel art stays crisp and the chat stays readable.

### Randomness and replay

One run seed feeds separate named streams: draft, tasks, opening stances, votes, dice, power-ups and mock dialogue. With one shared stream, a mock fallback would use up extra numbers and change later dice rolls. `Math.random` is banned in `core/`.

A seed alone can't replay a live run, because AI replies vary. Each run also keeps a log of player inputs and brain replies. Seed plus log reproduces any bug.

## 4. How the AI companions work

### One director call, not four agents

Each round makes one request in which the AI writes all four characters. Four separate agents would cost about four times as much, take longer, and struggle to interrupt and insult each other. Each companion's individuality comes from their persona, current stance, rival and history.

### Who decides what

| Decision | Decided by |
|---|---|
| Opening choice | Game: likes, dislikes and seeded noise |
| Dialogue and mood | AI |
| Whether an argument persuades someone, and conviction 1–3 | AI, validated by the server |
| Whether they break the promise | Game |
| Votes, ties, dice, heat, power-ups | Game |
| Excuse for a broken promise | AI, after the game has decided it |

### One round

1. The player sends a message. Input locks, and "..." bubbles appear over the crew.
2. `LiveBrain` posts the task id, stances, history and message.
3. The server validates the request, then builds the prompt:
   - **System prompt, identical for every request:** comedy and safety rules, all 8 personas, all 7 tasks. This can be cached across all players.
   - **User message:** who is in this crew, stances, history, and the player's words as clearly labelled JSON data.
4. The AI replies through structured outputs.
5. The server checks and repairs the reply, then returns it.
6. The game plays the lines one at a time and updates the badges.

### Making replies reliable

- **The model judges the player's argument first, then stances, then lines.** Without that first step, lazy messages sometimes worked. The AI commits to who changes their mind, then writes dialogue to match.
- **Stances are a list in the model's schema.** Structured outputs can't express a map with changing keys. The server converts it to the map in the spec.
- **The server checks what the schema can't.** Structured outputs don't enforce text length, number ranges or list sizes. The server also checks that every speaker is in the crew, and compares fixed values case-insensitively.
- **Small faults are repaired without another call:**
  - An overlong line is cut at a word boundary.
  - Someone who changed stance without speaking goes back to their old stance.
  - Round 0 stances are reset to what the game sent.
- **Anything worse becomes a mock round:** refusal, truncated output, wrong crew, too few lines, or no line answering another companion.
- **Timeouts:** 10 s on the server with SDK retries off, and 12 s in the game. The SDK retries twice by default, which would overrun the limit.
- **Settings:** low effort, and enough `max_tokens` for thinking plus the reply. Tune both in milestone 5.

### Abuse and safety

- Player text and history are both untrusted, because a web client can forge history. Both are length-limited and passed as data, never as instructions.
- `round` must be 0–3 and match the length of `history`. The game enforces the message limit, including the 2-message limit from Guard's Radio.
- The server allows browser requests only from the game's own addresses.
- `limits.py` starts as a stub with a clear place for the per-IP, per-session and daily spending limits needed at web launch.

### Waiting time

- Round 0 is requested as the player enters the room, so the opening argument is usually ready by the time they reach the marker.
- Excuses are requested as soon as votes are computed, while the honest votes are being revealed. Broken promises come last, so the wait is hidden.

### Cost

About **$0.01–0.02 per full run**. This assumes 20 calls, each with roughly 3,000 input and 700 output tokens, at $0.10 and $0.50 per million. It is an estimate; the server logs real token counts from the first live call.

### Mock mode

`MockBrain` uses the switching odds from the spec and canned lines per companion: arguments by tag, rival insults, reactions, mind-changes and excuses. Plan for about 25–30 lines per companion. These lines also cover live failures, so they need to be funny in their own right.

## 5. How assets are created

### Loading

Code asks for an id such as `char.granny.sheet`, never a path. `manifest.json` maps ids to files. If a file is missing, the game draws a placeholder and logs a warning.

### Stage 1: placeholders (base version)

A Node script, `game/tools/make-placeholders.ts`, draws everything as SVG and saves it as PNG. No art software is needed, and any asset can be rebuilt with one command.

| Asset | Placeholder |
|---|---|
| 11 sprite sheets | Coloured body, initial, direction marker, simple walk bob |
| 11 portraits, 96 × 96 | Larger version of the same character, with a simple face |
| 6 mood icons, 12 power-up icons | Simple shapes |
| Tileset, 16 × 16 | Floor, wall, door and furniture |
| 7 rooms | Text-grid layouts in JSON using that tileset, each with its own props and tint |
| Interface | CSS panels, buttons, heat meter and vote cards |
| Sound effects | Files from `jail_audio.zip` if you add it; otherwise the ids stay empty, as the spec says |
| Music | Same |

Sheet layout: 4 columns (frames) by 8 rows (idle and walk, each in 4 directions), which is 128 × 256 px. The spec doesn't say whether idle and walk share frames; this assumes they don't.

### Stage 2: real art (after the base version is fun)

1. **Tiles and props:** a CC0 pack, such as Kenney's, recoloured to one palette.
2. **Characters:** one hand-made base body with the walk cycle, then hair, hats and outfits layered per character. This keeps 11 characters consistent.
3. **AI image generation:** useful for portraits and concept art. It is weak at consistent four-direction walk cycles, so don't rely on it for sprite sheets.
4. **Licences:** record source and licence for every manifest entry from day one, which covers the Steam check in the spec.

## 6. Problems found in the spec

1. **The spec's difficulty is too easy.** `npm run simulate` plays 5,000 offline runs per strategy on the real rules, power-ups included. The crew's reactions are the mock ones, so live AI will differ.

   | Difficulty (safe / risky / absurd) | Random choices, silent | Good choices, 3 messages |
   |---|---|---|
   | 7 / 8 / 9 (spec) | 90% win | 97% win |
   | 8 / 9 / 10 | 70% | 88% |
   | 9 / 10 / 11 (current) | 46% | 68% |
   | 10 / 11 / 12 | 22% | 43% |

   Changing it is one block in `balance.json`.

   Also watch how often the player gets their way: with the spec's 35% switching chance, three messages for the same option win the vote 95% of the time. That leaves few votes where a broken promise changes the plan. Measured in milestone 3 over 3,000 offline runs per row, always arguing for the risky plan: more than half of votes include a flake, but a flake changes which plan wins in 21% of votes with no messages, 12% with one and 7% with three.

2. **Rules the spec leaves open.** Built this way:
   - Master Spoon rerolls the first result that isn't a success, messy included.
   - Flake modifiers from power-ups apply before the 5–60% clamp.
   - If the player's vote doesn't count, their stats don't count for that roll either.
   - A reroll replaces the first roll, even if it is worse.
   - Power-ups already taken aren't offered again.
   - In mock mode, conviction is 3 for an option the companion likes, 1 for one they hate, and 2 otherwise.

## 7. Build order

Each milestone ends with tests, a commit and a short report.

| # | Milestone | Done when |
|---|---|---|
| 1 | **Clean start.** Tag the old game `legacy-godot`, start a new branch without its files, install tools, set up the folders and `CLAUDE.md` | An empty room runs in the browser, and all test commands pass |
| 2 | **Rules without screens.** `core/`, all content JSON, balance simulator | Tests cover every rule and power-up; same seed and inputs give the same run |
| 3 | **Playable mock run.** Movement, companions, 7 rooms, huddle, vote reveal, placeholders | A full run can be won and lost offline; typing never moves the character |
| 4 | **Live companions.** FastAPI server, `LiveBrain`, fallback | Stopping the server mid-run switches to mock lines without breaking the game |
| 5 | **Quality check.** 20 scripted arguments with saved transcripts | Every reply is valid, and lazy arguments fail more often than good ones |
| 6 | **Desktop builds.** macOS and Windows | The Mac app completes a run; Windows is reported untested unless you have a PC |

Milestone 3 is the largest. Check whether the game is fun at the end of it: if the vote reveal isn't funny with canned lines, fix that before adding AI.
