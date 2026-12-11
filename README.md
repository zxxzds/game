# XENO TACTIC · HTML5 remake of 游戏.swf

Flash 塔防游戏 `游戏.swf`（beta V1.0, ONLINEGAMESQUAD.COM）的 HTML5 + JavaScript 重写。
界面与规则 1:1 还原原版，两套并行实现保持同步：

| 实现 | 入口 | 说明 |
| --- | --- | --- |
| Vanilla Canvas | `index.html` | 零依赖 Canvas 2D 渲染 |
| Phaser 4 port | `phaser/index.html` | Phaser 场景镜像版 |
| 原版 SWF | `player/index.html` | Ruffle 播放原始 swf 对照 |

## 运行

- 双击 `start.bat`（自带捆绑 Node.js，首次会下载 portable node.exe）
- 或 `node server.js [port]`（默认 8099），浏览器打开 http://127.0.0.1:8099/
- 服务器为版本选择 hub：Canvas / Phaser / SWF 三入口 + 局域网地址

## 玩法要点（与原版一致）

- 6 族炮塔（Vulcan / Plasma / Gatling / Deca / Freeze / Sonic）× 多级升级，出售 75% 返还
- 塔占 2×2 小格（16px 地砖），炮口自动旋转追踪目标
- 道路 = 2 格宽走廊：塔可压走廊一格，占断整宽则拒建；入口/出口格永不可覆盖
- 20 波 × 6 关，SharedObject 存档（`xenotactic`）

## 目录

```
src/js/      Canvas 版逻辑（data / game / ui / assets / main）
src/assets/  地图与炮塔 PNG（从 SWF 提取）
phaser/      Phaser 4 镜像版（lib + src）
player/      Ruffle SWF 播放器
server.js    零依赖静态服务器（端口占用时复用活服务器）
start.bat    Windows 启动脚本（捆绑 Node + 防火墙规则）
RULES.md     逆向规则、像素实测与逐轮用户反馈修复记录
refs/        原版帧渲染与双版比对截图
```

## 逆向说明

原版逻辑从 FFDec 解出的 AS3 p-code（`aso#*` 符号）+ 像素实测重建；提取边界与
未解码 UNKNOWN 见 `RULES.md` §6 / §8。