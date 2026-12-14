@echo off
rem One-click VALOPRAC desktop build: see docs\unreal\WINDOWS_INSTALLER.md
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0build-unreal-windows.ps1" %*
if errorlevel 1 (
  echo.
  echo Build failed. Read the message above, then see docs\unreal\WINDOWS_INSTALLER.md
)
pause
