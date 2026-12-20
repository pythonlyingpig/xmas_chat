@echo off
setlocal enabledelayedexpansion

REM ============================================================================
REM Christmas chat challenge launcher (Windows) - runs preflight checks, then production.
REM Reports what's wrong and how to fix it before trying to start the app.
REM ============================================================================

set "PROBLEMS=0"
set "ROOT=%~dp0"
if "%PORT%"=="" set "PORT=8787"
if "%APP_URL%"=="" set "APP_URL=http://127.0.0.1:%PORT%"

REM Prefer the self-contained toolchain from install.ps1, if present, over any
REM system Node/pnpm - so a vendored install "just runs".
if exist "%ROOT%.runtime\node\node.exe" (
  set "PATH=%ROOT%.runtime\node;%PATH%"
  set "COREPACK_HOME=%ROOT%.runtime\corepack"
)

echo.
echo ====================================================
echo   Christmas Chat Challenge - preflight checks
echo ====================================================
echo.

REM --- Node.js ----------------------------------------------------------------
where node >nul 2>&1
if errorlevel 1 (
  echo [X] Node.js is not installed or not on PATH.
  echo     Fix: double-click install.bat ^(it downloads Node into this folder^).
  set /a PROBLEMS+=1
) else (
  for /f "tokens=*" %%v in ('node -v') do set "NODE_VER=%%v"
  REM Strip leading "v" then take the major version number.
  set "NODE_NUM=!NODE_VER:v=!"
  for /f "tokens=1 delims=." %%m in ("!NODE_NUM!") do set "NODE_MAJOR=%%m"
  if !NODE_MAJOR! LSS 24 (
    echo [X] Node.js !NODE_VER! is too old ^(need ^>=24 for node:sqlite^).
    echo     Fix: install Node 24+ from https://nodejs.org/ ^(LTS recommended^).
    set /a PROBLEMS+=1
  ) else (
    echo [OK] Node.js !NODE_VER!
  )
)

REM --- pnpm -------------------------------------------------------------------
where pnpm >nul 2>&1
if errorlevel 1 (
  echo [X] pnpm is not installed or not on PATH.
  echo     Fix: double-click install.bat ^(it sets up pnpm inside this folder^).
  set /a PROBLEMS+=1
) else (
  for /f "tokens=*" %%v in ('pnpm -v') do set "PNPM_VER=%%v"
  echo [OK] pnpm !PNPM_VER!
)

REM --- Dependencies installed & in sync with the lockfile ---------------------
call :checkdeps

REM --- Workspace esbuild build approval --------------------------------------
findstr /c:"esbuild: true" "%ROOT%pnpm-workspace.yaml" >nul 2>&1
if errorlevel 1 (
  echo [^^!] pnpm-workspace.yaml is missing 'allowBuilds: esbuild: true'.
  echo     Without it esbuild's postinstall is blocked and tsx/vite may not run.
) else (
  echo [OK] esbuild build approved in pnpm-workspace.yaml
)

REM --- .env (optional) --------------------------------------------------------
if not exist "%ROOT%.env" (
  echo [^^!] No .env file ^(optional^). Defaults, or whatever was entered in settings, will be used.
  echo     LLM features need a provider - copy .env.example to .env and set LLM_BASE_URL/LLM_MODEL.
  echo     Or just start and fill it in on the Settings page in the browser.
) else (
  echo [OK] .env present
)

REM --- Port availability -------------------------------------------------------
call :checkport %PORT% app

echo.
if !PROBLEMS! GTR 0 (
  echo ====================================================
  echo   !PROBLEMS! blocking problem^(s^) found. Fix the [X] items above, then re-run.
  echo ====================================================
  echo.
  pause
  exit /b 1
)

echo ====================================================
echo   All checks passed. Building production assets...
echo ====================================================
echo.

call pnpm run build:app
if errorlevel 1 (
  echo.
  echo ====================================================
  echo   Production build failed. Fix the errors above, then re-run.
  echo ====================================================
  echo.
  pause
  exit /b 1
)

echo.
echo ====================================================
echo   Starting... open this in your browser: %APP_URL%
echo   ^(close this window or press Ctrl+C to quit^)
echo ====================================================
echo.

call :openbrowser
REM NO `endlocal` here (or anywhere before a pnpm call): it would restore the
REM ORIGINAL environment, dropping the self-contained .runtime\node PATH entry
REM and COREPACK_HOME set above - on a PC with no system Node/pnpm, that made
REM this final `pnpm start` fail with "pnpm is not recognized" after every
REM preflight check had passed. cmd ends the setlocal scope automatically when
REM the script exits, so explicit endlocal is never needed in this file.
pnpm start
exit /b %errorlevel%

REM ---------------------------------------------------------------------------
:checkdeps
REM Verify node_modules exists and matches the current lockfile; auto-sync if not.
REM pnpm stores a copy of the lockfile it installed from at
REM node_modules\.pnpm\lock.yaml. If it no longer matches pnpm-lock.yaml (e.g.
REM after a git pull bumped a dependency), the install is stale - reconcile it.
if not exist "%ROOT%node_modules" (
  echo [X] Dependencies are not installed ^(no node_modules^).
  echo     Fix: double-click install.bat   ^(or: pnpm install^)
  set /a PROBLEMS+=1
  goto :eof
)
set "DEPS_SYNCED=1"
if not exist "%ROOT%node_modules\.pnpm\lock.yaml" (
  set "DEPS_SYNCED=0"
) else (
  fc /b "%ROOT%pnpm-lock.yaml" "%ROOT%node_modules\.pnpm\lock.yaml" >nul 2>&1
  if errorlevel 1 set "DEPS_SYNCED=0"
)
if "%DEPS_SYNCED%"=="1" (
  echo [OK] node_modules present and in sync with the lockfile
  goto :eof
)
echo [^^!] Dependencies are out of date ^(pnpm-lock.yaml changed since the last install^).
if /I "%NO_AUTO_INSTALL%"=="1" (
  echo [X] Auto-sync is disabled ^(NO_AUTO_INSTALL=1^).
  echo     Fix: pnpm install   ^(then re-run run.bat^)
  set /a PROBLEMS+=1
  goto :eof
)
where pnpm >nul 2>&1
if errorlevel 1 (
  echo [X] Cannot auto-sync because pnpm is not on PATH.
  echo     Fix: install pnpm, then run install.ps1 ^(or pnpm install^).
  set /a PROBLEMS+=1
  goto :eof
)
echo     Syncing dependencies ^(pnpm install^)...
call pnpm install
if errorlevel 1 (
  echo [X] Automatic 'pnpm install' failed ^(offline? see errors above^).
  echo     Fix: run install.ps1, or 'pnpm install' manually, then re-run.
  set /a PROBLEMS+=1
  goto :eof
)
echo [OK] Dependencies synced to the current lockfile
goto :eof

REM ---------------------------------------------------------------------------
:openbrowser
REM Best-effort browser open. Set NO_BROWSER=1 to skip.
if /I "%NO_BROWSER%"=="1" (
  echo   Browser auto-open disabled ^(NO_BROWSER=%NO_BROWSER%^).
  goto :eof
)
if /I "%NO_BROWSER%"=="true" (
  echo   Browser auto-open disabled ^(NO_BROWSER=%NO_BROWSER%^).
  goto :eof
)

where powershell.exe >nul 2>&1
if errorlevel 1 (
  echo   Open %APP_URL% in your browser when the app is ready.
  goto :eof
)

echo   Browser will open when the web app is ready ^(set NO_BROWSER=1 to skip^).
set "HEARTMORROW_OPEN_URL=%APP_URL%"
REM No -WindowStyle Hidden here: with "start /b" the helper shares THIS console,
REM so hiding its window hides the window the server runs in (it looks like the
REM terminal closed, and the player is left with no way to stop the server).
start "" /b powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$u=$env:HEARTMORROW_OPEN_URL; $ok=$false; for($i=0; $i -lt 60; $i++){ try { $r=Invoke-WebRequest -UseBasicParsing -Uri $u -TimeoutSec 1; if($r.StatusCode -ge 200){ $ok=$true; break } } catch {}; Start-Sleep -Seconds 1 }; if($ok){ Start-Process $u }" <nul >nul 2>nul
goto :eof

REM ---------------------------------------------------------------------------
:checkport
REM %1 = port, %2 = label. Warns (does not block) if the port is in use.
netstat -ano | findstr /r /c:":%~1 .*LISTENING" >nul 2>&1
if errorlevel 1 (
  echo [OK] Port %~1 ^(%~2^) is free
) else (
  echo [^^!] Port %~1 ^(%~2^) is already in use.
  echo     Fix: stop the other process, or find it with:  netstat -ano ^| findstr :%~1
)
goto :eof
