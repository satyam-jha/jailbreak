export type Stat = 'brawn' | 'brains' | 'sneak' | 'charm';
export type Stats = Record<Stat, number>;
export type Tag = 'clever' | 'violent' | 'sneaky' | 'social' | 'absurd';
export type Reliability = 'solid' | 'shaky' | 'chaos';
export type OptionId = 'A' | 'B' | 'C';
export type OptionType = 'safe' | 'risky' | 'absurd';
export type Conviction = 1 | 2 | 3;
export type Mood = 'happy' | 'angry' | 'suspicious' | 'scared' | 'smug' | 'sleepy';

export const STATS: readonly Stat[] = ['brawn', 'brains', 'sneak', 'charm'];
export const TAGS: readonly Tag[] = ['clever', 'violent', 'sneaky', 'social', 'absurd'];
export const OPTION_IDS: readonly OptionId[] = ['A', 'B', 'C'];

export interface Player {
  id: string;
  name: string;
  /** What the others call them. */
  short: string;
  stats: Stats;
}

export interface Companion extends Player {
  reliability: Reliability;
  likes: Tag[];
  hates: Tag[];
  personality: string;
  insultStyle: string;
  rival: string;
  exampleLine: string;
}

export interface TaskOption {
  id: OptionId;
  type: OptionType;
  text: string;
  stat: Stat;
  tags: Tag[];
  /** Words that mean this option when the player types them. Used offline. */
  keywords: string[];
}

export interface Task {
  id: string;
  name: string;
  problem: string;
  options: TaskOption[];
}

export interface Effects {
  /** Applied straight away. */
  heat?: number;
  /** Last for the rest of the run. */
  stats?: Partial<Stats>;
  /** Kept until a roll isn't a success. */
  rerolls?: number;
  /** The rest last for the next task only. */
  rollBonus?: number;
  flakePoints?: number;
  messageLimit?: number;
  showFlakeChances?: boolean;
  playerVoteCounts?: boolean;
}

export interface Powerup {
  id: string;
  name: string;
  kind: 'normal' | 'catch';
  text: string;
  effects: Effects;
  /** Hidden from the player until they have picked the card. */
  catch?: { text: string; effects: Effects };
}

export interface Content {
  players: Player[];
  companions: Companion[];
  tasks: Task[];
  finalTask: Task;
  powerups: Powerup[];
}

export interface Balance {
  crewSize: number;
  draftOffer: number;
  tasksPerRun: number;
  statCap: number;
  dieSides: number;
  heat: { start: number; max: number };
  messages: { perHuddle: number; maxLength: number };
  openingStance: { like: number; hate: number; noise: number };
  flake: {
    base: Record<Reliability, number>;
    conviction: Record<Conviction, number>;
    min: number;
    max: number;
    maxPerVote: number;
  };
  options: Record<OptionType, { difficulty: number; heatOnSuccess: number }>;
  results: { messyMaxMiss: number; heatOnMessy: number; heatOnFail: number };
  powerupOffer: { normal: number; catch: number };
  mock: { switchChance: number; likePoints: number; hatePoints: number };
}

/** What a companion currently says they will vote for. */
export interface Stance {
  option: OptionId;
  conviction: Conviction;
}

export interface Line {
  speaker: string;
  /** A companion id, "player" or "all". */
  to: string;
  text: string;
  mood: Mood;
}

/** One round of the group's argument, from any brain. */
export interface Reply {
  lines: Line[];
  stances: Record<string, Stance>;
}
