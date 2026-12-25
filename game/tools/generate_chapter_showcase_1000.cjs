/**
 * 《果力全开》34 篇章（1–1020 关范围）精选试玩包生成器
 * 精准生成：1, 2, 3, 31, 32, 61, 62, 91, 92, ..., 991, 992（共 69 关）
 * 规则：
 * - 每篇第 1 关若引入新困难 -> isGuideLevel: true（轻量短引导关，步数充裕、目标清晰）
 * - 每篇第 1 关若无新困难 -> isGuideLevel: false（无引导，直接开玩）
 */
const fs = require('fs');
const path = require('path');

// 34 个篇章主题定义（覆盖全部 15 种已设计困难 + 后期组合进阶与终章循环）
const CHAPTERS_34 = [
  { id: 1, name: '晨光果园', newHazard: null, primary: 'none', secondary: null, guide: null },
  { id: 2, name: '霜雪谷地', newHazard: 'frost', primary: 'frost', secondary: null, guide: '冰霜冻结水果，在旁边或同格消除即可破冰' },
  { id: 3, name: '青苔石阵', newHazard: 'stone', primary: 'stone', secondary: null, guide: '石头阻挡交换，在相邻格消除或用特效击碎' },
  { id: 4, name: '溪流小汛', newHazard: 'water_small', primary: 'water_small', secondary: null, guide: '每回合不清掉水格，小水灾会扩散 1 格' },
  { id: 5, name: '阴云高地', newHazard: 'cloud', primary: 'cloud', secondary: null, guide: '在乌云下方完成消除即可吹散阴云' },
  { id: 6, name: '赤日旱原', newHazard: 'drought', primary: 'drought', secondary: null, guide: '干裂格连续 2 回合未消会扩散，消除即可滋润' },
  { id: 7, name: '疾风长廊', newHazard: 'wind', primary: 'wind', secondary: null, guide: '留意风向预览，每数回合会吹移整行或整列' },
  { id: 8, name: '古藤秘林', newHazard: 'vine', primary: 'vine', secondary: null, guide: '藤蔓缠住水果，相邻消除即可剪断并阻止蔓延' },
  { id: 9, name: '琥珀蜂巢', newHazard: 'honey', primary: 'honey', secondary: null, guide: '蜂蜜会阻断上方掉落，优先清出通道' },
  { id: 10, name: '狂潮大汛', newHazard: 'water_big', primary: 'water_big', secondary: null, guide: '大水灾未清理时每回合扩散 2 格，注意止损' },
  { id: 11, name: '莓果工坊', newHazard: 'jam', primary: 'jam', secondary: null, guide: '在果酱底砖上完成消除即可抹去一层果酱' },
  { id: 12, name: '流萤夜谷', newHazard: 'firefly_jar', primary: 'firefly_jar', secondary: null, guide: '邻消玻璃罐 3 次，释放萤火虫自动破除障碍' },
  { id: 13, name: '浮泡浅湾', newHazard: 'bubble_float', primary: 'bubble_float', secondary: null, guide: '气泡每回合向上浮 1 格，浮到顶排自动收集' },
  { id: 14, name: '沉睡冰窟', newHazard: 'sleepy_monster', primary: 'sleepy_monster', secondary: null, guide: '敲开冰封果怪，唤醒后会震击全场障碍 1 层' },
  { id: 15, name: '丰收木仓', newHazard: 'wood_crate', primary: 'wood_crate', secondary: null, guide: '木头果箱需在旁边消除或用特效多层击碎' },
  { id: 16, name: '爆浆试炼', newHazard: 'timer_bomb_fruit', primary: 'timer_bomb_fruit', secondary: null, guide: '倒计时归零前消掉计时果，可额外充能 +25%' },
  // 17–34 篇：无新增困难类型，专注双灾害/高阶组合与大棋盘进阶（pos=1 不做引导）
  { id: 17, name: '霜石交锋', newHazard: null, primary: 'frost', secondary: 'stone', guide: null },
  { id: 18, name: '云水迷泽', newHazard: null, primary: 'water_small', secondary: 'cloud', guide: null },
  { id: 19, name: '风旱峡谷', newHazard: null, primary: 'wind', secondary: 'drought', guide: null },
  { id: 20, name: '藤蜜密林', newHazard: null, primary: 'vine', secondary: 'honey', guide: null },
  { id: 21, name: '霜潮涌动', newHazard: null, primary: 'water_big', secondary: 'frost', guide: null },
  { id: 22, name: '果酱石垒', newHazard: null, primary: 'jam', secondary: 'stone', guide: null },
  { id: 23, name: '流萤冰原', newHazard: null, primary: 'firefly_jar', secondary: 'frost', guide: null },
  { id: 24, name: '浮泡云海', newHazard: null, primary: 'bubble_float', secondary: 'cloud', guide: null },
  { id: 25, name: '果怪木屋', newHazard: null, primary: 'sleepy_monster', secondary: 'wood_crate', guide: null },
  { id: 26, name: '计时狂潮', newHazard: null, primary: 'timer_bomb_fruit', secondary: 'water_small', guide: null },
  { id: 27, name: '风霜古道', newHazard: null, primary: 'wind', secondary: 'frost', guide: null },
  { id: 28, name: '旱藤荒野', newHazard: null, primary: 'drought', secondary: 'vine', guide: null },
  { id: 29, name: '蜜箱工坊', newHazard: null, primary: 'honey', secondary: 'wood_crate', guide: null },
  { id: 30, name: '萤潮秘境', newHazard: null, primary: 'water_big', secondary: 'firefly_jar', guide: null },
  { id: 31, name: '果酱风暴', newHazard: null, primary: 'jam', secondary: 'wind', guide: null },
  { id: 32, name: '冰泡奇境', newHazard: null, primary: 'bubble_float', secondary: 'frost', guide: null },
  { id: 33, name: '终极试炼', newHazard: null, primary: 'water_big', secondary: 'timer_bomb_fruit', guide: null },
  { id: 34, name: '果王巅峰', newHazard: null, primary: 'sleepy_monster', secondary: 'water_big', guide: null },
];

const HAZARD_LABEL = {
  frost: '冰霜',
  stone: '石头',
  water_small: '小水灾',
  water_big: '大水灾',
  cloud: '乌云',
  drought: '旱灾',
  wind: '风吹',
  vine: '藤蔓',
  honey: '蜂蜜',
  jam: '果酱底砖',
  firefly_jar: '萤火虫罐',
  bubble_float: '气泡漂流',
  sleepy_monster: '沉睡果怪',
  wood_crate: '木头果箱',
  timer_bomb_fruit: '爆浆计时果',
};

function buildHazardConfig(type, size, isGuide, chapter) {
  if (!type || type === 'none') return null;
  if (type === 'wind') {
    return {
      type: 'wind',
      label: HAZARD_LABEL[type],
      intervalTurns: isGuide ? 3 : 4,
      shiftCells: 1,
    };
  }
  const cells = size * size;
  const maxRatio =
    type === 'cloud' || type === 'vine' ? 0.25
      : type === 'stone' ? 0.22
      : type === 'honey' ? 0.20
      : 0.30;
  const initialCount =
    type === 'timer_bomb_fruit' ? (isGuide ? 1 : 2)
      : type === 'sleepy_monster' ? (isGuide ? 1 : 2)
      : type === 'firefly_jar' ? (isGuide ? 1 : 2)
      : type === 'bubble_float' ? (isGuide ? 2 : 3)
      : isGuide ? Math.max(2, Math.round(size * 0.5))
      : Math.min(Math.floor(cells * maxRatio), Math.round(3 + chapter * 0.15));

  const hp =
    type === 'firefly_jar' ? 3
      : type === 'sleepy_monster' ? 2
      : type === 'wood_crate' ? (isGuide ? 1 : 2)
      : 1;

  const entry = {
    type,
    label: HAZARD_LABEL[type] || type,
    hp,
    initialCount,
    maxCount: Math.floor(cells * maxRatio),
    spreadPerTurn: type === 'water_big' ? 2 : (type === 'water_small' || type === 'vine' || type === 'drought') ? 1 : 0,
  };
  if (type === 'timer_bomb_fruit') {
    entry.countdown = isGuide ? 12 : 9;
  }
  return entry;
}

const showcaseLevels = [];

for (const ch of CHAPTERS_34) {
  const baseId = (ch.id - 1) * 30;
  const positions = ch.id === 1 ? [1, 2, 3] : [1, 2];

  for (const pos of positions) {
    const id = baseId + pos;
    const isGuideLevel = pos === 1 && ch.newHazard !== null;
    // 棋盘尺寸：第 1 篇 6×6，2–16 篇 7×7（引导）/ 8×8，17–30 篇 8×8，31–34 篇 9×9（仅极高章）
    const size =
      ch.id === 1 ? 6
        : isGuideLevel && ch.id <= 10 ? 7
        : ch.id >= 31 ? 9
        : ch.id <= 10 && pos === 1 ? 7
        : 8;

    const fruitKinds = id <= 15 ? 4 : ch.id <= 5 ? 5 : 6;
    const scale = 1 + (ch.id - 1) * 0.0065;
    const goalPrimary = isGuideLevel
      ? Math.max(12, Math.round((13 + (size - 6) * 3.5) * 0.85))
      : Math.round((14.5 + (size - 6) * 4.8) * (pos === 2 ? 0.94 : 0.88) * scale);

    const moves = isGuideLevel
      ? Math.max(26, 24 + (size - 6) * 2)
      : Math.max(24, Math.min(42, Math.round(25.5 + (size - 6) * 2.8 + (pos === 2 ? 1 : 2))));

    const hazards = [];
    const primaryCfg = buildHazardConfig(ch.primary, size, isGuideLevel, ch.id);
    if (primaryCfg) hazards.push(primaryCfg);
    if (ch.secondary && !isGuideLevel) {
      const secCfg = buildHazardConfig(ch.secondary, size, false, ch.id);
      if (secCfg) {
        secCfg.initialCount = Math.min(secCfg.initialCount, Math.max(2, Math.floor(size * size * 0.12)));
        hazards.push(secCfg);
      }
    }

    const scoreStar1 = Math.round(goalPrimary * 180);
    const scoreStar2 = Math.round(goalPrimary * 255);
    const scoreStar3 = Math.round(scoreStar2 * 1.35);

    showcaseLevels.push({
      id,
      chapter: ch.id,
      pos,
      chapterName: ch.name,
      rows: size,
      cols: size,
      fruitKinds,
      moves,
      goalPrimary,
      isGuideLevel,
      newHazard: pos === 1 ? ch.newHazard : null,
      newHazardLabel: pos === 1 && ch.newHazard ? HAZARD_LABEL[ch.newHazard] : null,
      guideText: isGuideLevel ? ch.guide : null,
      hazards,
      scoreStar1,
      scoreStar2,
      scoreStar3,
      initialSpecials: [],
      boardSideMarginPx: size >= 9 ? 18 : 28,
    });
  }
}

// 断言检查
const expectedIds = [1, 2, 3];
for (let ch = 2; ch <= 34; ch++) {
  const base = (ch - 1) * 30;
  expectedIds.push(base + 1, base + 2);
}
if (showcaseLevels.length !== expectedIds.length) {
  throw new Error(`Count mismatch: ${showcaseLevels.length} vs ${expectedIds.length}`);
}
for (let i = 0; i < expectedIds.length; i++) {
  if (showcaseLevels[i].id !== expectedIds[i]) {
    throw new Error(`ID mismatch at ${i}: ${showcaseLevels[i].id} vs ${expectedIds[i]}`);
  }
}

const coreDir = path.join(__dirname, '..', 'assets', 'scripts', 'core');
const outPath = fs.existsSync(coreDir)
  ? path.join(coreDir, 'levelShowcase1000.json')
  : path.join(__dirname, 'levelShowcase1000.json');

fs.writeFileSync(outPath, JSON.stringify(showcaseLevels, null, 2), 'utf8');
const guideCount = showcaseLevels.filter((l) => l.isGuideLevel).length;
console.log(`Generated ${showcaseLevels.length} showcase levels (34 chapters, ${guideCount} guide levels) -> ${outPath}`);
