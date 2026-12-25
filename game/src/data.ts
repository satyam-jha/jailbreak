import characters from '../../content/characters.json' with { type: 'json' };
import chef from '../../content/mock/chef.json' with { type: 'json' };
import conspiracy from '../../content/mock/conspiracy.json' with { type: 'json' };
import granny from '../../content/mock/granny.json' with { type: 'json' };
import influencer from '../../content/mock/influencer.json' with { type: 'json' };
import lawyer from '../../content/mock/lawyer.json' with { type: 'json' };
import muscle from '../../content/mock/muscle.json' with { type: 'json' };
import professor from '../../content/mock/professor.json' with { type: 'json' };
import sleeper from '../../content/mock/sleeper.json' with { type: 'json' };
import powerups from '../../content/powerups.json' with { type: 'json' };
import tasks from '../../content/tasks.json' with { type: 'json' };
import balanceJson from '../config/balance.json' with { type: 'json' };
import type { MockLines } from './ai/mockBrain.ts';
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

export const mockLines: Record<string, MockLines> = {
  chef,
  professor,
  granny,
  conspiracy,
  influencer,
  sleeper,
  lawyer,
  muscle,
};
