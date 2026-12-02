@echo off
chcp 65001 >nul
title Servidor Local — Sistema de Senhas da Loja
cd /d "%~dp0"

:: Localiza Node via fnm caso ainda nao esteja no PATH global
where node >nul 2>nul
if %errorlevel% neq 0 (
  for /f "delims=" %%F in ('dir /b /s "%LOCALAPPDATA%\Microsoft\WinGet\Packages\fnm.exe" 2^>nul') do set "FNM_EXE=%%F"
  if defined FNM_EXE (
    for /f "tokens=*" %%E in ('"%FNM_EXE%" env --use-on-cd --shell cmd') do %%E
  )
)

if not exist "dist\index.html" (
  echo Compilando interface para alta performance...
  call npm.cmd run build
)

echo Iniciando Sistema de Chamada da Loja na porta 3000...
start "" http://localhost:3000
call npm.cmd start
pause
