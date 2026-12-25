import { sys } from 'cc';

export const SAVE_MAX_LEVEL = 1000;

export interface InventoryShape {
  shuffle: number;
  clock: number;
  hammer: number;
  wand: number;
}

export interface SaveShape {
  unlocked: number; // highest unlocked level (1..1000)
  stars: Record<string, number>; // levelId -> 0..3
  bestScore: Record<string, number>;
  bestTier: Record<string, number>; // levelId -> 0..3 (超甜印章)
  tutorialDone: Record<string, boolean>;
  homeIntroDone: boolean;
  soundOn: boolean;
  coins: number;
  inventory: InventoryShape;
  dailyClaimDate: string;
}

const KEY = 'guoliquankai_save_v1';

const DEFAULT_INVENTORY: InventoryShape = {
  shuffle: 3,
  clock: 3,
  hammer: 3,
  wand: 2,
};

function todayKey(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export class SaveManager {
  data: SaveShape = {
    unlocked: 1,
    stars: {},
    bestScore: {},
    bestTier: {},
    tutorialDone: {},
    homeIntroDone: false,
    soundOn: true,
    coins: 300,
    inventory: { ...DEFAULT_INVENTORY },
    dailyClaimDate: '',
  };

  constructor() {
    this.load();
  }

  load(): void {
    try {
      const raw = sys.localStorage ? sys.localStorage.getItem(KEY) : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          const inv = parsed.inventory && typeof parsed.inventory === 'object' ? parsed.inventory : {};
          this.data = {
            ...this.data,
            ...parsed,
            stars: { ...parsed.stars },
            bestScore: { ...parsed.bestScore },
            bestTier: { ...parsed.bestTier },
            tutorialDone: { ...parsed.tutorialDone },
            coins: Number.isFinite(Number(parsed.coins)) ? Math.max(0, Math.floor(Number(parsed.coins))) : 300,
            inventory: {
              shuffle: Number.isFinite(Number(inv.shuffle)) ? Math.max(0, Math.floor(Number(inv.shuffle))) : DEFAULT_INVENTORY.shuffle,
              clock: Number.isFinite(Number(inv.clock)) ? Math.max(0, Math.floor(Number(inv.clock))) : DEFAULT_INVENTORY.clock,
              hammer: Number.isFinite(Number(inv.hammer)) ? Math.max(0, Math.floor(Number(inv.hammer))) : DEFAULT_INVENTORY.hammer,
              wand: Number.isFinite(Number(inv.wand)) ? Math.max(0, Math.floor(Number(inv.wand))) : DEFAULT_INVENTORY.wand,
            },
            dailyClaimDate: typeof parsed.dailyClaimDate === 'string' ? parsed.dailyClaimDate : '',
          };
        }
      }
    } catch (_e) {
      // Corrupted or unavailable storage -> use defaults.
    }
    this.data.unlocked = Math.max(1, Math.min(SAVE_MAX_LEVEL, Number(this.data.unlocked) || 1));
  }

  persist(): void {
    try {
      if (sys.localStorage) sys.localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch (_e) {
      // Ignore storage quota / private mode errors.
    }
  }

  isUnlocked(levelId: number): boolean {
    return levelId >= 1 && levelId <= this.data.unlocked && levelId <= SAVE_MAX_LEVEL;
  }

  /** 计算过关金币：基础值 + 星级加成 + 剩余步数奖励 + 首通额外奖励 */
  calcWinCoins(levelId: number, stars: number, movesLeft: number, isFirstClear: boolean): number {
    const base = Math.min(150, 50 + Math.floor(levelId / 50) * 10);
    const starBonus = stars >= 3 ? 50 : stars === 2 ? 20 : 0;
    const moveBonus = Math.max(0, movesLeft) * 10;
    const firstBonus = isFirstClear ? 30 : 0;
    if (isFirstClear) {
      return base + starBonus + moveBonus + firstBonus;
    }
    // 重复刷旧关给基础奖励 + 一半星级奖励，防止刷金币通胀
    return Math.round(base * 0.5 + starBonus * 0.5);
  }

  addCoins(amount: number): void {
    const add = Math.max(0, Math.floor(amount));
    if (add <= 0) return;
    this.data.coins = Math.min(9999999, this.data.coins + add);
    this.persist();
  }

  spendCoins(amount: number): boolean {
    const cost = Math.max(0, Math.floor(amount));
    if (this.data.coins < cost) return false;
    this.data.coins -= cost;
    this.persist();
    return true;
  }

  addItem(key: keyof InventoryShape, qty = 1): void {
    const n = Math.max(0, Math.floor(qty));
    if (n <= 0) return;
    this.data.inventory[key] = Math.min(999, (this.data.inventory[key] || 0) + n);
    this.persist();
  }

  consumeItem(key: keyof InventoryShape): boolean {
    if ((this.data.inventory[key] || 0) <= 0) return false;
    this.data.inventory[key] -= 1;
    this.persist();
    return true;
  }

  canClaimDailyFree(): boolean {
    return this.data.dailyClaimDate !== todayKey();
  }

  claimDailyFree(): { ok: boolean; coins: number; items: Partial<InventoryShape> } {
    if (!this.canClaimDailyFree()) return { ok: false, coins: 0, items: {} };
    this.data.dailyClaimDate = todayKey();
    this.data.coins = Math.min(9999999, this.data.coins + 100);
    this.data.inventory.hammer = Math.min(999, (this.data.inventory.hammer || 0) + 1);
    this.persist();
    return { ok: true, coins: 100, items: { hammer: 1 } };
  }

  recordWin(levelId: number, stars: number, score: number, tier: number, coinsEarned = 0): void {
    const k = String(levelId);
    this.data.stars[k] = Math.max(this.data.stars[k] || 0, stars);
    this.data.bestScore[k] = Math.max(this.data.bestScore[k] || 0, score);
    this.data.bestTier[k] = Math.max(this.data.bestTier[k] || 0, tier);
    if (coinsEarned > 0) {
      this.data.coins = Math.min(9999999, this.data.coins + Math.floor(coinsEarned));
    }
    if (levelId < SAVE_MAX_LEVEL) {
      this.data.unlocked = Math.max(this.data.unlocked, levelId + 1);
    }
    this.persist();
  }

  totalStars(): number {
    let s = 0;
    for (const k of Object.keys(this.data.stars)) s += this.data.stars[k] || 0;
    return s;
  }

  resetAll(): void {
    this.data = {
      unlocked: 1,
      stars: {},
      bestScore: {},
      bestTier: {},
      tutorialDone: {},
      homeIntroDone: false,
      soundOn: this.data.soundOn,
      coins: 300,
      inventory: { ...DEFAULT_INVENTORY },
      dailyClaimDate: '',
    };
    this.persist();
  }
}
