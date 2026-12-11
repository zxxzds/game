@echo off
chcp 65001 >nul 2>&1
title Xeno Tactic

cd /d "%~dp0"

set NODE_EXE="%~dp0node\node.exe"
set SERVER_JS="%~dp0server.js"

echo.
echo  ============================================
echo   XENO TACTIC
echo  ============================================
echo.

:: --- Environment detection ---
if exist %NODE_EXE% (
    echo   [OK] Using bundled Node.js: %NODE_EXE%
    goto :run
)

:: Fallback: check system PATH
where node >nul 2>&1
if %errorlevel% equ 0 (
    for /f "tokens=*" %%i in ('where node') do set NODE_EXE=%%i
    echo   [OK] Using system Node.js: %NODE_EXE%
    goto :run
)

:: Not found: offer to download
echo   [!!] Node.js not found.
echo.
echo        Option 1: Install Node.js from https://nodejs.org
echo        Option 2: Place node.exe in "%~dp0node\" folder
echo.
echo        Downloading portable Node.js now...
echo.

:: Download portable node.exe
set NODE_DIR="%~dp0node"
if not exist %NODE_DIR% mkdir %NODE_DIR%

:: Try npm mirror first (faster in China), then official
powershell -Command "& { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; try { Invoke-WebRequest -Uri 'https://registry.npmmirror.com/-/binary/node/v22.16.0/win-x64/node.exe' -OutFile '%~dp0node\node.exe' -UseBasicParsing } catch { Invoke-WebRequest -Uri 'https://nodejs.org/dist/v22.16.0/win-x64/node.exe' -OutFile '%~dp0node\node.exe' -UseBasicParsing } }"

if exist %NODE_EXE% (
    echo   [OK] Downloaded Node.js to %NODE_DIR%\node.exe
    goto :run
) else (
    echo   [XX] Download failed. Please install Node.js manually.
    pause
    exit /b 1
)

:run
:: --- Firewall: allow port 8099 for LAN access (one-time prompt) ---
netsh advfirewall firewall show rule name="Xeno Tactic" >nul 2>&1
if %errorlevel% neq 0 (
    echo   [i] Adding firewall rule for LAN access...
    netsh advfirewall firewall add rule name="Xeno Tactic" dir=in action=allow protocol=TCP localport=8099 >nul 2>&1
)

:: Get LAN IP for display
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /i "IPv4"') do (
    for /f "tokens=1" %%b in ("%%a") do set LAN_IP=%%b
)

echo.
echo   Hub    : http://127.0.0.1:8099/
if defined LAN_IP echo   LAN    : http://%LAN_IP%:8099/
echo.
echo   Opening version-select hub...
start "" http://127.0.0.1:8099/
echo.

%NODE_EXE% %SERVER_JS% 8099

pause