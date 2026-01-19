@echo off
REM ============================================================================
REM Event Portal - ONE-CLICK VPS Deployment Script
REM ============================================================================
REM This script automates the entire deployment process
REM Just double-click this file to deploy!
REM ============================================================================

setlocal enabledelayedexpansion

cls
echo.
echo ╔═══════════════════════════════════════════════════════════╗
echo ║  Event Portal - VPS Deployment (ONE-CLICK)               ║
echo ║  Domain: event.skillyak.com                              ║
echo ║  VPS: 72.61.169.198                                      ║
echo ╚═══════════════════════════════════════════════════════════╝
echo.

REM Configuration
set VPS_HOST=72.61.169.198
set VPS_USER=root
set APP_DIR=/opt/event-portal
set DOMAIN=event.skillyak.com

REM Check if SSH key exists for passwordless auth
if exist "%USERPROFILE%\.ssh\id_rsa" (
    echo ✓ SSH key found - using key-based authentication
) else (
    echo ℹ️  No SSH key found. For better experience, set up SSH keys:
    echo    1. Run: ssh-keygen -t rsa
    echo    2. Run: ssh-copy-id -i ~/.ssh/id_rsa.pub root@%VPS_HOST%
    echo.
    echo This will allow passwordless authentication.
    echo.
)

REM Check if required files exist
echo [1/5] Checking required files...
echo.

if not exist "docker-compose.vps.yml" (
    echo ❌ ERROR: docker-compose.vps.yml not found!
    echo Please run the script generator first
    pause
    exit /b 1
)
echo ✓ docker-compose.vps.yml found

if not exist ".env.production" (
    echo ❌ ERROR: .env.production not found!
    echo Please run the script generator first
    pause
    exit /b 1
)
echo ✓ .env.production found

if not exist "deploy-vps.sh" (
    echo ❌ ERROR: deploy-vps.sh not found!
    echo Please run the script generator first
    pause
    exit /b 1
)
echo ✓ deploy-vps.sh found

echo.
echo [2/5] Preparing deployment script...
echo.
powershell -Command "(Get-Content 'deploy-vps.sh' -Raw) -replace \"`r`n\", \"`n\" | Set-Content 'deploy-vps.sh' -NoNewline -Encoding UTF8"
if !errorlevel! neq 0 (
    echo ❌ Failed to prepare script
    pause
    exit /b 1
)
echo ✓ Script prepared

echo.
echo [3/5] Creating directory on VPS and transferring files...
echo.
echo Running: ssh %VPS_USER%@%VPS_HOST% "mkdir -p %APP_DIR%"
echo.

ssh %VPS_USER%@%VPS_HOST% "mkdir -p %APP_DIR%"
if !errorlevel! neq 0 (
    echo ❌ Failed to connect to VPS
    echo Make sure you can SSH to root@%VPS_HOST%
    pause
    exit /b 1
)
echo ✓ Directory created on VPS
echo.

echo.
echo [4/5] Transferring files to VPS...
echo.

echo Uploading: docker-compose.vps.yml
scp docker-compose.vps.yml %VPS_USER%@%VPS_HOST%:%APP_DIR%/
if !errorlevel! neq 0 (
    echo ❌ Failed to upload docker-compose.vps.yml
    pause
    exit /b 1
)
echo ✓ docker-compose.vps.yml uploaded

echo Uploading: .env.production
scp .env.production %VPS_USER%@%VPS_HOST%:%APP_DIR%/.env
if !errorlevel! neq 0 (
    echo ❌ Failed to upload .env.production
    pause
    exit /b 1
)
echo ✓ .env.production uploaded as .env

echo Uploading: deploy-vps.sh (with fixed line endings)
scp deploy-vps.sh %VPS_USER%@%VPS_HOST%:%APP_DIR%/
if !errorlevel! neq 0 (
    echo ❌ Failed to upload deploy-vps.sh
    pause
    exit /b 1
)
echo ✓ deploy-vps.sh uploaded

echo Uploading: backend directory
scp -r backend %VPS_USER%@%VPS_HOST%:%APP_DIR%/
if !errorlevel! neq 0 (
    echo ❌ Failed to upload backend directory
    pause
    exit /b 1
)
echo ✓ backend directory uploaded

echo Uploading: frontend directory
scp -r frontend %VPS_USER%@%VPS_HOST%:%APP_DIR%/
if !errorlevel! neq 0 (
    echo ❌ Failed to upload frontend directory
    pause
    exit /b 1
)
echo ✓ frontend directory uploaded

echo.
echo [5/5] Running deployment on VPS...
echo.
echo ⚠️  The deployment will now start. This may take 10-15 minutes.
echo ⚠️  Keep this window open until you see "Deployment Complete"
echo.
pause

REM Make executable and run in single SSH command (reduces password prompts)
ssh %VPS_USER%@%VPS_HOST% "cd %APP_DIR% && chmod +x deploy-vps.sh && bash deploy-vps.sh"

if !errorlevel! neq 0 (
    echo.
    echo ❌ Deployment failed!
    echo Please check the error messages above
    pause
    exit /b 1
)

cls
echo.
echo ╔═══════════════════════════════════════════════════════════╗
echo ║  ✅ DEPLOYMENT SUCCESSFUL!                               ║
echo ╚═══════════════════════════════════════════════════════════╝
echo.
echo Your application is now deployed!
echo.
echo 📋 NEXT STEP: Configure Nginx Proxy Manager
echo ════════════════════════════════════════════════════════════
echo.
echo 1. Open in your browser:
echo    https://72.61.169.198:81
echo.
echo 2. Login with your NPM credentials
echo.
echo 3. Click: Proxy Hosts → Add Proxy Host
echo.
echo 4. Fill in:
echo    Domain Names:      event.skillyak.com
echo    Forward Hostname:  event-portal-app-backend
echo    Forward Port:      3001
echo.
echo 5. Enable: Block Common Exploits, Websockets Support
echo.
echo 6. Go to SSL tab → Request New SSL Certificate
echo.
echo 7. Click Save
echo.
echo ════════════════════════════════════════════════════════════
echo.
echo 🌐 Access your application:
echo    https://event.skillyak.com
echo.
echo 👤 Login with:
echo    Email: admin@event.skillyak.com
echo    Password: (from your configuration)
echo.
echo ════════════════════════════════════════════════════════════
echo.
echo ℹ️  Detailed guide: See 00_DEPLOYMENT_NEXT_STEPS.md
echo.
pause
