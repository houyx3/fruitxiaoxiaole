import {
  CascadeStep,
  FallMove,
  FruitType,
  GoalProgressItem,
  HazardEvent,
  GameStatus,
  LevelConfig,
  MatchGroup,
  MoveCandidate,
  PlayFruit,
  Pos,
  PowerDirection,
  PowerEvent,
  SpawnedSpecial,
  SpawnItem,
  SpecialKind,
  SwapOutcome,
} from './types';
import { SeededRng } from './rng';

export function posKey(r: number, c: number): string {
  return r + ',' + c;
}

export function samePos(a: Pos, b: Pos): boolean {
  return a.r === b.r && a.c === b.c;
}

export type Grid = (FruitType | null)[][];

export function cloneGrid(grid: Grid): Grid {
  return grid.map((row) => row.slice());
}

export function makeSpecialMatrix(rows: number, cols: number, fill: SpecialKind = 'none'): SpecialKind[][] {
  return Array.from({ length: rows }, () => Array<SpecialKind>(cols).fill(fill));
}

export function makeBoolMatrix(rows: number, cols: number, fill = false): boolean[][] {
  return Array.from({ length: rows }, () => Array<boolean>(cols).fill(fill));
}

export function makeNumMatrix(rows: number, cols: number, fill = 0): number[][] {
  return Array.from({ length: rows }, () => Array<number>(cols).fill(fill));
}

/** Zero-allocation O(1) check for a 3+ line of same fruit passing through (r,c) (grid[r][c] must be non-null). */
function hasLineThrough(grid: Grid, r: number, c: number, rows: number, cols: number): boolean {
  const f = grid[r][c];
  if (!f) return false;
  // horizontal
  let cnt = 1;
  for (let k = c - 1; k >= 0 && grid[r][k] === f; k--) cnt++;
  for (let k = c + 1; k < cols && grid[r][k] === f; k++) cnt++;
  if (cnt >= 3) return true;
  // vertical
  cnt = 1;
  for (let k = r - 1; k >= 0 && grid[k][c] === f; k--) cnt++;
  for (let k = r + 1; k < rows && grid[k][c] === f; k++) cnt++;
  return cnt >= 3;
}

export function findRuns(grid: Grid): Pos[][] {
  const rows = grid.length;
  const cols = rows > 0 ? grid[0].length : 0;
  const runs: Pos[][] = [];
  for (let r = 0; r < rows; r++) {
    let c = 0;
    while (c < cols) {
      const f = grid[r][c];
      if (!f) {
        c++;
        continue;
      }
      let c2 = c + 1;
      while (c2 < cols && grid[r][c2] === f) c2++;
      if (c2 - c >= 3) {
        const run: Pos[] = [];
        for (let cc = c; cc < c2; cc++) run.push({ r, c: cc });
        runs.push(run);
      }
      c = c2;
    }
  }
  for (let c = 0; c < cols; c++) {
    let r = 0;
    while (r < rows) {
      const f = grid[r][c];
      if (!f) {
        r++;
        continue;
      }
      let r2 = r + 1;
      while (r2 < rows && grid[r2][c] === f) r2++;
      if (r2 - r >= 3) {
        const run: Pos[] = [];
        for (let rr = r; rr < r2; rr++) run.push({ r: rr, c });
        runs.push(run);
      }
      r = r2;
    }
  }
  return runs;
}

export function findMatchGroups(grid: Grid): MatchGroup[] {
  const runs = findRuns(grid);
  if (runs.length === 0) return [];
  const matched = new Set<string>();
  for (const run of runs) for (const p of run) matched.add(posKey(p.r, p.c));
  const visited = new Set<string>();
  const groups: MatchGroup[] = [];
  for (const key of Array.from(matched).sort()) {
    if (visited.has(key)) continue;
    const parts = key.split(',');
    const sr = Number(parts[0]);
    const sc = Number(parts[1]);
    const fruit = grid[sr][sc]!;
    const queue: Pos[] = [{ r: sr, c: sc }];
    visited.add(key);
    const cells: Pos[] = [];
    while (queue.length > 0) {
      const cur = queue.pop()!;
      cells.push(cur);
      const nbs = [
        { r: cur.r - 1, c: cur.c },
        { r: cur.r + 1, c: cur.c },
        { r: cur.r, c: cur.c - 1 },
        { r: cur.r, c: cur.c + 1 },
      ];
      for (const nb of nbs) {
        const k = posKey(nb.r, nb.c);
        if (matched.has(k) && !visited.has(k) && grid[nb.r] && grid[nb.r][nb.c] === fruit) {
          visited.add(k);
          queue.push(nb);
        }
      }
    }
    cells.sort((a, b) => a.r - b.r || a.c - b.c);
    let minR = Infinity, maxR = -1, minC = Infinity, maxC = -1;
    for (const p of cells) {
      if (p.r < minR) minR = p.r;
      if (p.r > maxR) maxR = p.r;
      if (p.c < minC) minC = p.c;
      if (p.c > maxC) maxC = p.c;
    }
    const width = maxC - minC + 1;
    const height = maxR - minR + 1;
    const isHLine = height === 1 && cells.length === width;
    const isVLine = width === 1 && cells.length === height;
    groups.push({
      fruit,
      cells,
      size: cells.length,
      width,
      height,
      isLine: isHLine || isVLine,
      lineDir: isHLine ? 'row' : isVLine ? 'col' : 'shape',
    });
  }
  return groups;
}

function inBounds(rows: number, cols: number, r: number, c: number): boolean {
  return r >= 0 && r < rows && c >= 0 && c < cols;
}

function collectUnique(list: Pos[]): Pos[] {
  const seen = new Set<string>();
  const out: Pos[] = [];
  for (const p of list) {
    const k = posKey(p.r, p.c);
    if (!seen.has(k)) {
      seen.add(k);
      out.push(p);
    }
  }
  out.sort((a, b) => a.r - b.r || a.c - b.c);
  return out;
}

function swapInPlace(grid: Grid, a: Pos, b: Pos): void {
  const t = grid[a.r][a.c];
  grid[a.r][a.c] = grid[b.r][b.c];
  grid[b.r][b.c] = t;
}

function swapSpecials(sp: SpecialKind[][], a: Pos, b: Pos): void {
  const t = sp[a.r][a.c];
  sp[a.r][a.c] = sp[b.r][b.c];
  sp[b.r][b.c] = t;
}

export function chooseCore(group: MatchGroup, a?: Pos, b?: Pos): Pos {
  if (group.isLine && group.size >= 5) {
    const sorted = group.cells.slice().sort((x, y) => (group.lineDir === 'row' ? x.c - y.c : x.r - y.r));
    return sorted[Math.floor((sorted.length - 1) / 2)];
  }
  if (b && group.cells.some((p) => samePos(p, b))) return { r: b.r, c: b.c };
  if (a && group.cells.some((p) => samePos(p, a))) return { r: a.r, c: a.c };
  const set = new Set(group.cells.map((p) => posKey(p.r, p.c)));
  let best = group.cells[0];
  let bestScore = -Infinity;
  let cr = 0, cc = 0;
  for (const p of group.cells) {
    cr += p.r;
    cc += p.c;
  }
  cr /= group.cells.length;
  cc /= group.cells.length;
  for (const p of group.cells) {
    let nb = 0;
    if (set.has(posKey(p.r - 1, p.c))) nb++;
    if (set.has(posKey(p.r + 1, p.c))) nb++;
    if (set.has(posKey(p.r, p.c - 1))) nb++;
    if (set.has(posKey(p.r, p.c + 1))) nb++;
    const score = nb * 10 - (Math.abs(p.r - cr) + Math.abs(p.c - cc));
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return { r: best.r, c: best.c };
}


export function specialLevelOf(kind: SpecialKind): 1 | 2 | 3 {
  if (kind === 'mega') return 3;
  if (kind === 'ultra') return 2;
  return 1;
}

/**
 * Exact 3-level fruit power table:
 * - Watermelon (blast): Lv1 3x3, Lv2 4x4, Lv3 6x6 around core (clipped to board).
 * - Starfruit (X): centered on BOARD CENTER (not the trigger cell):
 *     Lv1 = X inside central 4x4 window, Lv2 = X inside central 6x6 window, Lv3 = full-screen X.
 * - Banana (horizontal rows): around its clear position core, clear N horizontal rows: Lv1 3 rows, Lv2 4 rows, Lv3 6 rows.
 * - Pineapple (vertical cols): around core, clear N vertical columns: Lv1 3 cols, Lv2 4 cols, Lv3 6 cols.
 */
export function computePowerCells(
  rows: number,
  cols: number,
  _grid: Grid,
  group: MatchGroup,
  level: 1 | 2 | 3,
  core: Pos
): { direction: PowerDirection; cells: Pos[]; bursts?: Pos[][] } {
  const fruit = group.fruit;

  // Lemon (柠檬 - 烈阳闪): 十字/全屏耀斑 (Lv1 交叉5格, Lv2 十字全行列, Lv3 3级大招：双波全屏清屏)
  if (fruit === 'lemon') {
    if (level === 3) {
      const allBoard: Pos[] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) allBoard.push({ r, c });
      }
      return { direction: 'starburst', cells: allBoard, bursts: [allBoard.slice(), allBoard.slice()] };
    } else if (level === 2) {
      const list: Pos[] = [];
      for (let c = 0; c < cols; c++) list.push({ r: core.r, c });
      for (let r = 0; r < rows; r++) if (r !== core.r) list.push({ r, c: core.c });
      return { direction: 'cross', cells: list };
    } else {
      const list: Pos[] = [];
      for (let dr = -2; dr <= 2; dr++) {
        const r = core.r + dr;
        if (inBounds(rows, cols, r, core.c)) list.push({ r, c: core.c });
      }
      for (let dc = -2; dc <= 2; dc++) {
        if (dc === 0) continue;
        const c = core.c + dc;
        if (inBounds(rows, cols, core.r, c)) list.push({ r: core.r, c });
      }
      return { direction: 'cross', cells: collectUnique(list) };
    }
  }

  // Starfruit (杨桃 - 星芒极光): Lv1 4x4X, Lv2 6x6X, Lv3 3级大招：双波全屏星雨暴击
  if (fruit === 'starfruit' && level === 3) {
    const allBoard: Pos[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) allBoard.push({ r, c });
    }
    return { direction: 'x', cells: allBoard, bursts: [allBoard.slice(), allBoard.slice()] };
  }

  // Cherry (车厘子): Lv1 2x2 x2 bursts, Lv2 3x3 x2 bursts, Lv3 5x5 x2 bursts (two staggered bursts!).
  if (fruit === 'cherry') {
    const n = level === 1 ? 2 : level === 2 ? 3 : 5;
    const boxAt = (cr: number, cc: number): Pos[] => {
      const startR = cr - Math.floor(n / 2);
      const startC = cc - Math.floor(n / 2);
      const out: Pos[] = [];
      for (let r = startR; r < startR + n; r++) {
        for (let c = startC; c < startC + n; c++) {
          if (inBounds(rows, cols, r, c)) out.push({ r, c });
        }
      }
      return out;
    };
    const dr = core.r < (rows - 1) / 2 ? 1 : -1;
    const dc = core.c < (cols - 1) / 2 ? 1 : -1;
    const b1 = boxAt(core.r, core.c);
    const b2 = boxAt(core.r + dr, core.c + dc);
    return { direction: 'blast', cells: collectUnique([...b1, ...b2]), bursts: [b1, b2] };
  }

  if (fruit === 'watermelon') {
    const n = level === 1 ? 3 : level === 2 ? 4 : 6;
    const startR = core.r - Math.floor(n / 2);
    const startC = core.c - Math.floor(n / 2);
    const list: Pos[] = [];
    for (let r = startR; r < startR + n; r++) {
      for (let c = startC; c < startC + n; c++) {
        if (inBounds(rows, cols, r, c)) list.push({ r, c });
      }
    }
    return { direction: 'blast', cells: list };
  }

  if (fruit === 'banana') {
    const nRows = level === 1 ? 3 : level === 2 ? 4 : 6;
    const startR = core.r - Math.floor(nRows / 2);
    const list: Pos[] = [];
    for (let r = startR; r < startR + nRows; r++) {
      if (r < 0 || r >= rows) continue;
      for (let c = 0; c < cols; c++) list.push({ r, c });
    }
    return { direction: 'row', cells: list };
  }

  if (fruit === 'apple') {
    const nCols = level === 1 ? 3 : level === 2 ? 4 : 6;
    const startC = core.c - Math.floor(nCols / 2);
    const list: Pos[] = [];
    for (let c = startC; c < startC + nCols; c++) {
      if (c < 0 || c >= cols) continue;
      for (let r = 0; r < rows; r++) list.push({ r, c });
    }
    return { direction: 'col', cells: list };
  }

  // starfruit: X centered on BOARD CENTER (Lv1 & Lv2)
  const cR = (rows - 1) / 2;
  const cC = (cols - 1) / 2;
  const half = level === 1 ? 2 : level === 2 ? 3 : Infinity;
  const list: Pos[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const dr = Math.abs(r - cR);
      const dc = Math.abs(c - cC);
      const onDiagonal = Math.abs(dr - dc) < 1e-6;
      const inWindow = Math.max(dr, dc) <= half + 1e-6;
      if (onDiagonal && inWindow) list.push({ r, c });
    }
  }
  return { direction: 'x', cells: list };
}

/** Two same-fruit special tiles combining -> level 3 max power. */
export function computeComboPower(fruit: FruitType, rows: number, cols: number, core: Pos, grid: Grid): { direction: PowerDirection; cells: Pos[]; bursts?: Pos[][] } {
  const group: MatchGroup = { fruit, cells: [{ r: core.r, c: core.c }], size: 5, width: 5, height: 1, isLine: true, lineDir: 'row' };
  return computePowerCells(rows, cols, grid, group, 3, core);
}

export type SpecialSwapKind = 'combo-same' | 'combo-mix';

export interface SpecialSwapPlan {
  kind: SpecialSwapKind;
  powers: PowerEvent[];
  consumed: Pos[];
}

/**
 * Two special tiles swapped together fire immediately (no 3-match needed).
 * A single special tile + ordinary fruit ALWAYS requires a 3+ same-color match
 * (handled by findMatchGroups -> special tiles inside matched group trigger their power).
 */
export function describeSpecialSwap(grid: Grid, specials: SpecialKind[][], a: Pos, b: Pos): SpecialSwapPlan | null {
  const sa = specials[a.r][a.c];
  const sb = specials[b.r][b.c];
  if (sa === 'none' || sb === 'none') return null;
  const fa = grid[a.r][a.c]!;
  const fb = grid[b.r][b.c]!;
  const rows = grid.length;
  const cols = grid[0].length;

  if (fa === fb) {
    const cRes = computeComboPower(fa, rows, cols, b, grid);
    const ev: PowerEvent = {
      fruit: fa,
      level: 3,
      core: { r: b.r, c: b.c },
      direction: cRes.direction,
      cells: cRes.cells,
      groupSize: 10,
      source: 'combo-same',
      combo: 'same',
    };
    if (cRes.bursts) ev.bursts = cRes.bursts;
    return { kind: 'combo-same', powers: [ev], consumed: [a, b] };
  }
  const pFromA = makeTriggeredPower(fa, specialLevelOf(sa), { r: b.r, c: b.c }, 'row', rows, cols, grid);
  const pFromB = makeTriggeredPower(fb, specialLevelOf(sb), { r: a.r, c: a.c }, 'row', rows, cols, grid);
  pFromA.combo = 'mix';
  pFromB.combo = 'mix';
  pFromA.source = 'combo-mix';
  pFromB.source = 'combo-mix';
  return { kind: 'combo-mix', powers: [pFromA, pFromB], consumed: [a, b] };
}

function makeTriggeredPower(
  fruit: FruitType,
  level: 1 | 2 | 3,
  core: Pos,
  lineDir: 'row' | 'col',
  rows: number,
  cols: number,
  grid: Grid,
  source: 'match' | 'cascade' | 'hammer' = 'match'
): PowerEvent {
  const group: MatchGroup = {
    fruit,
    cells: [{ r: core.r, c: core.c }],
    size: 3,
    width: lineDir === 'row' ? 3 : 1,
    height: lineDir === 'col' ? 3 : 1,
    isLine: true,
    lineDir,
  };
  const { direction, cells, bursts } = computePowerCells(rows, cols, grid, group, level, core);
  const ev: PowerEvent = { fruit, level, core: { r: core.r, c: core.c }, direction, cells, groupSize: level === 1 ? 4 : level === 2 ? 5 : 8, source };
  if (bursts) ev.bursts = bursts;
  return ev;
}

function makeMatchSpecialPower(fruit: FruitType, level: 1 | 2 | 3, core: Pos, group: MatchGroup, rows: number, cols: number, grid: Grid, cascadeIndex: number): PowerEvent {
  const { direction, cells, bursts } = computePowerCells(rows, cols, grid, group, level, core);
  const ev: PowerEvent = {
    fruit,
    level,
    core: { r: core.r, c: core.c },
    direction,
    cells,
    groupSize: group.size,
    source: cascadeIndex === 0 ? 'match' : 'cascade',
  };
  if (bursts) ev.bursts = bursts;
  return ev;
}

export function isAdjacent(a: Pos, b: Pos): boolean {
  return Math.abs(a.r - b.r) + Math.abs(a.c - b.c) === 1;
}

interface LoopResult {
  steps: CascadeStep[];
  allPowers: PowerEvent[];
  allSpawned: SpawnedSpecial[];
  totalCollectedDelta: Partial<Record<FruitType, number>>;
  totalScore: number;
}

export class Match3Engine {
  readonly level: LevelConfig;
  readonly rows: number;
  readonly cols: number;
  grid: Grid;
  specials: SpecialKind[][];
  frozen: boolean[][];
  obstacles: import('./types').ObstacleType[][];
  water: number[][];
  lightningMarks: Pos[];
  movesLeft: number;
  score = 0;
  baseScore = 0;
  remainingBonus = 0;
  collected: Record<string, number> = {};
  status: GameStatus = 'playing';
  movesUsed = 0;
  powerTriggers = 0;
  bestSingleMoveScore = 0;
  stars = 0;
  /** DDA: 连续失败后 >1，补位时提高棋盘上出现最多颜色的权重（见 pickRandomFruit）。 */
  luckyDropFactor = 1;
  private rng: SeededRng;

  constructor(level: LevelConfig, seed?: number, customGrid?: Grid) {
    this.level = level;
    this.rows = level.rows;
    this.cols = level.cols;
    this.movesLeft = level.moves;
    this.rng = new SeededRng(seed !== undefined ? seed : level.spawnSeed);
    const given = customGrid || level.initialGrid;
    const isValidShape = (g: unknown): g is Grid =>
      Array.isArray(g) &&
      g.length === this.rows &&
      g.every((row) => Array.isArray(row) && row.length === this.cols && row.every((f) => typeof f === 'string' && f.length > 2));
    this.grid = isValidShape(given) ? given.map((r) => r.slice()) : this.generateFreshGrid();
    this.specials = makeSpecialMatrix(this.rows, this.cols, 'none');
    this.frozen = makeBoolMatrix(this.rows, this.cols, false);
    this.obstacles = Array.from({ length: this.rows }, () => Array<import('./types').ObstacleType>(this.cols).fill('none'));
    if (level.initialObstacles) {
      for (let r = 0; r < Math.min(this.rows, level.initialObstacles.length); r++) {
        for (let c = 0; c < Math.min(this.cols, level.initialObstacles[r].length); c++) {
          const obs = level.initialObstacles[r][c];
          this.obstacles[r][c] = obs;
          if (obs === 'rock') this.grid[r][c] = null;
        }
      }
    }
    this.water = makeNumMatrix(this.rows, this.cols, 0);
    this.lightningMarks = [];
    if (findMatchGroups(this.grid).length > 0 || !this.hasValidMove()) {
      this.grid = this.generateFreshGrid();
    }
    if (level.initialSpecials) {
      for (const sp of level.initialSpecials) {
        if (sp.r >= 0 && sp.r < this.rows && sp.c >= 0 && sp.c < this.cols) {
          this.grid[sp.r][sp.c] = sp.fruit;
          this.specials[sp.r][sp.c] = sp.kind;
        }
      }
    }
    for (const g of level.goals) this.collected[g.fruit] = 0;
    this.seedInitialHazard();
  }

  resetRandomBoard(seed: number): void {
    this.rng = new SeededRng(seed);
    this.grid = this.generateFreshGrid();
    this.specials = makeSpecialMatrix(this.rows, this.cols, 'none');
    this.frozen = makeBoolMatrix(this.rows, this.cols, false);
    this.water = makeNumMatrix(this.rows, this.cols, 0);
    this.lightningMarks = [];
    for (const g of this.level.goals) this.collected[g.fruit] = 0;
    this.seedInitialHazard();
  }

  private seedInitialHazard(): void {
    const kind = this.level.hazard || 'none';
    const power = this.level.hazardPower || 1;
    if (kind === 'rain') {
      const cap = this.waterCap();
      const n = Math.min(cap, 3 + power);
      for (let i = 0; i < n; i++) {
        const r = this.rng.int(this.rows);
        const c = this.rng.int(this.cols);
        this.water[r][c] = 1;
      }
    } else if (kind === 'lightning') {
      this.lightningMarks = this.pickRandomCells(Math.min(4, 2 + Math.floor(power / 2)));
    }
  }

  private waterCap(): number {
    return Math.floor(this.rows * this.cols * 0.25);
  }

  private pickRandomCells(count: number): Pos[] {
    const all: Pos[] = [];
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) all.push({ r, c });
    for (let i = all.length - 1; i > 0; i--) {
      const j = this.rng.int(i + 1);
      const t = all[i]; all[i] = all[j]; all[j] = t;
    }
    return all.slice(0, Math.min(count, all.length));
  }

  specialAt(r: number, c: number): SpecialKind {
    return this.specials[r] ? this.specials[r][c] : 'none';
  }

  specialCount(): number {
    let n = 0;
    for (const row of this.specials) for (const s of row) if (s !== 'none') n++;
    return n;
  }

  private pickRandomFruit(c?: number, r?: number, placed?: Grid): FruitType {
    const pool = this.level.fruits;
    // DDA「幸运掉落」：只作用于补位（调用方传入 placed）；初始棋盘生成（不传 placed）不受影响。
    let luckyFruit: FruitType | null = null;
    if (placed && this.luckyDropFactor > 1.001) {
      // 只偏向「还没收集完成的水果目标」中缺口最大的那个；没有未完成水果目标则不做偏向。
      let bestRemain = 0;
      for (const g of this.level.goals) {
        if (g.fruit === 'water' || g.fruit === 'rock' || g.fruit === 'vine') continue;
        const rem = Math.max(0, g.count - (this.collected[g.fruit] || 0));
        if (rem > bestRemain) { bestRemain = rem; luckyFruit = g.fruit; }
      }
    }
    const weights: number[] = [];
    for (const f of pool) {
      let w = 1;
      if (this.level.goalSpawnBoost && this.level.goals.some((g) => g.fruit === f)) w *= this.level.goalSpawnBoost;
      if (luckyFruit === f) w *= this.luckyDropFactor;
      if (placed && r !== undefined && c !== undefined) {
        const makesH = c >= 2 && placed[r][c - 1] === f && placed[r][c - 2] === f;
        const makesV = r + 2 < this.rows && placed[r + 1][c] === f && placed[r + 2][c] === f;
        if (makesH || makesV) w = 0;
      }
      weights.push(w);
    }
    let total = 0;
    for (const w of weights) total += w;
    let roll = this.rng.next() * total;
    for (let i = 0; i < pool.length; i++) {
      roll -= weights[i];
      if (roll <= 0) return pool[i];
    }
    return pool[pool.length - 1];
  }

  generateFreshGrid(): Grid {
    for (let attempt = 0; attempt < 200; attempt++) {
      const g: Grid = Array.from({ length: this.rows }, () => Array<FruitType | null>(this.cols).fill(null));
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          let f = this.pickRandomFruit();
          let guard = 0;
          while (
            guard++ < 20 &&
            ((c >= 2 && g[r][c - 1] === f && g[r][c - 2] === f) ||
              (r >= 2 && g[r - 1][c] === f && g[r - 2][c] === f))
          ) {
            f = this.pickRandomFruit();
          }
          g[r][c] = f;
        }
      }
      if (findMatchGroups(g).length === 0 && this.findPlainMoveOn(g)) return g;
    }
    const pool = this.level.fruits;
    const g: Grid = [];
    for (let r = 0; r < this.rows; r++) {
      const row: (FruitType | null)[] = [];
      for (let c = 0; c < this.cols; c++) row.push(pool[(r * 2 + c) % pool.length]);
      g.push(row);
    }
    return g;
  }

  goalsMet(): boolean {
    return this.level.goals.every((g) => (this.collected[g.fruit] || 0) >= g.count);
  }

  goalProgress(): GoalProgressItem[] {
    return this.level.goals.map((g) => {
      const current = Math.min(g.count, this.collected[g.fruit] || 0);
      return {
        fruit: g.fruit,
        current,
        target: g.count,
        remaining: Math.max(0, g.count - (this.collected[g.fruit] || 0)),
        done: current >= g.count,
      };
    });
  }

  hasValidMove(): boolean {
    return this.findBestMove() !== null;
  }

  findBestMove(preferFruit?: FruitType): MoveCandidate | null {
    const moves = this.listMovesOn(this.grid, preferFruit);
    if (moves.length === 0) return null;
    moves.sort((x, y) => y.score - x.score);
    const top = moves.filter((m) => m.score >= moves[0].score * 0.85);
    return top[this.rng.int(top.length)] || moves[0];
  }

  listMovesOn(grid: Grid, preferFruit?: FruitType): MoveCandidate[] {
    const useSpecials = grid === this.grid;
    const sp: SpecialKind[][] = useSpecials ? this.specials : makeSpecialMatrix(this.rows, this.cols, 'none');
    const out: MoveCandidate[] = [];
    const rows = this.rows, cols = this.cols;
    // Fast pre-check path: when grid has no pre-existing matches, a swap can only create runs passing
    // through one of the two swapped cells. Eliminates full-board scans for ~80% of non-matching swaps.
    const needsFullScan = findMatchGroups(grid).length > 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        for (let dir = 0; dir < 2; dir++) {
          const r2 = dir === 0 ? r : r + 1;
          const c2 = dir === 0 ? c + 1 : c;
          if (r2 >= rows || c2 >= cols) continue;
          const f1 = grid[r][c], f2 = grid[r2][c2];
          if (!f1 || !f2) continue;
          if (this.obstacles && (this.obstacles[r][c] !== 'none' || this.obstacles[r2][c2] !== 'none')) continue;
          if (useSpecials && (this.frozen[r][c] || this.frozen[r2][c2])) continue;

          const a = { r, c }, b = { r: r2, c: c2 };
          const plan = describeSpecialSwap(grid, sp, a, b);
          if (plan) {
            out.push(this.scoreSpecialPlanOnGrid(grid, plan, a, b, preferFruit));
            continue;
          }

          if (!needsFullScan) {
            if (f1 === f2) continue;
            grid[r][c] = f2; grid[r2][c2] = f1;
            const localHit = hasLineThrough(grid, r, c, rows, cols) || hasLineThrough(grid, r2, c2, rows, cols);
            if (!localHit) {
              grid[r][c] = f1; grid[r2][c2] = f2;
              continue;
            }
            const groups = findMatchGroups(grid);
            grid[r][c] = f1; grid[r2][c2] = f2;
            if (groups.length === 0) continue;
            out.push(this.scoreGroupsCandidate(grid, sp, groups, a, b, preferFruit));
          } else {
            swapInPlace(grid, a, b);
            const groups = findMatchGroups(grid);
            swapInPlace(grid, a, b);
            if (groups.length === 0) continue;
            out.push(this.scoreGroupsCandidate(grid, sp, groups, a, b, preferFruit));
          }
        }
      }
    }
    return out;
  }

  private scoreSpecialPlanOnGrid(grid: Grid, plan: SpecialSwapPlan, a: Pos, b: Pos, preferFruit?: FruitType): MoveCandidate {
    const goalCounts = new Map<string, number>();
    for (const g of this.level.goals) goalCounts.set(g.fruit, Math.max(0, g.count - (this.collected[g.fruit] || 0)));
    let score = plan.kind === 'combo-same' ? 1650 : 900;
    const counted = new Set<string>();
    for (const pwr of plan.powers) {
      for (const p of pwr.cells) {
        const k = posKey(p.r, p.c);
        if (counted.has(k)) continue;
        counted.add(k);
        const f = grid[p.r] ? grid[p.r][p.c] : null;
        if (f) score += (goalCounts.get(f) || 0) > 0 ? 26 : 4;
      }
      if (preferFruit && pwr.fruit === preferFruit) score += 500;
    }
    return { a: { r: a.r, c: a.c }, b: { r: b.r, c: b.c }, score, maxGroup: 12 };
  }

  private scoreGroupsCandidate(grid: Grid, sp: SpecialKind[][], groups: MatchGroup[], a: Pos, b: Pos, preferFruit?: FruitType): MoveCandidate {
    swapInPlace(grid, a, b);
    let score = 0;
    let maxGroup = 0;
    const goalCounts = new Map<string, number>();
    for (const g of this.level.goals) goalCounts.set(g.fruit, Math.max(0, g.count - (this.collected[g.fruit] || 0)));
    const estCleared = new Set<string>();

    for (const g of groups) {
      maxGroup = Math.max(maxGroup, g.size);
      const hasOldSpecial = g.cells.some((p) => sp[p.r][p.c] !== 'none');
      if (!hasOldSpecial && g.size >= 4) {
        const val = g.isLine && g.size >= 5 ? 380 : g.isLine ? 130 : 200; // reward specials without hoarding over goals
        score += val;
      }
      for (const p of g.cells) estCleared.add(posKey(p.r, p.c));

      // Old specials inside this match will fire!
      if (hasOldSpecial) {
        score += 420; // strongly prioritize firing stored fruit powers via 3+ match
        for (const p of g.cells) {
          const kind = sp[p.r][p.c];
          if (kind !== 'none') {
            const ev = makeMatchSpecialPower(g.fruit, specialLevelOf(kind), p, g, this.rows, this.cols, grid, 0);
            for (const pc of ev.cells) estCleared.add(posKey(pc.r, pc.c));
          }
        }
      }
    }

    for (const k of estCleared) {
      const [pr, pc] = k.split(',').map(Number);
      const f = grid[pr][pc];
      if (f) score += (goalCounts.get(f) || 0) > 0 ? 30 : 4;
    }
    if (preferFruit) {
      for (const g of groups) if (g.fruit === preferFruit) score += 250;
    }

    swapInPlace(grid, a, b);
    return { a, b, score, maxGroup };
  }

  private findPlainMoveOn(grid: Grid): boolean {
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        for (const [dr, dc] of [[0, 1], [1, 0]]) {
          const r2 = r + dr, c2 = c + dc;
          if (!inBounds(this.rows, this.cols, r2, c2)) continue;
          const a = { r, c }, b = { r: r2, c: c2 };
          if (grid[r][c] === grid[r2][c2]) continue;
          swapInPlace(grid, a, b);
          const has = findMatchGroups(grid).length > 0;
          swapInPlace(grid, a, b);
          if (has) return true;
        }
      }
    }
    return false;
  }

  private runCascadeLoop(plan: SpecialSwapPlan | null, extraClear: Pos[], extraSource: 'hammer', swapA?: Pos, swapB?: Pos, burnKeys?: Set<string>): LoopResult {
    const steps: CascadeStep[] = [];
    const allPowers: PowerEvent[] = [];
    const allSpawned: SpawnedSpecial[] = [];
    const totalCollectedDelta: Partial<Record<FruitType, number>> = {};
    let totalScore = 0;
    let cascadeIndex = 0;

    while (cascadeIndex < 30) {
      const isFirst = cascadeIndex === 0;
      const groups = findMatchGroups(this.grid);
      const powers: PowerEvent[] = [];
      const clearMap = new Map<string, { r: number; c: number; fruit: FruitType; byPower: boolean }>();
      const triggeredSpecials = new Set<string>();
      const consumedKeys = new Set<string>();

      if (isFirst && plan) {
        for (const p of plan.powers) {
          powers.push(p);
          allPowers.push(p);
          for (const cell of p.cells) {
            if (this.grid[cell.r][cell.c]) {
              clearMap.set(posKey(cell.r, cell.c), { r: cell.r, c: cell.c, fruit: this.grid[cell.r][cell.c]!, byPower: true });
            }
          }
        }
        for (const c of plan.consumed) {
          const k = posKey(c.r, c.c);
          consumedKeys.add(k);
          triggeredSpecials.add(k);
          if (this.grid[c.r][c.c]) {
            clearMap.set(k, { r: c.r, c: c.c, fruit: this.grid[c.r][c.c]!, byPower: true });
          }
        }
      }

      if (isFirst && extraClear.length > 0) {
        for (const p of extraClear) {
          const f = this.grid[p.r][p.c];
          if (!f) continue;
          const k = posKey(p.r, p.c);
          consumedKeys.add(k);
          const spHere = this.specials[p.r][p.c];
          if (spHere !== 'none' && !triggeredSpecials.has(k)) {
            triggeredSpecials.add(k);
            const ev = makeTriggeredPower(f, specialLevelOf(spHere), { r: p.r, c: p.c }, 'row', this.rows, this.cols, this.grid, 'hammer');
            powers.push(ev);
            allPowers.push(ev);
            for (const pc of ev.cells) {
              const pf = this.grid[pc.r][pc.c];
              if (pf) clearMap.set(posKey(pc.r, pc.c), { r: pc.r, c: pc.c, fruit: pf, byPower: true });
            }
          }
          clearMap.set(k, { r: p.r, c: p.c, fruit: f, byPower: true });
        }
      }

      if (groups.length === 0 && clearMap.size === 0) break;

      const spawnList: SpawnedSpecial[] = [];
      const spawnKeys = new Set<string>();

      for (const g of groups) {
        const hasOldSpecial = g.cells.some((p) => this.specials[p.r][p.c] !== 'none');

        // Only pure ordinary 4+ groups create a NEW special tile (and only if not forced out by combo consumption).
        if (!hasOldSpecial && g.size >= 4) {
          const kind: SpecialKind = g.isLine && g.size >= 5 ? 'mega' : g.isLine ? 'power' : 'ultra';
          let corePos = chooseCore(g, isFirst ? swapA : undefined, isFirst ? swapB : undefined);
          if (consumedKeys.has(posKey(corePos.r, corePos.c)) || spawnKeys.has(posKey(corePos.r, corePos.c))) {
            const alt = g.cells.find((p) => !consumedKeys.has(posKey(p.r, p.c)) && !spawnKeys.has(posKey(p.r, p.c)));
            if (alt) corePos = alt;
          }
          const candKey = posKey(corePos.r, corePos.c);
          if (!consumedKeys.has(candKey) && !spawnKeys.has(candKey)) {
            spawnKeys.add(candKey);
            spawnList.push({ r: corePos.r, c: corePos.c, fruit: g.fruit, kind });
          }
        }

        // Old special tiles inside this 3+ match trigger their fruit powers (three or more to combine & trigger).
        for (const p of g.cells) {
          const k = posKey(p.r, p.c);
          const spHere = this.specials[p.r][p.c];
          if (spHere !== 'none' && !triggeredSpecials.has(k)) {
            triggeredSpecials.add(k);
            const level: 1 | 2 | 3 = specialLevelOf(spHere);
            const ev = makeMatchSpecialPower(g.fruit, level, { r: p.r, c: p.c }, g, this.rows, this.cols, this.grid, cascadeIndex);
            powers.push(ev);
            allPowers.push(ev);
            for (const pc of ev.cells) {
              const f = this.grid[pc.r][pc.c];
              if (f) {
                const pk = posKey(pc.r, pc.c);
                clearMap.set(pk, { r: pc.r, c: pc.c, fruit: f, byPower: true });
              }
            }
          }
        }

        for (const p of g.cells) {
          const k = posKey(p.r, p.c);
          if (spawnKeys.has(k)) continue; // newly spawned tile survives
          const f = this.grid[p.r][p.c]!;
          const prev = clearMap.get(k);
          clearMap.set(k, { r: p.r, c: p.c, fruit: f, byPower: prev ? prev.byPower : false });
        }
      }

      // Expand power coverage (protect newly spawned special cells).
      for (const pwr of powers) {
        for (const pc of pwr.cells) {
          const pk = posKey(pc.r, pc.c);
          if (spawnKeys.has(pk)) continue;
          const f = this.grid[pc.r][pc.c];
          if (!f) continue;
          clearMap.set(pk, { r: pc.r, c: pc.c, fruit: f, byPower: true });
        }
      }

      const cleared = Array.from(clearMap.values()).sort((x, y) => x.r - y.r || x.c - y.c);
      if (cleared.length === 0 && spawnList.length === 0) break;

      const collectedDelta: Partial<Record<FruitType, number>> = {};
      let scoredCells = 0;
      for (const item of cleared) {
        const burned = burnKeys ? burnKeys.has(posKey(item.r, item.c)) : false;
        if (!burned) {
          collectedDelta[item.fruit] = (collectedDelta[item.fruit] || 0) + 1;
          totalCollectedDelta[item.fruit] = (totalCollectedDelta[item.fruit] || 0) + 1;
          scoredCells++;
        }
      }
      let raw = scoredCells * 30;
      for (const p of powers) {
        if (p.combo === 'same') raw += 520;
        else raw += p.level === 3 ? 360 : p.level === 2 ? 220 : 120;
        if (p.fruit === 'cherry') raw += p.level * 90; // double-burst bonus
      }
      if (spawnList.some((s) => s.kind === 'power')) raw += 90;
      if (spawnList.some((s) => s.kind === 'ultra')) raw += 180;
      if (spawnList.some((s) => s.kind === 'mega')) raw += 300;
      const multiplier = Math.min(3.0, 1 + 0.35 * cascadeIndex);
      const scoreGained = Math.round(raw * multiplier);

      const clearedObstaclesList: { r: number; c: number; type: import('./types').ObstacleType }[] = [];
      const neighborCleared = new Set<string>();
      for (const item of cleared) {
        neighborCleared.add(posKey(item.r, item.c));
        if (this.obstacles[item.r][item.c] === 'vine') {
          clearedObstaclesList.push({ r: item.r, c: item.c, type: 'vine' });
          this.obstacles[item.r][item.c] = 'none';
          this.collected['vine'] = (this.collected['vine'] || 0) + 1;
        }
      }
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          if (this.obstacles[r][c] === 'rock') {
            const hitByPower = cleared.some((it) => it.byPower && Math.abs(it.r - r) + Math.abs(it.c - c) <= 1);
            const hitByAdjacentMatch = [
              { r: r - 1, c }, { r: r + 1, c }, { r, c: c - 1 }, { r, c: c + 1 }
            ].some((nb) => neighborCleared.has(posKey(nb.r, nb.c)));

            if (hitByPower || hitByAdjacentMatch) {
              clearedObstaclesList.push({ r, c, type: 'rock' });
              this.obstacles[r][c] = 'none';
              this.collected['rock'] = (this.collected['rock'] || 0) + 1;
            }
          }
        }
      }

      for (const item of cleared) {
        this.grid[item.r][item.c] = null;
        this.specials[item.r][item.c] = 'none';
        this.frozen[item.r][item.c] = false;
        if (this.water[item.r][item.c] > 0) {
          this.water[item.r][item.c] = 0;
          this.collected['water'] = (this.collected['water'] || 0) + 1;
        }
      }
      for (const sp of spawnList) {
        this.grid[sp.r][sp.c] = sp.fruit;
        this.specials[sp.r][sp.c] = sp.kind;
      }

      const nextGrid: Grid = Array.from({ length: this.rows }, () => Array<FruitType | null>(this.cols).fill(null));
      const nextSpecials = makeSpecialMatrix(this.rows, this.cols, 'none');
      const nextFrozen = makeBoolMatrix(this.rows, this.cols, false);
      const falls: FallMove[] = [];
      const spawns: SpawnItem[] = [];
      for (let c = 0; c < this.cols; c++) {
        let r = this.rows - 1;
        while (r >= 0) {
          if (this.obstacles[r][c] === 'rock') {
            nextGrid[r][c] = null;
            nextSpecials[r][c] = 'none';
            nextFrozen[r][c] = false;
            r--;
            continue;
          }
          const botR = r;
          while (r >= 0 && this.obstacles[r][c] !== 'rock') {
            r--;
          }
          const topR = r + 1;
          const items: { fromR: number; fruit: FruitType; special: SpecialKind; frozen: boolean }[] = [];
          for (let row = botR; row >= topR; row--) {
            const f = this.grid[row][c];
            if (f !== null) {
              items.push({ fromR: row, fruit: f, special: this.specials[row][c], frozen: this.frozen[row][c] });
            }
          }
          const k = items.length;
          for (let i = 0; i < k; i++) {
            const toR = botR - i;
            nextGrid[toR][c] = items[i].fruit;
            nextSpecials[toR][c] = items[i].special;
            nextFrozen[toR][c] = items[i].frozen;
            if (items[i].fromR !== toR) {
              falls.push({ fromR: items[i].fromR, fromC: c, toR, toC: c, fruit: items[i].fruit, special: items[i].special });
            }
          }
          const emptyCount = (botR - topR + 1) - k;
          for (let i = 0; i < emptyCount; i++) {
            const toR = topR + i;
            const f = this.pickRandomFruit(c, toR, nextGrid);
            nextGrid[toR][c] = f;
            nextSpecials[toR][c] = 'none';
            nextFrozen[toR][c] = false;
            spawns.push({ r: toR, c, fruit: f, fromRow: topR - emptyCount + i });
          }
        }
      }
      this.grid = nextGrid;
      this.specials = nextSpecials;
      this.frozen = nextFrozen;
      this.baseScore += scoreGained;
      this.score = this.baseScore;
      this.powerTriggers += powers.length;
      for (const k of Object.keys(collectedDelta) as FruitType[]) {
        this.collected[k] = (this.collected[k] || 0) + (collectedDelta[k] || 0);
      }
      for (const sp of spawnList) allSpawned.push({ ...sp });

      const matchedKeys = new Set<string>();
      for (const g of groups) for (const p of g.cells) matchedKeys.add(posKey(p.r, p.c));
      const powerOnly: Pos[] = [];
      for (const p of cleared) if (!matchedKeys.has(posKey(p.r, p.c))) powerOnly.push({ r: p.r, c: p.c });

      steps.push({
        index: cascadeIndex,
        groups,
        powers,
        matchedOnly: [],
        powerOnly,
        cleared,
        clearedObstacles: clearedObstaclesList,
        spawnedSpecials: spawnList,
        collectedDelta,
        scoreGained,
        multiplier,
        falls,
        spawns,
      });
      totalScore += scoreGained;
      cascadeIndex++;
    }

    if (totalScore > this.bestSingleMoveScore) this.bestSingleMoveScore = totalScore;
    return { steps, allPowers, allSpawned, totalCollectedDelta, totalScore };
  }

  private finishTurnAndBuildOutcome(valid: boolean, a: Pos, b: Pos, loop: LoopResult, applyHazard = false): SwapOutcome {
    let reshuffled = false;
    let beforeShuffleGrid: FruitType[][] | undefined;
    let afterShuffleGrid: FruitType[][] | undefined;
    const hazardEvents: HazardEvent[] = [];

    if (valid) {
      if (this.status === 'playing' && applyHazard && !this.goalsMet() && this.movesLeft > 0 && this.level.hazard && this.level.hazard !== 'none') {
        hazardEvents.push(...this.advanceNaturalHazard(loop));
      }
      this.updateStatusAfterHazard();
      if (this.status === 'playing' && !this.hasValidMove()) {
        beforeShuffleGrid = cloneGrid(this.grid) as FruitType[][];
        this.shuffleBoard();
        afterShuffleGrid = cloneGrid(this.grid) as FruitType[][];
        reshuffled = true;
      }
    }

    return {
      valid,
      hazardEvents,
      a,
      b,
      steps: loop.steps,
      scoreGained: loop.totalScore,
      collectedDelta: loop.totalCollectedDelta,
      powers: loop.allPowers,
      spawnedSpecials: loop.allSpawned,
      reshuffled,
      beforeShuffleGrid,
      afterShuffleGrid,
      status: this.status,
      stars: this.stars,
      remainingBonus: this.remainingBonus,
      movesLeft: this.movesLeft,
    };
  }

  private updateStatusAfterHazard(): void {
    if (this.status !== 'playing') return;
    if (this.goalsMet()) {
      this.status = 'won';
      this.remainingBonus = this.movesLeft * 80;
      this.score = this.baseScore + this.remainingBonus;
      this.stars = 1 + (this.score >= this.level.star2 ? 1 : 0) + (this.score >= this.level.star3 ? 1 : 0);
    } else if (this.movesLeft <= 0) {
      this.status = 'lost';
      this.stars = 0;
    }
  }

  private advanceNaturalHazard(loop: LoopResult): HazardEvent[] {
    const events: HazardEvent[] = [];
    const kind = this.level.hazard || 'none';
    const interval = this.level.hazardInterval || 3;
    const power = this.level.hazardPower || 1;
    const due = this.movesUsed > 0 && this.movesUsed % interval === 0;

    const appendCascade = (steps: CascadeStep[], res: LoopResult) => {
      const baseIdx = loop.steps.length > 0 ? loop.steps[loop.steps.length - 1].index + 1 : 1;
      steps.forEach((st, i) => loop.steps.push({ ...st, index: baseIdx + i }));
      loop.totalScore += res.totalScore;
      loop.allPowers.push(...res.allPowers);
      loop.allSpawned.push(...res.allSpawned);
    };

    if (kind === 'typhoon' && due) {
      const numRows = power >= 3 ? 2 : 1;
      const rowsPicked: number[] = [];
      const pool = Array.from({ length: this.rows }, (_, i) => i);
      for (let i = pool.length - 1; i > 0; i--) {
        const j = this.rng.int(i + 1);
        const t = pool[i]; pool[i] = pool[j]; pool[j] = t;
      }
      for (let k = 0; k < Math.min(numRows, this.rows); k++) {
        const r = pool[k];
        rowsPicked.push(r);
        const dir = this.rng.next() < 0.5 ? 1 : -1;
        const shift = dir === 1 ? 1 : this.cols - 1; // 1 cell cyclic horizontal shift
        const gRow: (FruitType | null)[] = Array(this.cols).fill(null);
        const sRow: SpecialKind[] = Array(this.cols).fill('none');
        const fRow: boolean[] = Array(this.cols).fill(false);
        for (let c = 0; c < this.cols; c++) {
          const nc = (c + shift) % this.cols;
          gRow[nc] = this.grid[r][c];
          sRow[nc] = this.specials[r][c];
          fRow[nc] = this.frozen[r][c];
        }
        this.grid[r] = gRow;
        this.specials[r] = sRow;
        this.frozen[r] = fRow;
      }
      const preWindGrid = cloneGrid(this.grid) as FruitType[][];
      const res = this.runCascadeLoop(null, [], 'hammer');
      const baseIdx = loop.steps.length > 0 ? loop.steps[loop.steps.length - 1].index + 1 : 1;
      if (res.steps.length > 0) {
        res.steps.forEach((st, i) => loop.steps.push({ ...st, index: baseIdx + i }));
      } else {
        // Even if wind caused no match, align views to the shifted board via an empty marker step
        loop.steps.push({
          index: baseIdx, groups: [], powers: [], matchedOnly: [], powerOnly: [], cleared: [],
          spawnedSpecials: [], collectedDelta: {}, scoreGained: 0, multiplier: 1, falls: [], spawns: [],
          rebuildFromGrid: preWindGrid, windShift: { rows: rowsPicked.slice(), shift: 1 },
        });
      }
      if (res.steps.length > 0) {
        res.steps[0] = { ...res.steps[0] };
        loop.steps[loop.steps.length - res.steps.length].rebuildFromGrid = preWindGrid;
        loop.steps[loop.steps.length - res.steps.length].windShift = { rows: rowsPicked.slice(), shift: 1 };
      }
      loop.totalScore += res.totalScore;
      loop.allPowers.push(...res.allPowers);
      loop.allSpawned.push(...res.allSpawned);
      events.push({ type: 'typhoon', title: '台风过境 · 强风吹移整行', rows: rowsPicked.sort((a, b) => a - b) });
    } else if (kind === 'rain' && due) {
      const cap = this.waterCap();
      let curWater = 0;
      for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) if (this.water[r][c] > 0) curWater++;
      const empty: Pos[] = [];
      for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) if (this.water[r][c] === 0) empty.push({ r, c });
      for (let i = empty.length - 1; i > 0; i--) {
        const j = this.rng.int(i + 1);
        const t = empty[i]; empty[i] = empty[j]; empty[j] = t;
      }
      const want = Math.min(4, 1 + Math.ceil(power / 2));
      const added: Pos[] = [];
      for (const p of empty) {
        if (added.length >= want || curWater >= cap) break;
        this.water[p.r][p.c] = 1;
        curWater++;
        added.push(p);
      }
      if (added.length > 0) events.push({ type: 'rain', title: '暴雨倾盆 · 积水蔓延', cells: added });
    } else if (kind === 'hail' && due) {
      const maxFrozen = Math.floor(this.rows * this.cols * 0.2);
      let frozenCount = 0;
      const ordinary: Pos[] = [];
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          if (this.frozen[r][c]) frozenCount++;
          else if (this.grid[r][c] && this.specials[r][c] === 'none') ordinary.push({ r, c });
        }
      }
      for (let i = ordinary.length - 1; i > 0; i--) {
        const j = this.rng.int(i + 1);
        const t = ordinary[i]; ordinary[i] = ordinary[j]; ordinary[j] = t;
      }
      const want = Math.min(4, 2 + Math.floor(power / 2));
      const chosen: Pos[] = [];
      for (const p of ordinary) {
        if (chosen.length >= want || frozenCount >= maxFrozen) break;
        this.frozen[p.r][p.c] = true;
        frozenCount++;
        chosen.push(p);
      }
      if (chosen.length > 0) events.push({ type: 'hail', title: '冰雹寒潮 · 水果被冻住', cells: chosen });
    } else if (kind === 'lightning') {
      if (due) {
        const marks = this.lightningMarks.filter((p) => !!this.grid[p.r][p.c]);
        if (marks.length > 0) {
          const burnKeys = new Set(marks.map((p) => posKey(p.r, p.c)));
          const res = this.runCascadeLoop(null, marks, 'hammer', undefined, undefined, burnKeys);
          appendCascade(res.steps, res);
          events.push({ type: 'lightning', title: '落雷劈击！未及时躲避', cells: marks });
        }
        this.lightningMarks = this.pickRandomCells(Math.min(4, 2 + Math.floor(power / 2)));
      }
    }
    return events;
  }

  private emptyLoop(): LoopResult {
    return { steps: [], allPowers: [], allSpawned: [], totalCollectedDelta: {}, totalScore: 0 };
  }

  trySwap(a: Pos, b: Pos): SwapOutcome {
    if (this.status !== 'playing' || !isAdjacent(a, b)) return this.finishTurnAndBuildOutcome(false, a, b, this.emptyLoop());
    if (!inBounds(this.rows, this.cols, a.r, a.c) || !inBounds(this.rows, this.cols, b.r, b.c)) return this.finishTurnAndBuildOutcome(false, a, b, this.emptyLoop());
    if (!this.grid[a.r][a.c] || !this.grid[b.r][b.c]) return this.finishTurnAndBuildOutcome(false, a, b, this.emptyLoop());

    if (this.frozen[a.r][a.c] || this.frozen[b.r][b.c] || this.obstacles[a.r][a.c] === 'rock' || this.obstacles[b.r][b.c] === 'rock' || this.obstacles[a.r][a.c] === 'vine' || this.obstacles[b.r][b.c] === 'vine') {
      return this.finishTurnAndBuildOutcome(false, a, b, this.emptyLoop(), false);
    }
    const plan = describeSpecialSwap(this.grid, this.specials, a, b);
    swapInPlace(this.grid, a, b);
    swapSpecials(this.specials, a, b);

    const groups = findMatchGroups(this.grid);
    if (!plan && groups.length === 0) {
      swapInPlace(this.grid, a, b);
      swapSpecials(this.specials, a, b);
      return this.finishTurnAndBuildOutcome(false, a, b, this.emptyLoop());
    }

    this.movesLeft -= 1;
    this.movesUsed += 1;
    const loop = this.runCascadeLoop(plan, [], 'hammer', a, b);
    return this.finishTurnAndBuildOutcome(true, a, b, loop, true);
  }

  /** Booster hammer: smash a cell (triggering special if special tile) WITHOUT costing moves. */
  hammerAt(r: number, c: number): SwapOutcome {
    if (this.status !== 'playing' || !inBounds(this.rows, this.cols, r, c) || !this.grid[r][c]) {
      return this.finishTurnAndBuildOutcome(false, { r, c }, { r, c }, this.emptyLoop());
    }
    const loop = this.runCascadeLoop(null, [{ r, c }], 'hammer');
    return this.finishTurnAndBuildOutcome(true, { r, c }, { r, c }, loop);
  }

  shuffleBoard(): void {
    const cells: { r: number; c: number }[] = [];
    const items: { fruit: FruitType; special: SpecialKind; frozen: boolean }[] = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        if (this.grid[r][c]) {
          cells.push({ r, c });
          items.push({ fruit: this.grid[r][c]!, special: this.specials[r][c], frozen: this.frozen[r][c] });
        }
      }
    }
    for (let attempt = 0; attempt < 200; attempt++) {
      for (let i = items.length - 1; i > 0; i--) {
        const j = this.rng.int(i + 1);
        const t = items[i];
        items[i] = items[j];
        items[j] = t;
      }
      for (let idx = 0; idx < cells.length; idx++) {
        const { r, c } = cells[idx];
        const it = items[idx];
        this.grid[r][c] = it.fruit;
        this.specials[r][c] = it.special;
        this.frozen[r][c] = it.frozen;
      }
      if (findMatchGroups(this.grid).length === 0 && this.hasValidMove()) return;
    }
  }
}
