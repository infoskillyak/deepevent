# ============================================================================
# Event Portal Web Application - VPS Deployment Script (PowerShell)
# ============================================================================
# Interactive Deployment Script
# This script deploys the Event Portal to Hostinger VPS with:
# - Existing Docker setup
# - NGINX proxy already running
# - Multiple applications running
# 
# INTERACTIVE: Asks for all configuration via prompts
# ============================================================================

# ============================================================================
# Initialize & Setup
# ============================================================================

$LogDir = ".\deployment_logs"
$BackupDir = ".\backups"
$LogFile = Join-Path $LogDir "deployment_$(Get-Date -Format 'yyyyMMdd_HHmmss').log"

$script:config = @{}

# ============================================================================
# Input Collection Functions
# ============================================================================

function Get-UserInput {
    param(
        [string]$Prompt,
        [string]$DefaultValue = "",
        [bool]$IsSecret = $false
    )
    
    if ($IsSecret) {
        $input = Read-Host "$Prompt (will not be visible)" -AsSecureString
        return [System.Runtime.InteropServices.Marshal]::PtrToStringAuto([System.Runtime.InteropServices.Marshal]::SecureStringToCoTaskMemUnicode($input))
    }
    else {
        if ($DefaultValue) {
            $prompt = "$Prompt [$DefaultValue]"
        }
        $input = Read-Host $prompt
        if ([string]::IsNullOrWhiteSpace($input)) {
            return $DefaultValue
        }
        return $input
    }
}

function Confirm-Input {
    param([string]$Message)
    $response = Read-Host "$Message (y/n)"
    return $response -eq "y" -or $response -eq "yes"
}

function Collect-Configuration {
    Write-Host ""
    Write-Host "╔════════════════════════════════════════════════════════════╗" -ForegroundColor Cyan
    Write-Host "║  EVENT PORTAL - VPS DEPLOYMENT CONFIGURATION              ║" -ForegroundColor Cyan
    Write-Host "╚════════════════════════════════════════════════════════════╝" -ForegroundColor Cyan
    Write-Host ""
    
    # VPS Configuration
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Yellow
    Write-Host "1. VPS CONFIGURATION" -ForegroundColor Yellow
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Yellow
    Write-Host ""
    
    $vpsHost = Get-UserInput "Enter VPS IP Address or Hostname"
    $vpsUser = Get-UserInput "Enter VPS SSH Username" "root"
    
    # Domain Configuration
    Write-Host ""
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Yellow
    Write-Host "2. DOMAIN CONFIGURATION" -ForegroundColor Yellow
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Yellow
    Write-Host ""
    
    $domain = Get-UserInput "Enter your domain name (e.g., yourdomain.com)"
    
    # NGINX Configuration
    Write-Host ""
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Yellow
    Write-Host "3. NGINX CONFIGURATION" -ForegroundColor Yellow
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Yellow
    Write-Host ""
    
    $nginxNetwork = Get-UserInput "Enter NGINX Docker network name" "nginx-network"
    $nginxContainer = Get-UserInput "Enter NGINX container name" "nginx-proxy"
    
    # Database Configuration
    Write-Host ""
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Yellow
    Write-Host "4. DATABASE CONFIGURATION" -ForegroundColor Yellow
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Yellow
    Write-Host ""
    
    $dbPassword = Get-UserInput "Enter PostgreSQL password (must be 12+ characters)" "" $true
    
    while ($dbPassword.Length -lt 12) {
        Write-Host "Password must be at least 12 characters long!" -ForegroundColor Red
        $dbPassword = Get-UserInput "Enter PostgreSQL password (must be 12+ characters)" "" $true
    }
    
    # Admin Configuration
    Write-Host ""
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Yellow
    Write-Host "5. ADMIN USER CONFIGURATION" -ForegroundColor Yellow
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Yellow
    Write-Host ""
    
    $adminEmail = Get-UserInput "Enter admin email address" "admin@$domain"
    $adminUsername = Get-UserInput "Enter admin username" "admin"
    $adminPassword = Get-UserInput "Enter admin password (must be 8+ characters)" "" $true
    
    while ($adminPassword.Length -lt 8) {
        Write-Host "Password must be at least 8 characters long!" -ForegroundColor Red
        $adminPassword = Get-UserInput "Enter admin password (must be 8+ characters)" "" $true
    }
    
    # SMTP Configuration
    Write-Host ""
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Yellow
    Write-Host "6. EMAIL (SMTP) CONFIGURATION" -ForegroundColor Yellow
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Yellow
    Write-Host ""
    Write-Host "Note: For Gmail, use smtp.gmail.com and app-specific password" -ForegroundColor Gray
    Write-Host ""
    
    $smtpFromEmail = Get-UserInput "Enter FROM email address" "noreply@$domain"
    $smtpHost = Get-UserInput "Enter SMTP server address" "smtp.gmail.com"
    $smtpPort = Get-UserInput "Enter SMTP port" "587"
    $smtpUser = Get-UserInput "Enter SMTP username/email"
    $smtpPassword = Get-UserInput "Enter SMTP password" "" $true
    
    # Confirmation
    Write-Host ""
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Yellow
    Write-Host "7. REVIEW CONFIGURATION" -ForegroundColor Yellow
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Yellow
    Write-Host ""
    
    Write-Host "VPS Configuration:" -ForegroundColor Cyan
    Write-Host "  VPS Host: $vpsHost"
    Write-Host "  VPS User: $vpsUser"
    Write-Host ""
    
    Write-Host "Application Configuration:" -ForegroundColor Cyan
    Write-Host "  Domain: $domain"
    Write-Host "  NGINX Network: $nginxNetwork"
    Write-Host "  NGINX Container: $nginxContainer"
    Write-Host ""
    
    Write-Host "Database Configuration:" -ForegroundColor Cyan
    Write-Host "  Password: ******* (hidden)"
    Write-Host ""
    
    Write-Host "Admin Configuration:" -ForegroundColor Cyan
    Write-Host "  Email: $adminEmail"
    Write-Host "  Username: $adminUsername"
    Write-Host "  Password: ******* (hidden)"
    Write-Host ""
    
    Write-Host "SMTP Configuration:" -ForegroundColor Cyan
    Write-Host "  From Email: $smtpFromEmail"
    Write-Host "  Server: $smtpHost"
    Write-Host "  Port: $smtpPort"
    Write-Host "  User: $smtpUser"
    Write-Host ""
    
    if (!(Confirm-Input "Is this configuration correct?")) {
        Write-Host "Exiting... Please run the script again to reconfigure." -ForegroundColor Yellow
        exit
    }
    
    # Store configuration
    $script:config = @{
        # VPS Details
        VpsHost = $vpsHost
        VpsUser = $vpsUser
        VpsPort = 22
        
        # Application
        AppName = "event-portal"
        ContainerName = "event-portal-app"
        Domain = $domain
        NginxNetwork = $nginxNetwork
        NginxContainer = $nginxContainer
        
        # Ports
        BackendPort = 3001
        FrontendPort = 5173
        
        # Database
        DbContainerName = "event-portal-db"
        DbPort = 5432
        DbName = "event_portal"
        DbUser = "event_portal"
        DbPassword = $dbPassword
        
        # Admin
        AdminEmail = $adminEmail
        AdminUsername = $adminUsername
        AdminPassword = $adminPassword
        
        # SMTP
        SmtpFromEmail = $smtpFromEmail
        SmtpHost = $smtpHost
        SmtpPort = $smtpPort
        SmtpUser = $smtpUser
        SmtpPassword = $smtpPassword
    }
    
    return $script:config
}

# ============================================================================
# Utility Functions
# ============================================================================

function Initialize-Deployment {
    Write-Host "========================================" -ForegroundColor Green
    Write-Host "Event Portal - VPS Deployment Script" -ForegroundColor Green
    Write-Host "========================================" -ForegroundColor Green
    Write-Host ""
    Write-Host "Configuration Summary:" -ForegroundColor Yellow
    Write-Host "  VPS Host: $($script:config.VpsHost)"
    Write-Host "  Domain: $($script:config.Domain)"
    Write-Host "  App Name: $($script:config.AppName)"
    Write-Host ""
    
    # Create directories
    if (!(Test-Path $LogDir)) {
        New-Item -ItemType Directory -Path $LogDir | Out-Null
    }
    if (!(Test-Path $BackupDir)) {
        New-Item -ItemType Directory -Path $BackupDir | Out-Null
    }
    
    # Start logging
    "$(Get-Date): Deployment started" | Add-Content $LogFile
}

function Log-Message {
    param([string]$Message)
    $timestamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    "[$timestamp] $Message" | Add-Content $LogFile
    Write-Host "[$timestamp] $Message"
}

function Log-Error {
    param([string]$Message)
    Log-Message "ERROR: $Message"
    Write-Host "ERROR: $Message" -ForegroundColor Red
}

function Log-Success {
    param([string]$Message)
    Log-Message "SUCCESS: $Message"
    Write-Host "SUCCESS: $Message" -ForegroundColor Green
}

function Verify-Configuration {
    Log-Message "Verifying configuration..."
    
    if ([string]::IsNullOrWhiteSpace($script:config.VpsHost)) {
        Log-Error "VPS Host not configured"
        return $false
    }
    if ([string]::IsNullOrWhiteSpace($script:config.Domain)) {
        Log-Error "Domain not configured"
        return $false
    }
    
    Log-Success "Configuration verified"
    return $true
}

function Build-Images {
    Log-Message "Step 1: Building Docker images..."
    
    try {
        Write-Host "Building backend image..."
        docker build -t "$($script:config.AppName):latest-backend" -f backend\Dockerfile backend\ 2>&1 | Add-Content $LogFile
        if ($LASTEXITCODE -ne 0) {
            throw "Failed to build backend image"
        }
        
        Write-Host "Building frontend image..."
        docker build -t "$($script:config.AppName):latest-frontend" -f frontend\Dockerfile frontend\ 2>&1 | Add-Content $LogFile
        if ($LASTEXITCODE -ne 0) {
            throw "Failed to build frontend image"
        }
        
        Log-Success "Docker images built successfully"
        return $true
    }
    catch {
        Log-Error $_.Exception.Message
        return $false
    }
}

function Create-DockerCompose {
    Log-Message "Creating docker-compose.vps.yml..."
    
    $dockerCompose = @"
# Event Portal - Docker Compose Configuration
# Optimized for Nginx Proxy Manager setup
# 
# Network: Connects to external npm_net for Nginx Proxy Manager
# SSL: Managed by Nginx Proxy Manager (no cert paths needed)
# Reverse Proxy: Use NPM UI to add proxy host

version: '3.8'

services:
  $($script:config.DbContainerName):
    image: postgres:16
    container_name: $($script:config.DbContainerName)
    restart: unless-stopped
    environment:
      POSTGRES_DB: $($script:config.DbName)
      POSTGRES_USER: $($script:config.DbUser)
      POSTGRES_PASSWORD: $($script:config.DbPassword)
      POSTGRES_INITDB_ARGS: "--encoding=UTF8"
    volumes:
      - $($script:config.AppName)_db_data:/var/lib/postgresql/data
    networks:
      - $($script:config.AppName)_network
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U $($script:config.DbUser)"]
      interval: 10s
      timeout: 5s
      retries: 5
    labels:
      - "com.example.description=Event Portal Database"

  $($script:config.ContainerName)-backend:
    image: $($script:config.AppName):latest-backend
    container_name: $($script:config.ContainerName)-backend
    restart: unless-stopped
    environment:
      NODE_ENV: production
      PORT: $($script:config.BackendPort)
      DATABASE_URL: postgresql://$($script:config.DbUser):$($script:config.DbPassword)@$($script:config.DbContainerName):$($script:config.DbPort)/$($script:config.DbName)
      APP_TIMEZONE: Asia/Kolkata
      APP_PUBLIC_URL: https://$($script:config.Domain)
      ADMIN_SEED_EMAIL: $($script:config.AdminEmail)
      ADMIN_SEED_USERNAME: $($script:config.AdminUsername)
      ADMIN_SEED_PASSWORD: $($script:config.AdminPassword)
      SMTP_FROM_EMAIL: $($script:config.SmtpFromEmail)
      SMTP_HOST: $($script:config.SmtpHost)
      SMTP_PORT: $($script:config.SmtpPort)
      SMTP_USER: $($script:config.SmtpUser)
      SMTP_PASSWORD: $($script:config.SmtpPassword)
    depends_on:
      $($script:config.DbContainerName):
        condition: service_healthy
    networks:
      - $($script:config.AppName)_network
      - $($script:config.NginxNetwork)
    labels:
      - "com.example.description=Event Portal Backend API"
      - "com.example.backend-port=$($script:config.BackendPort)"

  $($script:config.ContainerName)-frontend:
    image: $($script:config.AppName):latest-frontend
    container_name: $($script:config.ContainerName)-frontend
    restart: unless-stopped
    environment:
      VITE_API_BASE_URL: https://$($script:config.Domain)/api
    depends_on:
      - $($script:config.ContainerName)-backend
    networks:
      - $($script:config.AppName)_network
      - $($script:config.NginxNetwork)
    labels:
      - "com.example.description=Event Portal Frontend"

networks:
  $($script:config.AppName)_network:
    driver: bridge
    name: $($script:config.AppName)_network
  $($script:config.NginxNetwork):
    external: true

volumes:
  $($script:config.AppName)_db_data:
    driver: local
"@
    
    $dockerCompose | Out-File -FilePath "docker-compose.vps.yml" -Encoding UTF8
    Log-Success "docker-compose.vps.yml created"
    Write-Host ""
    Write-Host "⚠️  IMPORTANT: Configure Nginx Proxy Manager" -ForegroundColor Yellow
    Write-Host "   1. Access NPM dashboard: https://$($script:config.VpsHost):81" -ForegroundColor Cyan
    Write-Host "   2. Add proxy host for domain: $($script:config.Domain)" -ForegroundColor Cyan
    Write-Host "   3. Forward to: $($script:config.ContainerName)-backend:$($script:config.BackendPort)" -ForegroundColor Cyan
    Write-Host ""
}

function Create-EnvFile {
    Log-Message "Creating .env.production..."
    
    $envContent = @"
# Event Portal - Production Environment
NODE_ENV=production

# Admin User
ADMIN_SEED_EMAIL=$($script:config.AdminEmail)
ADMIN_SEED_USERNAME=$($script:config.AdminUsername)
ADMIN_SEED_PASSWORD=$($script:config.AdminPassword)

# SMTP Configuration
SMTP_FROM_EMAIL=$($script:config.SmtpFromEmail)
SMTP_HOST=$($script:config.SmtpHost)
SMTP_PORT=$($script:config.SmtpPort)
SMTP_USER=$($script:config.SmtpUser)
SMTP_PASSWORD=$($script:config.SmtpPassword)

# Database
DB_PASSWORD=$($script:config.DbPassword)

# URLs
APP_PUBLIC_URL=https://$($script:config.Domain)
"@
    
    $envContent | Out-File -FilePath ".env.production" -Encoding UTF8
    Log-Message ".env.production created"
}

function Create-VpsDeployScript {
    Log-Message "Creating VPS deployment script..."
    
    $vpsScript = @"
#!/bin/bash
# Event Portal - VPS Deployment Script
# Run this on the VPS server: bash deploy-vps.sh

set -e

APP_DIR=/opt/$($script:config.AppName)
CONTAINER_NAME=$($script:config.ContainerName)

echo "=== Event Portal VPS Deployment ==="
echo ""
echo "Creating application directory..."
mkdir -p `$APP_DIR
cd `$APP_DIR

echo "Creating backup of existing data..."
if [ -d "data" ]; then
    mkdir -p backups
    tar -czf backups/backup_`$(date +%Y%m%d_%H%M%S).tar.gz data/ 2>/dev/null || true
fi

echo "Creating required directories..."
mkdir -p data logs

echo "Deploying application..."
docker compose -f docker-compose.vps.yml up -d --remove-orphans

echo "Waiting for services to start..."
sleep 10

echo "Running database migrations..."
docker compose -f docker-compose.vps.yml exec -T `$CONTAINER_NAME-backend npm run migrate || true

echo "Verifying health..."
curl -f http://localhost:$($script:config.BackendPort)/health || echo "⚠ Health check endpoint not available yet"

echo ""
echo "✅ Deployment completed successfully!"
echo ""
echo "Access your application:"
echo "  Web: https://$($script:config.Domain)"
echo "  API: https://$($script:config.Domain)/api"
echo ""
"@
    
    $vpsScript | Out-File -FilePath "deploy-vps.sh" -Encoding UTF8
    Log-Message "VPS deployment script created: deploy-vps.sh"
}

function Show-DeploymentInstructions {
    Write-Host ""
    Write-Host "╔════════════════════════════════════════════════════════════╗" -ForegroundColor Green
    Write-Host "║ ✅ CONFIGURATION FILES GENERATED SUCCESSFULLY              ║" -ForegroundColor Green
    Write-Host "╚════════════════════════════════════════════════════════════╝" -ForegroundColor Green
    Write-Host ""
    
    Write-Host "📁 Generated Files:" -ForegroundColor Yellow
    Write-Host "  ✓ docker-compose.vps.yml (configured for Nginx Proxy Manager)"
    Write-Host "  ✓ .env.production"
    Write-Host "  ✓ deploy-vps.sh"
    Write-Host ""
    
    Write-Host "📋 Deployment Steps:" -ForegroundColor Yellow
    Write-Host ""
    Write-Host "  STEP 1: Transfer files to VPS" -ForegroundColor Cyan
    Write-Host "    scp docker-compose.vps.yml root@$($script:config.VpsHost):/opt/$($script:config.AppName)/"
    Write-Host "    scp .env.production root@$($script:config.VpsHost):/opt/$($script:config.AppName)/.env"
    Write-Host "    scp deploy-vps.sh root@$($script:config.VpsHost):/opt/$($script:config.AppName)/"
    Write-Host ""
    
    Write-Host "  STEP 2: Deploy on VPS" -ForegroundColor Cyan
    Write-Host "    ssh root@$($script:config.VpsHost)"
    Write-Host "    cd /opt/$($script:config.AppName)"
    Write-Host "    chmod +x deploy-vps.sh"
    Write-Host "    ./deploy-vps.sh"
    Write-Host ""
    
    Write-Host "  STEP 3: Configure Nginx Proxy Manager" -ForegroundColor Cyan
    Write-Host "    ① Open NPM Dashboard: https://$($script:config.VpsHost):81"
    Write-Host "    ② Go to: Proxy Hosts → Add Proxy Host"
    Write-Host "    ③ Fill in these details:"
    Write-Host "       • Domain Name: $($script:config.Domain)"
    Write-Host "       • Scheme: http"
    Write-Host "       • Forward Hostname: $($script:config.ContainerName)-backend"
    Write-Host "       • Forward Port: $($script:config.BackendPort)"
    Write-Host "       • Block Common Exploits: ✓"
    Write-Host "       • Websockets Support: ✓"
    Write-Host "    ④ Go to SSL tab → Request a new SSL Certificate"
    Write-Host "       • Let's Encrypt will auto-manage HTTPS & auto-renewal"
    Write-Host ""
    
    Write-Host "  STEP 4: Point Domain DNS to VPS" -ForegroundColor Cyan
    Write-Host "    Create/Update A record:"
    Write-Host "    • Type: A"
    Write-Host "    • Name: $($script:config.Domain)"
    Write-Host "    • Value: $($script:config.VpsHost)"
    Write-Host "    • TTL: 3600"
    Write-Host ""
    
    Write-Host "  STEP 5: Verify Deployment" -ForegroundColor Cyan
    Write-Host "    • Web App: https://$($script:config.Domain)"
    Write-Host "    • API: https://$($script:config.Domain)/api"
    Write-Host "    • Check logs: docker logs event-portal-app-backend"
    Write-Host ""
    
    Write-Host "🔒 SSL/HTTPS" -ForegroundColor Green
    Write-Host "  Nginx Proxy Manager automatically:"
    Write-Host "  ✓ Requests Let's Encrypt certificates"
    Write-Host "  ✓ Handles HTTPS termination"
    Write-Host "  ✓ Redirects HTTP → HTTPS"
    Write-Host "  ✓ Auto-renews before expiry"
    Write-Host "  ✓ No manual certificate management needed!"
    Write-Host ""
    
    Write-Host "📚 For detailed info, see:" -ForegroundColor Cyan
    Write-Host "   • VPS_NPM_CONFIGURATION.md (Nginx Proxy Manager setup)"
    Write-Host "   • VPS_DEPLOYMENT_GUIDE.md (General troubleshooting)"
    Write-Host ""
}

# ============================================================================
# Main Execution
# ============================================================================

try {
    # Collect configuration from user
    Collect-Configuration
    
    Initialize-Deployment
    
    if (!(Verify-Configuration)) {
        throw "Configuration verification failed"
    }
    
    if (!(Build-Images)) {
        throw "Docker image build failed"
    }
    
    Create-DockerCompose
    Create-EnvFile
    Create-VpsDeployScript
    
    Log-Success "All configuration files created successfully"
    Show-DeploymentInstructions
}
catch {
    Log-Error $_.Exception.Message
    Write-Host ""
    Write-Host "Deployment preparation failed. Check log: $LogFile" -ForegroundColor Red
    exit 1
}

Write-Host ""
Write-Host "Press any key to exit..." -ForegroundColor Gray
$null = $Host.UI.RawUI.ReadKey("NoEcho,IncludeKeyDown")
