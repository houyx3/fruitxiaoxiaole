/**
 * 《果力全开》600 关（20 篇章 × 30 关）平衡表生成器
 * 校准目标：整体胜率友好流畅，按相同斜率外推至第 1000 关时后期平均胜率约 30%
 * 用法：node generate_levels_600.cjs
 * 默认输出到同目录下的 levelTable600.json；放在 game/tools/ 下时会自动输出到 game/assets/scripts/core/levelTable600.json
 */
const fs = require('fs');
const path = require('path');

const CHAPTER_THEMES = [
  { id: 1, name: '晨光果园', primary: 'none', secondary: null, unlockSpecial: null },
  { id: 2, name: '霜雪谷地', primary: 'frost', secondary: null, unlockSpecial: null },
  { id: 3, name: '青苔石阵', primary: 'stone', secondary: null, unlockSpecial: null },
  { id: 4, name: '溪流小汛', primary: 'water_small', secondary: null, unlockSpecial: null },
  { id: 5, name: '阴云高地', primary: 'cloud', secondary: null, unlockSpecial: 'sun_burst' },
  { id: 6, name: '赤日旱原', primary: 'drought', secondary: null, unlockSpecial: 'sponge_core' },
  { id: 7, name: '疾风长廊', primary: 'wind', secondary: null, unlockSpecial: null },
  { id: 8, name: '古藤秘林', primary: 'vine', secondary: null, unlockSpecial: null },
  { id: 9, name: '琥珀蜂巢', primary: 'honey', secondary: null, unlockSpecial: null },
  { id: 10, name: '狂潮大汛', primary: 'water_big', secondary: null, unlockSpecial: null },
  { id: 11, name: '夜幕迷雾', primary: 'cloud', secondary: 'frost', unlockSpecial: 'storm_turbine' },
  { id: 12, name: '乱石冰河', primary: 'frost', secondary: 'stone', unlockSpecial: null },
  { id: 13, name: '雷云溪泽', primary: 'water_small', secondary: 'cloud', unlockSpecial: 'thunder_king' },
  { id: 14, name: '沙暴干谷', primary: 'wind', secondary: 'drought', unlockSpecial: null },
  { id: 15, name: '缠藤蜜窟', primary: 'vine', secondary: 'honey', unlockSpecial: null },
  { id: 16, name: '霜潮交锋', primary: 'water_big', secondary: 'frost', unlockSpecial: null },
  { id: 17, name: '石云迷阵', primary: 'stone', secondary: 'cloud', unlockSpecial: null },
  { id: 18, name: '风潮试炼', primary: 'water_big', secondary: 'wind', unlockSpecial: 'dual_siphon' },
  { id: 19, name: '四季轮回', primary: 'drought', secondary: 'vine', unlockSpecial: null },
  { id: 20, name: '果王终章', primary: 'water_big', secondary: 'stone', unlockSpecial: null },
];

const HAZARD_CAP = {
  none: 0,
  frost: 0.35,
  stone: 0.22,
  water_small: 0.30,
  water_big: 0.30,
  cloud: 0.25,
  drought: 0.30,
  wind: 0,
  vine: 0.25,
  honey: 0.20,
};

function getChapterCurve(pos) {
  if (pos <= 5) return { mult: 0.88, moveDelta: 3, tier: 'easy', targetWinRate: [0.85, 0.96] };
  if (pos <= 10) return { mult: 0.95, moveDelta: 2, tier: 'normal', targetWinRate: [0.75, 0.90] };
  if (pos <= 14) return { mult: 1.03, moveDelta: 1, tier: 'hard', targetWinRate: [0.60, 0.78] };
  if (pos === 15) return { mult: 1.08, moveDelta: 0, tier: 'elite', targetWinRate: [0.48, 0.62] };
  if (pos <= 19) return { mult: 0.90, moveDelta: 3, tier: 'easy', targetWinRate: [0.85, 0.96] };
  if (pos <= 24) return { mult: 1.04, moveDelta: 1, tier: 'hard', targetWinRate: [0.60, 0.78] };
  if (pos <= 28) return { mult: 1.07, moveDelta: 0, tier: 'hard', targetWinRate: [0.60, 0.78] };
  if (pos === 29) return { mult: 0.91, moveDelta: 2, tier: 'easy', targetWinRate: [0.85, 0.96] };
  return { mult: 1.13, moveDelta: 0, tier: 'boss', targetWinRate: [0.42, 0.56] };
}

function getBoardSize(chapter, pos) {
  if (chapter === 1) return pos <= 10 ? 6 : pos <= 20 ? 7 : 8;
  if (chapter <= 10) return (pos <= 5 || pos === 16 || pos === 29) ? 7 : 8;
  if (chapter <= 15) return (pos === 15 || pos === 30) ? 9 : 8;
  if (chapter <= 17) return (pos === 15 || pos === 27 || pos === 28 || pos === 30) ? 9 : 8;
  if (pos === 30) return 10;
  return (pos === 15 || pos === 27 || pos === 28) ? 9 : 8;
}

function clampHazardCount(type, rawCount, totalCells) {
  if (!type || type === 'none' || type === 'wind') return 0;
  const maxAllowed = Math.floor(totalCells * (HAZARD_CAP[type] || 0.2));
  return Math.max(1, Math.min(maxAllowed, rawCount));
}

function generateAll() {
  const levels = [];
  for (let id = 1; id <= 600; id++) {
    const chapter = Math.ceil(id / 30);
    const pos = ((id - 1) % 30) + 1;
    const theme = CHAPTER_THEMES[chapter - 1];
    const { mult, moveDelta, tier } = getChapterCurve(pos);
    const size = getBoardSize(chapter, pos);
    const totalCells = size * size;
    const fruitKinds = id <= 15 ? 4 : id <= 120 ? 5 : 6;

    // 极温和的跨篇章成长（每篇 +0.65%，第 20 篇 ≈ +12.4%，外推第 34 篇/L1000 ≈ +21.5%）
    const chapterScale = 1 + (chapter - 1) * 0.0065;
    const rawGoal = (14.5 + (size - 6) * 4.8) * mult * chapterScale;
    const goalPrimary = Math.round(rawGoal);

    // 步数公式：对 9×9 / 10×10 棋盘额外补偿步数，避免大棋盘双灾害失衡
    const sizeBonus = size >= 9 ? (size - 6) * 3.1 : (size - 6) * 2.5;
    const moves = Math.max(
      20,
      Math.min(44, Math.round(24.5 + sizeBonus + moveDelta + (tier === 'boss' ? 2 : 0)))
    );

    const hazards = [];
    if (theme.primary !== 'none' && !(chapter === 1 && pos <= 5)) {
      if (theme.primary === 'wind') {
        hazards.push({
          type: 'wind',
          intervalTurns: tier === 'boss' ? 2 : tier === 'elite' || tier === 'hard' ? 3 : 4,
          shiftCells: tier === 'boss' ? 2 : 1,
        });
      } else {
        const tierBonus = tier === 'boss' ? 4 : tier === 'elite' ? 2 : tier === 'hard' ? 1 : 0;
        const initCount = clampHazardCount(
          theme.primary,
          Math.round((2 + chapter * 0.25 + tierBonus) * (size / 8)),
          totalCells
        );
        const capCount = Math.floor(totalCells * HAZARD_CAP[theme.primary]);
        hazards.push({
          type: theme.primary,
          hp: (theme.primary === 'frost' || theme.primary === 'stone' || theme.primary === 'cloud') && (tier === 'elite' || tier === 'boss') ? 2 : 1,
          initialCount: initCount,
          maxCount: capCount,
          spreadPerTurn: theme.primary === 'water_big' ? 2 : (theme.primary === 'water_small' || theme.primary === 'vine' || theme.primary === 'drought') ? 1 : 0,
        });
      }
    }

    if (theme.secondary && pos >= 6 && tier !== 'easy') {
      if (theme.secondary === 'wind') {
        hazards.push({
          type: 'wind',
          intervalTurns: tier === 'boss' ? 3 : 4,
          shiftCells: 1,
        });
      } else {
        const secRaw = Math.round((1 + (tier === 'boss' ? 3 : tier === 'elite' ? 2 : 1)) * (size / 8));
        const secInit = clampHazardCount(theme.secondary, secRaw, totalCells);
        const secCap = Math.min(
          Math.floor(totalCells * HAZARD_CAP[theme.secondary]),
          Math.floor(totalCells * 0.18)
        );
        hazards.push({
          type: theme.secondary,
          hp: 1,
          initialCount: Math.min(secInit, secCap),
          maxCount: secCap,
          spreadPerTurn: theme.secondary === 'water_big' ? 2 : (theme.secondary === 'water_small' || theme.secondary === 'vine' || theme.secondary === 'drought') ? 1 : 0,
        });
      }
    }

    const scoreStar1 = Math.round(goalPrimary * 180);
    const scoreStar2 = Math.round(goalPrimary * 260 * Math.max(1, mult * 0.96));
    const scoreStar3 = Math.round(scoreStar2 * 1.35);

    levels.push({
      id,
      chapter,
      pos,
      chapterName: theme.name,
      tier,
      rows: size,
      cols: size,
      fruitKinds,
      moves,
      goalPrimary,
      hazards,
      unlockSpecial: pos === 1 ? theme.unlockSpecial : null,
      scoreStar1,
      scoreStar2,
      scoreStar3,
      initialSpecials: [],
      boardSideMarginPx: size >= 10 ? 12 : size === 9 ? 18 : 28,
    });
  }
  return levels;
}

const levels = generateAll();

const coreDir = path.join(__dirname, '..', 'assets', 'scripts', 'core');
const outPath = fs.existsSync(coreDir)
  ? path.join(coreDir, 'levelTable600.json')
  : path.join(__dirname, 'levelTable600.json');

fs.writeFileSync(outPath, JSON.stringify(levels, null, 2), 'utf8');
console.log(`Generated ${levels.length} levels -> ${outPath}`);
