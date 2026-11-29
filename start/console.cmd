@echo off
chcp 65001 >nul
setlocal
rem 启动本地控制台：状态面板 + 一键启停 + 实时日志
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0console.ps1" %*
if errorlevel 1 pause
