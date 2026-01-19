# Event Portal — Local Docker Starter (Phase 1)

This is a **local development starter kit** for the Event Portal web application.
It runs 3 containers:

- **Postgres** database
- **Backend API** (Node.js / Express)
- **Frontend UI** (React + Vite)

## Prerequisites
- Install Docker Desktop (Windows/Mac) or Docker Engine + Docker Compose (Linux).

## Quick start

1) Unzip this folder
2) In the same folder, create your `.env`:
   ```bash
   cp .env.example .env
   ```
3) Start containers:
   ```bash
   docker compose up --build
   ```
   First run may take a few minutes because the containers install dependencies.

## Log file (terminal output)
To keep a running log of Docker output, use:
```powershell
.\run-dev.ps1
```
Logs are saved to `logs/docker-compose.log`.

## Open the app
- Frontend (landing): http://localhost:5174
- Admin login: http://localhost:5174/admin/login
- Attendee login: http://localhost:5174/login
- Backend health: http://localhost:3001/api/health

## SaaS app (new, multi-tenant)
We now scaffold a new Next.js + NestJS SaaS app alongside the legacy Event Portal.

### Start SaaS containers
```bash
docker compose up --build -d saas_db saas_backend saas_frontend
```

### SaaS URLs
- SaaS Frontend: http://localhost:4001
- SaaS Backend: http://localhost:4000/api/v1/auth/me

### SaaS database migrations (first run)
```bash
docker compose exec saas_backend npx prisma generate
docker compose exec saas_backend npx prisma migrate dev --name init
docker compose exec saas_backend npx prisma db seed
```

## Admin seed email
The starter seeds a single admin email for magic-link login:
- Default: `admin@event.skillyak.com`
- Change via `.env` -> `ADMIN_SEED_EMAIL`

## Admin password login
Admin can also log in with username + password:
- Default username: `admin`
- Default password: `admin123`
- Change via `.env` -> `ADMIN_SEED_USERNAME` and `ADMIN_SEED_PASSWORD`
- You can update admin credentials from the Admin Settings screen after login

## SMTP (magic link email)
- Configure SMTP from the Admin Settings screen.
- If SMTP is not configured, the backend logs the magic link to the server console.

## Multi-event support
- Admins can create new events and switch which event they manage from the Admin → Event tab.
- The public landing page uses the event marked as Public (Set public button).
- If the same email exists in multiple events, attendees select which event to log in to.
- People are shared globally; each event keeps its own enrollment, logistics, documents, and badges.

## What you get (starter features)
- A themed landing page placeholder
- A live countdown (default: Feb 5, 2026 09:00 Asia/Kolkata)
- Backend API endpoint that returns event settings

## Next steps for your developer
- Replace placeholder UI with full Admin + Attendee dashboards
- Add authentication (email magic link), file uploads, QR badges, etc.
- Extend database schema beyond `event_settings`

## Stop containers
```bash
docker compose down
```

## Reset database (DANGER: deletes local data)
```bash
docker compose down -v
```
