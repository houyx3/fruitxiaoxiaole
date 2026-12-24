import { Color, Graphics, Node, Vec3, tween } from 'cc';
import { hex } from './Theme';
import { addG, circle, makeNode, poly, rectFill, rr, star } from './UI';

function drawCloud(parent: Node, x: number, y: number, s: number): Node {
  const n = makeNode('Cloud', parent, x, y, 260 * s, 120 * s);
  const g = addG(n);
  const white = new Color(255, 253, 245, 205);
  circle(g, -55 * s, -6 * s, 36 * s, white);
  circle(g, -12 * s, 12 * s, 48 * s, white);
  circle(g, 40 * s, 2 * s, 40 * s, white);
  circle(g, 70 * s, -10 * s, 28 * s, white);
  rr(g, 5 * s, -14 * s, 165 * s, 36 * s, 18 * s, white);
  return n;
}

function drawTree(parent: Node, x: number, y: number, s: number, fruitColor: Color): Node {
  const n = makeNode('Tree', parent, x, y, 220 * s, 300 * s);
  const g = addG(n);
  rr(g, 0, -65 * s, 24 * s, 95 * s, 9 * s, hex('#A5754D'));
  circle(g, -46 * s, -12 * s, 56 * s, hex('#8CC972'));
  circle(g, 46 * s, -12 * s, 56 * s, hex('#8CC972'));
  circle(g, 0, 24 * s, 64 * s, hex('#A3D88A'));
  circle(g, 0, -18 * s, 60 * s, hex('#7BB864'));
  circle(g, 0, 18 * s, 50 * s, hex('#A3D88A'));
  const dots = [
    [-34, -20],
    [32, -28],
    [6, 26],
    [-18, 38],
    [46, 12],
  ];
  for (const d of dots) circle(g, d[0] * s, d[1] * s, 8.5 * s, fruitColor, hex('#FFFFFF', 160), 1.5);
  return n;
}

export function buildOrchardBg(parent: Node): Node {
  const root = makeNode('OrchardBg', parent, 0, 0, 1400, 2200);
  const g = addG(root);

  // Smooth sky gradient in 32 strips.
  const top = hex('#FFE4AC');
  const bot = hex('#FBF2D2');
  const strips = 32;
  const skyTop = 900;
  const skyBottom = 180;
  for (let i = 0; i < strips; i++) {
    const t = i / (strips - 1);
    const c = new Color(
      Math.round(top.r + (bot.r - top.r) * t),
      Math.round(top.g + (bot.g - top.g) * t),
      Math.round(top.b + (bot.b - top.b) * t),
      255
    );
    const h = (skyTop - skyBottom) / strips + 2;
    rectFill(g, 0, skyTop - (i + 0.5) * ((skyTop - skyBottom) / strips), 1500, h, c);
  }

  // Sun glow & rotating rays
  circle(g, 285, 565, 170, new Color(255, 228, 140, 38));
  circle(g, 285, 565, 125, new Color(255, 228, 140, 55));
  const sun = makeNode('Sun', root, 285, 565, 160, 160);
  const sg = addG(sun);
  for (let i = 0; i < 12; i++) {
    const a = (i * 30 * Math.PI) / 180;
    const r1 = 66, r2 = 96;
    poly(
      sg,
      [
        [Math.cos(a - 0.11) * r1, Math.sin(a - 0.11) * r1],
        [Math.cos(a) * r2, Math.sin(a) * r2],
        [Math.cos(a + 0.11) * r1, Math.sin(a + 0.11) * r1],
      ],
      new Color(255, 215, 100, 150)
    );
  }
  circle(sg, 0, 0, 56, hex('#FFE69E'), hex('#FFD166', 200), 3);
  tween(sun).repeatForever(tween<Node>().by(24, { angle: 360 })).start();

  // Clouds with slow drift
  const c1 = drawCloud(root, -190, 500, 1.1);
  const c2 = drawCloud(root, 120, 445, 0.85);
  const c3 = drawCloud(root, -40, 620, 0.7);
  tween(c1).repeatForever(tween<Node>().by(14, { position: new Vec3(36, 0, 0) }, { easing: 'sineInOut' }).by(14, { position: new Vec3(-36, 0, 0) }, { easing: 'sineInOut' })).start();
  tween(c2).repeatForever(tween<Node>().by(18, { position: new Vec3(-42, 0, 0) }, { easing: 'sineInOut' }).by(18, { position: new Vec3(42, 0, 0) }, { easing: 'sineInOut' })).start();
  tween(c3).repeatForever(tween<Node>().by(20, { position: new Vec3(28, 0, 0) }, { easing: 'sineInOut' }).by(20, { position: new Vec3(-28, 0, 0) }, { easing: 'sineInOut' })).start();

  // Distant hills
  circle(g, -220, -40, 480, hex('#D3E9B6'));
  circle(g, 280, -20, 460, hex('#D3E9B6'));
  circle(g, 0, -120, 520, hex('#C1E2A2'));
  circle(g, -360, -230, 440, hex('#B0D992'));
  circle(g, 360, -220, 440, hex('#B0D992'));
  rectFill(g, 0, -420, 1500, 640, hex('#AFD78F'));

  // Orchard trees
  drawTree(root, -335, 330, 0.72, hex('#FF8C66'));
  drawTree(root, 340, 340, 0.74, hex('#FFB14A'));
  drawTree(root, -345, 95, 0.62, hex('#FFB14A'));
  drawTree(root, 345, 105, 0.62, hex('#FF8C66'));

  for (let i = 0; i < 22; i++) {
    const x = -360 + i * 34;
    const y = -575 + ((i * 37) % 26);
    segGrass(g, x, y);
  }
  const flowers = [
    [-300, -510], [-180, -545], [290, -520], [210, -560], [-330, -120], [320, -95], [0, -560],
  ];
  for (const f of flowers) {
    circle(g, f[0], f[1], 6, hex('#FFFFFF'));
    circle(g, f[0], f[1], 2.8, hex('#FFB53F'));
  }
  for (const s of [[-260, 410], [240, 410], [-310, 240], [310, 230]]) {
    star(g, s[0], s[1], 9, hex('#FFD15A', 210));
  }
  return root;
}

function segGrass(g: Graphics, x: number, y: number): void {
  g.moveTo(x, y);
  g.lineTo(x - 5, y + 12);
  g.moveTo(x, y);
  g.lineTo(x + 5, y + 13);
  g.strokeColor = hex('#8DC070');
  g.lineWidth = 2.5;
  g.stroke();
}
