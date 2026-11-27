# 启动「浏览器模式的 DeepSeekRuntime」——用你桌面版那套 profile，不启动 Electron
#
# 常用：
#   powershell -NoProfile -ExecutionPolicy Bypass -File start\dsh-web.ps1
#   powershell ... -File start\dsh-web.ps1 -Port 3081 -Root "D:\work"
#
# 关闭：回到这个窗口按 Ctrl+C。窗口关掉服务就停。

param(
  [int]$Port = 3081,
  [string]$Root = (Join-Path $env:USERPROFILE 'Desktop'),
  [switch]$NoOverlay
)

$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $PSScriptRoot
$bin = Join-Path $here 'vendor\node_modules\@deepseek-ai\dsh\lib\bin.js'

if (-not (Test-Path $bin)) {
  Write-Host '还没准备运行环境。先执行：' -ForegroundColor Yellow
  Write-Host '  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\bootstrap.ps1' -ForegroundColor Yellow
  exit 1
}
if (-not (Test-Path $Root)) {
  Write-Host "工作区根目录不存在：$Root" -ForegroundColor Red
  exit 1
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
Write-Host '  等下面出现 dsh web: http://127.0.0.1:...?token=... ，在浏览器打开它' -ForegroundColor DarkGray
Write-Host '  提示：运行期间不要同时打开桌面版' -ForegroundColor Yellow
Write-Host ''

& node @cliArgs
