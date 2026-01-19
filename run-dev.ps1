# Run the Event Portal Web Application in development mode
# This starts the backend (port 3001) and frontend (port 5174)

$logDir = Join-Path $PSScriptRoot "logs"
if (!(Test-Path $logDir)) {
  New-Item -ItemType Directory -Path $logDir | Out-Null
}

$logFile = Join-Path $logDir "dev-docker-compose.log"
Write-Host "Starting Event Portal Web Application in development mode..."
Write-Host "Backend will be available at: http://localhost:3001"
Write-Host "Frontend will be available at: http://localhost:5174"
Write-Host "Saving logs to $logFile"

docker compose -f docker-compose-app.yml up --build 2>&1 | Tee-Object -FilePath $logFile -Append
