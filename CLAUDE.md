# Jailbreak project rules

A funny top-down 2D jail-escape game. The player drafts four AI-driven companions
and talks them into voting for a plan. They may promise one thing and vote for another.

- `docs/BUILD_SPEC.pdf` defines the rules, content, AI behaviour and assets.
- `docs/ARCHITECTURE.md` defines the tech stack, layout and build order. It replaces
  every Godot-specific part of the spec.
- The old Godot game is only at the git tag `legacy-godot`. Don't copy from it.

## Rules

1. `game/src/core/` holds all game rules. It never imports Phaser, React, the network
   or any other `src/` folder. ESLint enforces this.
2. The AI writes dialogue and states a promise. Game code decides flakes, votes, dice and heat.
3. Every random choice in `core/` uses a named stream from `core/rng.ts`. Never `Math.random`.
4. Tuning numbers go in `game/config/balance.json`. Characters, tasks, power-ups and canned
   lines go in `content/`, with character stats and power-up effects beside their text. No numbers or character text hard-coded in scenes or components.
5. Never put an API key in `game/` or `desktop/`. Only the server reads it.
6. The server keeps no game state and never accepts persona or prompt text from the game.
7. If a live AI call fails, use mock lines for that round. The player never sees an error.
8. Load art and audio by id through `game/public/assets/manifest.json`, never by path.
   A missing file shows a placeholder and logs a warning.
9. Work one milestone at a time: test, commit, and report what was and wasn't tested.

## Checks

`./check.sh` runs everything. See `README.md` for the separate commands.
