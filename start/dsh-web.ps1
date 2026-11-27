# 启动「浏览器模式的 DeepSeekRuntime」——用你桌面版那套 profile，不启动 Electron
#
# 常用：
#   powershell -NoProfile -ExecutionPolicy Bypass -File start\dsh-web.ps1
#   powershell ... -File start\dsh-web.ps1 -Port 3081 -Root "D:\work"
#
# 关闭：回到这个窗口按 Ctrl+C。窗口关掉服务就停。
# 启动后登录链接会自动写进项目根目录的 url.txt。

param(
  [int]$Port = 3081,
  [string]$Root = (Join-Path $env:USERPROFILE 'Desktop'),
  [switch]$NoOverlay,
  [switch]$AllowDuplicate
)

$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $PSScriptRoot
$bin = Join-Path $here 'vendor\node_modules\@deepseek-ai\dsh\lib\bin.js'
$urlFile = Join-Path $here 'url.txt'

if (-not (Test-Path $bin)) {
  Write-Host '还没准备运行环境。先执行：' -ForegroundColor Yellow
  Write-Host '  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\bootstrap.ps1' -ForegroundColor Yellow
  exit 1
}
if (-not (Test-Path $Root)) {
  Write-Host "工作区根目录不存在：$Root" -ForegroundColor Red
  exit 1
}

# ---- 单实例：同一 profile 起两个 hub 会让 hook / 定时任务跑两份 ----
if (-not $AllowDuplicate) {
  $existing = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($existing) {
    Write-Host ''
    Write-Host "  端口 $Port 已经有人在监听（pid $($existing.OwningProcess)）——实例已经在跑了。" -ForegroundColor Yellow
    if (Test-Path $urlFile) {
      $u = ([System.IO.File]::ReadAllText($urlFile, [System.Text.UTF8Encoding]::new($false))).Trim()
      if ($u) {
        Write-Host '  直接用这个链接登录：' -ForegroundColor Yellow
        Write-Host "    $u" -ForegroundColor White
        Write-Host '  （桌面版 Chrome/Edge 里点开即可；token 每次重启才会变）' -ForegroundColor DarkGray
      }
    }
    Write-Host "  想重启：Stop-Process -Id $($existing.OwningProcess)，或加 -AllowDuplicate 强行再起一份。" -ForegroundColor DarkGray
    exit 0
  }

  # ---- 桌面版是另一个 hub，不是同一套运行时 ----
  $desk = Get-NetTCPConnection -LocalPort 56266 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($desk) {
    Write-Host ''
    Write-Host '  注意：桌面版正在运行（127.0.0.1:56266）。' -ForegroundColor Yellow
    Write-Host '  会话文件是共用的，但运行中的任务不互通——两个进程是两套运行时。' -ForegroundColor Yellow
    Write-Host '  不想让插件 hook / 定时任务跑两份的话，先关掉桌面版（或只当它是备用）。' -ForegroundColor DarkGray
  }
}

# 让官方 launcher 放行 --profile desktop（见 scripts/patch-cli.mjs）
$env:DSH_ALLOW_RESERVED_PROFILE = '1'

# workspaceRoot = process.cwd()，所以先切到这里
Set-Location $Root

$cliArgs = @($bin, '--profile', 'desktop')
if (-not $NoOverlay) {
  $overlay = Join-Path $here 'start\headless.overlay.yml'
  if (Test-Path $overlay) { $cliArgs += @('--patch', $overlay) }
}
$cliArgs += @('--port', $Port, '--no-open')

Write-Host ''
Write-Host '  DeepSeekRuntime · 浏览器模式' -ForegroundColor Cyan
Write-Host "  profile      : desktop（与桌面版同一套插件与配置）" -ForegroundColor DarkGray
Write-Host "  工作区根目录 : $Root" -ForegroundColor DarkGray
Write-Host "  端口         : $Port" -ForegroundColor DarkGray
Write-Host '  等下面出现 dsh web: http://127.0.0.1:...?token=... ，在浏览器打开它（也会写进 url.txt）' -ForegroundColor DarkGray
Write-Host '  提示：任务只属于当前进程，想随时看进度就让这一份常驻' -ForegroundColor Yellow
Write-Host ''

# 转发行日志，同时把登录链接落盘，省得回头翻窗口
& node @cliArgs 2>&1 | ForEach-Object {
  $line = [string]$_
  Write-Host $line
  if ($line -match 'dsh web:\s*(http://\S+)') {
    try {
      [System.IO.File]::WriteAllText($urlFile, $matches[1] + "`n", [System.Text.UTF8Encoding]::new($false))
    } catch {}
  }
}
