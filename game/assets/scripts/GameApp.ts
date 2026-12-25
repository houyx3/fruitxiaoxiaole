import {
  Camera,
  Component,
  Game,
  Node,
  ResolutionPolicy,
  SpriteFrame,
  UITransform,
  Vec3,
  _decorator,
  director,
  game,
  resources,
  sys,
  view,
} from 'cc';
import { SoundManager } from './SoundManager';
import { SaveManager } from './SaveData';
import { DdaAndStreakManager } from './core/DdaAndStreakManager';
import { ButtonRegistry, makeLabel, makeNode, setUISkins } from './ui/UI';
import type { FruitType } from './core/types';
import { PAL } from './ui/Theme';
import { HomeView } from './HomeView';
import { GameView } from './GameView';
import { MAX_LEVEL, getLevelConfig, getShowcaseLevelConfig } from './core/levels';
import type { ShowcaseLevelEntry } from './ui/HomeChapterShowcasePanel';
import { findMatchGroups, Match3Engine } from './core/engine';

const { ccclass } = _decorator;

const FRUIT_KEYS = ['watermelon', 'banana', 'apple', 'starfruit', 'lemon', 'cherry'];

@ccclass('GameApp')
export class GameApp extends Component {
  frames: Record<string, SpriteFrame> = {};
  sound!: SoundManager;
  save!: SaveManager;
  dda!: DdaAndStreakManager;
  screenLayer!: Node;
  fxLayer!: Node;
  guideLayer!: Node;
  modalLayer!: Node;
  camera: Camera | null = null;
  homeView: HomeView | null = null;
  gameView: GameView | null = null;
  paused = false;

  private ready = false;
  private attemptCounter = 1;

  onLoad(): void {
    // Force portrait 720x1280 with SHOW_ALL fit regardless of builder default template settings.
    view.setDesignResolutionSize(720, 1280, ResolutionPolicy.SHOW_ALL);
    this.camera = this.findSceneCamera();
    const ut = this.node.getComponent(UITransform);
    if (ut) {
      ut.setAnchorPoint(0.5, 0.5);
      ut.setContentSize(720, 1280);
    }
    this.node.setPosition(0, 0, 0);

    this.save = new SaveManager();
    this.sound = new SoundManager(this.node, this.save);
    this.dda = new DdaAndStreakManager(sys.localStorage);

    game.on(Game.EVENT_HIDE, this.onGameHide, this);
    game.on(Game.EVENT_SHOW, this.onGameShow, this);

    this.screenLayer = makeNode('ScreenLayer', this.node, 0, 0, 720, 1280);
    this.fxLayer = makeNode('FxLayer', this.node, 0, 0, 720, 1280);
    this.guideLayer = makeNode('GuideLayer', this.node, 0, 0, 720, 1280);
    this.modalLayer = makeNode('ModalLayer', this.node, 0, 0, 720, 1280);

    const loading = makeLabel(this.modalLayer, '正在进入阳光果园… 0%', 0, 0, {
      fontSize: 30,
      color: PAL.ink,
      width: 600,
    });

    this.loadAllAssets(
      (pct) => {
        if (loading && loading.node.isValid) {
          loading.string = `正在进入阳光果园… ${pct}%`;
        }
      },
      () => {
        if (!this.node.isValid) return;
        if (loading && loading.node.isValid) loading.node.destroy();
        if (this.ready) return;
        this.ready = true;
        setUISkins(this.frames);
        this.showHome();
        if (this.shouldEnableDebugBridge()) {
          this.setupDebugBridge();
        }
      }
    );
  }

  onDestroy(): void {
    game.off(Game.EVENT_HIDE, this.onGameHide, this);
    game.off(Game.EVENT_SHOW, this.onGameShow, this);
  }

  private shouldEnableDebugBridge(): boolean {
    try {
      if (typeof location === 'undefined') return true;
      const host = location.hostname || '';
      if (host === 'localhost' || host === '127.0.0.1' || location.protocol === 'file:') return true;
      if (typeof URLSearchParams !== 'undefined' && new URLSearchParams(location.search).get('debug') === '1') return true;
    } catch (_e) {
      // ignore
    }
    return false;
  }

  private findSceneCamera(): Camera | null {
    const scene = director.getScene();
    if (!scene) return null;
    return scene.getComponentInChildren(Camera) || null;
  }

  private loadAllAssets(onProgress: (pct: number) => void, done: () => void): void {
    const uiKeys = [
      'star_gold', 'star_empty', 'lock_gold', 'btn_pause', 'btn_hint', 'btn_sound_on', 'btn_sound_off',
      'btn_home', 'btn_close', 'btn_help', 'btn_gear', 'trophy', 'gift', 'crown', 'gem', 'check_green',
      'scissors', 'basket', 'juice', 'skin_gold', 'skin_green', 'skin_cream', 'skin_blue', 'skin_red',
      'skin_grey', 'panel_cream', 'panel_wood', 'bar_gold', 'logo_banner',
      'beam_glow', 'beam_solid', 'shock_ring', 'burst_glow', 'crescent_blade', 'star_ray', 'juice_splat',
      'step_plaque', 'goal_plaque', 'branch_bar', 'maple_leaf', 'cloud_puff',
      'prop_shuffle', 'prop_clock', 'prop_hammer', 'prop_wand', 'bubble_btn', 'plus_badge',
      'bg_level_autumn', 'bg_home_autumn', 'water_drop', 'slash_ribbon', 'star_lance', 'moon_blade',
      'icon_typhoon', 'icon_hail', 'icon_lightning',
    ];
    const hazardKeys = [
      'bubble_float', 'cloud', 'drought', 'firefly_jar', 'frost', 'honey', 'jam',
      'sleepy_monster', 'stone', 'timer_bomb_fruit', 'vine', 'water', 'wood_crate',
    ];
    const spriteJobs: [string, string][] = [
      ...FRUIT_KEYS.map((k): [string, string] => [k, `textures/fruits/${k}/spriteFrame`]),
      ...hazardKeys.map((k): [string, string] => [`hazard_${k}`, `textures/hazards/${k}/spriteFrame`]),
      ...uiKeys.map((k): [string, string] => [k, `ui/${k}/spriteFrame`]),
      ['hand', 'textures/hand_pointer/spriteFrame'],
      ['dot', 'textures/glow_dot/spriteFrame'],
      ['star', 'textures/star_spark/spriteFrame'],
    ];
    const totalJobs = spriteJobs.length + 1;
    let remainingSprites = spriteJobs.length;
    let audioDone = false;
    let finished = false;

    const check = () => {
      if (finished) return;
      const loaded = (spriteJobs.length - remainingSprites) + (audioDone ? 1 : 0);
      onProgress(Math.min(100, Math.round((loaded / totalJobs) * 100)));
      if (remainingSprites <= 0 && audioDone) {
        finished = true;
        done();
      }
    };

    // Safety timeout so game always enters home even if an asset fails.
    this.scheduleOnce(() => {
      if (!finished) {
        finished = true;
        console.warn('[GameApp] asset load timeout fallback; sprites loaded:', Object.keys(this.frames).length);
        done();
      }
    }, 15);

    for (const [key, path] of spriteJobs) {
      resources.load(path, SpriteFrame, (err, asset) => {
        if (!err && asset) {
          this.frames[key] = asset;
        } else {
          console.warn('[GameApp] missing spriteFrame:', path, err ? err.message : '');
        }
        remainingSprites--;
        check();
      });
    }

    this.sound.loadAll(() => {
      audioDone = true;
      check();
    });
  }

  private clearScreenChildren(): void {
    this.paused = false;
    if (this.homeView) {
      this.homeView.destroy();
      this.homeView = null;
    }
    if (this.gameView) {
      this.gameView.destroy();
      this.gameView = null;
    }
    if (this.screenLayer && this.screenLayer.isValid) {
      for (const c of this.screenLayer.children.slice()) {
        if (c.isValid) c.destroy();
      }
    }
    if (this.modalLayer && this.modalLayer.isValid) {
      for (const c of this.modalLayer.children.slice()) {
        if (c.isValid) c.destroy();
      }
    }
    if (this.guideLayer && this.guideLayer.isValid) {
      for (const c of this.guideLayer.children.slice()) {
        if (c.isValid) c.destroy();
      }
    }
    ButtonRegistry.clear();
  }

  private onGameHide(): void {
    // Cocos game event hook on backgrounding (pause-aware timers already clamp dt)
  }

  private onGameShow(): void {
    // Ensure board view matches engine grid after returning from background tab / app
    if (this.gameView && this.gameView.onAppResumeFromBackground) {
      this.gameView.onAppResumeFromBackground();
    }
  }

  showHome(): void {
    this.clearScreenChildren();
    this.homeView = new HomeView(this);
  }

  startLevel(levelId: number, withGuide: boolean): void {
    const id = Math.max(1, Math.min(MAX_LEVEL, levelId));
    const effGuide = withGuide && id <= 3; // fixed tutorial boards only exist for levels 1-3
    this.clearScreenChildren();
    this.attemptCounter += 1;
    const level = getLevelConfig(id);
    const seed = effGuide ? level.spawnSeed : level.spawnSeed + this.attemptCounter * 7919;
    this.gameView = new GameView(this, level, effGuide, seed);
  }

  startShowcaseLevel(entry: ShowcaseLevelEntry): void {
    this.clearScreenChildren();
    this.attemptCounter += 1;
    const level = getShowcaseLevelConfig(entry);
    const seed = level.spawnSeed + this.attemptCounter * 7919;
    this.gameView = new GameView(this, level, false, seed);
  }

  isModalOpen(): boolean {
    if (!this.modalLayer || !this.modalLayer.isValid) return false;
    for (const c of this.modalLayer.children) {
      if (!c.isValid || !c.active) continue;
      if (c.name === 'ModalRoot' || c.name === 'T3Carnival') return true;
    }
    return false;
  }

  update(dt: number): void {
    if (!this.ready) return;
    if (this.gameView && !this.paused) {
      this.gameView.update(dt);
    }
  }

  // ---------------------------------------------------------------------------
  // Read-only / debug bridge used by automated browser E2E verification
  // ---------------------------------------------------------------------------

  private worldToClient(wp: Vec3): { x: number; y: number } | null {
    if (typeof document === 'undefined') return null;
    const canvas = (document.getElementById('GameCanvas') || document.querySelector('canvas')) as HTMLCanvasElement | null;
    if (!canvas) return null;
    const ut = this.node.getComponent(UITransform);
    if (!ut) return null;
    const local = ut.convertToNodeSpaceAR(wp);
    const vs = view.getVisibleSize();
    const rect = canvas.getBoundingClientRect();
    const fx = 0.5 + local.x / vs.width;
    const fy = 0.5 - local.y / vs.height;
    return { x: rect.left + fx * rect.width, y: rect.top + fy * rect.height };
  }

  private nodeToClient(n: Node | null | undefined): { x: number; y: number } | null {
    if (!n || !n.isValid || !n.activeInHierarchy) return null;
    return this.worldToClient(n.getWorldPosition(new Vec3()));
  }

  private findNodeByName(root: Node, name: string): Node | null {
    if (!root || !root.isValid) return null;
    if (root.name === name && root.activeInHierarchy) return root;
    for (const c of root.children) {
      const r = this.findNodeByName(c, name);
      if (r) return r;
    }
    return null;
  }

  private setupDebugBridge(): void {
    const self = this;
    (globalThis as unknown as { __gameDebug: unknown }).__gameDebug = {
      version: '0.8.1',
      getState(): Record<string, unknown> {
        if (!self.ready) return { ready: false, screen: 'loading' };
        if (self.gameView) {
          const gs = self.gameView.getDebugState();
          return { ready: true, ...gs };
        }
        const hv = self.homeView;
        return {
          ready: true,
          screen: 'home',
          modalOpen: self.isModalOpen(),
          unlocked: self.save.data.unlocked,
          stars: { ...self.save.data.stars },
          totalStars: self.save.totalStars(),
          homeIntroActive: !!(hv && hv.isIntroActive()),
          tutorialDone: { ...self.save.data.tutorialDone },
          soundOn: self.save.data.soundOn,
          winStreak: self.dda.getWinStreak(),
        };
      },
      buttonPoint(id: string): { x: number; y: number } | null {
        const mapped = ButtonRegistry.get(id);
        if (mapped && mapped.isValid && mapped.activeInHierarchy) {
          return self.nodeToClient(mapped);
        }
        // Fallback: recursive name lookup for buttons created by makeButton (named after their id).
        const found = self.findNodeByName(self.node, id);
        return self.nodeToClient(found);
      },
      cellPoint(r: number, c: number): { x: number; y: number } | null {
        if (!self.gameView) return null;
        const br = self.gameView.getBoardRoot();
        const ut = br.getComponent(UITransform);
        if (!ut) return null;
        const lp = self.gameView.cellLocalPoint(r, c);
        const wp = ut.convertToWorldSpaceAR(lp);
        return self.worldToClient(wp);
      },
      showCelebration(tier: number): void {
        if (self.gameView) void self.gameView.playCelebration(tier);
      },
      placeSpecialOfKind(fruit: string, kind: string): unknown {
        if (!self.gameView) return null;
        const kinds = ['none', 'power', 'ultra', 'mega'];
        if (!FRUIT_KEYS.includes(fruit as FruitType) || !kinds.includes(kind)) return null;
        return self.gameView.placeTestSpecialKind(fruit as FruitType, kind as never);
      },
      previewPower(fruit: string, level: number): void {
        if (!self.gameView) return;
        if (!FRUIT_KEYS.includes(fruit as FruitType)) return;
        self.gameView.previewPowerVfx(fruit as FruitType, level);
      },
      placeSpecialPair(fruit: string): { a: { r: number; c: number }; b: { r: number; c: number } } | null {
        if (!self.gameView) return null;
        if (!FRUIT_KEYS.includes(fruit as FruitType)) return null;
        return self.gameView.placeTestSpecialPair(fruit as FruitType);
      },
      debugForceNearLose(): boolean {
        if (!self.gameView) return false;
        return self.gameView.debugForceNearLose();
      },
      /** Run pure-logic Bot simulation from browser console for extra verification. */
      simulateLevel(levelId: number, runs = 200): Record<string, unknown> {
        const lv = getLevelConfig(levelId);
        let wins = 0;
        for (let i = 0; i < runs; i++) {
          const eng = new Match3Engine(lv, lv.spawnSeed + i * 971);
          while (eng.status === 'playing') {
            const mv = eng.findBestMove();
            if (!mv) break;
            eng.trySwap(mv.a, mv.b);
          }
          if (eng.status === 'won') wins++;
          if (findMatchGroups(eng.grid).length !== 0) return { error: 'leftover matches' };
        }
        return { levelId, runs, wins, winRate: wins / runs };
      },
      levelsCount: MAX_LEVEL,
      startLevelById(id: number): void {
        self.startLevel(id, id <= 3);
      },
      simulateResume(): void {
        self.onGameShow();
      },
    };
  }
}
