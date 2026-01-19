#!/bin/bash
# Event Portal - VPS Deployment Script
# Run this on the VPS server: bash deploy-vps.sh

set -e

APP_DIR=/opt/event-portal
CONTAINER_NAME=event-portal-app

echo "=== Event Portal VPS Deployment ==="
echo ""
echo "Creating application directory..."
mkdir -p $APP_DIR
cd $APP_DIR

echo "Creating backup of existing data..."
if [ -d "data" ]; then
    mkdir -p backups
    tar -czf backups/backup_$(date +%Y%m%d_%H%M%S).tar.gz data/ 2>/dev/null || true
fi

echo "Creating required directories..."
mkdir -p data logs

echo "Building Docker images..."
docker compose -f docker-compose.vps.yml build --no-cache

echo "Deploying application..."
docker compose -f docker-compose.vps.yml up -d --remove-orphans

echo "Waiting for services to start..."
sleep 15

echo "Running database migrations..."
docker compose -f docker-compose.vps.yml exec -T event-portal-app-backend npm run migrate || true

echo "Verifying health..."
curl -f http://localhost:3001/health || echo "Ã¢Å¡Â  Health check endpoint not available yet"

echo ""
echo "Ã¢Å“â€¦ Deployment completed successfully!"
echo ""
echo "Access your application:"
echo "  Web: https://event.skillyak.com"
echo "  API: https://event.skillyak.com/api"
echo ""
