const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const GAME = path.resolve(__dirname, '..');
const CORE = path.join(GAME, 'assets', 'scripts', 'core');
const OUT = path.join(GAME, 'tools', '.core-cjs');
const TSC = 'C:/ProgramData/cocos/editors/Creator/3.8.8/resources/resources/3d/engine/node_modules/typescript/bin/tsc';

fs.rmSync(OUT, { recursive: true, force: true });
execFileSync(process.execPath, [TSC, '--target', 'ES2020', '--module', 'commonjs', '--outDir', OUT, '--strict', 'true', '--skipLibCheck', 'true',
  path.join(CORE, 'types.ts'), path.join(CORE, 'rng.ts'), path.join(CORE, 'engine.ts')], { stdio: 'inherit' });

const { Match3Engine, findMatchGroups, cloneGrid } = require(path.join(OUT, 'engine.js'));
const { SeededRng } = require(path.join(OUT, 'rng.js'));

const POOL = ['watermelon', 'banana', 'apple']; // Levels 1-10 only these 3!

function makeTemplate(id, rows, cols, goals, moves) {
  return {
    id, name: 'search', rows, cols, fruits: POOL.slice(),
    moves, goals, star2: 3000, star3: 6000,
    tip: '', powerIntro: { fruit: 'watermelon', title: '', line1: '', line2: '' },
    initialGrid: [], spawnSeed: 202600 + id * 37, goalSpawnBoost: 1.05,
  };
}

function randomCleanGrid(rng, rows, cols) {
  const g = [];
  for (let r = 0; r < rows; r++) {
    const row = [];
    for (let c = 0; c < cols; c++) {
      let f = POOL[rng.int(POOL.length)];
      let guard = 0;
      while (guard++ < 30 && ((c >= 2 && row[c - 1] === f && row[c - 2] === f) || (r >= 2 && g[r - 1][c] === f && g[r - 2][c] === f))) f = POOL[rng.int(POOL.length)];
      row.push(f);
    }
    g.push(row);
  }
  return findMatchGroups(g).length === 0 ? g : null;
}

function findSwapsForGroup(grid, fruit, size, exactLineDir) {
  const rows = grid.length, cols = grid[0].length;
  const res = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      for (const [dr, dc] of [[0, 1], [1, 0]]) {
        const r2 = r + dr, c2 = c + dc;
        if (r2 >= rows || c2 >= cols) continue;
        const a = { r, c }, b = { r: r2, c: c2 };
        if (grid[r][c] === grid[r2][c2]) continue;
        const g2 = grid.map((row) => row.slice());
        const t = g2[r][c]; g2[r][c] = g2[r2][c2]; g2[r2][c2] = t;
        const groups = findMatchGroups(g2);
        const match = groups.find((g) => g.fruit === fruit && g.size === size && (!exactLineDir || g.lineDir === exactLineDir));
        if (match && groups.every((g) => g.size < 4 || g === match)) res.push({ a, b });
      }
    }
  }
  return res;
}

function findTriggerSwaps(eng, fruit) {
  const rows = eng.rows, cols = eng.cols;
  const specialSet = new Set();
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (eng.specials[r][c] !== 'none') specialSet.add(r + ',' + c);
  const res = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      for (const [dr, dc] of [[0, 1], [1, 0]]) {
        const r2 = r + dr, c2 = c + dc;
        if (r2 >= rows || c2 >= cols) continue;
        const a = { r, c }, b = { r: r2, c: c2 };
        if (eng.grid[r][c] === eng.grid[r2][c2]) continue;
        const g2 = eng.grid.map((row) => row.slice());
        const t = g2[r][c]; g2[r][c] = g2[r2][c2]; g2[r2][c2] = t;
        for (const g of findMatchGroups(g2)) {
          if (g.fruit !== fruit || g.size < 3) continue;
          if (g.cells.some((p) => specialSet.has(p.r + ',' + p.c))) res.push({ a, b });
        }
      }
    }
  }
  return res;
}

function searchL1() {
  const lv = makeTemplate(1, 7, 7, [{ fruit: 'watermelon', count: 200 }], 18);
  const rng = new SeededRng(74011);
  for (let iter = 1; iter <= 60000; iter++) {
    const cand = randomCleanGrid(rng, 7, 7);
    if (!cand) continue;
    const e0 = new Match3Engine(lv, lv.spawnSeed, cloneGrid(cand));
    if (e0.grid.some((row, i) => row.join() !== cand[i].join())) continue;
    for (const s1 of findSwapsForGroup(cand, 'watermelon', 3).slice(0, 5)) {
      const e1 = new Match3Engine(lv, lv.spawnSeed, cloneGrid(cand));
      const o1 = e1.trySwap(s1.a, s1.b);
      if (!o1.valid || o1.status !== 'playing' || o1.steps[0].spawnedSpecials.length > 0 || o1.steps.length > 3 || o1.steps[0].cleared.length > 8) continue;
      for (const s2 of findSwapsForGroup(e1.grid, 'watermelon', 4).slice(0, 5)) {
        const e2 = new Match3Engine(lv, lv.spawnSeed, cloneGrid(cand));
        e2.trySwap(s1.a, s1.b);
        const o2 = e2.trySwap(s2.a, s2.b);
        if (!o2.valid || o2.status !== 'playing' || !o2.spawnedSpecials.some((s) => s.fruit === 'watermelon' && s.kind === 'power')) continue;
        for (const s3 of findTriggerSwaps(e2, 'watermelon').slice(0, 14)) {
          const e3 = new Match3Engine(lv, lv.spawnSeed, cloneGrid(cand));
          e3.trySwap(s1.a, s1.b); e3.trySwap(s2.a, s2.b);
          const o3 = e3.trySwap(s3.a, s3.b);
          if (!o3.valid || o3.status !== 'playing') continue;
          const st0 = o3.steps[0];
          const pwr = st0.powers.find((p) => p.fruit === 'watermelon' && p.direction === 'blast' && p.level === 1);
          if (pwr && st0.cleared.length >= 7 && e3.movesLeft >= 10) return { grid: cand, introSwap: s1, createSwap: s2, triggerSwap: s3 };
        }
      }
    }
  }
  return null;
}

function searchL2() {
  const lv = makeTemplate(2, 7, 7, [{ fruit: 'banana', count: 200 }], 19);
  const rng = new SeededRng(74022);
  for (let iter = 1; iter <= 60000; iter++) {
    const cand = randomCleanGrid(rng, 7, 7);
    if (!cand) continue;
    const e0 = new Match3Engine(lv, lv.spawnSeed, cloneGrid(cand));
    if (e0.grid.some((row, i) => row.join() !== cand[i].join())) continue;
    for (const s1 of findSwapsForGroup(cand, 'banana', 4, 'row').slice(0, 8)) {
      const e1 = new Match3Engine(lv, lv.spawnSeed, cloneGrid(cand));
      const o1 = e1.trySwap(s1.a, s1.b);
      if (!o1.valid || o1.status !== 'playing' || !o1.spawnedSpecials.some((s) => s.fruit === 'banana' && s.kind === 'power')) continue;
      for (const s3 of findTriggerSwaps(e1, 'banana').slice(0, 16)) {
        const e2 = new Match3Engine(lv, lv.spawnSeed, cloneGrid(cand));
        e2.trySwap(s1.a, s1.b);
        const o2 = e2.trySwap(s3.a, s3.b);
        if (!o2.valid || o2.status !== 'playing') continue;
        const st0 = o2.steps[0];
        const pwr = st0.powers.find((p) => p.fruit === 'banana' && p.direction === 'row' && p.level === 1);
        if (pwr && pwr.cells.length >= 18 && st0.cleared.length >= 15 && e2.movesLeft >= 12) return { grid: cand, createSwap: s1, triggerSwap: s3 };
      }
    }
  }
  return null;
}

function searchL3Apple() {
  // Level 3 now teaches APPLE vertical column sweep (Lv1 3 columns)!
  const lv = makeTemplate(3, 7, 7, [{ fruit: 'apple', count: 200 }], 19);
  const rng = new SeededRng(74033);
  for (let iter = 1; iter <= 60000; iter++) {
    const cand = randomCleanGrid(rng, 7, 7);
    if (!cand) continue;
    const e0 = new Match3Engine(lv, lv.spawnSeed, cloneGrid(cand));
    if (e0.grid.some((row, i) => row.join() !== cand[i].join())) continue;
    for (const s1 of findSwapsForGroup(cand, 'apple', 4, 'col').slice(0, 10)) {
      // any 4 of apple fine (prefer vertical 4 so core central)
      const e1 = new Match3Engine(lv, lv.spawnSeed, cloneGrid(cand));
      const o1 = e1.trySwap(s1.a, s1.b);
      if (!o1.valid || o1.status !== 'playing' || !o1.spawnedSpecials.some((s) => s.fruit === 'apple' && s.kind === 'power')) continue;
      for (const s3 of findTriggerSwaps(e1, 'apple').slice(0, 16)) {
        const e2 = new Match3Engine(lv, lv.spawnSeed, cloneGrid(cand));
        e2.trySwap(s1.a, s1.b);
        const o2 = e2.trySwap(s3.a, s3.b);
        if (!o2.valid || o2.status !== 'playing') continue;
        const st0 = o2.steps[0];
        const pwr = st0.powers.find((p) => p.fruit === 'apple' && p.direction === 'col' && p.level === 1);
        if (pwr && pwr.cells.length >= 18 && st0.cleared.length >= 15 && e2.movesLeft >= 12) return { grid: cand, createSwap: s1, triggerSwap: s3 };
      }
    }
  }
  return null;
}

const l1 = searchL1(); if (!l1) throw new Error('L1 not found'); console.log('L1 found');
const l2 = searchL2(); if (!l2) throw new Error('L2 not found'); console.log('L2 found');
const l3 = searchL3Apple(); if (!l3) throw new Error('L3 apple not found'); console.log('L3 apple found');

const out = `/* Auto-generated by tools/search_boards_v6.cjs — Levels 1-3 (3-color pool: watermelon/banana/apple) */
import { FruitType, Pos } from './types';

export interface PosPair { a: Pos; b: Pos }
export interface BoardGuideData {
  grid: string[][];
  introSwap?: PosPair;
  createSwap: PosPair;
  triggerSwap: PosPair;
}

export const BOARDS_DATA: Record<number, BoardGuideData> = ${JSON.stringify({
  1: { grid: l1.grid, introSwap: l1.introSwap, createSwap: l1.createSwap, triggerSwap: l1.triggerSwap },
  2: { grid: l2.grid, createSwap: l2.createSwap, triggerSwap: l2.triggerSwap },
  3: { grid: l3.grid, createSwap: l3.createSwap, triggerSwap: l3.triggerSwap },
}, null, 2)};

export function decodeGrid(rows: string[][]): FruitType[][] {
  return rows.map((r) => r.slice() as FruitType[]);
}
`;
fs.writeFileSync(path.join(CORE, 'boardsData.ts'), out, 'utf8');
console.log('boardsData.ts written');
