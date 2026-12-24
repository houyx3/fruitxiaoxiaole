
const path = require('path');
const dir = path.resolve('game/tools/.bench-cjs');
const { Match3Engine, findMatchGroups, describeSpecialSwap, swapInPlace } = require(path.join(dir, 'engine.js'));
const { getLevelConfig } = require(path.join(dir, 'levels.js'));

function oldListMovesOn(self, grid) {
  const sp = grid === self.grid ? self.specials : self.specials.map(r => r.map(() => 'none'));
  const out = [];
  for (let r = 0; r < self.rows; r++) for (let c = 0; c < self.cols; c++) {
    for (const [dr, dc] of [[0,1],[1,0]]) {
      const r2 = r+dr, c2 = c+dc;
      if (r2 >= self.rows || c2 >= self.cols) continue;
      if (!grid[r][c] || !grid[r2][c2]) continue;
      if ((grid === self.grid) && (self.frozen[r][c] || self.frozen[r2][c2])) continue;
      const a = {r,c}, b = {r:r2,c:c2};
      const plan = describeSpecialSwap(grid, sp, a, b);
      if (plan) { out.push(self.scoreSpecialPlanOnGrid(grid, plan, a, b)); continue; }
      swapInPlace(grid, a, b);
      const groups = findMatchGroups(grid);
      swapInPlace(grid, a, b);
      if (groups.length === 0) continue;
      out.push(self.scoreGroupsCandidate(grid, sp, groups, a, b));
    }
  }
  return out;
}

for (const id of [8, 25, 45, 65, 85]) {
  const lv = getLevelConfig(id);
  let mismatches = 0;
  for (let s = 0; s < 80; s++) {
    const e = new Match3Engine(lv, 777 + s * 13);
    if (s % 2 === 1) { e.specials[3][3] = 'power'; e.specials[3][4] = 'power'; }
    if (lv.hazard === 'hail') e.frozen[2][2] = true;
    const fast = e.listMovesOn(e.grid).map(m => `${m.a.r},${m.a.c}->${m.b.r},${m.b.c}:${m.score}`).sort();
    const ref = oldListMovesOn(e, e.grid.map(r => r.slice())).map(m => `${m.a.r},${m.a.c}->${m.b.r},${m.b.c}:${m.score}`).sort();
    if (JSON.stringify(fast) !== JSON.stringify(ref)) mismatches++;
  }
  const lvT = new Match3Engine(lv, 12345);
  for (let i = 0; i < 100; i++) lvT.listMovesOn(lvT.grid);
  const t0 = performance.now();
  let sum = 0;
  for (let i = 0; i < 3000; i++) sum += lvT.listMovesOn(lvT.grid).length;
  const dt = (performance.now() - t0) / 3; // per 1000
  console.log(`L${id} (${lv.hazard}) mismatches=${mismatches}; optimized listMovesOn x1000 = ${dt.toFixed(1)} ms (avg moves ${(sum/3000).toFixed(1)})`);
  if (mismatches > 0) process.exit(1);
}
