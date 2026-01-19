# Event Portal - Separated Deployments

This project now has two separate applications in independent folders that can be deployed separately:

## 1. Event Portal Web Application (Original)

The original event management web application located in the `event-portal` folder with:
- **Backend**: Node.js/Express on port `3001`
- **Frontend**: Vue/Vite on port `5174`
- **Database**: PostgreSQL on port `5432`

### Running the Web App

```powershell
.\run-app.ps1
```

Or manually:
```powershell
docker compose -f docker-compose-app.yml up --build
```

**Access:**
- Frontend: http://localhost:5174
- Backend API: http://localhost:3001

---

## 2. Event Management SaaS Application (Separate Folder)

The new multi-tenant SaaS application located in the **separate** `saas-portal` folder with:
- **Backend**: NestJS on port `4000`
- **Frontend**: Next.js on port `4001`
- **Database**: PostgreSQL on port `5433`

### Running the SaaS App

Navigate to the `saas-portal` directory:

```powershell
cd ../saas-portal
.\run-saas.ps1
```

Or manually:
```powershell
cd ../saas-portal
docker compose up --build
```

**Access:**
- Frontend: http://localhost:4001
- Backend API: http://localhost:4000
- Login: admin@event.skillyak.com / admin123

---

## 3. Running Both Applications

From the `event-portal` directory, you can run both applications in separate Docker instances:

```powershell
.\run-both.ps1 both
```

Or run individually:
```powershell
.\run-both.ps1 app    # Only web app
.\run-both.ps1 saas   # Only SaaS (from ../saas-portal)
```

---

## Deployment for Production

### Web Application Deployment

1. **Using the app docker-compose file:**
   ```bash
   docker compose -f docker-compose-app.yml -p event-portal-app up -d
   ```

2. **Environment variables** (create `.env` file):
   ```
   APP_PUBLIC_URL=https://yourdomain.com
   ADMIN_SEED_EMAIL=admin@yourcompany.com
   ADMIN_SEED_PASSWORD=securepassword
   SMTP_FROM_EMAIL=noreply@yourcompany.com
   ```

### SaaS Application Deployment

Navigate to the `saas-portal` folder:

1. **Using the docker-compose file:**
   ```bash
   cd ../saas-portal
   docker compose -p event-saas up -d
   ```

2. **Environment variables** (create `.env` file in saas-portal):
   ```
   SAAS_JWT_SECRET=your-jwt-secret-key
   SAAS_CORS_ORIGIN=https://your-saas-domain.com
   ```

---

## Database Backups

### Backing up Web App Database
```bash
docker exec event_portal_db pg_dump -U event_portal event_portal > backup_app.sql
```

### Backing up SaaS Database

First, navigate to the saas-portal folder:
```bash
cd ../saas-portal
docker exec event_saas_db pg_dump -U event_saas event_saas > backup_saas.sql
```

---

## Stopping Applications

### Stop Web App
```powershell
docker compose -f docker-compose-app.yml down
```

### Stop SaaS

Navigate to the `saas-portal` folder:
```powershell
cd ../saas-portal
docker compose down
```

### Stop Both
```powershell
docker compose -f docker-compose-app.yml down
cd ../saas-portal
docker compose down
```

---

## Architecture

### Web Application Stack
```
event_portal_frontend (port 5174)
        ↓
event_portal_backend (port 3001)
        ↓
event_portal_db (PostgreSQL)
```

### SaaS Application Stack
```
event_saas_frontend (port 4001)
        ↓
event_saas_backend (port 4000)
        ↓
event_saas_db (PostgreSQL)
```

---

## Troubleshooting

### Port Conflicts
If ports are already in use, modify the docker-compose files to use different ports.

### Database Connection Issues
Ensure the database containers have started before the application containers:
```bash
docker logs event_portal_db    # Web app database
docker logs event_saas_db      # SaaS database
```

### Checking Logs
```powershell
# Web App
docker logs event_portal_backend
docker logs event_portal_frontend

# SaaS
docker logs event_saas_backend
docker logs event_saas_frontend
```

---

## Notes

- Each application is now in a **separate folder** for independent management
  - `event-portal/` - Web application (original portal)
  - `saas-portal/` - SaaS application (separate folder in parent directory)
- Each application has its own isolated database and containers
- No port conflicts between the two applications
- Both can run simultaneously without issues
- Each folder can have independent Git repositories if needed
- Production deployments should use proper secrets management and SSL certificates

## Folder Structure

```
GITHUB REPO/
├── event-portal/          # Web Application Portal
│   ├── backend/
│   ├── frontend/
│   ├── docker-compose-app.yml
│   ├── docker-compose.yml  (includes both, deprecated)
│   ├── run-app.ps1
│   ├── run-both.ps1
│   └── DEPLOYMENT.md
│
└── saas-portal/           # SaaS Application (Separate)
    ├── saas-backend/
    ├── saas-frontend/
    ├── docker-compose.yml
    ├── run-saas.ps1
    ├── .env.example
    └── README.md
```

