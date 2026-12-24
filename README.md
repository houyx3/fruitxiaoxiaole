# 《果力全开》 · 原创水果三消游戏（Cocos Creator 3.8.8）

一款竖屏（720×1280）休闲三消游戏原型：软萌的水果立绘、三级「果力棋子」、双生车厘子连炸、特效棋子合体，以及每 20 关轮换一次的「自然灾害」章节。

- **引擎**：Cocos Creator **3.8.8**（TypeScript，2D UI）
- **关卡**：1–500 关，全部经真实引擎 Bot 校准首通曲线
- **水果**：西瓜、香蕉、苹果、杨桃、车厘子（另有柠檬后续预告）
- **平台**：H5 竖屏（桌面浏览器可直接玩）

![选关地图](docs/screenshots/03b_level_map_ch1.png)
![香蕉月牙刀阵](docs/screenshots/vfx_new_banana_lv3_6rows_a.png)
![苹果雷霆竖斩](docs/screenshots/vfx_new_apple_lv3_6cols.png)
![杨桃全屏星芒 X](docs/screenshots/vfx_new_star_lv3_1_cross.png)

## 玩法亮点

### 三消 + 果力棋子
- 3 个同色水果连线即消除；4 连留下 1 级果力棋子，L/T 弯折 5 个出 2 级棋子，**连续直线 5 个直接出 3 级棋子（金皇冠）**。
- 果力棋子必须凑齐 **3 个以上同色连线**才引爆（只换 2 个会弹回，不扣步）；两颗果力棋子互换则无需三消，同种触发 3 级满级效果，不同种双双齐发。

| 水果 | 解锁 | 1 级 / 2 级 / 3 级威力 |
| --- | --- | --- |
| 西瓜 | 初始 | 3×3 / 4×4 / 6×6 大爆破 |
| 香蕉 | 初始 | 横扫横排 3 / 4 / 6 行（月牙刀阵） |
| 苹果 | 初始 | 竖劈竖列 3 / 4 / 6 列（天降雷霆） |
| 杨桃 | 第 11 关 | 以棋盘正中心为交点的 X 星芒：4×4 / 6×6 / 全屏 |
| 车厘子 | 第 20 关 | 2×2 / 3×3 / 5×5 **错位连炸两次**（双生车厘子） |
| 柠檬 | 后续预告 | 敬请期待 |

- **水果解锁线**：1–10 关只有西瓜、香蕉、苹果（第 1–3 关分别是西瓜/香蕉/苹果的手把手三色引导）；第 11 关解锁杨桃；第 20 关解锁车厘子。首次进入会有新水果解锁弹窗。
- **车厘子双响炮**：第一炸以消除位置为中心，0.26 秒后第二炸中心向棋盘内侧偏移 1 格再炸一次，两次覆盖范围一起结算。
- **底部玻璃泡泡道具**（每局有免费次数）：洗牌、+5 步、小锤敲格（不扣步，敲特殊棋子会引爆）、魔法棒提示。

### 每 20 关一种自然灾害章节
| 关卡 | 章节 | 真实棋盘机制 |
| --- | --- | --- |
| 1–20 | 风和日丽 | 无灾害新手段，逐步解锁杨桃（11）/ 车厘子（20） |
| 21–40 | 台风来袭 | 周期性把整行水果循环吹移 1 格；风吹出的连线免费连锁消除 |
| 41–60 | 暴雨洪汛 | 周期性新增积水格；在积水格上消除水果即可排干，带「排干积水」目标 |
| 61–80 | 冰雹寒潮 | 周期性冻住水果；冻住的水果不能交换，只能靠三消 / 果力 / 锤子解冻 |
| 81–100 | 雷暴落雷 | 棋盘出现雷击预警格；不躲开会被雷劈掉，且被劈水果不计入目标 |
| 101–500 | 四灾害轮换 | 每 20 关轮换台风/暴雨/冰雹/雷击，频率与强度递增 |

### 难度与关卡
- 首通率目标：1–50 关约 **95%**；51–250 关每 20 关降 2%（降到 **75%**）；251–500 关保持 75%。
- 1–500 关由 `game/tools/calibrate_levels.cjs` 多进程 Bot 校准步数、目标数与 2★/3★ 线，数据在 `game/assets/scripts/core/levelTableData.ts`。
- 首页底部 **「选关地图」**：按 20 关一章分页（25 章），显示章名、灾害说明与水果池；任意关卡（含未解锁的）都可点击直接试玩预览。

### 其它体验
- 首页动态 5 节点关卡小径、果园图鉴、玩法指南、关卡准备页、新水果解锁弹窗。
- 高分 T3「超甜嘉年华」全屏庆典、剩余步数狂欢结算、星级进度自动保存（localStorage）。
- 10 种原创合成音效 + 7 个连消音阶变调音效（WAV 素材随资源包加载；BGM 音乐尚未加入，列入后续优化项）。

## v0.8 性能、包体与新手体验优化（第一批 Gemini 评审落地）

- **资源包体瘦身约 72%**：`resources` 目录从约 **12.6 MB 降到约 3.48 MB**（构建包体同步减少约 9 MB）。
  - 未被使用的两张旧备用大图 `bg_home.png`（3.34 MB）、`bg_game.png`（0.85 MB）移出打包目录（本地备份于 gitignore 的 `game/tools/.asset_archive/`）。
  - 实际使用的 `bg_home_autumn`（3.68 MB→488 KB）与 `bg_level_autumn`（1.63 MB→88 KB）转为质量 82 WebP（文件名不变，加载路径无需改动），画质目视无损。
- **`listMovesOn` 局部快速预判提速**：在棋盘无预存匹配的常规局面（`!needsFullScan`）先用零分配的 `hasLineThrough` 局部判定，命中再跑全量匹配；异常预存匹配盘自动回退原始全量逻辑。结果与分数经 100+ 随机盘面等价性测试 100% 一致。实测 1000 次耗时：L8 106→81.4 ms（1.30×），L25 62.1→35.0 ms（1.78×）。
- **新水果解锁见面礼**：第 11 关固定送 1 个杨桃 1 级果力棋子、第 20 关固定送 1 个车厘子 1 级果力棋子（不会因此产生开局自带三连，且不被连胜随机奖励覆盖），帮助玩家立刻体验新水果威力。
- **四类自然灾害首次登场说明卡**：首次进入台风/暴雨/冰雹/雷击关卡弹出图文说明卡（含新绘制的旋风涡、冰晶雪花、金黄闪电专属图标与水滴图标，按钮「明白啦，闯关！」，存档只弹一次）。
- **DDA 安全收敛**：`luckyDropFactor` 在 **1–20 关恒为 1**（保护新手与解锁曲线）；21 关起连败 3 次为 1.08、5 次上限 1.15（原上限 1.45 下调），且引擎补位**只偏向尚未收集完成的水果目标颜色**，不再偏向全场最多颜色；目标完成后立即恢复正常权重。
- **音频与后台恢复稳健性**：8 路音效全部占用时改为**轮询抢占声道**（原先永远掐 0 号声道导致重音丢失）；监听 Cocos `Game.EVENT_SHOW` 切回前台时同步棋盘视图与特效层；新增 `onAppResumeFromBackground()`。

## v0.7 商用体验升级（Gemini 方案接入）

- **连消音阶爬升 + 震动反馈**：普通连消改用音调逐级上扬的 `match3_p1…p7.wav` 变调素材（1.06→1.5×），并带轻/中/重触感反馈（支持 `navigator.vibrate` 的移动浏览器）。详见 `game/assets/scripts/fx/AudioHapticManager.ts`。
- **VfxManager**：Lv3 / 双特效合体前背景压暗蓄力 + 短顿帧（hit-stop）；棋盘衰减震屏、对象池果汁光斑、水果落地 Q 弹挤压、目标收集栏弹性回弹。
- **动态难度补偿 + 连胜奖励**：连胜 2 关开局送 1 个、连续 3 关及以上送 2 个 1 级果力棋子；同一关连续失败 2/3/5 次后，补位时“最多颜色”的权重 ×1.10 / ×1.25 / ×1.45（只影响补位，不改变初始盘和已有的 500 关校准曲线）；只差 ≤3 个或 ≤20% 目标时，失败弹窗提供本局一次 **免费续命 +5 步**。
- **可选工具**：`core/LevelLoader.ts`（50 关/包 CDN 加载，未来 501+ 关用）、`tools/calibrate_batch.cjs`（锯齿心流校准模板，未改当前线）、`tools/media_compress.py`（背景 WebP / WAV→MP3 瘦身脚本，默认不执行）。
- 详细接入表、真实 bug 兼容说明与未照搬项见 [docs/COMMERCIAL_UPGRADE_INTEGRATION.md](docs/COMMERCIAL_UPGRADE_INTEGRATION.md)。

## 项目结构

```
xiaoxiaole/
├─ game/                         Cocos Creator 3.8.8 工程
│  ├─ assets/
│  │  ├─ scenes/Main.scene       启动场景
│  │  ├─ scripts/                TypeScript 源码
│  │  │  ├─ core/                纯逻辑：Match3Engine、levels、500 关校准表、棋盘数据
│  │  │  ├─ ui/                  Theme、UI 组件、图鉴/指南/选关地图等弹窗
│  │  │  ├─ GameApp.ts / GameView.ts / HomeView.ts
│  │  │  └─ SaveData.ts、TutorialOverlay.ts、SoundManager.ts 等
│  │  └─ resources/              水果立绘、UI 贴图、特效贴图、音效/音乐
│  ├─ tools/                     构建 / 测试 / 关卡校准 / 美术生成脚本
│  ├─ settings/                  Cocos 项目设置
│  └─ README.md                  详细开发记录（v0.1 → v0.6）
├─ docs/
│  ├─ GAME_DESIGN.md             游戏设计文档
│  ├─ level-calibration-report.json  1–500 关 Bot 校准明细
│  ├─ screenshots/               E2E 验收截图
│  └─ src/                       设计稿生成脚本
└─ README.md
```

> `game/library`、`game/temp`、`game/build`、`game/profiles` 等 Cocos 生成目录不入库（已在 `game/.gitignore` 中忽略），首次打开工程后由 Cocos Creator 自动重建。

## 本地运行

环境：Windows + **Cocos Creator 3.8.8**（默认安装路径 `C:\ProgramData\cocos\editors\Creator\3.8.8\CocosCreator.exe`）+ Node.js。

```powershell
# 1. 用 Cocos CLI 构建 H5 版本（需先关闭占用工程的 Cocos Creator 窗口）
node game/tools/build_cli.cjs web-mobile

# 2. 启动本地静态服务器
node game/tools/serve_preview.cjs 8976
# 浏览器打开 http://127.0.0.1:8976/ ，Chrome 下建议 540×960 竖屏窗口
```

也可以直接用 Cocos Creator 3.8.8 打开 `game/` 文件夹，再打开 `assets/scenes/Main.scene` 点击浏览器预览。

## 测试

```powershell
# 纯逻辑单元测试 + 首通率抽检（会把 core/*.ts 用 Cocos 自带 tsc 编译到临时目录）
node game/tools/test_core.cjs

# 端到端浏览器测试（先构建 web-mobile；用无头 Chrome + 真实鼠标操作走完前三关、解锁关、四种灾害等）
node game/tools/e2e_web.cjs

# 全项目离线类型检查
node game/tools/build_cli.cjs  # 其中也会调用 tsc；或见 game/tools/tsconfig.check.json
```

最近一次验收结果：
- `test_core.cjs`：**5,261 条断言全部通过，0 失败**（含 1–500 关解锁池、灾害机制、首通曲线与 Bot 首通率抽检，以及新增的 DDA / 连胜 / 幸运补位分布测试）。
- `e2e_web.cjs`：**ALL E2E CHECKS PASSED**，0 未捕获异常、0 控制台报错（覆盖前三关引导通关、选关地图、第 11/20 关解锁、台风/暴雨/冰雹/雷击关卡）。
- `capture_commercial_upgrade.cjs` 浏览器专项验证：连胜开局送棋子、Lv3 压暗、续败幸运系数、差 1 个目标的 `+5 步续命` 弹窗均通过（0 异常 / 0 控制台报错）。
- Bot 校准（按 20 关章节平均）：第 1 章 96.2%，第 2 章 95.7%，第 3 章 94.2%，第 4 章 92.4%，第 5 章 91.2%，第 13–25 章稳定在 73.6%–75.7%。

## 说明与致谢
- 游戏内水果立绘、UI 与特效贴图均由本项目脚本生成/绘制；部分水果与 UI 图由通义千问图像模型（`qwen-image-3.0-pro`）生成后人工筛选合成；音效由脚本合成。不含第三方游戏素材。
- 美术生成脚本需要你自己的 API Key（脚本读取 `game/tools/.qwen_key`，该文件不入库）。
- 更详细的版本迭代记录见 [game/README.md](game/README.md)，规则与数值设计见 [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md)。
- 本项目为原创游戏原型，仓库未附带开源许可证（默认保留所有权利）。
