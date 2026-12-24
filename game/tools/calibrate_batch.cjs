'use strict';
/**
 * 锯齿状心流节奏 + 目标胜率自动校准器（Gemini「商用优化方案」提供的可选实验管线）。
 *
 * 说明：当前线上的 1–500 关使用的是 calibrate_levels.cjs + targetWinRateForLevel 的
 * “前 50 关约 95%，之后每 20 关降 2%，231 关起保持 75%”平滑曲线，并已由 levelTableData.ts 固化。
 * 本脚本保留了 Gemini 提出的“20 关一个微循环”的锯齿心流模板（每 20 关安排 superHard / hard /
 * bonus / normal），供实验或后续新章节（如 501+ 关）玩节奏变体时使用，不参与现有 500 关的生成。
 *
 * 用法：
 *   const { getLevelTier, calibrateLevelMoves, TARGET_WIN_RATE } = require('./calibrate_batch.cjs');
 *   const out = calibrateLevelMoves(cfg, (c) => simulateWinRate(c), 8);
 *
 * cfg 用本工程的 { id, moves } 或 { id, maxMoves } 都可以；simulateWinRate 由调用者用
 * Match3Engine + Bot 实现并返回 (0~1) 的胜率。
 */

const TARGET_WIN_RATE = {
  normal: [0.65, 0.8],
  bonus: [0.85, 0.95],
  hard: [0.3, 0.45],
  superHard: [0.15, 0.25],
};

/** 20 关一个微循环的商用节奏标签 */
function getLevelTier(levelId) {
  if (levelId <= 5) return 'bonus';
  const mod = levelId % 20;
  if (mod === 0) return 'superHard';
  if (mod === 5 || mod === 12 || mod === 17) return 'hard';
  if (mod === 6 || mod === 13 || mod === 18) return 'bonus';
  return 'normal';
}

/**
 * 针对单个关卡配置进行步数校准
 * @param {object} cfg 关卡配置（id、moves 或 maxMoves）
 * @param {function(object): number} simulateWinRate 跑 N 局 AI 模拟返回胜率 (0~1)
 */
function calibrateLevelMoves(cfg, simulateWinRate, maxIter = 8) {
  const tier = getLevelTier(cfg.id);
  const [minWR, maxWR] = TARGET_WIN_RATE[tier];
  let moves = cfg.maxMoves || cfg.moves || 20;

  for (let i = 0; i < maxIter; i++) {
    const wr = simulateWinRate({ ...cfg, maxMoves: moves, moves });
    if (wr >= minWR && wr <= maxWR) {
      return { ...cfg, tier, moves, maxMoves: moves, calibratedWinRate: Number(wr.toFixed(3)) };
    }
    if (wr < minWR) moves += 2;
    else moves = Math.max(8, moves - 1);
  }
  return { ...cfg, tier, moves, maxMoves: moves, calibratedWinRate: -1 };
}

module.exports = { getLevelTier, calibrateLevelMoves, TARGET_WIN_RATE };
