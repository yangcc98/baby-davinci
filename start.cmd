@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
set "PYTHONUTF8=1"
if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" -B start.py
  goto :done
)
for %%V in (3.12 3.11 3.13 3.10) do (
  py -%%V -V >nul 2>&1
  if not errorlevel 1 (
    py -%%V -B start.py
    goto :done
  )
)
python -V >nul 2>&1
if errorlevel 1 (
  echo Please install Python 3.12 ^(64-bit^) from https://www.python.org/downloads/ and enable PATH.
  pause
  exit /b 1
)
python -B start.py
:done
if errorlevel 1 pause
endlocal
