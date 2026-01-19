# 🎯 ONE-CLICK DEPLOYMENT - Simple Guide for Non-Technical Users

## ✅ What You Have Now

A single batch file that handles **everything automatically**:
- ✅ Checks files exist
- ✅ Creates directory on VPS
- ✅ Transfers files to VPS
- ✅ Runs deployment
- ✅ Shows clear progress

**File:** `DEPLOY_TO_VPS.bat`

---

## 🚀 HOW TO DEPLOY (3 SIMPLE STEPS)

### STEP 1: Run the Batch File
```
1. Open Windows File Explorer
2. Navigate to: e:\GITHUB REPO\event-portal
3. Double-click: DEPLOY_TO_VPS.bat
4. Enter VPS password when prompted
```

### STEP 2: Wait for Deployment
```
The script will show progress:
[1/5] Checking files... ✓
[2/5] Creating directory... ✓
[3/5] Uploading files... ✓
[4/5] Making executable... ✓
[5/5] Running deployment... (10-15 minutes)

Just watch the progress. Don't close the window!
```

### STEP 3: Configure NPM (Proxy Manager)
```
After deployment completes, the script will show instructions:

1. Open: https://72.61.169.198:81
2. Login
3. Add Proxy Host:
   - Domain: event.skillyak.com
   - Scheme: http
   - Forward Host: event-portal-app-frontend
   - Forward Port: 3000
   - **IMPORTANT:** Go to "Custom Locations" tab:
     - Define location: /api
     - Scheme: http
     - Forward Host: event-portal-app-backend
     - Forward Port: 3001
4. Add SSL Certificate (Request new Let's Encrypt cert)
5. Done!
```

---

## 📝 Before You Run

Make sure you have:
- ✅ `deploy-to-vps-optimized.ps1` already run (to generate files)
- ✅ Generated files in the folder:
  - `docker-compose.vps.yml`
  - `.env.production`
  - `deploy-vps.sh`
- ✅ SSH access to VPS (password ready)

---

## 🎬 What Happens Inside

When you double-click `DEPLOY_TO_VPS.bat`:

```
Step 1: Verify Files Exist
   ↓
Step 2: SSH to VPS and create /opt/event-portal directory
   ↓
Step 3: Copy docker-compose.vps.yml to VPS
   ↓
Step 4: Copy .env.production as .env to VPS
   ↓
Step 5: Copy deploy-vps.sh to VPS
   ↓
Step 6: Make deploy-vps.sh executable
   ↓
Step 7: Run ./deploy-vps.sh on VPS
   ↓
✅ Deployment Complete!
```

---

## ✅ Success Indicators

You'll see these messages:

```
✓ docker-compose.vps.yml found
✓ .env.production found
✓ deploy-vps.sh found
✓ Directory created on VPS
✓ docker-compose.vps.yml uploaded
✓ .env.production uploaded as .env
✓ deploy-vps.sh uploaded
✓ Script made executable

===== DEPLOYMENT SUCCESSFUL! =====
```

---

## ⚠️ If Something Goes Wrong

**Error:** `docker-compose.vps.yml not found!`
- **Solution:** Run `deploy-to-vps-optimized.ps1` first to generate files

**Error:** `Failed to upload file`
- **Solution:** Check your VPS password is correct

**Error:** `Deployment failed`
- **Solution:** Check deployment logs (shown in the window)

---

## 📱 What Happens on the VPS

The batch file automatically:
1. Creates `/opt/event-portal` folder
2. Uploads 3 files there
3. Makes `deploy-vps.sh` executable
4. Runs it, which:
   - Pulls Docker images
   - Starts PostgreSQL database
   - Starts backend (Express.js on port 3001)
   - Starts frontend (Vue.js on port 5173)
   - Initializes database with tables
   - Creates volumes for uploads

---

## 🎉 After Deployment

**Next Steps:**

1. Configure NPM Proxy Manager (as shown by script)
2. Visit: https://event.skillyak.com
3. Login with your admin credentials
4. Configure email in Admin Settings
5. Start using the application!

---

## 📞 Quick Reference

**Batch File Location:**
```
e:\GITHUB REPO\event-portal\DEPLOY_TO_VPS.bat
```

**Configuration Files Generated:**
```
e:\GITHUB REPO\event-portal\.env.production
e:\GITHUB REPO\event-portal\docker-compose.vps.yml
e:\GITHUB REPO\event-portal\deploy-vps.sh
```

**VPS Details:**
```
Host: 72.61.169.198
User: root
App Directory: /opt/event-portal
Domain: event.skillyak.com
```

**Application Access:**
```
URL: https://event.skillyak.com
Admin Email: admin@event.skillyak.com
Password: (as configured)
```

---

## 🆘 Need Help?

**See detailed guide:** `00_DEPLOYMENT_NEXT_STEPS.md`

**Common issues:**
- Files missing? Run `deploy-to-vps-optimized.ps1` first
- Password rejected? Check SSH access is working
- Deployment slow? Normal, takes 10-15 minutes
- NPM not responding? Wait a minute and try again
- **Internal Error** when requesting SSL? Check your DNS settings. If you have an **AAAA (IPv6)** record, DELETE it.

---

## ✨ That's It!

Just **double-click `DEPLOY_TO_VPS.bat`** and let it do all the work!

It's designed for non-technical users - no command line knowledge needed.

🚀 **Deploy with confidence!**
