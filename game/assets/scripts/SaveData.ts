import { sys } from 'cc';

export interface SaveShape {
  unlocked: number; // highest unlocked level (1..500)
  stars: Record<string, number>; // levelId -> 0..3
  bestScore: Record<string, number>;
  bestTier: Record<string, number>; // levelId -> 0..3 (超甜印章)
  tutorialDone: Record<string, boolean>;
  homeIntroDone: boolean;
  soundOn: boolean;
}

const KEY = 'guoliquankai_save_v1';

export class SaveManager {
  data: SaveShape = {
    unlocked: 1,
    stars: {},
    bestScore: {},
    bestTier: {},
    tutorialDone: {},
    homeIntroDone: false,
    soundOn: true,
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
          this.data = {
            ...this.data,
            ...parsed,
            stars: { ...parsed.stars },
            bestScore: { ...parsed.bestScore },
            bestTier: { ...parsed.bestTier },
            tutorialDone: { ...parsed.tutorialDone },
          };
        }
      }
    } catch (_e) {
      // Corrupted or unavailable storage -> use defaults.
    }
    this.data.unlocked = Math.max(1, Math.min(500, Number(this.data.unlocked) || 1));
  }

  persist(): void {
    try {
      if (sys.localStorage) sys.localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch (_e) {
      // Ignore storage quota / private mode errors.
    }
  }

  isUnlocked(levelId: number): boolean {
    return levelId >= 1 && levelId <= this.data.unlocked && levelId <= 500;
  }

  recordWin(levelId: number, stars: number, score: number, tier: number): void {
    const k = String(levelId);
    this.data.stars[k] = Math.max(this.data.stars[k] || 0, stars);
    this.data.bestScore[k] = Math.max(this.data.bestScore[k] || 0, score);
    this.data.bestTier[k] = Math.max(this.data.bestTier[k] || 0, tier);
    if (levelId < 500) {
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
    };
    this.persist();
  }
}
