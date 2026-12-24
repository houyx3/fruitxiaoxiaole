/* Multi-process Bot calibration via clean preset goals + integer MOVES bisection (monotonic!). */
const fs = require('fs');
const path = require('path');
const { execFileSync, fork } = require('child_process');

const GAME = path.resolve(__dirname, '..');
const CORE = path.join(GAME, 'assets', 'scripts', 'core');
const OUT = path.join(GAME, 'tools', '.calib-cjs');
const TSC = 'C:/ProgramData/cocos/editors/Creator/3.8.8/resources/resources/3d/engine/node_modules/typescript/bin/tsc';
const MAX_LEVEL = 500;
const WORKERS = 6;

const F_TO_CODE = { watermelon: 0, banana: 1, apple: 2, starfruit: 3, cherry: 4, water: 5 };

/** Clean, human-readable goal templates per level. */
function cleanGoalsFor(base) {
  const id = base.id;
  const pool = base.fruits;
  if (id === 1) return [{ fruit: 'watermelon', count: 38 }];
  if (id === 2) return [{ fruit: 'banana', count: 40 }];
  if (id === 3) return [{ fruit: 'apple', count: 40 }];
  if (id === 11) return [{ fruit: 'starfruit', count: 36 }, { fruit: 'apple', count: 28 }];
  if (id === 20) return [{ fruit: 'cherry', count: 38 }, { fruit: 'banana', count: 30 }];

  if (base.hazard === 'rain') {
    const f = pool[(id * 7) % pool.length];
    return [{ fruit: f, count: 30 }, { fruit: 'water', count: 12 }];
  }
  // Alternate clean single and double goals
  if (id % 3 === 0) {
    const f1 = pool[(id * 3) % pool.length];
    const f2 = pool[(id * 3 + 1) % pool.length];
    return [{ fruit: f1, count: 32 }, { fruit: f2, count: 26 }];
  }
  const f1 = pool[(id * 5 + 1) % pool.length];
  return [{ fruit: f1, count: 38 }];
}

if (process.argv[2] === 'worker') {
  const startId = Number(process.argv[3]);
  const endId = Number(process.argv[4]);
  const { Match3Engine } = require(path.join(OUT, 'engine.js'));
  const { getLevelConfig, targetWinRateForLevel, buildGuideSteps } = require(path.join(OUT, 'levels.js'));
  const { SeededRng } = require(path.join(OUT, 'rng.js'));

  function runBatch(lvConfig, N, seedBase) {
    let wins = 0;
    const scores = [];
    const guideSwaps = lvConfig.id <= 3 ? buildGuideSteps(lvConfig.id).filter((s) => s.kind === 'swap') : [];
    for (let i = 0; i < N; i++) {
      const seed = seedBase + i * 7919;
      const e = new Match3Engine(lvConfig, seed);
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

  for (let id = startId; id <= endId; id++) {
    const base = getLevelConfig(id);
    const target = targetWinRateForLevel(id);
    const goals = cleanGoalsFor(base);
    const seedEval = 610000 + id * 1009;

    // Integer bisection on moves in [8..34] (winRate monotonically non-decreasing on common seeds)
    let lo = 8, hi = 34;
    let bestM = 18, bestErr = Infinity;
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      const { wr } = runBatch({ ...base, moves: mid, goals }, 350, seedEval);
      const err = Math.abs(wr - target);
      if (err < bestErr) { bestErr = err; bestM = mid; }
      if (wr < target) lo = mid + 1; else hi = mid - 1;
    }
    for (const cm of [bestM - 1, bestM + 1]) {
      if (cm < 8 || cm > 34) continue;
      const { wr } = runBatch({ ...base, moves: cm, goals }, 350, seedEval);
      if (Math.abs(wr - target) < bestErr) { bestErr = Math.abs(wr - target); bestM = cm; }
    }

    // Fresh-seed larger validation
    let fin = runBatch({ ...base, moves: bestM, goals }, 1000, 990000 + id * 7919);
    // If validation deviates >5%, nudge ±1 move once
    if (Math.abs(fin.wr - target) > 0.05) {
      for (const dm of [-1, 1]) {
        const cm = Math.max(8, Math.min(34, bestM + dm));
        const t = runBatch({ ...base, moves: cm, goals }, 700, 880000 + id * 31);
        if (Math.abs(t.wr - target) < Math.abs(fin.wr - target)) { fin = t; bestM = cm; }
      }
    }

    const star2 = Math.max(500, Math.round(fin.p04 / 50) * 50);
    const star3 = Math.max(star2 + 200, Math.round(fin.p15 / 50) * 50);
    const row = [
      bestM,
      F_TO_CODE[goals[0].fruit],
      goals[0].count,
      goals.length > 1 ? F_TO_CODE[goals[1].fruit] : -1,
      goals.length > 1 ? goals[1].count : 0,
      star2,
      star3,
    ];
    process.send({ id, row, target, actualWr: fin.wr });
  }
  process.exit(0);
} else {
  fs.rmSync(OUT, { recursive: true, force: true });
  const ltPath = path.join(CORE, 'levelTableData.ts');
  fs.writeFileSync(ltPath, "/** Auto-generated by tools/calibrate_levels.cjs — Bot-calibrated level parameters. */\nexport const LEVEL_TABLE: number[][] = [];\n", 'utf8');

  execFileSync(process.execPath, [
    TSC, '--target', 'ES2020', '--module', 'commonjs', '--outDir', OUT, '--strict', 'true', '--skipLibCheck', 'true',
    path.join(CORE, 'types.ts'), path.join(CORE, 'rng.ts'), path.join(CORE, 'engine.ts'),
    path.join(CORE, 'boardsData.ts'), path.join(CORE, 'levelTableData.ts'), path.join(CORE, 'levels.ts'),
  ], { stdio: 'inherit' });

  const results = new Map();
  const chunk = Math.ceil(MAX_LEVEL / WORKERS);
  let doneWorkers = 0;
  const started = Date.now();
  console.log(`[moves-bisect] Starting calibration of levels 1..${MAX_LEVEL} across ${WORKERS} workers...`);

  for (let w = 0; w < WORKERS; w++) {
    const s = w * chunk + 1;
    const e = Math.min(MAX_LEVEL, (w + 1) * chunk);
    if (s > e) { doneWorkers++; continue; }
    const child = fork(__filename, ['worker', String(s), String(e)], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
    child.on('message', (msg) => {
      results.set(msg.id, msg);
      if (msg.id % 25 === 0 || msg.id <= 3 || msg.id === 11 || msg.id === 20) {
        const sec = ((Date.now() - started) / 1000).toFixed(0);
        console.log(`[${sec}s] L${msg.id}: target=${(msg.target * 100).toFixed(0)}% actual=${(msg.actualWr * 100).toFixed(1)}% params=${JSON.stringify(msg.row)}`);
      }
    });
    child.on('exit', (code) => {
      doneWorkers++;
      console.log(`Worker ${s}-${e} exited code=${code}; collected=${results.size}/${MAX_LEVEL}`);
      if (doneWorkers >= WORKERS) {
        if (results.size < MAX_LEVEL) {
          console.error('ERROR: not all levels calibrated, aborting table write');
          process.exit(1);
        }
        const table = [];
        for (let i = 1; i <= MAX_LEVEL; i++) table.push(results.get(i).row);
        const fileContent = `/** Auto-generated by tools/calibrate_levels.cjs (${new Date().toISOString()}) — Bot-calibrated params for 1..${MAX_LEVEL}.\n * Row: [moves, kind1Code(0wm 1bn 2ap 3sf 4ch 5water), count1, kind2Code(-1 none), count2, star2, star3]\n */\nexport const LEVEL_TABLE: number[][] = [\n  ${table.map(r => JSON.stringify(r)).join(',\n  ')}\n];\n`;
        fs.writeFileSync(ltPath, fileContent, 'utf8');

        console.log('\n=== Calibration summary by 20-level chapters ===');
        for (let c = 0; c < 25; c++) {
          let sumTarget = 0, sumActual = 0, n = 0;
          for (let id = c * 20 + 1; id <= (c + 1) * 20; id++) {
            const r = results.get(id);
            if (r) { sumTarget += r.target; sumActual += r.actualWr; n++; }
          }
          if (n > 0) console.log(`  Ch${c + 1} (${c * 20 + 1}-${(c + 1) * 20}): target ${(sumTarget / n * 100).toFixed(1)}% vs Bot ${(sumActual / n * 100).toFixed(1)}%`);
        }
        fs.writeFileSync(path.join(GAME, 'tools', '.calib-report.json'), JSON.stringify(Array.from(results.values()).sort((a, b) => a.id - b.id), null, 2), 'utf8');
        console.log('DONE calibration table written to', ltPath);
        process.exit(0);
      }
    });
  }
}
