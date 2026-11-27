# 发布流程

> 目标：任何人（包括 AI）照这份文档操作，都能复现一次完整发布，不用回忆上下文。

## 版本规则

| 变更类型 | 版本位 | 例子 |
|---|---|---|
| 宿主大版本不兼容（DSH 改了启动器结构、`rejectElectronProfile` 守卫换了写法） | 主版本 | 1.0.0 → 2.0.0 |
| 新功能（新的启动选项、新脚本） | 次版本 | 1.0.0 → 1.1.0 |
| 修 bug、改文档、调默认值 | 修订号 | 1.0.0 → 1.0.1 |

## 发布前 30 秒自检

1. `npm run check` —— 两个 `.mjs` 语法检查
2. 手测：`start\dsh-web.cmd` 能起、浏览器能打开、关掉窗口后进程真的退出
3. `git status` 干净、在 `main` 上、已 `git pull`
4. `git ls-files vendor` 应为空（750 MB 运行时绝不能进仓库）

## 一键发布

```cmd
node scripts/release.mjs --bump patch --notes "修复 XX"
node scripts/release.mjs --version 1.1.0 --notes "新增 XX"
node scripts/release.mjs --bump patch --notes "..." --dry-run   :: 只看会做什么，不改文件
node scripts/release.mjs --bump patch --notes "..." --no-push   :: 只本地提交打包
```

脚本做的事（顺序固定，别改）：

1. `node --check` 全部入口
2. 改 `package.json` 的 `version`
3. `CHANGELOG.md` 插入 `## [x.y.z] — 日期`
4. 打 `releases/dsh-web-host-vx.y.z.zip`
   （排除 `.git` / `vendor` / `node_modules` / `releases` / `url.txt` / `cookie.txt` / `*.log`）
5. `git commit -m "chore(release): vx.y.z"`
6. `git tag -a vx.y.z`
7. `git push` main + tag（`http.version=HTTP/1.1`，最多 5 次重试）
8. 建 GitHub Release 并上传 zip 资产
9. 推 `release/x.y.z` 快照分支（以后想回到这个版本，直接 `git checkout release/x.y.z`）

## 凭据

脚本通过本机 Git Credential Manager（GCM）拿 token 调 GitHub REST API；
token 只在内存里用，不打印、不落盘。若推送弹登录窗，先在终端 `git push` 一次让 GCM 记住。

## 手动兜底（脚本挂了）

```powershell
git add -A
git commit -m "chore(release): v1.0.1"
git tag -a v1.0.1 -m "dsh-web-host v1.0.1"
git push origin main
git push origin v1.0.1
# 然后网页 → Releases → Draft a new release → 选 tag → 上传 releases\*.zip
```

## 已知故障

| 现象 | 原因 | 处理 |
|---|---|---|
| `schannel: server closed abruptly` / `OpenSSL ... unexpected eof` | 到 GitHub 的网络抖动 | 重跑；脚本已自带 5 次重试 |
| `tag already exists` | 该版本打过标 | 不要 `git tag -f`；改版本号重发，或本地 `git tag -d` 后重打（仅未推送时） |
| Release 里的 zip 是 0 字节 | 上传被中断 | 删掉该 asset 重传，或删整个 Release 重跑脚本 |
| 中文变成 `?` | 用 PowerShell 的 `>` / `Get-Content` 写文件（GBK） | 改文件一律用 UTF-8 工具 |
| zip 几百 MB | `--exclude=vendor` 被改坏 | 检查打包参数 |

## 发版后

- 刷新仓库首页，确认 Release 与 tag 都在
- README / 小红书文案里的下载链接用 `.../releases/latest`
- 记一条到 `work/refs/TIMELINE.md`（本地工作区，不随仓库发布）
