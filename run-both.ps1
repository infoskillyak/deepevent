# Run both applications separately
# Usage: .\run-both.ps1 app|saas|both

param(
    [ValidateSet("app", "saas", "both")]
    [string]$Service = "both"
)

$logDir = Join-Path $PSScriptRoot "logs"
if (!(Test-Path $logDir)) {
  New-Item -ItemType Directory -Path $logDir | Out-Null
}

if ($Service -eq "app" -or $Service -eq "both") {
    Write-Host "========================================" -ForegroundColor Green
    Write-Host "Starting Event Portal Web Application" -ForegroundColor Green
    Write-Host "Backend: http://localhost:3001" -ForegroundColor Cyan
    Write-Host "Frontend: http://localhost:5174" -ForegroundColor Cyan
    Write-Host "========================================" -ForegroundColor Green
    
    $appLogFile = Join-Path $logDir "app-docker-compose.log"
    Start-Process powershell -ArgumentList @"
        cd "$PSScriptRoot"
        docker compose -f docker-compose-app.yml up --build 2>&1 | Tee-Object -FilePath "$appLogFile" -Append
"@ -NoNewWindow
    
    Start-Sleep -Seconds 5
}

if ($Service -eq "saas" -or $Service -eq "both") {
    Write-Host "========================================" -ForegroundColor Green
    Write-Host "Starting Event Management SaaS" -ForegroundColor Green
    Write-Host "SaaS Backend: http://localhost:4000" -ForegroundColor Cyan
    Write-Host "SaaS Frontend: http://localhost:4001" -ForegroundColor Cyan
    Write-Host "========================================" -ForegroundColor Green
    
    $saasLogFile = Join-Path $logDir "saas-docker-compose.log"
    $saasPath = Join-Path (Split-Path $PSScriptRoot -Parent) "saas-portal"
    Start-Process powershell -ArgumentList @"
        cd "$saasPath"
        docker compose up --build 2>&1 | Tee-Object -FilePath "$saasLogFile" -Append
"@ -NoNewWindow
}

Write-Host ""
Write-Host "Both applications are starting in separate windows..." -ForegroundColor Yellow
Write-Host "Check the logs directory for detailed logs"

