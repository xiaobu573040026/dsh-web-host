# 归档说明 · dsh-web-host

| 项目 | 内容 |
| --- | --- |
| 项目 | `dsh-web-host` · DSH 浏览器模式启动器（复用 desktop profile，不装 Electron） |
| 状态 | 🔒 **已归档（Archived）· 停止维护** |
| 归档日期 | **2026-12-14**（Asia/Shanghai） |
| 最后版本 | **v2.0.0** |
| 仓库状态 | 只读：不能 push、不能开 issue / PR、不能发 Release；仍可 clone / fork |
| 许可 | MIT（不变） |
| 适配宿主 | 当时实测 DSH 0.2.2-rc.5（Windows 10/11 + Node.js ≥20）；不承诺任何其它版本 |

## 为什么归档

1. **实现方式是给官方 CLI 打补丁。** 这个项目不改宿主、不改 profile，而是用 `scripts/patch-cli.mjs`
   在官方 launcher 上补一个环境变量开关，然后直接把 `desktop` profile 搬到浏览器里。
   好处是零迁移，代价是**每次 DSH rc 升级都要重打补丁并重新回归**。
2. **作者不再需要这条旁路。** 后来直接用桌面版与官方 web 入口，headless 浏览器模式没有真实使用场景了。
3. **继续挂着会给使用者错误预期。** 一个「看起来还在维护」的启动器，在宿主升级后最容易静默失效 ——
   补丁没命中、端口变了、实验开关不生效，用户看到的往往只是一行不起作用的 URL。
4. **作者主动停止维护。** 不是被平台下架、不是安全漏洞、不是侵权。归档日期即停止维护日期。

## 本机卸载记录（2026-12-14）

作者本机上的这一套已按下列步骤卸载，可作为你自己清理时的参考：

| 步骤 | 结果 |
| --- | --- |
| 宿主进程 | 无 `node app/server.mjs` 在跑；3081（宿主）与 3777（本地面板）均无监听 |
| 开机自启 | 未注册任何 `DSH-Web-Host` 计划任务 / 启动项（已核对计划任务、Startup 文件夹、HKCU Run） |
| 会话令牌 | `url.txt`（含 `?token=...` 登录链接）已删除 |
| 运行日志 | `.state/host.log` 已删除 |
| 启动入口 | `start/`（`dsh-web.cmd` / `dsh-web.ps1` / `console.cmd` / `console.ps1` / `headless.overlay.yml`）已移入 `_uninstalled/start/`，不再有一键启动入口 |
| 源码 | 保留在本地（只读参考），同时由本仓库归档保存 |

## 失效形态：它坏了会怎么表现

- launcher 补丁没命中 → 官方 CLI 按原样启动，你拿到的是**官方 web profile**，不是你的 desktop profile；
  症状是「插件全没了、历史会话看不见」，很容易被误认为插件坏了。
- 宿主改了端口 / 鉴权 → 面板里的登录链接打不开，但进程本身可能还在跑。
- 端口被占（3081）→ 启动失败但旧进程仍占着端口，表现为「改了配置没反应」。

## 还想用这套方案怎么办

```bash
git clone https://github.com/xiaobu573040026/dsh-web-host.git
cd dsh-web-host
npm run check        # 语法自检
npm test             # 自带测试
npm run console      # 起本地面板（127.0.0.1:3777）
```

先确认 `scripts/patch-cli.mjs` 与当前宿主 launcher 的锚点还匹配，再谈能不能用。
归档版本**不会**为任何新宿主版本修这个问题。

## 如何撤回归档

仓库所有者可在 GitHub → Settings → 页面底部 Danger Zone → Unarchive this repository 恢复为可写。
归档是 GitHub 官方机制，可逆，不删除任何数据。
