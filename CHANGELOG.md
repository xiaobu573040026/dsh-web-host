# Changelog

本项目遵循[语义化版本](https://semver.org/lang/zh-CN/)。
`主版本.次版本.修订号`：当前 1.x，只有"宿主大版本不兼容"才升主版本；
新增功能升次版本；修复与文档升修订号。每次发版见 [docs/RELEASE.md](docs/RELEASE.md)。

## [Unreleased]

## [2.0.0] — 2026-11-29

从「脚本 + 终端 + url.txt」升级成「有面板的产品」。启动逻辑一个字没改，所以不构成破坏性变更——但界面是从零长出来的，按语义化版本进次版本号。

### Added

- **本地控制台**（`npm run console` / `start\\console.cmd`，默认 `http://127.0.0.1:3777`）：宿主进程（端口 / PID / 内存 / 登录链接）、运行时（DSH 版本 / Node / launcher 是否已打补丁）、Profile（类别 / 插件数 / 依赖数 / 插件名）、会话库（会话数 / 工作区数 / 占用 / 最近活动）、常驻（开机自启）、实时日志（最近 1500 行，SSE 推送）。
- 启停 / 重启按钮，「打开」「复制」登录链接，开机自启开关（计划任务 `DSH-Web-Host`）。
- `app/collect.mjs`（只读采集）、`app/actions.mjs`（`HostManager`：spawn、`taskkill /T /F` 整棵进程树、日志 ring buffer）、`app/server.mjs`（零依赖 HTTP + SSE）、`app/ui/*`（深色玻璃拟态面板，跟随系统浅色）。
- 测试 17 个：采集层 8 + HTTP 层 9（伪造 `Host` 头必须 403、坏 JSON 400、SSE 首帧、自启三态契约）。

### 诚实性约束

- 宿主停了就清空登录链接（token 随进程失效，绝不展示死链）；`url.txt` 超过 2 小时在链接下方提示「可能已失效」。
- 自启状态三态：`检查中…` / `不支持` / `已开启·未开启`——后端还在查时不许说成「未开启」。
- 「已运行」不知道就写「未知（不是本控制台启动的）」，不编造秒数。
- 控制台只监听 `127.0.0.1`，非本机 `Host` 头一律 403；停外部进程必须 PID 匹配，否则 400 `PID_MISMATCH`。

### Changed

- `package.json` 增加 `console` / `test` 脚本，`check` 覆盖 `app/*.mjs`。
- README 新增「本地控制台」章节与控制台截图（`docs/console.png`）。


## [1.0.1] — 2026-11-27

- 仓库迁到 @xiaobu573040026（原名 sgy666），LICENSE / README / package.json 里的链接与 clone 地址全部更新；本版不改启动逻辑

## [1.0.0] — 2026-11-28

首个正式版：把仓库从"能跑的一次性脚本"整理成"可以持续发布的产品"。

### Added

- `package.json`：版本号、仓库地址、`engines.node >= 20`、`npm run check` / `npm run release`。
- `scripts/release.mjs`：一键发布——校验语法 → 写版本 → 记 CHANGELOG → 打 zip → 提交 → 打标 → 推送（含重试）→ 建 Release 并上传 zip → 推 `release/<版本>` 快照分支。
- `docs/RELEASE.md`：版本规则、发布清单、常见故障对照表。
- README「适配范围」章节：宿主应用、实测版本、依赖的宿主函数名、平台与 Node 要求。
- `.gitignore` 增加 `releases/`。

### Changed

- 打包默认排除 `vendor/`（约 750 MB 的 Electron 运行时，由 `scripts/bootstrap.ps1` 现场安装）、`url.txt`、`cookie.txt`、`*.log`。

### Notes

- 本版**不改启动逻辑**：`scripts/patch-cli.mjs` 与 `start/*` 与 1.0.0 之前行为一致，只是补上了版本与发布链路。
