/**
 * 动态难度补偿（DDA）+ 连胜奖励（来自 Gemini 商用优化方案）。
 *
 * 纯逻辑模块：不依赖 Cocos 运行时，便于单元测试；底层用 localStorage 持久化。
 * - 连续失败：小幅提高「未完成目标水果」的补位权重，帮助凑 4 连 / 5 连。
 * - 连胜阶梯奖励：
 *   - 2 连胜：开局送 1 个 Lv1 果力棋子
 *   - 3 连胜：开局送 1 个 Lv2 果力棋子
 *   - 4 连胜：开局送 1 个 Lv2 + 1 个 Lv1 果力棋子
 *   - 5+ 连胜：开局送 1 个 Lv3 + 1 个 Lv1 果力棋子
 * - 失败且只差最后一点目标时，允许一次免费 +5 步续命（由 GameView 的失败弹窗接入）。
 */
export interface PlayerProgressState {
  winStreak: number;
  consecutiveFails: Record<string, number>;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export type StarterBoosterTier = 'power' | 'ultra' | 'mega';

export interface StartBoosterReward {
  count: number;
  tiers: StarterBoosterTier[];
  label: string;
}

export class DdaAndStreakManager {
  private readonly storageKey = 'guoliquankai_dda_v1';
  private state: PlayerProgressState = { winStreak: 0, consecutiveFails: {} };
  private storage: StorageLike | null;

  constructor(storage?: StorageLike | null) {
    if (storage !== undefined) {
      this.storage = storage;
    } else {
      try {
        this.storage = (globalThis as any).localStorage || null;
      } catch (_e) {
        this.storage = null;
      }
    }
    this.load();
  }

  private load(): void {
    if (!this.storage) return;
    try {
      const raw = this.storage.getItem(this.storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          this.state = {
            winStreak: Math.max(0, Math.min(99, Number(parsed.winStreak) || 0)),
            consecutiveFails: parsed.consecutiveFails && typeof parsed.consecutiveFails === 'object' ? parsed.consecutiveFails : {},
          };
        }
      }
    } catch (_e) {
      // 忽略无痕模式、隐私模式或损坏的存储数据
    }
  }

  private save(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(this.storageKey, JSON.stringify(this.state));
    } catch (_e) {
      // ignore
    }
  }

  /** 记录通关 */
  public onLevelWin(levelId: number): void {
    this.state.winStreak = Math.min(99, this.state.winStreak + 1);
    delete this.state.consecutiveFails[String(levelId)];
    this.save();
  }

  /** 记录失败 */
  public onLevelFail(levelId: number): void {
    this.state.winStreak = 0;
    this.state.consecutiveFails[String(levelId)] = (this.state.consecutiveFails[String(levelId)] || 0) + 1;
    this.save();
  }

  /** 获取当前连胜开局奖励：阶梯升级送 Lv1 / Lv2 / Lv3 果力棋子 */
  public getStartBoosters(): StartBoosterReward {
    const s = this.state.winStreak;
    if (s >= 5) return { count: 2, tiers: ['mega', 'power'], label: `连胜${s}关 · 开局送 Lv3+Lv1 果力棋子` };
    if (s === 4) return { count: 2, tiers: ['ultra', 'power'], label: '连胜4关 · 开局送 Lv2+Lv1 果力棋子' };
    if (s === 3) return { count: 1, tiers: ['ultra'], label: '连胜3关 · 开局送 1 个 Lv2 果力棋子' };
    if (s === 2) return { count: 1, tiers: ['power'], label: '连胜2关 · 开局送 1 个 Lv1 果力棋子' };
    return { count: 0, tiers: [], label: '' };
  }

  /**
   * 获取动态难度补偿系数（用于补位掉落权重，且引擎只对未完成的水果目标颜色加权）
   * 安全收敛：1–20 关（新手与水果解锁期）返回 1.0 不启用；上限收敛到 1.15。
   */
  public getLuckyDropFactor(levelId: number): number {
    if (levelId <= 20) return 1.0;
    const fails = this.state.consecutiveFails[String(levelId)] || 0;
    if (fails >= 5) return 1.15;
    if (fails >= 3) return 1.08;
    return 1.0;
  }

  /** 失败时是否值得弹出「+5步」复活包：只差 ≤3 个目标，或剩余目标 ≤ 总量的 20%。 */
  public shouldOfferRevive(remainingTargets: number, totalTargets: number): boolean {
    if (totalTargets <= 0) return false;
    return remainingTargets <= 3 || remainingTargets / totalTargets <= 0.2;
  }

  public getWinStreak(): number {
    return this.state.winStreak;
  }

  public getConsecutiveFails(levelId: number): number {
    return this.state.consecutiveFails[String(levelId)] || 0;
  }

  public getSnapshot(): PlayerProgressState {
    return { winStreak: this.state.winStreak, consecutiveFails: { ...this.state.consecutiveFails } };
  }

  public reset(): void {
    this.state = { winStreak: 0, consecutiveFails: {} };
    this.save();
  }
}
