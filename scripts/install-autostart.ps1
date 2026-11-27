# 把「浏览器模式的 DeepSeekRuntime」注册成登录自启的计划任务
#
# 安装：
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\install-autostart.ps1
#   powershell ... -File scripts\install-autostart.ps1 -Port 3090 -Root "D:\work"
#
# 卸载：
#   powershell ... -File scripts\install-autostart.ps1 -Uninstall
#
# 做了什么：
#   - 计划任务 DSH-Web-Host，触发器 = 当前用户登录时
#   - 隐藏窗口跑 start\dsh-web.ps1，失败自动重试 3 次（间隔 1 分钟）
#   - MultipleInstances=IgnoreNew，从任务这一侧也保证不会起两个 hub

param(
  [int]$Port = 3081,
  [string]$Root = (Join-Path $env:USERPROFILE 'Desktop'),
  [string]$TaskName = 'DSH-Web-Host',
  [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$start = Join-Path $repo 'start\dsh-web.ps1'

if ($Uninstall) {
  $existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
  if ($existing) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
    Write-Host "已移除计划任务：$TaskName" -ForegroundColor Green
  } else {
    Write-Host "没有找到计划任务：$TaskName（无需移除）" -ForegroundColor Yellow
  }
  Write-Host '注意：这只会取消自启，正在跑的那个 node 进程不受影响。' -ForegroundColor DarkGray
  exit 0
}

if (-not (Test-Path $start)) { throw "找不到启动脚本：$start" }
if (-not (Test-Path $Root)) { throw "工作区根目录不存在：$Root" }
$bin = Join-Path $repo 'vendor\node_modules\@deepseek-ai\dsh\lib\bin.js'
if (-not (Test-Path $bin)) {
  Write-Host '还没准备运行环境，先跑一次：' -ForegroundColor Yellow
  Write-Host '  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\bootstrap.ps1' -ForegroundColor Yellow
  exit 1
}

$arg = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}" -Port {1} -Root "{2}"' -f $start, $Port, $Root
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arg -WorkingDirectory $repo
$trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -StartWhenAvailable `
  -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -MultipleInstances IgnoreNew `
  -RestartCount 3 `
  -RestartInterval (New-TimeSpan -Minutes 1)

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings `
  -Description 'DeepSeekRuntime 浏览器模式：登录时自动启动（start\dsh-web.ps1）' -Force | Out-Null

Write-Host ''
Write-Host "已注册计划任务：$TaskName" -ForegroundColor Green
Write-Host "  触发：登录时  端口：$Port  工作区：$Root" -ForegroundColor DarkGray
Write-Host '  现在立刻试跑一次：' -ForegroundColor DarkGray
Write-Host "    Start-ScheduledTask -TaskName $TaskName" -ForegroundColor White
Write-Host '  看状态：' -ForegroundColor DarkGray
Write-Host "    Get-ScheduledTask -TaskName $TaskName | Get-ScheduledTaskInfo" -ForegroundColor White
Write-Host '  登录链接仍然写在项目根目录的 url.txt 里。' -ForegroundColor DarkGray
