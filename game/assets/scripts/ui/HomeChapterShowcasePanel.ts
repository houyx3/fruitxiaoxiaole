import {
  _decorator,
  Button,
  Color,
  Component,
  Graphics,
  Label,
  Node,
  ScrollView,
  UITransform,
  Vec3,
  tween,
} from 'cc';

const { ccclass } = _decorator;

export interface ShowcaseLevelEntry {
  id: number;
  chapter: number;
  pos: number;
  chapterName: string;
  rows: number;
  cols: number;
  moves: number;
  goalPrimary: number;
  isGuideLevel: boolean;
  newHazard: string | null;
  newHazardLabel: string | null;
  guideText: string | null;
}

/**
 * 《果力全开》首页 · 34 篇章直选面板（720×1280 竖屏，纯代码构建）
 * 直接在首页展示 1–34 篇（1/2/3、31/32、61/62 … 991/992）：
 * - 点击篇章右侧的关卡按钮即可直进对应关卡
 * - 第 1 关若有新困难会显示「引导」角标与一句话提示；无新困难则不显示引导
 */
@ccclass('HomeChapterShowcasePanel')
export class HomeChapterShowcasePanel extends Component {
  private levels: ShowcaseLevelEntry[] = [];
  private onPlayLevel: ((entry: ShowcaseLevelEntry) => void) | null = null;
  private onBack: (() => void) | null = null;
  private filterOnlyGuide = false;

  private rootLayer: Node | null = null;
  private listContent: Node | null = null;
  private filterBtnLabel: Label | null = null;

  public setup(
    levels: ShowcaseLevelEntry[],
    onPlayLevel: (entry: ShowcaseLevelEntry) => void,
    onBack?: () => void
  ): void {
    this.levels = levels;
    this.onPlayLevel = onPlayLevel;
    this.onBack = onBack || null;
    this.buildUI();
  }

  public show(): void {
    this.node.active = true;
  }

  public hide(): void {
    this.node.active = false;
  }

  private buildUI(): void {
    if (this.rootLayer) {
      this.rootLayer.destroy();
      this.rootLayer = null;
    }

    const root = this.makeNode('ShowcaseHomeRoot', this.node, 720, 1280);
    this.rootLayer = root;

    // 背景
    const bg = this.makeNode('BG', root, 720, 1280);
    const bgG = bg.addComponent(Graphics);
    bgG.fillColor = new Color(255, 246, 228, 255);
    bgG.rect(-360, -640, 720, 1280);
    bgG.fill();

    // 顶部标题
    if (this.onBack) {
      const backBtn = this.makeButton(
        'BackHomeBtn',
        root,
        120,
        50,
        16,
        new Color(180, 128, 82, 255),
        '返回',
        20,
        () => {
          this.hide();
          if (this.onBack) this.onBack();
        }
      );
      backBtn.setPosition(-276, 540);
    }
    const title = this.makeLabel('Title', root, '果力全开', 56, new Color(224, 72, 62, 255), true);
    title.node.setPosition(0, 540);
    const sub = this.makeLabel(
      'Sub',
      root,
      '篇章试玩 · 1/2/3、31/32 … 991/992',
      22,
      new Color(128, 92, 62, 255),
      false
    );
    sub.node.setPosition(0, 482);

    // 快捷筛选按钮（全部篇章 / 仅新困难引导篇）
    const filterBtn = this.makeButton(
      'FilterBtn',
      root,
      260,
      50,
      16,
      new Color(78, 152, 230, 255),
      '筛选：全部 34 篇',
      20,
      () => {
        this.filterOnlyGuide = !this.filterOnlyGuide;
        if (this.filterBtnLabel) {
          this.filterBtnLabel.string = this.filterOnlyGuide ? '筛选：仅新困难引导篇' : '筛选：全部 34 篇';
        }
        this.rebuildChapterList();
      }
    );
    filterBtn.setPosition(-160, 418);
    this.filterBtnLabel = filterBtn.getChildByName('Label')?.getComponent(Label) || null;

    // 一键开始第 1 关
    const quickStart = this.makeButton(
      'QuickStart',
      root,
      220,
      50,
      16,
      new Color(72, 196, 108, 255),
      '从第 1 关开始',
      20,
      () => {
        const first = this.levels.find((l) => l.id === 1);
        if (first) this.launch(first);
      }
    );
    quickStart.setPosition(180, 418);

    // 竖向滚动篇章列表
    const scrollNode = this.makeNode('ChapterScroll', root, 676, 980);
    scrollNode.setPosition(0, -110);
    const scroll = scrollNode.addComponent(ScrollView);
    scroll.horizontal = false;
    scroll.vertical = true;
    scroll.inertia = true;

    const content = this.makeNode('Content', scrollNode, 668, 980);
    scroll.content = content;
    this.listContent = content;

    this.rebuildChapterList();
  }

  private rebuildChapterList(): void {
    if (!this.listContent) return;
    this.listContent.removeAllChildren();

    // 按 chapter 分组
    const groups = new Map<number, ShowcaseLevelEntry[]>();
    for (const lv of this.levels) {
      if (!groups.has(lv.chapter)) groups.set(lv.chapter, []);
      groups.get(lv.chapter)!.push(lv);
    }

    const chapterList = Array.from(groups.entries())
      .sort((a, b) => a[0] - b[0])
      .filter(([, arr]) => !this.filterOnlyGuide || arr.some((x) => x.isGuideLevel));

    const cardH = 114;
    const gap = 12;
    const totalH = Math.max(980, chapterList.length * (cardH + gap) + 24);
    this.listContent.getComponent(UITransform)!.setContentSize(668, totalH);
    this.listContent.setPosition(0, (totalH - 980) / 2);

    let y = totalH / 2 - cardH / 2 - 12;
    for (const [chId, arr] of chapterList) {
      arr.sort((a, b) => a.pos - b.pos);
      const first = arr[0];
      const hasGuide = first.isGuideLevel && first.newHazardLabel;

      const card = this.makeNode(`ChCard_${chId}`, this.listContent, 656, cardH);
      card.setPosition(0, y);
      this.drawRoundedRect(
        card,
        656,
        cardH,
        20,
        new Color(255, 255, 255, 245),
        hasGuide ? new Color(242, 168, 68, 255) : new Color(224, 210, 188, 255),
        hasGuide ? 3 : 2
      );

      // 左侧篇章名称与提示
      const titleText = `第 ${chId} 篇 · ${first.chapterName}`;
      const chLbl = this.makeLabel('Name', card, titleText, 24, new Color(74, 48, 30, 255), true);
      chLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
      chLbl.node.getComponent(UITransform)?.setAnchorPoint(0, 0.5);
      chLbl.node.setPosition(-306, 22);

      const desc = hasGuide
        ? `新困难：${first.newHazardLabel}（第 ${first.id} 关含引导）`
        : `${first.rows}×${first.cols} · 无新困难（免引导）`;
      const descLbl = this.makeLabel(
        'Desc',
        card,
        desc,
        17,
        hasGuide ? new Color(214, 118, 28, 255) : new Color(138, 112, 88, 255),
        false
      );
      descLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
      descLbl.node.getComponent(UITransform)?.setAnchorPoint(0, 0.5);
      descLbl.node.setPosition(-306, -22);

      // 右侧直接点击关卡按钮（1/2/3 或 31/32 …）
      const btnW = arr.length === 3 ? 82 : 98;
      const rightStart = 306 - btnW / 2;
      for (let i = arr.length - 1; i >= 0; i--) {
        const entry = arr[i];
        const idxFromRight = arr.length - 1 - i;
        const bx = rightStart - idxFromRight * (btnW + 10);
        const bgColor = entry.isGuideLevel
          ? new Color(242, 152, 56, 255)
          : new Color(76, 191, 114, 255);
        const labelText = entry.isGuideLevel ? `${entry.id}\n引导` : `${entry.id}`;
        const btn = this.makeButton(
          `Lv_${entry.id}`,
          card,
          btnW,
          72,
          16,
          bgColor,
          labelText,
          entry.isGuideLevel ? 18 : 22,
          () => this.launch(entry)
        );
        btn.setPosition(bx, 0);
      }

      y -= cardH + gap;
    }
  }

  private launch(entry: ShowcaseLevelEntry): void {
    this.hide();
    if (this.onPlayLevel) this.onPlayLevel(entry);
  }

  private makeNode(name: string, parent: Node, w: number, h: number): Node {
    const n = new Node(name);
    n.layer = parent.layer;
    n.addComponent(UITransform).setContentSize(w, h);
    parent.addChild(n);
    return n;
  }

  private makeLabel(name: string, parent: Node, text: string, size: number, color: Color, bold: boolean): Label {
    const n = new Node(name);
    n.layer = parent.layer;
    n.addComponent(UITransform).setContentSize(360, size + 24);
    parent.addChild(n);
    const lbl = n.addComponent(Label);
    lbl.string = text;
    lbl.fontSize = size;
    lbl.lineHeight = size + 6;
    lbl.color = color;
    lbl.isBold = bold;
    lbl.horizontalAlign = Label.HorizontalAlign.CENTER;
    lbl.verticalAlign = Label.VerticalAlign.CENTER;
    return lbl;
  }

  private makeButton(
    name: string,
    parent: Node,
    w: number,
    h: number,
    r: number,
    fill: Color,
    text: string,
    fontSize: number,
    onClick: () => void
  ): Node {
    const n = this.makeNode(name, parent, w, h);
    this.drawRoundedRect(n, w, h, r, fill, new Color(255, 255, 255, 160), 2);
    const lbl = this.makeLabel('Label', n, text, fontSize, Color.WHITE, true);
    lbl.node.getComponent(UITransform)!.setContentSize(w - 6, h - 4);
    n.addComponent(Button);
    n.on(Button.EventType.CLICK, () => {
      tween(n)
        .to(0.06, { scale: new Vec3(0.94, 0.94, 1) })
        .to(0.1, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
        .start();
      onClick();
    });
    return n;
  }

  private drawRoundedRect(
    node: Node,
    w: number,
    h: number,
    r: number,
    fill: Color,
    stroke: Color,
    lineWidth: number
  ): void {
    const g = node.addComponent(Graphics);
    g.fillColor = fill;
    g.roundRect(-w / 2, -h / 2, w, h, r);
    g.fill();
    g.strokeColor = stroke;
    g.lineWidth = lineWidth;
    g.roundRect(-w / 2, -h / 2, w, h, r);
    g.stroke();
  }
}