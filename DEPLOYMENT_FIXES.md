# VPS Deployment Fixes

## Issues Found and Fixed

### 1. ❌ Script Line Ending Issue
**Problem**: The `deploy-vps.sh` script had Windows line endings (CRLF) which caused it to fail on Linux with:
```
deploy-vps.sh: line 1: #!/bin/bash: No such file or directory
```

**Solution**: Converted the script to Unix line endings (LF) before deployment.

---

### 2. ❌ Docker Image Not Found
**Problem**: The `docker-compose.vps.yml` was trying to pull non-existent images:
- `event-portal:latest-backend`
- `event-portal:latest-frontend`

This caused:
```
Error response from daemon: pull access denied for event-portal, repository does not exist or may require 'docker login'
```

**Solution**: Changed docker-compose.yml to **build** images from Dockerfiles instead of pulling them:

```yaml
# OLD (failed)
image: event-portal:latest-backend

# NEW (fixed)
build:
  context: ./backend
  dockerfile: Dockerfile
```

---

### 3. ❌ Missing Application Code on VPS
**Problem**: The backend and frontend directories were not being transferred to the VPS, so Docker couldn't build the images.

**Solution**: Updated `DEPLOY_TO_VPS.bat` to copy:
- `backend/` directory
- `frontend/` directory

---

### 4. ❌ Dockerfiles Not Optimized for Production
**Problem**: The Dockerfiles were configured for development mode (using `npm run dev`).

**Solution**: Updated Dockerfiles for production:

**Backend** (`backend/Dockerfile`):
- Changed from `npm run dev` to `npm start`
- Changed port from 3000 to 3001
- Uses production dependencies only

**Frontend** (`frontend/Dockerfile`):
- Multi-stage build: First builds with Vite, then serves with `serve`
- Copies only the built dist folder to production image
- Reduces image size and improves security

---

### 5. ⚠️ Minor Issue: deploy-vps.sh Improvements
**Changes**:
- Added `docker compose build --no-cache` step before deployment
- Increased wait time from 10s to 15s to allow services to fully start
- Fixed container name reference in migration command

---

## What to Do Next

1. **Run the deployment again**:
   ```bash
   .\DEPLOY_TO_VPS.bat
   ```

2. **Expected deployment time**: 15-20 minutes (includes building Docker images)

3. **After successful deployment**:
   - SSH into the VPS and check logs:
     ```bash
     ssh root@72.61.169.198
     cd /opt/event-portal
     docker compose logs -f
     ```

4. **Configure Nginx Proxy Manager** (see DEPLOY_TO_VPS.bat output for details)

---

## Files Modified

1. ✅ `deploy-vps.sh` - Fixed line endings + added build step
2. ✅ `docker-compose.vps.yml` - Changed from `image:` to `build:` for backend and frontend
3. ✅ `backend/Dockerfile` - Updated for production
4. ✅ `frontend/Dockerfile` - Multi-stage build for production
5. ✅ `DEPLOY_TO_VPS.bat` - Added backend/frontend directory transfers
