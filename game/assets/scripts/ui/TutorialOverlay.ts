import { Color, EventTouch, Graphics, Node, SpriteFrame, Tween, Vec3, tween } from 'cc';
import { FRUIT_META, PAL, hex } from './Theme';
import { FruitType } from '../core/types';
import { addG, circle, makeButton, makeLabel, makeNode, makeSprite, rectFill, rr, seg } from './UI';

export interface TutorialHooks {
  onDialogNext: () => void;
  onSkip: () => void;
}

export class TutorialOverlay {
  readonly root: Node;
  private dimRoot: Node;
  private blocker: Node;
  private hand: Node | null = null;
  private bubble: Node | null = null;
  private skipBtn: Node | null = null;
  private highlight: Node | null = null;
  private frames: Record<string, SpriteFrame>;
  private hooks: TutorialHooks;

  constructor(parent: Node, frames: Record<string, SpriteFrame>, hooks: TutorialHooks) {
    this.frames = frames;
    this.hooks = hooks;
    this.root = makeNode('TutorialOverlay', parent, 0, 0, 900, 1600);

    // Full-screen touch blocker (only active during dialogs; off during guided swap).
    this.blocker = makeNode('GuideBlocker', this.root, 0, 0, 1400, 2400);
    this.blocker.on(Node.EventType.TOUCH_START, (e: EventTouch) => e.propagationStopped = true);
    this.blocker.on(Node.EventType.TOUCH_END, (e: EventTouch) => e.propagationStopped = true);

    // Dim layer has no touch listeners -> passes touches through to the board.
    this.dimRoot = makeNode('GuideDim', this.root, 0, 0, 1400, 2400);
    this.root.active = false;
  }

  clear(): void {
    if (this.hand && this.hand.isValid) {
      Tween.stopAllByTarget(this.hand);
      this.hand.destroy();
    }
    this.hand = null;
    if (this.bubble && this.bubble.isValid) this.bubble.destroy();
    this.bubble = null;
    if (this.highlight && this.highlight.isValid) {
      Tween.stopAllByTarget(this.highlight);
      this.highlight.destroy();
    }
    this.highlight = null;
    const g = this.dimRoot.getComponent(Graphics);
    if (g) g.clear();
  }

  hideAll(): void {
    this.clear();
    if (this.skipBtn && this.skipBtn.isValid) this.skipBtn.destroy();
    this.skipBtn = null;
    this.blocker.active = false;
    this.root.active = false;
  }

  private ensureSkipBtn(): void {
    if (this.skipBtn && this.skipBtn.isValid) return;
    this.skipBtn = makeButton(this.root, {
      id: 'guide_skip',
      x: 240,
      y: 396,
      w: 136,
      h: 44,
      text: '跳过引导',
      fontSize: 17,
      bg: hex('#FFF6E3'),
      lip: hex('#E2C698'),
      border: hex('#D7B687'),
      textColor: hex('#8A6A44'),
      radius: 22,
      onClick: () => this.hooks.onSkip(),
    });
  }

  private drawDimWithHole(hole: { x: number; y: number; w: number; h: number } | null): void {
    const g = this.dimRoot.getComponent(Graphics) || addG(this.dimRoot);
    g.clear();
    const c = new Color(30, 20, 10, 148);
    if (!hole) {
      rectFill(g, 0, 0, 1400, 2400, c);
      return;
    }
    const L = -700, R = 700, B = -1200, T = 1200;
    const hl = hole.x - hole.w / 2, hr = hole.x + hole.w / 2;
    const hb = hole.y - hole.h / 2, ht = hole.y + hole.h / 2;
    if (ht < T) rectFill(g, 0, (T + ht) / 2, R - L, T - ht, c);
    if (hb > B) rectFill(g, 0, (hb + B) / 2, R - L, hb - B, c);
    if (hl > L) rectFill(g, (L + hl) / 2, hole.y, hl - L, hole.h, c);
    if (hr < R) rectFill(g, (R + hr) / 2, hole.y, R - hr, hole.h, c);
  }

  showDialog(mascot: FruitType, title: string, text: string, buttonText: string): void {
    this.root.active = true;
    this.clear();
    this.blocker.active = true;
    this.drawDimWithHole(null);
    this.ensureSkipBtn();

    const bubble = makeNode('GuideBubble', this.root, 0, -380, 668, 264);
    this.bubble = bubble;
    const g = addG(bubble);
    rr(g, 0, -7, 668, 260, 32, hex('#D7A869'));
    rr(g, 0, 0, 668, 260, 32, PAL.cream, hex('#D8A557'), 4);
    rr(g, 0, 0, 646, 238, 26, PAL.paper);

    circle(g, -256, 28, 62, FRUIT_META[mascot] ? FRUIT_META[mascot].soft : PAL.chipBg, hex('#E7BE7A'), 4);
    makeSprite(bubble, this.frames[mascot] || null, -256, 28, 104);
    rr(g, -256, -42, 88, 30, 15, hex('#FFB347'));
    makeLabel(bubble, '向导', -256, -42, { fontSize: 16, color: PAL.white });

    makeLabel(bubble, title, -168, 86, { fontSize: 26, color: hex('#5A3B22'), align: 0, width: 440, anchorX: 0 });
    makeLabel(bubble, text, -168, 14, {
      fontSize: 20,
      color: PAL.ink,
      bold: false,
      align: 0,
      width: 444,
      lineHeight: 30,
      anchorX: 0,
    });

    makeButton(bubble, {
      id: 'guide_next',
      x: 58,
      y: -84,
      w: 270,
      h: 66,
      text: buttonText,
      fontSize: 23,
      bg: PAL.gold,
      lip: hex('#D98E1E'),
      border: hex('#B97B22'),
      textColor: hex('#5E3B12'),
      radius: 33,
      onClick: () => {
        this.hooks.onDialogNext();
      },
    });

    bubble.setScale(0.85, 0.85, 1);
    tween(bubble).to(0.2, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
  }

  showSwap(mascot: FruitType, text: string, aScreen: { x: number; y: number }, bScreen: { x: number; y: number }, cellPx: number): void {
    this.root.active = true;
    this.clear();
    this.blocker.active = false;
    this.ensureSkipBtn();

    const pad = cellPx * 0.56;
    const minX = Math.min(aScreen.x, bScreen.x) - pad;
    const maxX = Math.max(aScreen.x, bScreen.x) + pad;
    const minY = Math.min(aScreen.y, bScreen.y) - pad;
    const maxY = Math.max(aScreen.y, bScreen.y) + pad;
    const hx = (minX + maxX) / 2;
    const hy = (minY + maxY) / 2;
    const hw = maxX - minX;
    const hh = maxY - minY;
    this.drawDimWithHole({ x: hx, y: hy, w: hw, h: hh });

    const hl = makeNode('GuideHighlight', this.root, hx, hy, hw, hh);
    this.highlight = hl;
    const hg = addG(hl);
    rr(hg, 0, 0, hw, hh, 20, null, hex('#FFB53F'), 8);
    rr(hg, 0, 0, hw - 10, hh - 10, 15, null, hex('#FFFFFF'), 2.5);

    const lax = aScreen.x - hx, lay = aScreen.y - hy;
    const lbx = bScreen.x - hx, lby = bScreen.y - hy;
    const vx = lbx - lax, vy = lby - lay;
    const len = Math.max(1, Math.hypot(vx, vy));
    const ux = vx / len, uy = vy / len;
    const sx = lax + ux * 14, sy = lay + uy * 14;
    const ex = lbx - ux * 20, ey = lby - uy * 20;
    seg(hg, sx, sy, ex, ey, hex('#FFFFFF'), 13);
    seg(hg, sx, sy, ex, ey, hex('#FF9A2E'), 7);
    const tipX = lbx - ux * 6, tipY = lby - uy * 6;
    const perpX = -uy, perpY = ux;
    hg.moveTo(tipX, tipY);
    hg.lineTo(tipX - ux * 24 + perpX * 13, tipY - uy * 24 + perpY * 13);
    hg.lineTo(tipX - ux * 24 - perpX * 13, tipY - uy * 24 - perpY * 13);
    hg.close();
    hg.fillColor = hex('#FF9A2E');
    hg.fill();

    tween(hl)
      .repeatForever(tween<Node>().to(0.55, { scale: new Vec3(1.04, 1.04, 1) }).to(0.55, { scale: new Vec3(1, 1, 1) }))
      .start();

    const handSprite = makeSprite(this.root, this.frames['hand'] || null, aScreen.x + 8, aScreen.y - 8, 108, 108, 'GuideHand');
    const hand = handSprite.node;
    this.hand = hand;
    const midX = aScreen.x + (bScreen.x - aScreen.x) * 0.62;
    const midY = aScreen.y + (bScreen.y - aScreen.y) * 0.62;
    const p0 = new Vec3(aScreen.x + 10, aScreen.y - 6, 0);
    const p1 = new Vec3(midX + 10, midY - 6, 0);
    hand.setPosition(p0);
    tween(hand)
      .repeatForever(
        tween<Node>()
          .to(0.65, { position: p1 }, { easing: 'sineInOut' })
          .to(0.6, { position: p0 }, { easing: 'sineInOut' })
          .delay(0.25)
      )
      .start();

    const card = makeNode('SwapHintCard', this.root, 0, -452, 668, 132);
    this.bubble = card;
    const cg = addG(card);
    rr(cg, 0, -5, 668, 130, 28, hex('#D7A869'));
    rr(cg, 0, 0, 668, 130, 28, PAL.cream, hex('#E3B66E'), 3);
    circle(cg, -282, 0, 40, FRUIT_META[mascot].soft, hex('#E7BE7A'), 3);
    makeSprite(card, this.frames[mascot] || null, -282, 0, 68);
    makeLabel(card, text, -228, 0, {
      fontSize: 20,
      color: PAL.ink,
      bold: true,
      align: 0,
      width: 462,
      lineHeight: 29,
      anchorX: 0,
    });
  }

  nudgeHint(): void {
    if (this.bubble && this.bubble.isValid) {
      const b = this.bubble;
      Tween.stopAllByTarget(b);
      const y0 = b.position.y;
      tween(b)
        .to(0.05, { position: new Vec3(-7, y0, 0) })
        .to(0.05, { position: new Vec3(7, y0, 0) })
        .to(0.06, { position: new Vec3(0, y0, 0) })
        .start();
    }
  }
}
