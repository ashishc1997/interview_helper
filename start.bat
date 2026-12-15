@echo off
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo Creating Python virtual environment...
  python -m venv .venv || goto :err
  ".venv\Scripts\pip" install -r backend\requirements.txt || goto :err
)
if not exist ".env" copy ".env.example" ".env" >nul
".venv\Scripts\python" run.py %*
goto :eof
:err
echo Setup failed.
pause
