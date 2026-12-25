export type FruitType = 'watermelon' | 'banana' | 'apple' | 'starfruit' | 'lemon' | 'cherry';

export type PlayFruit = 'watermelon' | 'banana' | 'apple' | 'starfruit' | 'cherry' | 'lemon';

/** 'power' = Lv1, 'ultra' = Lv2, 'mega' = Lv3 (spawned by pure straight line of 5+). */
export type SpecialKind = 'none' | 'power' | 'ultra' | 'mega';

export interface Pos {
  r: number;
  c: number;
}

export function posKey(r: number, c: number): string {
  return r + ',' + c;
}

export function samePos(a: Pos, b: Pos): boolean {
  return a.r === b.r && a.c === b.c;
}

export type WeatherHazardType = 'none' | 'typhoon' | 'rain' | 'hail' | 'lightning';
/** @deprecated 请使用 WeatherHazardType，避免与 core/hazardSystem.ts 的 15 种障碍 HazardType 同名冲突。 */
export type HazardType = WeatherHazardType;

export type ObstacleType = 'none' | 'rock' | 'vine';

export interface GoalDef {
  fruit: PlayFruit | 'water' | 'rock' | 'vine'; // 'rock' & 'vine' obstacle break goals
  count: number;
}

export interface HazardEvent {
  type: WeatherHazardType;
  title: string;
  rows?: number[];
  cells?: Pos[];
}

export interface LevelConfig {
  id: number;
  name: string;
  rows: number;
  cols: number;
  fruits: PlayFruit[];
  moves: number;
  goals: GoalDef[];
  /** 2-star score threshold. */
  star2: number;
  /** 3-star score threshold. */
  star3: number;
  tip: string;
  powerIntro: {
    fruit: PlayFruit;
    title: string;
    line1: string;
    line2: string;
  };
  initialGrid: FruitType[][];
  initialObstacles?: ObstacleType[][];
  spawnSeed: number;
  goalSpawnBoost: number;
  hazard?: WeatherHazardType;
  hazardInterval?: number;
  hazardPower?: number;
  chapterName?: string;
  hazardDesc?: string;
  unlockFruit?: PlayFruit;
  initialSpecials?: { r: number; c: number; fruit: FruitType; kind: SpecialKind }[];
  unifiedHazards?: import('./hazardSystem').HazardCellState[];
  windConfig?: import('./hazardSystem').WindEventConfig;
  isGuideLevel?: boolean;
  newHazard?: string | null;
  newHazardLabel?: string | null;
  guideText?: string | null;
}

export interface MatchGroup {
  fruit: FruitType;
  cells: Pos[];
  size: number;
  width: number;
  height: number;
  isLine: boolean;
  lineDir: 'row' | 'col' | 'shape';
}

export type PowerDirection = 'blast' | 'slash' | 'backslash' | 'row' | 'col' | 'cross' | 'x' | 'starburst';
export type PowerTriggerSource = 'match' | 'pair-color' | 'combo-same' | 'combo-mix' | 'cascade' | 'hammer';

export interface PowerEvent {
  fruit: FruitType;
  level: 1 | 2 | 3;
  core: Pos;
  direction: PowerDirection;
  cells: Pos[];
  groupSize: number;
  /** For double-burst powers (cherry "炸两次"): [burst1Cells, burst2Cells] for staggered 2-hit VFX. */
  bursts?: Pos[][];
  source?: PowerTriggerSource;
  /** Set when triggered by two special tiles: 'same' (fruit-specific mega combo) or 'mix' (both fire together). */
  combo?: 'same' | 'mix';
  /** True when two Lv3 ('mega') special tiles are combined together (triggers full-board clear & ultimate VFX). */
  megaPair?: boolean;
  /** Tier tag for high-level special combinations so VFX can differentiate Lv3+Lv2 vs Lv3+Lv3. */
  comboTier?: 'l3_l2' | 'l3_l3';
}

export interface SpawnedSpecial {
  r: number;
  c: number;
  fruit: FruitType;
  kind: SpecialKind; // 'power' or 'ultra' when spawned
}

export interface FallMove {
  fromR: number;
  fromC: number;
  toR: number;
  toC: number;
  fruit: FruitType;
  special?: SpecialKind;
}

export interface SpawnItem {
  r: number;
  c: number;
  fruit: FruitType;
  fromRow: number;
}

export interface CascadeStep {
  index: number;
  groups: MatchGroup[];
  powers: PowerEvent[];
  matchedOnly: Pos[];
  powerOnly: Pos[];
  cleared: { r: number; c: number; fruit: FruitType; byPower: boolean }[];
  clearedObstacles?: { r: number; c: number; type: ObstacleType }[];
  /** New special tiles formed and left on board in this step (positions before gravity). */
  spawnedSpecials: SpawnedSpecial[];
  collectedDelta: Partial<Record<FruitType, number>>;
  scoreGained: number;
  multiplier: number;
  falls: FallMove[];
  spawns: SpawnItem[];
  /** When set, view should align board from this snapshot before running falls (e.g. after typhoon row shift). */
  rebuildFromGrid?: FruitType[][];
  windShift?: { rows: number[]; shift: number };
}

export type GameStatus = 'playing' | 'won' | 'lost';

export interface SwapOutcome {
  valid: boolean;
  hazardEvents?: HazardEvent[];
  a: Pos;
  b: Pos;
  steps: CascadeStep[];
  scoreGained: number;
  collectedDelta: Partial<Record<FruitType, number>>;
  powers: PowerEvent[];
  spawnedSpecials: SpawnedSpecial[];
  reshuffled: boolean;
  beforeShuffleGrid?: FruitType[][];
  afterShuffleGrid?: FruitType[][];
  status: GameStatus;
  stars: number;
  remainingBonus: number;
  movesLeft: number;
}

export type GuideStep =
  | {
      kind: 'dialog';
      mascot: FruitType;
      title: string;
      text: string;
      button: string;
    }
  | {
      kind: 'swap';
      mascot: FruitType;
      text: string;
      a: Pos;
      b: Pos;
      expectFruit: PlayFruit;
      expectMinGroup?: number;
      expectExactGroup?: number;
      /** When set, guided step expects a special tile creation or activation instead of plain group match. */
      expectSpecialSpawn?: PlayFruit;
      expectSpecialTrigger?: 'match' | 'combo-same' | 'pair-color';
    }
  | {
      kind: 'free';
      mascot: FruitType;
      text: string;
    };

export const COMBO_NAMES: Record<FruitType, string> = {
  watermelon: '超级大瓜爆',
  banana: '6 行横扫风暴',
  apple: '6 列竖劈雷霆',
  starfruit: '全屏星芒 X',
  cherry: '双响连环大爆',
  lemon: '柠檬烈阳闪',
};

export interface GoalProgressItem {
  fruit: PlayFruit | 'water' | 'rock' | 'vine';
  current: number;
  target: number;
  remaining: number;
  done: boolean;
}

export interface MoveCandidate {
  a: Pos;
  b: Pos;
  score: number;
  maxGroup: number;
}
