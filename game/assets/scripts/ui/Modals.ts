import { Graphics, Label, Node, Tween, UIOpacity, Vec3, tween } from 'cc';
import { FRUIT_META, PAL, hex } from './Theme';
import { addG, ButtonRegistry, circle, makeButton, makeLabel, makeNode, makeSlicedSprite, makeSprite, openModal, rr } from './UI';
import { getLevelConfig, MAX_LEVEL } from '../core/levels';
import type { FruitType } from '../core/types';
import type { GameApp } from '../GameApp';

function drawTitleBanner(box: Node, title: string, subtitle: string, y: number): void {
  makeSlicedSprite(box, 'skin_gold', 0, y, 450, 74, 58, 'TitleSkin');
  makeLabel(box, title, 0, y, { fontSize: 32, color: hex('#5E3B12'), width: 420 });
  if (subtitle) {
    makeLabel(box, subtitle, 0, y - 56, { fontSize: 17, color: PAL.muted, bold: false, width: 560 });
  }
}

export function showToast(app: GameApp, text: string, color: string = '#5A3416'): void {
  const parent = app.modalLayer;
  const inGame = !!ButtonRegistry.get('game_pause');
  const ty = inGame ? -344 : 430;
  const w = Math.min(660, Math.max(380, text.length * 21.5 + 56));
  const t = makeNode('Toast', parent, 0, ty, w + 20, 64);
  const sp = makeSlicedSprite(t, 'skin_cream', 0, 0, w, 54, 50, 'ToastSkin');
  if (!sp) {
    const g = addG(t);
    rr(g, 0, 0, w, 54, 27, hex('#FFF6E4', 245), hex('#D9A85E'), 2.5);
  }
  makeLabel(t, text, 0, 0, { fontSize: 20, color: hex(color), width: w - 34 });
  const op = t.addComponent(UIOpacity);
  t.setScale(0.85, 0.85, 1);
  tween(t).to(0.16, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
  tween(t)
    .delay(1.4)
    .to(0.3, { position: new Vec3(0, ty + 28, 0) })
    .call(() => {
      if (t.isValid) t.destroy();
    })
    .start();
  tween(op).delay(1.25).to(0.3, { opacity: 0 }).start();
}

export function openLevelPrepModal(app: GameApp, levelId: number, opts?: { onStarted?: () => void }): void {
  const cfg = getLevelConfig(levelId);
  let guideOn = !app.save.data.tutorialDone[String(levelId)];
  const m = openModal(app.modalLayer, 650, 940, { closeOnBackdrop: true });
  const box = m.box;
  drawTitleBanner(box, `第 ${cfg.id} 关 · ${cfg.name}`, '阳光果园 · 第 1 章  |  四消出棋子 · 3+ 连线引爆', 396);

  makeLabel(box, '过关目标', -236, 290, { fontSize: 20, color: hex('#6E4F35'), align: 0, width: 160, anchorX: 0 });

  const goalCount = cfg.goals.length;
  const chipW = goalCount === 1 ? 320 : 286;
  cfg.goals.forEach((g, i) => {
    const gx = goalCount === 1 ? 0 : -150 + i * 300;
    const card = makeNode('GoalCard', box, gx, 206, chipW, 112);
    const cg = addG(card);
    rr(cg, 0, 0, chipW, 110, 24, PAL.chipBg, PAL.chipBorder, 2.5);
    makeSprite(card, app.frames[g.fruit === 'water' ? 'water_drop' : g.fruit] || null, -chipW / 2 + 56, 0, 78);
    makeLabel(card, g.fruit === 'water' ? '排干积水' : `收集${FRUIT_META[g.fruit].name}`, 14, 24, { fontSize: 19, color: hex('#6E5138'), width: chipW - 110 });
    makeLabel(card, `× ${g.count}`, 18, -18, { fontSize: 32, color: hex('#4D3322'), width: chipW - 120 });
  });

  const rowNode = makeNode('InfoRow', box, 0, 110, 580, 54);
  const rowG = addG(rowNode);
  rr(rowG, -160, 0, 270, 52, 26, hex('#E8F5DC'), hex('#BFE0AC'), 2);
  makeLabel(rowNode, `步数：${cfg.moves} 步`, -160, 0, { fontSize: 22, color: hex('#3D7333'), width: 250 });
  rr(rowG, 150, 0, 310, 52, 26, PAL.chipBg, PAL.chipBorder, 2);
  makeLabel(rowNode, `2★ ${cfg.star2}   3★ ${cfg.star3}`, 150, 0, { fontSize: 20, color: hex('#8A5A18'), width: 292 });

  const meta = FRUIT_META[cfg.powerIntro.fruit];
  const pc = makeNode('PowerCard', box, 0, -26, 580, 180);
  const pg = addG(pc);
  rr(pg, 0, 0, 580, 178, 28, meta.soft, hex('#EBCFA0'), 2.5);
  circle(pg, -222, 14, 62, PAL.white, meta.color, 4);
  makeSprite(pc, app.frames[meta.key] || null, -222, 14, 104);
  rr(pg, -222, -56, 110, 28, 14, meta.color);
  makeLabel(pc, '本关明星', -222, -56, { fontSize: 14.5, color: PAL.white });
  makeLabel(pc, `「${cfg.powerIntro.title}」`, -132, 62, { fontSize: 27, color: meta.dark, align: 0, width: 380, anchorX: 0 });
  makeLabel(pc, cfg.powerIntro.line1, -132, 16, { fontSize: 21, color: PAL.ink, align: 0, width: 380, anchorX: 0 });
  makeLabel(pc, cfg.powerIntro.line2, -132, -22, { fontSize: 21, color: PAL.ink, align: 0, width: 380, anchorX: 0 });
  makeLabel(pc, '小贴士：' + cfg.tip, -132, -58, { fontSize: 15, color: PAL.muted, bold: false, align: 0, width: 382, anchorX: 0, wrap: true, lineHeight: 20 });

  const hasHazard = cfg.hazard && cfg.hazard !== 'none';
  if (hasHazard || cfg.unlockFruit) {
    const noteNode = makeNode('HazardNote', box, 0, -134, 580, 38);
    const ng = addG(noteNode);
    const isUnlock = !!cfg.unlockFruit;
    rr(ng, 0, 0, 580, 36, 18, isUnlock ? hex('#FFF1C8') : hex('#DDF2FF'), isUnlock ? hex('#E5B84B') : hex('#7CC3EE'), 2);
    const shortHz = cfg.hazard === 'typhoon' ? '台风：整行吹移' : cfg.hazard === 'rain' ? '暴雨：消除排积水' : cfg.hazard === 'hail' ? '冰雹：冻果禁换' : cfg.hazard === 'lightning' ? '雷暴：提前躲雷警' : '';
    const noteTxt = isUnlock
      ? `新水果解锁：${cfg.unlockFruit === 'starfruit' ? '杨桃（棋盘中心 X 星芒）' : '车厘子（2×2/3×3/5×5 炸两次）'} 加入棋盘！`
      : `${cfg.chapterName} · ${shortHz}`;
    makeLabel(noteNode, noteTxt, 0, 0, { fontSize: 16.5, color: hex('#5A3A1A'), width: 560 });
  } else if (!app.save.isUnlocked(levelId)) {
    makeLabel(box, '（试玩预览：从选关地图进入未解锁关卡）', 0, -130, { fontSize: 14.5, color: hex('#8A6A48'), bold: false, width: 540 });
  }

  const toggleNode = makeNode('GuideToggle', box, 0, -192, 560, 62);
  const tg = addG(toggleNode);
  const drawToggle = () => {
    tg.clear();
    rr(tg, 0, 0, 560, 58, 28, guideOn ? hex('#E6F5DA') : hex('#F3EBDD'), guideOn ? hex('#8CCB72') : hex('#D8C5A6'), 2.5);
    rr(tg, -236, 0, 40, 40, 12, guideOn ? hex('#6CBF5A') : PAL.white, guideOn ? hex('#3F8E3B') : hex('#BFA888'), 2.5);
    if (guideOn) {
      tg.moveTo(-247, 0);
      tg.lineTo(-238, -9);
      tg.lineTo(-225, 10);
      tg.strokeColor = PAL.white;
      tg.lineWidth = 4;
      tg.stroke();
    }
  };
  drawToggle();
  const tLabel = makeLabel(box, levelId <= 3 ? (guideOn ? '新手引导已开启（手把手演示）' : '新手引导已关闭（直接自由闯关）') : '本关水果：' + cfg.fruits.map((f) => FRUIT_META[f].name).join(' · '), 34, -192, {
    fontSize: 20,
    color: guideOn ? hex('#3D7333') : hex('#7A634B'),
    width: 460,
  });
  toggleNode.on(Node.EventType.TOUCH_END, (e) => {
    e.propagationStopped = true;
    if (levelId > 3) return;
    guideOn = !guideOn;
    app.sound.play('click', 0.8);
    drawToggle();
    tLabel.string = guideOn ? '新手引导已开启（手把手演示）' : '新手引导已关闭（直接自由闯关）';
    tLabel.color = guideOn ? hex('#3D7333') : hex('#7A634B');
  });

  makeButton(box, {
    id: 'prep_back',
    x: -176,
    y: -356,
    w: 188,
    h: 92,
    text: '返回',
    fontSize: 26,
    skin: 'panel_cream',
    bg: hex('#FFF3DC'),
    lip: hex('#DFBE8C'),
    border: hex('#CFA874'),
    textColor: hex('#6E4E30'),
    onClick: () => m.close(true),
  });

  makeButton(box, {
    id: 'prep_start',
    x: 94,
    y: -356,
    w: 340,
    h: 92,
    text: '开始闯关',
    fontSize: 32,
    skin: 'skin_gold',
    bg: PAL.gold,
    lip: hex('#D98E1E'),
    border: hex('#B97B22'),
    textColor: hex('#5E3B12'),
    onClick: () => {
      m.close(false);
      if (opts && opts.onStarted) opts.onStarted();
      app.startLevel(levelId, guideOn);
    },
  });
}

const CODEX_KEYS: FruitType[] = ['watermelon', 'banana', 'apple', 'starfruit', 'cherry', 'lemon'];
const CODEX_TIERS: Record<string, [string, string, string]> = {
  watermelon: ['L1：3×3 爆破', 'L2：4×4 爆破', 'L3：6×6 大爆破'],
  banana: ['L1：横扫 3 行', 'L2：横扫 4 行', 'L3：横扫 6 行'],
  apple: ['L1：竖劈 3 列', 'L2：竖劈 4 列', 'L3：竖劈 6 列'],
  starfruit: ['L1：4×4 X 星芒', 'L2：6×6 X 星芒', 'L3：全屏 X（居中）'],
  cherry: ['L1：2×2 炸两次', 'L2：3×3 炸两次', 'L3：5×5 炸两次'],
  lemon: ['L1：后续关卡解锁', 'L2：第 10 关登场', 'L3：敬请期待'],
};

export function openCodexModal(app: GameApp): void {
  const m = openModal(app.modalLayer, 676, 1080, { closeOnBackdrop: true });
  const box = m.box;
  drawTitleBanner(box, '果园图鉴', '1–10 关三果 · 第 11 关杨桃 · 第 20 关车厘子', 478);

  const unlockedSet = new Set<string>(['watermelon', 'banana', 'apple']);
  CODEX_KEYS.forEach((key, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const cx = col === 0 ? -158 : 158;
    const cy = 262 - row * 256;
    const meta = FRUIT_META[key];
    const unlocked = unlockedSet.has(key);
    const unlockAtLabel = key === 'starfruit' ? '第 11 关解锁' : key === 'cherry' ? '第 20 关解锁' : meta.unlockText;
    const card = makeNode('Codex_' + key, box, cx, cy, 300, 244);
    const g = addG(card);
    rr(g, 0, -5, 300, 242, 26, hex('#EAD7B8'));
    rr(g, 0, 0, 300, 242, 26, unlocked ? PAL.cream : hex('#F2EADB'), unlocked ? meta.color : hex('#C9BBA6'), 2.5);
    circle(g, -92, 52, 48, PAL.white, unlocked ? meta.color : hex('#C9BBA6'), 3);
    const sp = makeSprite(card, app.frames[key] || null, -92, 52, 84);
    if (!unlocked) {
      // Show real fruit portrait so players see what they unlock, with small lock badge
      makeSprite(card, app.frames['lock_gold'] || null, -56, 14, 28);
    }

    const earlyFruit = key === 'watermelon' || key === 'banana' || key === 'apple';
    rr(g, 62, 92, 132, 30, 15, earlyFruit ? hex('#E6F5DA') : unlocked ? hex('#E6F5DA') : hex('#FFF0C8'));
    makeLabel(card, earlyFruit ? meta.unlockText : unlockAtLabel, 62, 92, {
      fontSize: 13.5,
      color: earlyFruit || unlocked ? hex('#3F8237') : hex('#9A6A1A'),
      width: 126,
    });
    makeLabel(card, meta.name, 38, 54, { fontSize: 23, color: unlocked ? PAL.ink : hex('#6E5C4C'), width: 136 });
    makeLabel(card, meta.role, 38, 22, { fontSize: 12.5, color: PAL.muted, bold: false, width: 150 });

    const tiers = CODEX_TIERS[key];
    makeLabel(card, tiers[0], -128, -24, { fontSize: 16, color: unlocked ? meta.dark : PAL.muted, align: 0, anchorX: 0, width: 270 });
    makeLabel(card, tiers[1], -128, -54, { fontSize: 16, color: unlocked ? meta.dark : PAL.muted, align: 0, anchorX: 0, width: 270 });
    makeLabel(card, tiers[2], -128, -84, { fontSize: 16, color: unlocked ? meta.dark : PAL.muted, align: 0, anchorX: 0, width: 270 });

    makeLabel(card, key === 'lemon' ? '后续关卡解锁预告' : unlocked ? '点击前往体验关卡 →' : '第 ' + (key === 'starfruit' ? 11 : 20) + ' 关解锁 · 点击试玩预览 →', 0, -108, {
      fontSize: 13.5,
      color: unlocked ? meta.dark : PAL.muted,
      bold: false,
      width: 270,
    });

    if (key !== 'lemon') {
      const targetMap: Record<string, number> = { watermelon: 1, apple: 3, banana: 2, cherry: 20, starfruit: 11 };
      const targetLv = targetMap[key] || 1;
      card.on(Node.EventType.TOUCH_END, (e) => {
        e.propagationStopped = true;
        app.sound.play('click', 0.8);
        m.close(false);
        openLevelPrepModal(app, targetLv);
      });
    }
  });

  makeButton(box, {
    id: 'codex_close',
    x: 0,
    y: -466,
    w: 280,
    h: 74,
    text: '关闭图鉴',
    fontSize: 25,
    skin: 'skin_gold',
    bg: PAL.gold,
    lip: hex('#D98E1E'),
    border: hex('#B97B22'),
    textColor: hex('#5E3B12'),
    onClick: () => m.close(true),
  });
}

export function openGuideModal(app: GameApp): void {
  const m = openModal(app.modalLayer, 650, 1000, { closeOnBackdrop: true });
  const box = m.box;
  drawTitleBanner(box, '玩法指南', '水果解锁与 20 关自然灾害规则', 428);

  const rules = [
    { title: '① 水果解锁与合成引爆', desc: '1–10 关只有西瓜、香蕉、苹果；第 11 关解锁杨桃，第 20 关解锁车厘子。果力棋子须凑 3 个以上同色连线才释放果力（换 2 个弹回）。', color: hex('#FFF6E3') },
    { title: '② 三级威力与生成', desc: '直线 4 连出 1 级；L/T 弯折 5+ 出 2 级；连续直线 5 个出 3 级！西瓜 3/4/6 见方；杨桃居中 4×4/6×6/全屏 X；香蕉横 3/4/6 行；苹果竖 3/4/6 列；车厘子 2×2/3×3/5×5 炸两次！', color: hex('#FFF0D6') },
    { title: '③ 每 20 关一种自然灾害', desc: '21–40 台风：整行吹移（连锁助攻）；41–60 暴雨：积水需消除排干；61–80 冰雹：冻果禁换需三消解；81–100 雷暴：看预警格提前躲开！100 关后灾害轮换升级。', color: hex('#EEF7E2') },
    { title: '④ 难度曲线与道具', desc: '1–50 关首通率约 95% 轻松爽感；51–250 关每 20 关首通率降 2%（至 75%），251–500 保持 75%。两颗同种特效交换放 3 级大招！选关地图可直接试玩任意章节。', color: hex('#EAF6F8') },
  ];
  rules.forEach((r, i) => {
    const y = 290 - i * 136;
    const card = makeNode('Rule' + i, box, 0, y, 580, 120);
    const g = addG(card);
    rr(g, 0, 0, 580, 118, 24, r.color, hex('#E7CFA9'), 2);
    makeLabel(card, r.title, -260, 34, { fontSize: 22, color: hex('#6B4524'), align: 0, width: 520, anchorX: 0 });
    makeLabel(card, r.desc, -260, -14, { fontSize: 16.5, color: PAL.ink, bold: false, align: 0, width: 524, lineHeight: 23, anchorX: 0, wrap: true });
  });

  makeButton(box, {
    id: 'guide_replay_l1',
    x: -140,
    y: -272,
    w: 282,
    h: 76,
    text: '重看第 1 关引导',
    fontSize: 21,
    skin: 'skin_green',
    bg: hex('#8CCB6D'),
    lip: hex('#5B9E45'),
    border: hex('#4B8A37'),
    textColor: PAL.white,
    onClick: () => {
      m.close(false);
      app.startLevel(1, true);
    },
  });

  let confirmReset = false;
  const resetBtn = makeButton(box, {
    id: 'save_reset',
    x: 152,
    y: -272,
    w: 258,
    h: 76,
    text: '重置本地进度',
    fontSize: 21,
    bg: hex('#FFF0E8'),
    lip: hex('#E2C2B2'),
    border: hex('#D7A48E'),
    textColor: hex('#A84E3A'),
    onClick: () => {
      if (!confirmReset) {
        confirmReset = true;
        const l = resetBtn.getComponentInChildren(Label);
        if (l) l.string = '再点一次确认重置';
        app.sound.play('pop', 0.8);
      } else {
        app.save.resetAll();
        app.dda.reset();
        m.close(false);
        app.showHome();
        showToast(app, '进度已重置，新手引导已恢复');
      }
    },
  });

  makeButton(box, {
    id: 'guide_modal_close',
    x: 0,
    y: -408,
    w: 280,
    h: 78,
    text: '知道啦',
    fontSize: 26,
    skin: 'skin_gold',
    bg: PAL.gold,
    lip: hex('#D98E1E'),
    border: hex('#B97B22'),
    textColor: hex('#5E3B12'),
    onClick: () => m.close(true),
  });
  void Tween;
  void Graphics;
}


export function openLevelMapModal(app: GameApp, startChapter?: number): void {
  const m = openModal(app.modalLayer, 680, 1120, { closeOnBackdrop: true });
  const box = m.box;
  drawTitleBanner(box, '选关地图', '每 20 关一种自然灾害 · 任意关卡可点击试玩', 488);

  const initialChapter = startChapter !== undefined
    ? Math.max(0, Math.min(24, startChapter))
    : Math.max(0, Math.min(24, Math.floor((app.save.data.unlocked - 1) / 20)));
  let chapterIdx = initialChapter;
  const pageRoot = makeNode('MapPageRoot', box, 0, 40, 660, 860);

  const renderPage = () => {
    pageRoot.removeAllChildren();
    const startLv = chapterIdx * 20 + 1;
    const sample = getLevelConfig(startLv);

    makeLabel(pageRoot, sample.chapterName || '', 0, 362, { fontSize: 30, color: hex('#5A3416'), width: 620 });

    // Hazard description card
    const hzCard = makeNode('HzCard', pageRoot, 0, 286, 616, 104);
    const hg = addG(hzCard);
    const isHazard = sample.hazard && sample.hazard !== 'none';
    rr(hg, 0, 0, 616, 102, 22, isHazard ? hex('#DDF2FF') : hex('#F0F8E4'), isHazard ? hex('#7CC3EE') : hex('#A8D18A'), 2.5);
    const hzIconKey = sample.hazard === 'typhoon' ? 'prop_shuffle' : sample.hazard === 'rain' ? 'water_drop' : sample.hazard === 'hail' ? 'gem' : sample.hazard === 'lightning' ? 'star_ray' : 'star_gold';
    makeSprite(hzCard, app.frames[hzIconKey] || null, -268, 8, 56);
    makeLabel(hzCard, sample.hazardDesc || '', -232, 0, {
      fontSize: 16, color: hex('#4D341E'), align: 0, anchorX: 0, width: 492, lineHeight: 23, wrap: true, bold: false,
    });

    if (startLv === 1) {
      makeLabel(pageRoot, '前 10 关只有西瓜/香蕉/苹果 · 第 11 关解锁杨桃 · 第 20 关解锁车厘子', 0, 216, {
        fontSize: 15.5, color: hex('#9A5A18'), width: 620,
      });
    } else {
      const poolTxt = getLevelConfig(startLv).fruits.map((f) => FRUIT_META[f].name).join(' · ');
      makeLabel(pageRoot, '本章水果池：' + poolTxt, 0, 216, { fontSize: 15.5, color: hex('#6B4A2E'), width: 620 });
    }

    // 20 level circles: 5 columns x 4 rows
    for (let i = 0; i < 20; i++) {
      const lv = startLv + i;
      if (lv > MAX_LEVEL) continue;
      const col = i % 5;
      const row = Math.floor(i / 5);
      const cx = -232 + col * 116;
      const cy = 144 - row * 124;
      const earned = app.save.data.stars[String(lv)] || 0;
      const unlocked = app.save.isUnlocked(lv);
      const cfg = getLevelConfig(lv);

      const n = makeNode('MapNode_' + lv, pageRoot, cx, cy, 104, 110);
      ButtonRegistry.set('map_lv_' + lv, n);
      const skin = earned > 0 ? 'skin_gold' : unlocked ? 'panel_cream' : 'skin_cream';
      makeSlicedSprite(n, skin, 0, 0, 92, 86, 50, 'LvSkin');
      makeLabel(n, String(lv), 0, 10, {
        fontSize: lv >= 100 ? 24 : 28, color: earned > 0 ? hex('#5E3B12') : unlocked ? hex('#5A3A1C') : hex('#8E7B62'), width: 86,
      });
      for (let s = 0; s < 3; s++) {
        makeSprite(n, app.frames[s < earned ? 'star_gold' : 'star_empty'] || null, -20 + s * 20, -20, 19, 19, 'MiniStar' + s);
      }
      if (cfg.unlockFruit) {
        makeSprite(n, app.frames[cfg.unlockFruit] || null, 32, 32, 36, 36, 'NewFruitBadge');
      } else if (!unlocked) {
        makeSprite(n, app.frames['lock_gold'] || null, 33, 30, 22, 22, 'SmallLock');
      }

      n.on(Node.EventType.TOUCH_END, (e) => {
        e.propagationStopped = true;
        app.sound.play('click', 0.8);
        m.close(false);
        openLevelPrepModal(app, lv);
      });
    }

    // Page controls inside pageRoot
    makeButton(pageRoot, {
      id: 'map_prev',
      x: -196,
      y: -358,
      w: 172,
      h: 68,
      text: chapterIdx > 0 ? '上一章' : '已是首章',
      fontSize: 21,
      skin: chapterIdx > 0 ? 'skin_green' : 'skin_grey',
      textColor: chapterIdx > 0 ? PAL.white : hex('#6E5F4B'),
      onClick: () => {
        if (chapterIdx <= 0) return;
        chapterIdx--;
        renderPage();
      },
    });
    makeButton(pageRoot, {
      id: 'map_next',
      x: 196,
      y: -358,
      w: 172,
      h: 68,
      text: chapterIdx < 24 ? '下一章' : '已是末章',
      fontSize: 21,
      skin: chapterIdx < 24 ? 'skin_green' : 'skin_grey',
      textColor: chapterIdx < 24 ? PAL.white : hex('#6E5F4B'),
      onClick: () => {
        if (chapterIdx >= 24) return;
        chapterIdx++;
        renderPage();
      },
    });
    makeLabel(pageRoot, `${startLv}–${startLv + 19}（${chapterIdx + 1}/25 章）`, 0, -358, { fontSize: 17.5, color: hex('#6B4A2E'), width: 196 });
  };

  renderPage();

  makeButton(box, {
    id: 'map_close',
    x: 0,
    y: -466,
    w: 280,
    h: 76,
    text: '关闭地图',
    fontSize: 25,
    skin: 'skin_gold',
    textColor: hex('#5E3B12'),
    onClick: () => m.close(true),
  });
}
