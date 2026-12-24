/* Tune Levels 1-3 with comfortable fixed 15 moves and bisected clean goal counts (~95% Bot win, guide-safe). */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const GAME = path.resolve(__dirname, '..');
const CORE = path.join(GAME, 'assets', 'scripts', 'core');
const OUT = path.join(GAME, 'tools', '.fix-tut-cjs');
const TSC = 'C:/ProgramData/cocos/editors/Creator/3.8.8/resources/resources/3d/engine/node_modules/typescript/bin/tsc';

fs.rmSync(OUT, { recursive: true, force: true });
execFileSync(process.execPath, [
  TSC, '--target', 'ES2020', '--module', 'commonjs', '--outDir', OUT, '--strict', 'true', '--skipLibCheck', 'true',
  path.join(CORE, 'types.ts'), path.join(CORE, 'rng.ts'), path.join(CORE, 'engine.ts'),
  path.join(CORE, 'boardsData.ts'), path.join(CORE, 'levelTableData.ts'), path.join(CORE, 'levels.ts'),
], { stdio: 'inherit' });

const { Match3Engine } = require(path.join(OUT, 'engine.js'));
const { getLevelConfig, buildGuideSteps } = require(path.join(OUT, 'levels.js'));
const { SeededRng } = require(path.join(OUT, 'rng.js'));

const FRUIT_CODE = { watermelon: 0, banana: 1, apple: 2 };

function runBatch(lv, N, seedBase) {
  let wins = 0;
  const scores = [];
  const guideSwaps = buildGuideSteps(lv.id).filter((s) => s.kind === 'swap');
  for (let i = 0; i < N; i++) {
    const seed = seedBase + i * 7919;
    const e = new Match3Engine(lv, seed);
    const rng = new SeededRng(seed ^ 0x9e37);
    for (const gs of guideSwaps) {
      if (e.status !== 'playing') break;
      e.trySwap(gs.a, gs.b);
    }
    let guard = 0;
    while (e.status === 'playing' && guard++ < 60) {
      const best = e.findBestMove();
      if (!best) break;
      let mv = best;
      if (rng.next() < 0.24) {
        const all = e.listMovesOn(e.grid).sort((a, b) => a.score - b.score);
        mv = all[rng.int(Math.max(1, Math.floor(all.length * 0.62)))] || best;
      }
      e.trySwap(mv.a, mv.b);
    }
    if (e.status === 'won') { wins++; scores.push(e.score); }
  }
  scores.sort((a, b) => a - b);
  const p = (q) => (scores.length ? scores[Math.min(scores.length - 1, Math.floor(scores.length * q))] : 0);
  return { wr: wins / N, p04: p(0.04), p15: p(0.15) };
}

function guideLeavesPlaying(lv) {
  const e = new Match3Engine(lv, lv.spawnSeed);
  for (const gs of buildGuideSteps(lv.id).filter((s) => s.kind === 'swap')) {
    const o = e.trySwap(gs.a, gs.b);
    if (!o.valid || e.status !== 'playing') return false;
  }
  return e.status === 'playing';
}

const newRows = [];
const MOVES_TUT = 12;
for (const id of [1, 2, 3]) {
  const base = { ...getLevelConfig(id), moves: MOVES_TUT };
  const fruit = id === 1 ? 'watermelon' : id === 2 ? 'banana' : 'apple';
  // Find minimum goal count that keeps guide steps inside 'playing' with safety buffer, plus margin
  let minSafeG = 30;
  for (let g = 30; g <= 140; g += 2) {
    if (guideLeavesPlaying({ ...base, goals: [{ fruit, count: g }] })) { minSafeG = g + 8; break; }
  }

  // Bisect goal count in [minSafeG..260] on common seeds for ~95% first-pass at fixed 15 moves
  let lo = minSafeG, hi = 260;
  let bestG = Math.round((lo + hi) / 2), bestErr = Infinity;
  const seedEval = 330000 + id * 1009;
  for (let it = 0; it < 12 && lo <= hi; it++) {
    const mid = Math.floor((lo + hi) / 2);
    if (!guideLeavesPlaying({ ...base, goals: [{ fruit, count: mid }] })) { lo = mid + 1; continue; }
    const { wr } = runBatch({ ...base, goals: [{ fruit, count: mid }] }, 700, seedEval);
    const err = Math.abs(wr - 0.95);
    if (err < bestErr) { bestErr = err; bestG = mid; }
    if (wr > 0.95) lo = mid + 1; else hi = mid - 1;
  }

  // Round goal to a clean multiple of 2 or 5 near bestG while preserving guide safety
  let chosenG = Math.round(bestG / 2) * 2;
  while (chosenG < minSafeG || !guideLeavesPlaying({ ...base, goals: [{ fruit, count: chosenG }] })) chosenG += 2;

  const fin = runBatch({ ...base, goals: [{ fruit, count: chosenG }] }, 1500, 710000 + id * 7919);
  const star2 = Math.max(500, Math.round(fin.p04 / 50) * 50);
  const star3 = Math.max(star2 + 200, Math.round(fin.p15 / 50) * 50);
  newRows.push([MOVES_TUT, FRUIT_CODE[fruit], chosenG, -1, 0, star2, star3]);
  console.log(`Tutorial L${id}: moves=${MOVES_TUT}, goal=${chosenG} ${fruit}, Bot win=${(fin.wr * 100).toFixed(1)}%, star2=${star2}, star3=${star3}, minSafeGoal=${minSafeG}`);
}

const ltPath = path.join(CORE, 'levelTableData.ts');
const text = fs.readFileSync(ltPath, 'utf8');
const eqIdx = text.indexOf('export const LEVEL_TABLE');
const bracketStart = text.indexOf('[', eqIdx + 'export const LEVEL_TABLE: number[][] ='.length);
const arr = JSON.parse(text.slice(bracketStart, text.lastIndexOf(']') + 1));
if (arr.length !== 500) throw new Error('Expected 500 rows, got ' + arr.length);
arr[0] = newRows[0];
arr[1] = newRows[1];
arr[2] = newRows[2];
fs.writeFileSync(ltPath, text.slice(0, eqIdx) + 'export const LEVEL_TABLE: number[][] = [\n  ' + arr.map((r) => JSON.stringify(r)).join(',\n  ') + '\n];\n', 'utf8');
console.log('Patched LEVEL_TABLE rows 0..2 with 15-move tutorial calibration.');
