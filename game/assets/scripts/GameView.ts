import {
  Color,
  EventTouch,
  Graphics,
  Label,
  Mask,
  Node,
  Sprite,
  SpriteFrame,
  Tween,
  view,
  UIOpacity,
  UITransform,
  Vec2,
  Vec3,
  tween,
} from 'cc';
import { Match3Engine, findMatchGroups, computePowerCells } from './core/engine';
import { buildGuideSteps } from './core/levels';
import {
  CascadeStep,
  FruitType,
  GuideStep,
  LevelConfig,
  ObstacleType,
  Pos,
  PowerEvent,
  SwapOutcome,
  samePos,
} from './core/types';
import { COMBO_NAMES, SpecialKind, HazardEvent } from './core/types';
import { FRUIT_META, PAL, hex } from './ui/Theme';
import { SeededRng } from './core/rng';
import { VfxManager } from './fx/VfxManager';
import {
  ButtonRegistry,
  addG,
  circle,
  drawCheck,
  makeButton,
  makeIcon,
  makeLabel,
  makeNode,
  makeRoundIconButton,
  makeSlicedSprite,
  makeSprite,
  openModal,
  poly,
  rectFill,
  rr,
  seg,
  star,
} from './ui/UI';
import { TutorialOverlay } from './ui/TutorialOverlay';
import { openGuideModal, showToast } from './ui/Modals';
import {
  GridCoord,
  SpecialCellInfo,
  SpecialTier,
  VictoryBonusController,
  VictoryBonusHost,
} from './core/VictoryBonusController';
import type { GameApp } from './GameApp';

interface GoalChipView {
  fruit: FruitType | 'water' | 'rock' | 'vine';
  label: Label;
  bar?: Graphics;
  barW?: number;
  check: Node;
  rootNode?: Node;
}

interface TimerItem {
  left: number;
  resolve: () => void;
}

export class GameView {
  readonly root: Node;
  readonly boardRoot: Node;
  private app: GameApp;
  readonly level: LevelConfig;
  readonly engine: Match3Engine;
  private splatLayer: Node;
  private fruitLayer: Node;
  private ringLayer: Node;
  private fxBoardLayer: Node;
  private selectRing: Node;
  private hintRing: Node;
  private views: (Node | null)[][] = [];
  private obstacleNodes: (Node | null)[][] = [];
  private nodeFruit = new Map<Node, FruitType>();
  private viewSpecialKinds = new Map<Node, SpecialKind>();
  private branchStarSprites: Sprite[] = [];
  private ladybugNode: Node | null = null;
  private stepPlaqueNode: Node | null = null;
  private selectedViewNode: Node | null = null;
  private propCounts = { shuffle: 2, clock: 2, hammer: 2 };
  private propCountLabels: Record<string, Label> = {};
  private hammerMode = false;
  private hammerGlowNode: Node | null = null;
  private waterG: Graphics | null = null;
  private lightningG: Graphics | null = null;
  private lightningLayerNode: Node | null = null;
  private lightningOpacity: UIOpacity | null = null;
  private iceTimer = 0;
  private vfx!: VfxManager;
  private fxPools = new Map<string, Node[]>();
  private fxCache = new WeakMap<Node, { sp: Sprite; op: UIOpacity; ut: UITransform }>();
  private pendingSwap: { a: Pos; b: Pos } | null = null;
  private startBoostersGranted = 0;
  private revivedOnce = false;
  private readonly attemptSeed: number;

  private cellSize: number;
  private gap: number;
  private stepPx: number;
  private span: number;
  private trayOuter: number;
  private readonly BOARD_Y = 34;

  private movesLabel!: Label;
  private scoreLabel!: Label;
  private starBarG: Graphics | null = null;
  private starBarFill: Sprite | null = null;
  private starSprites: Sprite[] = [];
  private lastStarBarLit = -1;
  private goalChips: GoalChipView[] = [];

  private tutorial: TutorialOverlay;
  private guideSteps: GuideStep[];
  private guideIndex = 0;
  private guideActive: boolean;
  private guideKind: 'none' | 'dialog' | 'swap' | 'free' = 'none';

  private inputLocked = true;
  private selectedCell: Pos | null = null;
  private touchDownCell: Pos | null = null;
  private touchDownLoc = new Vec2();
  private swiped = false;
  private idleTimer = 0;
  private ambientPulseTimer = 0;
  private lv3HintShown = false;
  private readonly JUICE_CHARGE_MAX = 18;
  private juiceCharge = 0;
  private juiceReady = false;
  private juiceReadyNotified = false;
  private juiceTankNode: Node | null = null;
  private juiceFillG: Graphics | null = null;
  private juiceLabel: Label | null = null;
  private streakBadgeNode: Node | null = null;
  private hintActive = false;
  private timers: TimerItem[] = [];
  private destroyed = false;
  private modalHandle: { close: (animate?: boolean) => void; closed: boolean } | null = null;
  private guideStarted = false;

  private lastMovePowers: PowerEvent[] = [];
  private winStage = 'init';
  private bestTier = 0;
  private t3Shown = false;
  private lastT2Move = -10;
  private runningCollected: Record<string, number> = {};
  private runningScore = 0;
  private victoryBonus = new VictoryBonusController();
  private bonusSpeedMultiplier = 1.0;

  constructor(app: GameApp, level: LevelConfig, withGuide: boolean, attemptSeed: number) {
    this.app = app;
    this.level = level;
    this.victoryBonus.resetForNewLevel();
    this.bonusSpeedMultiplier = 1.0;
    this.guideStarted = withGuide;
    this.guideActive = withGuide && level.id <= 3;
    this.guideSteps = buildGuideSteps(level.id);
    const seed = withGuide ? level.spawnSeed : attemptSeed;
    this.attemptSeed = attemptSeed;
    this.engine = new Match3Engine(level, seed);
    // DDA：连续失败后的“幸运掉落”系数（1 = 不启用）；引导关/首次尝试正常为 1。
    this.engine.luckyDropFactor = app.dda.getLuckyDropFactor(level.id);
    // 新水果解锁见面礼：第 11 关固定送 1 个杨桃 1 级果力棋子、第 20 关固定送 1 个车厘子 1 级果力棋子（在连胜奖励之前放，不被覆盖）。
    if (!this.guideActive && level.unlockFruit && (level.id === 11 || level.id === 20)) {
      this.grantSpecificStarterSpecial(level.unlockFruit, 1);
    }
    // 连胜开局奖励：第 2 连胜送 1 个、3 连胜及以上送 2 个 1 级果力棋子（引导关不送，避免打乱固定教学盘）。
    if (!this.guideActive) {
      const boost = app.dda.getStartBoosters();
      if (boost.count > 0) this.applyStartBoosters(boost.count);
    }

    this.gap = level.rows >= 10 ? 3 : level.rows === 6 ? 6 : 4;
    this.cellSize = level.rows >= 10 ? 56 : level.rows === 6 ? 92 : level.rows === 7 ? 82 : 72;
    this.stepPx = this.cellSize + this.gap;
    this.span = level.rows * this.cellSize + (level.rows - 1) * this.gap;
    this.trayOuter = this.span + 56;

    this.root = makeNode('GameView', app.screenLayer, 0, 0, 720, 1280);
    this.buildPaintedGameBg();

    this.boardRoot = makeNode('BoardTray', this.root, 0, this.BOARD_Y, this.trayOuter, this.trayOuter);
    this.drawTray();
    // Juice splats sit on tiles, underneath falling fruits.
    this.splatLayer = makeNode('SplatLayer', this.boardRoot, 0, 0, this.span + 10, this.span + 10);
    const waterNode = makeNode('WaterLayer', this.splatLayer, 0, 0, this.span, this.span);
    this.waterG = addG(waterNode);

    // Clip falling/spawning fruits inside the inner groove so new fruits slide out from behind the wooden top frame.
    const clipBox = makeNode('FruitClipBox', this.boardRoot, 0, 0, this.span + 10, this.span + 10);
    const mask = clipBox.addComponent(Mask);
    mask.type = Mask.Type.GRAPHICS_RECT;

    this.fruitLayer = makeNode('FruitLayer', clipBox, 0, 0, this.span, this.span);
    this.ringLayer = makeNode('RingLayer', this.boardRoot, 0, 0, this.span, this.span);
    this.fxBoardLayer = makeNode('BoardFxLayer', this.boardRoot, 0, 0, this.span + 120, this.span + 120);
    this.vfx = new VfxManager(this.fxBoardLayer, this.boardRoot, app.frames['burst_glow'] || null, 24);

    const lLight = makeNode('LightningWarnLayer', this.ringLayer, 0, 0, this.span, this.span);
    this.lightningG = addG(lLight);
    this.lightningLayerNode = lLight;
    this.lightningOpacity = lLight.getComponent(UIOpacity) || lLight.addComponent(UIOpacity);
    this.selectRing = makeNode('SelectRing', this.ringLayer, 0, 0, this.span, this.span);
    this.hintRing = makeNode('HintRing', this.ringLayer, 0, 0, this.span, this.span);

    this.buildHud();
    this.buildBottomCards();
    this.buildInitialFruits();
    this.syncAllSpecialDecos();
    this.syncAllFrozenVisuals();
    this.redrawWaterLayer();
    this.redrawLightningLayer();

    this.tutorial = new TutorialOverlay(app.guideLayer, app.frames, {
      onDialogNext: () => this.onGuideDialogNext(),
      onSkip: () => this.skipGuide(),
    });

    this.bindBoardInput();
    this.resetRunningCounters();
    this.syncHudFromEngine(true);
    if (this.startBoostersGranted > 0) {
      if (this.streakBadgeNode && this.streakBadgeNode.isValid) {
        tween(this.streakBadgeNode)
          .to(0.16, { scale: new Vec3(1.18, 1.18, 1) }, { easing: 'quadOut' })
          .to(0.22, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
          .start();
      }
      showToast(this.app, '🔥 连胜奖励：开局已送 ' + this.startBoostersGranted + ' 个果力棋子！');
    }

    if (this.guideActive) {
      this.showCurrentGuideStep();
    } else {
      this.tutorial.hideAll();
      this.guideKind = 'none';
      this.inputLocked = false;
      if (level.isGuideLevel && level.guideText) {
        this.showBannerPill(`新困难：${level.newHazardLabel || ''} · ${level.guideText}`, PAL.gold, hex('#C9821B'), 'skin_blue');
      } else if (level.unlockFruit && !app.save.data.tutorialDone['unlock_' + level.id]) {
        this.showUnlockFruitModal(level.unlockFruit);
      } else if (level.hazard && level.hazard !== 'none' && !app.save.data.tutorialDone['hazard_intro_' + level.hazard]) {
        this.inputLocked = true;
        this.showHazardIntroModal(level.hazard);
      }
      // 开局入场纯视觉特效快闪演示（Lv1 / Lv2 / Lv3）
      void this.wait(0.22).then(() => {
        if (!this.destroyed && !this.app.isModalOpen()) {
          this.victoryBonus.playIntroSpecialShowcase(this.buildVictoryBonusHost());
        }
      });
    }
  }

  destroy(): void {
    this.destroyed = true;
    if (this.vfx) {
      try { this.vfx.destroy(); } catch (_e) { /* already gone with root */ }
    }
    // Resolve pending timers so no promise hangs forever (calls will see destroyed=true and exit).
    for (const t of this.timers) t.resolve();
    this.timers = [];
    if (this.modalHandle && !this.modalHandle.closed) this.modalHandle.close(false);
    this.modalHandle = null;
    this.tutorial.hideAll();
    if (this.tutorial.root.isValid) this.tutorial.root.destroy();
    ButtonRegistry.delete('game_pause');
    ButtonRegistry.delete('game_hint');
    ButtonRegistry.delete('game_transform_mega');
    ButtonRegistry.delete('game_help_bubble');
    ButtonRegistry.delete('win_badge');
    ButtonRegistry.delete('t3_close');
    this.fxPools.forEach((pool) => {
      for (const n of pool) {
        if (n.isValid) {
          Tween.stopAllByTarget(n);
          n.destroy();
        }
      }
    });
    this.fxPools.clear();
    if (this.root.isValid) this.root.destroy();
  }

  update(dt: number): void {
    if (this.destroyed) return;
    // Hit-stop（顿帧）会短暂把 __vfxTimeScale 调到 0.1，让暂停安全计时器慢下来一点点。
    // 达标自动加速结算期间按 bonusSpeedMultiplier（2.6x）加速计时器。
    let waitDt = dt * (this.bonusSpeedMultiplier > 1 ? this.bonusSpeedMultiplier : 1);
    try {
      const ts = (globalThis as any).__vfxTimeScale;
      if (typeof ts === 'number' && ts > 0) waitDt = waitDt * Math.min(1, ts);
    } catch (_e) { /* ignore */ }
    // Timers (pause-aware: GameApp only calls update when not paused)
    if (this.timers.length > 0) {
      const due: TimerItem[] = [];
      const keep: TimerItem[] = [];
      for (const t of this.timers) {
        t.left -= waitDt;
        if (t.left <= 0) due.push(t);
        else keep.push(t);
      }
      this.timers = keep;
      for (const t of due) t.resolve();
    }

    // Lightning warning pulse
    if (this.lightningLayerNode && this.lightningLayerNode.isValid) {
      this.iceTimer += dt;
      if (!this.lightningOpacity || !this.lightningOpacity.isValid) {
        this.lightningOpacity = this.lightningLayerNode.getComponent(UIOpacity) || this.lightningLayerNode.addComponent(UIOpacity);
      }
      this.lightningOpacity.opacity = Math.round(205 + Math.sin(this.iceTimer * 8) * 45);
    }

    // Idle auto-hint in free play
    const freeToPlay =
      !this.inputLocked &&
      this.engine.status === 'playing' &&
      !this.app.isModalOpen() &&
      !this.isGuideRestricting();
    if (freeToPlay) {
      this.idleTimer += dt;
      if (this.idleTimer >= 5) {
        this.idleTimer = 0;
        this.showHintPulse();
      }
      // 低成本待机微动：每隔约 3.2 秒让 1 颗水果（优先特效水果）轻弹呼吸
      this.ambientPulseTimer += dt;
      if (this.ambientPulseTimer >= 3.2) {
        this.ambientPulseTimer = 0;
        this.triggerAmbientFruitPulse();
      }
    } else {
      this.idleTimer = 0;
      this.ambientPulseTimer = 0;
    }

    // Pulsing hint ring visibility
    if (this.hintActive && this.hintRing && this.hintRing.isValid) {
      const s = 1 + Math.sin(Date.now() * 0.008) * 0.045;
      this.hintRing.setScale(s, s, 1);
    }
  }

  private wait(sec: number): Promise<void> {
    return new Promise<void>((resolve) => {
      this.timers.push({ left: sec, resolve });
    });
  }

  private isGuideRestricting(): boolean {
    return this.guideActive && (this.guideKind === 'dialog' || this.guideKind === 'swap');
  }

  // ---------------------------------------------------------------------------
  // HUD & static board
  // ---------------------------------------------------------------------------



  private buildPaintedGameBg(): void {
    const vs = view.getVisibleSize();
    const scale = Math.max(vs.width / 1080, vs.height / 1920);
    makeSprite(this.root, this.app.frames['bg_level_autumn'] || null, 0, 0, 1080 * scale, 1920 * scale, 'BgAutumnSky');

    // Falling autumn maple leaves drifting gently across screen (like classic puzzle games)
    for (let i = 0; i < 7; i++) {
      const px = -320 + i * 104;
      const py = 760 + (i % 3) * 120;
      const size = 26 + (i % 3) * 7;
      const sp = makeSprite(this.root, this.app.frames['maple_leaf'] || null, px, py, size, size, 'FallingMaple');
      const n = sp.node;
      const op = n.addComponent(UIOpacity);
      op.opacity = 225;
      const dur = 13 + i * 1.4;
      tween(n)
        .delay(i * 1.2)
        .repeatForever(
          tween<Node>()
            .set({ position: new Vec3(px, 740, 0), angle: 0 })
            .to(dur * 0.5, { position: new Vec3(px - 52, 20, 0), angle: 160 }, { easing: 'sineInOut' })
            .to(dur * 0.5, { position: new Vec3(px + 36, -740, 0), angle: 320 }, { easing: 'sineInOut' })
        )
        .start();
    }
  }


  private drawTray(): void {
    const g = addG(this.boardRoot);
    g.clear();
    // Soft drop shadow on sky
    rr(g, 0, -6, this.trayOuter + 4, this.trayOuter + 4, 24, new Color(22, 52, 84, 85));
    // Slim deep-blue glossy outer frame (replaces thick wooden frame for vivid color contrast)
    rr(g, 0, 0, this.trayOuter, this.trayOuter, 22, hex('#244E78'), hex('#1B3D61'), 2.5);
    rr(g, 0, 1.5, this.trayOuter - 6, this.trayOuter - 6, 19, hex('#62B4EE'), hex('#8CD4FF'), 2);
    rr(g, 0, 0, this.span + 8, this.span + 8, 14, hex('#4799D6'));

    // Alternating sky-blue tiles: makes red/yellow/green glossy fruits pop!
    for (let r = 0; r < this.level.rows; r++) {
      for (let c = 0; c < this.level.cols; c++) {
        const lp = this.cellLocal(r, c);
        const fill = (r + c) % 2 === 0 ? hex('#8AD0FF') : hex('#76C1F8');
        rr(g, lp.x, lp.y, this.cellSize, this.cellSize, 11, fill);
        // Subtle top-left highlight sheen on tile
        rr(g, lp.x, lp.y + this.cellSize * 0.36, this.cellSize * 0.8, 3, 2, hex('#BCE6FF', 110));
      }
    }
  }


  private buildHud(): void {
    const hud = makeNode('HudLayer', this.root, 0, 0, 720, 1280);
    const sg = addG(hud); // Graphics on hud renders BEHIND child plaques (string cords!)

    const drawCord = (x: number, bottomY: number) => {
      seg(sg, x, 644, x, bottomY, hex('#5B381B'), 5.5);
      seg(sg, x - 1.2, 644, x - 1.2, bottomY, hex('#A67444'), 2);
    };

    // Left: big level text directly on sky + gear pause button + score label
    makeLabel(hud, `第 ${this.level.id} 关`, -346, 596, {
      fontSize: 34, color: hex('#FFFFFF'), outlineColor: hex('#4A2A12'), outlineWidth: 7, shadow: true, width: 210, anchorX: 0, align: 0,
    });
    makeLabel(hud, this.level.name, -346, 560, {
      fontSize: 19, color: hex('#FFF6DA'), outlineColor: hex('#4A2A12'), outlineWidth: 4, width: 180, anchorX: 0, align: 0,
    });

    makeRoundIconButton(hud, 'btn_gear', -306, 502, 70, 'game_pause', () => {
      this.app.sound.play('click', 0.8);
      this.openPauseModal();
    });
    makeLabel(hud, '分数', -260, 520, {
      fontSize: 19, color: hex('#FFFFFF'), outlineColor: hex('#4A2A12'), outlineWidth: 4, width: 120, anchorX: 0, align: 0,
    });
    this.scoreLabel = makeLabel(hud, '0', -260, 490, {
      fontSize: 27, color: hex('#FFF4D2'), outlineColor: hex('#4A2A12'), outlineWidth: 4.5, width: 145, anchorX: 0, align: 0,
    });

    // Branch star progress track with ladybug cursor (reference-inspired)
    const branch = makeNode('BranchBar', hud, -184, 432, 268, 116);
    makeSprite(branch, this.app.frames['branch_bar'] || null, 0, 0, 268, 116, 'BranchTex');
    this.branchStarSprites = [];
    this.starSprites = [];
    const starOffsets = [[-50, 5], [0, 1], [48, 0]];
    for (let i = 0; i < 3; i++) {
      const sp = makeSprite(branch, this.app.frames['star_empty'] || null, starOffsets[i][0], starOffsets[i][1], 33, 33, 'BranchStar' + i);
      this.branchStarSprites.push(sp);
      this.starSprites.push(sp);
    }
    const lady = makeNode('BranchCursor', branch, -114, 8, 32, 32);
    const lg = addG(lady);
    circle(lg, 0, 0, 12.5, hex('#EE3B3B'), hex('#4A1810'), 2.5);
    circle(lg, 0, 10.5, 6.5, hex('#2B1D18'));
    seg(lg, 0, -11, 0, 8, hex('#2B1D18'), 2.5);
    circle(lg, -5.5, -4, 2.1, hex('#2B1D18'));
    circle(lg, 5.5, -4, 2.1, hex('#2B1D18'));
    circle(lg, -5, 3, 1.9, hex('#2B1D18'));
    circle(lg, 5, 3, 1.9, hex('#2B1D18'));
    circle(lg, -2.3, 11.5, 1.5, hex('#FFFFFF'));
    circle(lg, 2.3, 11.5, 1.5, hex('#FFFFFF'));
    this.ladybugNode = lady;
    this.starBarG = null;

    // Hanging goal plaque(s) from top string
    this.goalChips = [];
    const nGoals = this.level.goals.length;
    this.level.goals.forEach((goal, i) => {
      const s = nGoals === 1 ? 108 : 84;
      const px = nGoals === 1 ? -6 : (i === 0 ? -42 : 44);
      const py = nGoals === 1 ? 548 : 552;
      drawCord(px, py + s * 0.36);
      const pn = makeNode('GoalPlaque' + i, hud, px, py, s, s);
      makeSprite(pn, this.app.frames['goal_plaque'] || null, 0, 0, s, s, 'GoalPlaqueTex');
      makeSprite(pn, this.app.frames[goal.fruit === 'water' ? 'water_drop' : goal.fruit] || null, 0, s * 0.14, s * 0.39, s * 0.39, 'GoalFruit');
      const lab = makeLabel(pn, String(goal.count), 0, -s * 0.23, {
        fontSize: nGoals === 1 ? 23 : 19, color: hex('#4D2C12'), width: s * 0.74,
      });
      const check = makeNode('DoneCheck', pn, s * 0.33, -s * 0.28, 30, 30);
      makeIcon(check, 'check_green', 0, 0, 30, 'CheckIcon');
      check.active = false;
      this.goalChips.push({ fruit: goal.fruit, label: lab, check, rootNode: pn });
    });

    // Hanging big wooden moves plaque on top-right (dark chocolate wood + cream number + shield pendant)
    drawCord(280, 596);
    const spn = makeNode('StepPlaque', hud, 280, 544, 138, 138);
    this.stepPlaqueNode = spn;
    makeSprite(spn, this.app.frames['step_plaque'] || null, 0, 0, 138, 138, 'StepPlaqueTex');
    this.movesLabel = makeLabel(spn, String(this.level.moves), 0, 2, {
      fontSize: 52, color: hex('#FFF2CC'), outlineColor: hex('#2E1707'), outlineWidth: 3, width: 110,
    });

    // Cute mascot companion sitting on a fluffy cloud above board-right
    const cloudWrap = makeNode('MascotCloudWrap', hud, 152, 432, 116, 90);
    makeSprite(cloudWrap, this.app.frames['cloud_puff'] || null, 0, -10, 110, 72, 'CloudPuff');
    const mascot = makeNode('MascotFloat', cloudWrap, 0, 16, 72, 72);
    makeSprite(mascot, this.app.frames[this.level.powerIntro.fruit] || null, 0, 0, 68, 68, 'MascotIcon');
    tween(mascot)
      .repeatForever(
        tween<Node>()
          .to(0.9, { position: new Vec3(0, 21, 0), angle: -4 }, { easing: 'sineInOut' })
          .to(0.9, { position: new Vec3(0, 15, 0), angle: 4 }, { easing: 'sineInOut' })
      )
      .start();

    // P1-3: 果力充能罐（位于枝条进度与云朵吉祥物之间，100% 透明充能，满格后点击智能破冰或灌注 Lv1 特效）
    this.buildJuiceTankHud(hud, 22, 430);

    // P2-5: 连胜降临 3 档进度条（对接现有 DdaAndStreakManager）
    this.buildWinStreakBadge(hud, 282, 432);
  }

  private buildJuiceTankHud(parent: Node, x: number, y: number): void {
    const tank = makeNode('JuiceChargeTank', parent, x, y, 126, 54);
    this.juiceTankNode = tank;
    const bgG = addG(tank);
    rr(bgG, -63, -24, 126, 48, 20, hex('#4A2810', 220), hex('#FFD27A', 220), 2.5);
    const fillNode = makeNode('JuiceFill', tank, 0, 0, 120, 42);
    this.juiceFillG = addG(fillNode);
    this.juiceLabel = makeLabel(tank, '充能 0/' + this.JUICE_CHARGE_MAX, 0, 0, {
      fontSize: 15, color: hex('#FFF7DF'), outlineColor: hex('#3A1E08'), outlineWidth: 3, width: 118,
    });
    this.redrawJuiceTank();

    tank.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
      e.propagationStopped = true;
      this.onTapJuiceTank();
    });
  }

  private redrawJuiceTank(): void {
    if (!this.juiceFillG || !this.juiceLabel || !this.juiceTankNode || !this.juiceTankNode.isValid) return;
    const ratio = Math.max(0, Math.min(1, this.juiceCharge / this.JUICE_CHARGE_MAX));
    this.juiceFillG.clear();
    if (ratio > 0) {
      const w = Math.max(12, Math.round(116 * ratio));
      const fillColor = this.juiceReady ? hex('#FF9F1C', 245) : hex('#FFC94A', 220);
      rr(this.juiceFillG, -58, -19, w, 38, 15, fillColor);
      rr(this.juiceFillG, -54, 4, Math.max(8, w - 8), 9, 5, hex('#FFF8DC', 140));
    }
    this.juiceLabel.string = this.juiceReady ? '果力满! 点击' : `充能 ${this.juiceCharge}/${this.JUICE_CHARGE_MAX}`;
    this.juiceLabel.color = this.juiceReady ? hex('#FFFFFF') : hex('#FFF7DF');
  }

  private addJuiceCharge(amount: number): void {
    if (amount <= 0 || this.engine.status !== 'playing') return;
    this.juiceCharge = Math.min(this.JUICE_CHARGE_MAX, this.juiceCharge + amount);
    const wasReady = this.juiceReady;
    if (this.juiceCharge >= this.JUICE_CHARGE_MAX) {
      this.juiceReady = true;
      if (!wasReady && !this.juiceReadyNotified) {
        this.juiceReadyNotified = true;
        showToast(this.app, '⚡ 果力充能满格！点击顶部充能罐智能破局');
      }
      if (this.juiceTankNode && this.juiceTankNode.isValid) {
        Tween.stopAllByTarget(this.juiceTankNode);
        tween(this.juiceTankNode)
          .repeatForever(
            tween<Node>()
              .to(0.45, { scale: new Vec3(1.07, 1.07, 1) }, { easing: 'sineInOut' })
              .to(0.45, { scale: new Vec3(1, 1, 1) }, { easing: 'sineInOut' })
          )
          .start();
      }
    }
    this.redrawJuiceTank();
  }

  private onTapJuiceTank(): void {
    if (this.destroyed || this.inputLocked || this.engine.status !== 'playing' || this.isGuideRestricting()) return;
    if (!this.juiceReady) {
      showToast(this.app, `再消除 ${this.JUICE_CHARGE_MAX - this.juiceCharge} 颗水果即可充满果力罐`);
      return;
    }
    let frozenTarget: Pos | null = null;
    const goalCandidates: Pos[] = [];
    const normalCandidates: Pos[] = [];
    const goalNeeded = new Set(
      this.level.goals
        .filter((g) => (this.engine.collected[g.fruit] || 0) < g.count)
        .map((g) => g.fruit)
    );
    for (let r = 0; r < this.engine.rows; r++) {
      for (let c = 0; c < this.engine.cols; c++) {
        if (this.engine.obstacles[r]?.[c] !== 'none') continue;
        if (!this.engine.grid[r]?.[c]) continue;
        if (this.engine.frozen[r]?.[c] && !frozenTarget) {
          frozenTarget = { r, c };
        }
        if (this.engine.specials[r]?.[c] === 'none' && !this.engine.frozen[r]?.[c]) {
          if (goalNeeded.has(this.engine.grid[r][c]!)) goalCandidates.push({ r, c });
          else normalCandidates.push({ r, c });
        }
      }
    }

    const pickTarget = frozenTarget
      || (goalCandidates.length > 0 ? goalCandidates[Math.floor(Math.random() * goalCandidates.length)] : null)
      || (normalCandidates.length > 0 ? normalCandidates[Math.floor(Math.random() * normalCandidates.length)] : null);
    if (!pickTarget) {
      showToast(this.app, '当前盘面暂无可灌注目标');
      return;
    }

    this.juiceCharge = 0;
    this.juiceReady = false;
    this.juiceReadyNotified = false;
    if (this.juiceTankNode && this.juiceTankNode.isValid) {
      Tween.stopAllByTarget(this.juiceTankNode);
      this.juiceTankNode.setScale(1, 1, 1);
    }
    this.redrawJuiceTank();

    const lp = this.cellLocal(pickTarget.r, pickTarget.c);
    this.app.sound.play('star', 0.95);
    this.spawnShockRingSprite(lp.x, lp.y, hex('#FFB703'), 2.5, 0.42, 0);
    this.burstParticles(lp.x, lp.y, 12, ['#FFD166', '#FFF3B0', '#FFFFFF'], this.cellSize * 1.6, true);

    if (frozenTarget) {
      this.engine.frozen[pickTarget.r][pickTarget.c] = false;
      this.syncAllFrozenVisuals();
      this.spawnBouncyScore('智能破冰!', lp.x, lp.y + this.cellSize * 0.6, true);
      showToast(this.app, '果力充能罐：已为你自动解除 1 处冰雹！');
    } else {
      const fruit = this.engine.grid[pickTarget.r][pickTarget.c]!;
      this.engine.specials[pickTarget.r][pickTarget.c] = 'power';
      const node = this.views[pickTarget.r]?.[pickTarget.c];
      if (node && node.isValid) {
        this.applySpecialDeco(node, 'power', fruit);
        Tween.stopAllByTarget(node);
        node.setScale(1.28, 1.28, 1);
        tween(node).to(0.2, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
      }
      this.spawnBouncyScore('果力灌注!', lp.x, lp.y + this.cellSize * 0.6, true);
      showToast(this.app, '果力充能罐：已为你灌注 1 个 Lv1 果力棋子！');
    }
  }

  private buildWinStreakBadge(parent: Node, x: number, y: number): void {
    const streak = this.app.dda.getWinStreak();
    const wrap = makeNode('WinStreakBadge', parent, x, y, 134, 48);
    this.streakBadgeNode = wrap;
    const g = addG(wrap);
    rr(g, -67, -22, 134, 44, 18, hex('#3D2312', 200), hex(streak >= 2 ? '#FFD166' : '#C89D6C', 210), 2);
    for (let i = 0; i < 3; i++) {
      const lit = streak >= i + 1;
      circle(g, -34 + i * 18, 9, 5.2, lit ? hex('#FFB703') : hex('#6B4A32'), lit ? hex('#FFF3B0') : hex('#4A2E1A'), 1.5);
    }
    const labelTxt = streak >= 3 ? `连胜×${streak}·送2` : streak === 2 ? '连胜2·送1' : `连胜 ${streak}/3`;
    makeLabel(wrap, labelTxt, 0, -9, {
      fontSize: 13.5, color: streak >= 2 ? hex('#FFE066') : hex('#F5DFC0'), width: 122,
    });
  }


  private buildBottomCards(): void {
    const bottom = makeNode('BottomBoosters', this.root, 0, 0, 720, 1280);

    // Clean single-line tip without bulky card box
    makeLabel(bottom, this.level.tip, 0, -322, {
      fontSize: 18, color: hex('#5A3214'), outlineColor: hex('#FFF7E8'), outlineWidth: 4, width: 670,
    });

    this.propCountLabels = {};
    this.propCounts = { shuffle: 2, clock: 2, hammer: 2 };
    this.hammerMode = false;

    this.makeBubbleBooster(bottom, -204, -428, 'prop_shuffle', 'prop_shuffle', '×2', () => this.useShuffleBooster());
    this.makeBubbleBooster(bottom, -62, -428, 'prop_clock', 'prop_clock', '×2', () => this.useClockBooster());
    this.makeBubbleBooster(bottom, 80, -428, 'prop_hammer', 'prop_hammer', '×2', () => this.toggleHammerMode());
    this.makeBubbleBooster(bottom, 222, -428, 'prop_wand', 'game_transform_mega', '限1次', () => {
      if (this.inputLocked || this.engine.status !== 'playing' || this.isGuideRestricting()) return;
      const ok = this.victoryBonus.triggerTransformThreeMega(this.buildVictoryBonusHost());
      if (ok) {
        this.app.sound.play('star', 0.9);
        if (this.propCountLabels['game_transform_mega']) {
          this.propCountLabels['game_transform_mega'].string = '已使用';
        }
        showToast(this.app, '已随机点化 3 个 Lv3 特效！');
      } else {
        this.app.sound.play('pop', 0.6);
        showToast(this.app, '本关已使用过随机点化或无可用水果');
      }
    });

    // Hammer active halo ring (behind its icon, above bubble)
    const hb = ButtonRegistry.get('prop_hammer');
    if (hb) {
      const hg = makeNode('HammerActiveGlow', hb, 0, 0, 130, 130);
      const hgG = addG(hg);
      circle(hgG, 0, 0, 60, null, hex('#FFB800'), 5);
      circle(hgG, 0, 0, 55, null, hex('#FFF4B8'), 2.5);
      hg.setSiblingIndex(1);
      hg.active = false;
      this.hammerGlowNode = hg;
    }

    // Small round '?' help button on bottom-left like reference
    makeRoundIconButton(bottom, 'btn_help', -308, -428, 50, 'game_help_bubble', () => {
      this.app.sound.play('click', 0.7);
      if (!this.app.isModalOpen()) openGuideModal(this.app);
    });

    makeLabel(bottom, '4 消生成果力棋子 · 3 个及以上同色连线才引爆 · 双特效交换合体', 0, -538, {
      fontSize: 16.5, color: hex('#5E3416'), outlineColor: hex('#FFF8EC'), outlineWidth: 3.5, width: 690,
    });
  }

  private makeBubbleBooster(parent: Node, x: number, y: number, iconKey: string, id: string, initCount: string, onTap: () => void): void {
    const n = makeNode(id, parent, x, y, 122, 122);
    ButtonRegistry.set(id, n);
    makeSprite(n, this.app.frames['bubble_btn'] || null, 0, 0, 112, 112, 'BubbleBg');
    makeSprite(n, this.app.frames[iconKey] || null, 0, 6, 70, 70, 'BoosterIcon');
    makeSprite(n, this.app.frames['plus_badge'] || null, 40, 40, 30, 30, 'PlusBadge');
    const cl = makeLabel(n, initCount, 0, -51, {
      fontSize: 15, color: hex('#4A2A12'), outlineColor: hex('#FFFFFF'), outlineWidth: 3, width: 64,
    });
    this.propCountLabels[id] = cl;

    let pressed = false;
    const restore = () => {
      if (!n.isValid) return;
      pressed = false;
      Tween.stopAllByTarget(n);
      tween(n).to(0.14, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
    };
    n.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
      e.propagationStopped = true;
      pressed = true;
      Tween.stopAllByTarget(n);
      tween(n).to(0.06, { scale: new Vec3(0.91, 0.91, 1) }).start();
    });
    n.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
      e.propagationStopped = true;
      if (!n.isValid || !pressed) return;
      restore();
      onTap();
    });
    n.on(Node.EventType.TOUCH_CANCEL, () => {
      if (n.isValid && pressed) restore();
    });
  }

  private boosterUsable(): boolean {
    if (this.destroyed || this.engine.status !== 'playing' || this.modalHandle || this.app.isModalOpen()) return false;
    if (this.inputLocked) return false;
    if (this.isGuideRestricting()) {
      showToast(this.app, '先跟着小手完成当前引导步骤哦');
      return false;
    }
    return true;
  }

  private useShuffleBooster(): void {
    this.app.sound.play('click', 0.7);
    if (!this.boosterUsable()) return;
    if (this.propCounts.shuffle <= 0) {
      showToast(this.app, '刷新道具用完啦（本关免费 2 次）');
      return;
    }
    this.propCounts.shuffle--;
    this.propCountLabels['prop_shuffle'].string = '×' + this.propCounts.shuffle;
    this.app.sound.play('swap', 0.9);
    this.selectedCell = null;
    this.drawSelectionRing(null);
    this.engine.shuffleBoard();
    this.rebuildFromEngineGrid();
    this.burstParticles(0, 0, 22, ['#FFD84D', '#FFFFFF', '#8AD0FF'], this.span * 0.45, true);
    showToast(this.app, '彩虹刷新：果盘重排完成（不扣步）！');
  }

  private useClockBooster(): void {
    this.app.sound.play('click', 0.7);
    if (!this.boosterUsable()) return;
    if (this.propCounts.clock <= 0) {
      showToast(this.app, '闹钟道具用完啦（本关免费 2 次）');
      return;
    }
    this.propCounts.clock--;
    this.propCountLabels['prop_clock'].string = '×' + this.propCounts.clock;
    this.engine.movesLeft += 5;
    this.movesLabel.string = String(this.engine.movesLeft);
    this.movesLabel.color = hex('#FFF2CC');
    this.app.sound.play('star', 0.95);
    if (this.stepPlaqueNode && this.stepPlaqueNode.isValid) {
      Tween.stopAllByTarget(this.stepPlaqueNode);
      tween(this.stepPlaqueNode).to(0.12, { scale: new Vec3(1.18, 1.18, 1) }).to(0.15, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
    }
    const l = makeLabel(this.root, '+5 步！', 210, 470, { fontSize: 36, color: hex('#FFE34D'), outlineColor: hex('#6B3412'), outlineWidth: 6, width: 200 });
    const n = l.node;
    const op = n.addComponent(UIOpacity);
    tween(n).to(0.18, { scale: new Vec3(1.2, 1.2, 1) }, { easing: 'backOut' }).to(0.5, { position: new Vec3(210, 530, 0) }).call(() => {
      if (n.isValid) n.destroy();
    }).start();
    tween(op).delay(0.4).to(0.28, { opacity: 0 }).start();
    showToast(this.app, '金色闹钟：步数 +5！');
  }

  private toggleHammerMode(): void {
    this.app.sound.play('click', 0.7);
    if (!this.boosterUsable()) return;
    if (this.propCounts.hammer <= 0) {
      showToast(this.app, '小锤子用完啦（本关免费 2 次）');
      return;
    }
    this.hammerMode = !this.hammerMode;
    if (this.hammerGlowNode) this.hammerGlowNode.active = this.hammerMode;
    this.selectedCell = null;
    this.drawSelectionRing(null);
    showToast(this.app, this.hammerMode ? '小锤子已就绪：点棋盘任意水果直接敲掉（不扣步）！' : '已收起小锤子');
  }

  private async useHammerAt(cell: Pos): Promise<void> {
    if (this.propCounts.hammer <= 0) {
      this.hammerMode = false;
      if (this.hammerGlowNode) this.hammerGlowNode.active = false;
      return;
    }
    this.hammerMode = false;
    if (this.hammerGlowNode) this.hammerGlowNode.active = false;
    this.inputLocked = true;
    this.selectedCell = null;
    this.drawSelectionRing(null);

    this.runningScore = this.engine.baseScore;
    for (const g of this.level.goals) this.runningCollected[g.fruit] = this.engine.collected[g.fruit] || 0;

    const outcome = this.engine.hammerAt(cell.r, cell.c);
    this.lastMovePowers = outcome.valid ? outcome.powers : [];
    if (!outcome.valid) {
      this.inputLocked = false;
      return;
    }
    this.propCounts.hammer--;
    this.propCountLabels['prop_hammer'].string = '×' + this.propCounts.hammer;
    this.app.sound.play('boom', 0.85);
    const lp = this.cellLocal(cell.r, cell.c);
    this.spawnShockRingSprite(lp.x, lp.y, hex('#FFB52E'), 2.5, 0.42, 0);
    this.movesLabel.string = String(this.engine.movesLeft);

    await this.animateStepsList(outcome.steps);
    if (this.destroyed) return;
    await this.finishMoveFlow(outcome);
  }

  private syncSpecialDecoAt(r: number, c: number): void {
    const n = this.views[r] ? this.views[r][c] : null;
    const f = this.engine.grid[r] ? this.engine.grid[r][c] : null;
    const kind = this.engine.specials[r] ? this.engine.specials[r][c] : 'none';
    this.applySpecialDeco(n, kind, f);
  }

  private syncAllSpecialDecos(): void {
    for (let r = 0; r < this.level.rows; r++) {
      for (let c = 0; c < this.level.cols; c++) this.syncSpecialDecoAt(r, c);
    }
  }


  private applySpecialDeco(n: Node | null, kind: SpecialKind, fruit: FruitType | null): void {
    if (!n || !n.isValid || !fruit) return;
    const prev = this.viewSpecialKinds.get(n) || 'none';
    if (prev === kind && (kind === 'none' || n.getChildByName('SpecDeco'))) return;

    const oldDeco = n.getChildByName('SpecDeco');
    if (oldDeco) oldDeco.destroy();
    const oldHalo = n.getChildByName('SpecHalo');
    if (oldHalo) oldHalo.destroy();
    this.viewSpecialKinds.set(n, kind);
    if (kind === 'none') return;

    const meta = FRUIT_META[fruit] || FRUIT_META.watermelon;

    // Layered holy-light burst AURA BEHIND fruit (sits behind Icon, never draws a ring across the face)
    const haloWrap = makeNode('SpecHalo', n, 0, 0, this.cellSize, this.cellSize);
    haloWrap.setSiblingIndex(0);
    const isL3 = kind === 'mega';
    const isL2 = kind === 'ultra';
    const glow = makeSprite(haloWrap, this.app.frames['burst_glow'] || null, 0, 0, this.cellSize * (isL3 ? 1.6 : isL2 ? 1.48 : 1.36), this.cellSize * (isL3 ? 1.6 : isL2 ? 1.48 : 1.36), 'AuraGlow');
    glow.color = isL3 ? hex('#FFC224') : isL2 ? hex('#FFD84D') : meta.color;
    const spinStar = makeSprite(haloWrap, this.app.frames['star_ray'] || null, 0, 0, this.cellSize * (isL3 ? 1.66 : isL2 ? 1.5 : 1.34), this.cellSize * (isL3 ? 1.66 : isL2 ? 1.5 : 1.34), 'AuraStar');
    spinStar.color = isL3 ? hex('#FFD24D') : isL2 ? hex('#FFF0B8') : hex('#FFF8DC');
    const hop = haloWrap.addComponent(UIOpacity);
    hop.opacity = isL3 ? 225 : isL2 ? 195 : 150;
    if (isL3) {
      // Extra outer golden ring for top Lv3 special
      const ring = makeSprite(haloWrap, this.app.frames['shock_ring'] || null, 0, 0, this.cellSize * 1.5, this.cellSize * 1.5, 'Lv3OuterRing');
      ring.color = hex('#FFB800');
    }
    tween(spinStar.node).repeatForever(tween<Node>().by(5.5, { angle: 360 })).start();
    tween(haloWrap)
      .repeatForever(
        tween<Node>()
          .to(0.75, { scale: new Vec3(1.08, 1.08, 1) }, { easing: 'sineInOut' })
          .to(0.75, { scale: new Vec3(0.96, 0.96, 1) }, { easing: 'sineInOut' })
      )
      .start();

    // Small neat golden badge at top-right corner (sprite-only to keep batching intact)
    const deco = makeNode('SpecDeco', n, 0, 0, this.cellSize, this.cellSize);
    const bx = this.cellSize * 0.35, by = this.cellSize * 0.34;
    const dotFrame = this.app.frames['dot'] || null;
    if (dotFrame) {
      const rim = makeSprite(deco, dotFrame, bx, by - 1.5, 30, 30, 'BadgeRim');
      rim.color = hex('#8E4F0B');
      const whiteRim = makeSprite(deco, dotFrame, bx, by, 28, 28, 'BadgeWhite');
      whiteRim.color = hex('#FFFFFF');
      const fill = makeSprite(deco, dotFrame, bx, by, 24, 24, 'BadgeBg');
      fill.color = isL3 ? hex('#FFAA22') : isL2 ? hex('#FFD35C') : hex('#FFF4D6');
    } else {
      const badgeBg = makeNode('BadgeBg', deco, bx, by, 28, 28);
      const bg = addG(badgeBg);
      circle(bg, 0, -1.5, 14.5, hex('#8E4F0B'));
      circle(bg, 0, 0, 13.5, isL3 ? hex('#FFAA22') : isL2 ? hex('#FFD35C') : hex('#FFF4D6'), hex('#FFFFFF'), 2);
    }

    if (fruit === 'watermelon') {
      makeSprite(deco, this.app.frames['star_gold'] || null, bx, by, 21, 21, 'BadgeStar');
    } else if (fruit === 'banana') {
      const bl = makeSprite(deco, this.app.frames['crescent_blade'] || null, bx, by, 22, 22, 'BadgeBlade');
      bl.node.angle = -25;
    } else if (fruit === 'apple') {
      const barFrame = this.app.frames['beam_solid'] || this.app.frames['dot'] || null;
      if (barFrame) {
        const hBar = makeSprite(deco, barFrame, bx, by, 14, 4.5, 'BadgePlusH');
        hBar.color = hex('#E88216');
        const vBar = makeSprite(deco, barFrame, bx, by, 4.5, 14, 'BadgePlusV');
        vBar.color = hex('#E88216');
      } else {
        const pg = addG(deco);
        seg(pg, bx - 5.5, by, bx + 5.5, by, hex('#E88216'), 4.5);
        seg(pg, bx, by - 5.5, bx, by + 5.5, hex('#E88216'), 4.5);
      }
    } else if (fruit === 'starfruit') {
      const st = makeSprite(deco, this.app.frames['star'] || null, bx, by, 21, 21, 'BadgeStarRay');
      st.color = hex('#9ACD1C');
    }

    if (isL3) {
      makeSprite(deco, this.app.frames['crown'] || null, 0, this.cellSize * 0.48, this.cellSize * 0.5, undefined, 'Lv3Crown');
    }

    deco.setScale(0.2, 0.2, 1);
    tween(deco).to(0.24, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
  }

  private cellLocal(r: number, c: number): Vec3 {
    const x = -this.span / 2 + c * this.stepPx + this.cellSize / 2;
    const y = this.span / 2 - r * this.stepPx - this.cellSize / 2;
    return new Vec3(x, y, 0);
  }

  private createFruitNode(fruit: FruitType, r: number, c: number, fromRow?: number): Node {
    const p = fromRow !== undefined ? this.cellLocal(fromRow, c) : this.cellLocal(r, c);
    const n = makeNode('Fruit_' + fruit, this.fruitLayer, p.x, p.y, this.cellSize, this.cellSize);
    const dotFrame = this.app.frames['dot'] || null;
    if (dotFrame) {
      const sh = makeSprite(n, dotFrame, 0, -this.cellSize * 0.34, this.cellSize * 0.68, this.cellSize * 0.22, 'Shadow');
      sh.color = new Color(74, 43, 16, 62);
    }
    makeSprite(n, this.app.frames[fruit] || null, 0, 0, this.cellSize * 0.91, this.cellSize * 0.91, 'Icon');
    this.nodeFruit.set(n, fruit);
    return n;
  }

  private createObstacleNode(type: ObstacleType, r: number, c: number): Node {
    const pos = this.cellLocal(r, c);
    const parent = type === 'vine' ? this.fxBoardLayer : this.ringLayer;
    const node = makeNode(type === 'rock' ? 'RockNode' : 'VineNode', parent, pos.x, pos.y, this.cellSize, this.cellSize);
    if (type === 'rock') {
      const g = addG(node);
      rr(g, 0, 0, this.cellSize - 4, this.cellSize - 4, 10, hex('#7F8C8D'), hex('#2C3E50'), 3);
      makeLabel(node, '石', 0, 0, { fontSize: Math.floor(this.cellSize * 0.45), color: hex('#ECF0F1'), bold: true });
    } else if (type === 'vine') {
      const g = addG(node);
      rr(g, 0, 0, this.cellSize - 2, this.cellSize - 2, 12, new Color(39, 174, 96, 55), hex('#1E8449'), 6);
      makeLabel(node, '藤', 0, 0, { fontSize: Math.floor(this.cellSize * 0.34), color: hex('#1E8449'), bold: true });
    }
    return node;
  }

  private buildInitialFruits(): void {
    for (const n of this.nodeFruit.keys()) {
      if (n.isValid) n.destroy();
    }
    this.nodeFruit.clear();
    this.viewSpecialKinds.clear();
    for (let r = 0; r < this.obstacleNodes.length; r++) {
      for (let c = 0; c < (this.obstacleNodes[r]?.length || 0); c++) {
        const n = this.obstacleNodes[r]?.[c];
        if (n && n.isValid) n.destroy();
      }
    }
    this.fruitLayer.removeAllChildren();
    this.views = Array.from({ length: this.level.rows }, () => Array<Node | null>(this.level.cols).fill(null));
    this.obstacleNodes = Array.from({ length: this.level.rows }, () => Array<Node | null>(this.level.cols).fill(null));

    for (let r = 0; r < this.level.rows; r++) {
      for (let c = 0; c < this.level.cols; c++) {
        const obs = this.engine.obstacles ? this.engine.obstacles[r][c] : 'none';
        if (obs === 'rock') {
          this.views[r][c] = null;
          this.obstacleNodes[r][c] = this.createObstacleNode('rock', r, c);
        } else {
          const f = this.engine.grid[r][c]!;
          const node = this.createFruitNode(f, r, c);
          this.views[r][c] = node;
          const spKind = this.engine.specials ? this.engine.specials[r][c] : null;
          if (spKind) {
            this.viewSpecialKinds.set(node, spKind);
            this.applySpecialDeco(node, spKind, f);
          }
          if (obs === 'vine') {
            this.obstacleNodes[r][c] = this.createObstacleNode('vine', r, c);
          }
        }
      }
    }
  }

  private resetRunningCounters(): void {
    this.runningCollected = {};
    for (const g of this.level.goals) this.runningCollected[g.fruit] = 0;
    this.runningScore = 0;
  }

  /** 连胜开局奖励：在棋盘随机普通水果上放 1~2 个 1 级果力棋子。 */
  private applyStartBoosters(count: number): void {
    const rng = new SeededRng(((this.attemptSeed ^ 0x51f15e) + this.level.id * 97) >>> 0);
    const cells: Pos[] = [];
    for (let r = 0; r < this.level.rows; r++) {
      for (let c = 0; c < this.level.cols; c++) {
        if (this.engine.grid[r][c] && this.engine.specials[r][c] === 'none' && !this.engine.frozen[r][c]) cells.push({ r, c });
      }
    }
    for (let i = cells.length - 1; i > 0; i--) {
      const j = rng.int(i + 1);
      const t = cells[i];
      cells[i] = cells[j];
      cells[j] = t;
    }
    const grant = Math.min(count, cells.length);
    for (let i = 0; i < grant; i++) {
      this.engine.specials[cells[i].r][cells[i].c] = 'power';
    }
    this.startBoostersGranted = grant;
  }

  /** 在新水果解锁关固定放 count 个指定水果的 1 级果力棋子。 */
  private grantSpecificStarterSpecial(fruit: FruitType, count: number): void {
    const rng = new SeededRng((20261100 + this.level.id * 131) >>> 0);
    const cells: Pos[] = [];
    for (let r = 1; r < this.level.rows - 1; r++) {
      for (let c = 1; c < this.level.cols - 1; c++) {
        if (this.engine.grid[r][c] && this.engine.specials[r][c] === 'none' && !this.engine.frozen[r][c]) cells.push({ r, c });
      }
    }
    for (let i = cells.length - 1; i > 0; i--) {
      const j = rng.int(i + 1);
      const t = cells[i]; cells[i] = cells[j]; cells[j] = t;
    }
    let placed = 0;
    for (let i = 0; i < cells.length && placed < count; i++) {
      const p = cells[i];
      const prevF = this.engine.grid[p.r][p.c];
      this.engine.grid[p.r][p.c] = fruit;
      // Never create a pre-existing 3+ match just by placing the welcome gift.
      if (findMatchGroups(this.engine.grid).length > 0) {
        this.engine.grid[p.r][p.c] = prevF;
        continue;
      }
      this.engine.specials[p.r][p.c] = 'power';
      placed++;
    }
  }

  /** 自然灾害首次登场（21/41/61/81 关）时弹出一次性的灾害说明卡，避免只看底部小字看不懂。 */
  private showHazardIntroModal(hazard: string): void {
    const data: Record<string, { title: string; icon: string; tint: Color; border: Color; lines: string[] }> = {
      typhoon: {
        title: '新灾害 · 台风来袭！', icon: 'icon_typhoon', tint: hex('#DDF2FF'), border: hex('#5BB8E8'),
        lines: ['每隔几步刮起强台风，把一整行水果横向吹移一格！', '被风吹成的连线会免费连锁消除（助攻！）。', '对策：提前留意边缘排布，被吹乱也别慌。'],
      },
      rain: {
        title: '新灾害 · 暴雨洪汛！', icon: 'water_drop', tint: hex('#DCF5FF'), border: hex('#4FB6F5'),
        lines: ['暴雨会不断制造蓝色积水格（水滴标记）。', '在积水格上消除水果（或果力炸、锤子敲）即可排干。', '对策：优先消除积水格，完成水滴排干目标！'],
      },
      hail: {
        title: '新灾害 · 冰雹寒潮！', icon: 'icon_hail', tint: hex('#E6F7FF'), border: hex('#7FD8FF'),
        lines: ['冰雹会冻住水果，裹上冰壳的水果不能交换移动。', '交换冰壳水果会弹回（不扣步数）。', '对策：和外面 2 个同色连成 3 个或用果力炸碎解冻！'],
      },
      lightning: {
        title: '新灾害 · 雷暴落雷！', icon: 'icon_lightning', tint: hex('#FFF5D6'), border: hex('#F5C53A'),
        lines: ['带紫金光圈和闪电牌的格子是「雷击落点预警」。', '到结算步还在预警格上的水果会被劈掉且不计入目标！', '对策：看到雷警提前一步把上面的水果换走躲开！'],
      },
    };
    const d = data[hazard];
    if (!d) return;
    const m = openModal(this.app.modalLayer, 600, 650, {
      closeOnBackdrop: false,
      onClosed: () => {
        this.app.save.data.tutorialDone['hazard_intro_' + hazard] = true;
        this.app.save.persist();
        if (this.modalHandle === m) this.modalHandle = null;
        if (!this.destroyed && this.engine.status === 'playing') this.inputLocked = false;
      },
    });
    this.modalHandle = m;
    const box = m.box;
    makeSlicedSprite(box, 'skin_blue', 0, 248, 430, 66, 58, 'HzTitleSkin');
    makeLabel(box, d.title, 0, 248, { fontSize: 29, color: hex('#FFFFFF'), outlineColor: hex('#245B7A'), outlineWidth: 4, width: 400 });
    const card = makeNode('HzCardBg', box, 0, -26, 528, 200);
    rr(addG(card), 0, 0, 528, 200, 26, d.tint, d.border, 3);
    const badge = makeNode('HzBadge', box, 0, 130, 96, 96);
    circle(addG(badge), 0, 0, 44, hex('#FFFFFF'), d.border, 4);
    makeSprite(box, this.app.frames[d.icon] || this.app.frames['star_gold'] || null, 0, 130, 72, 72, 'HzIcon');
    d.lines.forEach((t, i) => {
      makeLabel(box, t, 0, 24 - i * 44, { fontSize: 20, color: hex('#3E2A18'), bold: i === 2, width: 492, wrap: true, lineHeight: 27 });
    });
    makeButton(box, {
      id: 'hazard_intro_ok',
      x: 0,
      y: -236,
      w: 320,
      h: 84,
      text: '明白啦，闯关！',
      fontSize: 27,
      skin: 'skin_gold',
      bg: PAL.gold,
      textColor: hex('#5E3B12'),
      onClick: () => {
        this.app.save.data.tutorialDone['hazard_intro_' + hazard] = true;
        this.app.save.persist();
        this.modalHandle = null;
        m.close(true);
        if (!this.destroyed && this.engine.status === 'playing' && !this.app.isModalOpen()) this.inputLocked = false;
      },
    });
  }

  private applyMovesLabelColor(moves: number): void {
    this.movesLabel.color = moves > 0 && moves <= 3
      ? hex('#FF4F5E')
      : moves > 0 && moves <= 5
        ? hex('#FFB347')
        : hex('#FFF2CC');
  }

  private triggerAmbientFruitPulse(): void {
    const specials: Pos[] = [];
    const normals: Pos[] = [];
    for (let r = 0; r < this.engine.rows; r++) {
      for (let c = 0; c < this.engine.cols; c++) {
        if (this.selectedCell && this.selectedCell.r === r && this.selectedCell.c === c) continue;
        if (this.engine.frozen[r]?.[c]) continue;
        const n = this.views[r]?.[c];
        if (!n || !n.isValid) continue;
        if (this.engine.specials[r]?.[c] && this.engine.specials[r][c] !== 'none') specials.push({ r, c });
        else normals.push({ r, c });
      }
    }
    const pool = specials.length > 0 && Math.random() < 0.7 ? specials : normals;
    if (pool.length === 0) return;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    const node = this.views[pick.r]?.[pick.c];
    const icon = node && node.isValid ? node.getChildByName('Icon') : null;
    if (!icon || !icon.isValid) return;
    Tween.stopAllByTarget(icon);
    tween(icon)
      .to(0.11, { scale: new Vec3(1.07, 0.94, 1) }, { easing: 'quadOut' })
      .to(0.13, { scale: new Vec3(0.97, 1.06, 1) }, { easing: 'quadOut' })
      .to(0.14, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
      .start();
  }

  private syncHudFromEngine(initial = false): void {
    this.movesLabel.string = String(this.engine.movesLeft);
    this.applyMovesLabelColor(this.engine.movesLeft);
    this.scoreLabel.string = String(this.engine.score);
    this.runningScore = this.engine.baseScore;
    for (const k of Object.keys(this.engine.collected)) this.runningCollected[k] = this.engine.collected[k] || 0;
    this.refreshGoalChips(this.runningCollected);
    this.drawStarBar(this.engine.score);
    if (!initial) {
      Tween.stopAllByTarget(this.movesLabel.node);
      tween(this.movesLabel.node)
        .to(0.08, { scale: new Vec3(1.2, 1.2, 1) })
        .to(0.12, { scale: new Vec3(1, 1, 1) })
        .start();
    }
  }



  private refreshGoalChips(counts: Record<string, number>): void {
    this.level.goals.forEach((g, i) => {
      const chip = this.goalChips[i];
      if (!chip) return;
      const wasDone = chip.check.active;
      const cur = Math.min(g.count, counts[g.fruit] || 0);
      const done = cur >= g.count;
      chip.label.string = done ? '0' : String(g.count - cur);
      chip.label.color = done ? hex('#2E8B32') : hex('#4D2C12');
      chip.check.active = done;
      if (chip.bar && chip.barW) {
        chip.bar.clear();
      }

      if (done && !wasDone) {
        this.app.sound.play('star', 0.85, 120);
        const chipNode0 = chip.rootNode || chip.check.parent;
        if (chipNode0) {
          const world = chipNode0.getComponent(UITransform)!.convertToWorldSpaceAR(new Vec3(0, 0, 0));
          const local = this.root.getComponent(UITransform)!.convertToNodeSpaceAR(world);
          for (let k = 0; k < 6; k++) {
            const ang = (k / 6) * Math.PI * 2;
            const st = makeSprite(this.root, this.app.frames['star'] || null, local.x, local.y, 22, 22, 'GoalDoneSpark');
            st.color = hex('#FFD84D');
            const op = st.node.addComponent(UIOpacity);
            tween(st.node).to(0.4, { position: new Vec3(local.x + Math.cos(ang) * 52, local.y + Math.sin(ang) * 40, 0), scale: new Vec3(0.3, 0.3, 1), angle: 90 }).call(() => {
              if (st.node.isValid) st.node.destroy();
            }).start();
            tween(op).to(0.4, { opacity: 0 }).start();
          }
        }
      }
      if (done && !wasDone) {
        const chipNode = chip.rootNode || chip.check.parent;
        if (chipNode) {
          Tween.stopAllByTarget(chipNode);
          tween(chipNode).to(0.1, { scale: new Vec3(1.14, 1.14, 1) }).to(0.16, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
        }
      }
    });
  }


  private drawStarBar(score: number): void {
    let lit = 0;
    if (this.engine.status === 'won' && score >= this.engine.baseScore + this.engine.remainingBonus) {
      lit = this.engine.stars;
    } else {
      lit = score >= this.level.star3 ? 3 : score >= this.level.star2 ? 2 : score >= this.level.star2 * 0.45 ? 1 : 0;
    }
    const gold = this.app.frames['star_gold'] || null;
    const empty = this.app.frames['star_empty'] || null;
    this.starSprites.forEach((sp, i) => {
      if (!sp || !sp.node.isValid) return;
      const shouldGold = i < lit;
      const prevIsGold = sp.spriteFrame === gold;
      sp.spriteFrame = shouldGold ? gold : empty;
      if (shouldGold && !prevIsGold && this.lastStarBarLit >= 0) {
        Tween.stopAllByTarget(sp.node);
        tween(sp.node).to(0.12, { scale: new Vec3(1.45, 1.45, 1) }).to(0.16, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
        this.app.sound.play('star', 0.55, 180);
      }
    });
    this.lastStarBarLit = lit;

    // Ladybug cursor crawls along branch with score progress
    if (this.ladybugNode && this.ladybugNode.isValid) {
      const frac = Math.max(0, Math.min(1, score / this.level.star3));
      const lx = -108 + frac * 198;
      const ly = 8 + Math.sin(frac * Math.PI) * 4 - frac * 4;
      Tween.stopAllByTarget(this.ladybugNode);
      tween(this.ladybugNode).to(0.35, { position: new Vec3(lx, ly, 0) }, { easing: 'quadOut' }).start();
    }
  }


  private drawSelectionRing(cell: Pos | null): void {
    Tween.stopAllByTarget(this.selectRing);
    this.selectRing.setScale(1, 1, 1);
    if (this.selectedViewNode && this.selectedViewNode.isValid) {
      const oldIcon = this.selectedViewNode.getChildByName('Icon');
      if (oldIcon) Tween.stopAllByTarget(oldIcon);
      if (oldIcon && oldIcon.isValid) tween(oldIcon).to(0.1, { scale: new Vec3(1, 1, 1) }).start();
    }
    this.selectedViewNode = null;

    const g = addG(this.selectRing);
    g.clear();
    if (!cell) return;
    const lp = this.cellLocal(cell.r, cell.c);
    circle(g, lp.x, lp.y, this.cellSize * 0.52, null, hex('#9DEBFF', 170), 9);
    circle(g, lp.x, lp.y, this.cellSize * 0.52, null, hex('#FFFFFF'), 3.5);
    tween(this.selectRing).repeatForever(
      tween<Node>().to(0.5, { scale: new Vec3(1.05, 1.05, 1) }, { easing: 'sineInOut' }).to(0.5, { scale: new Vec3(1, 1, 1) }, { easing: 'sineInOut' })
    ).start();
  }

  private drawHintRing(cells: Pos[]): void {
    const g = this.hintRing.getComponent(Graphics) || addG(this.hintRing);
    g.clear();
    if (cells.length === 0) {
      this.hintActive = false;
      return;
    }
    for (const cell of cells) {
      const p = this.cellLocal(cell.r, cell.c);
      rr(g, p.x, p.y, this.cellSize + 10, this.cellSize + 10, 20, null, hex('#FFF6D6'), 8);
      rr(g, p.x, p.y, this.cellSize + 10, this.cellSize + 10, 20, null, hex('#FFB53F'), 4.5);
    }
    this.hintActive = true;
  }

  // ---------------------------------------------------------------------------
  // Input
  // ---------------------------------------------------------------------------

  private bindBoardInput(): void {
    this.boardRoot.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
      e.propagationStopped = true;
      this.idleTimer = 0;
      if (this.inputLocked || this.engine.status !== 'playing' || this.app.isModalOpen() || this.app.paused) {
        this.touchDownCell = null;
        return;
      }
      const loc = e.getUILocation();
      this.touchDownLoc = loc.clone();
      const local = this.boardRoot.getComponent(UITransform)!.convertToNodeSpaceAR(new Vec3(loc.x, loc.y, 0));
      this.touchDownCell = this.localToCell(local.x, local.y);
      this.swiped = false;
    });

    this.boardRoot.on(Node.EventType.TOUCH_MOVE, (e: EventTouch) => {
      if (!this.touchDownCell || this.swiped || this.inputLocked || this.hammerMode) return;
      const loc = e.getUILocation();
      const dx = loc.x - this.touchDownLoc.x;
      const dy = loc.y - this.touchDownLoc.y;
      if (Math.hypot(dx, dy) < this.cellSize * 0.42) return;
      const base = this.touchDownCell;
      let target: Pos;
      if (Math.abs(dx) > Math.abs(dy)) target = { r: base.r, c: base.c + (dx > 0 ? 1 : -1) };
      else target = { r: base.r + (dy > 0 ? -1 : 1), c: base.c };
      this.swiped = true;
      this.touchDownCell = null;
      if (target.r < 0 || target.r >= this.level.rows || target.c < 0 || target.c >= this.level.cols) return;
      this.selectedCell = null;
      this.drawSelectionRing(null);
      void this.attemptSwap(base, target);
    });

    this.boardRoot.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
      e.propagationStopped = true;
      if (!this.touchDownCell || this.swiped) {
        this.touchDownCell = null;
        return;
      }
      const cell = this.touchDownCell;
      this.touchDownCell = null;
      if (this.inputLocked || this.engine.status !== 'playing') return;
      this.handleTapCell(cell);
    });

    this.boardRoot.on(Node.EventType.TOUCH_CANCEL, () => {
      this.touchDownCell = null;
      this.swiped = false;
    });
  }

  private localToCell(lx: number, ly: number): Pos | null {
    const left = -this.span / 2;
    const top = this.span / 2;
    const c = Math.floor((lx - left) / this.stepPx);
    const r = Math.floor((top - ly) / this.stepPx);
    if (r < 0 || r >= this.level.rows || c < 0 || c >= this.level.cols) return null;
    return { r, c };
  }

  private handleTapCell(cell: Pos): void {
    this.app.sound.play('pop', 0.45, 40);
    if (this.hammerMode) {
      if (this.guideActive && this.guideKind === 'swap') {
        showToast(this.app, '新手引导中先跟着手势交换哦');
        this.hammerMode = false;
        if (this.hammerGlowNode) this.hammerGlowNode.active = false;
        return;
      }
      void this.useHammerAt(cell);
      return;
    }

    // Tutorial guided-swap restriction
    if (this.guideActive && this.guideKind === 'swap') {
      const gs = this.currentSwapGuide();
      if (gs) {
        const inGuide = samePos(cell, gs.a) || samePos(cell, gs.b);
        if (!inGuide) {
          this.tutorial.nudgeHint();
          return;
        }
        if (this.selectedCell && !samePos(this.selectedCell, cell) && samePos(this.selectedCell, this.otherGuidedCell(cell, gs))) {
          const a = this.selectedCell;
          this.selectedCell = null;
          this.drawSelectionRing(null);
          void this.attemptSwap(a, cell);
          return;
        }
        this.selectCellVisual(cell);
        return;
      }
    }

    if (this.selectedCell) {
      if (samePos(this.selectedCell, cell)) {
        this.selectedCell = null;
        this.drawSelectionRing(null);
        return;
      }
      if (Math.abs(this.selectedCell.r - cell.r) + Math.abs(this.selectedCell.c - cell.c) === 1) {
        const a = this.selectedCell;
        this.selectedCell = null;
        this.drawSelectionRing(null);
        void this.attemptSwap(a, cell);
        return;
      }
    }
    this.selectCellVisual(cell);
  }

  private otherGuidedCell(cell: Pos, gs: { a: Pos; b: Pos }): Pos {
    return samePos(cell, gs.a) ? gs.b : gs.a;
  }


  private selectCellVisual(cell: Pos): void {
    this.selectedCell = cell;
    this.drawSelectionRing(cell);
    const n = this.views[cell.r][cell.c];
    if (n && n.isValid) {
      this.selectedViewNode = n;
      const icon = n.getChildByName('Icon');
      if (icon) {
        Tween.stopAllByTarget(icon);
        // Q 弹果冻选中挤压与回弹
        tween(icon)
          .to(0.06, { scale: new Vec3(1.13, 0.89, 1) }, { easing: 'quadOut' })
          .to(0.08, { scale: new Vec3(0.95, 1.15, 1) }, { easing: 'quadOut' })
          .to(0.10, { scale: new Vec3(1.11, 1.11, 1) }, { easing: 'backOut' })
          .start();
      }
    }
  }

  private currentSwapGuide(): Extract<GuideStep, { kind: 'swap' }> | null {
    if (!this.guideActive) return null;
    const st = this.guideSteps[this.guideIndex];
    return st && st.kind === 'swap' ? st : null;
  }

  // ---------------------------------------------------------------------------
  // Tutorial state machine
  // ---------------------------------------------------------------------------

  private toGuideSpace(localInBoard: Vec3): { x: number; y: number } {
    const ut = this.boardRoot.getComponent(UITransform)!;
    const world = ut.convertToWorldSpaceAR(localInBoard);
    const gUt = this.app.guideLayer.getComponent(UITransform)!;
    const local = gUt.convertToNodeSpaceAR(world);
    return { x: local.x, y: local.y };
  }

  private showCurrentGuideStep(): void {
    if (this.destroyed) return;
    if (!this.guideActive || this.guideIndex >= this.guideSteps.length) {
      this.finishGuide(true);
      return;
    }
    const step = this.guideSteps[this.guideIndex];
    if (step.kind === 'dialog') {
      this.guideKind = 'dialog';
      this.inputLocked = true;
      this.drawHintRing([]);
      this.tutorial.showDialog(step.mascot, step.title, step.text, step.button);
    } else if (step.kind === 'swap') {
      this.guideKind = 'swap';
      this.inputLocked = false;
      this.selectedCell = null;
      this.drawSelectionRing(null);
      this.drawHintRing([]);
      const aS = this.toGuideSpace(this.cellLocal(step.a.r, step.a.c));
      const bS = this.toGuideSpace(this.cellLocal(step.b.r, step.b.c));
      // Scale cell size to guide space using world scale approximation: guideLayer is unscaled 1:1 with boardRoot's parent.
      this.tutorial.showSwap(step.mascot, step.text, aS, bS, this.cellSize);
    } else {
      this.finishGuide(true);
    }
  }

  private onGuideDialogNext(): void {
    if (!this.guideActive || this.guideKind !== 'dialog') return;
    this.guideIndex++;
    this.showCurrentGuideStep();
  }

  skipGuide(): void {
    if (!this.guideActive) return;
    this.finishGuide(true);
    showToast(this.app, '已跳过引导，自由发挥吧！');
  }

  private finishGuide(markDone: boolean): void {
    this.guideActive = false;
    this.guideKind = markDone ? 'free' : 'none';
    this.tutorial.hideAll();
    if (markDone) {
      this.app.save.data.tutorialDone[String(this.level.id)] = true;
      this.app.save.persist();
    }
    if (this.engine.status === 'playing' && !this.modalHandle) this.inputLocked = false;
  }

  // ---------------------------------------------------------------------------
  // Swap execution & cascade animations
  // ---------------------------------------------------------------------------

  async attemptSwap(a: Pos, b: Pos): Promise<void> {
    if (this.destroyed || this.engine.status !== 'playing') return;
    if (Math.abs(a.r - b.r) + Math.abs(a.c - b.c) !== 1) return;
    if (this.inputLocked) {
      // Input pre-buffering (Royal Match style): queue the latest valid swipe during cascades
      if (!this.guideActive && !this.hammerMode && !this.app.isModalOpen()) {
        this.pendingSwap = { a: { r: a.r, c: a.c }, b: { r: b.r, c: b.c } };
      }
      return;
    }
    this.pendingSwap = null;

    if (this.guideActive && this.guideKind === 'swap') {
      const gs = this.currentSwapGuide();
      if (gs) {
        const matchesGuide =
          (samePos(a, gs.a) && samePos(b, gs.b)) || (samePos(a, gs.b) && samePos(b, gs.a));
        if (!matchesGuide) {
          this.tutorial.nudgeHint();
          this.app.sound.play('pop', 0.5);
          return;
        }
      }
    }

    this.inputLocked = true;
    this.idleTimer = 0;
    this.drawHintRing([]);
    this.drawSelectionRing(null);

    // Snapshot running counters before engine applies outcome.
    this.runningScore = this.engine.baseScore;
    for (const g of this.level.goals) this.runningCollected[g.fruit] = this.engine.collected[g.fruit] || 0;

    const outcome = this.engine.trySwap(a, b);
    this.lastMovePowers = outcome.valid ? outcome.powers : [];
    if (!outcome.valid) {
      await this.animateInvalidSwap(a, b);
      if (!this.destroyed) {
        this.inputLocked = false;
        const ps = this.pendingSwap;
        this.pendingSwap = null;
        if (ps && !this.app.isModalOpen() && this.engine.status === 'playing') {
          void this.attemptSwap(ps.a, ps.b);
        }
      }
      return;
    }

    await this.runValidSwapAnimations(a, b, outcome);
    if (this.destroyed) return;
    if (outcome.hazardEvents && outcome.hazardEvents.length > 0) {
      this.playHazardBannerAndVfx(outcome.hazardEvents);
    }
    await this.finishMoveFlow(outcome);
  }

  private async finishMoveFlow(outcome: SwapOutcome): Promise<void> {
    // Tutorial advance after guided swap completes.
    if (this.guideActive && this.guideKind === 'swap') {
      this.guideIndex++;
      this.showCurrentGuideStep();
    }

    if (outcome.status === 'won') {
      await this.handleWin();
      return;
    }
    if (outcome.status === 'lost') {
      this.handleLose();
      return;
    }

    if (outcome.reshuffled) {
      this.rebuildFromEngineGrid();
      showToast(this.app, '没有可消除组合 · 果篮自动洗牌（不扣步）');
      await this.wait(0.35);
      if (this.destroyed) return;
    }

    // High-score celebration (non-blocking for T1/T2, T3 modal pauses input briefly).
    if (!outcome.powers.some((p) => p.combo)) {
      this.evaluateCelebration(outcome.scoreGained, this.engine.baseScore);
    }

    // Unlock input unless modal or tutorial dialog opened.
    if (!this.app.isModalOpen() && this.engine.status === 'playing') {
      if (this.guideActive && this.guideKind === 'dialog') {
        this.inputLocked = true;
        this.pendingSwap = null;
      } else {
        this.inputLocked = false;
        const ps = this.pendingSwap;
        this.pendingSwap = null;
        if (ps && !this.guideActive && !this.hammerMode) {
          void this.attemptSwap(ps.a, ps.b);
        }
      }
    }
  }


  private finishingPaceMul(): number {
    if (this.bonusSpeedMultiplier > 1) return 1 / this.bonusSpeedMultiplier;
    return this.engine.status !== 'playing' ? 0.6 : 1;
  }

  private async animateStepsList(steps: CascadeStep[]): Promise<void> {
    for (const step of steps) {
      if (this.destroyed) return;
      if (step.rebuildFromGrid) {
        this.applyWindShiftToViews(step.rebuildFromGrid, step.windShift);
        await this.wait(0.23);
        if (this.destroyed) return;
      }
      if (step.powers.length > 0) {
        this.playPowerEffects(step.powers);
        await this.wait(0.11 * this.finishingPaceMul());
        if (this.destroyed) return;
      }
      await this.animateClearStep(step);
      if (this.destroyed) return;
      await this.animateGravityStep(step);
    }
  }


  private async animateInvalidSwap(a: Pos, b: Pos): Promise<void> {
    const na = this.views[a.r][a.c];
    const nb = this.views[b.r][b.c];
    const pa = this.cellLocal(a.r, a.c);
    const pb = this.cellLocal(b.r, b.c);
    this.app.sound.play('pop', 0.7);
    if (this.engine.frozen[a.r][a.c] || this.engine.frozen[b.r][b.c]) {
      showToast(this.app, '水果被冰雹冻住了！同色三连或果力可解冻');
    }
    if (na && nb && na.isValid && nb.isValid) {
      tween(na).to(0.11, { position: pb }, { easing: 'quadOut' }).start();
      tween(nb).to(0.11, { position: pa }, { easing: 'quadOut' }).start();
      await this.wait(0.12);
      if (this.destroyed) return;
      tween(na).to(0.13, { position: pa }, { easing: 'backOut' }).start();
      tween(nb).to(0.13, { position: pb }, { easing: 'backOut' }).start();
      const sa = this.engine.specials[a.r]?.[a.c] || 'none';
      const sb = this.engine.specials[b.r]?.[b.c] || 'none';
      const hintTxt = (sa !== 'none') !== (sb !== 'none')
        ? '特效需凑 3 个同色连线，或与另一特效对换'
        : '3 个同色连线才能消';
      this.spawnFloatText(hintTxt, (pa.x + pb.x) / 2, (pa.y + pb.y) / 2 + 26, hex('#5A3418'), 19);
      await this.wait(0.14);
      if (this.destroyed) return;
      // Tiny tactile horizontal wiggle + jelly squash after bounce back
      const baseA = na.position.x, baseB = nb.position.x;
      tween(na).to(0.035, { position: new Vec3(baseA - 6, pa.y, 0), scale: new Vec3(1.06, 0.94, 1) }).to(0.035, { position: new Vec3(baseA + 6, pa.y, 0), scale: new Vec3(0.96, 1.05, 1) }).to(0.04, { position: new Vec3(baseA, pa.y, 0), scale: new Vec3(1, 1, 1) }).start();
      tween(nb).to(0.035, { position: new Vec3(baseB + 6, pb.y, 0), scale: new Vec3(1.06, 0.94, 1) }).to(0.035, { position: new Vec3(baseB - 6, pb.y, 0), scale: new Vec3(0.96, 1.05, 1) }).to(0.04, { position: new Vec3(baseB, pb.y, 0), scale: new Vec3(1, 1, 1) }).start();
      await this.wait(0.11);
    }
  }

  private async runValidSwapAnimations(a: Pos, b: Pos, outcome: SwapOutcome): Promise<void> {
    const na = this.views[a.r][a.c];
    const nb = this.views[b.r][b.c];
    const pa = this.cellLocal(a.r, a.c);
    const pb = this.cellLocal(b.r, b.c);
    this.app.sound.play('swap', 0.8);
    // Clear tutorial overlay immediately so fruit-power VFX are unobstructed.
    if (this.guideActive && this.guideKind === 'swap') {
      this.tutorial.hideAll();
    }
    if (na && nb && na.isValid && nb.isValid) {
      this.views[a.r][a.c] = nb;
      this.views[b.r][b.c] = na;
      tween(na).to(0.18, { position: pb }, { easing: 'quadOut' }).start();
      tween(nb).to(0.18, { position: pa }, { easing: 'quadOut' }).start();
      await this.wait(0.18);
      if (this.destroyed) return;
    }

    // Moves HUD immediate update with two-tier low-moves warning (<6 warm amber, <=3 red urgency pulse)
    this.movesLabel.string = String(this.engine.movesLeft);
    const isUrgent = this.engine.movesLeft > 0 && this.engine.movesLeft <= 3;
    const isWarn = this.engine.movesLeft > 3 && this.engine.movesLeft <= 5;
    this.applyMovesLabelColor(this.engine.movesLeft);
    Tween.stopAllByTarget(this.movesLabel.node);
    const popScale = isUrgent ? 1.36 : isWarn ? 1.28 : 1.20;
    tween(this.movesLabel.node)
      .to(0.08, { scale: new Vec3(popScale, popScale, 1) }, { easing: 'quadOut' })
      .to(0.16, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
      .start();

    await this.animateStepsList(outcome.steps);
    if (this.destroyed) return;

    // Ensure visual board exactly matches engine grid.
    this.syncViewsWithEngine();
    this.movesLabel.string = String(this.engine.movesLeft);
    this.refreshGoalChips(this.runningCollected);
  }



  private playPowerEffects(powers: PowerEvent[]): void {
    const playedSounds = new Set<string>();
    const hasMega = powers.some((p) => p.combo === 'same');
    const hasMegaPair = powers.some((p) => p.comboTier === 'l3_l3' || p.megaPair);
    const hasL3L2 = !hasMegaPair && powers.some((p) => p.comboTier === 'l3_l2');
    const hasMix = powers.some((p) => p.combo === 'mix');
    const bigFocus = hasMegaPair || hasL3L2 || hasMega;
    if (bigFocus) {
      // 压暗遮罩仅留给高光组合技（Lv3+Lv3 / Lv3+Lv2 / 同色合体），普通单特效保持棋盘明亮清晰
      const dimAlpha = hasMegaPair ? 155 : hasL3L2 ? 115 : 95;
      const dimHold = hasMegaPair ? 0.42 : hasL3L2 ? 0.28 : 0.22;
      const hitMs = hasMegaPair ? 80 : hasL3L2 ? 55 : 42;
      this.vfx.playDimFocus(dimAlpha, dimHold);
      this.vfx.hitStop(hitMs);
    }
    this.app.sound.vibrate(bigFocus ? 'heavy' : 'medium');

    if (hasMegaPair) {
      const mp = powers.find((p) => p.comboTier === 'l3_l3' || p.megaPair)!;
      const corePos = this.cellLocal(mp.core.r, mp.core.c);
      this.app.sound.play('win', 1.0, 200);
      this.app.sound.play('boom', 1.0, 80);
      this.playMegaPairUltimateFx(corePos.x, corePos.y, mp.fruit);
    } else if (hasL3L2) {
      const mp = powers.find((p) => p.comboTier === 'l3_l2')!;
      const corePos = this.cellLocal(mp.core.r, mp.core.c);
      this.app.sound.play('win', 0.8, 180);
      this.app.sound.play('star', 1.0, 60);
      this.playL3L2ComboFx(corePos.x, corePos.y, mp.fruit);
    }

    for (const p of powers) {
      if (!playedSounds.has(p.fruit) && p.fruit === 'watermelon') {
        playedSounds.add(p.fruit);
        const snd = p.fruit === 'watermelon' ? 'boom' : p.fruit === 'banana' ? 'slash' : p.fruit === 'apple' ? 'pine' : 'star';
        this.app.sound.play(snd, 1.0, 60);
      }
    }
    if (hasMega && !hasMegaPair && !hasL3L2) this.app.sound.play('win', 0.75, 200);

    const colorsFor = (fruit: FruitType) => {
      if (fruit === 'watermelon') return { body: hex('#FF3355'), glow: hex('#FF859B') };
      if (fruit === 'banana') return { body: hex('#FFB800'), glow: hex('#FFD85E') };
      if (fruit === 'apple') return { body: hex('#FF4B2B'), glow: hex('#FFA383') };
      if (fruit === 'cherry') return { body: hex('#C91E3B'), glow: hex('#FF859B') };
      return { body: hex('#86C412'), glow: hex('#C8F05A') };
    };

    powers.forEach((p, pIdx) => {
      const pCol = colorsFor(p.fruit);
      const cp = p.fruit === 'starfruit' ? this.cellLocal((this.level.rows - 1) / 2, (this.level.cols - 1) / 2) : this.cellLocal(p.core.r, p.core.c);
      const isMegaP = p.combo === 'same';
      const isL3P = isMegaP || p.level === 3;
      const thick = isL3P ? 58 : p.level === 2 ? 44 : 32;
      const baseDelay = pIdx * 0.035;

      if (p.fruit === 'cherry') {
        this.playCherryDoubleBurst(p, baseDelay);
        return;
      }
      if (p.fruit === 'banana' || p.direction === 'row') {
        this.playBananaBladeSweep(p, baseDelay);
        return;
      }
      if (p.fruit === 'apple' || p.direction === 'col') {
        this.playAppleThunderCleave(p, baseDelay);
        return;
      }
      if (p.fruit === 'lemon' || p.direction === 'cross' || p.direction === 'starburst') {
        this.playLemonSunburst(p, baseDelay);
        return;
      }
      if (p.fruit === 'starfruit' || p.direction === 'x') {
        this.playStarfruitCosmicCross(p, baseDelay);
        return;
      }

      // Core flash & rings & hero glossy fruit emblem
      this.spawnGlowFlash(cp.x, cp.y, pCol.glow, this.cellSize * (isL3P ? 4.4 : p.level === 2 ? 3.3 : 2.5), 0.32, baseDelay);
      this.spawnShockRingSprite(cp.x, cp.y, pCol.body, isL3P ? 4.5 : p.level === 2 ? 3.3 : 2.5, 0.5, baseDelay);
      this.spawnShockRingSprite(cp.x, cp.y, hex('#FFF4B8'), isL3P ? 3.8 : p.level === 2 ? 2.8 : 2.1, 0.44, baseDelay + 0.07);
      this.spawnHeroFruitEmblem(p.fruit, cp.x, cp.y, this.cellSize * (isL3P ? 2.7 : p.level === 2 ? 2.2 : 1.8));

      if (p.fruit === 'watermelon') {
        // Juice splash stamps across all blast cells + multiple expanding rings
        for (const c of p.cells) {
          const lp = this.cellLocal(c.r, c.c);
          const d = Math.hypot(c.r - p.core.r, c.c - p.core.c) * 0.022 + baseDelay;
          this.spawnSplatStamp(lp.x, lp.y, pCol.body, c.r === p.core.r && c.c === p.core.c ? 0 : 1.55, d);
          if ((c.r + c.c) % 3 === 0) this.spawnGlowFlash(lp.x, lp.y, hex('#FFD1D8'), this.cellSize * 1.8, 0.3, d);
        }
        this.burstParticles(cp.x, cp.y, isMegaP ? 36 : 24, ['#FF4760', '#3FAE5A', '#FF8FA3', '#FFE3E7'], this.cellSize * (isMegaP ? 4.2 : 2.6), false);
      } else {
        const segs = this.buildPowerSegments(p);
        for (const s of segs) {
          this.spawnLaserBeam(s.ax, s.ay, s.bx, s.by, pCol.body, pCol.glow, thick, isMegaP ? 0.8 : 0.62, baseDelay);
        }
      }
    });

    // Banner & impact shake（改走 VfxManager，统一衰减震屏）
    const amp = hasMegaPair ? 20 : hasL3L2 ? 15 : hasMega ? 13 : powers.some((p) => p.level >= 3) ? 11 : powers.some((p) => p.level === 2) ? 8 : 5;
    const durS = hasMegaPair ? 0.58 : hasL3L2 ? 0.44 : hasMega ? 0.38 : 0.28;
    this.vfx.shake(amp, durS);

    if (hasMega && !hasMegaPair && !hasL3L2) {
      const mp = powers.find((p) => p.combo === 'same')!;
      this.playMegaFlash(hex('#FFE680'));
      this.showMegaBanner('双核合体 · ' + COMBO_NAMES[mp.fruit] + '！');
      const stamp = makeLabel(this.fxBoardLayer, '合体大招!!', 0, this.span / 2 - 60, {
        fontSize: 52,
        color: hex('#FFE34D'),
        outlineColor: hex('#A82E16'),
        outlineWidth: 9,
        shadow: true,
        width: 560,
      });
      const n = stamp.node;
      const op = n.addComponent(UIOpacity);
      n.setScale(0.2, 0.2, 1);
      tween(n).to(0.2, { scale: new Vec3(1.22, 1.22, 1) }, { easing: 'backOut' }).to(0.1, { scale: new Vec3(1, 1, 1) }).start();
      tween(op).delay(0.85).to(0.3, { opacity: 0 }).call(() => {
        if (n.isValid) n.destroy();
      }).start();
    } else if (hasMix && !hasMegaPair && !hasL3L2) {
      this.showBannerPill('双技齐发 · 双重爆发！', hex('#4FC3E8'), hex('#257A99'), 'skin_blue');
    } else if (!hasMegaPair && !hasL3L2) {
      const first = powers[0];
      const skin = first.fruit === 'watermelon' || first.fruit === 'cherry' ? 'skin_red' : first.fruit === 'banana' ? 'skin_gold' : first.fruit === 'apple' ? 'skin_blue' : 'skin_green';
      let title = '果力爆发！';
      if (first.fruit === 'watermelon') title = first.level === 1 ? '西瓜 3×3 爆破！' : first.level === 2 ? '西瓜 4×4 大爆破！' : '西瓜 6×6 超级爆破！';
      else if (first.fruit === 'banana') title = first.level === 1 ? '香蕉横扫 3 行！' : first.level === 2 ? '香蕉横扫 4 行！' : '香蕉横扫 6 行风暴！';
      else if (first.fruit === 'apple') title = first.level === 1 ? '苹果竖劈 3 列！' : first.level === 2 ? '苹果竖劈 4 列！' : '苹果竖劈 6 列雷霆！';
      else if (first.fruit === 'starfruit') title = first.level === 1 ? '杨桃 4×4 星芒！' : first.level === 2 ? '杨桃 6×6 星芒！' : '杨桃全屏星芒 X！';
      else if (first.fruit === 'cherry') title = first.level === 1 ? '车厘子 2×2 双连炸！' : first.level === 2 ? '车厘子 3×3 双连炸！' : '车厘子 5×5 双连炸！';
      this.showBannerPill(title, PAL.gold, hex('#B56916'), skin);
    }
  }



  /** Seconds after power start at which cell (r,c) should pop, synchronized with the visual wavefront. */
  private powerPopDelay(p: PowerEvent, r: number, c: number): number {
    if (p.bursts && p.bursts.length === 2) {
      const inB1 = p.bursts[0].some((q) => q.r === r && q.c === c);
      return inB1 ? 0 : 0.26;
    }
    if (p.direction === 'row') {
      return Math.min(0.30, Math.abs(c - p.core.c) * 0.04);
    }
    if (p.direction === 'col') {
      let minR = r;
      for (const q of p.cells) if (q.r < minR) minR = q.r;
      return Math.min(0.30, Math.max(0, r - minR) * 0.032);
    }
    if (p.fruit === 'starfruit' || p.direction === 'x') {
      return Math.min(0.30, Math.hypot(r - (this.level.rows - 1) / 2, c - (this.level.cols - 1) / 2) * 0.048);
    }
    return Math.min(0.18, Math.hypot(r - p.core.r, c - p.core.c) * 0.028);
  }

  /** Curved slash ribbon sprite that extends from (ax,ay) along angleDeg to length len, then contracts & fades. */
  private spawnSlashRibbon(ax: number, ay: number, angleDeg: number, len: number, width: number, glowTint: Color, delay: number, hold: number): void {
    const n = makeNode('SlashRibbon', this.fxBoardLayer, ax, ay, len, width * 2);
    const ut = n.getComponent(UITransform);
    if (ut) ut.setAnchorPoint(0, 0.5);
    n.angle = angleDeg;

    const halo = makeSprite(n, this.app.frames['slash_ribbon'] || this.app.frames['beam_glow'] || null, len / 2, 0, len, width * 1.55, 'RibbonHalo');
    halo.color = glowTint;
    makeSprite(n, this.app.frames['slash_ribbon'] || null, len / 2, 0, len, width, 'RibbonCore');

    const op = n.addComponent(UIOpacity);
    n.setScale(0.02, 0.25, 1);
    tween(n)
      .delay(delay)
      .to(0.12, { scale: new Vec3(1.05, 1.14, 1) }, { easing: 'quadOut' })
      .to(0.06, { scale: new Vec3(1, 1, 1) }, { easing: 'quadInOut' })
      .delay(hold)
      .to(0.18, { scale: new Vec3(1.02, 0.04, 1) }, { easing: 'quadIn' })
      .call(() => { if (n.isValid) n.destroy(); })
      .start();
    tween(op).delay(delay + 0.18 + hold).to(0.18, { opacity: 0 }).start();
  }

  /** Spinning golden crescent blade with glow halo and sparkle trail along path. */
  private spawnBladeFly(ax: number, ay: number, bx: number, by: number, size: number, dur: number, delay: number, spinDeg: number): void {
    const n = makeSprite(this.fxBoardLayer, this.app.frames['moon_blade'] || null, ax, ay, size, size, 'MoonBladeFly').node;
    const op = n.addComponent(UIOpacity);
    n.angle = spinDeg > 0 ? -25 : 205;
    n.setScale(0.6, 0.6, 1);
    tween(n).delay(delay).to(dur, { position: new Vec3(bx, by, 0), angle: n.angle + spinDeg, scale: new Vec3(1, 1, 1) }, { easing: 'quadOut' }).call(() => {
      if (n.isValid) n.destroy();
    }).start();
    tween(op).delay(delay + dur * 0.8).to(dur * 0.2, { opacity: 0 }).start();
  }

  /** Sky-falling jagged crimson lightning bolt (3-layer jagged polyline + branch arcs) growing downward. */
  private spawnLightningBolt(x: number, yTop: number, yBot: number, delay: number): void {
    const h = Math.max(40, yTop - yBot);
    const outer = makeNode('ThunderBolt', this.fxBoardLayer, x, yTop, 60, h);
    const inner = makeNode('BoltStretch', outer, 0, 0, 60, h);
    const iut = inner.getComponent(UITransform);
    if (iut) iut.setAnchorPoint(0.5, 1);
    const g = addG(inner);

    const segs = Math.max(10, Math.round(h / 30));
    const pts: [number, number][] = [[0, 0]];
    for (let i = 1; i < segs; i++) {
      const t = i / segs;
      const jitter = (i % 2 === 0 ? -1 : 1) * (7 + Math.random() * 8);
      pts.push([jitter, -t * h]);
    }
    pts.push([0, -h]);

    const drawSpine = (w: number, col: Color) => {
      g.lineWidth = w;
      g.strokeColor = col;
      g.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
      g.stroke();
    };
    drawSpine(38, hex('#FF3B2E', 72));
    drawSpine(19, hex('#FF2E1A', 255));
    drawSpine(8.5, hex('#FFFFFF', 255));

    // Two small sharp V branch forks attached to mid spine (tight angle, small size)
    for (const idx of [Math.floor(segs * 0.36), Math.floor(segs * 0.68)]) {
      const bx = pts[idx][0], by = pts[idx][1];
      const dir = idx % 2 === 0 ? 1 : -1;
      const ex = bx + dir * 24, ey = by - 34;
      g.lineWidth = 6;
      g.strokeColor = hex('#FF4B2B');
      g.moveTo(bx, by); g.lineTo(ex, ey); g.lineTo(ex + dir * 10, ey - 22); g.stroke();
      g.lineWidth = 3;
      g.strokeColor = hex('#FFFFFF');
      g.moveTo(bx, by); g.lineTo(ex, ey); g.lineTo(ex + dir * 10, ey - 22); g.stroke();
    }

    const op = outer.addComponent(UIOpacity);
    inner.setScale(1, 0.02, 1);
    tween(inner).delay(delay).to(0.1, { scale: new Vec3(1, 1, 1) }, { easing: 'quadIn' }).start();
    tween(op).delay(delay + 0.19).to(0.05, { opacity: 150 }).to(0.05, { opacity: 255 }).to(0.13, { opacity: 0 }).call(() => {
      if (outer.isValid) outer.destroy();
    }).start();
  }

  /** Small electric/energy spark star popping at a cell when wavefront passes. */
  private spawnSparkStarAt(x: number, y: number, size: number, color: Color, delay: number, angle0 = 0): void {
    const sp = makeSprite(this.fxBoardLayer, this.app.frames['star'] || this.app.frames['star_gold'] || null, x, y, size, size, 'PowerSparkStar');
    sp.color = color;
    const n = sp.node;
    const op = n.addComponent(UIOpacity);
    n.angle = angle0;
    n.setScale(0.2, 0.2, 1);
    tween(n).delay(delay).to(0.1, { scale: new Vec3(1.2, 1.2, 1), angle: angle0 + 75 }, { easing: 'backOut' }).to(0.18, { scale: new Vec3(0.3, 0.3, 1), angle: angle0 + 130 }).call(() => {
      if (n.isValid) n.destroy();
    }).start();
    tween(op).delay(delay + 0.1).to(0.18, { opacity: 0 }).start();
  }

  private spawnWindArcLine(y: number, delay: number, color: Color): void {
    const n = makeNode('WindArc', this.fxBoardLayer, -this.span * 0.62, y, 320, 40);
    const g = addG(n);
    g.strokeColor = color;
    g.lineWidth = 4;
    g.moveTo(-150, -6);
    g.bezierCurveTo(-50, -22, 70, 14, 160, -2);
    g.stroke();
    const op = n.addComponent(UIOpacity);
    op.opacity = 210;
    tween(n).delay(delay).to(0.34, { position: new Vec3(this.span * 0.62, y, 0) }, { easing: 'quadIn' }).start();
    tween(op).delay(delay + 0.12).to(0.24, { opacity: 0 }).call(() => {
      if (n.isValid) n.destroy();
    }).start();
  }

  /** Banana horizontal blade storm: per-row rhythmic multi-lane crescent slash waves + flying moonblades. */
  private playBananaBladeSweep(p: PowerEvent, baseDelay: number): void {
    const isL3 = p.combo === 'same' || p.level === 3;
    const width = this.cellSize * (isL3 ? 1.5 : p.level === 2 ? 1.2 : 0.95);
    const rowSet = Array.from(new Set(p.cells.map((c) => c.r))).sort((a, b) => a - b);
    const ox = this.cellLocal(p.core.r, p.core.c).x;
    const lx = -this.span / 2 - 36;
    const rx = this.span / 2 + 36;

    this.app.sound.play('slash', 1.0, 40);
    this.app.sound.play('pop', 0.65, 40);

    rowSet.forEach((r, ri) => {
      const rowY = this.cellLocal(r, 0).y;
      const d = baseDelay + ri * (isL3 ? 0.022 : 0.03);
      const lenL = Math.max(40, ox - lx);
      const lenR = Math.max(40, rx - ox);

      // Double-direction curved golden slash ribbons (sharp tips point outward)
      this.spawnSlashRibbon(ox, rowY, 180, lenL, width, hex('#FFB800'), d, 0.08);
      this.spawnSlashRibbon(ox, rowY, 0, lenR, width, hex('#FFB800'), d + 0.015, 0.08);

      // Flying spinning crescent blades with comet sparkle trails
      this.spawnBladeFly(ox, rowY, lx, rowY, this.cellSize * (isL3 ? 1.45 : 1.25), 0.24, d, 480);
      this.spawnBladeFly(ox, rowY, rx, rowY, this.cellSize * (isL3 ? 1.45 : 1.25), 0.24, d, -480);

      // Edge impact sparks when blades reach board border
      this.spawnGlowFlash(lx + 40, rowY, hex('#FFE36B'), this.cellSize * 1.6, 0.22, d + 0.15);
      this.spawnGlowFlash(rx - 40, rowY, hex('#FFE36B'), this.cellSize * 1.6, 0.22, d + 0.15);

      // Wind arc speed lines
      this.spawnWindArcLine(rowY + this.cellSize * 0.3, d, hex('#FFF8D8'));
      this.spawnWindArcLine(rowY - this.cellSize * 0.3, d + 0.04, hex('#FFE38A'));
    });

    const cp = this.cellLocal(p.core.r, p.core.c);
    this.spawnShockRingSprite(cp.x, cp.y, hex('#FFB800'), isL3 ? 3.6 : 2.4, 0.42, baseDelay);
    this.spawnHeroFruitEmblem('banana', cp.x, cp.y, this.cellSize * (isL3 ? 2.6 : 2.1));
    this.burstParticles(cp.x, cp.y, isL3 ? 28 : 16, ['#FFD84D', '#FFF6C2', '#FFFFFF'], this.cellSize * 2.4, true);
  }

  /** Apple vertical thunder cleave: sky-falling jagged lightning pillars per column, fruits burst top-to-bottom. */
  private playAppleThunderCleave(p: PowerEvent, baseDelay: number): void {
    const isL3 = p.combo === 'same' || p.level === 3;
    const cols = Array.from(new Set(p.cells.map((c) => c.c))).sort((a, b) => a - b);
    const yTop = this.span / 2 + 30;
    const yBot = this.cellLocal(this.level.rows - 1, 0).y - this.cellSize * 0.52;
    const boardTopY = this.span / 2;

    this.app.sound.play('slash', 0.95, 40);
    this.app.sound.play('boom', 0.58, 40);

    cols.forEach((c, ci) => {
      const colX = this.cellLocal(0, c).x;
      const d = baseDelay + ci * (isL3 ? 0.022 : 0.03);

      this.spawnGlowFlash(colX, boardTopY, hex('#FFB89E'), this.cellSize * 1.4, 0.14, d);
      // Soft column aura BEHIND the lightning so the jagged bolt silhouette is on top and crisp
      this.spawnSlashRibbon(colX, boardTopY + 6, -90, boardTopY - yBot, this.cellSize * (isL3 ? 1.1 : 0.88), hex('#FF4B2B'), d + 0.04, 0.07);
      // Sky-falling jagged lightning drawn after ribbon -> on top
      this.spawnLightningBolt(colX, yTop, yBot, d + 0.03);
      this.spawnShockRingSprite(colX, yBot + this.cellSize * 0.5, hex('#FF4B2B'), isL3 ? 2.0 : 1.5, 0.3, d + 0.12);

      for (const cell of p.cells) {
        if (cell.c !== c) continue;
        const lp = this.cellLocal(cell.r, cell.c);
        const pd = this.powerPopDelay(p, cell.r, cell.c);
        const ed = baseDelay + pd + 0.02;
        this.spawnSparkStarAt(lp.x + (ci % 2 === 0 ? 8 : -8), lp.y + 6, this.cellSize * 0.46, hex('#FFE682'), ed, ci * 20 + cell.r * 13);
        // Two bright electric shrapnel shards flying outward from cleaved cell
        for (let s = 0; s < 2; s++) {
          const ang = ((cell.r * 47 + ci * 29 + s * 180) % 360) * Math.PI / 180;
          this.spawnShardFly(lp.x, lp.y, Math.cos(ang) * this.cellSize * 0.85, Math.sin(ang) * this.cellSize * 0.85, hex('#FF5A2E'), ed);
        }
      }
    });

    const cp = this.cellLocal(p.core.r, p.core.c);
    this.spawnShockRingSprite(cp.x, cp.y, hex('#FF4B2B'), isL3 ? 3.2 : 2.2, 0.4, baseDelay);
    this.spawnHeroFruitEmblem('apple', cp.x, cp.y, this.cellSize * 1.75);
  }

  private spawnShardFly(x: number, y: number, dx: number, dy: number, color: Color, delay: number): void {
    const len = 24;
    const n = makeNode('SparkShard', this.fxBoardLayer, x, y, len, 6);
    n.angle = Math.atan2(dy, dx) * 180 / Math.PI;
    const s = makeSprite(n, this.app.frames['beam_solid'] || null, 0, 0, len, 6, 'ShardBar');
    s.color = color;
    const op = n.addComponent(UIOpacity);
    n.setScale(0.5, 1, 1);
    tween(n).delay(delay).to(0.22, { position: new Vec3(x + dx, y + dy, 0), scale: new Vec3(1, 0.4, 1) }, { easing: 'quadOut' }).call(() => {
      if (n.isValid) n.destroy();
    }).start();
    tween(op).delay(delay + 0.08).to(0.15, { opacity: 0 }).start();
  }

  /** Starfruit cosmic cross: crisp blazing X-slash with pooled core charge, white-hot cutting edges & comet tips. */
  private playStarfruitCosmicCross(p: PowerEvent, baseDelay: number): void {
    const isL3 = p.combo === 'same' || p.level === 3;
    const centerR = (this.level.rows - 1) / 2, centerC = (this.level.cols - 1) / 2;
    const cp = this.cellLocal(centerR, centerC);

    this.app.sound.play('star', 1.0, 40);
    if (isL3) this.app.sound.play('win', 0.35, 120);

    const dirs: { dr: number; dc: number }[] = [{ dr: -1, dc: -1 }, { dr: -1, dc: 1 }, { dr: 1, dc: -1 }, { dr: 1, dc: 1 }];
    const rayFrame = this.app.frames['star_ray'] || this.app.frames['star'] || null;

    // 1) Pooled counter-rotating center star core (single chained tween per node, no competing tweens)
    if (rayFrame) {
      for (const [idx, col, szMul, dirSign] of [
        [0, hex('#D4FA66'), isL3 ? 3.2 : 2.5, 1],
        [1, hex('#FFFFFF'), isL3 ? 2.2 : 1.7, -1],
      ] as [number, Color, number, number][]) {
        const fx = this.acquireFxSprite('glow', this.fxBoardLayer, rayFrame, cp.x, cp.y, this.cellSize * szMul, this.cellSize * szMul, col, 240, 'StarCoreCharge');
        fx.node.setScale(0.22, 0.22, 1);
        fx.node.angle = idx === 0 ? 0 : 45;
        tween(fx.node)
          .delay(baseDelay)
          .to(0.12, { scale: new Vec3(1.22, 1.22, 1), angle: fx.node.angle + 75 * dirSign }, { easing: 'quadOut' })
          .to(0.24, { scale: new Vec3(0.18, 0.18, 1), angle: fx.node.angle + 165 * dirSign }, { easing: 'quadIn' })
          .call(() => this.releaseFxSprite('glow', fx.node, 40))
          .start();
        tween(fx.op).delay(baseDelay + 0.14).to(0.22, { opacity: 0 }).start();
      }
    }

    // 2) Crisp white-hot center cross flare + dual shock rings
    this.spawnGlowFlash(cp.x, cp.y, hex('#FFFFFF'), this.cellSize * (isL3 ? 3.2 : 2.4), 0.18, baseDelay);
    this.spawnGlowFlash(cp.x, cp.y, hex('#DDFD78'), this.cellSize * (isL3 ? 5.2 : 3.8), 0.34, baseDelay);
    this.spawnShockRingSprite(cp.x, cp.y, hex('#C8F05A'), isL3 ? 3.8 : 2.6, 0.44, baseDelay);
    this.spawnShockRingSprite(cp.x, cp.y, hex('#FFFFFF'), isL3 ? 2.8 : 2.0, 0.34, baseDelay + 0.05);

    // 3) 4 razor-sharp blazing diagonal X-blades (outer lime glow + gold body + crisp white cutting edge)
    const lanceFrame = this.app.frames['star_lance'] || this.app.frames['beam_solid'] || null;
    dirs.forEach((dir, di) => {
      const probe = this.cellLocal(centerR + dir.dr, centerC + dir.dc);
      const vx = probe.x - cp.x, vy = probe.y - cp.y;
      const unitLen = Math.hypot(vx, vy) || 1;
      const ux = vx / unitLen, uy = vy / unitLen;
      const angleDeg = Math.atan2(uy, ux) * 180 / Math.PI;

      let maxProj = unitLen * 0.6;
      for (const cell of p.cells) {
        if ((cell.r - centerR) * dir.dr >= 0 && (cell.c - centerC) * dir.dc >= 0) {
          const lp = this.cellLocal(cell.r, cell.c);
          const proj = (lp.x - cp.x) * ux + (lp.y - cp.y) * uy;
          if (proj > maxProj) maxProj = proj;
        }
      }

      const len = isL3 ? this.span * 0.82 : maxProj + unitLen * 0.56;
      const d = baseDelay + (di % 2) * 0.018;
      const w = this.cellSize * (isL3 ? 1.85 : p.level === 2 ? 1.48 : 1.18);

      const n = makeNode('StarLance', this.fxBoardLayer, cp.x, cp.y, len, w);
      const ut = n.getComponent(UITransform);
      if (ut) ut.setAnchorPoint(0, 0.5);
      n.angle = angleDeg;

      const outer = makeSprite(n, lanceFrame, len / 2, 0, len, w, 'LanceOuter');
      outer.color = hex('#A8F03A');
      const mid = makeSprite(n, lanceFrame, len / 2, 0, len, w * 0.64, 'LanceMid');
      mid.color = hex('#FFE65A');
      const edge = makeSprite(n, lanceFrame, len / 2, 0, len, Math.max(10, w * 0.24), 'LanceCore');
      edge.color = hex('#FFFFFF');

      const op = n.addComponent(UIOpacity);
      n.setScale(0.04, 0.25, 1);
      tween(n)
        .delay(d)
        .to(0.11, { scale: new Vec3(1.08, 1.22, 1) }, { easing: 'quadOut' })
        .to(0.07, { scale: new Vec3(1, 0.92, 1) }, { easing: 'quadInOut' })
        .delay(0.14)
        .to(0.18, { scale: new Vec3(1.05, 0.04, 1) }, { easing: 'quadIn' })
        .call(() => { if (n.isValid) n.destroy(); })
        .start();
      tween(op).delay(d + 0.32).to(0.18, { opacity: 0 }).start();

      // Diagonal comet sparkles flying to the blade tips
      this.spawnStarProjectiles(cp.x, cp.y, cp.x + ux * len, cp.y + uy * len, isL3 ? 3 : 2, 'star_ray', hex('#EEFF99'), this.cellSize * 0.72, d + 0.03, true);

      const tipX = cp.x + ux * maxProj;
      const tipY = cp.y + uy * maxProj;
      this.spawnGlowFlash(tipX, tipY, hex('#FFFFFF'), this.cellSize * 1.45, 0.2, d + 0.1);
      this.spawnGlowFlash(tipX, tipY, hex('#D9FF6B'), this.cellSize * 2.1, 0.28, d + 0.11);
      this.burstParticles(tipX, tipY, isL3 ? 6 : 4, ['#FFFFFF', '#E6FF78', '#B4E03E'], this.cellSize * 1.15, true);
      for (let k = 0; k < 4; k++) {
        const ang = (k / 4) * Math.PI * 2 + 0.6 + di;
        const bx = tipX + Math.cos(ang) * this.cellSize * 0.36;
        const by = tipY + Math.sin(ang) * this.cellSize * 0.36;
        this.spawnSparkStarAt(bx, by, this.cellSize * 0.42, k % 2 === 0 ? hex('#FFFFFF') : hex('#E2FF78'), d + 0.13, k * 30);
      }
    });

    const flare = makeSprite(this.fxBoardLayer, this.app.frames['star_ray'] || null, cp.x, cp.y, this.cellSize * (isL3 ? 4.6 : 3.6), this.cellSize * (isL3 ? 4.6 : 3.6), 'CrossFlareStar');
    flare.color = hex('#FFFFFF');
    const fn = flare.node;
    const fop = fn.addComponent(UIOpacity);
    fn.angle = 45;
    fn.setScale(0.3, 0.3, 1);
    tween(fn).delay(baseDelay + 0.03).to(0.2, { scale: new Vec3(1.15, 1.15, 1), angle: 0 }, { easing: 'backOut' }).to(0.26, { scale: new Vec3(0.2, 0.2, 1), angle: -45 }).call(() => {
      if (fn.isValid) fn.destroy();
    }).start();
    tween(fop).delay(baseDelay + 0.23).to(0.26, { opacity: 0 }).start();

    this.spawnHeroFruitEmblem('starfruit', cp.x, cp.y, this.cellSize * 1.45);
  }

  private playLemonSunburst(p: PowerEvent, baseDelay: number): void {
    const cp = this.cellLocal(p.core.r, p.core.c);
    const isL3 = p.level === 3 || p.direction === 'starburst';

    if (isL3) {
      // 3级大招动画特效1：背景全黑蓄力 -> 太阳耀斑冲击波 -> 极光二次全屏覆盖 (多波全屏清屏)
      this.vfx.playDimFocus(140, 0.45);
      this.vfx.hitStop(70);
      this.spawnHeroFruitEmblem('lemon', 0, 0, this.span * 0.45);
      this.spawnGlowFlash(0, 0, hex('#FFE600'), this.span * 1.5, 0.5, baseDelay);
      this.spawnShockRingSprite(0, 0, hex('#FF8000'), 8.0, 0.6, baseDelay + 0.05);

      const sweeps = p.bursts || [p.cells, p.cells];
      sweeps.forEach((waveCells, wIdx) => {
        const delayW = baseDelay + wIdx * 0.22;
        for (const cell of waveCells) {
          const lp = this.cellLocal(cell.r, cell.c);
          const d = delayW + Math.hypot(cell.r - (this.level.rows - 1) / 2, cell.c - (this.level.cols - 1) / 2) * 0.018;
          this.spawnGlowFlash(lp.x, lp.y, wIdx === 0 ? hex('#FFF266') : hex('#FF9900'), this.cellSize * 2.2, 0.35, d);
          this.burstParticles(lp.x, lp.y, 4, ['#FFE536', '#FF9900', '#FFFFFF'], 50, false);
        }
      });
      this.vfx.shake(16, 0.45);
    } else {
      this.spawnHeroFruitEmblem('lemon', cp.x, cp.y, this.cellSize * (p.level === 2 ? 2.3 : 1.8));
      this.spawnGlowFlash(cp.x, cp.y, hex('#FFE600'), this.cellSize * (p.level === 2 ? 3.5 : 2.5), 0.35, baseDelay);
      for (const cell of p.cells) {
        const lp = this.cellLocal(cell.r, cell.c);
        const dist = Math.abs(cell.r - p.core.r) + Math.abs(cell.c - p.core.c);
        const d = baseDelay + dist * 0.03;
        this.spawnLaserBeam(cp.x, cp.y, lp.x, lp.y, hex('#FFB800'), hex('#FFF380'), p.level === 2 ? 40 : 28, 0.45, d);
      }
    }
  }

  private playCherryDoubleBurst(p: PowerEvent, baseDelay: number): void {
    const list = p.bursts && p.bursts.length === 2 ? p.bursts : [p.cells, p.cells];
    const ringScale = p.level === 1 ? 2.2 : p.level === 2 ? 3.0 : 4.6;

    const centerOf = (cells: Pos[]): Vec3 => {
      let sx = 0, sy = 0;
      for (const c of cells) {
        const lp = this.cellLocal(c.r, c.c);
        sx += lp.x;
        sy += lp.y;
      }
      const n = Math.max(1, cells.length);
      return new Vec3(sx / n, sy / n, 0);
    };

    const doOne = (cells: Pos[], second: boolean, delay: number) => {
      const ctr = centerOf(cells);
      this.spawnShockRingSprite(ctr.x, ctr.y, second ? hex('#FF5A36') : hex('#D91E42'), ringScale, 0.5, delay);
      if (second) this.spawnShockRingSprite(ctr.x, ctr.y, hex('#FFD84D'), ringScale * 0.85, 0.46, delay + 0.05);
      this.spawnGlowFlash(ctr.x, ctr.y, hex('#FF758C'), this.cellSize * (p.level === 3 ? 4.0 : p.level === 2 ? 3.0 : 2.2), 0.32, delay);
      for (const c of cells) {
        const lp = this.cellLocal(c.r, c.c);
        this.spawnSplatStamp(lp.x, lp.y, hex(second ? '#C91E3B' : '#E83555'), 1.45, delay);
        this.spawnParabolaDrops(lp.x, lp.y, ['#C91E3B', '#FF6B7A', '#FFD84D'], 3);
      }
      this.app.sound.play('boom', second ? 1.0 : 0.85, 0);
      if (second) {
        this.app.sound.play('star', 0.75, 0);
        this.spawnBouncyScore('双连炸！', ctr.x, ctr.y + 20, true);
      }
    };

    const c0 = centerOf(list[0]);
    this.spawnHeroFruitEmblem('cherry', c0.x, c0.y, this.cellSize * (p.level === 3 ? 2.5 : 1.9));
    doOne(list[0], false, baseDelay);
    // Second burst 0.26s later (pause-aware timer)
    this.wait(baseDelay + 0.26).then(() => {
      if (this.destroyed) return;
      doOne(list[1] || list[0], true, 0);
    });
  }

  private spawnHeroFruitEmblem(fruit: FruitType, x: number, y: number, size: number): void {
    const sp = makeSprite(this.fxBoardLayer, this.app.frames[fruit] || null, x, y, size, size, 'HeroFruit');
    const n = sp.node;
    const op = n.addComponent(UIOpacity);
    n.setScale(0.3, 0.3, 1);
    tween(n)
      .to(0.12, { scale: new Vec3(1.16, 1.16, 1), angle: -14 }, { easing: 'backOut' })
      .to(0.2, { scale: new Vec3(1.38, 1.38, 1), angle: 20 })
      .call(() => {
        Tween.stopAllByTarget(op);
        if (n.isValid) n.destroy();
      })
      .start();
    tween(op).delay(0.11).to(0.2, { opacity: 0 }).start();
  }

  private clipSegToBox(ax: number, ay: number, bx: number, by: number, half: number): { ax: number; ay: number; bx: number; by: number } | null {
    let t0 = 0, t1 = 1;
    const dx = bx - ax, dy = by - ay;
    const checks: [number, number][] = [[-dx, ax + half], [dx, half - ax], [-dy, ay + half], [dy, half - ay]];
    for (const [p, q] of checks) {
      if (Math.abs(p) < 1e-6) {
        if (q < 0) return null;
      } else {
        const r = q / p;
        if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; }
        else { if (r < t0) return null; if (r < t1) t1 = r; }
      }
    }
    return { ax: ax + dx * t0, ay: ay + dy * t0, bx: ax + dx * t1, by: ay + dy * t1 };
  }

  private buildPowerSegments(p: PowerEvent): { ax: number; ay: number; bx: number; by: number }[] {
    const segs: { ax: number; ay: number; bx: number; by: number }[] = [];
    const half = this.span / 2 + 8;
    const addGroupSeg = (cells: Pos[]) => {
      if (cells.length === 0) return;
      const a0 = this.cellLocal(cells[0].r, cells[0].c);
      let far = cells[0];
      let farD = -1;
      for (const c of cells) {
        const d = Math.abs(c.r - cells[0].r) + Math.abs(c.c - cells[0].c);
        if (d > farD) { farD = d; far = c; }
      }
      const f0 = this.cellLocal(far.r, far.c);
      const vx = f0.x - a0.x, vy = f0.y - a0.y;
      const len0 = Math.hypot(vx, vy) || 1;
      const ux = vx / len0, uy = vy / len0;
      let bestMin = Infinity, bestMax = -Infinity;
      let minPt = a0, maxPt = a0;
      for (const c of cells) {
        const lp = this.cellLocal(c.r, c.c);
        const proj = lp.x * ux + lp.y * uy;
        if (proj < bestMin) { bestMin = proj; minPt = lp; }
        if (proj > bestMax) { bestMax = proj; maxPt = lp; }
      }
      const ax = minPt.x - ux * this.cellSize * 0.4, ay = minPt.y - uy * this.cellSize * 0.4;
      const bx = maxPt.x + ux * this.cellSize * 0.4, by = maxPt.y + uy * this.cellSize * 0.4;
      const cl = this.clipSegToBox(ax, ay, bx, by, half);
      if (cl && Math.hypot(cl.bx - cl.ax, cl.by - cl.ay) > 12) segs.push(cl);
    };

    const groupBy = (keyFn: (c: Pos) => number) => {
      const m = new Map<number, Pos[]>();
      for (const c of p.cells) {
        const k = keyFn(c);
        if (!m.has(k)) m.set(k, []);
        m.get(k)!.push(c);
      }
      return Array.from(m.values());
    };

    switch (p.direction) {
      case 'row':
        for (const g of groupBy((c) => c.r)) addGroupSeg(g);
        break;
      case 'col':
        for (const g of groupBy((c) => c.c)) addGroupSeg(g);
        break;
      case 'cross':
        for (const g of groupBy((c) => c.r)) addGroupSeg(g);
        for (const g of groupBy((c) => c.c)) addGroupSeg(g);
        break;
      case 'slash':
        for (const g of groupBy((c) => c.r + c.c)) addGroupSeg(g);
        if (p.combo === 'same') for (const g of groupBy((c) => c.r - c.c)) addGroupSeg(g);
        break;
      case 'backslash':
        for (const g of groupBy((c) => c.r - c.c)) addGroupSeg(g);
        break;
      case 'x':
        for (const g of groupBy((c) => c.r + c.c)) addGroupSeg(g);
        for (const g of groupBy((c) => c.r - c.c)) addGroupSeg(g);
        break;
      case 'starburst':
        for (const g of groupBy((c) => c.r)) addGroupSeg(g);
        for (const g of groupBy((c) => c.c)) addGroupSeg(g);
        for (const g of groupBy((c) => c.r + c.c)) addGroupSeg(g);
        for (const g of groupBy((c) => c.r - c.c)) addGroupSeg(g);
        break;
      default:
        break;
    }
    return segs;
  }

  private spawnLaserBeam(ax: number, ay: number, bx: number, by: number, body: Color, glow: Color, thickness: number, dur = 0.62, delay = 0): void {
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 8) return;
    const midX = (ax + bx) / 2, midY = (ay + by) / 2;
    const n = makeNode('LaserPillar', this.fxBoardLayer, midX, midY, len, thickness * 3);
    n.angle = Math.atan2(by - ay, bx - ax) * 180 / Math.PI;
    const frame = this.app.frames['beam_glow'] || null;
    const solidFrame = this.app.frames['beam_solid'] || frame;
    const halo = makeSprite(n, frame, 0, 0, len, thickness * 2.4, 'BeamHalo');
    halo.color = glow;
    const rimColor = new Color(
      Math.max(0, Math.round(body.r * 0.45)),
      Math.max(0, Math.round(body.g * 0.45)),
      Math.max(0, Math.round(body.b * 0.45)),
      255
    );
    const rim = makeSprite(n, solidFrame, 0, 0, len, thickness * 1.3, 'BeamRim');
    rim.color = rimColor;
    const mid = makeSprite(n, solidFrame, 0, 0, len, thickness, 'BeamBody');
    mid.color = body;
    const core = makeSprite(n, solidFrame, 0, 0, len, Math.max(12, thickness * 0.34), 'BeamCore');
    core.color = hex('#FFFFFF');

    const uio = n.addComponent(UIOpacity);
    uio.opacity = 255;
    n.setScale(0.06, 0.55, 1);
    tween(n).delay(delay).to(0.12, { scale: new Vec3(1, 1.12, 1) }, { easing: 'quadOut' }).to(0.08, { scale: new Vec3(1, 1, 1) }).start();
    tween(uio).delay(delay + 0.34).to(Math.max(0.15, dur - 0.34), { opacity: 0 }).call(() => {
      if (n.isValid) n.destroy();
    }).start();
  }

  private acquireFxSprite(
    poolKey: string,
    parent: Node,
    frame: SpriteFrame | null,
    x: number,
    y: number,
    w: number,
    h: number,
    color: Color,
    opacity = 255,
    name = poolKey
  ): { node: Node; sp: Sprite; op: UIOpacity } {
    let pool = this.fxPools.get(poolKey);
    if (!pool) {
      pool = [];
      this.fxPools.set(poolKey, pool);
    }
    while (pool.length > 0) {
      const n = pool.pop()!;
      if (!n.isValid) continue;
      const entry = this.fxCache.get(n);
      if (!entry) { n.destroy(); continue; }
      Tween.stopAllByTarget(n);
      Tween.stopAllByTarget(entry.op);
      if (n.parent !== parent) n.parent = parent;
      n.active = true;
      n.setPosition(x, y, 0);
      n.setScale(1, 1, 1);
      n.angle = 0;
      entry.ut.setContentSize(w, h);
      if (entry.sp.spriteFrame !== frame) entry.sp.spriteFrame = frame;
      entry.sp.color = color;
      entry.op.opacity = opacity;
      return { node: n, sp: entry.sp, op: entry.op };
    }
    const sp = makeSprite(parent, frame, x, y, w, h, name);
    sp.color = color;
    const node = sp.node;
    const op = node.addComponent(UIOpacity);
    op.opacity = opacity;
    const ut = node.getComponent(UITransform) || node.addComponent(UITransform);
    this.fxCache.set(node, { sp, op, ut });
    return { node, sp, op };
  }

  private releaseFxSprite(poolKey: string, node: Node, maxSize = 64): void {
    if (!node.isValid) return;
    Tween.stopAllByTarget(node);
    const entry = this.fxCache.get(node);
    if (entry) Tween.stopAllByTarget(entry.op);
    if (this.destroyed) {
      node.destroy();
      return;
    }
    let pool = this.fxPools.get(poolKey);
    if (!pool) {
      pool = [];
      this.fxPools.set(poolKey, pool);
    }
    if (pool.length >= maxSize) {
      node.destroy();
      return;
    }
    node.active = false;
    pool.push(node);
  }

  private spawnGlowFlash(x: number, y: number, color: Color, size: number, dur: number, delay = 0): void {
    const fx = this.acquireFxSprite('glow', this.fxBoardLayer, this.app.frames['burst_glow'] || this.app.frames['dot'] || null, x, y, size, size, color, 255, 'GlowFlash');
    fx.node.setScale(0.4, 0.4, 1);
    tween(fx.node).delay(delay).to(dur, { scale: new Vec3(1.4, 1.4, 1) }, { easing: 'quadOut' }).call(() => {
      this.releaseFxSprite('glow', fx.node, 36);
    }).start();
    tween(fx.op).delay(delay).to(dur, { opacity: 0 }).start();
  }

  private spawnShockRingSprite(x: number, y: number, color: Color, scaleMult: number, dur: number, delay = 0): void {
    const fx = this.acquireFxSprite('ring', this.fxBoardLayer, this.app.frames['shock_ring'] || null, x, y, this.cellSize, this.cellSize, color, 255, 'RingTex');
    fx.node.setScale(0.25, 0.25, 1);
    tween(fx.node).delay(delay).to(dur, { scale: new Vec3(scaleMult, scaleMult, 1) }, { easing: 'quadOut' }).call(() => {
      this.releaseFxSprite('ring', fx.node, 36);
    }).start();
    tween(fx.op).delay(delay).to(dur * 0.88, { opacity: 0 }).start();
  }

  private spawnSplatStamp(x: number, y: number, color: Color, sizeMult: number, delay = 0): void {
    if (sizeMult <= 0) return;
    const fx = this.acquireFxSprite('splat', this.fxBoardLayer, this.app.frames['juice_splat'] || null, x, y, this.cellSize, this.cellSize, color, 175, 'SplatTex');
    fx.node.angle = ((x * 13 + y * 29) % 360 + 360) % 360;
    fx.node.setScale(0.3, 0.3, 1);
    tween(fx.node).delay(delay).to(0.14, { scale: new Vec3(sizeMult, sizeMult, 1) }, { easing: 'backOut' }).to(0.24, { scale: new Vec3(sizeMult * 1.1, sizeMult * 1.1, 1) }).call(() => {
      this.releaseFxSprite('splat', fx.node, 36);
    }).start();
    tween(fx.op).delay(delay + 0.1).to(0.2, { opacity: 0 }).start();
  }

  private spawnFlyingBlades(ax: number, ay: number, bx: number, by: number, count: number, delay: number, bladeSize: number): void {
    const ang = Math.atan2(by - ay, bx - ax) * 180 / Math.PI;
    const nx = -(by - ay) / (Math.hypot(bx - ax, by - ay) || 1);
    const ny = (bx - ax) / (Math.hypot(bx - ax, by - ay) || 1);
    for (let i = 0; i < count; i++) {
      const off = (i - (count - 1) / 2) * 16;
      const sx = ax + nx * off, sy = ay + ny * off;
      const sp = makeSprite(this.fxBoardLayer, this.app.frames['crescent_blade'] || null, sx, sy, bladeSize, bladeSize, 'FlyingBlade');
      const n = sp.node;
      const op = n.addComponent(UIOpacity);
      n.angle = ang - 20;
      tween(n).delay(delay + i * 0.05).to(0.36, { position: new Vec3(bx + nx * off, by + ny * off, 0), angle: ang + 420 }, { easing: 'linear' }).call(() => {
        if (n.isValid) n.destroy();
      }).start();
      tween(op).delay(delay + i * 0.05 + 0.3).to(0.06, { opacity: 0 }).start();
    }
  }

  private spawnStarProjectiles(ax: number, ay: number, bx: number, by: number, count: number, frameKey: string, tint: Color | null, size: number, delay: number, spin: boolean): void {
    const ang = Math.atan2(by - ay, bx - ax) * 180 / Math.PI;
    for (let i = 0; i < count; i++) {
      const sp = makeSprite(this.fxBoardLayer, this.app.frames[frameKey] || null, ax, ay, size, size, 'StarProj');
      if (tint) sp.color = tint;
      const n = sp.node;
      const op = n.addComponent(UIOpacity);
      n.angle = spin ? 0 : ang;
      tween(n).delay(delay + i * 0.045).to(0.27, { position: new Vec3(bx, by, 0), angle: spin ? 360 : ang }, { easing: 'quadOut' }).call(() => {
        if (n.isValid) n.destroy();
      }).start();
      tween(op).delay(delay + i * 0.045 + 0.2).to(0.08, { opacity: 0 }).start();
    }
  }

  /** Lv3 + Lv2 high-tier combo VFX: warm amber-gold flash, twin shock rings, 4-direction golden cross flare. */
  private playL3L2ComboFx(cx: number, cy: number, fruit: FruitType): void {
    this.playMegaFlash(hex('#FFD266'));
    this.spawnShockRingSprite(cx, cy, hex('#FF9F1C'), 4.4, 0.48, 0);
    this.spawnShockRingSprite(cx, cy, hex('#FFFFFF'), 3.2, 0.36, 0.06);

    const rayFrame = this.app.frames['star_ray'] || null;
    if (rayFrame) {
      const sz = this.span * 0.78;
      const fx = this.acquireFxSprite('glow', this.fxBoardLayer, rayFrame, cx, cy, sz, sz, hex('#FFE066'), 210, 'L3L2Ray');
      fx.node.setScale(0.32, 0.32, 1);
      tween(fx.node).to(0.52, { scale: new Vec3(1.12, 1.12, 1), angle: 120 }, { easing: 'quadOut' }).call(() => {
        this.releaseFxSprite('glow', fx.node, 36);
      }).start();
      tween(fx.op).delay(0.2).to(0.32, { opacity: 0 }).start();
    }

    const reach = this.span * 0.68;
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2;
      this.spawnLaserBeam(cx, cy, cx + Math.cos(ang) * reach, cy + Math.sin(ang) * reach, hex('#FFB800'), hex('#FFF09A'), 38, 0.5, i * 0.02);
    }
    this.spawnHeroFruitEmblem(fruit, cx, cy, this.cellSize * 2.5);
    this.burstParticles(cx, cy, 18, ['#FFD84D', '#FF9F1C', '#FFFFFF'], this.cellSize * 3.0, true);
    this.showMegaBanner('神级合鸣 · 三二合体！');
  }

  /** Lv3 + Lv3 ultimate combo VFX: dazzling multi-wave rainbow-gold starburst, triple shockwaves & glitter shower. */
  private playMegaPairUltimateFx(cx: number, cy: number, fruit: FruitType): void {
    // 1) Two-stage cinematic flash (warm gold -> crisp white peak)
    this.playMegaFlash(hex('#FFE066'));
    this.wait(0.08).then(() => {
      if (!this.destroyed) this.playMegaFlash(hex('#FFFFFF'));
    });

    // 2) Triple staggered expanding shock rings (crimson -> gold -> cyan-white)
    this.spawnShockRingSprite(cx, cy, hex('#FF3355'), 6.4, 0.64, 0);
    this.spawnShockRingSprite(cx, cy, hex('#FFD84D'), 5.3, 0.54, 0.06);
    this.spawnShockRingSprite(cx, cy, hex('#7CE8FF'), 4.2, 0.44, 0.12);

    // 3) Counter-rotating triple layered star rays (gold + rose + white core)
    const rayFrame = this.app.frames['star_ray'] || null;
    if (rayFrame) {
      const layers: [number, Color, number, number, number][] = [
        [this.span * 1.28, hex('#FFE36E'), 225, 190, 0],
        [this.span * 1.02, hex('#FF5F8F'), 205, -175, 0.03],
        [this.span * 0.72, hex('#FFFFFF'), 235, 240, 0.05],
      ];
      for (const [sz, col, alpha, rot, d] of layers) {
        const fx = this.acquireFxSprite('glow', this.fxBoardLayer, rayFrame, cx, cy, sz, sz, col, alpha, 'MegaRay');
        fx.node.setScale(0.24, 0.24, 1);
        tween(fx.node)
          .delay(d)
          .to(0.18, { scale: new Vec3(1.24, 1.24, 1), angle: rot * 0.45 }, { easing: 'quadOut' })
          .to(0.56, { scale: new Vec3(1.04, 1.04, 1), angle: rot }, { easing: 'quadInOut' })
          .call(() => this.releaseFxSprite('glow', fx.node, 40))
          .start();
        tween(fx.op).delay(d + 0.34).to(0.4, { opacity: 0 }).start();
      }
    }

    // 4) 12-direction rainbow-gold laser starburst sweeping the entire board
    const reach = this.span * 0.96;
    const beamColors: [Color, Color][] = [
      [hex('#FFE033'), hex('#FF6B35')],
      [hex('#FF4D88'), hex('#FFC0D9')],
      [hex('#4FC3F7'), hex('#E1F5FE')],
    ];
    for (let i = 0; i < 12; i++) {
      const ang = (i * Math.PI) / 6;
      const [body, glow] = beamColors[i % beamColors.length];
      this.spawnLaserBeam(
        cx,
        cy,
        cx + Math.cos(ang) * reach,
        cy + Math.sin(ang) * reach,
        body,
        glow,
        i % 2 === 0 ? 54 : 34,
        0.74,
        i * 0.012
      );
    }

    // 5) Corner-to-corner sweeping glitter rain + hero fruit emblem
    this.spawnHeroFruitEmblem(fruit, cx, cy, this.cellSize * 3.4);
    this.burstParticles(cx, cy, 32, ['#FFE34D', '#FF5F8F', '#7CE8FF', '#FFFFFF'], this.cellSize * 4.5, true);
    const half = this.span * 0.38;
    const corners: [number, number][] = [[-half, -half], [half, -half], [-half, half], [half, half]];
    corners.forEach(([ox, oy], ci) => {
      this.wait(0.08 + ci * 0.03).then(() => {
        if (this.destroyed) return;
        this.spawnGlowFlash(ox, oy, hex('#FFE680'), this.cellSize * 2.2, 0.28, 0);
        this.burstParticles(ox, oy, 8, ['#FFE34D', '#FFFFFF', '#FF85A2'], this.cellSize * 1.6, true);
      });
    });

    // 6) Dramatic banner & impact stamp
    this.showMegaBanner('双三级神技 · 全屏果皇爆发！');
    const stamp = makeLabel(this.fxBoardLayer, '果皇降临!!', 0, this.span / 2 - 58, {
      fontSize: 60,
      color: hex('#FFF066'),
      outlineColor: hex('#8B1E0B'),
      outlineWidth: 11,
      shadow: true,
      width: 560,
    });
    const n = stamp.node;
    const op = n.addComponent(UIOpacity);
    n.setScale(0.18, 0.18, 1);
    tween(n)
      .to(0.22, { scale: new Vec3(1.32, 1.32, 1) }, { easing: 'backOut' })
      .to(0.12, { scale: new Vec3(1.04, 1.04, 1) })
      .start();
    tween(op).delay(1.0).to(0.34, { opacity: 0 }).call(() => {
      if (n.isValid) n.destroy();
    }).start();
  }

  private playMegaFlash(color: Color): void {
    const n = makeNode('MegaFlash', this.root, 0, 0, 1400, 2200);
    rectFill(addG(n), 0, 0, 1400, 2200, new Color(color.r, color.g, color.b, 110));
    const op = n.addComponent(UIOpacity);
    op.opacity = 220;
    tween(op).to(0.34, { opacity: 0 }).call(() => {
      if (n.isValid) n.destroy();
    }).start();
  }

  private showMegaBanner(text: string): void {
    const n = makeNode('MegaBanner', this.root, 0, 304, 640, 80);
    makeSlicedSprite(n, 'skin_red', 0, 0, 600, 76, 58, 'MegaBannerSkin');
    makeLabel(n, text, 0, 0, { fontSize: 31, color: hex('#FFE957'), outlineColor: hex('#4A1406'), outlineWidth: 6, width: 570 });
    const op = n.addComponent(UIOpacity);
    n.setScale(0.4, 0.4, 1);
    tween(n).to(0.2, { scale: new Vec3(1.1, 1.1, 1) }, { easing: 'backOut' }).to(0.1, { scale: new Vec3(1, 1, 1) }).start();
    tween(op).delay(1.0).to(0.3, { opacity: 0 }).call(() => {
      Tween.stopAllByTarget(n);
      if (n.isValid) n.destroy();
    }).start();
  }

  private drawExpandingRing(x: number, y: number, radius: number, color: Color, rimOnly = false): void {
    const ringFrame = this.app.frames['shock_ring'] || null;
    if (ringFrame) {
      const fx = this.acquireFxSprite(
        'ring',
        this.fxBoardLayer,
        ringFrame,
        x,
        y,
        radius * 2,
        radius * 2,
        rimOnly ? new Color(color.r, color.g, color.b, 190) : new Color(color.r, color.g, color.b, 240),
        rimOnly ? 185 : 235,
        'ShockRing'
      );
      fx.node.setScale(0.22, 0.22, 1);
      tween(fx.node).to(0.22, { scale: new Vec3(1.22, 1.22, 1) }, { easing: 'quadOut' }).start();
      tween(fx.op).to(0.24, { opacity: 0 }).call(() => {
        this.releaseFxSprite('ring', fx.node, 36);
      }).start();
      return;
    }
    const n = makeNode('ShockRing', this.fxBoardLayer, x, y, radius * 2, radius * 2);
    const g = addG(n);
    if (rimOnly) {
      circle(g, 0, 0, radius * 0.72, null, hex('#FFFFFF', 115), 2.5);
      circle(g, 0, 0, radius * 0.78, null, new Color(color.r, color.g, color.b, 150), 2.5);
    } else {
      circle(g, 0, 0, radius * 0.8, new Color(color.r, color.g, color.b, 110), hex('#FFFFFF', 230), 6);
      circle(g, 0, 0, radius * 0.5, new Color(255, 240, 170, 90));
    }
    const op = n.addComponent(UIOpacity);
    n.setScale(0.2, 0.2, 1);
    tween(n).to(0.22, { scale: new Vec3(1.22, 1.22, 1) }, { easing: 'quadOut' }).start();
    tween(op).to(0.24, { opacity: 0 }).call(() => {
      Tween.stopAllByTarget(n);
      if (n.isValid) n.destroy();
    }).start();
  }

  private drawStarAt(x: number, y: number, size: number, fill: Color, stroke: Color): void {
    const n = makeNode('BigStarFx', this.fxBoardLayer, x, y, size * 2, size * 2);
    const g = addG(n);
    star(g, 0, 0, size, fill, stroke, 5, 0.5);
    const op = n.addComponent(UIOpacity);
    n.setScale(0.2, 0.2, 1);
    tween(n).to(0.28, { scale: new Vec3(1.4, 1.4, 1), angle: 180 }, { easing: 'quadOut' }).start();
    tween(op).delay(0.1).to(0.26, { opacity: 0 }).call(() => {
      Tween.stopAllByTarget(n);
      if (n.isValid) n.destroy();
    }).start();
  }

  private burstParticles(x: number, y: number, count: number, colors: string[], spread: number, useStar: boolean): void {
    const frame = this.app.frames[useStar ? 'star' : 'dot'] || null;
    const key = useStar ? 'glint' : 'drop';
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.5;
      const dist = spread * (0.45 + Math.random() * 0.65);
      const s = useStar ? 16 + Math.random() * 14 : 16 + Math.random() * 18;
      const fx = this.acquireFxSprite(key, this.fxBoardLayer, frame, x, y, s, s, hex(colors[i % colors.length]), 255, 'Particle');
      const dur = 0.38 + Math.random() * 0.24;
      const tx = x + Math.cos(ang) * dist;
      const ty = y + Math.sin(ang) * dist + 10;
      tween(fx.node)
        .to(dur, { position: new Vec3(tx, ty, 0), scale: new Vec3(0.25, 0.25, 1), angle: Math.random() * 180 }, { easing: 'quadOut' })
        .call(() => {
          this.releaseFxSprite(key, fx.node, 72);
        })
        .start();
      tween(fx.op).to(dur, { opacity: 0 }).start();
    }
  }

  private spawnFloatText(text: string, x: number, y: number, color: Color, size = 26): void {
    const l = makeLabel(this.fxBoardLayer, text, x, y, {
      fontSize: size,
      color,
      outlineColor: hex('#5E3B1E'),
      outlineWidth: 4,
      width: 320,
    });
    const n = l.node;
    const op = n.addComponent(UIOpacity);
    tween(n).to(0.68, { position: new Vec3(x, y + 56, 0) }, { easing: 'quadOut' }).call(() => {
      Tween.stopAllByTarget(op);
      if (n.isValid) n.destroy();
    }).start();
    tween(op).delay(0.3).to(0.36, { opacity: 0 }).start();
  }


  private showBannerPill(text: string, _color: Color, _dark: Color, skin = 'skin_gold'): void {
    const n = makeNode('PowerBanner', this.root, 0, 304, 500, 58);
    makeSlicedSprite(n, skin, 0, 0, 440, 56, 58, 'BannerSkin');
    const textColor = skin === 'skin_gold' || skin === 'panel_cream' || skin === 'skin_cream' ? hex('#5E3B12') : PAL.white;
    const outline = textColor === PAL.white ? (skin === 'skin_green' ? hex('#2E6B24') : skin === 'skin_red' ? hex('#9E2A33') : hex('#7A3A12')) : null;
    makeLabel(n, text, 0, 0, { fontSize: 25, color: textColor, outlineColor: outline, outlineWidth: outline ? 3 : 0, width: 436 });
    const op = n.addComponent(UIOpacity);
    n.setScale(0.5, 0.5, 1);
    tween(n).to(0.2, { scale: new Vec3(1.06, 1.06, 1) }, { easing: 'backOut' }).start();
    tween(op).delay(0.72).to(0.28, { opacity: 0 }).call(() => {
      Tween.stopAllByTarget(n);
      if (n.isValid) n.destroy();
    }).start();
  }


  private async animateClearStep(step: CascadeStep): Promise<void> {
    const clearedLen = step.cleared.length;
    if (clearedLen === 0 && (!step.clearedObstacles || step.clearedObstacles.length === 0)) {
      await this.wait(0.08);
      return;
    }

    if (step.clearedObstacles && step.clearedObstacles.length > 0) {
      for (const ob of step.clearedObstacles) {
        const n = this.obstacleNodes[ob.r]?.[ob.c];
        if (n && n.isValid) {
          n.destroy();
        }
        if (this.obstacleNodes[ob.r]) {
          this.obstacleNodes[ob.r][ob.c] = null;
        }
        const pos = this.cellLocal(ob.r, ob.c);
        const colors = ob.type === 'rock' ? ['#7F8C8D', '#BDC3C7', '#2C3E50'] : ['#27AE60', '#2ECC71', '#1E8449'];
        this.burstParticles(pos.x, pos.y, 12, colors, 60, false);
      }
    }

    const delayMap = new Map<string, number>();
    // Match groups pop rhythmically one after another
    for (const g of step.groups) {
      g.cells.forEach((p, idx) => {
        const k = posKeyStr(p.r, p.c);
        delayMap.set(k, Math.min(0.15, idx * 0.03));
      });
    }
    // Power areas pop exactly in sync with blade / thunder / star-lance wavefront
    for (const p of step.powers) {
      for (const cell of p.cells) {
        const delay = this.powerPopDelay(p, cell.r, cell.c);
        const key = posKeyStr(cell.r, cell.c);
        if (p.bursts && p.bursts.length === 2) {
          const b1 = p.bursts[0].some((q) => q.r === cell.r && q.c === cell.c);
          if (!b1) { delayMap.set(key, delay); continue; }
        }
        const prev = delayMap.has(key) ? delayMap.get(key)! : Infinity;
        delayMap.set(key, Math.min(prev, delay));
      }
    }

    // Special tiles created in this step transform IMMEDIATELY (never wait for gravity/rebuild)
    const spawnedKeys = new Set<string>();
    for (const sp of step.spawnedSpecials) {
      const spKey = posKeyStr(sp.r, sp.c);
      spawnedKeys.add(spKey);
      let targetNode = this.views[sp.r] ? this.views[sp.r][sp.c] : null;
      if (!targetNode || !targetNode.isValid) {
        targetNode = this.createFruitNode(sp.fruit, sp.r, sp.c);
        if (this.views[sp.r]) this.views[sp.r][sp.c] = targetNode;
      }
      this.applySpecialDeco(targetNode, sp.kind, sp.fruit);
      Tween.stopAllByTarget(targetNode);
      targetNode.setScale(1.26, 1.26, 1);
      tween(targetNode).to(0.18, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
      const lp = this.cellLocal(sp.r, sp.c);
      const sk = sp.kind;
      this.spawnShockRingSprite(lp.x, lp.y, sk === 'mega' ? hex('#FF9F1C') : sk === 'ultra' ? hex('#FFB52E') : hex('#FFD84D'), sk === 'mega' ? 3.0 : sk === 'ultra' ? 2.5 : 2.1, 0.38, 0);
      this.burstParticles(lp.x, lp.y, sk === 'mega' ? 12 : 8, ['#FFD84D', '#FFF8D8', '#FFFFFF'], this.cellSize * 1.5, true);
      const labelTxt = sk === 'mega' ? 'Lv3 顶级棋子！' : sk === 'ultra' ? 'Lv2 果力棋子!' : 'Lv1 果力棋子';
      this.spawnBouncyScore(labelTxt, lp.x, lp.y + this.cellSize * 0.7, sk !== 'power');
      if (sk === 'mega' && !this.lv3HintShown) {
        this.lv3HintShown = true;
        showToast(this.app, 'Lv3 顶级果力！凑 3 连或与特效对换可引爆大片');
      }
      this.app.sound.play('star', 0.85, 60);
    }

    let maxDelay = 0;
    const startCollected = { ...this.runningCollected };
    for (const item of step.cleared) {
      const key = posKeyStr(item.r, item.c);
      if (spawnedKeys.has(key)) continue;
      const delay = delayMap.get(key) || 0;
      maxDelay = Math.max(maxDelay, delay);
      const n = this.views[item.r][item.c];
      if (this.views[item.r]) this.views[item.r][item.c] = null;
      const lp = this.cellLocal(item.r, item.c);
      // Schedule burst independently on pause-aware timers
      this.wait(delay).then(() => {
        if (this.destroyed) return;
        this.burstSingleFruit(n, lp.x, lp.y, item.fruit, item.byPower, clearedLen);
      });
    }

    // Schedule fly-to-goal mini icons for active goals
    this.level.goals.forEach((goal, gi) => {
      const delta = step.collectedDelta[goal.fruit] || 0;
      if (delta <= 0) return;
      const beforeRemaining = Math.max(0, goal.count - (startCollected[goal.fruit] || 0));
      if (beforeRemaining <= 0) return;
      const chips = this.goalChips.filter((c) => c.fruit === goal.fruit);
      void chips;
      const chipIdx = this.level.goals.findIndex((gg) => gg.fruit === goal.fruit);
      const goalChip = this.goalChips[chipIdx];
      if (!goalChip) return;
      const matchingCells = step.cleared.filter((c) => c.fruit === goal.fruit);
      const flyCount = Math.min(beforeRemaining, delta, matchingCells.length > 0 ? Math.min(4, matchingCells.length) : 1);
      for (let f = 0; f < flyCount; f++) {
        const src = matchingCells.length > 0
          ? this.cellLocal(matchingCells[Math.min(f * 2, matchingCells.length - 1)].r, matchingCells[Math.min(f * 2, matchingCells.length - 1)].c)
          : new Vec3(0, 0, 0);
        const delay = (delayMap.get(posKeyStr(matchingCells[0] ? matchingCells[0].r : 0, matchingCells[0] ? matchingCells[0].c : 0)) || 0) + f * 0.06;
        this.flyGoalIconToHud(goal.fruit as FruitType | 'water', src, goalChip.label.node.parent!, delay + 0.06);
      }
    });

    let sx = 0, sy = 0;
    for (const item of step.cleared) {
      const lp = this.cellLocal(item.r, item.c);
      sx += lp.x;
      sy += lp.y;
    }
    const cx = sx / clearedLen;
    const cy = sy / clearedLen;

    // P1-3: 消除水果透明充能果力罐
    this.addJuiceCharge(clearedLen);

    // Floating score text with elastic pop
    this.spawnBouncyScore(`+${step.scoreGained}`, cx, cy + 12, step.index >= 1 || step.powers.length > 0);

    if (step.powers.length === 0) {
      // 连消音阶爬升：cascade index 越高音调越高；同时带轻触感反馈。
      this.app.sound.playMatch(step.index, 'match3');
      if (clearedLen >= 4 || step.index >= 1) {
        this.vfx.shake(step.index >= 1 ? 2.6 : 1.5, 0.12);
      }
    } else {
      this.app.sound.play('pop', 0.75, 40);
    }

    // Accumulate running counters per cascade step for live HUD updates.
    for (const k of Object.keys(step.collectedDelta) as FruitType[]) {
      this.runningCollected[k] = (this.runningCollected[k] || 0) + (step.collectedDelta[k] || 0);
    }
    this.runningScore += step.scoreGained;
    this.scoreLabel.string = String(this.runningScore);
    this.refreshGoalChips(this.runningCollected);
    this.drawStarBar(this.runningScore);

    if (step.index >= 1) {
      this.showComboCallout(step.index);
    }

    // Wait until all wave-pops have bursted so gravity starts cleanly (faster on finishing move)
    await this.wait((maxDelay + 0.31) * this.finishingPaceMul());
  }

  private burstSingleFruit(n: Node | null, x: number, y: number, fruit: FruitType, byPower: boolean, clearedLen: number): void {
    const meta = FRUIT_META[fruit] || FRUIT_META.watermelon;
    const palette: Record<string, string[]> = {
      watermelon: ['#FF4F6A', '#FF8FA3', '#3FAE5A', '#FFE3E8'],
      banana: ['#FFD84D', '#FFF199', '#F2A91D', '#FFFCE6'],
      apple: ['#FF5A36', '#FFA07A', '#5DBB63', '#FFE8D6'],
      starfruit: ['#B4E03E', '#E8FA9C', '#8BC31F', '#F7FFD1'],
      cherry: ['#D91E43', '#FF6B8B', '#8E0F28', '#FFD6DF'],
      lemon: ['#FFE033', '#FFF599', '#C8E62E', '#FFFCE0'],
    };
    const colors = palette[fruit] || ['#FFD84D', '#FFFFFF'];
    const glowFrame = this.app.frames['burst_glow'] || this.app.frames['dot'] || null;

    // 1) Tinted under-glow bloom on splatLayer behind fruits (restrained opacity to keep fruit silhouettes crisp)
    const fxGlow = this.acquireFxSprite('glow', this.splatLayer, glowFrame, x, y, this.cellSize * 1.34, this.cellSize * 1.34, meta.color, 160, 'PopBackGlow');
    fxGlow.node.setScale(0.55, 0.55, 1);
    tween(fxGlow.node).to(0.24, { scale: new Vec3(1.42, 1.42, 1) }, { easing: 'quadOut' }).call(() => {
      this.releaseFxSprite('glow', fxGlow.node, 40);
    }).start();
    tween(fxGlow.op).to(0.24, { opacity: 0 }).start();

    // 2) Crisp white-hot impact core flash (gives juicy glassy pop punch)
    const fxCore = this.acquireFxSprite('glow', this.fxBoardLayer, glowFrame, x, y, this.cellSize * 0.96, this.cellSize * 0.96, hex('#FFFFFF'), 235, 'PopCore');
    fxCore.node.setScale(0.45, 0.45, 1);
    tween(fxCore.node).to(0.11, { scale: new Vec3(1.55, 1.55, 1) }, { easing: 'quadOut' }).call(() => {
      this.releaseFxSprite('glow', fxCore.node, 40);
    }).start();
    tween(fxCore.op).to(0.11, { opacity: 0 }).start();

    // 3) Crisp juice ripple ring
    this.drawExpandingRing(x, y, this.cellSize * (byPower ? 0.92 : 0.74), meta.color, true);

    // 4) Juice splat stain on board behind fruits
    if (clearedLen <= 28 || byPower) {
      this.spawnJuiceSplat(x, y, meta.color);
    }

    // 5) 360° juicy splash droplets (glob + mist) + rotating star flare
    const dropsPerCell = clearedLen <= 6 ? 6 : clearedLen <= 16 ? 4 : clearedLen <= 30 ? 2 : 1;
    this.spawnParabolaDrops(x, y, colors, dropsPerCell);
    this.vfx.spawnJuiceBurst(x, y, meta.color, clearedLen <= 6 ? 4 : clearedLen <= 16 ? 2 : 1, this.cellSize * 1.35);

    // 6) Snappy squash -> pop-expand -> vanish fruit animation
    if (n && n.isValid) {
      const op = n.getComponent(UIOpacity) || n.addComponent(UIOpacity);
      Tween.stopAllByTarget(n);
      Tween.stopAllByTarget(op);
      tween(n)
        .to(0.04, { scale: new Vec3(1.28, 0.82, 1), position: new Vec3(x, y - 3, 0) }, { easing: 'quadOut' })
        .to(0.085, { scale: new Vec3(1.38, 1.38, 1), position: new Vec3(x, y + 10, 0) }, { easing: 'quadOut' })
        .call(() => {
          this.nodeFruit.delete(n);
          this.viewSpecialKinds.delete(n);
          if (n.isValid) n.destroy();
        })
        .start();
      tween(op).delay(0.035).to(0.085, { opacity: 0 }).start();
    }
    this.app.sound.play('pop', 0.55, 16);
  }

  private spawnParabolaDrops(x: number, y: number, colors: string[], count: number): void {
    const frame = this.app.frames['dot'] || null;
    for (let i = 0; i < count; i++) {
      // Full 360° radial spread with slight jitter so juice bursts outward symmetrically
      const ang = (Math.PI * 2 * i) / Math.max(1, count) + (Math.random() - 0.5) * 0.55;
      const isBig = i % 2 === 0;
      const speed = isBig ? 64 + Math.random() * 68 : 42 + Math.random() * 58;
      const dx = Math.cos(ang) * speed;
      const vy = Math.sin(ang) * speed * 0.65 + 32;
      const size = isBig ? 14 + Math.random() * 10 : 8 + Math.random() * 6;
      const fx = this.acquireFxSprite('drop', this.fxBoardLayer, frame, x, y, size, size, hex(colors[i % colors.length]), 255, 'JuiceDrop');
      const midX = x + dx * 0.5;
      const endX = x + dx * 1.15;
      const endY = y + vy * 0.25 - 66 - Math.random() * 24;
      tween(fx.node)
        .to(0.11, { position: new Vec3(midX, y + vy, 0), scale: new Vec3(isBig ? 1.15 : 0.95, isBig ? 1.15 : 0.95, 1) }, { easing: 'quadOut' })
        .to(0.24, { position: new Vec3(endX, endY, 0), scale: new Vec3(0.3, 0.3, 1) }, { easing: 'quadIn' })
        .call(() => {
          this.releaseFxSprite('drop', fx.node, 72);
        })
        .start();
      tween(fx.op).delay(0.22).to(0.13, { opacity: 0 }).start();
    }
    // Crisp rotating star flare(s)
    const starCount = count >= 4 ? 2 : 1;
    const starFrame = this.app.frames['star'] || null;
    for (let s = 0; s < starCount; s++) {
      const ang = s === 0 ? Math.random() * Math.PI * 2 : (Math.random() - 0.5) * Math.PI * 2;
      const dist = s === 0 ? this.cellSize * 0.32 : this.cellSize * 0.72;
      const sx = Math.cos(ang) * dist;
      const sy = Math.sin(ang) * dist + 14;
      const sz = s === 0 ? 28 : 20;
      const fx = this.acquireFxSprite('glint', this.fxBoardLayer, starFrame, x, y, sz, sz, hex(s === 0 ? '#FFFFFF' : '#FFF3A1'), 255, 'Glint');
      fx.node.setScale(0.35, 0.35, 1);
      tween(fx.node)
        .to(0.12, { scale: new Vec3(1.15, 1.15, 1), angle: 90 }, { easing: 'quadOut' })
        .to(0.22, { position: new Vec3(x + sx, y + sy, 0), scale: new Vec3(0.2, 0.2, 1), angle: 210 }, { easing: 'quadOut' })
        .call(() => {
          this.releaseFxSprite('glint', fx.node, 48);
        })
        .start();
      tween(fx.op).delay(0.16).to(0.18, { opacity: 0 }).start();
    }
  }

  private rebuildFromEngineGrid(): void {
    for (let r = 0; r < this.obstacleNodes.length; r++) {
      for (let c = 0; c < (this.obstacleNodes[r]?.length || 0); c++) {
        const n = this.obstacleNodes[r]?.[c];
        if (n && n.isValid) n.destroy();
      }
    }
    this.obstacleNodes = Array.from({ length: this.level.rows }, () => Array<Node | null>(this.level.cols).fill(null));

    for (let r = 0; r < this.level.rows; r++) {
      for (let c = 0; c < this.level.cols; c++) {
        const obs = this.engine.obstacles ? this.engine.obstacles[r][c] : 'none';
        const f = this.engine.grid[r][c];

        const oldView = this.views[r]?.[c];
        if (oldView && oldView.isValid) {
          this.nodeFruit.delete(oldView);
          this.viewSpecialKinds.delete(oldView);
          oldView.destroy();
        }

        if (obs === 'rock') {
          this.views[r][c] = null;
          this.obstacleNodes[r][c] = this.createObstacleNode('rock', r, c);
        } else {
          if (f) {
            const node = this.createFruitNode(f, r, c);
            this.views[r][c] = node;
            const spKind = this.engine.specials ? this.engine.specials[r][c] : null;
            if (spKind) {
              this.viewSpecialKinds.set(node, spKind);
              this.applySpecialDeco(node, spKind, f);
            }
          } else {
            this.views[r][c] = null;
          }
          if (obs === 'vine') {
            this.obstacleNodes[r][c] = this.createObstacleNode('vine', r, c);
          }
        }
      }
    }
    this.syncAllSpecialDecos();
    this.syncAllFrozenVisuals();
    this.redrawWaterLayer();
    this.redrawLightningLayer();
  }

  private spawnJuiceSplat(x: number, y: number, color: Color): void {
    const splatFrame = this.app.frames['juice_splat'] || null;
    if (splatFrame) {
      const fx = this.acquireFxSprite('splat', this.splatLayer, splatFrame, x, y, this.cellSize * 1.08, this.cellSize * 1.08, color, 85, 'JuiceSplat');
      fx.node.angle = ((x * 13 + y * 29) % 360 + 360) % 360;
      fx.node.setScale(0.4, 0.4, 1);
      tween(fx.node).to(0.42, { scale: new Vec3(1.12, 1.12, 1) }, { easing: 'quadOut' }).call(() => {
        this.releaseFxSprite('splat', fx.node, 36);
      }).start();
      tween(fx.op).delay(0.14).to(0.28, { opacity: 0 }).start();
      return;
    }
    const n = makeNode('JuiceSplat', this.splatLayer, x, y, this.cellSize, this.cellSize);
    const g = addG(n);
    const c1 = new Color(color.r, color.g, color.b, 62);
    const c2 = new Color(color.r, color.g, color.b, 48);
    circle(g, 0, 0, this.cellSize * 0.3, c1);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + x * 0.13;
      const r = this.cellSize * (0.26 + (i % 2) * 0.1);
      circle(g, Math.cos(a) * r, Math.sin(a) * r, this.cellSize * (0.1 + (i % 3) * 0.03), c2);
    }
    const op = n.addComponent(UIOpacity);
    n.setScale(0.4, 0.4, 1);
    tween(n).to(0.42, { scale: new Vec3(1.12, 1.12, 1) }, { easing: 'quadOut' }).call(() => {
      Tween.stopAllByTarget(op);
      if (n.isValid) n.destroy();
    }).start();
    tween(op).delay(0.14).to(0.28, { opacity: 0 }).start();
  }

  private flyGoalIconToHud(fruit: FruitType | 'water', boardLocal: Vec3, chipNode: Node, delay: number): void {
    // Convert board local point to GameView root space
    const boardUt = this.boardRoot.getComponent(UITransform)!;
    const worldStart = boardUt.convertToWorldSpaceAR(boardLocal);
    const rootUt = this.root.getComponent(UITransform)!;
    const startLocal = rootUt.convertToNodeSpaceAR(worldStart);

    const chipUt = chipNode.getComponent(UITransform)!;
    const worldEnd = chipUt.convertToWorldSpaceAR(new Vec3(0, 0, 0));
    const endLocal = rootUt.convertToNodeSpaceAR(worldEnd);

    const sp = makeSprite(this.root, this.app.frames[fruit === ('water' as string) ? 'water_drop' : fruit] || null, startLocal.x, startLocal.y, 34, 34, 'FlyGoalFruit');
    const op = sp.node.addComponent(UIOpacity);
    const midX = (startLocal.x + endLocal.x) / 2;
    const midY = Math.max(startLocal.y, endLocal.y) + 60;
    tween(sp.node)
      .delay(delay)
      .to(0.16, { position: new Vec3(midX, midY, 0), scale: new Vec3(1.15, 1.15, 1) }, { easing: 'quadOut' })
      .to(0.24, { position: new Vec3(endLocal.x, endLocal.y, 0), scale: new Vec3(0.75, 0.75, 1) }, { easing: 'quadIn' })
      .call(() => {
        Tween.stopAllByTarget(op);
        if (sp.node.isValid) sp.node.destroy();
        if (chipNode && chipNode.isValid) {
          VfxManager.playGoalHit(chipNode);
        }
      })
      .start();
  }

  private spawnBouncyScore(text: string, x: number, y: number, highlight: boolean): void {
    const l = makeLabel(this.fxBoardLayer, text, x, y, {
      fontSize: highlight ? 34 : 28,
      color: highlight ? hex('#FFE34D') : hex('#FFFFFF'),
      outlineColor: hex('#6B3412'),
      outlineWidth: highlight ? 6 : 5,
      width: 340,
    });
    const n = l.node;
    const op = n.addComponent(UIOpacity);
    n.setScale(0.3, 0.3, 1);
    tween(n)
      .to(0.12, { scale: new Vec3(1.25, 1.25, 1) }, { easing: 'backOut' })
      .to(0.1, { scale: new Vec3(1, 1, 1) })
      .to(0.42, { position: new Vec3(x, y + 58, 0) }, { easing: 'quadOut' })
      .call(() => {
        Tween.stopAllByTarget(op);
        if (n.isValid) n.destroy();
      })
      .start();
    tween(op).delay(0.45).to(0.2, { opacity: 0 }).start();
  }

  private showComboCallout(comboIndex: number): void {
    const words = ['', '连击！', '超棒！', '太爽了！', '疯狂果力！', '果力全开！'];
    const w = words[Math.min(comboIndex, words.length - 1)];
    const colors = [hex('#FFFFFF'), hex('#FFD84D'), hex('#FF8A4C'), hex('#FF5B7A'), hex('#A9E84E'), hex('#7BE3FF')];
    const col = colors[Math.min(comboIndex, colors.length - 1)];
    const jitterX = ((comboIndex % 3) - 1) * 55;
    const l = makeLabel(this.fxBoardLayer, w, jitterX, this.span / 2 + 22, {
      fontSize: 38 + Math.min(12, comboIndex * 3),
      color: col,
      outlineColor: hex('#6B2E10'),
      outlineWidth: 7,
      width: 420,
    });
    const n = l.node;
    const op = n.addComponent(UIOpacity);
    n.setScale(0.4, 0.4, 1);
    tween(n).to(0.16, { scale: new Vec3(1.2, 1.2, 1) }, { easing: 'backOut' }).to(0.08, { scale: new Vec3(1, 1, 1) }).start();
    tween(op).delay(0.4).to(0.22, { opacity: 0 }).call(() => {
      if (n.isValid) n.destroy();
    }).start();
  }


  private async animateGravityStep(step: CascadeStep): Promise<void> {
    const nextViews: (Node | null)[][] = Array.from({ length: this.level.rows }, () =>
      Array<Node | null>(this.level.cols).fill(null)
    );
    const movedNodes = new Set<Node>();
    const landedNodes: Node[] = [];
    let maxMoveDur = 0.16;

    for (const f of step.falls) {
      const n = this.views[f.fromR] ? this.views[f.fromR][f.fromC] : null;
      if (n && n.isValid) {
        nextViews[f.toR][f.toC] = n;
        movedNodes.add(n);
        landedNodes.push(n);
        const target = this.cellLocal(f.toR, f.toC);
        const drop = Math.max(1, f.toR - f.fromR);
        const d = 0.13 + drop * 0.023;
        maxMoveDur = Math.max(maxMoveDur, d);
        tween(n).to(d, { position: target }, { easing: 'quadIn' }).start();
      }
    }
    for (let r = 0; r < this.level.rows; r++) {
      for (let c = 0; c < this.level.cols; c++) {
        const n = this.views[r][c];
        if (!n || !n.isValid || movedNodes.has(n)) continue;
        if (!nextViews[r][c]) nextViews[r][c] = n;
      }
    }

    let maxEmpty = 1;
    for (const s of step.spawns) maxEmpty = Math.max(maxEmpty, -s.fromRow);
    const spawnDur = 0.13 + maxEmpty * 0.02;
    maxMoveDur = Math.max(maxMoveDur, spawnDur);

    for (const s of step.spawns) {
      const n = this.createFruitNode(s.fruit, s.r, s.c, s.fromRow);
      nextViews[s.r][s.c] = n;
      landedNodes.push(n);
      const target = this.cellLocal(s.r, s.c);
      tween(n).to(spawnDur, { position: target }, { easing: 'quadIn' }).start();
    }

    this.views = nextViews;
    this.syncAllSpecialDecos();
    await this.wait((maxMoveDur + 0.015) * this.finishingPaceMul());
    if (this.destroyed) return;

    // Jelly landing squash & stretch on inner Icon nodes (never fights wrapper position tweens)
    for (const n of landedNodes) {
      if (!n || !n.isValid) continue;
      const icon = n.getChildByName('Icon');
      if (icon && icon.isValid) {
        VfxManager.playBounceLand(icon);
      }
    }
    this.syncAllFrozenVisuals();
    this.redrawWaterLayer();
    this.redrawLightningLayer();
    await this.wait(0.12 * this.finishingPaceMul());
  }

  private syncViewsWithEngine(): void {
    // Verify positions & types match engine; rebuild only if mismatch (safety net).
    for (let r = 0; r < this.level.rows; r++) {
      for (let c = 0; c < this.level.cols; c++) {
        const n = this.views[r][c];
        if (!n || !n.isValid || this.nodeFruit.get(n) !== this.engine.grid[r][c]) {
          this.rebuildFromEngineGrid();
          return;
        }
      }
    }
  }


  // ---------------------------------------------------------------------------
  // Hints
  // ---------------------------------------------------------------------------

  private showHintPulse(manual = false): void {
    const lowMoves = this.engine.movesLeft <= 5;
    const mv = this.engine.findBestMove(undefined, lowMoves);
    if (!mv) return;
    this.drawHintRing([mv.a, mv.b]);
    if (manual) {
      const msg = mv.maxGroup >= 12
        ? '发现强力特效组合！快交换翻盘吧！'
        : mv.maxGroup >= 4
          ? '试试这一步，可以触发四消果力！'
          : lowMoves
            ? '残局推荐：交换发光两格稳步破局'
            : '提示：交换发光的两格可以消除';
      showToast(this.app, msg);
    }
    // Auto fade hint after 3.2s
    this.wait(3.2).then(() => {
      if (!this.destroyed && this.hintActive) this.drawHintRing([]);
    });
  }

  // ---------------------------------------------------------------------------
  // Score celebrations T1 / T2 / T3
  // ---------------------------------------------------------------------------

  private evaluateCelebration(singleGain: number, baseScore: number): void {
    const s3 = this.level.star3;
    let tier = 0;
    // T3 has once-per-level cap; fall through to T2/T1 if already shown or on cooldown.
    if (!this.t3Shown && (singleGain >= 0.8 * s3 || baseScore >= 3.0 * s3)) {
      this.t3Shown = true;
      tier = 3;
    } else if (this.engine.movesUsed - this.lastT2Move >= 2 && (singleGain >= 0.5 * s3 || baseScore >= 2.0 * s3)) {
      this.lastT2Move = this.engine.movesUsed;
      tier = 2;
    } else if (singleGain >= 0.25 * s3 || baseScore >= 1.5 * s3) {
      tier = 1;
    }
    if (tier === 0) return;
    this.bestTier = Math.max(this.bestTier, tier);
    if (tier === 3) {
      void this.playCelebration(3);
    } else {
      this.playCelebration(tier);
    }
  }

  /** Plays T1/T2 non-blocking celebration or T3 full-screen carnival. Returns when finished. */
  async playCelebration(tier: number): Promise<void> {
    if (this.destroyed) return;
    const colors = ['#FF5B6E', '#FFD84D', '#6CBF5A', '#FF9A2E', '#F3E65C'];
    if (tier === 1) {
      // Juice fountains from 4 board corners
      this.app.sound.play('win', 0.65);
      const corners = [
        [-this.span / 2, -this.span / 2],
        [this.span / 2, -this.span / 2],
        [-this.span / 2, this.span / 2],
        [this.span / 2, this.span / 2],
      ];
      for (const c of corners) {
        this.burstParticles(c[0], c[1], 22, colors, this.cellSize * 3.4, false);
        this.burstParticles(c[0], c[1], 8, ['#FFF59A', '#FFFFFF'], this.cellSize * 2.5, true);
      }
      const n = makeNode('T1Banner', this.app.fxLayer, 0, 392, 520, 70);
      const g = addG(n);
      rr(g, 0, 0, 400, 62, 31, hex('#FF9A2E'), hex('#FFFFFF'), 3);
      makeLabel(n, '超甜时刻 · 果汁喷泉！', 0, 0, { fontSize: 26, color: PAL.white, outlineColor: hex('#C96814'), outlineWidth: 3, width: 380 });
      const op = n.addComponent(UIOpacity);
      n.setScale(0.6, 0.6, 1);
      tween(n).to(0.2, { scale: new Vec3(1.1, 1.1, 1) }, { easing: 'backOut' }).start();
      tween(op).delay(0.85).to(0.3, { opacity: 0 }).call(() => {
        if (n.isValid) n.destroy();
      }).start();
      return;
    }

    if (tier === 2) {
      this.app.sound.play('win', 0.8);
      const strip = makeNode('T2Parade', this.app.fxLayer, 0, 430, 900, 140);
      const g = addG(strip);
      rr(g, 0, -48, 520, 46, 23, hex('#FF8A4C'), hex('#FFFFFF'), 2);
      makeLabel(strip, '超甜时刻 · 果力巡游！', 0, -48, { fontSize: 24, color: PAL.white, outlineColor: hex('#B9531F'), outlineWidth: 2 });
      const keys = ['watermelon', 'banana', 'apple', 'starfruit', 'lemon', 'cherry'];
      keys.forEach((k, i) => {
        const sp = makeSprite(strip, this.app.frames[k] || null, -420 - i * 70, 14, 86, 86, 'ParadeFruit');
        tween(sp.node).to(1.5, { position: new Vec3(460 - i * 30, 18, 0) }, { easing: 'sineInOut' }).start();
      });
      // Confetti from top
      for (let i = 0; i < 32; i++) {
        const sx = -350 + Math.random() * 700;
        const p = makeSprite(this.app.fxLayer, this.app.frames['star'] || null, sx, 660, 20, 20, 'Confetti');
        p.color = hex(colors[i % colors.length]);
        const op = p.node.addComponent(UIOpacity);
        tween(p.node).to(1.4 + Math.random() * 0.4, { position: new Vec3(sx + (Math.random() - 0.5) * 90, 360, 0), angle: 220 }).start();
        tween(op).delay(0.9).to(0.6, { opacity: 0 }).call(() => {
          if (p.node.isValid) p.node.destroy();
        }).start();
      }
      const sop = strip.addComponent(UIOpacity);
      tween(sop).delay(1.25).to(0.35, { opacity: 0 }).call(() => {
        if (strip.isValid) strip.destroy();
      }).start();
      return;
    }

    // T3: Orchard Carnival (full-screen, skippable, max once per game unless manually replayed)
    this.app.sound.play('win', 1);
    const root = makeNode('T3Carnival', this.app.modalLayer, 0, 0, 1400, 2400);
    const g = addG(root);
    // Sunset dusk gradient bands
    const bands = 24;
    const topC = hex('#4F3A78'), botC = hex('#F3A65F');
    for (let i = 0; i < bands; i++) {
      const t = i / (bands - 1);
      const col = new Color(
        Math.round(topC.r + (botC.r - topC.r) * t),
        Math.round(topC.g + (botC.g - topC.g) * t),
        Math.round(topC.b + (botC.b - topC.b) * t),
        245
      );
      rectFill(g, 0, 660 - i * 56, 1400, 58, col);
    }
    // Twinkling stars
    for (let i = 0; i < 40; i++) {
      star(g, -340 + ((i * 83) % 680), 180 + ((i * 53) % 420), 5 + (i % 4), hex('#FFF4C4', 210));
    }
    makeLabel(root, '超甜嘉年华！', 0, 360, {
      fontSize: 68,
      color: hex('#FFD84D'),
      outlineColor: hex('#6E2D7A'),
      outlineWidth: 10,
      shadow: true,
    });
    makeLabel(root, '果园同庆 · 超高分解锁限定演出', 0, 288, { fontSize: 24, color: hex('#FFF3D0'), outlineColor: hex('#6E2D7A'), outlineWidth: 3 });

    // 4 themed fireworks around screen
    const fireworkPos = [
      { x: -205, y: 110, col: hex('#FF6577'), ring: hex('#93D671'), kind: 'watermelon' },
      { x: 205, y: 135, col: hex('#FFE36B'), ring: hex('#FFF1A6'), kind: 'lemon' },
      { x: -190, y: -80, col: hex('#B9D94E'), ring: hex('#F1F8B8'), kind: 'starfruit' },
      { x: 210, y: -95, col: hex('#FF6B84'), ring: hex('#FFD1DC'), kind: 'cherry' },
    ];
    for (const fw of fireworkPos) {
      const fn = makeNode('Firework_' + fw.kind, root, fw.x, fw.y, 220, 220);
      const fg = addG(fn);
      if (fw.kind === 'starfruit') star(fg, 0, 0, 64, fw.col, fw.ring, 4);
      else {
        circle(fg, 0, 0, 58, fw.kind === 'watermelon' ? fw.col : null, fw.ring, 8);
        if (fw.kind === 'watermelon') {
          circle(fg, 0, 0, 50, fw.col);
          for (let k = 0; k < 8; k++) {
            const a = (k * Math.PI) / 4;
            circle(fg, Math.cos(a) * 28, Math.sin(a) * 28, 4, hex('#4B2630'));
          }
        } else if (fw.kind === 'cherry') {
          circle(fg, -18, -8, 22, fw.col, hex('#A7253D'), 3);
          circle(fg, 18, -8, 22, fw.col, hex('#A7253D'), 3);
        } else {
          circle(fg, 0, 0, 30, fw.ring);
        }
      }
      fn.setScale(0.2, 0.2, 1);
      const fop = fn.addComponent(UIOpacity);
      tween(fn).repeatForever(tween<Node>().to(0.75, { scale: new Vec3(1.15, 1.15, 1) }).to(0.75, { scale: new Vec3(0.6, 0.6, 1) })).start();
      tween(fop).repeatForever(tween<UIOpacity>().to(0.75, { opacity: 255 }).to(0.75, { opacity: 130 })).start();
      this.burstParticlesRoot(root, fw.x, fw.y, 18, [fw.kind === 'lemon' ? '#FFE36B' : '#FF8FA3', '#FFF6B5'], 150);
    }

    // Parade along bottom
    const marchKeys: FruitType[] = ['watermelon', 'banana', 'apple', 'starfruit', 'lemon', 'cherry'];
    marchKeys.forEach((k, i) => {
      const sp = makeSprite(root, this.app.frames[k] || null, -260 + i * 104, -275 + (i % 2) * 12, 96, 96, 'MarchFruit');
      const baseY = -275 + (i % 2) * 12;
      tween(sp.node).repeatForever(tween<Node>().to(0.4, { position: new Vec3(sp.node.position.x, baseY + 14, 0) }).to(0.4, { position: new Vec3(sp.node.position.x, baseY, 0) })).start();
    });

    // Confetti rain using world-sized box
    for (let i = 0; i < 48; i++) {
      const sx = -350 + ((i * 71) % 700);
      const p = makeSprite(root, this.app.frames[i % 2 === 0 ? 'star' : 'dot'] || null, sx, 720 + i * 11, 18, 18, 'RainConfetti');
      p.color = hex(colors[i % colors.length]);
      tween(p.node).to(2.8 + (i % 5) * 0.2, { position: new Vec3(sx + ((i % 2 === 0) ? 45 : -45), -560, 0), angle: 320 }).start();
    }

    let closed = false;
    let resolveClick: () => void = () => {};
    const clickPromise = new Promise<void>((res) => {
      resolveClick = res;
    });
    const closeAll = () => {
      if (closed) return;
      closed = true;
      if (root.isValid) root.destroy();
      resolveClick();
    };
    const btn = makeButton(root, {
      id: 't3_close',
      x: 0,
      y: -430,
      w: 340,
      h: 88,
      text: '收下这份超甜',
      fontSize: 28,
      bg: PAL.gold,
      lip: hex('#D98E1E'),
      border: hex('#B97B22'),
      textColor: hex('#5E3B12'),
      onClick: closeAll,
    });
    void btn;
    root.on(Node.EventType.TOUCH_END, () => closeAll());

    await Promise.race([this.wait(3.8), clickPromise]);
    closeAll();
    ButtonRegistry.delete('t3_close');
    // Always restore board input after carnival closes (unless game ended or another modal is open).
    if (!this.destroyed && this.engine.status === 'playing' && !this.app.isModalOpen() && !(this.guideActive && this.guideKind === 'dialog')) {
      this.inputLocked = false;
    }
  }

  private burstParticlesRoot(parent: Node, x: number, y: number, count: number, colors: string[], spread: number): void {
    const frame = this.app.frames['dot'];
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count;
      const p = makeSprite(parent, frame || null, x, y, 16, 16, 'FwSpark');
      p.color = hex(colors[i % colors.length]);
      const op = p.node.addComponent(UIOpacity);
      tween(p.node).to(0.75, { position: new Vec3(x + Math.cos(ang) * spread, y + Math.sin(ang) * spread, 0) }, { easing: 'quadOut' }).start();
      tween(op).to(0.75, { opacity: 0 }).call(() => {
        if (p.node.isValid) p.node.destroy();
      }).start();
    }
  }

  // ---------------------------------------------------------------------------
  // Win / Lose / Pause
  // ---------------------------------------------------------------------------


  private buildVictoryBonusHost(): VictoryBonusHost {
    const tierToKind = (tier: SpecialTier): SpecialKind =>
      tier === 'mega' ? 'mega' : tier === 'super' ? 'ultra' : 'power';
    const kindToTier = (kind: SpecialKind): SpecialTier | null =>
      kind === 'mega' ? 'mega' : kind === 'ultra' ? 'super' : kind === 'power' ? 'power' : null;
    const tierColor = (tier: SpecialTier): string =>
      tier === 'mega' ? '#FF66C4' : tier === 'super' ? '#66E3FF' : '#FFE066';

    return {
      getMovesLeft: () => this.engine.movesLeft,
      decrementMovesLeft: () => {
        if (this.engine.movesLeft > 0) this.engine.movesLeft -= 1;
        this.movesLabel.string = String(this.engine.movesLeft);
      },
      addScore: (delta: number) => {
        this.engine.baseScore += delta;
        this.engine.score = this.engine.baseScore;
        this.scoreLabel.string = String(this.engine.score);
        this.drawStarBar(this.engine.score);
      },
      getScore: () => this.engine.score,
      getStarThresholds: () => ({
        star1: Math.round(this.level.star2 * 0.45),
        star2: this.level.star2,
        star3: this.level.star3,
      }),
      setInputLocked: (locked: boolean) => {
        this.inputLocked = locked;
      },
      setBonusSpeed: (multiplier: number) => {
        this.bonusSpeedMultiplier = multiplier;
      },
      getNormalConvertibleCells: (): GridCoord[] => {
        const list: GridCoord[] = [];
        for (let r = 0; r < this.level.rows; r++) {
          for (let c = 0; c < this.level.cols; c++) {
            if (!this.engine.grid[r]?.[c]) continue;
            if (this.engine.specials[r]?.[c] !== 'none') continue;
            if (this.engine.frozen[r]?.[c]) continue;
            if (this.engine.obstacles[r]?.[c] && this.engine.obstacles[r][c] !== 'none') continue;
            list.push({ r, c });
          }
        }
        return list;
      },
      getAllSpecialCells: (): SpecialCellInfo[] => {
        const list: SpecialCellInfo[] = [];
        for (let r = 0; r < this.level.rows; r++) {
          for (let c = 0; c < this.level.cols; c++) {
            if (!this.engine.grid[r]?.[c]) continue;
            const t = kindToTier(this.engine.specials[r]?.[c] || 'none');
            if (t) list.push({ r, c, tier: t });
          }
        }
        return list;
      },
      setCellSpecial: (r: number, c: number, tier: SpecialTier) => {
        this.engine.setSpecialAt(r, c, tierToKind(tier));
        this.syncSpecialDecoAt(r, c);
      },
      playAscendFx: (r: number, c: number, tier: SpecialTier) => {
        const lp = this.cellLocal(r, c);
        this.spawnShockRingSprite(lp.x, lp.y, hex(tierColor(tier)), tier === 'mega' ? 2.4 : 1.8, 0.35, 0);
        const node = this.views[r]?.[c];
        if (node && node.isValid) {
          Tween.stopAllByTarget(node);
          tween(node)
            .to(0.08, { scale: new Vec3(1.22, 1.22, 1) }, { easing: 'backOut' })
            .to(0.12, { scale: new Vec3(1, 1, 1) })
            .start();
        }
        this.app.sound.play('star', 0.45, 40);
      },
      triggerSpecialAndSettle: async (r: number, c: number, _speedMultiplier: number) => {
        const out = this.engine.detonateSpecialForBonus(r, c);
        if (!out.valid || out.steps.length === 0) return;
        this.lastMovePowers = out.powers;
        await this.animateStepsList(out.steps);
        if (this.destroyed) return;
        this.scoreLabel.string = String(this.engine.score);
        this.drawStarBar(this.engine.score);
      },
      getNormalFruitNodes: (): Node[] => {
        const nodes: Node[] = [];
        for (let r = 0; r < this.level.rows; r++) {
          for (let c = 0; c < this.level.cols; c++) {
            const n = this.views[r]?.[c];
            if (n && n.isValid && this.engine.specials[r]?.[c] === 'none') {
              nodes.push(n);
            }
          }
        }
        return nodes;
      },
      spawnIntroRing: (node: Node, radius: number, hexColor: string) => {
        if (!node || !node.isValid) return;
        const pos = node.position;
        this.spawnShockRingSprite(pos.x, pos.y, hex(hexColor), Math.max(1.2, radius / 42), 0.38, 0);
      },
      showVictoryPanel: (finalScore: number, stars: 1 | 2 | 3) => {
        if (this.destroyed) return;
        this.engine.score = finalScore;
        this.engine.stars = stars;
        const s3 = this.level.star3;
        if (this.engine.bestSingleMoveScore >= 0.8 * s3 || finalScore >= 3.0 * s3) this.bestTier = Math.max(this.bestTier, 3);
        else if (this.engine.bestSingleMoveScore >= 0.5 * s3 || finalScore >= 2.0 * s3) this.bestTier = Math.max(this.bestTier, 2);
        else if (this.engine.bestSingleMoveScore >= 0.25 * s3 || finalScore >= 1.5 * s3) this.bestTier = Math.max(this.bestTier, 1);

        if (this.guideStarted) {
          this.app.save.data.tutorialDone[String(this.level.id)] = true;
        }
        this.app.save.recordWin(this.level.id, stars, finalScore, this.bestTier);
        this.app.save.persist();
        this.app.dda.onLevelWin(this.level.id);

        this.movesLabel.string = String(this.engine.movesLeft);
        this.scoreLabel.string = String(finalScore);
        this.drawStarBar(finalScore);
        this.winStage = 'beforeShowWinModal';
        this.showWinModal();
        this.winStage = 'afterShowWinModal';
      },
      waitSeconds: (sec: number) => this.wait(sec),
    };
  }

  private async handleWin(): Promise<void> {
    this.winStage = 'handleWin_start';
    this.inputLocked = true;
    this.app.sound.play('win', 0.95);

    // 清空 engine 预估的 remainingBonus，避免与 VictoryBonusController 逐个点化+300分重复计分
    const preMoves = this.engine.movesLeft;
    this.engine.remainingBonus = preMoves * 300;
    this.engine.score = this.engine.baseScore;

    if (preMoves > 0) {
      this.showBannerPill('目标达成！2.6× 自动加速结算中', PAL.gold, hex('#C9821B'), 'skin_green');
    }
    this.winStage = 'beforeBonusLoop';
    await this.victoryBonus.runVictoryBonusSequence(this.buildVictoryBonusHost());
    this.winStage = 'afterBonusWait';
  }

  private handleLose(): void {
    this.inputLocked = true;
    this.app.dda.onLevelFail(this.level.id);
    this.app.sound.play('fail', 0.85);
    this.showLoseModal();
  }

  private showWinModal(): void {
    const m = openModal(this.app.modalLayer, 640, 890, {});
    this.modalHandle = m;
    const box = m.box;
    const g = addG(box);
    rr(g, 0, 356, 430, 72, 36, PAL.gold, hex('#C98B24'), 3);
    makeLabel(box, '闯关成功！', 0, 356, { fontSize: 34, color: hex('#5E3B12') });


    // 3 glossy stars popping in with sparkle bursts
    for (let i = 0; i < 3; i++) {
      const earned = i < this.engine.stars;
      const size = i === 1 ? 134 : 112;
      const sn = makeNode('WinStarWrap' + i, box, -136 + i * 136, i === 1 ? 234 : 214, size + 20, size + 20);
      makeSprite(sn, this.app.frames[earned ? 'star_gold' : 'star_empty'] || null, 0, 0, size, size, 'StarImg');
      sn.setScale(0, 0, 1);
      tween(sn)
        .delay(0.16 + i * 0.2)
        .to(0.26, { scale: new Vec3(1.18, 1.18, 1) }, { easing: 'backOut' })
        .to(0.1, { scale: new Vec3(1, 1, 1) })
        .call(() => {
          if (earned && box.isValid) {
            const lp = sn.position;
            this.burstParticlesRoot(box, lp.x, lp.y, 10, ['#FFD84D', '#FFFFFF', '#FF9A2E'], 95);
            this.app.sound.play('star', 0.7, 50);
          }
        })
        .start();
    }
    // Decorative trophy & gift beside title
    makeSprite(box, this.app.frames['trophy'] || null, -228, 350, 78, 78, 'WinTrophy');
    makeSprite(box, this.app.frames['gift'] || null, 228, 350, 76, 76, 'WinGift');

    makeLabel(box, `${this.engine.score}`, 0, 112, { fontSize: 52, color: PAL.ink, width: 560 });
    makeLabel(box, `剩余步数奖励 +${this.engine.remainingBonus}  ·  基础得分 ${this.engine.baseScore}`, 0, 64, {
      fontSize: 18,
      color: PAL.muted,
      bold: false,
      width: 580,
    });

    // Goals check row
    const gp = this.engine.goalProgress();
    gp.forEach((item, i) => {
      const gx = gp.length === 1 ? 0 : i === 0 ? -140 : 140;
      const chip = makeNode('WinGoal' + i, box, gx, -2, 240, 56);
      const cg = addG(chip);
      rr(cg, 0, 0, 236, 54, 27, hex('#E9F6DE'), hex('#BFE0AC'), 2);
      circle(cg, -86, 0, 14, hex('#6CBF5A'));
      drawCheck(cg, -86, 0, 16, PAL.white);
      makeLabel(chip, `${FRUIT_META[item.fruit].name} ${item.current}/${item.target}`, 14, 0, { fontSize: 19, color: hex('#3D7333'), width: 170 });
    });

    // 超甜印章 badge (tap to replay animation)
    if (this.bestTier >= 1) {
      const names = ['', 'T1 果汁喷泉', 'T2 果力巡游', 'T3 果园嘉年华'];
      const badge = makeButton(box, {
        id: 'win_badge',
        x: 0,
        y: -74,
        w: 420,
        h: 58,
        text: `超甜印章：${names[this.bestTier]}（点我回放）`,
        fontSize: 18,
        bg: hex('#FFF0D2'),
        lip: hex('#E5C48B'),
        border: hex('#E0B978'),
        textColor: hex('#8A5818'),
        radius: 29,
        onClick: () => {
          void this.playCelebration(this.bestTier);
        },
      });
      void badge;
    } else {
      makeLabel(box, '打出更高单步分数可解锁超甜动画印章', 0, -74, { fontSize: 17, color: PAL.muted, bold: false, width: 540 });
    }

    makeLabel(box, `2★ 分数线 ${this.level.star2}  ·  3★ 分数线 ${this.level.star3}`, 0, -130, {
      fontSize: 17,
      color: hex('#8A6A44'),
      bold: false,
      width: 560,
    });

    const isLastDemoLevel = this.level.id >= 500;
    if (isLastDemoLevel || this.level.id === 10 || this.level.id === 19 || this.level.id <= 3) {
      const msg = this.level.id === 10 ? '太棒啦！第 11 关即将解锁新水果「杨桃」！' : this.level.id === 19 ? '太棒啦！第 20 关即将解锁「车厘子」！' : this.level.id === 500 ? '恭喜通关全部 500 关！' : '继续闯关，解锁更多水果与自然灾害章节！';
      makeLabel(box, msg, 0, -180, {
        fontSize: 18,
        color: hex('#3F8E3B'),
        width: 580,
      });
    }

    makeButton(box, {
      id: 'win_home',
      x: isLastDemoLevel ? -150 : -156,
      y: -300,
      w: 260,
      h: 92,
      text: '返回首页',
      fontSize: 26,
      skin: 'panel_cream',
      bg: hex('#FFF3DC'),
      lip: hex('#DFBE8C'),
      border: hex('#CFA874'),
      textColor: hex('#6E4E30'),
      onClick: () => {
        m.close(false);
        this.modalHandle = null;
        this.app.showHome();
      },
    });

    if (!isLastDemoLevel) {
      makeButton(box, {
        id: 'win_next',
        x: 138,
        y: -300,
        w: 290,
        h: 92,
        text: '下一关',
        fontSize: 30,
        skin: 'skin_gold',
        bg: PAL.gold,
        lip: hex('#D98E1E'),
        border: hex('#B97B22'),
        textColor: hex('#5E3B12'),
        onClick: () => {
          m.close(false);
          this.modalHandle = null;
          this.app.startLevel(this.level.id + 1, !this.app.save.data.tutorialDone[String(this.level.id + 1)]);
        },
      });
    } else {
      makeButton(box, {
        id: 'win_replay',
        x: 150,
        y: -300,
        w: 260,
        h: 92,
        text: '再玩一次',
        fontSize: 26,
        skin: 'skin_gold',
        bg: PAL.gold,
        lip: hex('#D98E1E'),
        border: hex('#B97B22'),
        textColor: hex('#5E3B12'),
        onClick: () => {
          m.close(false);
          this.modalHandle = null;
          this.app.startLevel(this.level.id, false);
        },
      });
    }

    // Confetti burst around box
    this.burstParticlesRoot(m.root, 0, 160, 30, ['#FF5B6E', '#FFD84D', '#6CBF5A', '#FFB53F'], 360);
  }

  private showLoseModal(): void {
    const m = openModal(this.app.modalLayer, 620, 760, {});
    this.modalHandle = m;
    const box = m.box;
    const g = addG(box);
    rr(g, 0, 296, 420, 72, 36, hex('#FFB37A'), hex('#D68346'), 3);
    makeLabel(box, '差一点点！', 0, 296, { fontSize: 34, color: hex('#6B3B16') });
    makeSprite(box, this.app.frames[this.level.powerIntro.fruit] || null, 0, 184, 110, 110);
    makeLabel(box, '步数用完啦，目标就差一点点！\n试试多凑 4 消触发水果果力，再来一次一定行！', 0, 84, {
      fontSize: 21,
      color: PAL.ink,
      width: 540,
      lineHeight: 32,
    });

    // Remaining goals
    const gp = this.engine.goalProgress();
    gp.forEach((item, i) => {
      const gx = gp.length === 1 ? 0 : i === 0 ? -135 : 135;
      makeLabel(box, `还差 ${FRUIT_META[item.fruit].name} × ${item.remaining}`, gx, 4, { fontSize: 20, color: hex('#B35A32'), width: 270 });
    });

    // DDA 复活：只差最后 ≤3 个 / ≤20% 目标时，本局免费 +5 步继续挑战一次。
    const totalRemaining = gp.reduce((sum, item) => sum + item.remaining, 0);
    const totalTargets = gp.reduce((sum, item) => sum + item.target, 0);
    if (!this.revivedOnce && this.app.dda.shouldOfferRevive(totalRemaining, totalTargets)) {
      makeButton(box, {
        id: 'fail_revive',
        x: 0,
        y: -118,
        w: 420,
        h: 72,
        text: '免费续命 · +5 步',
        fontSize: 25,
        skin: 'skin_gold',
        bg: PAL.gold,
        lip: hex('#D98E1E'),
        border: hex('#B97B22'),
        textColor: hex('#5E3B12'),
        onClick: () => {
          m.close(false);
          this.modalHandle = null;
          this.revivedOnce = true;
          this.engine.status = 'playing';
          this.engine.movesLeft = 5;
          this.engine.luckyDropFactor = this.app.dda.getLuckyDropFactor(this.level.id);
          this.syncHudFromEngine(true);
          this.inputLocked = false;
          this.app.sound.play('star', 0.9);
          showToast(this.app, '续命成功！再战 +5 步');
        },
      });
    }

    makeButton(box, {
      id: 'fail_home',
      x: -140,
      y: -220,
      w: 240,
      h: 92,
      text: '回首页',
      fontSize: 26,
      skin: 'panel_cream',
      bg: hex('#FFF3DC'),
      lip: hex('#DFBE8C'),
      border: hex('#CFA874'),
      textColor: hex('#6E4E30'),
      onClick: () => {
        m.close(false);
        this.modalHandle = null;
        this.app.showHome();
      },
    });
    makeButton(box, {
      id: 'fail_retry',
      x: 140,
      y: -220,
      w: 240,
      h: 92,
      text: '再来一次',
      fontSize: 27,
      skin: 'skin_gold',
      bg: PAL.gold,
      lip: hex('#D98E1E'),
      border: hex('#B97B22'),
      textColor: hex('#5E3B12'),
      onClick: () => {
        m.close(false);
        this.modalHandle = null;
        this.app.startLevel(this.level.id, this.guideActive);
      },
    });
  }

  private openPauseModal(): void {
    if (this.engine.status !== 'playing' || this.app.isModalOpen()) return;
    this.app.paused = true;
    const m = openModal(this.app.modalLayer, 580, 760, {
      onClosed: () => {
        this.app.paused = false;
      },
    });
    this.modalHandle = m;
    const box = m.box;
    const g = addG(box);
    rr(g, 0, 292, 360, 70, 35, PAL.gold, hex('#C98B24'), 3);
    makeLabel(box, '游戏暂停', 0, 292, { fontSize: 32, color: hex('#5E3B12') });
    makeLabel(box, `第 ${this.level.id} 关 · ${this.level.name}`, 0, 214, { fontSize: 21, color: PAL.muted, width: 480 });

    makeButton(box, {
      id: 'pause_resume',
      x: 0,
      y: 120,
      w: 380,
      h: 86,
      text: '继续游戏',
      fontSize: 28,
      skin: 'skin_green',
      bg: PAL.gold,
      lip: hex('#D98E1E'),
      border: hex('#B97B22'),
      textColor: hex('#5E3B12'),
      onClick: () => {
        this.modalHandle = null;
        m.close(true);
      },
    });

    makeButton(box, {
      id: 'pause_sound',
      x: 0,
      y: 18,
      w: 380,
      h: 80,
      text: this.app.save.data.soundOn ? '音效：开启' : '音效：关闭',
      fontSize: 23,
      bg: hex('#EEF7E2'),
      lip: hex('#A8CF92'),
      border: hex('#94C17E'),
      textColor: hex('#3D7333'),
      onClick: () => {
        this.app.sound.toggle();
        // Update specific button label
        const btnLabel = findPauseSoundLabel(box);
        if (btnLabel) btnLabel.string = this.app.save.data.soundOn ? '音效：开启' : '音效：关闭';
      },
    });

    makeButton(box, {
      id: 'pause_restart',
      x: -128,
      y: -104,
      w: 238,
      h: 86,
      text: '重新开始',
      fontSize: 24,
      skin: 'panel_cream',
      bg: hex('#FFF3DC'),
      lip: hex('#DFBE8C'),
      border: hex('#CFA874'),
      textColor: hex('#6E4E30'),
      onClick: () => {
        m.close(false);
        this.modalHandle = null;
        this.app.paused = false;
        this.app.startLevel(this.level.id, this.guideActive);
      },
    });
    makeButton(box, {
      id: 'pause_home',
      x: 128,
      y: -104,
      w: 238,
      h: 86,
      text: '返回首页',
      fontSize: 24,
      skin: 'panel_cream',
      bg: hex('#FFF3DC'),
      lip: hex('#DFBE8C'),
      border: hex('#CFA874'),
      textColor: hex('#6E4E30'),
      onClick: () => {
        m.close(false);
        this.modalHandle = null;
        this.app.paused = false;
        this.app.showHome();
      },
    });

    makeLabel(box, '小贴士：' + this.level.tip, 0, -248, {
      fontSize: 17,
      color: PAL.muted,
      bold: false,
      width: 480,
      lineHeight: 26,
      wrap: true,
    });
  }

  // Expose client-screen position of a board cell for automated E2E input.
  cellLocalPoint(r: number, c: number): Vec3 {
    return this.cellLocal(r, c);
  }

  getBoardRoot(): Node {
    return this.boardRoot;
  }

  /** Developer/E2E helper: place two adjacent same-fruit power specials on board to test combining via real input. */

  /** Developer/E2E visual showcase: play real VFX for a given fruit & power level (1-3) without mutating score. */
  previewPowerVfx(fruit: FruitType, level: number): void {
    const lv: 1 | 2 | 3 = level === 3 ? 3 : level === 2 ? 2 : 1;
    const core = { r: Math.floor(this.level.rows / 2), c: Math.floor(this.level.cols / 2) };
    const grp = { fruit, cells: [core], size: 5, width: 5, height: 1, isLine: true, lineDir: 'row' as const };
    const res = computePowerCells(this.level.rows, this.level.cols, this.engine.grid, grp, lv, core);
    const ev: PowerEvent = { fruit, level: lv, core, direction: res.direction, cells: res.cells, bursts: res.bursts, groupSize: 5, source: 'match' };
    this.playPowerEffects([ev]);
    // Light up & burst preview cells exactly as blade/thunder/lance reaches them
    for (const c of res.cells) {
      const lp = this.cellLocal(c.r, c.c);
      const d = this.powerPopDelay(ev, c.r, c.c);
      this.spawnSplatStamp(lp.x, lp.y, FRUIT_META[fruit].color, 1.15, d + 0.04);
      this.spawnGlowFlash(lp.x, lp.y, hex('#FFFFFF'), this.cellSize * 1.25, 0.2, d + 0.02);
      this.burstParticles(lp.x, lp.y, 4, fruit === 'banana' ? ['#FFD84D', '#FFF4A8'] : fruit === 'apple' ? ['#FF4B2E', '#FFB199'] : ['#D8FF6A', '#FFFFFF'], this.cellSize * 0.75, false);
    }
  }



  private applyWindShiftToViews(snapshot: (FruitType | null)[][], windShift?: { rows: number[]; shift: number }): void {
    for (const n of this.nodeFruit.keys()) {
      if (n && n.isValid) { Tween.stopAllByTarget(n); n.destroy(); }
    }
    this.nodeFruit.clear();
    this.viewSpecialKinds.clear();
    this.fruitLayer.removeAllChildren();
    this.views = Array.from({ length: this.level.rows }, () => Array<Node | null>(this.level.cols).fill(null));
    const rowSet = new Set(windShift ? windShift.rows : []);
    const shiftPx = (windShift ? windShift.shift : 1) * this.stepPx;

    for (let r = 0; r < this.level.rows; r++) {
      for (let c = 0; c < this.level.cols; c++) {
        const f = snapshot[r] ? snapshot[r][c] : null;
        if (f) {
          const n = this.createFruitNode(f, r, c);
          this.views[r][c] = n;
          const target = this.cellLocal(r, c);
          if (rowSet.has(r)) {
            n.setPosition(target.x - shiftPx * 0.8, target.y, 0);
            n.setScale(0.88, 0.88, 1);
            tween(n).to(0.2, { position: target, scale: new Vec3(1, 1, 1) }, { easing: 'quadOut' }).start();
          }
        }
      }
    }
    this.syncAllSpecialDecos();
    this.syncAllFrozenVisuals();
    this.redrawWaterLayer();
  }

  private redrawWaterLayer(): void {
    if (!this.waterG) return;
    const g = this.waterG;
    g.clear();
    for (let r = 0; r < this.level.rows; r++) {
      for (let c = 0; c < this.level.cols; c++) {
        if (this.engine.water[r] && this.engine.water[r][c] > 0) {
          const lp = this.cellLocal(r, c);
          // Bright cyan puddle with white rim + bubbles + corner droplet badge (visible under fruits & over blue tiles)
          rr(g, lp.x, lp.y - 1, this.cellSize - 1, this.cellSize - 1, 12, new Color(20, 200, 255, 155), hex('#F2FFFF', 250), 3.5);
          seg(g, lp.x - this.cellSize * 0.28, lp.y - this.cellSize * 0.26, lp.x + this.cellSize * 0.06, lp.y - this.cellSize * 0.18, hex('#FFFFFF', 225), 3.5);
          circle(g, lp.x - this.cellSize * 0.26, lp.y + this.cellSize * 0.24, 3.2, hex('#FFFFFF', 215));
          circle(g, lp.x - this.cellSize * 0.15, lp.y + this.cellSize * 0.31, 2.2, hex('#FFFFFF', 200));
          const bx = lp.x + this.cellSize * 0.33, by = lp.y - this.cellSize * 0.31;
          circle(g, bx, by - 2, 9, hex('#0E6BA8'), hex('#FFFFFF', 245), 2);
          poly(g, [[bx, by + 4], [bx - 4, by - 1], [bx, by - 7], [bx + 4, by - 1]], hex('#8CE8FF'));
        }
      }
    }
  }

  private syncAllFrozenVisuals(): void {
    for (let r = 0; r < this.level.rows; r++) {
      for (let c = 0; c < this.level.cols; c++) {
        const n = this.views[r] ? this.views[r][c] : null;
        if (!n || !n.isValid) continue;
        const shouldFreeze = !!(this.engine.frozen[r] && this.engine.frozen[r][c]);
        const existing = n.getChildByName('IceBlock');
        if (shouldFreeze && !existing) {
          const ice = makeNode('IceBlock', n, 0, 0, this.cellSize, this.cellSize);
          const g = addG(ice);
          rr(g, 0, 0, this.cellSize * 0.98, this.cellSize * 0.98, 13, new Color(170, 232, 255, 95), hex('#F2FEFF', 240), 3);
          seg(g, -this.cellSize * 0.3, this.cellSize * 0.32, this.cellSize * 0.05, this.cellSize * 0.05, hex('#FFFFFF', 215), 2.5);
          seg(g, this.cellSize * 0.1, -this.cellSize * 0.08, this.cellSize * 0.32, -this.cellSize * 0.3, hex('#FFFFFF', 180), 2);
          circle(g, -this.cellSize * 0.34, -this.cellSize * 0.34, 3, hex('#FFFFFF', 200));
        } else if (!shouldFreeze && existing) {
          existing.destroy();
        }
      }
    }
  }

  private redrawLightningLayer(): void {
    if (!this.lightningG) return;
    const g = this.lightningG;
    g.clear();
    for (const p of this.engine.lightningMarks || []) {
      const lp = this.cellLocal(p.r, p.c);
      // High-contrast dark outer ring + bright gold inner ring (stands out even on yellow bananas/starfruit)
      circle(g, lp.x, lp.y, this.cellSize * 0.5, null, hex('#4A1B6D', 235), 7);
      circle(g, lp.x, lp.y, this.cellSize * 0.48, null, hex('#FFE23B'), 4);
      // Bigger lightning badge on dark plum plaque at top-center of cell
      const bx = lp.x, by = lp.y + this.cellSize * 0.36;
      rr(g, bx, by, 28, 32, 9, hex('#5A1E7E', 240), hex('#FFE23B'), 2.5);
      poly(g, [
        [bx + 3, by + 12], [bx - 8, by - 1], [bx - 2, by - 1], [bx - 6, by - 12],
        [bx + 8, by + 2], [bx + 2, by + 2], [bx + 7, by + 12],
      ], hex('#FFE23B'));
    }
  }

  private playHazardBannerAndVfx(evs: HazardEvent[]): void {
    for (const ev of evs) {
      if (ev.type === 'typhoon') {
        this.showBannerPill('台风来袭 · 整行吹移！', hex('#63C8E4'), hex('#2B7A99'), 'skin_blue');
        this.app.sound.play('slash', 0.7, 60);
        // Wind streak lines sweeping across board
        for (let i = 0; i < 5; i++) {
          const wy = -this.span * 0.3 + i * this.span * 0.15;
          const n = makeNode('WindStreak', this.fxBoardLayer, -this.span * 0.7, wy, 200, 20);
          const wg = addG(n);
          seg(wg, -80, 0, 80, 0, hex('#FFFFFF', 200), 5);
          seg(wg, -40, -8, 50, -8, hex('#DFF6FF', 180), 3);
          tween(n).to(0.55, { position: new Vec3(this.span * 0.85, wy, 0) }, { easing: 'quadIn' }).call(() => {
            if (n.isValid) n.destroy();
          }).start();
        }
      } else if (ev.type === 'rain') {
        this.showBannerPill('暴雨倾盆 · 积水上涨！', hex('#4FB6F5'), hex('#256E9E'), 'skin_blue');
        for (const c of ev.cells || []) {
          const lp = this.cellLocal(c.r, c.c);
          const drop = makeSprite(this.fxBoardLayer, this.app.frames['water_drop'] || this.app.frames['dot'], lp.x, lp.y + 120, 26, 30, 'RainDrop');
          tween(drop.node).to(0.26, { position: new Vec3(lp.x, lp.y, 0) }, { easing: 'quadIn' }).call(() => {
            this.spawnGlowFlash(lp.x, lp.y, hex('#8CE0FF'), this.cellSize, 0.22);
            if (drop.node.isValid) drop.node.destroy();
          }).start();
        }
      } else if (ev.type === 'hail') {
        this.showBannerPill('冰雹寒潮 · 水果被冻住！', hex('#7FD8FF'), hex('#2E7E9E'), 'skin_blue');
        this.app.sound.play('pop', 0.8, 40);
        for (const c of ev.cells || []) {
          const lp = this.cellLocal(c.r, c.c);
          const ic = makeSprite(this.fxBoardLayer, this.app.frames['gem'] || this.app.frames['star'], lp.x, lp.y + 150, 42, 42, 'HailIce');
          tween(ic.node).to(0.26, { position: new Vec3(lp.x, lp.y, 0), scale: new Vec3(0.4, 0.4, 1) }, { easing: 'quadIn' }).call(() => {
            this.spawnShockRingSprite(lp.x, lp.y, hex('#BCEEFF'), 1.6, 0.3);
            if (ic.node.isValid) ic.node.destroy();
          }).start();
        }
      } else if (ev.type === 'lightning') {
        this.showBannerPill('落雷劈击！未躲开的水果被劈掉', hex('#FFD84D'), hex('#B56916'), 'skin_gold');
        this.app.sound.play('boom', 0.85, 60);
        for (const c of ev.cells || []) {
          const lp = this.cellLocal(c.r, c.c);
          this.spawnLaserBeam(lp.x, this.span / 2 + 30, lp.x, lp.y, hex('#FFD800'), hex('#FFF6B8'), 40, 0.5);
          this.spawnGlowFlash(lp.x, lp.y, hex('#FFF3A0'), this.cellSize * 2.4, 0.35);
          this.spawnShockRingSprite(lp.x, lp.y, hex('#FFD800'), 2.4, 0.45);
        }
      }
    }
  }

  private showUnlockFruitModal(fruit: FruitType): void {
    const m = openModal(this.app.modalLayer, 610, 740, { closeOnBackdrop: false });
    const box = m.box;
    this.modalHandle = m;

    makeSlicedSprite(box, 'skin_gold', 0, 284, 420, 68, 58, 'UnlockTitleSkin');
    makeLabel(box, '新水果解锁！', 0, 284, { fontSize: 30, color: hex('#5E3B12'), width: 390 });

    let metaName = '车厘子';
    let powerTitle = '「车厘子双响炮」';
    let titleColor = hex('#A31832');
    let borderColor = hex('#C91E3B');
    let lines = [
      '特殊本领：两颗车厘子错位连炸两次！',
      '1 级：2×2 炸两次  ｜  2 级：3×3 炸两次',
      '3 级：5×5 炸两次（双倍清场超爽）',
    ];

    if (fruit === 'lemon') {
      metaName = '柠檬';
      powerTitle = '「柠檬烈阳闪」';
      borderColor = hex('#F1C40F');
      titleColor = hex('#D35400');
      lines = [
        '特殊本领：释放金光射线扫平同行同列！',
        '1 级：1级十字5格  ｜  2 级：贯穿全行全列',
        '3 级：双波全屏清屏（终极清场）',
      ];
    } else if (fruit === 'starfruit') {
      metaName = '杨桃';
      powerTitle = '「杨桃星芒」';
      borderColor = hex('#A9C83B');
      titleColor = hex('#6F8D1C');
      lines = [
        '特殊本领：X 星芒永远以棋盘正中心为交点绽放！',
        '1 级：4×4 的 X  ｜  2 级：6×6 的 X',
        '3 级：全屏大 X（贯穿整个棋盘）',
      ];
    }

    circle(addG(box), 0, 128, 86, hex('#FFFFFF'), borderColor, 5);
    makeSprite(box, this.app.frames[fruit] || null, 0, 132, 152, 152, 'UnlockFruitImg');

    makeLabel(box, metaName + ' · ' + powerTitle, 0, 20, { fontSize: 28, color: titleColor, width: 540 });

    lines.forEach((t, i) => {
      makeLabel(box, t, 0, -40 - i * 42, { fontSize: 20, color: hex('#4E3520'), bold: i > 0, width: 550 });
    });
    makeLabel(box, '本关起它已加入棋盘水果池，快试试吧！', 0, -172, { fontSize: 18, color: PAL.muted, bold: false, width: 540 });

    makeButton(box, {
      id: 'unlock_modal_ok',
      x: 0,
      y: -268,
      w: 340,
      h: 88,
      text: '太棒啦，开始！',
      fontSize: 28,
      skin: 'skin_gold',
      textColor: hex('#5E3B12'),
      onClick: () => {
        this.app.save.data.tutorialDone['unlock_' + this.level.id] = true;
        this.app.save.persist();
        this.modalHandle = null;
        m.close(true);
        if (this.guideActive && this.engine.status === 'playing') this.showCurrentGuideStep();
      },
    });
  }

  /** Called by GameApp when app/tab returns from background: keep board visuals consistent with engine. */
  onAppResumeFromBackground(): void {
    if (this.destroyed) return;
    if (!this.inputLocked && this.engine.status === 'playing') {
      this.syncViewsWithEngine();
      this.syncAllSpecialDecos();
      this.syncAllFrozenVisuals();
      this.redrawWaterLayer();
      this.redrawLightningLayer();
    }
  }

  placeTestSpecialKind(fruit: FruitType, kind: SpecialKind): Pos | null {
    if (this.destroyed || this.engine.status !== 'playing' || this.inputLocked || this.modalHandle) return null;
    const r = Math.floor(this.level.rows / 2), c = Math.floor(this.level.cols / 2);
    const old = this.views[r][c];
    if (old && old.isValid) { this.nodeFruit.delete(old); this.viewSpecialKinds.delete(old); old.destroy(); }
    this.engine.grid[r][c] = fruit;
    this.engine.specials[r][c] = kind;
    const fresh = this.createFruitNode(fruit, r, c);
    this.views[r][c] = fresh;
    this.applySpecialDeco(fresh, kind, fruit);
    return { r, c };
  }

  placeTestSpecialPair(fruit: FruitType): { a: Pos; b: Pos } | null {
    if (this.destroyed || this.engine.status !== 'playing' || this.inputLocked || this.modalHandle) return null;
    const r = Math.min(this.level.rows - 2, 3);
    const c = Math.min(this.level.cols - 3, 3);
    const cells = [{ r, c }, { r, c: c + 1 }];
    for (const pos of cells) {
      const old = this.views[pos.r][pos.c];
      if (old && old.isValid) {
        this.nodeFruit.delete(old);
        this.viewSpecialKinds.delete(old);
        old.destroy();
      }
      this.engine.grid[pos.r][pos.c] = fruit;
      this.engine.specials[pos.r][pos.c] = 'power';
      const fresh = this.createFruitNode(fruit, pos.r, pos.c);
      this.views[pos.r][pos.c] = fresh;
      this.applySpecialDeco(fresh, 'power', fruit);
    }
    return { a: cells[0], b: cells[1] };
  }

  /** E2E / QA helper：强制进入“只差最后一点目标”的失败状态，用于验证 DDA 免费 +5 步续命弹窗。 */
  debugForceNearLose(): boolean {
    if (this.destroyed) return false;
    this.guideActive = false;
    this.guideKind = 'none';
    this.tutorial.hideAll();
    for (const g of this.level.goals) {
      this.engine.collected[g.fruit] = Math.max(0, g.count - 1);
    }
    this.engine.movesLeft = 0;
    this.engine.status = 'lost';
    this.engine.stars = 0;
    this.engine.score = this.engine.baseScore;
    this.syncHudFromEngine(true);
    this.handleLose();
    return true;
  }

  getDebugState(): Record<string, unknown> {
    const specialsList: { r: number; c: number; kind: SpecialKind; fruit: FruitType }[] = [];
    for (let r = 0; r < this.level.rows; r++) {
      for (let c = 0; c < this.level.cols; c++) {
        if (this.engine.specials[r][c] !== 'none' && this.engine.grid[r][c]) {
          specialsList.push({ r, c, kind: this.engine.specials[r][c], fruit: this.engine.grid[r][c]! });
        }
      }
    }
    const gs = this.guideActive ? this.guideSteps[this.guideIndex] : null;
    return {
      screen: 'game',
      winStage: this.winStage,
      appPaused: this.app.paused,
      viewDestroyed: this.destroyed,
      timersLen: this.timers.length,
      levelId: this.level.id,
      guideActive: this.guideActive,
      guideIndex: this.guideIndex,
      guideKind: this.guideKind,
      guideSwap: gs && gs.kind === 'swap' ? { a: gs.a, b: gs.b } : null,
      inputLocked: this.inputLocked,
      status: this.engine.status,
      movesLeft: this.engine.movesLeft,
      score: this.engine.score,
      stars: this.engine.stars,
      bestTier: this.bestTier,
      modalOpen: this.app.isModalOpen(),
      goals: this.engine.goalProgress(),
      grid: this.engine.grid.map((row) => row.map((f) => f)),
      obstacles: this.engine.obstacles.map((row) => row.slice()),
      specials: specialsList,
      lastPowers: this.lastMovePowers.map((p) => ({ fruit: p.fruit, level: p.level, direction: p.direction, combo: p.combo || null, source: p.source || 'match', cellsCount: p.cells.length, burstsCount: p.bursts ? p.bursts.length : 0, burst0Size: p.bursts ? p.bursts[0].length : 0, burst1Size: p.bursts ? p.bursts[1].length : 0 })),
      noMatchesLeft: findMatchGroups(this.engine.grid).length === 0,
      waterTilesCount: this.engine.water.reduce((s, row) => s + row.filter((w) => w > 0).length, 0),
      frozenCount: this.engine.frozen.reduce((s, row) => s + row.filter(Boolean).length, 0),
      lightningMarksCount: (this.engine.lightningMarks || []).length,
      hazard: this.level.hazard || 'none',
      poolFruits: this.level.fruits.slice(),
      winStreak: this.app.dda.getWinStreak(),
      failsThisLevel: this.app.dda.getConsecutiveFails(this.level.id),
      startBoostersGranted: this.startBoostersGranted,
      revivedOnce: this.revivedOnce,
      luckyDropFactor: this.engine.luckyDropFactor,
    };
  }
}

function posKeyStr(r: number, c: number): string {
  return r + ',' + c;
}

function findPauseSoundLabel(box: Node): Label | null {
  const buttons = box.children.filter((c) => c.name === 'pause_sound');
  if (buttons.length > 0) return buttons[0].getComponentInChildren(Label);
  return null;
}
