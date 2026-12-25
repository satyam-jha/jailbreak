import characters from '../../content/characters.json' with { type: 'json' };
import powerups from '../../content/powerups.json' with { type: 'json' };
import tasks from '../../content/tasks.json' with { type: 'json' };
import balanceJson from '../config/balance.json' with { type: 'json' };
import type { Balance, Content } from './core/types.ts';

// JSON has no literal types, so these casts are checked by tests/unit/content.test.ts.
export const content = {
  players: characters.players,
  companions: characters.companions,
  tasks: tasks.tasks,
  finalTask: tasks.final,
  powerups: powerups.powerups,
} as Content;

export const balance: Balance = balanceJson;
