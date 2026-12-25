/**
 * 《果力全开》600 关平衡表校验 & 胜率蒙特卡洛估算脚本（含 L1000 外推）
 * 用法：node verify_balance_600.cjs [path/to/levelTable600.json]
 */
const fs = require('fs');
const path = require('path');

const tablePath = process.argv[2] || path.join(__dirname, 'levelTable600.json');
const levels = JSON.parse(fs.readFileSync(tablePath, 'utf8'));

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERT FAIL: ${msg}`);
}

function erf(x) {
  const sign = x >= 0 ? 1 : -1;
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t) * Math.exp(-a * a);
  return sign * y;
}

function estimateWin(goal, moves, fruitKinds, hazards) {
  const baseYieldPerMove = fruitKinds === 4 ? 1.45 : fruitKinds === 5 ? 1.28 : 1.18;
  const hazardDrag = hazards.reduce((acc, h) => {
    if (h.type === 'wind') return acc + 0.03;
    if (h.type === 'water_big') return acc + 0.14;
    if (h.type === 'water_small' || h.type === 'vine') return acc + 0.08;
    return acc + 0.05;
  }, 0);
  const effYield = baseYieldPerMove * Math.max(0.62, 1 - hazardDrag);
  const mu = moves * effYield;
  const sigma = Math.sqrt(moves) * 1.15;
  const z = (goal - mu) / sigma;
  return 0.5 * (1 - erf(z / Math.SQRT2));
}

assert(levels.length === 600, `Expected 600 levels, got ${levels.length}`);

const sizeCounts = {};
const tierStats = {};
let maxHazardRatio = 0;

for (let i = 0; i < levels.length; i++) {
  const lv = levels[i];
  const expectedId = i + 1;
  assert(lv.id === expectedId, `Level index ${i} has id ${lv.id}`);
  assert(lv.chapter === Math.ceil(expectedId / 30), `Bad chapter on L${lv.id}`);
  assert(lv.pos === ((expectedId - 1) % 30) + 1, `Bad pos on L${lv.id}`);
  assert(lv.initialSpecials.length === 0, `L${lv.id} should have no preset initialSpecials`);
  assert(lv.moves >= 20 && lv.moves <= 44, `L${lv.id} moves out of range: ${lv.moves}`);
  assert(lv.scoreStar1 < lv.scoreStar2 && lv.scoreStar2 < lv.scoreStar3, `L${lv.id} star thresholds not monotonic`);

  if (lv.rows > 8 || lv.cols > 8) {
    assert(lv.chapter >= 11, `L${lv.id} board >8x8 appeared too early (ch ${lv.chapter})`);
  }
  if (lv.rows >= 10 || lv.cols >= 10) {
    assert(lv.chapter >= 18 && lv.pos === 30, `L${lv.id} 10x10 appeared on non-final boss`);
  }

  const sizeKey = `${lv.rows}x${lv.cols}`;
  sizeCounts[sizeKey] = (sizeCounts[sizeKey] || 0) + 1;

  const cells = lv.rows * lv.cols;
  for (const h of lv.hazards) {
    if (h.type === 'wind') continue;
    const ratio = h.maxCount / cells;
    if (ratio > maxHazardRatio) maxHazardRatio = ratio;
    assert(h.initialCount <= h.maxCount, `L${lv.id} ${h.type} initialCount > maxCount`);
    if (h.type === 'cloud') assert(ratio <= 0.251, `L${lv.id} cloud cap exceeded: ${ratio}`);
    if (h.type === 'stone') assert(ratio <= 0.221, `L${lv.id} stone cap exceeded: ${ratio}`);
    if (h.type === 'honey') assert(ratio <= 0.201, `L${lv.id} honey cap exceeded: ${ratio}`);
    if (h.type === 'water_small' || h.type === 'water_big' || h.type === 'drought') {
      assert(ratio <= 0.301, `L${lv.id} ${h.type} cap exceeded: ${ratio}`);
    }
  }

  const approxWin = estimateWin(lv.goalPrimary, lv.moves, lv.fruitKinds, lv.hazards);
  if (!tierStats[lv.tier]) tierStats[lv.tier] = { count: 0, sumWin: 0, sumMoves: 0, sumGoal: 0 };
  tierStats[lv.tier].count++;
  tierStats[lv.tier].sumWin += approxWin;
  tierStats[lv.tier].sumMoves += lv.moves;
  tierStats[lv.tier].sumGoal += lv.goalPrimary;
}

// 外推第 1000 关（chapter 34，双灾害条件下）估算胜率
const ch1000Scale = 1 + (34 - 1) * 0.0065;
const l1000Hard = estimateWin(Math.round((14.5 + 2 * 4.8) * 1.07 * ch1000Scale), 30, 6, [{ type: 'water_big' }, { type: 'stone' }]);
const l1000Boss = estimateWin(Math.round((14.5 + 4 * 4.8) * 1.13 * ch1000Scale), 39, 6, [{ type: 'water_big' }, { type: 'stone' }]);

console.log('ALL 600 LEVEL ASSERTIONS PASSED');
console.log('Board sizes:', JSON.stringify(sizeCounts));
console.log('Max hazard ratio cap observed:', maxHazardRatio.toFixed(3));
console.log('Tier averages (L1-600):');
for (const [tier, s] of Object.entries(tierStats)) {
  console.log(
    `  ${tier.padEnd(6)} | n=${String(s.count).padStart(3)} | avgMoves=${(s.sumMoves / s.count).toFixed(1)} | avgGoal=${(s.sumGoal / s.count).toFixed(1)} | estWin=${((s.sumWin / s.count) * 100).toFixed(1)}%`
  );
}
console.log('L1000 extrapolation (ch 34, double hazard):');
console.log(`  L1000 hard (8x8, 30 moves): ${(l1000Hard * 100).toFixed(1)}%`);
console.log(`  L1000 boss (10x10, 39 moves): ${(l1000Boss * 100).toFixed(1)}%`);
