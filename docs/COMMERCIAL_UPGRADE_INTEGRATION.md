# 商用体验升级接入记录（Gemini「消消乐设计优化」方案）

来源：[Gemini 对话 f23588c9f344b2ff](https://gemini.google.com/app/f23588c9f344b2ff)（用户提供的商用优化方案）。
目标是把对话里给出的 9 个模块/脚本按**现有代码的真实结构**接进《果力全开》，而不是直接粘贴丢失上下文的示例代码。

## 1. 已经接入并生效的改动

| Gemini 模块 | 接入位置 | 实际效果 |
| --- | --- | --- |
| **AudioHapticManager** 音阶爬升 + 限流 + 震动 | `assets/scripts/fx/AudioHapticManager.ts`；`SoundManager` 作为门面委托 | 8 路 AudioSource 对象池；普通消除改为 `playMatch(cascadeIndex)`，连消音调逐级上扬（1.06→1.5×），同时触发轻/中震；`toggle()` 仍关掉全部声音与震动 |
| **VfxManager** 压暗蓄力 + 顿帧 + 震屏 + 对象池 + Q 弹 | `assets/scripts/fx/VfxManager.ts`，在 `GameView` 构造时创建 | Lv3 / 双特效合体：`playDimFocus(95,0.22)` 背景压暗 + `hitStop(45)` 顿帧；`playPowerEffects` 的震屏改走 `shake()`；每格爆裂新增对象池 `spawnJuiceBurst`；水果落地改用 `playBounceLand`；收集物飞入目标栏改用 `playGoalHit` |
| **DdaAndStreakManager** 动态难度补偿 + 连胜奖励 | `assets/scripts/core/DdaAndStreakManager.ts`；`GameApp.dda` 全局实例 | 连胜 2 送 1 个、≥3 送 2 个 1 级果力棋子；连续失败 2/3/5 次 → 补位权重 1.10/1.25/1.45；连胜/连败与 DDA 状态存 `localStorage`（`guoliquankai_dda_v1`） |
| **HudController** 最后 5 步警示与目标飞入 | 由现有 `GameView` 的等效实现升级 | 原 HUD 已具备红色步数警示、步数弹跳与目标抛物线飞入；本次把落点弹性升级为 `VfxManager.playGoalHit` |
| **HazardView** 四种自然灾害表现 | 现有 `GameView` 的等效实现（保留并增强） | 保留已通过 E2E 的清晰水层 + 水滴徽章、冰壳、雷击预警圈/闪电牌与落雷闪击；不替换成草图里的简化图形覆盖层 |
| **BoardRenderer** 棋盘渲染拆分 | 现有 `GameView`（暂不拆分） | 现有棋盘层已包含特殊棋子装饰、引导高亮、掩码、冰冻壳体、风眼快照对齐等 10 多种状态，整块替换风险过高；不强行套用草图版简化 Renderer |
| **media_compress.py** 资源压缩 | `tools/media_compress.py`（已加入，未自动执行） | 支持 `--dry-run`、`--force` ；`cwebp` 不可用时自动用 Pillow 写 WebP，WAV→MP3 需 ffmpeg。转换后需要人工确认 Cocos 导入再用新资源，脚本不会擅自删源文件 |
| **calibrate_batch.cjs** 锯齿心流校准模板 | `tools/calibrate_batch.cjs`（已加入，未参与当前 500 关生成） | 保留 `getLevelTier / calibrateLevelMoves / TARGET_WIN_RATE` 可复用接口。当前线上 1–500 关继续使用已校准的平滑曲线（1–50≈95%，每 20 关降 2%，231 起 75%） |
| **LevelLoader.ts** 万关 50 关/包 CDN 加载 | `assets/scripts/core/LevelLoader.ts`（可选工具，默认不启用） | 具备 50 关分包、`getLevel()` 缓存、距包尾 10 关静默预加载下一包。当前 500 关仍由本地 `levelTableData.ts` 同步提供，保证秒开与离线可玩 |

### DDA / 连胜 / 复活的细节
- **开局连胜奖励**：`GameView` 构造时若 `!guideActive` 且 `dda.getStartBoosters().count > 0`，随机挑选普通水果设为 1 级果力棋子（引导关不发放，固定教学盘保持原样）。开局会有一条短暂 toast 提示。
- **幸运掉落**：`Match3Engine.luckyDropFactor`（默认 1）。只在 **补位**（`pickRandomFruit` 带 `placed` 参数）时，提高“当前棋盘出现最多颜色”的权重；初始棋盘 `generateFreshGrid` 与无失败时的正常游玩均不受影响。
- **免费续命**：失败时若 `shouldOfferRevive(剩余目标, 总目标)` 为真（剩余 ≤3 个 或 ≤20%）且本局未用过，失败弹窗会出现金色 **「免费续命 · +5 步」** 按钮：关闭弹窗、恢复 `playing`、`movesLeft = 5`、解锁输入，并把 `luckyDropFactor` 更新为最新 DDA 系数。每局仅一次。
- **重置进度**：图鉴/更多菜单的「重置本地进度」现在同时 `app.dda.reset()`，不会残留旧连胜。

### AudioHapticManager 的重要适配（为什么不是原样复制）
Gemini 草稿里写了 `src.playbackRate = pitch`，但 **Cocos Creator 3.8.8 的 `AudioSource` 没有 `playbackRate` 属性**（那是 `VideoPlayer` 的 API），tsc 会报 TS2339，运行时也不会变调。
因此改为**预生成 7 个真实变调素材**：`match3.wav`（22050Hz）用 ffmpeg `asetrate=22050×ratio,aresample=22050` 生成：

| 连击 index | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 倍率 | 1.06 | 1.12 | 1.19 | 1.26 | 1.33 | 1.41 | 1.50 |
| 文件 | match3_p1.wav | match3_p2.wav | match3_p3.wav | match3_p4.wav | match3_p5.wav | match3_p6.wav | match3_p7.wav |

`SoundManager.loadAll()` 一并加载，`AudioHapticManager.playMatch(index)` 选择对应 clip；若某文件缺失则回退普通 match3。
震动前检查 `navigator.userActivation.hasBeenActive`，避免在无用户手势（自动化/首次自动触发）时 Chrome 在控制台报 "Blocked call to navigator.vibrate"。

## 2. 未照搬的 Gemini 提案（有意保留现状）
1. **不把 `SaveData` 上限改成 10000**：当前只有 1–500 关的真实数据与 Bot 校准表；直接放开会导致 501 关以后无配置。`MAX_LEVEL=500` 仍是唯一数据来源；将来接入 `LevelLoader` 后可同步提升。
2. **不把 `calibrate_batch.cjs` 的锯齿胜率（bonus 85–95% / superHard 15–25%）套到现有 500 关**：那会推翻前几轮已确认并测试的 95%→75% 曲线。脚本作为后续新章节的可选节奏工具保留。
3. **不替换 `BoardRenderer` / `HazardView` / `HudController` 为简化版**：当前 `GameView` 已包含更完整、通过 E2E 的实现；改为把 Gemini 的有效行为点接入现有实现（上面表格已有映射）。
4. **没有运行 `media_compress.py`**：转换新格式后需要同步处理 Cocos `.meta` 与资源加载路径，需单独立项验证；脚本已准备好，随时可在备份后执行 `--dry-run` 预览。

## 3. 验证
- `node game/tools/test_core.cjs`：**4,981 条断言，0 失败**（新增 DDA/连胜/复活条件/幸运补位分布测试）。
- `node game/tools/e2e_web.cjs`：**ALL E2E CHECKS PASSED**，0 未捕获异常、0 控制台报错（1–3 关引导通关、选关地图、11/20 关解锁、四种灾害关卡）。
- `node game/tools/capture_commercial_upgrade.cjs && node game/tools/_run_commercial_upgrade.cjs`：浏览器内验证
  - `winStreak=3` 时第 10 关 `startBoostersGranted=2`、棋盘上有 2 个 1 级果力棋子；
  - Lv3 技能触发 VfxManager 压暗路径无异常；
  - 连败 3 次 `luckyDropFactor=1.25` 且不送连胜奖励；
  - 近失败（差 1 个西瓜）时 `fail_revive` 出现，点击后同局 `status=playing, movesLeft=5, revivedOnce=true`。
- 截图：`docs/screenshots/upgrade_streak3_2boosters.png`、`upgrade_vfx_dim_focus.png`、`upgrade_dda_lucky_factor.png`、`upgrade_revive_offer.png`、`upgrade_revive_resumed.png`。

## 4. 调试桥新增字段（E2E 用）
`window.__gameDebug.getState()` 现在额外返回：`winStreak`、`failsThisLevel`、`startBoostersGranted`、`revivedOnce`、`luckyDropFactor`；
`window.__gameDebug.debugForceNearLose()` 可强制进入“只差最后一点目标”的失败状态以验证复活弹窗。
