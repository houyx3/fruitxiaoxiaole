import {
  Color,
  EventTouch,
  Graphics,
  HorizontalTextAlignment,
  Label,
  Layers,
  Node,
  Overflow,
  Sprite,
  SpriteFrame,
  Tween,
  UITransform,
  UIOpacity,
  Vec2,
  Vec3,
  VerticalTextAlignment,
  tween,
} from 'cc';
import { PAL, hex } from './Theme';

export const ButtonRegistry = new Map<string, Node>();

/** Shared SpriteFrame registry (fruits + UI icons + skins) populated by GameApp. */
const SkinRegistry: Record<string, SpriteFrame> = {};

export function setUISkins(frames: Record<string, SpriteFrame>): void {
  for (const k of Object.keys(frames)) SkinRegistry[k] = frames[k];
}

export function getUIFrame(key: string): SpriteFrame | null {
  return SkinRegistry[key] || null;
}

export function pruneButtons(): void {
  for (const [k, n] of Array.from(ButtonRegistry.entries())) {
    if (!n || !n.isValid) ButtonRegistry.delete(k);
  }
}

export function makeNode(
  name: string,
  parent: Node,
  x = 0,
  y = 0,
  w = 0,
  h = 0,
  anchorX = 0.5,
  anchorY = 0.5
): Node {
  const n = new Node(name);
  n.layer = Layers.Enum.UI_2D;
  parent.addChild(n);
  const ut = n.getComponent(UITransform) || n.addComponent(UITransform);
  ut.setAnchorPoint(anchorX, anchorY);
  ut.setContentSize(w, h);
  n.setPosition(x, y, 0);
  return n;
}

export function addG(n: Node): Graphics {
  return n.getComponent(Graphics) || n.addComponent(Graphics);
}

export function rr(
  g: Graphics,
  cx: number,
  cy: number,
  w: number,
  h: number,
  r: number,
  fill: Color | null,
  stroke: Color | null = null,
  lineWidth = 2
): void {
  const rad = Math.max(0, Math.min(r, Math.min(Math.abs(w), Math.abs(h)) / 2));
  g.roundRect(cx - w / 2, cy - h / 2, w, h, rad);
  if (fill) {
    g.fillColor = fill;
    g.fill();
  }
  if (stroke && lineWidth > 0) {
    g.strokeColor = stroke;
    g.lineWidth = lineWidth;
    g.stroke();
  }
}

export function rectFill(g: Graphics, cx: number, cy: number, w: number, h: number, fill: Color): void {
  rr(g, cx, cy, w, h, 0, fill);
}

export function circle(g: Graphics, cx: number, cy: number, r: number, fill: Color | null, stroke: Color | null = null, lineWidth = 2): void {
  g.circle(cx, cy, Math.max(0.1, r));
  if (fill) {
    g.fillColor = fill;
    g.fill();
  }
  if (stroke && lineWidth > 0) {
    g.strokeColor = stroke;
    g.lineWidth = lineWidth;
    g.stroke();
  }
}

export function seg(g: Graphics, x1: number, y1: number, x2: number, y2: number, color: Color, lineWidth = 4): void {
  g.moveTo(x1, y1);
  g.lineTo(x2, y2);
  g.strokeColor = color;
  g.lineWidth = lineWidth;
  g.stroke();
}

export function poly(g: Graphics, pts: number[][], fill: Color | null, stroke: Color | null = null, lineWidth = 2): void {
  if (pts.length < 2) return;
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.close();
  if (fill) {
    g.fillColor = fill;
    g.fill();
  }
  if (stroke) {
    g.strokeColor = stroke;
    g.lineWidth = lineWidth;
    g.stroke();
  }
}

export function star(g: Graphics, cx: number, cy: number, rOuter: number, fill: Color | null, stroke: Color | null = null, lineWidth = 2, rInnerRatio = 0.48): void {
  const rInner = rOuter * rInnerRatio;
  const pts: number[][] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? rOuter : rInner;
    const a = (-90 + i * 36) * (Math.PI / 180);
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  poly(g, pts, fill, stroke, lineWidth);
}

export interface LabelOpts {
  fontSize?: number;
  color?: Color;
  bold?: boolean;
  outlineColor?: Color | null;
  outlineWidth?: number;
  align?: HorizontalTextAlignment;
  vAlign?: VerticalTextAlignment;
  width?: number;
  lineHeight?: number;
  wrap?: boolean;
  anchorX?: number;
  anchorY?: number;
  shadow?: boolean;
}

export function makeLabel(
  parent: Node,
  text: string,
  x: number,
  y: number,
  opts: LabelOpts = {}
): Label {
  const fs = opts.fontSize || 24;
  const ax = opts.anchorX !== undefined ? opts.anchorX : 0.5;
  const ay = opts.anchorY !== undefined ? opts.anchorY : 0.5;
  const w = opts.width !== undefined ? opts.width : 500;
  const h = opts.lineHeight ? opts.lineHeight * 2 : fs * 2;
  const n = makeNode('Label', parent, x, y, w, h, ax, ay);
  const l = n.addComponent(Label);
  l.useSystemFont = true;
  l.fontFamily = '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';
  l.string = text;
  l.fontSize = fs;
  l.lineHeight = opts.lineHeight || Math.round(fs * 1.32);
  l.color = opts.color || PAL.ink;
  l.isBold = opts.bold !== undefined ? opts.bold : true;
  l.horizontalAlign = opts.align !== undefined ? opts.align : HorizontalTextAlignment.CENTER;
  l.verticalAlign = opts.vAlign !== undefined ? opts.vAlign : VerticalTextAlignment.CENTER;
  l.enableWrapText = !!opts.wrap;
  l.overflow = opts.wrap ? Overflow.RESIZE_HEIGHT : opts.width !== undefined ? Overflow.SHRINK : Overflow.NONE;
  if (opts.outlineColor) {
    l.enableOutline = true;
    l.outlineColor = opts.outlineColor;
    l.outlineWidth = opts.outlineWidth || 3;
  }
  if (opts.shadow) {
    l.enableShadow = true;
    l.shadowColor = new Color(60, 30, 10, 110);
    l.shadowOffset = new Vec2(0, -3);
    l.shadowBlur = 3;
  }
  return l;
}

export function makeSprite(
  parent: Node,
  frame: SpriteFrame | null,
  x: number,
  y: number,
  w: number,
  h?: number,
  name = 'Sprite'
): Sprite {
  const hh = h !== undefined ? h : w;
  const n = makeNode(name, parent, x, y, w, hh);
  const s = n.addComponent(Sprite);
  s.sizeMode = Sprite.SizeMode.CUSTOM;
  if (frame) s.spriteFrame = frame;
  n.getComponent(UITransform)!.setContentSize(w, hh);
  return s;
}

/** Create a stretchable 9-slice skin sprite. inset is in source texture pixels. */
export function makeSlicedSprite(
  parent: Node,
  key: string,
  x: number,
  y: number,
  w: number,
  h: number,
  inset = 56,
  name = 'Skin'
): Sprite | null {
  const frame = getUIFrame(key);
  if (!frame) return null;
  frame.insetLeft = inset;
  frame.insetRight = inset;
  frame.insetTop = inset;
  frame.insetBottom = inset;
  const n = makeNode(name, parent, x, y, w, h);
  const s = n.addComponent(Sprite);
  s.sizeMode = Sprite.SizeMode.CUSTOM;
  s.type = Sprite.Type.SLICED;
  s.spriteFrame = frame;
  n.getComponent(UITransform)!.setContentSize(w, h);
  return s;
}

export function makeIcon(parent: Node, key: string, x: number, y: number, size: number, name?: string): Sprite {
  return makeSprite(parent, getUIFrame(key), x, y, size, size, name || key);
}

export interface ButtonOpts {
  id?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  text?: string;
  fontSize?: number;
  bg?: Color;
  lip?: Color;
  border?: Color;
  textColor?: Color;
  outlineColor?: Color | null;
  radius?: number;
  skin?: string;
  icon?: SpriteFrame | null;
  iconKey?: string; // glossy UI icon key from UI sprite pack
  iconSize?: number;
  onClick: () => void;
  sound?: (name: string) => void;
}

function inferSkinKey(bg: Color | undefined): string {
  if (!bg) return 'skin_gold';
  const r = bg.r, g = bg.g, b = bg.b;
  // Light cream / pastel backgrounds -> soft cream panel skin so text stays readable
  if (r >= 236 && g >= 225 && b >= 195) return 'panel_cream';
  // Green family
  if (g > r + 25 && g > b + 25) return 'skin_green';
  // Blue / teal family
  if (b > r + 30) return 'skin_blue';
  // Red / coral family
  if (r > 225 && g < 150) return 'skin_red';
  // Gold / warm yellow family
  if (r > 225 && g > 150 && b < 140) return 'skin_gold';
  return 'panel_cream';
}

export function makeButton(parent: Node, opts: ButtonOpts): Node {
  const n = makeNode(opts.id || 'Button', parent, opts.x, opts.y, opts.w, opts.h);
  if (opts.id) ButtonRegistry.set(opts.id, n);

  const skinKey = opts.skin || inferSkinKey(opts.bg);
  let usedSkin = false;
  if (skinKey) {
    const inset = skinKey === 'panel_cream' ? 52 : 58;
    const sp = makeSlicedSprite(n, skinKey, 0, 0, opts.w, opts.h, inset, 'BtnSkin');
    usedSkin = !!sp;
  }

  if (!usedSkin) {
    const bg = opts.bg || PAL.gold;
    const lip = opts.lip || hex('#D98E1E');
    const border = opts.border || hex('#B97B22');
    const r = opts.radius !== undefined ? opts.radius : Math.min(opts.w, opts.h) * 0.36;
    const g = addG(n);
    rr(g, 0, -5, opts.w, opts.h - 2, r, lip);
    rr(g, 0, 0, opts.w, opts.h - 2, r, bg, border, 2.5);
    rr(g, 0, (opts.h - 2) * 0.27, opts.w * 0.86, (opts.h - 2) * 0.24, (opts.h - 2) * 0.12, new Color(255, 255, 255, 72));
  }

  const textColor = opts.textColor || (usedSkin && skinKey !== 'skin_cream' && skinKey !== 'panel_cream' && skinKey !== 'skin_gold' ? PAL.white : PAL.ink);
  const isWhiteText = textColor.r > 235 && textColor.g > 235 && textColor.b > 235;
  const outline = opts.outlineColor !== undefined
    ? opts.outlineColor
    : isWhiteText && usedSkin && skinKey !== 'panel_cream'
      ? skinKey === 'skin_green' ? hex('#2E6B24') : skinKey === 'skin_red' ? hex('#9E2A33') : hex('#236A7E')
      : null;

  if (opts.icon || opts.iconKey) {
    const frame = opts.icon || getUIFrame(opts.iconKey!);
    if (opts.text) {
      const is = opts.iconSize || Math.min(opts.h * 0.78, 58);
      makeSprite(n, frame, -opts.w * 0.32, 0, is, is, 'BtnIcon');
      makeLabel(n, opts.text, opts.w * 0.09, -1, {
        fontSize: opts.fontSize || 26,
        color: textColor,
        outlineColor: outline,
        outlineWidth: outline ? 3 : 0,
        width: opts.w * 0.62,
      });
    } else {
      const is = opts.iconSize || opts.w * 0.76;
      makeSprite(n, frame, 0, 0, is, is, 'BtnIcon');
    }
  } else if (opts.text) {
    makeLabel(n, opts.text, 0, -1, {
      fontSize: opts.fontSize || 26,
      color: textColor,
      outlineColor: outline,
      outlineWidth: outline ? 3 : 0,
      width: opts.w - 24,
    });
  }

  let pressed = false;
  const restore = () => {
    if (!n.isValid) return;
    pressed = false;
    Tween.stopAllByTarget(n);
    tween(n).to(0.14, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
  };

  n.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
    e.propagationStopped = true;
    if (!n.isValid || !n.active) return;
    pressed = true;
    Tween.stopAllByTarget(n);
    tween(n).to(0.06, { scale: new Vec3(0.93, 0.93, 1) }).start();
  });
  n.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
    e.propagationStopped = true;
    if (!n.isValid) return;
    if (!pressed) return;
    restore();
    if (opts.sound) opts.sound('click');
    opts.onClick();
  });
  n.on(Node.EventType.TOUCH_CANCEL, () => {
    if (!n.isValid) return;
    if (pressed) restore();
  });

  return n;
}

/** Circular icon button whose texture is itself a glossy round button (e.g. btn_pause, btn_sound_on). */
export function makeRoundIconButton(
  parent: Node,
  iconKey: string,
  x: number,
  y: number,
  size: number,
  id: string,
  onClick: () => void
): { node: Node; icon: Sprite } {
  const n = makeNode(id, parent, x, y, size, size);
  const sp = makeIcon(n, iconKey, 0, 0, size, id + '_Sprite');
  ButtonRegistry.set(id, n);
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
    tween(n).to(0.06, { scale: new Vec3(0.9, 0.9, 1) }).start();
  });
  n.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
    e.propagationStopped = true;
    if (!n.isValid || !pressed) return;
    restore();
    onClick();
  });
  n.on(Node.EventType.TOUCH_CANCEL, () => {
    if (n.isValid && pressed) restore();
  });
  return { node: n, icon: sp };
}

export interface ModalHandle {
  root: Node;
  box: Node;
  close: (animate?: boolean) => void;
  closed: boolean;
}

export function openModal(
  parent: Node,
  w: number,
  h: number,
  opts: { backdropAlpha?: number; closeOnBackdrop?: boolean; onClosed?: () => void } = {}
): ModalHandle {
  pruneButtons();
  const root = makeNode('ModalRoot', parent, 0, 0, 900, 1600);
  const bg = addG(root);
  const alpha = opts.backdropAlpha !== undefined ? opts.backdropAlpha : 165;
  rectFill(bg, 0, 0, 1400, 2400, new Color(42, 26, 14, alpha));

  root.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
    e.propagationStopped = true;
  });
  root.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
    e.propagationStopped = true;
    if (opts.closeOnBackdrop && handle && !handle.closed) {
      const ut = box.getComponent(UITransform)!;
      const local = ut.convertToNodeSpaceAR(new Vec3(e.getUILocation().x, e.getUILocation().y, 0));
      if (Math.abs(local.x) > w / 2 || Math.abs(local.y) > h / 2) {
        handle.close(true);
      }
    }
  });

  const box = makeNode('ModalBox', root, 0, 0, w, h);
  const panelSp = makeSlicedSprite(box, 'panel_cream', 0, 0, w, h, 52, 'PanelSkin');
  if (!panelSp) {
    const boxG = addG(box);
    rr(boxG, 0, -8, w, h, 38, hex('#C98F5A'));
    rr(boxG, 0, 0, w, h, 38, PAL.cream, PAL.woodDark, 4);
    rr(boxG, 0, 0, w - 22, h - 22, 30, PAL.paper, hex('#F0D6AE'), 2);
  }

  box.setScale(0.78, 0.78, 1);
  tween(box).to(0.22, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();

  const handle: ModalHandle = {
    root,
    box,
    closed: false,
    close: (animate = true) => {
      if (handle.closed) return;
      handle.closed = true;
      pruneButtons();
      const finish = () => {
        if (root.isValid) root.destroy();
        if (opts.onClosed) opts.onClosed();
      };
      if (animate && root.isValid) {
        Tween.stopAllByTarget(box);
        tween(box)
          .to(0.14, { scale: new Vec3(0.86, 0.86, 1) }, { easing: 'quadIn' })
          .call(finish)
          .start();
      } else {
        finish();
      }
    },
  };
  return handle;
}

export function drawCheck(g: Graphics, cx: number, cy: number, size: number, color: Color): void {
  g.moveTo(cx - size * 0.45, cy + size * 0.02);
  g.lineTo(cx - size * 0.1, cy - size * 0.34);
  g.lineTo(cx + size * 0.5, cy + size * 0.36);
  g.strokeColor = color;
  g.lineWidth = Math.max(3, size * 0.16);
  g.stroke();
}

export function drawLock(g: Graphics, cx: number, cy: number, size: number, color: Color): void {
  rr(g, cx, cy - size * 0.12, size * 0.8, size * 0.6, size * 0.12, color);
  const r = size * 0.26;
  const pts: number[][] = [];
  for (let i = 0; i <= 12; i++) {
    const a = Math.PI * (i / 12);
    pts.push([cx + r * Math.cos(a), cy + size * 0.16 + r * Math.sin(a)]);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    seg(g, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], color, Math.max(3, size * 0.13));
  }
}
