# 首次准备：把官方 dsh CLI 装进本项目 vendor/ 并打好放行补丁
#
# 用法（在项目根目录）：
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\bootstrap.ps1
#   powershell ... -File scripts\bootstrap.ps1 -Registry https://registry.npmjs.org
#
# 说明：官方包解包后约 750 MB，首次安装比较久（npm 会拉全量依赖）。
# 国内建议用默认的 npmmirror；如果镜像缺该版本，会自动回落到官方源。

param(
  [string]$DshVersion = '0.2.2-rc.5',
  [string]$Registry = 'https://registry.npmmirror.com'
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$vendor = Join-Path $root 'vendor'

Write-Host "== DeepSeekRuntime 浏览器模式 :: 首次准备 ==" -ForegroundColor Cyan
Write-Host "dsh 版本 : $DshVersion"
Write-Host "registry : $Registry"
Write-Host "vendor   : $vendor"
Write-Host ''

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) { throw '找不到 node，请先安装 Node.js 20 或更高版本。' }
$major = [int]((& node -p 'process.versions.node.split(".")[0]'))
if ($major -lt 20) { throw "Node.js 版本过低：$(& node -v)，需要 20+" }
Write-Host "node $(& node -v) / npm $(& npm -v)" -ForegroundColor DarkGray

New-Item -ItemType Directory -Force -Path $vendor | Out-Null
$pkg = Join-Path $vendor 'package.json'
@{
  name         = 'dsh-web-host-vendor'
  private      = $true
  dependencies = @{ '@deepseek-ai/dsh' = $DshVersion }
} | ConvertTo-Json -Depth 4 | Set-Content -Path $pkg -Encoding UTF8

Push-Location $vendor
try {
  Write-Host "`n[1/2] 安装 @deepseek-ai/dsh@$DshVersion ……" -ForegroundColor Cyan
  & npm install --omit=dev --no-audit --no-fund --registry $Registry
  if ($LASTEXITCODE -ne 0) {
    Write-Host '镜像失败，回落到官方源重试……' -ForegroundColor Yellow
    & npm install --omit=dev --no-audit --no-fund --registry https://registry.npmjs.org
    if ($LASTEXITCODE -ne 0) { throw 'npm install 失败，请检查网络。' }
  }
} finally {
  Pop-Location
}

$dshDir = Join-Path $vendor 'node_modules\@deepseek-ai\dsh'
if (-not (Test-Path (Join-Path $dshDir 'lib'))) { throw "安装结果异常：找不到 $dshDir\lib" }

Write-Host "`n[2/2] 给 launcher 打放行补丁 ……" -ForegroundColor Cyan
& node (Join-Path $root 'scripts\patch-cli.mjs') $dshDir
if ($LASTEXITCODE -ne 0) { throw '打补丁失败，见上面的输出。' }

Write-Host "`n准备完成。现在：`n  - 完全退出桌面版（任务栏里也要退）`n  - 双击 start\dsh-web.cmd`n" -ForegroundColor Green
