import { Color, EventTouch, JsonAsset, Label, Node, Sprite, Tween, UIOpacity, Vec3, resources, tween, view } from 'cc';
import { FRUIT_META, PAL, hex } from './ui/Theme';
import {
  ButtonRegistry,
  addG,
  circle,
  makeButton,
  makeLabel,
  makeNode,
  makeRoundIconButton,
  makeSlicedSprite,
  makeSprite,
  rr,
} from './ui/UI';
import { openCodexModal, openGuideModal, openLevelPrepModal, showToast } from './ui/Modals';
import type { FruitType } from './core/types';
import { MAX_LEVEL, getLevelConfig } from './core/levels';
import { openLevelMapModal } from './ui/Modals';
import { HomeChapterShowcasePanel, ShowcaseLevelEntry } from './ui/HomeChapterShowcasePanel';
import type { GameApp } from './GameApp';

const PATH_POS = [
  { x: -256, y: -126 },
  { x: -128, y: -108 },
  { x: 0, y: -126 },
  { x: 128, y: -108 },
  { x: 256, y: -126 },
];


export class HomeView {
  readonly root: Node;
  private app: GameApp;
  private introRoot: Node | null = null;
  private showcaseEntries: ShowcaseLevelEntry[] | null = null;
  private loadingShowcase = false;

  constructor(app: GameApp) {
    this.app = app;
    this.root = makeNode('HomeView', app.screenLayer, 0, 0, 720, 1280);
    this.buildPaintedBg();
    this.buildTopBar();
    this.buildLogo();
    this.buildMascots();
    this.buildPath();
    this.buildButtons();
    if (!app.save.data.homeIntroDone) {
      this.showHomeIntro();
    }
  }

  destroy(): void {
    if (this.root.isValid) this.root.destroy();
  }

  private buildPaintedBg(): void {
    const vs = view.getVisibleSize();
    const scale = Math.max(vs.width / 1080, vs.height / 1920);
    const bw = 1080 * scale;
    const bh = 1920 * scale;
    makeSprite(this.root, this.app.frames['bg_home_autumn'] || null, 0, 0, bw, bh, 'BgHomeArt');

    // Soft drifting light petals / sparkles on top of painted background.
    for (let i = 0; i < 9; i++) {
      const px = -320 + ((i * 149) % 640);
      const py = 700 + (i % 3) * 90;
      const petal = makeSprite(this.root, this.app.frames['dot'] || null, px, py, 14 + (i % 3) * 4, 10 + (i % 3) * 3, 'Petal');
      petal.color = i % 2 === 0 ? hex('#FFF4B8') : hex('#FFD1DC');
      const op = petal.node.addComponent(UIOpacity);
      op.opacity = 165;
      const dur = 11 + i * 1.7;
      tween(petal.node)
        .delay(i * 0.6)
        .repeatForever(
          tween<Node>()
            .set({ position: new Vec3(px, 700, 0), angle: 0 })
            .to(dur * 0.5, { position: new Vec3(px - 55, 0, 0), angle: 140 })
            .to(dur * 0.5, { position: new Vec3(px + 20, -700, 0), angle: 280 })
        )
        .start();
    }
  }

  private buildTopBar(): void {
    const starsNode = makeNode('StarsPill', this.root, -230, 576, 212, 62);
    makeSlicedSprite(starsNode, 'panel_cream', 0, 0, 212, 60, 46);
    makeSprite(starsNode, this.app.frames['star_gold'] || null, -68, 0, 42);
    makeLabel(starsNode, `${this.app.save.totalStars()} / ${MAX_LEVEL * 3}`, 18, 0, { fontSize: 24, color: hex('#5C3B22'), width: 136 });

    makeRoundIconButton(this.root, this.app.save.data.soundOn ? 'btn_sound_on' : 'btn_sound_off', 288, 576, 72, 'home_sound', () => {
      this.app.sound.toggle();
      const st = this.app.save.data.soundOn;
      const btnNode = ButtonRegistry.get('home_sound');
      if (btnNode && btnNode.isValid) {
        const iconComp = btnNode.getComponentInChildren(Sprite);
        if (iconComp) iconComp.spriteFrame = this.app.frames[st ? 'btn_sound_on' : 'btn_sound_off'];
      }
      showToast(this.app, st ? '音效已开启' : '音效已静音');
    });

    makeButton(this.root, {
      id: 'home_showcase',
      x: 20,
      y: 576,
      w: 204,
      h: 58,
      text: '34 篇试玩',
      fontSize: 21,
      skin: 'skin_blue',
      textColor: PAL.white,
      onClick: () => this.openShowcasePanel(),
    });

    // Extra round help icon button for quick rules
    makeRoundIconButton(this.root, 'btn_help', 200, 576, 66, 'home_help_top', () => {
      openGuideModal(this.app);
    });
  }

  private openShowcasePanel(): void {
    const existing = this.root.getChildByName('ChapterShowcaseOverlay');
    if (existing && existing.isValid) {
      existing.active = true;
      return;
    }
    if (this.showcaseEntries) {
      this.mountShowcasePanel(this.showcaseEntries);
      return;
    }
    if (this.loadingShowcase) return;
    this.loadingShowcase = true;
    showToast(this.app, '正在加载试玩关卡…');
    resources.load('data/levelShowcase1000', JsonAsset, (err, asset) => {
      this.loadingShowcase = false;
      if (!this.root.isValid) return;
      if (err || !asset || !Array.isArray(asset.json)) {
        showToast(this.app, '试玩关卡加载失败，请稍后重试');
        return;
      }
      this.showcaseEntries = asset.json as unknown as ShowcaseLevelEntry[];
      this.mountShowcasePanel(this.showcaseEntries);
    });
  }

  private mountShowcasePanel(entries: ShowcaseLevelEntry[]): void {
    const panelNode = makeNode('ChapterShowcaseOverlay', this.root, 0, 0, 720, 1280);
    const panel = panelNode.addComponent(HomeChapterShowcasePanel);
    panel.setup(
      entries,
      (entry) => {
        this.app.startShowcaseLevel(entry);
      },
      () => {
        panel.hide();
      }
    );
    panel.show();
  }

  private buildLogo(): void {
    // Carved wooden & golden logo banner with Chinese title
    makeSprite(this.root, this.app.frames['logo_banner'] || null, 0, 428, 636, 236, 'LogoBanner');
    makeLabel(this.root, '果力全开', 0, 432, {
      fontSize: 84,
      color: hex('#FFD84D'),
      bold: true,
      outlineColor: hex('#4A1D06'),
      outlineWidth: 8,
      shadow: true,
    });

    // Glossy red-orange subtitle ribbon
    const rib = makeNode('SubRibbon', this.root, 0, 296, 446, 48);
    makeSlicedSprite(rib, 'skin_red', 0, 0, 446, 48, 50);
    makeLabel(rib, '四消造棋子 · 直线 5 连变 3 级！', 0, 0, {
      fontSize: 21,
      color: PAL.white,
      outlineColor: hex('#A82E2A'),
      outlineWidth: 2,
      width: 420,
    });
  }

  private buildMascots(): void {
    const stage = makeNode('MascotStage', this.root, 0, 148, 636, 214);
    const g = addG(stage);
    rr(g, 0, -6, 636, 210, 36, hex('#7D4E25', 55));
    rr(g, 0, 0, 636, 210, 36, hex('#FFFDF6', 206), hex('#F5D7A6'), 2.5);

    const items: { key: FruitType; x: number; y: number; s: number; tag: string; sound: string }[] = [
      { key: 'banana', x: -222, y: -8, s: 132, tag: '横扫3行', sound: 'slash' },
      { key: 'watermelon', x: -74, y: 12, s: 150, tag: '3×3 爆破', sound: 'boom' },
      { key: 'apple', x: 74, y: 10, s: 140, tag: '竖劈3列', sound: 'pine' },
      { key: 'starfruit', x: 224, y: -6, s: 138, tag: 'X 星芒', sound: 'star' },
    ];
    items.forEach((it, idx) => {
      const wrap = makeNode('Mascot_' + it.key, stage, it.x, it.y, it.s + 20, it.s + 20);
      makeSprite(wrap, this.app.frames[it.key] || null, 0, 0, it.s);
      const y0 = it.y;
      tween(wrap)
        .delay(idx * 0.22)
        .repeatForever(
          tween<Node>()
            .to(0.85, { position: new Vec3(it.x, y0 + 11, 0) }, { easing: 'sineInOut' })
            .to(0.85, { position: new Vec3(it.x, y0 - 6, 0) }, { easing: 'sineInOut' })
        )
        .start();

      const meta = FRUIT_META[it.key];
      const tag = makeNode('Tag_' + it.key, stage, it.x, -82, 132, 36);
      const tg = addG(tag);
      rr(tg, 0, 0, 132, 34, 17, meta.color);
      makeLabel(tag, it.tag, 0, 0, { fontSize: 17.5, color: PAL.white, outlineColor: meta.dark, outlineWidth: 2.5 });

      wrap.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
        e.propagationStopped = true;
        this.app.sound.play(it.sound, 0.85);
        Tween.stopAllByTarget(wrap);
        tween(wrap)
          .to(0.15, { position: new Vec3(it.x, y0 + 34, 0), scale: new Vec3(1.2, 1.2, 1) }, { easing: 'quadOut' })
          .to(0.2, { position: new Vec3(it.x, y0, 0), scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
          .start();
      });
    });
  }

  private buildPath(): void {
    const target = this.currentTargetLevel();
    const curCfg = getLevelConfig(target);
    const chapter = makeNode('ChapterSign', this.root, 0, 14, 406, 44);
    makeSlicedSprite(chapter, 'panel_wood', 0, 0, 406, 44, 48);
    makeLabel(chapter, curCfg.chapterName || '阳光果园', 0, 0, {
      fontSize: 18, color: hex('#FFF4DA'), outlineColor: hex('#6E3F1B'), outlineWidth: 2, width: 380,
    });

    const pathNode = makeNode('PathDots', this.root, 0, 0, 720, 260);
    const pg = addG(pathNode);
    for (let i = 0; i < PATH_POS.length - 1; i++) {
      const a = PATH_POS[i], b = PATH_POS[i + 1];
      for (let k = 1; k <= 7; k++) {
        const t = k / 8;
        circle(pg, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, 4.5, hex('#8D5B2E', 150));
      }
    }

    const baseLv = Math.max(1, Math.min(496, target - 2));
    for (let i = 0; i < PATH_POS.length; i++) {
      const lv = baseLv + i;
      const p = PATH_POS[i];
      const unlocked = this.app.save.isUnlocked(lv);
      const isCurrent = lv === target;
      const r = isCurrent ? 54 : 48;

      const node = makeNode('LevelNode_' + lv, this.root, p.x, p.y, r * 2.4, r * 2.4);
      ButtonRegistry.set('home_node_' + lv, node);
      const g = addG(node);

      if (isCurrent) {
        const pulse = makeNode('PulseRing', node, 0, 0, r * 3, r * 3);
        circle(addG(pulse), 0, 0, r + 8, null, hex('#FFD34D'), 6);
        tween(pulse).repeatForever(tween<Node>().to(0.7, { scale: new Vec3(1.12, 1.12, 1) }).to(0.7, { scale: new Vec3(1, 1, 1) })).start();
      }

      circle(g, 0, -5, r, hex(unlocked ? '#A5642C' : '#9E8B72'));
      circle(g, 0, 0, r, hex(unlocked ? '#FFF8E8' : '#E8DEC9'), hex(unlocked ? '#F2B84B' : '#B8A88E'), 4);
      if (unlocked) {
        makeLabel(node, String(lv), 0, 1, { fontSize: lv >= 100 ? 30 : isCurrent ? 38 : 33, color: hex('#5B3A22'), width: 90 });
      } else {
        makeSprite(node, this.app.frames['lock_gold'] || null, 0, -2, r * 0.95);
        makeLabel(node, String(lv), 0, -r * 0.62, { fontSize: 14, color: hex('#5B3A22'), width: 60 });
      }

      const earned = this.app.save.data.stars[String(lv)] || 0;
      for (let s = 0; s < 3; s++) {
        const sx = -27 + s * 27;
        const sy = r + 14 + (s === 1 ? 7 : 0);
        makeSprite(node, this.app.frames[s < earned ? 'star_gold' : 'star_empty'] || null, sx, sy, s === 1 ? 35 : 31, s === 1 ? 35 : 31, 'NodeStar' + s);
      }
      const chip = makeNode('NameChip', node, 0, -r - 26, 138, 34);
      makeSlicedSprite(chip, 'panel_cream', 0, 0, 138, 34, 44);
      makeLabel(chip, nodeShortLabel(lv), 0, 0, {
        fontSize: 15.5, color: unlocked ? hex('#5B3A22') : hex('#8C7A62'), width: 128,
      });

      node.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
        e.propagationStopped = true;
        tween(node).to(0.06, { scale: new Vec3(0.92, 0.92, 1) }).start();
      });
      node.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
        e.propagationStopped = true;
        tween(node).to(0.15, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
        if (unlocked) {
          this.app.sound.play('click', 0.8);
          openLevelPrepModal(this.app, lv);
        } else {
          this.app.sound.play('pop', 0.6);
          showToast(this.app, '先通关前面的关卡解锁，也可去「选关地图」试玩！');
        }
      });
      node.on(Node.EventType.TOUCH_CANCEL, () => {
        if (node.isValid) tween(node).to(0.14, { scale: new Vec3(1, 1, 1) }).start();
      });
    }
  }

  private currentTargetLevel(): number {
    return Math.min(500, Math.max(1, this.app.save.data.unlocked));
  }

  private buildButtons(): void {
    const target = this.currentTargetLevel();
    const ctaText = target === 1 ? '开始冒险' : `继续闯关 · 第 ${target} 关`;

    makeButton(this.root, {
      id: 'home_cta',
      x: 0,
      y: -316,
      w: 446,
      h: 110,
      text: ctaText,
      fontSize: ctaText.length > 8 ? 28 : 34,
      skin: 'skin_gold',
      icon: this.app.frames['star_gold'] || null,
      iconSize: 54,
      textColor: hex('#5E3B12'),
      onClick: () => this.handleCta(),
    });

    makeButton(this.root, {
      id: 'home_codex',
      x: -222,
      y: -444,
      w: 206,
      h: 80,
      text: '果园图鉴',
      fontSize: 24,
      skin: 'skin_green',
      textColor: PAL.white,
      onClick: () => openCodexModal(this.app),
    });

    makeButton(this.root, {
      id: 'home_map',
      x: 0,
      y: -444,
      w: 206,
      h: 80,
      text: '选关地图',
      fontSize: 24,
      skin: 'skin_blue',
      textColor: PAL.white,
      onClick: () => openLevelMapModal(this.app),
    });

    makeButton(this.root, {
      id: 'home_guide',
      x: 222,
      y: -444,
      w: 206,
      h: 80,
      text: '玩法指南',
      fontSize: 24,
      skin: 'skin_cream',
      textColor: hex('#5E3E22'),
      onClick: () => openGuideModal(this.app),
    });

    makeLabel(this.root, '水果解锁：1–10 关西瓜/香蕉/苹果 ｜ 第 11 关杨桃 ｜ 第 20 关车厘子', 0, -538, {
      fontSize: 15.5,
      color: hex('#FFFDF4'),
      outlineColor: hex('#6B4420'),
      outlineWidth: 3,
      bold: false,
      width: 690,
    });
    makeLabel(this.root, '每 20 关开启一种自然灾害章节 · 进度自动保存', 0, -570, {
      fontSize: 14.5,
      color: hex('#FFFDF4', 230),
      outlineColor: hex('#6B4420', 190),
      outlineWidth: 2,
      bold: false,
      width: 680,
    });
  }

  private handleCta(): void {
    this.dismissIntro();
    openLevelPrepModal(this.app, this.currentTargetLevel());
  }

  private showHomeIntro(): void {
    const r = makeNode('HomeIntro', this.app.guideLayer, 0, 0, 1400, 2400);
    this.introRoot = r;
    const g = addG(r);
    const hx = 0, hy = -316, hw = 486, hh = 148;
    const c = new Color(30, 20, 10, 148);
    const L = -700, R = 700, B = -1200, T = 1200;
    const hl = hx - hw / 2, hr = hx + hw / 2, hb = hy - hh / 2, ht = hy + hh / 2;
    rr(g, hx, hy, hw - 8, hh - 8, 54, null, hex('#FFD34D'), 6);

    const blocks: [number, number, number, number][] = [
      [0, (T + ht) / 2, R - L, T - ht],
      [0, (hb + B) / 2, R - L, hb - B],
      [(L + hl) / 2, hy, hl - L, hh],
      [(R + hr) / 2, hy, R - hr, hh],
    ];
    for (const b of blocks) {
      if (b[2] <= 0 || b[3] <= 0) continue;
      const dn = makeNode('DimBlock', r, b[0], b[1], b[2], b[3]);
      const dg = addG(dn);
      dg.fillColor = c;
      dg.rect(-b[2] / 2, -b[3] / 2, b[2], b[3]);
      dg.fill();
      dn.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
        e.propagationStopped = true;
        this.dismissIntro();
        showToast(this.app, '点击「开始冒险」开启第一关吧！');
      });
    }

    const bubble = makeNode('IntroBubble', r, 0, -64, 612, 196);
    makeSlicedSprite(bubble, 'panel_cream', 0, 0, 612, 196, 52);
    const bg = addG(bubble);
    circle(bg, -242, 24, 52, FRUIT_META.watermelon.soft, FRUIT_META.watermelon.color, 3);
    makeSprite(bubble, this.app.frames['watermelon'] || null, -242, 24, 88);
    makeLabel(bubble, '欢迎来到阳光果园！', -168, 58, { fontSize: 25, color: hex('#5A3B22'), align: 0, width: 430, anchorX: 0 });
    makeLabel(bubble, '四消水果会释放专属技能！点击发光的「开始冒险」，开启你的第一关吧～', -168, 12, {
      fontSize: 19,
      color: PAL.ink,
      bold: false,
      align: 0,
      width: 430,
      lineHeight: 27,
      anchorX: 0,
      wrap: true,
    });
    makeButton(bubble, {
      id: 'home_intro_go',
      x: 52,
      y: -56,
      w: 260,
      h: 62,
      text: '直接开始第 1 关',
      fontSize: 22,
      skin: 'skin_gold',
      textColor: hex('#5E3B12'),
      onClick: () => {
        this.dismissIntro();
        this.app.startLevel(1, true);
      },
    });

    const handSp = makeSprite(r, this.app.frames['hand'] || null, 170, -350, 128, 128, 'IntroHand');
    const hand = handSp.node;
    const p0 = new Vec3(164, -342, 0), p1 = new Vec3(128, -308, 0);
    tween(hand).repeatForever(tween<Node>().to(0.65, { position: p1 }, { easing: 'sineInOut' }).to(0.65, { position: p0 }, { easing: 'sineInOut' })).start();
  }

  dismissIntro(): void {
    if (this.introRoot && this.introRoot.isValid) {
      this.introRoot.destroy();
    }
    this.introRoot = null;
    if (!this.app.save.data.homeIntroDone) {
      this.app.save.data.homeIntroDone = true;
      this.app.save.persist();
    }
  }

  isIntroActive(): boolean {
    return !!(this.introRoot && this.introRoot.isValid);
  }
}

function nodeShortLabel(lv: number): string {
  const early = ['第一口甜', '弯弯月牙', '红苹竖斩', '苹果红了', '果园微风', '三重奏', '蕉香满园', '鲜果连击', '丰收序曲', '十关小成'];
  if (lv === 11) return '杨桃解锁';
  if (lv === 20) return '车厘子';
  if (lv >= 1 && lv <= 10) return early[lv - 1];
  const ch = getLevelConfig(lv).chapterName || '';
  return ch.includes(' · ') ? ch.split(' · ')[1] : '第 ' + lv + ' 关';
}
