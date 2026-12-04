@echo off
title Ensayos Especiales (SIGEG) - Iniciar Local (localhost)
color 0B

echo =======================================================================
echo         ENSAYOS ESPECIALES (SIGEG) - INICIAR SERVIDORES LOCALES
echo =======================================================================
echo.
echo Este script realizara las siguientes tareas de forma automatica:
echo   1. Verificara dependencias del sistema (Node.js y Python).
echo   2. Instalara las dependencias si no existen (venv, npm install).
echo   3. Iniciara el Backend (FastAPI) y el Frontend (React + Vite).
echo   4. Abrira tu navegador de forma automatica en localhost.
echo.
echo Al cerrar esta ventana o presionar ENTER, se detendran los servidores
echo de manera limpia.
echo =======================================================================
echo.

:: 1. Verificar dependencias
echo [1/3] Verificando instalacion de herramientas en el sistema...
where python >nul 2>nul
if %errorlevel% neq 0 (
    color 0C
    echo ERROR: Python no esta instalado o no fue agregado al PATH.
    pause
    exit /b
)
where node >nul 2>nul
if %errorlevel% neq 0 (
    color 0C
    echo ERROR: Node.js no esta instalado o no fue agregado al PATH.
    pause
    exit /b
)
echo OK: Herramientas listas.
echo.

:: 2. Configurar backend y frontend si no tienen dependencias
echo [2/3] Comprobando dependencias de servidores...
cd backend
if not exist venv (
    echo Creando entorno virtual de Python [venv]...
    python -m venv venv
)
call venv\Scripts\activate.bat
echo Instalando dependencias de Python (requirements.txt)...
pip install -r requirements.txt >nul 2>&1
cd ..

cd frontend
if not exist node_modules (
    echo Instalando modulos de Node.js [esto puede tardar]...
    call npm.cmd install >nul 2>&1
)
cd ..
echo OK: Dependencias instaladas y listas.
echo.

:: 3. Asegurar JWT_SECRET_KEY en backend\.env sin sobrescribir configuracion existente
set "PY_CMD=python"
if exist backend\venv\Scripts\python.exe set "PY_CMD=backend\venv\Scripts\python.exe"
%PY_CMD% -c "import pathlib, secrets; p = pathlib.Path('backend/.env'); lines = p.read_text(encoding='utf-8').splitlines() if p.exists() else []; has_key = any(l.strip().startswith('JWT_SECRET_KEY=') and l.split('=', 1)[1].strip().strip('\"' + chr(39)) for l in lines if not l.strip().startswith('#')); p.write_text('\n'.join([l for l in lines if not l.strip().startswith('JWT_SECRET_KEY=')] + ['JWT_SECRET_KEY=' + secrets.token_urlsafe(48)]) + '\n', encoding='utf-8') if not has_key else None"

:: 4. Liberar puertos 5175 y 8002 si estuvieran en uso
echo [3/3] Liberando puertos 5175 y 8002 e iniciando servidores...
for /f "tokens=5" %%a in ('netstat -aon ^| findstr :5175 ^| findstr LISTENING') do taskkill /f /pid %%a >nul 2>&1
for /f "tokens=5" %%a in ('netstat -aon ^| findstr :8002 ^| findstr LISTENING') do taskkill /f /pid %%a >nul 2>&1

:: Iniciar Backend
start "Ensayos Especiales (SIGEG) - Backend (FastAPI)" cmd /k "cd backend && call venv\Scripts\activate.bat && python run.py"

:: Iniciar Frontend
start "Ensayos Especiales (SIGEG) - Frontend (React + Vite)" cmd /k "cd frontend && npm run dev"

echo.
echo =======================================================================
echo ¡Servidores locales iniciados correctamente!
echo.
echo Backend:  http://127.0.0.1:8002
echo Frontend: http://localhost:5175
echo =======================================================================
echo.
echo Presiona ENTER en esta ventana para apagar los servidores...
echo.

:: Esperar 3 segundos y abrir navegador
timeout /t 3 /nobreak >nul 2>&1
start http://localhost:5175

pause >nul

:: Apagar los servidores al presionar ENTER
echo Apagando servidores...
for /f "tokens=5" %%a in ('netstat -aon ^| findstr :5175 ^| findstr LISTENING') do taskkill /f /pid %%a >nul 2>&1
for /f "tokens=5" %%a in ('netstat -aon ^| findstr :8002 ^| findstr LISTENING') do taskkill /f /pid %%a >nul 2>&1

echo Todo limpio. ¡Hasta luego!
