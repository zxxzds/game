# XENO TACTIC — 规则对照表（原始 SWF p-code → HTML5 复刻）

来源：`游戏.swf`（Xeno Tactic beta V1.0, 672×504, 32 fps, 8 帧, AS2）的 FFDec p-code 导出
（`pcode/scripts/` 下 `aso#77205\*` 等）。行号引用格式 `文件:行`。
实现位置：`src/js/data.js`（数值表）、`src/js/game.js`（Canvas 版）、`phaser/src/game.js`（Phaser 版）。
两个 HTML5 版本保持同规则同数值。

---

## 1. 舞台 / 网格 / 地图

| 规则 | 原版 | 实现 |
|---|---|---|
| 舞台 | 672×504, 32 fps, scaleMode=noScale, showMenu=false（frame_1 init） | `STAGE` ✓ |
| 地面矩形 | x16..448, y42..366（像素测量） | `FIELD` ✓ |
| 可建网格 | 13 列 × 10 行 × 32px 格（像素测量；p-code 数值来自地图数据，未解码） | `GRID` ✓ |
| 鼠标→格 | `col = (_xmouse - originX)/S \|0`（aso#91967:1190-1207, 1591-1615） | `cellOf()` ✓ |
| 越界检查 | `col<cols && row<rows`（aso#57425:1691-1715） | ✓ |
| 占用检查 | `cell.aso#20941 != 0` → 拒（aso#57425:2067-2156 code 2） | `towerAt()` ✓ |
| 堵路检查 | 放置后重算连通性 `aso#21491`（aso#18286:24-448, A* 四向, h=10×曼哈顿） | `buildable()` BFS 连通 ✓ |
| **footprint** | **2×2 小格**（用户确认：格 = 地图美术可见的 16px 小瓦片，非 32px 大格）：GRID = 26×20×16px；悬停锚点 clamp `[0,cols-2]`、射程圈画在 2×2 中心、有效性扫描 `size×size`（aso#91967:1667-1790, aso#57425:2067-2156）；锚点按半格 snap；BFS 阻挡 = 4 个小格全挡 | ✓ 已实现（小格制：塔 32×32，移动/绕路按小格步进） |
| 路径格不可建 | `cell.aso#75942 > 0` → 拒（code 3, aso#57425:2067-2156） | 提取修正：aso#88891 逐格扫描只查占用/地板/自由标志，无道路拒建；道路 = 路径构建器（道路优先 + BFS 绕路），入口/出口格不可覆盖 |

寻路：原版 `aso#18286` 为 A*（四向、曼哈顿启发、parent 链回溯、共线 waypoint 剔除）；
复刻为 BFS + 共线合并（`_bfsCells` / `_mergePts`），行为一致（绕塔、堵死拒放、卖出重算）。

## 2. 炮塔（6 族 × 6 级，aso#57425:4322-4600）

字段：cost | interval(帧) | range(px) | damage | splash(px) | slow% | paral%。
SPEED 栏 = 词：`<7 VERY FAST / <13 FAST / <37 NORMAL / <61 SLOW / 否则 VERY SLOW`（aso#38066:36-64）。

- **VULCAN**（基础枪）：5/20/30/50/100/200；interval 48（L6=64）；range 60（L6=180）；dmg 10/20/40/80/160/400。L6 "Vulcan Tower"=狙击塔。
- **PLASMA**（速射）：25/35/55/90/160/450；interval 12（L6=8）；range 70（L6=90）；dmg 5/10/18/34/65/320。L6 "BFG Tower"。
- **SRM / MISSILE**（地面溅射）：20/35/70/130/240/400；interval 72；range 90→140；dmg 8→256；splash 35→65。L6 "Missile Tower"。
- **DCA**（**仅打飞行**）：50/80/130/205/330/640；interval 18（L6=12）；range 60→75；dmg 20→480；splash 0/0/5/10/15/20。L6 "ThW Tower"。
- **FREEZE**（范围减速）：50/75/100/125/150/200；interval 48；range 50（L6=75）；dmg 10→40；splash 35→50；slow 15→40%。L6 "Zero Tower"。
- **SONIC**（范围麻痹）：30/55/105/205/390/745；interval 52（L6=44）；range 40；dmg 10→320；splash 40；paral 4→20%。L6 "HyperSonic Tower"。

其他炮塔规则：
- 升级 = 换整行数值块，max level 6（aso#57425:1347-1350, 1647-1670）；升级价 = 下一级 cost。
- 卖出 = `ToInteger(投入 × 0.75)`（aso#38066:441-452）→ `SELL_RATIO = 0.75` ✓。
- 索敌：列表序第一个射程内候选即锁定（无 first/strongest 比较）；射程 = 欧氏中心距 ≤ range（aso#57425:1254-1296）✓。
- 开火：interval 帧计数（32fps）；非 DCA 四管齐射（±7px 炮口, aso#57425:1225-1272）；DCA 单发 ✓。
- 弹丸：恒速 10 px/帧 = 320 px/s（aso#42663:304-334）；命中即伤害；splash 由爆炸载荷结算（aso#42663:357-410）✓。
- slow% → 速度乘 `(100-slow)/100`，定时帧（Creep:1583-1616）✓；paral% → 命中概率麻痹（时长推断 1s）✓。
- 键盘快捷键：原版无（我们额外保留 1-6/空格/N/M/Esc，属便利附加）。

## 3. 怪物（Creep）

| 规则 | 原版 | 实现 |
|---|---|---|
| 移动 | 每帧 vx/vy = ±s；双轴同时变时每分量 ÷1.4（Creep:1863-1946）→ 对角速度≈同速 | 恒速 `species.speed × 3.2 px/s`（方向归一）≈ 同手感 ✓ |
| 到达判定 | `|dx|<s && |dy|<s` 即换 waypoint | 1px 吸附 + 前进 ✓（等价） |
| 抖动 | `ToInteger(rand×A/2 − A/4)` = ±8px（Creep:1427-1458） | ✓（本次修正） |
| 转向 | 朝目标角 **15°/帧**，换点时 snap 到 15° 倍数（Creep:2226-2275） | ✓（本次修正） |
| 受击抖动 | `aso#71766` 期间 ±1px/帧（Creep:1618-1622, 2126-2188） | ✓（本次新增） |
| 血条 | 宽 15px，`hp/maxHp` 比例，变化才重绘（Creep:2560-2578） | ✓ 15px |
| 死亡 | kills++、FX "+N $" 飘字、SPLAT 音（Game:3535-3597） | ✓（飘字本次新增） |
| 漏怪 | lives −1/只；归零 → 失败（Game:3598-3645） | ✓ |
| 波末 | `score += lives × 25`（Game:828-841） | ✓（本次新增） |
| 出生 | 屏外 −14；2 只/批；死亡驱动下一批（Wave:753-1034） | 计时队列近似（差异：批次驱动方式） |
| 飞行 | 旗标语义未完全解码（aso#79018/61051） | species.flying ✓ |
| HP/速度/金/分 | 全部来自波次数据（表在地图数据里，p-code 未解码） | `ALIENS`/`waveTable`（早前像素+文本挖掘） |

## 4. 经济 / 流程 / UI

- 初始：gold 80、lives 20、score 0（Game:369-384）✓。
- 任务：6 关 = beginner/normal×3/hard/expert，波数 20/20/30/40/50/100，线数 1/2/2/2/2/2（game.xml cid376-386）✓。
- 解锁：finish N → unlock N+1（cid415-426）✓；存档 SharedObject `xenotactic`（frame_1 init）→ `SAVE_KEY='xenotactic'` ✓。
- 按钮语义：START / PAUSE / RESUME（pool 507）；"send next wave"（cid327）；QUIT 弹 **ARE YOU SURE? YES/NO**（cid464）✓（本次新增）；MUTE/HELP/MORE GAMES ✓。
- 结果屏：MISSION FAILED / -MAIN MENU- / -MORE GAMES-（cid478-483）✓。
- 面板：选中塔显示 name/desc/COST/RANGE/SPEED(词)/DAMAGE + SELL/UPGRADE；palette **无价格数字**（价格只在面板里）✓（本次移除复刻版的价格行）。
- 波标签规则（aso#00740:53-118）：FLYING / FAST / GROUP / SPAWN / NORMAL / BOSS —— 复刻未显示标签（附加差异）。
- **UI/flow 全库挖掘（第十二轮 agent-4）**：
  - 状态机 = 主时间轴 8 帧：f1 loading（`SharedObject.getLocal("xenotactic",1)` → `_root.biscuit`，frame_1 DoAction:22156-22177）/ f3 title / f6 任务选择 / f7 quit 确认 / f8 help；play 内容为 script 挂载（f4/f5 黑帧）。PAUSE/RESUME 为 in-play 状态非帧（aso#57425:585-670，banner 槽显 "PAUSE"/"RESUME"）。
  - **fps 字段（UNKNOWN #5 解决）**：DefineEditText chid460 `vn:"fps"`（sprite 461，f6 dpt139）；enterFrame = `floor(1000*frames/ms) + "/" + 32` → 实测 fps/32。复刻页脚补活 fps（"N/32"）。
  - **banner 槽标签集**：START / PAUSE / RESUME / "" / "GRID" / "NO GRID"（aso#57425:507,591,609,642,665,690,1018,1027）；原版**无 WAVE n/m 文本**（我们的 WAVE 横幅 = 复刻补充）；GRID/NO GRID = 未证功能的网格开关标签（UNKNOWN）。
  - 吸附阈值确认：cross-mid-line = `cellSize/2+2` 才进上一格（aso#91967:1660-1690）；无效预览 = **红 0xFF1010 α80**（:1416）。
  - 存档：SharedObject("xenotactic",1) 全库唯一 SharedObject；观察到字段仅 `muted`（controller :74,127,256）；flush 点未观察 → 复刻 localStorage 全量存档为超集。
  - 未证角色：462/463=quit YES/NO（放置推断）、340/343/346 面板动作、291/329、palette 瓦片 353..363 ↔ 六族顺序。
- **Tower 全库挖掘（第十二轮 agent-3）**：36 行 stat 表与 data.js 全等 ✓（aso#57425:4322-4600；字段 c1=cost c12=interval帧 c4=range c10=dmg c13=splash c7=slow c11=paral）。SPEED 词阈值 <7/<13/<37/<61/else（aso#38066:36-64）✓。弹速 = 10px/帧 = 320px/s 全族 homing（aso#42663:304-334）✓ 复刻一致。非 DCA 每 volley 4 发 ±7px 枪口偏移、DCA 单发（aso#25117 loc50e6b）✓ 复刻一致。**本轮修复**：(a) 描述串对齐 ConstantPool@aso#57425:6019（vulcan L3-5="Adds more damage."、missile L2-5="Increases damage, splash and range."、dca L2-L6、sonic L2-5="N% paralyze, increases damage."）；(b) sticky target = 每 creep 持 target 直至死亡/出持有者射程（aso#57425:1251-1253，release 点缺失→复刻以死亡/出射程释放）；(c) 炮口旋转 = 直设 _rotation（无 lerp，复刻原为 dt×12 平滑 → 改直设）；(d) sell = ToInteger(invested×0.75) vs p-code aso#20941 被 applyStats 覆写为当前级 cost 的歧义 → **保留 invested**（gold 扣减点未找到，aso#48231 候选，UNKNOWN）。
- **波标签词逻辑（aso#77205\aso#00740:53-118）**：每 creep spec 计算 word：!aso#61051→aso#19386；!aso#79018(飞行)→"FLYING"；aso#08963>1→"FAST"；aso#57846<14→"GROUP"；aso#31106>1→"SPAWN"；else "NORMAL"；aso#99769<4 覆写 "BOSS"。word 随 attachMovie initObject 传给 creep clip（显示点未证）→ 复刻 WAVE n/m 横幅 = 文档化补充，保留。spawn 条目 = 打包十六进制整数经 aso#91125 位解码（:181-213）。
- **波生成模型（第十二轮 agent-1，aso#57425:3792-4306）——本轮重写 waveTable/buildWave**：base hp r4 = M1/M2/M5 20、M3/M4 30、M6 20；r18 = 2.2（M4 2.1），n<50 时每完成一个 7 波循环 ×r18；普通波 7 位循环 hp ×[1, 1.33, 1.5, 1.66, 1.8, 3, 2]，pos6(=n%7==5) BOSS（lines M<3?3:2）、pos7 FLYING；n48 = 飞行 boss ×12、n49 = 30 群 hp/1.3；count = 20（pos3 → 1）；M1 n≥8 → 25/1 线/无飞行；非 M1 地面波 hp ÷2；n>49 尾段 r4×1.09。spawn = batch 2、interval = hp 值/2 帧（aso#57425:4687-4693 + Creep:1345）→ 复刻 gap = hpNum/64 秒（≥0.25）。波总数 SWF 默认 100（aso#09513 设置点未证）→ 保留任务卡 20/20/30/40/50/100。kill-gold per species 仍未挖到（ALIENS.gold = 文档化估计）。

## 5. 屏幕比对记录（FFDec 帧渲染 refs/frames/*.png）

- **3.png 标题屏**：logo + 飞船 + START/HELP/MORE GAMES + 页脚三行 + 左下 "BETA V 1.0 GAME IN DEVELOPMENT" → 复刻标题屏一致（Ruffle 实机亦确认）。
- **6.png 任务屏**：`PLEASE SELECT YOUR MISSION.`；2 列×3 行缩略图卡；**每个卡（含锁定卡）右侧都有描述文字**（MISSION N : 难度 / 线数 / 波数）；锁定卡 = 暗罩 + YOU MUST FINISH MISSION n TO UNLOCK + 黄锁；行间隔线；`<<BACK TO MAIN`。M1 文案为单句 "1 LINE OF ALIENS, LOTS OF MONEY." → 复刻已对齐（两版）。
- **8.png HELP 屏**：
  - "THE GREEN BOX SHOWS WHERE THE TOWER WILL BE PLACED, IF IT GOES RED YOU CANNOT PLACE A TOWER THERE" → 放置预览 = **绿/红 2×2 盒子**（复刻已改，去掉逐格 tint）。
  - "PLACE A FEW MORE TOWERS ONTO THE MAP SO THAT THE ALIENS WILL HAVE TO MOVE AROUND THEM." → **绕塔改道规则确认**。
  - 升级裁切图 "DAMAGE: 20 + UPGRADE" → 面板行一致。
  - 署名 "THIS GAME IS BASED ON DESKTOP TOWER DEFENSE BY PAUL PREECE." → 已加入复刻 HELP。
- **播放屏**：FFDec 帧导出无独立 play 帧（内容在 script 里挂载），以 334.png HUD chrome 烘焙 + 实机截图比对（palette/面板/HUD/按钮 recess 像素级）。
- **播放屏第二轮比对（用户 Ruffle 实机截图 vs 复刻截图）**：
  - **MAP_OFFSET = (0,0)**：map1-4.png 的地图美术本就在 stage (0,0)——spawn 穹顶 (20-90 / 150-220, 400-464)、左右橙红条纹 (x0-12 / x450-462) 在 offset 0 时与原版逐像素对齐；旧的 (-12,18) 使穹顶右移、条纹出界。
  - **底部 HUD 矩形**（原版实机测量）：TIME (22,438,118,18)、LEVEL (400,440,58,18)、START (18,470,50,24)、SEND NEXT WAVE (90,470,130,24)、banner 槽 (226,464,240,40)、MUTE (610,468,50,24)；与 334.png 烘焙 bezel 一致。
  - **banner 槽**：空闲 = 原版 squad 广告带（黑底 + "ONLINE GAME SQUAD" 红字 + "Explore the free online game galaxy" 黄字，压在下层 sunset/士兵美术上）；波次进行中才显示 WAVE n/m（我们的补充，原版空闲帧无波次框，进行中未验证）。旧 WAVE 1/20 框移除。
  - **palette 瓦片为浅色**：原版 = 灰底 (#a9a9a9) 照片 + 黑色炮塔剪影 + 黑色标签（Ruffle 实机）；暗色 tur_* 裁切 = 不可购买态。复刻用阈值合成浅色瓦片（L<70 剪影、y≥34 且 L>120 标签），不可购买时 alpha 0.5 透出暗色。
  - 移除 y366-388 暗化带（原版该处为地板连续）。
- Ruffle 实机只吃 trusted 输入（合成 PointerEvent 无效）→ 原版交互比对以 p-code + 帧渲染为准。

## 6. 未解码 UNKNOWN（记录在案）

1. "路径格不可建"(code 3) 的精确 hook 与"建后重算路径"的触发点（p-code 里 `aso#02261`/`aso#58525` 与连通检查的挂接 UNKNOWN）。
2. 波次组成表 / 刷怪间隔 / HP 倍率 / boss 波（地图数据，非 p-code）。
3. `aso#22333` 布尔位、`aso#93359`、`aso#83323`(25/35)、`aso#48231` 累加器语义。
4. 怪物面板（点怪看 Alien/Level/speed 标签）未移植。
5. 原版屏内 fps 字段（chid 460）未移植（页脚已有 32fps 说明）。

## 7. 验证记录

- 两版本 `node --check` 通过；hash 同步 `D:\xiao\game`。
- 实测：外圈格可放、堵路拒放、`(11,8)+(12,7)` 后 `(12,9)/(12,8)` 拒；QUIT YES→missions / NO→play；12s 波次运行无控制台错误。
- 2×2 footprint 实测：锚点 (6,5) 放置成功；点 (7,5) 选中该塔；锚点 (8,5) 放置成功（水平隔一格）；左半格点击 → 锚点 (7,5) 被占 → 拒；两版一致。
- **小格制实测（2026-12-10）**：GRID 26×20×16px；塔 (12,10) 中心 (224,218) = 32×32 footprint；路径绕塔：放塔前 `[(-24,210),(424,210),(424,306)]` → 放塔后 `[(-24,210),(200,210),(200,242),(424,242),(424,306)]` = 在第 11 列下折、沿第 12 行（小格中心线）绕行 → 移动按小格步进确认；Canvas 与 Phaser 路径逐点一致；控制台零 error。
- **第三轮用户反馈修复（2026-12-10）**：
  - **塔形状** = 炮塔照片 sprite 本体 32×32（HELP 帧 5× 放大确认：无底板/无环/无附加炮管），整体随目标旋转（sprite 默认炮口朝上 → rotate = angle+90°）；选中 = 黄色 32×32 框。Phaser 镜像（image.setRotation）。
  - **网格对齐地板瓦片**：map1.png 瓦片中心实测 = (13+16i, 13+16j)；GRID 改 ox=21, oy=37 → 格中心 = 瓦片中心（29+16k），footprint 边落在瓦片边界上。
  - **出口最近一列可建**：cols=27（末列 437-453 = 出口箭头带）→ anchor (25,12) 中心 (437,245) 可放 ✓ 实测。
  - 波中实测：塔 angle 追踪目标（-292°/-283°），sprite 旋转可见；两版零 error。
  - **对齐终修（用户第三轮截图反馈）**：dip-scan 实测地图瓦片缝 = 32·k 两轴（可见 32px 大方砖 = 2×2 个 16px 棋盘格"地砖"）；ox=21/oy=37 偏离 16 格架 ~5px → 改 **ox=16, oy=48**：格边 = 16 格架且包含 32 砖边 → 塔 2×2 footprint 正好盖住 4 块地砖、四边与砖边完全对齐（截图验证：黄框边 = 砖缝边）。末列 432-448 = 出口砖列仍可建。
  - **可购买态（用户反馈）**：资金够 = 明亮瓦片（169 灰底+黑剪影+黑标签）；资金不够 = 暗色 tur_* 原瓦片（106-139 灰）。两版逐瓦片亮度采样一致（169 / 127,107,139,106,135）。
  - **道路规则终修（用户第五轮反馈 + p-code 提取）**：aso#88891（aso#57425:2067-2156）= 2×2 footprint 逐格标志扫描（c1 占用 / c66 地板标志 / c58 自由标志），**没有道路拒建**；道路约束在路径构建器。实现改为：
    - buildable = footprint 在界内 + 无塔重叠 + 入口/出口格不被任何 footprint 覆盖 + 每线 BFS 连通（入口堵死 = 拒 ✓，红框位置出口区 = 可放 ✓）。
    - 路径 = 道路优先：PATHS 折线全格无塔 → 外星人走原版道路形状（实测 waypoints = PATHS 原值）；任一道路格被塔占 → BFS 绕路（保留一个小方框即可通过 ✓）。
    - 撤销上一轮的 road 整格拒建（过严，红框误拒）。
  - **路口（角格）拒建 + 交付前全图验证（用户第六轮反馈）**：PATHS 折线内部顶点 = 路口格，加入 corners 集合拒建（塔墙能封路行/路列但封不住所有路口）。交付前扫描：6 关贪心满铺（各 149 塔）后 cornersFree / endsFree / BFS 连通 / 900 帧波无卡怪（score 510-536）全过；Phaser 同扫（_step 驱动）149 塔连通 + score 520。Phaser update 签名 = (time, delta ms)，测试需 s._step(dt) 或 s.update(ms, ms)。
  - **道路连通规则（用户第七轮反馈"路还是能被堵死"）**：路 = 1 格宽折线 = 4-邻域路图；_roadConnected(spec, blocked)：路图（去掉 footprint 覆盖格）必须仍连通 (0,sr)→(cols-1,er)。塔可压路格但压完路不能断 → 竖墙切路行 = 拒（probe (24,15)=false）；路行旁 = 可（(24,14)=true）。满铺扫描降为 139-147 塔（路邻格被拒）仍连通零卡怪。corners 规则保留（冗余但显式）。
  - **走廊 2 格宽（用户第八轮反馈"放这里路没有被堵死，为什么也放不了"）**：_corridorSet = road ∪ 内侧邻格（横路加下一行、竖路加右一列、角格加两向）= 外星人经过区域 2 格宽；_roadConnected 改跑 corridor 图。塔占走廊 1 格 = 可（红框 (23,15)=true ✓）；占断 2 格宽 = 拒（(24,16)=false ✓）。满铺 146-149 塔连通零卡怪；Phaser probe 全同。
  - **走廊切割终规则（用户第九轮反馈，读活页面板定位）**：用户板 (20,15) 被走廊图规则误拒（已有塔已使出口走廊孤岛，任何候选都拒 = 全板冻结）。终规则：footprint **完全落在走廊内** = 拒（全宽切割）；部分压走廊 = 可。probe（用户同板）：红框 (20,15)=true ✓、墙底 (24,16)=false ✓、竖走廊 (15,5)=false ✓、入口 false ✓；满铺 142-148 塔连通零卡怪；Phaser 同板同 probe。_roadConnected 弃用（保留函数）。
  - **启动脚本复用（用户第十轮反馈 EADDRINUSE）**：server.js 加 server.on('error')：EADDRINUSE → 探测 8099 活服务器 → 打印 "[i] already serving / reusing" → exit 0（start.bat 的 pause 显示友好提示而非堆栈）；端口空闲路径不变（8098 实测 200）。server.js 仅存于 D:\xiao\game（无工作区副本）。

## 8. 提取边界：为什么"全部运行逻辑"可能提不完（用户第十一轮提问）

SWF 能钉死的 = **结构事实 + 采样行为**；提不完的是**未采样状态 + 语义意图**。五条具体原因：

1. **名字与类型全失**：FFDec p-code 里标识符是 `aso#57425` / `constant74` / `register1`；`cell.aso#75942`、`c66/c58/c1` 只是常量池下标，"占用/地板/自由"的语义靠用法+像素反推（aso#88891 扫描读得出 code 1-4，读不出 code 3 叫"路"还是"不可建地板"）。
2. **常量无 schema**：走廊宽、路径折线、16px 棋盘格 vs 32px 可见砖的歧义，靠 dip-scan 像素实测解，不靠任何元数据；数据藏在美术几何和常量池里，没有类型化结构可读。
3. **状态机散在时间轴与回调里**：波次门控、生成队列、经济、SharedObject 分散在 Frame script / 按钮 handler / 闭包；p-code 给指令序列不给状态图，且部分分支只在时间轴事件上执行 → 静态 CFG 天然不完整。
4. **动态派发**：`GetMember/CallMethod` 带计算名（`aso#85007["top"]`）、Function 间接调用 → 调用目标只在运行时确定；Ruffle 合成事件能力有限，帧级回放驱动不全。
5. **欠定（最深一层）**：多套规则拟合同一批像素——路 1 格宽 / 走廊 2 格宽 / 掩码全拟合观测帧；SWF 钉死的是**采样状态**的行为，状态空间无限而工件有限，唯一判别器是用户实测（第十轮前的误拒链：road 拒建 → 路图连通 → 走廊图 → 走廊切割，每轮都由一张用户截图判别）。

推论：§6 的 UNKNOWN（波次标签显示点、Alien 面板、swf 内 fps 字段、波中横幅）不是"漏读"，是**工件表面小于状态空间**的必然残差；只要用户继续玩出新约束类，残差就会再显形。可提取性好的部分（几何格、调色板、经济常数、PATHS 折线、footprint 扫描）共同点 = 每个都有观测锚点（像素 / 可读常数 / 扫描序列）。

工具边界补记（第十二轮）：REA `inspect_artifact` 对 game.swf = `unsupported_target`（SWF 不在其格式表）→ SWF 逻辑提取走 FFDec 产物（pcode/ 全库 + swf_dump.txt ConstantPool + swf_tags.txt）+ Ruffle 活页 + refs/frames；REA 的价值在浏览器页与比对截图。pcode 全库挖掘分四路并行（wave/econ、creep、tower、ui-flow），结果并入本文件与两版代码。