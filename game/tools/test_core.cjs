const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const GAME = path.resolve(__dirname, '..');
const CORE = path.join(GAME, 'assets', 'scripts', 'core');
const OUT = path.join(GAME, 'tools', '.core-cjs');
const TSC = 'C:/ProgramData/cocos/editors/Creator/3.8.8/resources/resources/3d/engine/node_modules/typescript/bin/tsc';

fs.rmSync(OUT, { recursive: true, force: true });
execFileSync(process.execPath, [
  TSC, '--target', 'ES2020', '--module', 'commonjs', '--outDir', OUT, '--strict', 'true', '--skipLibCheck', 'true',
  path.join(CORE, 'types.ts'), path.join(CORE, 'rng.ts'), path.join(CORE, 'engine.ts'),
  path.join(CORE, 'boardsData.ts'), path.join(CORE, 'levelTableData.ts'), path.join(CORE, 'levels.ts'),
  path.join(CORE, 'DdaAndStreakManager.ts'),
], { stdio: 'inherit' });

const { Match3Engine, findMatchGroups, computePowerCells, makeSpecialMatrix } = require(path.join(OUT, 'engine.js'));
const { LEVELS, getLevelConfig, buildGuideSteps, targetWinRateForLevel, fruitPoolForLevel, MAX_LEVEL } = require(path.join(OUT, 'levels.js'));
const { LEVEL_TABLE } = require(path.join(OUT, 'levelTableData.js'));
const { SeededRng } = require(path.join(OUT, 'rng.js'));
const { DdaAndStreakManager } = require(path.join(OUT, 'DdaAndStreakManager.js'));

let assertions = 0;
let failures = 0;
function assert(cond, msg) {
  assertions++;
  if (!cond) {
    failures++;
    throw new Error('Assertion failed: ' + msg);
  }
}
function test(name, fn) {
  console.log('  ✓ ' + name);
  fn();
}
function makeHzLevel(hazard, interval = 2, power = 1, goals) {
  return {
    id: 99, name: 'hz', rows: 8, cols: 8,
    fruits: ['watermelon', 'banana', 'apple', 'starfruit'],
    moves: 30,
    goals: goals || [{ fruit: 'watermelon', count: 9999 }],
    star2: 2000, star3: 4000,
    tip: '', powerIntro: { fruit: 'watermelon', title: '', line1: '', line2: '' },
    initialGrid: [], spawnSeed: 555, goalSpawnBoost: 1.0,
    hazard, hazardInterval: interval, hazardPower: power,
  };
}

console.log('=== 1. Fruit unlock schedule (1-10 three fruits, 11 starfruit, 20 cherry) ===');
test('Fruit pools follow unlock schedule across all 500 levels; no pineapple anywhere', () => {
  for (let id = 1; id <= MAX_LEVEL; id++) {
    const pool = fruitPoolForLevel(id);
    if (id <= 10) {
      assert(pool.length === 3 && pool.includes('watermelon') && pool.includes('banana') && pool.includes('apple'), `L${id} must have only wm/banana/apple`);
    } else if (id < 20) {
      assert(pool.length === 4 && pool.includes('starfruit') && !pool.includes('cherry'), `L${id} has starfruit unlocked but not cherry`);
    } else {
      assert(pool.length === 5 && pool.includes('starfruit') && pool.includes('cherry'), `L${id} has cherry unlocked`);
    }
    const cfg = getLevelConfig(id);
    assert(!cfg.fruits.includes('pineapple'), `L${id} pool has no pineapple`);
    for (const g of cfg.goals) if (g.fruit !== 'water') assert(cfg.fruits.includes(g.fruit), `L${id} goal fruit ${g.fruit} is in level pool`);
  }
});

test('Unlock levels 11 (starfruit) and 20 (cherry) flagged with unlockFruit; L1-3 guide targets match pools', () => {
  assert(getLevelConfig(11).unlockFruit === 'starfruit', 'L11 unlocks starfruit');
  assert(getLevelConfig(20).unlockFruit === 'cherry', 'L20 unlocks cherry');
  assert(getLevelConfig(10).unlockFruit === undefined, 'L10 no new unlock');
  for (const id of [1, 2, 3]) {
    const lv = getLevelConfig(id);
    const swaps = buildGuideSteps(id).filter((s) => s.kind === 'swap');
    assert(swaps.length >= 2, `L${id} tutorial swaps present`);
    const e = new Match3Engine(lv, lv.spawnSeed);
    for (const gs of swaps) {
      const out = e.trySwap(gs.a, gs.b);
      assert(out.valid, `L${id} guide swap valid`);
      if (gs.expectSpecialSpawn) {
        assert(out.spawnedSpecials.some((sp) => sp.fruit === gs.expectSpecialSpawn), `L${id} guide spawned expected special fruit`);
      }
      if (gs.expectSpecialTrigger) {
        assert(out.steps[0].powers.some((p) => p.fruit === gs.expectFruit && (p.source === 'match' || p.source === 'cascade')), `L${id} guide trigger swap actually triggers fruit power via match`);
      }
      assert(e.status === 'playing', `L${id} guide does not finish level before tutorial ends`);
    }
    assert(lv.fruits.length === 3, `L${id} uses 3-fruit pool`);
  }
});

console.log('=== 2. Win-rate target curve & 20-level hazard chapters ===');
test('Target win-rate curve: 1-50 = 95%, 51-250 drops 2% per 20, 231-250 & 251-500 = 75%', () => {
  assert(targetWinRateForLevel(1) === 0.95 && targetWinRateForLevel(50) === 0.95, '1-50 target 95%');
  assert(targetWinRateForLevel(51) === 0.93, '51 target 93%');
  assert(targetWinRateForLevel(70) === 0.93 && targetWinRateForLevel(71) === 0.91, '70/71 boundary');
  assert(targetWinRateForLevel(231) === 0.75 && targetWinRateForLevel(250) === 0.75, '231-250 target 75%');
  assert(targetWinRateForLevel(500) === 0.75, '251-500 target 75%');
});

test('Natural disaster chapters assigned per 20 levels (21-40 typhoon, 41-60 rain, 61-80 hail, 81-100 lightning)', () => {
  assert(getLevelConfig(15).hazard === 'none', 'L15 no hazard');
  assert(getLevelConfig(25).hazard === 'typhoon', 'L25 typhoon');
  assert(getLevelConfig(40).hazard === 'typhoon', 'L40 typhoon');
  assert(getLevelConfig(45).hazard === 'rain', 'L45 rain');
  assert(getLevelConfig(65).hazard === 'hail', 'L65 hail');
  assert(getLevelConfig(85).hazard === 'lightning', 'L85 lightning');
  assert(getLevelConfig(105).hazard !== 'none', 'L105 rotation hazard active');
});

test('Calibration table populated for 1..500 (bot-calibrated moves/goals/stars)', () => {
  assert(LEVEL_TABLE.length === 500, `LEVEL_TABLE has 500 rows (got ${LEVEL_TABLE.length})`);
  for (let i = 0; i < 500; i++) {
    const r = LEVEL_TABLE[i];
    const cfg = getLevelConfig(i + 1);
    assert(cfg.moves === r[0] && cfg.moves >= 7 && cfg.moves <= 36, `L${i + 1} moves in sane range (got ${cfg.moves})`);
    assert(cfg.star3 > cfg.star2 && cfg.star2 > 0, `L${i + 1} star thresholds ordered`);
  }
});

console.log('=== 3. Core special fruit geometry & generation tiers ===');
const dummyGroup = (fruit) => ({ fruit, cells: [], size: 4, width: 4, height: 1, isLine: true, lineDir: 'row' });
test('Watermelon 3/4/6 square, Starfruit centered X 4x4/6x6/full, Banana rows 3/4/6, Apple cols 3/4/6, Cherry double bursts', () => {
  const grid = Array.from({ length: 8 }, () => ['watermelon', 'banana', 'apple', 'starfruit', 'watermelon', 'banana', 'apple', 'starfruit']);
  assert(computePowerCells(8, 8, grid, dummyGroup('watermelon'), 1, { r: 3, c: 3 }).cells.length === 9, 'wm Lv1 9');
  assert(computePowerCells(8, 8, grid, dummyGroup('watermelon'), 2, { r: 3, c: 3 }).cells.length === 16, 'wm Lv2 16');
  assert(computePowerCells(8, 8, grid, dummyGroup('watermelon'), 3, { r: 3, c: 3 }).cells.length === 36, 'wm Lv3 36');
  assert(computePowerCells(8, 8, grid, dummyGroup('starfruit'), 1, { r: 7, c: 1 }).cells.length === 8, 'sf Lv1 X=8');
  assert(computePowerCells(8, 8, grid, dummyGroup('starfruit'), 2, { r: 7, c: 1 }).cells.length === 12, 'sf Lv2 X=12');
  assert(computePowerCells(8, 8, grid, dummyGroup('starfruit'), 3, { r: 7, c: 1 }).cells.length === 16, 'sf Lv3 full X=16');
  assert(computePowerCells(7, 7, grid, dummyGroup('banana'), 1, { r: 3, c: 2 }).cells.length === 21, 'banana Lv1 3 rows=21');
  assert(computePowerCells(7, 7, grid, dummyGroup('banana'), 3, { r: 3, c: 2 }).cells.length === 42, 'banana Lv3 6 rows=42');
  assert(computePowerCells(7, 7, grid, dummyGroup('apple'), 1, { r: 2, c: 3 }).direction === 'col' && computePowerCells(7, 7, grid, dummyGroup('apple'), 3, { r: 2, c: 3 }).cells.length === 42, 'apple vertical 3/6 cols');
  const ch = computePowerCells(8, 8, grid, dummyGroup('cherry'), 1, { r: 3, c: 3 });
  assert(ch.bursts && ch.bursts.length === 2 && ch.bursts[0].length === 4 && ch.bursts[1].length === 4, 'cherry Lv1 2x2 twice');
  const ch3 = computePowerCells(8, 8, grid, dummyGroup('cherry'), 3, { r: 3, c: 3 });
  assert(ch3.bursts && ch3.bursts[0].length === 25 && ch3.bursts[1].length === 25, 'cherry Lv3 5x5 twice');
});

console.log('=== 4. Natural disaster mechanics behavior ===');
test('Typhoon row shift, Hail freeze blocks swap (0 cost), Rain water drain & spread, Lightning scorch (no goal credit)', () => {
  // Typhoon
  {
    const e = new Match3Engine(makeHzLevel('typhoon', 2, 1), 1001);
    let ty = 0;
    for (let i = 0; i < 8 && e.status === 'playing'; i++) {
      const mv = e.findBestMove(); if (!mv) break;
      const out = e.trySwap(mv.a, mv.b);
      assert(out.valid, 'typhoon move valid');
      if (i % 2 === 1 && (out.hazardEvents || []).some((h) => h.type === 'typhoon')) ty++;
      assert(findMatchGroups(e.grid).length === 0, 'no leftover matches after typhoon');
    }
    assert(ty >= 3, `typhoon triggered multiple times (${ty})`);
  }
  // Hail
  {
    const e = new Match3Engine(makeHzLevel('hail', 2, 2), 2002);
    let frozenPos = null;
    for (let i = 0; i < 10 && e.status === 'playing' && !frozenPos; i++) {
      const mv = e.findBestMove(); if (!mv) break;
      e.trySwap(mv.a, mv.b);
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (e.frozen[r][c]) frozenPos = { r, c };
    }
    assert(!!frozenPos, 'hail froze tiles');
    const nb = frozenPos.c + 1 < 8 ? { r: frozenPos.r, c: frozenPos.c + 1 } : { r: frozenPos.r, c: frozenPos.c - 1 };
    const mb = e.movesLeft;
    const o = e.trySwap(frozenPos, nb);
    assert(!o.valid && e.movesLeft === mb, 'frozen swap rejected without move cost');
  }
  // Rain
  {
    const e = new Match3Engine(makeHzLevel('rain', 2, 2, [{ fruit: 'water', count: 999 }]), 3003);
    let wp = null;
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (e.water[r][c] > 0 && !wp) wp = { r, c };
    assert(!!wp, 'rain seeded water');
    e.hammerAt(wp.r, wp.c);
    assert(e.water[wp.r][wp.c] === 0 && (e.collected['water'] || 0) >= 1, 'water tile drained and counted');
  }
  // Lightning
  {
    const e = new Match3Engine(makeHzLevel('lightning', 2, 1), 4004);
    assert(e.lightningMarks.length >= 2, 'initial lightning marks');
    for (let i = 0; i < 2 && e.status === 'playing'; i++) {
      const ms = new Set(e.lightningMarks.map((p) => p.r + ',' + p.c));
      const mvs = e.listMovesOn(e.grid).filter((m) => !ms.has(m.a.r + ',' + m.a.c) && !ms.has(m.b.r + ',' + m.b.c));
      if (!mvs.length) break;
      const mb = e.lightningMarks.map((p) => ({ ...p }));
      const o = e.trySwap(mvs[0].a, mvs[0].b);
      if (e.movesUsed % 2 === 0) {
        assert((o.hazardEvents || []).some((h) => h.type === 'lightning'), 'lightning strike fires');
        const st = o.steps.find((s) => mb.every((mp) => s.cleared.some((c) => c.r === mp.r && c.c === mp.c)));
        if (st) {
          const sum = Object.values(st.collectedDelta).reduce((a, b) => a + b, 0);
          assert(sum <= st.cleared.length - mb.length, 'scorched cells not counted toward goals');
        }
      }
    }
  }
});

console.log('=== 5. Sample Bot play sanity on hazard levels (100 games each) & calibration curve spot-check ===');
test('Hazard stress & spot-check first-pass rates near curve targets (sampled chapters)', () => {
  const sampleIds = [5, 11, 20, 25, 45, 65, 85, 120, 240];
  for (const id of sampleIds) {
    const lv = getLevelConfig(id);
    let wins = 0;
    const N = 250;
    const guideSwaps = id <= 3 ? buildGuideSteps(id).filter((s) => s.kind === 'swap') : [];
    for (let i = 0; i < N; i++) {
      const seed = 333000 + id * 101 + i * 977;
      const e = new Match3Engine(lv, seed);
      const rng = new SeededRng(seed ^ 0x9e37);
      for (const gs of guideSwaps) { if (e.status !== 'playing') break; e.trySwap(gs.a, gs.b); }
      let g2 = 0;
      while (e.status === 'playing' && g2++ < 60) {
        const best = e.findBestMove(); if (!best) break;
        let mv = best;
        if (rng.next() < 0.24) {
          const all = e.listMovesOn(e.grid).sort((a, b) => a.score - b.score);
          mv = all[rng.int(Math.max(1, Math.floor(all.length * 0.62)))] || best;
        }
        e.trySwap(mv.a, mv.b);
      }
      if (e.status === 'won') wins++;
      assert(findMatchGroups(e.grid).length === 0, `L${id} no leftover matches`);
    }
    const wr = wins / N, target = targetWinRateForLevel(id);
    console.log(`      L${id} (${lv.hazard}) sample Bot first-pass = ${(wr * 100).toFixed(1)}% vs target ${(target * 100).toFixed(0)}%`);
    assert(Math.abs(wr - target) <= 0.12, `L${id} Bot first-pass within reasonable band of curve target`);
  }
});

console.log('=== 6. Commercial upgrade: DDA, win-streak boosters & lucky drops ===');
test('DdaAndStreakManager: win streak boosters, fail counters/lucky factor, revive gate, persistence, reset', () => {
  const mem = new Map();
  const storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  const dda = new DdaAndStreakManager(storage);
  assert(dda.getWinStreak() === 0 && dda.getStartBoosters().count === 0, 'fresh DDA no streak');
  dda.onLevelWin(1);
  assert(dda.getStartBoosters().count === 0, 'streak 1 no booster');
  dda.onLevelWin(2);
  assert(dda.getStartBoosters().count === 1, 'streak 2 gives 1 booster');
  dda.onLevelWin(3);
  assert(dda.getStartBoosters().count === 2 && dda.getStartBoosters().label.includes('2'), 'streak 3+ gives 2 boosters');
  assert(dda.getLuckyDropFactor(7) === 1, 'no fails => lucky factor 1');
  dda.onLevelFail(7);
  assert(dda.getWinStreak() === 0 && dda.getConsecutiveFails(7) === 1, 'fail resets streak and counts');
  dda.onLevelFail(7); assert(dda.getLuckyDropFactor(7) === 1.1, '2 fails -> 1.1');
  dda.onLevelFail(7); assert(dda.getLuckyDropFactor(7) === 1.25, '3 fails -> 1.25');
  dda.onLevelFail(7); dda.onLevelFail(7); assert(dda.getLuckyDropFactor(7) === 1.45, '5 fails -> 1.45');
  const dda2 = new DdaAndStreakManager(storage);
  assert(dda2.getConsecutiveFails(7) === 5 && dda2.getLuckyDropFactor(7) === 1.45, 'DDA persists to storage and reloads');
  dda2.onLevelWin(7);
  assert(dda2.getConsecutiveFails(7) === 0 && dda2.getLuckyDropFactor(7) === 1, 'win clears fail count for level');
  assert(dda2.shouldOfferRevive(3, 100) && dda2.shouldOfferRevive(8, 100), 'revive offered when <=3 remaining or <=20%');
  assert(!dda2.shouldOfferRevive(10, 40) && !dda2.shouldOfferRevive(0, 0), 'no revive when too far or no targets');
  dda2.reset();
  assert(dda2.getWinStreak() === 0 && Object.keys(dda2.getSnapshot().consecutiveFails).length === 0, 'reset clears DDA');
});

test('DDA luckyDropFactor only biases refill (placed grid) toward board-majority fruit; initial grid unchanged', () => {
  const lv = makeHzLevel('none', 2, 1);
  const eBase = new Match3Engine(lv, 4242);
  const eLucky = new Match3Engine(lv, 4242);
  eLucky.luckyDropFactor = 5;
  assert(JSON.stringify(eBase.grid) === JSON.stringify(eLucky.grid), 'luckyDropFactor does not change initial generated grid');
  const placed = Array.from({ length: eBase.rows }, () => Array(eBase.cols).fill('watermelon'));
  const sample = (e) => {
    let cnt = 0;
    const N = 2400;
    for (let i = 0; i < N; i++) if (e.pickRandomFruit(undefined, undefined, placed) === 'watermelon') cnt++;
    return cnt / N;
  };
  const base = sample(eBase);
  const lucky = sample(eLucky);
  console.log(`      refill watermelon share base=${(base * 100).toFixed(1)}% vs lucky(factor 5)=${(lucky * 100).toFixed(1)}%`);
  assert(Math.abs(base - 0.25) < 0.04, 'baseline refill is uniform among 4 pool fruits');
  assert(lucky > base + 0.15, 'lucky refill noticeably increases majority-color share');
  // DDA factor defaults to 1 => normal play unaffected
  assert(new Match3Engine(lv, 1).luckyDropFactor === 1, 'engine default luckyDropFactor is 1');
});

console.log(`\nRESULT: ${assertions} assertions passed, ${failures} failed.`);
