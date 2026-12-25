import { LevelConfig, GuideStep, HazardType, PlayFruit, GoalDef, FruitType } from './types';
import { decodeGrid, BOARDS_DATA } from './boardsData';
import { LEVEL_TABLE } from './levelTableData';

export const MAX_LEVEL = 500;

/**
 * Target first-pass curve:
 * - 1–50: 95%
 * - 51–250: drops 2% every 20 levels (51–70: 93%, 71–90: 91%, ..., 231–250: 75%)
 * - 251–500: stays at 75%
 */
export function targetWinRateForLevel(id: number): number {
  if (id <= 50) return 0.95;
  if (id <= 250) {
    const drops = 1 + Math.floor((id - 51) / 20);
    return Math.max(0.75, Number((0.95 - 0.02 * drops).toFixed(2)));
  }
  return 0.75;
}

/** Fruit pool unlock schedule: 1–10 only 3 fruits; 11 unlocks starfruit; 20 unlocks cherry. */
export function fruitPoolForLevel(id: number): PlayFruit[] {
  if (id <= 10) return ['watermelon', 'banana', 'apple'];
  if (id <= 19) return ['watermelon', 'banana', 'apple', 'starfruit'];
  return ['watermelon', 'banana', 'apple', 'starfruit', 'cherry'];
}

export interface HazardChapterInfo {
  hazard: HazardType;
  interval: number;
  power: number;
  chapterName: string;
  hazardDesc: string;
  iconKey: string;
}

const CHAPTER_META: Record<HazardType, { title: string; desc: string; icon: string }> = {
  none: { title: '风和日丽', desc: '微风和煦的丰收季，安心收集水果。第 11 关解锁杨桃，第 20 关解锁车厘子。', icon: 'star_gold' },
  typhoon: { title: '台风来袭', desc: '周期性刮强台风，吹动整行水果循环平移！风吹成的连线会免费连锁消除。', icon: 'prop_shuffle' },
  rain: { title: '暴雨洪汛', desc: '周期性暴雨制造积水格！在积水格上消除水果即可排干积水，完成排干目标。', icon: 'juice' },
  hail: { title: '冰雹寒潮', desc: '冰雹周期性冻住水果！被冻水果不能交换，只能靠 3 个同色连线或果力/锤子解冻。', icon: 'gem' },
  lightning: { title: '雷暴落雷', desc: '棋盘出现闪电预警格！提前把上面的水果换走躲开，否则会被雷劈掉且不计入目标收集。', icon: 'star_ray' },
};

export function hazardChapterForLevel(id: number): HazardChapterInfo {
  const chapterIdx = Math.floor((id - 1) / 20); // 0-based 20-level block
  const stage = (id - 1) % 20; // 0..19 within chapter
  let hazard: HazardType;
  let chapterNum = chapterIdx + 1;
  if (chapterIdx === 0) hazard = 'none';
  else if (chapterIdx === 1) hazard = 'typhoon';
  else if (chapterIdx === 2) hazard = 'rain';
  else if (chapterIdx === 3) hazard = 'hail';
  else if (chapterIdx === 4) hazard = 'lightning';
  else {
    const rotation: HazardType[] = ['typhoon', 'rain', 'hail', 'lightning'];
    hazard = rotation[(chapterIdx - 1) % rotation.length];
  }
  const meta = CHAPTER_META[hazard];
  let interval = hazard === 'none' ? 4 : stage < 10 ? 4 : 3;
  if (id > 100) interval = id < 220 ? 3 : 2;
  const power = id <= 20 ? 1 : Math.min(4, 1 + Math.floor(stage / 8) + Math.floor(Math.max(0, chapterIdx - 1) / 3));
  return {
    hazard,
    interval,
    power,
    chapterName: `第 ${chapterNum} 章 · ${meta.title}`,
    hazardDesc: meta.desc,
    iconKey: meta.icon,
  };
}

const FRUIT_IDS: FruitType[] = ['watermelon', 'banana', 'apple', 'starfruit', 'cherry', 'lemon'];
const CODE_TO_FRUIT: (PlayFruit | 'water' | 'rock' | 'vine')[] = ['watermelon', 'banana', 'apple', 'starfruit', 'cherry', 'water', 'rock', 'vine', 'lemon'];

function encodeKind(f: PlayFruit | 'water' | 'rock' | 'vine'): number {
  if (f === 'water') return 5;
  if (f === 'rock') return 6;
  if (f === 'vine') return 7;
  if (f === 'lemon') return 8;
  return FRUIT_IDS.indexOf(f);
}

/** Decode one row from LEVEL_TABLE: [moves, kind1, count1, kind2, count2, star2, star3]. */
export function decodeLevelRow(row: number[]): { moves: number; goals: GoalDef[]; star2: number; star3: number } {
  const goals: GoalDef[] = [];
  if (row[1] >= 0 && row[2] > 0) goals.push({ fruit: CODE_TO_FRUIT[row[1]] || 'watermelon', count: row[2] });
  if (row[3] >= 0 && row[4] > 0) goals.push({ fruit: CODE_TO_FRUIT[row[3]] || 'watermelon', count: row[4] });
  return { moves: row[0], goals, star2: row[5], star3: row[6] };
}

const LEVEL_NAMES_EARLY = ['第一口甜', '弯弯月牙', '红苹竖斩', '苹果红了', '果园微风', '三重奏', '蕉香满园', '鲜果连击', '丰收序曲', '十关小成'];
const POOL_NAMES: Record<string, string> = {
  typhoon: '狂风果园',
  rain: '雨落青田',
  hail: '冰晶果林',
  lightning: '雷鸣星野',
};

function defaultParamsForLevel(id: number, pool: PlayFruit[], hz: HazardChapterInfo, goals: GoalDef[]): { moves: number; goals: GoalDef[]; star2: number; star3: number } {
  // Initial formula guess (overridden by Bot-calibrated LEVEL_TABLE once generated).
  const target = targetWinRateForLevel(id);
  const diffMul = 1 + (0.95 - target) * 2.2; // higher goal counts as target win rate drops
  const moves = id <= 3 ? 19 : Math.min(25, 17 + Math.floor(id / 35) + (hz.hazard !== 'none' ? 1 : 0));
  const outGoals: GoalDef[] = goals.map((g) => ({ fruit: g.fruit, count: Math.max(8, Math.round(g.count * diffMul)) }));
  const approxScore = moves * 420;
  return { moves, goals: outGoals, star2: Math.round(approxScore * 0.55 / 50) * 50, star3: Math.round(approxScore * 0.72 / 50) * 50 };
}

function makeGoalsForLevel(id: number, pool: PlayFruit[], hz: HazardChapterInfo): { goals: GoalDef[]; starFruit: PlayFruit } {
  if (id === 1) return { goals: [{ fruit: 'watermelon', count: 42 }], starFruit: 'watermelon' };
  if (id === 2) return { goals: [{ fruit: 'banana', count: 44 }], starFruit: 'banana' };
  if (id === 3) return { goals: [{ fruit: 'apple', count: 44 }], starFruit: 'apple' };
  if (id === 11) return { goals: [{ fruit: 'starfruit', count: 42 }, { fruit: 'apple', count: 30 }], starFruit: 'starfruit' };
  if (id === 20) return { goals: [{ fruit: 'cherry', count: 36 }, { fruit: 'banana', count: 34 }], starFruit: 'cherry' };

  if (hz.hazard === 'rain') {
    const f = pool[(id * 7) % pool.length];
    return { goals: [{ fruit: f, count: 34 }, { fruit: 'water', count: 14 }], starFruit: f };
  }
  if (id % 2 === 0) {
    const f1 = pool[(id * 3) % pool.length];
    const f2 = pool[(id * 3 + 1) % pool.length];
    return { goals: [{ fruit: f1, count: 32 }, { fruit: f2, count: 28 }], starFruit: f1 };
  }
  const f1 = pool[(id * 5 + 1) % pool.length];
  return { goals: [{ fruit: f1, count: 48 }], starFruit: f1 };
}

const configCache = new Map<number, LevelConfig>();

export function getLevelConfig(id: number): LevelConfig {
  const cid = Math.max(1, Math.min(MAX_LEVEL, Math.round(id)));
  const cached = configCache.get(cid);
  if (cached) return cached;

  const pool = fruitPoolForLevel(cid);
  const hz = hazardChapterForLevel(cid);
  let rows = 8;
  if (cid === 6) rows = 6;
  else if (cid % 10 === 5 && cid > 10) rows = 10;
  else if (cid <= 20) rows = 7;
  const cols = rows;

  let initialObstacles: import('./types').ObstacleType[][] | undefined = undefined;
  if (rows === 10 || (rows === 8 && cid > 20 && cid % 3 === 0)) {
    initialObstacles = Array.from({ length: rows }, () => Array<import('./types').ObstacleType>(cols).fill('none'));
    initialObstacles[1][1] = 'rock'; initialObstacles[1][cols - 2] = 'rock';
    initialObstacles[rows - 2][1] = 'rock'; initialObstacles[rows - 2][cols - 2] = 'rock';
    initialObstacles[2][2] = 'vine'; initialObstacles[2][cols - 3] = 'vine';
    initialObstacles[rows - 3][2] = 'vine'; initialObstacles[rows - 3][cols - 3] = 'vine';
  }
  const gInfo = makeGoalsForLevel(cid, pool, hz);
  const base = defaultParamsForLevel(cid, pool, hz, gInfo.goals);
  const row = LEVEL_TABLE[cid - 1];
  const calibrated = row && row.length >= 7 ? decodeLevelRow(row) : null;

  const isTutorial = cid <= 3;
  const initialGrid = isTutorial && BOARDS_DATA[cid] ? decodeGrid(BOARDS_DATA[cid].grid) : [];
  const starFruit: PlayFruit = gInfo.starFruit;
  const hzTitle = hz.hazard === 'none' ? '' : hz.chapterName.split(' · ')[1];

  let name = cid <= 10 ? LEVEL_NAMES_EARLY[cid - 1] : cid === 11 ? '杨桃初现' : cid === 20 ? '车厘子派对' : POOL_NAMES[hz.hazard] || '果力进阶';
  if (!isTutorial && cid !== 11 && cid !== 20) {
    name = `${name} · ${cid}`;
  }

  const cfg: LevelConfig = {
    id: cid,
    name,
    rows,
    cols,
    fruits: pool.slice(),
    moves: calibrated ? calibrated.moves : base.moves,
    goals: calibrated ? calibrated.goals : base.goals,
    star2: calibrated ? calibrated.star2 : base.star2,
    star3: calibrated ? calibrated.star3 : base.star3,
    initialSpecials: undefined,
    tip: hz.hazard === 'none'
      ? cid <= 10 ? '本关只有西瓜、香蕉、苹果，四消出棋子、3 个连线才引爆！' : hz.chapterName + ' · 收集目标水果过关！'
      : `${hzTitle}：${hz.hazardDesc}`,
    powerIntro: (() => {
      if (starFruit === 'cherry') {
        return { fruit: 'cherry' as PlayFruit, title: '车厘子双响炮', line1: '1级2×2 ｜ 2级3×3 ｜ 3级5×5（炸两次）', line2: '两颗错位连环爆，清场超猛！' };
      }
      if (starFruit === 'lemon') {
        return { fruit: 'lemon' as PlayFruit, title: '柠檬烈阳闪', line1: '1级十字5格 ｜ 2级十字行列 ｜ 3级全屏耀斑清屏', line2: '两波耀斑毁天灭地，全屏消光！' };
      }
      const map = {
        watermelon: { title: '西瓜爆破', l1: '1级3×3 ｜ 2级4×4 ｜ 3级6×6' },
        banana: { title: '香蕉横扫', l1: '1级3行 ｜ 2级4行 ｜ 3级6行（横排）' },
        apple: { title: '苹果竖斩', l1: '1级3列 ｜ 2级4列 ｜ 3级6列（竖列）' },
        starfruit: { title: '杨桃星芒', l1: '1级4×4X ｜ 2级6×6X ｜ 3级全屏X' },
      } as Record<string, { title: string; l1: string }>;
      const m = map[starFruit] || map.watermelon;
      return { fruit: starFruit, title: m.title, line1: m.l1, line2: '直线 5 连出 3 级 · L/T 形出 2 级' };
    })(),
    initialGrid,
    spawnSeed: 202600 + cid * 37,
    goalSpawnBoost: cid <= 20 ? 1.05 : 1.08,
    hazard: hz.hazard,
    hazardInterval: hz.interval,
    hazardPower: hz.power,
    chapterName: hz.chapterName,
    hazardDesc: hz.hazardDesc,
    initialObstacles,
    unlockFruit: cid === 11 ? 'starfruit' : cid === 20 ? 'cherry' : undefined,
  };

  configCache.set(cid, cfg);
  return cfg;
}

export function getLevelById(id: number): LevelConfig | undefined {
  if (id < 1 || id > MAX_LEVEL) return undefined;
  return getLevelConfig(id);
}

export const LEVELS: LevelConfig[] = Array.from({ length: 20 }, (_, i) => getLevelConfig(i + 1));

export function buildGuideSteps(levelId: number): GuideStep[] {
  if (levelId > 3) return [];
  const d = BOARDS_DATA[levelId];
  if (levelId === 1) {
    const target = getLevelConfig(1).goals[0].count;
    return [
      {
        kind: 'dialog', mascot: 'watermelon', title: '欢迎来到阳光果园！',
        text: `我是西瓜队长！前 10 关只有西瓜、香蕉、苹果三种水果。\n这一关收集 ${target} 个西瓜，先跟着小手连成 3 个消除吧！`, button: '知道啦，试试！',
      },
      {
        kind: 'swap', mascot: 'watermelon', text: '交换发光两格，连成 3 个西瓜消除它们！',
        a: d.introSwap!.a, b: d.introSwap!.b, expectFruit: 'watermelon', expectMinGroup: 3, expectExactGroup: 3,
      },
      {
        kind: 'dialog', mascot: 'watermelon', title: '四消会留下「果力棋子」！',
        text: '4 个西瓜连成线会留下一颗发光的「1 级西瓜果力棋子」，\n连续直线 5 个更会直接做出 3 级大棋子！', button: '变出果力棋子',
      },
      {
        kind: 'swap', mascot: 'watermelon', text: '交换发光两格，凑出 4 个西瓜留下果力棋子！',
        a: d.createSwap.a, b: d.createSwap.b, expectFruit: 'watermelon', expectMinGroup: 4, expectExactGroup: 4, expectSpecialSpawn: 'watermelon',
      },
      {
        kind: 'dialog', mascot: 'watermelon', title: '三个及以上合成才引爆！',
        text: '果力棋子要凑成 3 个以上同色连线才释放果力！\n把它和普通西瓜凑成 3 个，看 3×3 西瓜爆破！', button: '学会引爆了！',
      },
      {
        kind: 'swap', mascot: 'watermelon', text: '交换发光两格，让果力棋子凑成 3 个西瓜连线！',
        a: d.triggerSwap.a, b: d.triggerSwap.b, expectFruit: 'watermelon', expectSpecialTrigger: 'match',
      },
      { kind: 'free', mascot: 'watermelon', text: '' },
    ];
  }
  if (levelId === 2) {
    return [
      {
        kind: 'dialog', mascot: 'banana', title: '香蕉横扫横排！',
        text: '香蕉果力棋子触发时会横扫横排！1 级扫 3 行，2 级扫 4 行，3 级扫 6 行！', button: '造香蕉棋子',
      },
      {
        kind: 'swap', mascot: 'banana', text: '交换发光两格，凑出 4 个香蕉生成香蕉果力棋子！',
        a: d.createSwap.a, b: d.createSwap.b, expectFruit: 'banana', expectMinGroup: 4, expectExactGroup: 4, expectSpecialSpawn: 'banana',
      },
      {
        kind: 'dialog', mascot: 'banana', title: '三个连线，横扫 3 行！',
        text: '把香蕉果力棋子和普通香蕉凑成 3 个连线，一口气扫平 3 行横排！', button: '横扫横排！',
      },
      {
        kind: 'swap', mascot: 'banana', text: '交换发光两格，让香蕉果力棋子凑成 3 个连线！',
        a: d.triggerSwap.a, b: d.triggerSwap.b, expectFruit: 'banana', expectSpecialTrigger: 'match',
      },
      { kind: 'free', mascot: 'banana', text: '' },
    ];
  }
  return [
    {
      kind: 'dialog', mascot: 'apple', title: '红苹果竖斩登场！',
      text: '第 3 关认识苹果果力！苹果果力棋子触发时会竖着竖劈一整列！\n1 级劈 3 列、2 级劈 4 列、3 级劈 6 列！', button: '造苹果棋子',
    },
    {
      kind: 'swap', mascot: 'apple', text: '交换发光两格，凑出 4 个苹果生成苹果果力棋子！',
      a: d.createSwap.a, b: d.createSwap.b, expectFruit: 'apple', expectMinGroup: 4, expectExactGroup: 4, expectSpecialSpawn: 'apple',
    },
    {
      kind: 'dialog', mascot: 'apple', title: '三个连线，竖劈 3 列！',
      text: '把苹果果力棋子放进 3 个苹果连线里消除，看它竖劈 3 列！\n第 11 关会解锁杨桃，第 20 关解锁车厘子哦！', button: '竖劈竖列！',
    },
    {
      kind: 'swap', mascot: 'apple', text: '交换发光两格，让苹果果力棋子凑成 3 个连线！',
      a: d.triggerSwap.a, b: d.triggerSwap.b, expectFruit: 'apple', expectSpecialTrigger: 'match',
    },
    { kind: 'free', mascot: 'apple', text: '' },
  ];
}

export const SHOWCASE_MAX_LEVEL = 1000;

export interface ShowcaseHazardSpec {
  type: import('./hazardSystem').HazardType;
  label: string;
  hp: number;
  initialCount: number;
  maxCount: number;
  spreadPerTurn: number;
}

export interface ShowcaseLevelInput {
  id: number;
  chapter: number;
  pos: number;
  chapterName: string;
  rows: number;
  cols: number;
  fruitKinds?: number;
  moves: number;
  goalPrimary: number;
  isGuideLevel: boolean;
  newHazard: string | null;
  newHazardLabel: string | null;
  guideText: string | null;
  hazards?: ShowcaseHazardSpec[];
  scoreStar1?: number;
  scoreStar2?: number;
  scoreStar3?: number;
}

/** 将 levelShowcase1000.json 的条目转换为可直接运行的 LevelConfig（含 15 种统一障碍摆放） */
export function getShowcaseLevelConfig(entry: ShowcaseLevelInput): LevelConfig {
  const allFruits: PlayFruit[] = ['watermelon', 'banana', 'apple', 'starfruit', 'cherry', 'lemon'];
  const fk = Math.max(3, Math.min(allFruits.length, entry.fruitKinds ?? (entry.chapter <= 1 ? 4 : 5)));
  const pool = allFruits.slice(0, fk);
  const goalFruit = pool[(entry.id * 3) % pool.length];
  const star2 = entry.scoreStar2 ?? Math.max(2000, entry.goalPrimary * 210);
  const star3 = entry.scoreStar3 ?? Math.max(3200, Math.round(star2 * 1.35));

  const unifiedHazards: import('./hazardSystem').HazardCellState[] = [];
  let windConfig: import('./hazardSystem').WindEventConfig | undefined = undefined;
  const occupied = new Set<string>();
  let seed = 90000 + entry.id * 131;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (const spec of entry.hazards || []) {
    if (spec.type === 'wind') {
      windConfig = {
        intervalTurns: 4,
        shiftCells: 1,
        countdown: 3,
        nextAxis: 'row',
        nextIndex: Math.floor(entry.rows / 2),
        nextDir: 1,
      };
      continue;
    }
    const targetCount = Math.min(spec.initialCount || 0, Math.floor(entry.rows * entry.cols * 0.25));
    let placed = 0;
    for (let attempt = 0; attempt < 200 && placed < targetCount; attempt++) {
      const r = Math.floor(nextRand() * entry.rows);
      const c = Math.floor(nextRand() * entry.cols);
      const key = `${r},${c}`;
      if (occupied.has(key)) continue;
      occupied.add(key);
      unifiedHazards.push({
        r,
        c,
        type: spec.type,
        hp: spec.hp || 1,
        idleTurns: 0,
        countdown: spec.type === 'timer_bomb_fruit' ? 10 : undefined,
      });
      placed++;
    }
  }

  return {
    id: entry.id,
    name: `第 ${entry.chapter} 篇 · ${entry.chapterName} (${entry.id})`,
    rows: entry.rows,
    cols: entry.cols,
    fruits: pool,
    moves: entry.moves,
    goals: [{ fruit: goalFruit, count: entry.goalPrimary }],
    star2,
    star3,
    initialSpecials: undefined,
    tip: entry.isGuideLevel && entry.guideText
      ? `新困难「${entry.newHazardLabel || ''}」：${entry.guideText}`
      : `第 ${entry.chapter} 篇 · ${entry.chapterName}（${entry.rows}×${entry.cols}）`,
    powerIntro: {
      fruit: goalFruit,
      title: entry.chapterName,
      line1: '4 消生成 Lv1 · L/T 形 Lv2 · 直线 5 连 Lv3',
      line2: '达标后自动 2.6× 加速引爆结算',
    },
    initialGrid: [],
    spawnSeed: 302600 + entry.id * 41,
    goalSpawnBoost: 1.08,
    hazard: 'none',
    chapterName: `第 ${entry.chapter} 篇 · ${entry.chapterName}`,
    unifiedHazards,
    windConfig,
    isGuideLevel: entry.isGuideLevel,
    newHazard: entry.newHazard,
    newHazardLabel: entry.newHazardLabel,
    guideText: entry.guideText,
  };
}
