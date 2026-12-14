# 🚀 DeepSeekRuntime · 浏览器模式

> [!WARNING]
> ## 🔒 已归档 · 停止维护
>
> **本仓库已于 2026-12-14 归档（Archived），进入只读模式；作者本机上的这一套也已卸载。**
> 不再接受 issue / PR / 功能请求，也不会有新版本。最后版本：**v2.0.0**。
>
> 代码按 MIT 协议保持可读、可 fork、可自用。归档原因、本机卸载记录与内容索引见 [ARCHIVE.md](ARCHIVE.md)。
>
> ⚠️ **它靠给官方 CLI 打补丁实现**（`scripts/patch-cli.mjs` → launcher 加一个环境变量开关）。
> 这段补丁只对当时那版宿主验证过；宿主升级后归档版本不做任何兼容保证。
>
> ![status](https://img.shields.io/badge/status-archived%20%C2%B7%20no%20longer%20maintained-lightgrey.svg)

> **一句话：把桌面版那一整套 DSH（插件、配置、历史会话、工作区）原封不动搬到浏览器里，不用 Electron。**

官方的 `dsh web` 会给你起一个**空壳**的 web profile：插件得重装一遍、配置得重配一遍、历史会话一条都看不见。
这个项目做的是另一件事——**直接启动你桌面版的 `desktop` profile 本体**，只是把外壳从 Chromium 换成一行 URL。

所以你会得到：

- ✅ 桌面版里装的插件，一个不少，进度条都不用过
- ✅ 模型配置、权限档位、hook，全是原来那份
- ✅ 历史会话直接在里面（DSH 的会话是全局存储的）
- ✅ 少掉 Electron 的一整组渲染进程 + GPU 进程，风扇安静下来
- ✅ 进度是 WebSocket 实时推的，不用刷新页面
- ✅ 还能顺手在平板上、办公室另一台机器上开同一个 profile

---

## ✨ 长什么样

| | 桌面版 | 本项目 |
|---|---|---|
| 界面 | Electron 窗口 | 浏览器标签页 |
| profile | `~/.dsh/profiles/desktop` | **同一个** `desktop` |
| 插件 | 你自己已装的那些（示例环境 18 个） | **同一批**，零迁移 |
| 历史会话 | 有 | **同一批**（全局会话库） |
| 进程 | Electron 主进程 + 渲染 + GPU | 单进程 `node` |
| 内存 | 一整个浏览器内核 | 实测约 **0.5 GB** |
| 装在别的设备上用 | 不行 | 局域网/隧道都行（默认只监听 127.0.0.1） |

## 🎛️ 本地控制台（v2.0 新增：不用记命令）

之前启停靠敲脚本、登录链接靠去翻 `url.txt`。现在多一块**本地面板**：打开 `http://127.0.0.1:3777`，宿主跑没跑、内存多少、插件装了几个、最近日志什么样，一眼看完，还能一键启停、开机自启。

![控制台](docs/console.png)

| 卡片 | 它会告诉你什么 |
|---|---|
| 宿主进程 | 3081 在不在监听、PID、内存、登录链接（可直接打开/复制） |
| 运行时 | `vendor/` 里 CLI 的版本、Node 版本、launcher 补丁有没有打上 |
| Profile | 用的是哪个 profile、装了几个插件、依赖条目数、插件名 |
| 会话库 | 会话数 / 工作区数 / 占用 / 最近活动（和桌面版共用同一批） |
| 常驻 | 开机自启任务（`DSH-Web-Host`）在不在 |
| 实时日志 | 宿主 stdout 最近 1500 行，SSE 推过来 —— **不刷新也会更新** |

启动它：

```powershell
cd dsh-web-host
npm run console          # 等价于 node app/server.mjs --port 3777
# 或者双击 start\\console.cmd
```

三条纪律，和这个项目一贯的作风一致：

1. **只连本机**——面板只监听 `127.0.0.1:3777`，非本机 `Host` 头一律 403。它不是远程控制台。
2. **不误杀**——停一个不是它启动的宿主之前必须核对 PID，不匹配直接 400 `PID_MISMATCH`。
3. **不假装知道**——宿主停了就把登录链接清空（token 随进程失效）；`url.txt` 超过 2 小时会提示「可能已失效」；自启状态查不到就写「检查中…」，不写成「未开启」；「已运行多久」不知道就写「未知（不是本控制台启动的）」。

> 控制台是**可选的**：不装它，`start\\dsh-web.cmd` 照样能用。它只是把「命令 + url.txt」换成「按钮 + 实时状态」。

---

## ✅ 适配范围（先看这张表）

| 项目 | 要求 / 实测 |
|---|---|
| 宿主应用 | **DeepSeekRuntime（DSH）桌面版**，官方安装包 |
| 实测宿主版本 | `0.2.2-rc.5`（Windows 11；Electron 内建 Node `24.21`） |
| 兼容声明 | DSH `0.2.2-rc.1` ~ `0.2.x`；`0.3` 起启动器可能改名，需要重新适配 |
| 依赖的宿主行为 | ① 启动器 `lib/bin-*.js` 里的 `rejectElectronProfile` 守卫；② profile 目录 `~/.dsh/profiles/<name>`；③ `dsh web` 子命令；④ 全局会话库 `~/.dsh/sessions` |
| Node.js | `>= 20`（本机 24.16；`vendor/` 里的 CLI 用 Electron 自带 Node） |
| 平台 | Windows 10 / 11（脚本是 PowerShell 5.1+）。原理跨平台，但 `start/*.cmd` 与 `bootstrap.ps1` 是 Windows 专用 |
| 需要额外 API Key 吗 | 不需要，用你桌面版里已配好的模型与凭据 |
| 会改官方安装目录吗 | 不会，补丁只打在项目自己的 `vendor/` 副本上 |
| 当前版本 | 见 [Releases](https://github.com/xiaobu573040026/dsh-web-host/releases) |

宿主升级后跑不起来时，先看 `scripts\patch-cli.mjs` 的输出：它会明确打印
`FAILED: no launcher guard was patched` —— 说明官方改了这个函数的写法，本项目需要跟着更新。

---

## 🛠️ 三步开始

**0. 前提**：Windows + Node.js 20 以上 + 已经装过并使用过 DeepSeekRuntime 桌面版（本项目的全部意义就是复用它的 profile）。

**1. 把 Node.js 和 CLI 准备好**

```powershell
git clone https://github.com/xiaobu573040026/dsh-web-host.git
cd dsh-web-host
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\bootstrap.ps1
```

它会在项目内的 `vendor/` 里装一份官方 CLI（约 750 MB，不进仓库），并给它打上一个只在**本项目运行时**生效的小补丁。

**2. 启动**

双击 `start\dsh-web.cmd`，或者：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File start\dsh-web.ps1
```

想换端口 / 换工作区根目录：

```powershell
... -File start\dsh-web.ps1 -Port 3090 -Root "D:\work"
```

**3. 登录**

控制台会打印一行：

```
dsh web: http://127.0.0.1:3081/?token=xxxxxxxx
```

**把它复制进浏览器**（不要手打，token 只出现在这一行）。启动脚本会顺手把这行链接写进项目根目录的 `url.txt`，忘了复制就回去拿。
打开后浏览器会拿到一个 30 天有效的 `HttpOnly` cookie，之后直接开 `http://127.0.0.1:3081/` 就能进。

> ⚠️ 关掉那个黑窗口 = 服务停止。想让它常驻、开机就在，见下面「让它常驻」一节。

---

## 🧪 “真的和桌面版一样吗”—— 实测清单

不是嘴上说一样。浏览器模式起在 `3081` 后，直接抓它自己吐出来的前端资源清单逐条核对：

| 检查项 | 实测结果 |
|---|---|
| 首页 | `200`，46 514 字节，`<title>DeepSeekRuntime</title>` |
| 前端插件 | 与 `desktop` profile 的 bundle 列表**逐条对上**：`billion-context`、`@liustack/modlens`、`dsh-zh-thinking`、`dsh-free-search`、`dsh-better-sidebar`、`dsh-infinite-gen-5`、`dsh-windows-mcp`、`dsh-plugin`、`@adwmc/helm-d`、`dsh-mnemon`（含 4 个 source 子插件）…… |
| 只有 host 半的包 | `@tt-a1i/archify-dsh`、`@deepseek-ai/dsh-experimental-session-search`：它们的 `package.json` 里只有 `bundle.patch`、没有 `client` 入口，桌面版的前端清单里同样不出现 |
| 被禁用的包 | `@michengai/dsh-archive-manager` 在 profile 里本来就是 `enabled: false`，两边都不加载 |
| 目录选择器 | 官方 `dsh-host-directory-picker-auto` 在启动时**自适应**（包自述：“resolves the host situation at boot and mounts the native or browse backend”）：有 Electron 用 native，纯 Web 自动挂 `browse` 后端 |
| “用其他应用打开” | `dsh-host-open-in-app` 是三条 webServer 路由，浏览器里照样能用 |
| 唯一真差异 | `desktop-product-telemetry` / `product-analytics` —— Electron 专属埋点，官方 README 原文“普通 Web 不挂载”。浏览器里本来就没有渲染进程可埋，本项目用 overlay 显式关掉，只为让启动日志干净 |

---

## 🔄 进度要不要手动刷新？—— 不用

浏览器和 hub 之间是一条常驻 **WebSocket**（`/api/remote.mux`），所有会话事件都是服务端推过来的：流式输出、工具调用、任务状态、插件面板，全走这条通道。实测握手是 `101 Switching Protocols`。

断线也不是死路：客户端会在 500ms → 1s → 2s → 4s → 8s → 10s 的抖动间隔里反复重连，连上先拉基线、再继续收增量。

所以**页面开着就是实时的**，别去按 F5——刷新反而会丢掉滚动位置和输入框里还没发出去的字。

---

## 👥 和桌面版同时开？先搞清楚"同步"同步的是什么

**共用**：会话数据库（`~/.dsh/sessions`）、profile 配置、插件、凭据。两边看到的历史会话是同一批。

**不共用**：正在跑的任务。桌面版和一个 `dsh-web-host` 是两个**独立的 hub 进程**——任务跑在谁的进程里，就只有那个 hub 的前端能实时看到它。关掉那个进程，它手上的任务也就断了。这不是"同步失败"，是"任务属于进程"。

| 用法 | 状态实时同步 | 说明 |
|---|---|---|
| 只开浏览器版 | ✅ 多标签、多设备之间完全同步 | 一个 hub，所有前端看同一份运行时 |
| 只开桌面版 | ✅ | |
| 两个都开 | ❌ 只共享历史会话 | 插件 hook / 定时任务会跑两份，容易互相踩 |

**推荐**：浏览器版当主力并常驻，桌面版留着当备用，或临时需要原生能力时再开。

---

## ⚙️ 让它常驻（开机自启 + 崩溃自愈 + 单实例）

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\install-autostart.ps1
```

注册一个叫 `DSH-Web-Host` 的计划任务：登录时启动、隐藏窗口、失败自动重试 3 次、`MultipleInstances=IgnoreNew`（从任务侧也保证不会起两份）。

```powershell
# 立刻试跑一次，不用等下次登录
Start-ScheduledTask -TaskName DSH-Web-Host
# 看状态
Get-ScheduledTask -TaskName DSH-Web-Host | Get-ScheduledTaskInfo
# 取消自启（不影响正在跑的进程）
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\install-autostart.ps1 -Uninstall
```

启动脚本本身也有单实例保护：端口已经被占时，它不会硬起第二个 hub，而是把 `url.txt` 里那条链接直接打给你。桌面版正开着（`127.0.0.1:56266` 在监听）时也会提醒一句。

---

## 🔍 它到底改了什么（30 秒版）

官方 CLI 里有一行守卫：

```js
function rejectElectronProfile(program, profile) {
  if (profile.toLowerCase() === "desktop")
    program.error('error: profile "desktop" is managed exclusively by the Electron application');
}
```

这行的用意是防止有人用 CLI 去动 Electron 管理的 profile。但 `desktop` profile 本身**并不依赖 Electron**——它自己的 bundle 列表里就包含 `@deepseek-ai/dsh-web-app`，桌面版那个 `127.0.0.1:56266` 就是它起的服务，Electron 只是一层外壳。

所以本项目只做两件事：

1. `scripts/patch-cli.mjs` 给上面那行加一个开关：`DSH_ALLOW_RESERVED_PROFILE=1` 时放行（默认行为不变，官方桌面版不受影响）；
2. `start\dsh-web.ps1` 设好这个环境变量，`cd` 到你的工作区根目录（CLI 用 `process.cwd()` 当 workspaceRoot），再用 `--profile desktop` 启动。

**没有**改官方安装目录、**没有**改你的 profile 配置、**没有**碰会话数据库。

---

## 🧩 关于遥测

桌面版会挂两个产品埋点插件（`desktop-product-telemetry`、`product-analytics`），它们靠 Electron 注入的 `DSH_CLIENT_VERSION` 工作。纯 Node 启动时这个变量不存在，于是启动日志里会刷两条无害告警。

`start\headless.overlay.yml` 在**启动时临时叠加**（`--patch`）把这两个插件关掉——不写进 profile 本体，桌面版打开时该上报还上报。浏览器模式下本来也没有渲染进程埋点可发。

不想要这个 overlay 就加 `-NoOverlay`。

---

## ❓ FAQ

**Q：会不会把官方桌面版搞坏？**
A：不会。补丁只改 `vendor/` 里那份 CLI 的副本；官方目录 `%LOCALAPPDATA%\Programs\DeepSeekRuntime` 一个字节都没动。守卫默认仍然拒绝 `desktop`。

**Q：能和桌面版同时开吗？**
A：技术上可以（两个进程各占一个端口），但**不建议**同时开：① 同一套插件跑两份，hook、定时任务可能重复执行；② 运行中的任务不跨进程同步，另一边会显示任务不在了/已结束。想随时从任何设备看进度，就让浏览器版常驻、桌面版关掉。

**Q：数据存在哪？**
A：`~/.dsh/`（`sessions/` 会话、`profiles/desktop/` 配置与插件、`.credentials.yaml` 凭据）。和桌面版共用，所以两边看到的东西完全一致。

**Q：能在外网/手机上用吗？**
A：默认只监听 `127.0.0.1`，只能本机。要跨设备请用 SSH 隧道或 Tailscale 这类私网，别直接把端口暴露到公网——token 虽然能换 cookie，但公网裸奔不是好主意。CLI 另有 `--host` / `--public-url` / `--trusted-host` / `--tls-cert` 参数，自行斟酌。

**Q：为什么不用官方 `dsh web`？**
A：因为那是另一个 profile（`~/.dsh/profiles/web`），插件要从零装。本项目要的是"同一个"。

**Q：macOS / Linux 能用吗？**
A：原理完全通用（都是一个 `node lib/bin.js --profile desktop` + 环境变量）。只是本项目目前只写了 Windows 的启动脚本，`.sh` 版本自己照抄五行就行。

---

## 📄 License

MIT。本项目是一个启动器 + 一行补丁，不含 DeepSeekRuntime 的任何代码或资源。
