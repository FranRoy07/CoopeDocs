@echo off
cd /d "%~dp0"
if exist e2e.sqlite3 del /Q e2e.sqlite3
.venv\Scripts\python.exe manage.py migrate --settings=config.settings_e2e --noinput
if errorlevel 1 exit /b 1
.venv\Scripts\python.exe manage.py runserver 127.0.0.1:8000 --noreload --settings=config.settings_e2e
