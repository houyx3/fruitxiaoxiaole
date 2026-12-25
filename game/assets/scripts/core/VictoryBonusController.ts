import { Node, Vec3, tween } from 'cc';

export type SpecialTier = 'power' | 'super' | 'mega';

export interface GridCoord {
  r: number;
  c: number;
}

export interface SpecialCellInfo extends GridCoord {
  tier: SpecialTier;
}

/**
 * 与 GameView.ts 解耦的最小宿主接口。
 * 只需把你 GameView 里的现有方法映射到这个对象，即可完整接管：
 * 1) 达标后自动加速（剩余步数点化 -> 场上特效全部引爆 -> 最终结算）
 * 2) 开局入场纯视觉特效快闪（替代冗余文字教程）
 * 3) 「随机点化 3 个 Lv3」道具（替代原提示道具，每关限 1 次）
 */
export interface VictoryBonusHost {
  getMovesLeft(): number;
  decrementMovesLeft(): void;
  addScore(delta: number): void;
  getScore(): number;
  getStarThresholds(): { star1: number; star2: number; star3: number };

  setInputLocked(locked: boolean): void;
  setBonusSpeed(multiplier: number): void;

  /** 返回当前盘面上可被点化为特效的普通水果坐标（不含冰霜/石头/锁定/已有特效） */
  getNormalConvertibleCells(): GridCoord[];
  /** 返回当前盘面上所有仍未引爆的特效水果（含玩家攒下 + 步数点化新生成的） */
  getAllSpecialCells(): SpecialCellInfo[];

  /** 把指定格子的水果设为特效并刷新视觉 */
  setCellSpecial(r: number, c: number, tier: SpecialTier): void;
  /** 播放点化时的光柱/冲击环动画 */
  playAscendFx(r: number, c: number, tier: SpecialTier): void;
  /** 触发单个特效并等待该次爆炸连锁与掉落全部静止 */
  triggerSpecialAndSettle(r: number, c: number, speedMultiplier: number): Promise<void>;

  /** 仅用于开局入场快闪演示：获取普通水果节点与播放轻量冲击环 */
  getNormalFruitNodes?(): Node[];
  spawnIntroRing?(node: Node, radius: number, hexColor: string): void;

  /** 最终弹出结算界面 */
  showVictoryPanel(finalScore: number, stars: 1 | 2 | 3): void;
  /** 等待指定秒数（建议使用 Cocos scheduleOnce 封装） */
  waitSeconds(sec: number): Promise<void>;
}

const TIER_ORDER: Record<SpecialTier, number> = {
  power: 1,
  super: 2,
  mega: 3,
};

export class VictoryBonusController {
  private running = false;
  private transform3MegaUsedThisLevel = false;
  private generation = 0;

  /** 每关开始时调用，重置单关限次状态 */
  public resetForNewLevel(): void {
    this.generation += 1;
    this.running = false;
    this.transform3MegaUsedThisLevel = false;
  }

  public isBonusRunning(): boolean {
    return this.running;
  }

  /**
   * 达标后自动加速结算主流程：
   * 1. 锁定玩家操作 & 开启 2.6× 播放倍速
   * 2. 剩余步数逐一随机点化普通水果（70% Lv1 / 25% Lv2 / 5% Lv3），每步 +300 分
   * 3. 依次引爆盘面全部特效水果（Lv1 -> Lv2 -> Lv3），直到清空且连锁静止
   * 4. 恢复倍速 1.0×，计算星级并弹出胜利结算面板
   */
  public async runVictoryBonusSequence(host: VictoryBonusHost): Promise<void> {
    if (this.running) return;
    this.running = true;

    const BONUS_SPEED = 2.6;
    const MOVE_BONUS_SCORE = 300;
    const MAX_DETONATIONS = 120; // 安全上限，防止异常死循环

    try {
      host.setInputLocked(true);
      host.setBonusSpeed(BONUS_SPEED);

      // Step 1: 剩余步数随机点化为特效水果
      while (host.getMovesLeft() > 0) {
        host.decrementMovesLeft();
        const pool = host.getNormalConvertibleCells();
        if (pool.length > 0) {
          const pick = pool[Math.floor(Math.random() * pool.length)];
          const roll = Math.random();
          const tier: SpecialTier = roll < 0.70 ? 'power' : roll < 0.95 ? 'super' : 'mega';
          host.setCellSpecial(pick.r, pick.c, tier);
          host.playAscendFx(pick.r, pick.c, tier);
        }
        host.addScore(MOVE_BONUS_SCORE);
        await host.waitSeconds(0.085);
      }

      // Step 2: 引爆盘面所有残留特效，直到没有任何特效水果
      let count = 0;
      while (count < MAX_DETONATIONS) {
        const specials = host.getAllSpecialCells();
        if (specials.length === 0) break;

        specials.sort((a, b) => TIER_ORDER[a.tier] - TIER_ORDER[b.tier]);
        const target = specials[0];
        await host.triggerSpecialAndSettle(target.r, target.c, BONUS_SPEED);
        count++;
      }

      // Step 3: 全部用完后恢复倍速并结算星级
      host.setBonusSpeed(1.0);
      const finalScore = host.getScore();
      const { star2, star3 } = host.getStarThresholds();
      const stars: 1 | 2 | 3 = finalScore >= star3 ? 3 : finalScore >= star2 ? 2 : 1;
      host.showVictoryPanel(finalScore, stars);
    } finally {
      host.setBonusSpeed(1.0);
      this.running = false;
    }
  }

  /**
   * 替代原底部「提示道具」：每关限用 1 次，随机点化最多 3 个普通水果直接变成 Lv3 ('mega')
   * 返回 true 表示成功释放，false 表示本关已用过或盘面无可用普通水果
   */
  public triggerTransformThreeMega(host: VictoryBonusHost): boolean {
    if (this.running || this.transform3MegaUsedThisLevel) return false;
    const pool = host.getNormalConvertibleCells();
    if (pool.length === 0) return false;

    this.transform3MegaUsedThisLevel = true;

    // Fisher-Yates 洗牌取前 3 个
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const targets = pool.slice(0, Math.min(3, pool.length));
    const gen = this.generation;

    targets.forEach((cell, idx) => {
      void host.waitSeconds(idx * 0.08).then(() => {
        if (gen !== this.generation) return;
        host.setCellSpecial(cell.r, cell.c, 'mega');
        host.playAscendFx(cell.r, cell.c, 'mega');
      });
    });
    return true;
  }

  /**
   * 开局入场纯视觉特效快闪演示（取代冗长文字教程，不改动真实棋盘数据、不耗步数）
   */
  public playIntroSpecialShowcase(host: VictoryBonusHost): void {
    const nodes = host.getNormalFruitNodes ? host.getNormalFruitNodes() : [];
    if (nodes.length < 3) return;

    const pool = nodes.slice();
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const shuffled = pool.slice(0, 3);
    const colors = ['#FFE066', '#66E3FF', '#FF66C4']; // Lv1 / Lv2 / Lv3
    const gen = this.generation;

    shuffled.forEach((node, idx) => {
      void host.waitSeconds(idx * 0.16).then(() => {
        if (gen !== this.generation || !node || !node.isValid) return;
        tween(node)
          .to(0.11, { scale: new Vec3(1.18, 1.18, 1) }, { easing: 'backOut' })
          .to(0.13, { scale: new Vec3(1, 1, 1) })
          .start();
        if (host.spawnIntroRing) {
          host.spawnIntroRing(node, 46 + idx * 18, colors[idx]);
        }
      });
    });
  }
}
