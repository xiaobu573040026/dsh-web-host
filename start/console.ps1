# 启动本地控制台（状态面板 + 一键启停）
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File start\console.ps1
#   powershell ... -File start\console.ps1 -Port 3778 -HostPort 3082
#
# 控制台只是"遥控器"：关掉它，已经在跑的宿主进程不受影响。

param(
  [int]$Port = 3777,
  [int]$HostPort = 3081,
  [string]$Root = '',
  [switch]$NoOpen
)

$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $PSScriptRoot
$server = Join-Path $here 'app\server.mjs'

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host '没找到 node。装个 Node 20+ 再来。' -ForegroundColor Red
  exit 1
}
if (-not (Test-Path $server)) {
  Write-Host "控制台文件不见了：$server" -ForegroundColor Red
  exit 1
}

if (-not $NoOpen) {
  $existing = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($existing) {
    $u = "http://127.0.0.1:$Port/"
    Write-Host ''
    Write-Host "  控制台已经在跑了：$u" -ForegroundColor Cyan
    Write-Host '  直接打开它就行（不用再起第二个）。' -ForegroundColor DarkGray
    Start-Process $u
    exit 0
  }
}

$cliArgs = @($server, '--port', $Port, '--host-port', $HostPort)
if ($Root) { $cliArgs += @('--root', $Root) }
if ($NoOpen) { $cliArgs += '--no-open' }

& node @cliArgs
