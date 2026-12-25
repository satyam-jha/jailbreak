import '@fontsource/atkinson-hyperlegible/latin-400.css';
import '@fontsource/atkinson-hyperlegible/latin-700.css';
import '@fontsource/bowlby-one/latin-400.css';
import { createRoot } from 'react-dom/client';
import env from '../config/env.json' with { type: 'json' };
import feel from '../config/feel.json' with { type: 'json' };
import type { Brain } from './ai/brain.ts';
import { LiveBrain } from './ai/liveBrain.ts';
import { MockBrain } from './ai/mockBrain.ts';
import { watchKeys } from './app/actions.ts';
import { playMusic, playSound, unlockAudioOnFirstInput } from './app/audio.ts';
import { Session } from './app/session.ts';
import { loadAssets } from './assets.ts';
import { createRng } from './core/rng.ts';
import { balance, content, mockLines } from './data.ts';
import { App } from './ui/App.tsx';
import './ui/styles.css';
import { createWorld } from './world/createWorld.ts';

/** Add ?ai=live or ?ai=mock to the address to override config/env.json. */
function makeBrain(seed: number): Brain {
  const mock = new MockBrain(mockLines, balance, createRng(seed)('mock'));
  const mode = new URLSearchParams(location.search).get('ai') ?? env.ai_mode;
  if (mode !== 'live') return mock;
  return new LiveBrain({
    serverUrl: env.server_url,
    timeoutMs: env.timeout_ms,
    sessionId: crypto.randomUUID(),
    fallback: mock,
  });
}

const session = new Session({
  content,
  balance,
  feel,
  makeBrain,
  idleLine: (id) => {
    const lines = mockLines[id]!.idle;
    return lines[Math.floor(Math.random() * lines.length)]!;
  },
  playSound,
  playMusic,
  onAction: (run) => {
    try {
      // Seed plus log replays the run exactly. See README.md.
      localStorage.setItem('jailbreak.lastRun', JSON.stringify({ seed: run.getState().seed, log: run.getLog() }));
    } catch {
      // Private windows can refuse storage. The game doesn't need it.
    }
  },
});

/** Add ?seed=123 to the address to play a particular run. */
function pickSeed(): number {
  const asked = new URLSearchParams(location.search).get('seed');
  return asked && /^\d{1,9}$/.test(asked) ? Number(asked) : Math.floor(Math.random() * 1_000_000);
}

watchKeys();
unlockAudioOnFirstInput();
await loadAssets();
createWorld(document.getElementById('world')!, session);
createRoot(document.getElementById('ui')!).render(<App session={session} pickSeed={pickSeed} />);
