@echo off
chcp 65001 >nul
setlocal
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0dsh-web.ps1" %*
echo.
echo （服务已停止，按任意键关闭窗口）
pause >nul
