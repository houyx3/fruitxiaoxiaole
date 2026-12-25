/**
 * 《果力全开》统一回合自然灾害结算模块（无引擎依赖，可直接放入 core/hazardSystem.ts）
 *
 * 严格结算顺序：
 * 1. 消除与连锁掉落（记录 clearedHazardTypes）
 * 2. 若已达标 -> 跳过本模块，进入「达标自动加速结算」
 * 3. 计时类（爆浆计时果倒计时 -1，归零触发失败警告）
 * 4. 蔓延类（水灾/旱灾/藤蔓）——本回合清过同类则冻结不蔓延；受硬上限 & DDA 保护
 * 5. 反重力上浮类（气泡漂流）——未达顶行时上浮 1 格，抵达 r===0 自动收集
 * 6. 位移类（风吹）——提前 1 回合预览，归零触发循环平移并允许免费连消
 *
 * 已并入全部 3 批经典机制：
 * - 第一批：jam（果酱底砖）、firefly_jar（萤火虫玻璃罐）
 * - 第二批：bubble_float（气泡漂流）、sleepy_monster（沉睡果怪）
 * - 第三批：wood_crate（木头果箱）、timer_bomb_fruit（爆浆计时果）
 */

export type HazardType =
  | 'frost'
  | 'stone'
  | 'water_small'
  | 'water_big'
  | 'cloud'
  | 'drought'
  | 'wind'
  | 'vine'
  | 'honey'
  | 'jam'
  | 'firefly_jar'
  | 'bubble_float'
  | 'sleepy_monster'
  | 'wood_crate'
  | 'timer_bomb_fruit';

export interface HazardCellState {
  r: number;
  c: number;
  type: HazardType;
  hp: number;
  /** 仅旱灾使用：连续未被清理的回合数 */
  idleTurns?: number;
  /** 仅爆浆计时果使用：剩余倒计时步数（建议初始 >= 8） */
  countdown?: number;
}

export interface WindEventConfig {
  intervalTurns: number;
  shiftCells: number;
  countdown: number;
  nextAxis: 'row' | 'col';
  nextIndex: number;
  nextDir: 1 | -1;
}

export interface HazardTurnContext {
  rows: number;
  cols: number;
  isSpreadCandidate: (r: number, c: number) => boolean;
  hazards: HazardCellState[];
  clearedHazardTypes: Set<HazardType>;
  maxCounts: Partial<Record<HazardType, number>>;
  consecutiveFails: number;
  wind?: WindEventConfig;
  turnNumber: number;
  rng?: () => number;
}

export interface HazardTurnResult {
  spawned: HazardCellState[];
  floatedBubbles: Array<{ fromR: number; toR: number; c: number; collected: boolean }>;
  expiredBombs: HazardCellState[];
  warningBombs: HazardCellState[];
  windTriggered: { axis: 'row' | 'col'; index: number; shift: number } | null;
  windWarning: { axis: 'row' | 'col'; index: number; dir: 1 | -1 } | null;
}

const ORTHO_DIRS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;

export const HAZARD_SCORE: Record<HazardType, number> = {
  frost: 120,
  stone: 180,
  water_small: 150,
  water_big: 200,
  cloud: 140,
  drought: 130,
  wind: 0,
  vine: 160,
  honey: 170,
  jam: 140,
  firefly_jar: 260,
  bubble_float: 300,
  sleepy_monster: 600,
  wood_crate: 150,
  timer_bomb_fruit: 500,
};

/** 爆浆计时果在倒计时归零前成功消除时的额外奖励：果力充能罐 +25% */
export const TIMER_BOMB_JUICE_BONUS = 0.25;

/** 判定某障碍是否允许与遮挡类同格叠加（防止水灾+乌云导致玩家完全看不清） */
export function canStackHazard(existing: HazardType, incoming: HazardType): boolean {
  const isOccluder = (t: HazardType) => t === 'cloud';
  const isSpreader = (t: HazardType) => t === 'water_small' || t === 'water_big' || t === 'vine';
  if ((isOccluder(existing) && isSpreader(incoming)) || (isSpreader(existing) && isOccluder(incoming))) {
    return false;
  }
  return existing !== incoming;
}

/** 邻消或特效击中「萤火虫玻璃罐」：hp 从 3 递减至 0 时返回前 3 个高优先级障碍目标 */
export function hitFireflyJar(
  jar: HazardCellState,
  allHazards: HazardCellState[],
  fireflyCount = 3
): HazardCellState[] {
  if (jar.type !== 'firefly_jar' || jar.hp <= 0) return [];
  jar.hp -= 1;
  if (jar.hp > 0) return [];

  const priorityScore = (h: HazardCellState): number => {
    if (h.type === 'timer_bomb_fruit') return 100 - (h.countdown ?? 9);
    if (h.type === 'water_big') return 50 + h.hp;
    if (h.type === 'water_small' || h.type === 'vine') return 40 + h.hp;
    if (h.type === 'stone' || h.type === 'frost' || h.type === 'honey' || h.type === 'wood_crate') return 30 + h.hp;
    if (h.type === 'jam' || h.type === 'cloud' || h.type === 'drought') return 20 + h.hp;
    return 0;
  };

  return allHazards
    .filter(
      (h) =>
        h !== jar &&
        h.hp > 0 &&
        h.type !== 'firefly_jar' &&
        h.type !== 'sleepy_monster' &&
        h.type !== 'wind'
    )
    .sort((a, b) => priorityScore(b) - priorityScore(a))
    .slice(0, fireflyCount);
}

/** 邻消或特效击中「沉睡果怪」：hp（默认 2）归零时全屏震击各扣障碍 1 层 */
export function triggerSleepyMonsterStomp(
  monster: HazardCellState,
  allHazards: HazardCellState[]
): HazardCellState[] {
  if (monster.type !== 'sleepy_monster' || monster.hp <= 0) return [];
  monster.hp -= 1;
  if (monster.hp > 0) return [];

  const affected: HazardCellState[] = [];
  for (const h of allHazards) {
    if (h === monster || h.hp <= 0) continue;
    if (h.type === 'wind' || h.type === 'bubble_float' || h.type === 'sleepy_monster') continue;
    h.hp = Math.max(0, h.hp - 1);
    affected.push(h);
  }
  return affected;
}

/** 回合末推进「爆浆计时果」倒计时（<=2 返回警告列表，<=0 返回爆炸失败列表） */
export function stepTimerBombFruits(
  hazards: HazardCellState[]
): { expiredBombs: HazardCellState[]; warningBombs: HazardCellState[] } {
  const expiredBombs: HazardCellState[] = [];
  const warningBombs: HazardCellState[] = [];

  for (const h of hazards) {
    if (h.type !== 'timer_bomb_fruit' || h.hp <= 0) continue;
    const next = (h.countdown ?? 8) - 1;
    h.countdown = next;
    if (next <= 0) {
      expiredBombs.push(h);
    } else if (next <= 2) {
      warningBombs.push(h);
    }
  }
  return { expiredBombs, warningBombs };
}

/** 回合末执行「气泡漂流」反重力上浮 1 格；抵达 r === 0 自动标记为 collected */
export function stepFloatingBubbles(
  hazards: HazardCellState[],
  isBlocked: (r: number, c: number) => boolean
): Array<{ fromR: number; toR: number; c: number; collected: boolean }> {
  const results: Array<{ fromR: number; toR: number; c: number; collected: boolean }> = [];
  const bubbles = hazards
    .filter((h) => h.type === 'bubble_float' && h.hp > 0)
    .sort((a, b) => a.r - b.r);

  for (const b of bubbles) {
    const fromR = b.r;
    if (b.r === 0) {
      b.hp = 0;
      results.push({ fromR, toR: -1, c: b.c, collected: true });
      continue;
    }
    const targetR = b.r - 1;
    if (!isBlocked(targetR, b.c)) {
      b.r = targetR;
      const collected = targetR === 0;
      if (collected) b.hp = 0;
      results.push({ fromR, toR: targetR, c: b.c, collected });
    }
  }
  return results;
}

/** 回合末统一灾害行动入口（仅在关卡尚未达标时调用） */
export function resolveEndOfTurnHazards(ctx: HazardTurnContext): HazardTurnResult {
  const rng = ctx.rng ?? Math.random;
  const spawned: HazardCellState[] = [];
  const occupied = new Set<string>(ctx.hazards.filter((h) => h.hp > 0).map((h) => `${h.r},${h.c}`));

  // 1) 爆浆计时果倒计时推进
  const { expiredBombs, warningBombs } = stepTimerBombFruits(ctx.hazards);

  // 2) 蔓延类障碍（DDA 连败 >=3 次时偶数回合暂停蔓延）
  const pityFreezeSpread = ctx.consecutiveFails >= 3 && ctx.turnNumber % 2 === 0;

  if (!pityFreezeSpread) {
    const spreadTypes: Array<{ type: HazardType; countPerTurn: number; needIdleTurns: number }> = [
      { type: 'water_small', countPerTurn: 1, needIdleTurns: 0 },
      { type: 'water_big', countPerTurn: 2, needIdleTurns: 0 },
      { type: 'vine', countPerTurn: 1, needIdleTurns: 0 },
      { type: 'drought', countPerTurn: 1, needIdleTurns: 2 },
    ];

    for (const cfg of spreadTypes) {
      const sources = ctx.hazards.filter((h) => h.type === cfg.type && h.hp > 0);
      if (sources.length === 0) continue;

      if (ctx.clearedHazardTypes.has(cfg.type)) {
        for (const s of sources) s.idleTurns = 0;
        continue;
      }

      if (cfg.needIdleTurns > 0) {
        let ready = false;
        for (const s of sources) {
          s.idleTurns = (s.idleTurns ?? 0) + 1;
          if (s.idleTurns >= cfg.needIdleTurns) ready = true;
        }
        if (!ready) continue;
      }

      const maxCap = ctx.maxCounts[cfg.type] ?? Math.floor(ctx.rows * ctx.cols * 0.30);
      let currentCount = sources.length;
      if (currentCount >= maxCap) continue;

      const candidates: Array<{ r: number; c: number }> = [];
      const seen = new Set<string>();
      for (const s of sources) {
        for (const [dr, dc] of ORTHO_DIRS) {
          const nr = s.r + dr;
          const nc = s.c + dc;
          if (nr < 0 || nr >= ctx.rows || nc < 0 || nc >= ctx.cols) continue;
          const key = `${nr},${nc}`;
          if (seen.has(key) || occupied.has(key)) continue;
          if (!ctx.isSpreadCandidate(nr, nc)) continue;
          seen.add(key);
          candidates.push({ r: nr, c: nc });
        }
      }

      for (let i = candidates.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
      }

      const addLimit = Math.min(cfg.countPerTurn, maxCap - currentCount, candidates.length);
      for (let i = 0; i < addLimit; i++) {
        const pick = candidates[i];
        const cell: HazardCellState = { r: pick.r, c: pick.c, type: cfg.type, hp: 1, idleTurns: 0 };
        ctx.hazards.push(cell);
        spawned.push(cell);
        occupied.add(`${pick.r},${pick.c}`);
        currentCount++;
      }

      if (cfg.needIdleTurns > 0 && addLimit > 0) {
        for (const s of sources) s.idleTurns = 0;
      }
    }
  }

  // 3) 反重力气泡漂流上浮
  const floatedBubbles = stepFloatingBubbles(ctx.hazards, (r, c) =>
    ctx.hazards.some(
      (h) =>
        h.hp > 0 &&
        h.r === r &&
        h.c === c &&
        (h.type === 'stone' || h.type === 'honey' || h.type === 'wood_crate')
    )
  );

  // 4) 风吹事件
  let windTriggered: HazardTurnResult['windTriggered'] = null;
  let windWarning: HazardTurnResult['windWarning'] = null;

  if (ctx.wind) {
    ctx.wind.countdown -= 1;
    if (ctx.wind.countdown <= 0) {
      windTriggered = {
        axis: ctx.wind.nextAxis,
        index: ctx.wind.nextIndex,
        shift: ctx.wind.shiftCells * ctx.wind.nextDir,
      };
      ctx.wind.countdown = ctx.wind.intervalTurns;
      ctx.wind.nextAxis = rng() < 0.5 ? 'row' : 'col';
      ctx.wind.nextIndex = Math.floor(
        rng() * (ctx.wind.nextAxis === 'row' ? ctx.rows : ctx.cols)
      );
      ctx.wind.nextDir = rng() < 0.5 ? 1 : -1;
    } else if (ctx.wind.countdown === 1) {
      windWarning = {
        axis: ctx.wind.nextAxis,
        index: ctx.wind.nextIndex,
        dir: ctx.wind.nextDir,
      };
    }
  }

  return { spawned, floatedBubbles, expiredBombs, warningBombs, windTriggered, windWarning };
}