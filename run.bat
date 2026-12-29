@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0" || exit /b 1
set "EXE=%~dp0dist\玄符镇妖录\玄符镇妖录.exe"
if exist "%EXE%" (
    start "" "%EXE%" %*
    if errorlevel 1 exit /b 1
    exit /b 0
)
set "PYEXE=%RUNE_PYTHON%"
if not defined PYEXE if defined VIRTUAL_ENV set "PYEXE=%VIRTUAL_ENV%\Scripts\python.exe"
if not defined PYEXE if defined CONDA_PREFIX set "PYEXE=%CONDA_PREFIX%\python.exe"
if not defined PYEXE if exist "%USERPROFILE%\miniconda3\envs\rune_game\python.exe" set "PYEXE=%USERPROFILE%\miniconda3\envs\rune_game\python.exe"
if not defined PYEXE set "PYEXE=python.exe"
"%PYEXE%" "%~dp0mountains.py" %*
if errorlevel 1 (
    echo 启动失败。请先按 README 安装依赖，或将 RUNE_PYTHON 指向所用环境的 python.exe。
    pause
    exit /b 1
)
