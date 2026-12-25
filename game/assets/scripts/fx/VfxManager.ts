import {
  Color,
  Graphics,
  Node,
  NodePool,
  Sprite,
  SpriteFrame,
  Tween,
  UIOpacity,
  UITransform,
  Vec3,
  tween,
} from 'cc';

/**
 * 商用优化提案里的 VfxManager（对象池 + 蓄力压暗 + 顿帧 + 震屏 + Q 弹反馈）。
 * 放到真实工程里后做了几处必要适配：
 * - 震屏基准点取构造时 boardRoot 的位置（当前棋盘托盘 y=34），避免在震屏中途又开始震屏时基准漂移；
 * - 所有节点/补间调用都有 isValid 守卫，GameView 销毁时不会残留定时器；
 * - hitStop 通过引用计数控制 globalThis.__vfxTimeScale，避免并发调用锁死倍速。
 */
export class VfxManager {
  private burstPool = new NodePool();
  private dimNode: Node;
  private dimOpacity: UIOpacity;
  private readonly shakeBase: Vec3;
  private glowFrame: SpriteFrame | null;
  private hitStopCount = 0;
  private hitStopHandles: Array<ReturnType<typeof setTimeout>> = [];
  private destroyed = false;

  constructor(
    private fxLayer: Node,
    private boardRoot: Node,
    glowFrame: SpriteFrame | null = null,
    preloadCount = 24
  ) {
    this.glowFrame = glowFrame;
    // 预创建背景压暗遮罩（用于双特效 Combo / Lv3 蓄力聚焦）
    this.dimNode = new Node('vfx_dim_overlay');
    const ut = this.dimNode.addComponent(UITransform);
    ut.setContentSize(1400, 2400);
    const g = this.dimNode.addComponent(Graphics);
    g.fillColor = new Color(18, 10, 6, 255);
    g.rect(-700, -1200, 1400, 2400);
    g.fill();
    this.dimOpacity = this.dimNode.addComponent(UIOpacity);
    this.dimOpacity.opacity = 0;
    this.dimNode.active = false;
    this.fxLayer.addChild(this.dimNode);

    this.shakeBase = boardRoot.position.clone();

    // 预热光斑粒子对象池，避免连消 GC 卡顿
    for (let i = 0; i < preloadCount; i++) {
      this.burstPool.put(this.createBurstNode());
    }
  }

  private createBurstNode(): Node {
    const n = new Node('vfx_burst');
    const ut = n.addComponent(UITransform);
    ut.setContentSize(96, 96);
    const sp = n.addComponent(Sprite);
    sp.sizeMode = Sprite.SizeMode.CUSTOM;
    if (this.glowFrame) sp.spriteFrame = this.glowFrame;
    n.addComponent(UIOpacity);
    return n;
  }

  /** 三段式大招前奏：背景压暗 + 蓄力 */
  public playDimFocus(targetAlpha = 95, holdSec = 0.22): void {
    if (this.destroyed || !this.dimNode || !this.dimNode.isValid) return;
    Tween.stopAllByTarget(this.dimOpacity);
    this.dimNode.active = true;
    this.dimNode.setSiblingIndex(0);
    this.dimOpacity.opacity = 0;
    tween(this.dimOpacity)
      .to(0.08, { opacity: targetAlpha })
      .delay(holdSec)
      .to(0.18, { opacity: 0 })
      .call(() => {
        if (this.dimNode && this.dimNode.isValid) {
          this.dimNode.active = false;
          this.dimOpacity.opacity = 0;
        }
      })
      .start();
  }

  /** 画面短暂停顿（Hit-stop 顿帧），增强大招打击感。使用引用计数避免并发调用锁死倍速。 */
  public hitStop(durationMs = 45, onResume?: () => void): void {
    if (this.destroyed) return;
    const g = globalThis as any;
    this.hitStopCount += 1;
    g.__vfxTimeScale = 0.1;
    const handle = setTimeout(() => {
      const idx = this.hitStopHandles.indexOf(handle);
      if (idx >= 0) this.hitStopHandles.splice(idx, 1);
      if (this.destroyed) return;
      this.hitStopCount = Math.max(0, this.hitStopCount - 1);
      if (this.hitStopCount === 0) {
        g.__vfxTimeScale = 1;
      }
      if (onResume) onResume();
    }, durationMs);
    this.hitStopHandles.push(handle);
  }

  /** 带衰减的棋盘震屏（小消 1~2px，炸弹 4px，双特效 7px） */
  public shake(intensity = 5, duration = 0.22): void {
    if (this.destroyed || !this.boardRoot || !this.boardRoot.isValid) return;
    Tween.stopAllByTarget(this.boardRoot);
    const steps = 6;
    const stepTime = duration / steps;
    let seq = tween(this.boardRoot);
    for (let i = 0; i < steps; i++) {
      const decay = 1 - i / steps;
      const dx = (Math.random() * 2 - 1) * intensity * decay;
      const dy = (Math.random() * 2 - 1) * intensity * decay;
      seq = seq.to(stepTime, {
        position: new Vec3(this.shakeBase.x + dx, this.shakeBase.y + dy, this.shakeBase.z),
      });
    }
    seq
      .to(0.04, { position: this.shakeBase.clone() })
      .start();
  }

  /** 对象池喷溅果汁/光斑粒子 */
  public spawnJuiceBurst(localX: number, localY: number, color: Color, count = 8, radius = 90): void {
    if (this.destroyed || !this.fxLayer || !this.fxLayer.isValid) return;
    for (let i = 0; i < count; i++) {
      const n = this.burstPool.size() > 0 ? this.burstPool.get()! : this.createBurstNode();
      if (!n || !n.isValid) continue;
      Tween.stopAllByTarget(n);
      const op = n.getComponent(UIOpacity)!;
      Tween.stopAllByTarget(op);

      this.fxLayer.addChild(n);
      n.setPosition(localX, localY, 0);
      const s = 0.45 + Math.random() * 0.55;
      n.setScale(s, s, 1);

      const sp = n.getComponent(Sprite);
      if (sp) sp.color = color;
      op.opacity = 255;

      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const dist = radius * (0.55 + Math.random() * 0.65);
      const tx = localX + Math.cos(angle) * dist;
      const ty = localY + Math.sin(angle) * dist;

      tween(n)
        .to(0.32 + Math.random() * 0.14, { position: new Vec3(tx, ty, 0), scale: new Vec3(0.1, 0.1, 1) }, { easing: 'quadOut' })
        .call(() => {
          if (!n || !n.isValid) return;
          n.removeFromParent();
          if (this.destroyed) n.destroy();
          else this.burstPool.put(n);
        })
        .start();

      tween(op)
        .delay(0.15)
        .to(0.22, { opacity: 0 })
        .start();
    }
  }

  /** 水果落地 Q 弹挤压拉伸（Squash & Stretch） */
  public static playBounceLand(node: Node): void {
    if (!node || !node.isValid) return;
    Tween.stopAllByTarget(node);
    node.setScale(1.14, 0.86, 1);
    tween(node)
      .to(0.09, { scale: new Vec3(0.95, 1.06, 1) }, { easing: 'sineOut' })
      .to(0.1, { scale: new Vec3(1, 1, 1) }, { easing: 'sineInOut' })
      .start();
  }

  /** 目标收集栏被击中时的弹性反馈 */
  public static playGoalHit(iconNode: Node): void {
    if (!iconNode || !iconNode.isValid) return;
    Tween.stopAllByTarget(iconNode);
    iconNode.setScale(1, 1, 1);
    tween(iconNode)
      .to(0.07, { scale: new Vec3(1.28, 1.28, 1) })
      .to(0.12, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
      .start();
  }

  public destroy(): void {
    this.destroyed = true;
    for (const h of this.hitStopHandles) clearTimeout(h);
    this.hitStopHandles = [];
    this.hitStopCount = 0;
    (globalThis as any).__vfxTimeScale = 1;
    if (this.boardRoot && this.boardRoot.isValid) {
      Tween.stopAllByTarget(this.boardRoot);
      this.boardRoot.setPosition(this.shakeBase);
    }
    if (this.dimNode && this.dimNode.isValid) {
      Tween.stopAllByTarget(this.dimOpacity);
      this.dimNode.destroy();
    }
    this.burstPool.clear();
  }
}
