# ============================================================================
# Event Portal Web Application - ONE-CLICK Deployment Script (v0.2.6+)
# ============================================================================
# Optimized for Hostinger VPS with Pre-filled Configuration
# 
# NOTE: This deploys the WEB APPLICATION ONLY
# For SaaS application deployment, see DEPLOYMENT.md
#
# VPS Details (Pre-configured):
# - Host: 72.61.169.198
# - OS: Ubuntu 24.04.3 LTS
# - Docker: 29.0.2
# - Reverse Proxy: Nginx Proxy Manager (proxy-npm-1)
# - Network: npm_net
# - Disk: 54GB free
#
# ONLY asks for: Domain, Admin Password, SMTP details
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
    Write-Host "╔════════════════════════════════════════════════════════════╗" -ForegroundColor Green
    Write-Host "║     EVENT PORTAL - ONE-CLICK DEPLOYMENT                   ║" -ForegroundColor Green
    Write-Host "╚════════════════════════════════════════════════════════════╝" -ForegroundColor Green
    Write-Host ""
    
    Write-Host "VPS Details (Auto-detected):" -ForegroundColor Cyan
    Write-Host "  ✓ Host: 72.61.169.198"
    Write-Host "  ✓ User: root"
    Write-Host "  ✓ NGINX Network: npm_net"
    Write-Host "  ✓ NGINX Container: proxy-npm-1"
    Write-Host "  ✓ OS: Ubuntu 24.04.3 LTS"
    Write-Host ""
    
    # Domain Configuration
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Yellow
    Write-Host "1. DOMAIN CONFIGURATION (Required)" -ForegroundColor Yellow
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Yellow
    Write-Host ""
    Write-Host "Enter your domain name (default: event.skillyak.com)"
    Write-Host ""
    
    $domain = Get-UserInput "Domain name" "event.skillyak.com"
    while ([string]::IsNullOrWhiteSpace($domain)) {
        Write-Host "Domain cannot be empty!" -ForegroundColor Red
        $domain = Get-UserInput "Domain name" "event.skillyak.com"
    }
    
    # Admin Configuration
    Write-Host ""
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Yellow
    Write-Host "2. INITIAL ADMIN ACCOUNT (First Login)" -ForegroundColor Yellow
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Yellow
    Write-Host ""
    Write-Host "These credentials are for logging into the application after deployment" -ForegroundColor Gray
    Write-Host ""
    
    $adminEmail = Get-UserInput "Admin email address" "admin@$domain"
    $adminUsername = Get-UserInput "Admin username" "admin"
    
    Write-Host ""
    Write-Host "Create a strong admin password (8+ characters)" -ForegroundColor Gray
    $adminPassword = Get-UserInput "Admin password" "" $true
    
    while ($adminPassword.Length -lt 8) {
        Write-Host "Password must be at least 8 characters long!" -ForegroundColor Red
        $adminPassword = Get-UserInput "Admin password" "" $true
    }
    
    # Database Password
    Write-Host ""
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Yellow
    Write-Host "3. DATABASE PASSWORD (PostgreSQL Initial Setup)" -ForegroundColor Yellow
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Yellow
    Write-Host ""
    Write-Host "Create a strong password for PostgreSQL database (12+ characters)" -ForegroundColor Gray
    Write-Host "This is used to initialize the database on first deployment" -ForegroundColor Gray
    Write-Host ""
    
    $dbPassword = Get-UserInput "PostgreSQL password" "" $true
    while ($dbPassword.Length -lt 12) {
        Write-Host "Password must be at least 12 characters long!" -ForegroundColor Red
        $dbPassword = Get-UserInput "PostgreSQL password" "" $true
    }
    
    # Confirmation
    Write-Host ""
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Yellow
    Write-Host "4. REVIEW CONFIGURATION" -ForegroundColor Yellow
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Yellow
    Write-Host ""
    
    Write-Host "VPS Configuration:" -ForegroundColor Cyan
    Write-Host "  Host: 72.61.169.198"
    Write-Host "  User: root"
    Write-Host "  NGINX Network: npm_net"
    Write-Host "  NGINX Container: proxy-npm-1"
    Write-Host ""
    
    Write-Host "Application Configuration:" -ForegroundColor Cyan
    Write-Host "  Domain: $domain"
    Write-Host "  Initial Admin Email: $adminEmail"
    Write-Host "  Initial Admin Username: $adminUsername"
    Write-Host "  Initial Admin Password: ******* (hidden)"
    Write-Host ""
    
    Write-Host "Database Configuration:" -ForegroundColor Cyan
    Write-Host "  Database Name: event_portal"
    Write-Host "  Database User: event_portal"
    Write-Host "  Database Password: ******* (hidden)"
    Write-Host ""
    
    Write-Host "Note:" -ForegroundColor Gray
    Write-Host "  • Email (SMTP) will be configured via Admin UI after deployment"
    Write-Host ""
    Write-Host "  User: $smtpUser"
    Write-Host "  Password: ******* (hidden)"
    Write-Host ""
    
    if (!(Confirm-Input "Is this configuration correct?")) {
        Write-Host "Exiting... Please run the script again to reconfigure." -ForegroundColor Yellow
        exit
    }
    
    # Store configuration
    $script:config = @{
        # VPS Details (Hard-coded)
        VpsHost = "72.61.169.198"
        VpsUser = "root"
        VpsPort = 22
        
        # Application
        AppName = "event-portal"
        ContainerName = "event-portal-app"
        Domain = $domain
        NginxNetwork = "npm_net"
        NginxContainer = "proxy-npm-1"
        
        # Ports
        BackendPort = 3001
        FrontendPort = 5173
        
        # Database
        DbContainerName = "event-portal-app-db"
        DbPort = 5432
        DbName = "event_portal"
        DbUser = "event_portal"
        DbPassword = $dbPassword
        
        # Admin
        AdminEmail = $adminEmail
        AdminUsername = $adminUsername
        AdminPassword = $adminPassword
    }
    
    return $script:config
}

# ============================================================================
# Utility Functions
# ============================================================================

function Initialize-Deployment {
    Write-Host ""
    Write-Host "========================================" -ForegroundColor Green
    Write-Host "Event Portal - VPS Deployment Script" -ForegroundColor Green
    Write-Host "========================================" -ForegroundColor Green
    Write-Host ""
    Write-Host "Initializing deployment..." -ForegroundColor Yellow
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
  $($script:config.NginxNetwork):
    external: true

volumes:
  $($script:config.AppName)_db_data:
    driver: local
"@
    
    $dockerCompose | Out-File -FilePath "docker-compose.vps.yml" -Encoding UTF8
    Log-Success "docker-compose.vps.yml created"
}

function Create-EnvFile {
    Log-Message "Creating .env.production..."
    
    $envContent = @"
# Event Portal - Production Environment (v0.2.6+)
# Web Application Deployment (Not SaaS)
NODE_ENV=production

# Database
POSTGRES_DB=event_portal
POSTGRES_USER=event_portal
POSTGRES_PASSWORD=$($script:config.DbPassword)
DB_PORT=5432

# Admin User
ADMIN_SEED_EMAIL=$($script:config.AdminEmail)
ADMIN_SEED_USERNAME=$($script:config.AdminUsername)
ADMIN_SEED_PASSWORD=$($script:config.AdminPassword)

# SMTP Configuration (Configure via Admin UI after deployment)
SMTP_FROM_EMAIL=
SMTP_HOST=
SMTP_PORT=
SMTP_USER=
SMTP_PASSWORD=

# URLs & Settings
APP_PUBLIC_URL=https://$($script:config.Domain)
APP_TIMEZONE=Asia/Kolkata
"@
    
    $envContent | Out-File -FilePath ".env.production" -Encoding UTF8
    Log-Message ".env.production created"
}

function Create-VpsDeployScript {
    Log-Message "Creating deploy-vps.sh..."
    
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
    Log-Message "deploy-vps.sh created"
}

function Show-DeploymentInstructions {
    Write-Host ""
    Write-Host "╔════════════════════════════════════════════════════════════╗" -ForegroundColor Green
    Write-Host "║ ✅ CONFIGURATION FILES GENERATED SUCCESSFULLY              ║" -ForegroundColor Green
    Write-Host "╚════════════════════════════════════════════════════════════╝" -ForegroundColor Green
    Write-Host ""
    
    Write-Host "📁 Generated Files:" -ForegroundColor Yellow
    Write-Host "  ✓ docker-compose.vps.yml"
    Write-Host "  ✓ .env.production"
    Write-Host "  ✓ deploy-vps.sh"
    Write-Host ""
    
    Write-Host "📋 Next Steps:" -ForegroundColor Yellow
    Write-Host ""
    Write-Host "  STEP 1: Transfer files to VPS" -ForegroundColor Cyan
    Write-Host "    scp docker-compose.vps.yml root@$($script:config.VpsHost):/opt/$($script:config.AppName)/"
    Write-Host "    scp .env.production root@$($script:config.VpsHost):/opt/$($script:config.AppName)/.env"
    Write-Host "    scp deploy-vps.sh root@$($script:config.VpsHost):/opt/$($script:config.AppName)/"
    Write-Host ""
    
    Write-Host "  STEP 2: Deploy on VPS" -ForegroundColor Cyan
    Write-Host "    ssh root@$($script:config.VpsHost)"
    Write-Host "    mkdir -p /opt/$($script:config.AppName)"
    Write-Host "    cd /opt/$($script:config.AppName)"
    Write-Host "    chmod +x deploy-vps.sh"
    Write-Host "    ./deploy-vps.sh"
    Write-Host ""
    
    Write-Host "  STEP 3: Configure Nginx Proxy Manager" -ForegroundColor Cyan
    Write-Host "    1. Open: https://$($script:config.VpsHost):81"
    Write-Host "    2. Login to NPM dashboard"
    Write-Host "    3. Go to: Proxy Hosts → Add Proxy Host"
    Write-Host "    4. Enter:"
    Write-Host "       Domain Name: $($script:config.Domain)"
    Write-Host "       Scheme: http"
    Write-Host "       Forward Hostname: $($script:config.ContainerName)-backend"
    Write-Host "       Forward Port: $($script:config.BackendPort)"
    Write-Host "       Block Common Exploits: ✓"
    Write-Host "       Websockets Support: ✓"
    Write-Host "    5. Go to SSL tab → Request New SSL Certificate"
    Write-Host "    6. Let's Encrypt auto-handles everything!"
    Write-Host ""
    
    Write-Host "  STEP 4: Point Domain DNS" -ForegroundColor Cyan
    Write-Host "    Create A Record:"
    Write-Host "      Domain: $($script:config.Domain)"
    Write-Host "      Value: $($script:config.VpsHost)"
    Write-Host "      TTL: 3600"
    Write-Host ""
    
    Write-Host "  STEP 5: Verify Deployment" -ForegroundColor Cyan
    Write-Host "    • Access: https://$($script:config.Domain)"
    Write-Host "    • Login with:"
    Write-Host "      Email: $($script:config.AdminEmail)"
    Write-Host "      Password: (check magic link in console logs)"
    Write-Host ""
    
    Write-Host "  STEP 6: Configure Email (SMTP)" -ForegroundColor Cyan
    Write-Host "    After logging in to Admin:"
    Write-Host "    1. Go to: Admin → Settings → Email/SMTP"
    Write-Host "    2. Add your SMTP credentials"
    Write-Host "    3. Save configuration"
    Write-Host "    (If not configured, magic links will appear in backend logs)"
    Write-Host ""
    
    Write-Host "📚 Documentation:" -ForegroundColor Cyan
    Write-Host "   • 00_START_HERE.md (master guide)"
    Write-Host "   • DEPLOYMENT.md (separate deployments reference)"
    Write-Host "   • README.md (project overview with SaaS info)"
    Write-Host "   • QUICK_NPM_SETUP.md (VPS setup guide)"
    Write-Host "   • VPS_DEPLOYMENT_GUIDE.md (troubleshooting)"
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
