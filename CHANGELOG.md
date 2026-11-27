# Changelog

本项目遵循[语义化版本](https://semver.org/lang/zh-CN/)。
`主版本.次版本.修订号`：当前 1.x，只有"宿主大版本不兼容"才升主版本；
新增功能升次版本；修复与文档升修订号。每次发版见 [docs/RELEASE.md](docs/RELEASE.md)。

## [Unreleased]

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
