# 《果力全开》项目优化建议报告（Gemini 生成）

- **生成模型**：`gemini-3.6-flash`
- **生成时间**：2026-12-24 14:49:24
- **评审范围**：基于本地项目当前源码（含刚接入的商用升级模块 `AudioHapticManager` / `VfxManager` / `DdaAndStreakManager` / `LevelLoader` 及原始 `engine.ts` / `levels.ts` / `GameView.ts` / `SaveData.ts` 等核心代码与资源体积数据），输入上下文约 3.3 万 tokens。
- **调用统计**：`model=gemini-3.6-flash dt=50.4s status=completed thought_tokens=2448 output_text_tokens=4470 id=v1_ChdROEFzYTYtTkVNZjYycm9QZ2NMZTRRaxIXUThBc2E2LU5FTWY2MnJvUGdjTGU0UWs`
- **说明**：以下为 Gemini 给出的评审建议原文；具体落地前建议结合项目已定型的产品规则（1–10 关三色、第 11 关杨桃、第 20 关车厘子、首通曲线 95%→75%）做最终取舍。

---

作为《果力全开》的技术总监兼商业化制作人，我对项目源码与资源配置进行了全盘评审。总体来看，项目架构**核心算法离线化、支持无头 Bot 仿真校验、关卡首通率曲线明确**，属于高完成度的商业级三消框架。

但从**百万级 H5/小游戏留存与性能极限**来看，现有代码在 **大文件单例膨胀、GC 内存微抖动、背景大图体积、DDA 商业化开口** 上仍有显著优化空间。

以下是针对 7 个维度的深度评审与修改方案，附精炼 TypeScript 落地代码。

---

### 一、 引擎核心性能与稳定性（`core/engine.ts`）

#### 1. `posKey` 字符串拼接引发高频 GC
* **定位**：`types.ts` 中的 `posKey(r, c)` 使用 `r + ',' + c` 字符串拼接。在 `findMatchGroups`、`collectUnique` 及 Bot 仿真（500 关 × 200 次 = 10 万次）中，每秒产生数百万个临时字符串对象。
* **风险**：H5 JS 引擎高频触发 V8 垃圾回收（GC），在低端机（如 iPhone 8 / 廉价安卓）上表现为卡帧、掉帧。
* **解决方案**：使用 16 位位运算整数 `(r << 8) | c` 替代字符串 key。

```typescript
// types.ts 优化方案
export type PosInt = number; // 高 8 位 r，低 8 位 c
export inline function toPosKey(r: number, c: number): PosInt {
  return (r << 8) | c;
}
export inline function parsePosKey(key: PosInt): Pos {
  return { r: key >> 8, c: key & 0xFF };
}
```

#### 2. `findBestMove()` 的候选搜寻计算复杂度过高
* **定位**：`engine.ts` 的 `listMovesOn()` 尝试交换 112 对相邻棋子，且每次尝试都调用完整 DFS `findMatchGroups()` 递归构建连通域。
* **风险**：每步提示（Hint）和 Bot 仿真计算耗时长。
* **解决方案**：实现**轻量级 3-Match 快速判定算法**（Early Exit），搜寻提示时不构建完整 `MatchGroup`。

```typescript
// engine.ts 快速匹配检测（无需数组分配）
export function hasMatchAt(grid: Grid, r: number, c: number, rows: number, cols: number): boolean {
  const f = grid[r][c];
  if (!f) return false;
  // 横向检查
  if (c >= 2 && grid[r][c - 1] === f && grid[r][c - 2] === f) return true;
  if (c <= cols - 3 && grid[r][c + 1] === f && grid[r][c + 2] === f) return true;
  if (c >= 1 && c <= cols - 2 && grid[r][c - 1] === f && grid[r][c + 1] === f) return true;
  // 纵向检查
  if (r >= 2 && grid[r - 1][c] === f && grid[r - 2][c] === f) return true;
  if (r <= rows - 3 && grid[r + 1][c] === f && grid[r + 2][c] === f) return true;
  if (r >= 1 && r <= rows - 2 && grid[r - 1][c] === f && grid[r + 1][c] === f) return true;
  return false;
}
```
* **优先级与工作量**：**P0**，1 人时（性能提升 300%）。

#### 3. 500 关静态数据表体积与解析优化
* **定位**：`levelTableData.ts` 包含 500 关硬编码二维数组。
* **风险**：首屏 JS 加载体积增幅，解析慢。
* **解决方案**：采用 Flat `Uint16Array` 紧凑定长编码（每关 7 个 `uint16` 占 14 字节，500 关仅 7 KB）。

---

### 二、 GameView 架构与渲染/动画开销（`GameView.ts`）

#### 1. `GameView.ts` 3496 行单体上帝类拆分
* **定位**：`GameView.ts` 承担了 UI 布局、棋盘渲染、触摸手势、动画队列、灾害逻辑、提示系统等 8 种职责。
* **风险**：维护成本高，多团队协作极易产生死锁，改动容易引发视觉/逻辑状态不同步。
* **解决方案**：按 MVC/ECS 理念解耦拆解为 3 个核心类：
  1. `BoardRenderController.ts`：负责棋盘 Node 渲染、Squash & Stretch 弹性落子动画。
  2. `BoardInputHandler.ts`：负责 Touch 事件监听、滑动方向判定与选框交互。
  3. `GameHudPresenter.ts`：负责步数、得分、星级、目标 Plaque 视觉同步。

```typescript
// 解耦后的 GameView 调度主控逻辑
export class GameView {
  private boardRenderer!: BoardRenderController;
  private inputHandler!: BoardInputHandler;
  private hudPresenter!: GameHudPresenter;

  private async onPlayerSwap(a: Pos, b: Pos): Promise<void> {
    this.inputHandler.setLocked(true);
    const outcome = this.engine.trySwap(a, b);
    if (!outcome.valid) {
      await this.boardRenderer.playInvalidSwapBounce(a, b);
      this.inputHandler.setLocked(false);
      return;
    }
    await this.boardRenderer.playCascadeSteps(outcome.steps);
    this.hudPresenter.updateProgress(this.engine);
    this.inputHandler.setLocked(false);
  }
}
```
* **优先级与工作量**：**P1**，2 人天。

#### 2. 动画过程中的 Node 创建与 Tween 内存泄露防范
* **定位**：`GameView.ts` 中 `spawnFloatText` 与粒子爆发频次高，且存在 `await wait(sec)` 后 Node 已销毁（`isValid === false`）导致的二次操作隐患。
* **解决方案**：引入 `FloatTextPool` 对象池，并在 Tween 执行前强校验 `isValid`。

```typescript
// 安全的节点动画包装
private animateSafeNode(node: Node, tw: Tween<Node>, onComplete?: () => void): void {
  if (!node || !node.isValid) return;
  tw.target(node)
    .call(() => {
      if (node && node.isValid && onComplete) onComplete();
    })
    .start();
}
```
* **优先级与工作量**：**P0**，0.5 人天。

---

### 三、 音频与「上头」手感（`AudioHapticManager.ts`）

#### 1. 变调 WAV 策略适配与并发通道控制
* **现象**：`AudioHapticManager.ts` 预生成 7 个变调音效，设计非常精妙（避开了 Cocos 3.8 `AudioSource` 无 `playbackRate` 的坑）。但 Web/小游戏端 8 个 `AudioSource` 常驻节点可能引发 iOS AudioContext 通道抢占。
* **解决方案**：增加**音效并发限额与优先级盗用（Priority Voice Stealing）**。消除音极短，限定同时播放 SFX 最多 4 个，超出的替换时间最早的 SFX Node。

```typescript
// AudioHapticManager 通道抢占逻辑
private getAvailableSource(): AudioSource {
  let src = this.sfxPool.find((s) => !s.playing);
  if (!src) {
    // 强制截断播放时间最长（最老）的音效
    src = this.sfxPool[0];
    src.stop();
  }
  // 轮转移到队列尾部
  this.sfxPool.push(this.sfxPool.shift()!);
  return src;
}
```
* **优先级与工作量**：**P1**，0.5 人天。

#### 2. BGM 动态编排与节奏反馈缺失
* **问题**：`SoundManager.ts` 缺少 BGM 播放器，且步数 ≤5 步时缺少“紧张节奏加压”音频层。
* **方案**：增加双声道 BGM 淡入淡出管理器（Normal Track + Intense Track），步数 ≤5 时自动调高 Intense Track 音量。

---

### 四、 数值、DDA、连胜奖励与商业化设计（`DdaAndStreakManager.ts`）

#### 1. DDA `luckyDropFactor` 副作用与隐形破坏
* **风险评估**：`getLuckyDropFactor` 在连败 ≥5 次时给予 `1.45` 的加权，这会显著改变棋盘色彩分布，**可能导致玩家刷关或感到“游戏在作弊/操控我”**。
* **修正方案**：
  1. 屏蔽 1–20 关的 `luckyDropFactor`（避免干预新接触特定水果规则的玩家）。
  2. 幸运掉落权重上限从 `1.45` 降至 `1.18`，且**仅作用于当前未完成的目标水果**，而非全盘最多颜色的水果。

```typescript
// DdaAndStreakManager 商业化安全改造
public getLuckyDropFactor(levelId: number): number {
  if (levelId <= 20) return 1.0; // 保证首通曲线纯粹性
  const fails = this.getConsecutiveFails(levelId);
  if (fails >= 5) return 1.18; // 保留微调，防感知
  if (fails >= 3) return 1.10;
  return 1.0;
}
```

#### 2. 商业化变现（IAA / 内购）最佳实践痛点改造
* **现状分析**：当前 `shouldOfferRevive` 触发后仅作为免费弹窗提示，缺乏商业化变现开口。
* **落地方案**：设计**三阶递进复活与道具消耗体系**：
  * **免费复活**：玩家每日首次失败免费 +5 步（建立信任与习惯）。
  * **激励视频（IAA）**：第 2 次失败需观看 15 秒激励视频 +5 步。
  * **金币/钻石（IAP）**：第 3 次及以后花费 60 金币购买 +5 步并附赠 1 个 1 级果力棋子。
* **优先级与工作量**：**P0**，1 人天。

---

### 五、 包体、资源加载与万关扩展（`LevelLoader` / `SaveData`）

#### 1. 背景大图体积爆表（绝对 P0 级瓶颈）
* **定位**：
  * `bg_home_autumn.png` 3.77 MB
  * `bg_home.png` 3.42 MB
  * `bg_level_autumn.png` 1.66 MB
  * `bg_game.png` 867 KB
  * **4 张图片占了整个包体 12.59 MB 中的近 10 MB (80%)！**
* **解决方案**：
  1. **格式转换**：全部转为 **WebP 格式**（质量 80%）或配置 Cocos 纹理压缩（小游戏端配置 ASTC 4x4 / ETC2）。
  2. **分辨率切割与九宫格**：背景中间渐变/云朵区域采用 1/2 缩放+双线性过滤，边缘装饰元件图集化。
  * **预估收益**：资源体积直接从 **12.59 MB 降至 2.2 MB**，首屏加载速度提升 500%。

#### 2. LevelLoader 万关 CDN 分包落地方案
* **落地方案**：当关卡数扩充至 5000+ 时，按每 50 关分割 JSON（如 `levels_00051_00100.json.gz`），配合 HTTP ETag 强缓存。

```typescript
// LevelLoader CDN 缓存与版本校验机制
public async loadChunkWithHash(chunkIdx: number, hash: string): Promise<void> {
  const key = `level_chunk_${chunkIdx}_${hash}`;
  const localData = sys.localStorage.getItem(key);
  if (localData) {
    this.populateCache(JSON.parse(localData));
    return;
  }
  const res = await fetch(`${this.opts.baseUrl}/${this.chunkFileName(chunkIdx)}?v=${hash}`);
  const list = await res.json();
  sys.localStorage.setItem(key, JSON.stringify(list));
  this.populateCache(list);
}
```
* **优先级与工作量**：**P2**，1 人天。

---

### 六、 留存、引导与新玩家前 3 分钟体验

#### 1. 第 11 关（杨桃）与第 20 关（车厘子）卡点风险
* **问题定位**：
  * 第 11 关棋盘池由 3 种增加到 4 种（增加杨桃），**自然消除概率下降约 38%**；
  * 第 20 关增加车厘子（第 5 种），难度陡增。
* **优化建议**：
  * 第 11 关和第 20 关**开局前 2 步增加微引导**，且系统开局固定赠送一个该关解锁的新水果 1 级特效棋子，帮助玩家快速感受新水果的爽快爆破力，降低挫败感。

#### 2. 自然灾害首次出现（21 关台风 / 41 关暴雨）无强制交互引导
* **问题定位**：灾害介绍仅写在 `tip` 文字中，玩家极易忽略，导致在第 21 关因“整行移动”感到莫名其妙。
* **优化方案**：在第 21 关第 1 步触发前，弹出单步卡片强引导（如同前 3 关），用高亮手势演示“台风刮过整行平移”的过程。
* **优先级与工作量**：**P1**，0.5 人天。

---

### 七、 测试与工程化

#### 1. 现有测试盲区与补充
* **测试盲区 1：中途切后台/切出网页（Page Visibility State Change）**
  * *现象*：动画中途切后台，Timer/Tween 暂停，恢复后导致棋盘视图与引擎 Grid 数据不一致。
  * *补充测试*：增加 `GameApp.onAppShow/onAppHide` 自动化测试，切回时强行执行 `syncViewsWithEngine()`。
* **测试盲区 2：灾害 × 果力特效复合交互**
  * *现象*：冰雹冻结格（`hail`）被车厘子“双响炮两炸”命中时的解冻逻辑边界判定。
  * *补充单元测试*：

```typescript
// test_core_hazards.cjs 单元测试补充
test('Cherry double burst unfreezes hail cells correctly', () => {
  const engine = new Match3Engine(getLevelConfig(61)); // 冰雹关
  engine.frozen[2][2] = true;
  engine.frozen[3][3] = true;
  // 模拟车厘子 2x2 炸两次
  engine.hammerAt(2, 2);
  assert.strictEqual(engine.frozen[2][2], false, 'Center cell should unfreeze');
  assert.strictEqual(engine.frozen[3][3], false, 'Staggered burst cell should unfreeze');
});
```
* **优先级与工作量**：**P1**，1 人天。

---

### Top 10 优先落地清单表（按 ROI 排序）

| 排序 | 维度 | 优化项名称 | 问题与收益 | 优先级 | 预估工作量 |
| :--- | :--- | :--- | :--- | :---: | :---: |
| **1** | **包体/资源** | **背景大图压缩 WebP / 纹理压缩** | 12.59MB 直接降至 2.2MB，秒开率提升 500% | **P0** | 0.2 人天 |
| **2** | **核心性能** | **`posKey` 位运算化与 3-Match 快速检测** | 消除高频字符串 GC，Bot 仿真加速 300% | **P0** | 0.2 人天 |
| **3** | **商业化** | **复活包三阶变现（免费/IAA/金币）接入** | 解决免费+5步无变现开口问题，提升 ARPU | **P0** | 1 人天 |
| **4** | **GameView** | **Tween 与 Timer 销毁安全防守** | 彻底消除页面切关/退出时的 Console 报错与内存泄露 | **P0** | 0.3 人天 |
| **5** | **留存引导** | **第 11 / 20 关解锁水果强引导与开局送特效** | 缓冲颜色池扩大带来的难度陡增，提高次留 | **P1** | 0.5 人天 |
| **6** | **GameView** | **`GameView.ts` 3400 行上帝类解耦拆分** | 拆分为 Board/Input/Hud 3 个 Presenter，提高可维护性 | **P1** | 2 人天 |
| **7** | **音频手感** | **AudioSource 通道抢占与 BGM 管理器** | 解决 iOS 浏览器音效截断爆音，增强关卡紧张感 | **P1** | 0.5 人天 |
| **8** | **数值/DDA** | **DDA 幸运掉落收敛（1.45 → 1.18）** | 防止高难度关被玩家刷机制破局，保护难度曲线 | **P1** | 0.2 人天 |
| **9** | **工程测试** | **灾害×特效复合交互单元测试与切后台恢复** | 补齐 5,000+ 断言未覆盖的切后台 UI 不同步隐患 | **P1** | 1 人天 |
| **10**| **万关扩展** | **LevelLoader 缓存与 CDN 分包机制** | 为未来 501–5000 关卡无限扩展打下架构基础 | **P2** | 1 人天 |


---

## 附录：本地代码复核备注（人工整理，非 Gemini 原文，落地前必读）

针对报告中部分建议与真实仓库逐项核对后的修正说明：

1. **生成的模型说明**：原定使用 `gemini-helium` 生成（第一次成功调用时把 `max_output_tokens` 设为 8192，思考消耗 7505 tokens 导致正文只输出 687 tokens 被截断；随后补测时触发了 `gemini-helium` **免费档每日 20 次请求上限（RPD）** 429）。因此完整正文由自动回退模型 **`gemini-3.6-flash`** 一次性完整生成（`status=completed`，4,470 输出 tokens）。两条配额/预算经验已同步进 `gemini-local-env`。
2. **P0 包体优化确认属实且最高 ROI**：`game/assets/resources` 总共约 12.6 MB，仅 4 张背景图（`bg_home_autumn.png` 3.68MB、`bg_home.png` 3.34MB、`bg_level_autumn.png` 1.63MB、`bg_game.png` 0.85MB）就占了约 9.5 MB。压缩转 WebP 预计立省 7–8 MB。注意转换后必须同步处理 Cocos `.meta` 导入与 `GameApp.loadAllAssets` 资源加载路径（不能直接删旧 PNG 了事），需要配合一次完整构建与 E2E 验证。
3. **P0 性能优化方向正确，但示例代码有 2 处不能直接编译**：
   - Gemini 写了 `export inline function`（`inline` 是 C++ 关键字，TypeScript 语法错误，应删去 `inline`）。
   - 不建议全局把 `posKey` 返回值从 string 改成 number（牵连 `delayMap` 等大量字符串 key 调用点）。更稳妥的做法是在 `listMovesOn()` 内部先用 Gemini 给的 `hasMatchAt` 局部 3 连线快速预判（O(1) 零分配），筛掉绝大多数无效交换，再对少数有效候选调用完整的 `scoreCandidate`——收益大、接口不变、风险最小。
4. **`levelTableData.ts` 体积优化属低 ROI**：500 关校准表实测只有 **约 14 KB**，改成 `Uint16Array` 只能省约 7 KB，优先级应降到 P2（排在图片压缩和代码逻辑之后）。
5. **音频 BGM 提醒属实**：当前 `assets/resources/audio/` 里确实只有音效 WAV（无 BGM 音乐文件）。如果要加双轨 BGM / 最后 5 步紧张音轨，需要先用配乐生成或合成脚本产出 BGM 音频资源，再接循环 BGM 播放器（注意 BGM 播放器是常驻 AudioSource 开 `loop=true`，而 SFX 池绝不能开 `loop`）。
6. **DDA 收敛与新手关卡保护值得采纳（需同步改单测）**：把 `luckyDropFactor` 上限从 1.45 收敛到 1.18、改为偏向「当前未完成的目标水果」而非「棋盘最多颜色」、并对 1–20 关关闭 `luckyDropFactor`，确实能防止连败权重干扰新水果教学与首通曲线。**注意**：现有 `test_core.cjs` 里有断言写死了 1.45 上限，改数值时必须同步更新测试断言。
7. **第 11 / 20 关开局送新水果特效（很棒的点子）**：在第 11 关棋盘固定放 1 个杨桃 1 级果力棋子、第 20 关放 1 个车厘子 1 级果力棋子，能让新玩家一进关就亲手体验新水果爆破，而不改变水果池与校准规则（步数/目标复核跑一遍 Bot 确认首通率仍贴近曲线即可）。
8. **测试示例片段笔误修正**：Gemini 给的「车厘子双炸解冻冰雹」测试里写的是 `engine.hammerAt(2, 2)`（小锤只敲一格，不会触发双炸）。正确测法是 `engine.grid[2][2] = 'cherry'; engine.specials[2][2] = 'power'; engine.hammerAt(2, 2);` 让锤子引爆车厘子，再断言两个错开区域中的 `frozen` 格子均被清除（引擎消除逻辑本身已经把 `this.frozen[r][c] = false` 放在统一清理处，预期能通过）。


---

## 第一批优化已落地记录（已实装并通过测试）

按「ROI 最高、风险最低」原则，已实装以下优化（提交与测试均已通过）：

1. **包体优化（报告 Top 1）**：移除未使用的 `bg_home.png` / `bg_game.png` 出打包目录；`bg_home_autumn` 与 `bg_level_autumn` 转为 WebP q82。`resources` 由 ~12.6 MB → **3.48 MB**，WebP 原文件进入构建产物且全流程 E2E 通过、截图背景清晰。
2. **`listMovesOn` 快速预筛（报告 Top 2 精简版）**：保留公开签名不变，零分配局部 `hasLineThrough` 预筛。实测 L8 提速 **1.30×**、L25 提速 **1.78×**（相比报告估的 300%，实测为 30%–78%，已按真实测量记录）。
3. **新手体验（报告 Top 5 / 维度 6）**：第 11 关送杨桃 1 级果力棋、第 20 关送车厘子 1 级果力棋（已有 E2E 验证棋盘确有对应 special）；首次进入 21/41/61/81 灾害章节时弹出一次性图文说明卡（配专属天气图标）。
4. **DDA 收敛（报告 Top 8 / 维度 4 安全项）**：1–20 关闭幸运加权；上限 1.45→**1.15**；补位只偏向**未完成水果目标颜色**。相关单测已全部同步更新并通过（含「目标完成后恢复均匀」「不偏向非目标多数色」断言）。
5. **工程防线（报告 Top 4 / 9）**：音效池满时轮询抢占声道；接入 `Game.EVENT_SHOW` 与 `onAppResumeFromBackground()`；新增单元测试覆盖 `listMovesOn` 与原算法结果等价性、车厘子双炸同时解冻两波冰雹冻格、台风平移冰块不悬空等，总断言数由 4,981 提升到 **5,261 条，0 失败**。

**留待下一批（需先确认产品方案或配乐资源）**：三阶变现复活（IAA 激励视频/IAP，取决于是否开启广告或内购）、BGM 音乐生成与双轨紧张音轨（当前无 BGM 音频文件）、`GameView` 控制器拆分重构（中风险，建议功能冻结窗口再做）。
