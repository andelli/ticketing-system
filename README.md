# IP Core Ticketing System

Internal **NOC IP Core Ticketing & Staff KPI Tracking System** for a mid-sized network operator.
Tracks Tier-2/Tier-3 network engineering work escalated from NOC Helpdesk (`INC`), initiated internally
(`ISR` / `CRQ` / `ACT`), or requested by other divisions via a public self-service portal — with objective,
anti-ticket-farming staff KPIs.

- **Frontend:** React 18 + TypeScript + Vite + Tailwind + shadcn/ui (Radix) + Tremor + Recharts + TanStack Table
- **Backend:** Node.js + TypeScript + Fastify + Prisma (PostgreSQL 16)
- **Storage:** PostgreSQL (data + immutable audit trail) + mounted upload volume (`UPLOAD_DIR`)
- **Realtime:** Server-Sent Events (`/api/events`) for queue/SLA updates
- **Exports:** Manager-only `.xlsx` (ExcelJS) & `.csv` for ticket logs and staff KPI
- **UI language:** English throughout the interface, including networking terms (BGP, ASN, RCA, MTTA, MTTR, SLA, CRQ, ISR, INC, ACT)

---

## Feature map

| Area | Highlights |
|---|---|
| Public portal `/` | Staff login, Division ISR request form (with clipboard paste & attachments), public ticket tracker |
| Dashboard `/overview` | Personal engineer summary (active tickets, SLA, KPI points) + manager operations queue: pending approval, in progress, unassigned |
| Auth & RBAC | JWT, two roles: `ENGINEER`, `MANAGER`; role-based middleware |
| Ticket ID | Configurable pattern (`NOC-{CAT}-{YYYY}{MM}-{SEQ:4}`), **atomic** per-category/period sequence via PostgreSQL upsert |
| Taxonomies | **Customizable** categories via Settings (code, name, color, order, active, requires approval, requires reference); defaults `INC`, `ISR`, `CRQ`, `ACT` |
| State machine | `OPEN → IN_PROGRESS → PENDING ⇄ IN_PROGRESS → RESOLVED → CLOSED` + `REOPENED`; approval gate for ISR/CRQ/ACT |
| SLA / stopwatch | MTTA lock on first start, active work stopwatch, pending pauses, P1/P2 RCA gate, auto-close 24h after resolve, 48h reopen penalty |
| Worklogs | `multipart` uploads, `Ctrl+V` clipboard image paste, inline image lightbox, downloadable file pills |
| Collaboration | Shared tickets with multiple **In Progress By** staff, editable by anyone; KPI points split evenly across workers |
| KPI engine | Weighted output (1/3/5), avg MTTA, avg active MTTR, SLA %, first-time-fix %, RCA compliance %, manager weight override |
| Manager center | Tremor metric cards, root-cause & category charts, KPI leaderboard, exports |
| Operability | Command palette (`Ctrl+K`), emergency P1 quick-log, responsive mobile layout, light/dark theme, immutable audit timeline, webhook alerts |

---

## Repository layout

```
.
├── backend/                 Fastify + Prisma API
│   ├── prisma/
│   │   ├── schema.prisma
│   │   ├── migrations/0_init/migration.sql
│   │   └── seed.ts          realistic demo dataset (1 manager, 4 engineers, 25 tickets)
│   └── src/
│       ├── app.ts, server.ts, jobs.ts
│       ├── routes/          auth, public, tickets, uploads, kpi, dashboard, settings, categories, users, events
│       ├── services/        tickets (state machine), kpi, dashboard, export, ticketQuery
│       └── lib/             ticketId (atomic seq), sla, audit, files, webhook, events
├── frontend/                React SPA
│   └── src/
│       ├── components/      ui (shadcn), tickets, public, layout, Composer, CommandPalette…
│       └── pages/           Landing, Overview, Workspace, Tickets, Dashboard, Settings
├── Dockerfile.backend
├── Dockerfile.frontend
├── Dockerfile.backend.dev
├── Dockerfile.frontend.dev
├── nginx.conf
├── docker-compose.dev.yml
├── docker-compose.staging.yml
├── docker-compose.prod.yml
├── deploy.sh
├── .env.dev.example
├── .env.staging.example
└── .env.prod.example
```

---

## Environments (dev / staging / prod in one repo)

Each environment is fully isolated: its own env file, compose project, volumes, ports and secrets.

| | dev | staging | prod |
|---|---|---|---|
| Compose | `docker-compose.dev.yml` | `docker-compose.staging.yml` | `docker-compose.prod.yml` |
| Env file | `.env.dev` | `.env.staging` | `.env.prod` |
| Template | `.env.dev.example` | `.env.staging.example` | `.env.prod.example` |
| Compose project | `ipcore-ticketing-dev` | `ipcore-ticketing-staging` | `ipcore-ticketing-prod` |
| Volumes | `ipcore_pgdata_dev`, `ipcore_uploads_dev` | `ipcore_pgdata_staging`, … | `ipcore_pgdata_prod`, … |
| Frontend port | `5173` (Vite) | `8080` (Nginx) | `80` (Nginx) |
| Backend | `tsx watch` (hot reload) | `node dist/server.js` | `node dist/server.js` |
| Seeder | on (idempotent) | on (idempotent) | **off** |
| Demo login | on | on | **off** |
| Restart policy | `unless-stopped` | `unless-stopped` | `always` |

The three env files are gitignored (`.env.*`) while the `*.example` templates are tracked, so secrets never leave the machine.

---

## Local development

### Option A — Docker (recommended)

```bash
cp .env.dev.example .env.dev
docker compose --env-file .env.dev -f docker-compose.dev.yml up --build
# Frontend: http://localhost:5173   Backend: http://localhost:4000
```

The dev stack ships Postgres, runs migrations + seeder on boot, and hot-reloads both
backend (`tsx watch`, `./backend/src` mounted) and frontend (Vite HMR, `./frontend/src` mounted).
Both services use `restart: unless-stopped`, so they no longer die with the terminal.

### Option B — native Node

Prerequisites: Node 20+, PostgreSQL 14+.

```bash
# 1) Backend
cd backend
cat > .env <<'EOF'
APP_ENV=development
APP_PORT=4000
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/ipcore?schema=public
JWT_SECRET=dev-only-insecure-secret
ENABLE_SEEDER=true
ENABLE_DEMO_LOGIN=true
UPLOAD_DIR=./uploads
CORS_ORIGIN=*
EOF
npm install
npx prisma generate
npx prisma db push               # or: npx prisma migrate deploy
npx tsx prisma/seed.ts           # FORCE_SEED=true to reset
npm run dev                      # http://localhost:4000

# 2) Frontend (new terminal)
cd frontend
npm install
npm run dev                      # http://localhost:5173 (proxies /api & /uploads to :4000)
```

**Demo credentials** (seed): `manager@ipcore.local` / `Demo123!`, `budi@ipcore.local` / `Demo123!`
(plus rizky/dewi/agus). The demo quick-switcher is controlled by `ENABLE_DEMO_LOGIN`; it is
enabled in the provided dev/staging env templates and always disabled when `APP_ENV=production`.

Production build check:

```bash
cd backend && npm run build
cd frontend && npm run build
```

---

## Deployment (Staging → Production)

```bash
./deploy.sh staging     # http://localhost:8080
./deploy.sh prod        # http://localhost:80 (asks for confirmation)
```

`deploy.sh`:
1. validates Docker + Compose,
2. auto-generates the target env file (`.env.staging` or `.env.prod`) with secure random `JWT_SECRET` & `POSTGRES_PASSWORD` on first run,
3. builds images and starts the isolated stack,
4. waits on `/api/health` and prints status.

Because staging and prod use separate env files, they can run side by side on one host
(ports `8080` vs `80`, separate compose projects, separate volumes, separate secrets).

Staging uses isolated volumes `ipcore_*_staging`, `ENABLE_SEEDER=true` (idempotent — seeds only when empty),
demo login enabled. Production uses isolated `ipcore_*_prod` volumes, `ENABLE_SEEDER=false`, `ENABLE_DEMO_LOGIN=false`,
`restart: always`, and `APP_ENV=production`.

Nginx reverse-proxies `/api`, `/api/events` (SSE, buffering off), `/uploads`, with `client_max_body_size 50M`.

### Production deployment — step by step

1. **Server prerequisites** — Docker Engine, Compose plugin, git, openssl, curl.
   ```bash
   docker --version && docker compose version
   ```

2. **Get the code**
   ```bash
   git clone git@github.com:andelli/ticketing-system.git
   cd ticketing-system
   git log --oneline -3
   ```

3. **Generate `.env.prod`** — `deploy.sh` generates `JWT_SECRET` and `POSTGRES_PASSWORD` automatically
   with `openssl rand`; do **not** paste secrets by hand:
   ```bash
   ./deploy.sh prod init     # creates .env.prod with random secrets and exits (no deploy)
   ```
   Then edit only the non-secret values in `.env.prod`:
   ```ini
   CORS_ORIGIN=                                              # empty = same-origin via nginx
   PUBLIC_BASE_URL=https://tickets.example.com
   BOOTSTRAP_MANAGER_NAME=Manager
   BOOTSTRAP_MANAGER_EMAIL=admin@example.com
   BOOTSTRAP_MANAGER_PASSWORD=ChangeMe_strong_password_min_8   # first MANAGER only
   ```
   Leave `JWT_SECRET` and `POSTGRES_PASSWORD` as generated. If `.env.prod` already exists with empty
   or template placeholder secrets, `deploy.sh` fills them in automatically on the next run.
   > The backend refuses to start when `APP_ENV=production` and `JWT_SECRET` is missing, the
   > insecure default, or shorter than 32 characters. `deploy.sh` always produces a valid value.

4. **Deploy**
   ```bash
   ./deploy.sh prod
   # non-interactive:
   DEPLOY_CONFIRM=yes ./deploy.sh prod
   ```
   This builds the images, starts the isolated `ipcore-ticketing-prod` stack, applies
   `prisma migrate deploy`, creates the first MANAGER from `BOOTSTRAP_MANAGER_*`, and waits on `/api/health`.

5. **Secure the first account** — sign in with the printed credentials, change the password,
   then clear `BOOTSTRAP_MANAGER_PASSWORD` in `.env.prod`.

6. **TLS / public access** — the nginx container listens on `:80`. Put it behind a TLS reverse proxy
   (nginx/Caddy) or a Cloudflare Tunnel pointing at `http://127.0.0.1:80`. Never expose PostgreSQL or
   the backend port publicly; the prod compose only publishes the frontend port.

7. **Verify**
   ```bash
   docker compose --env-file .env.prod -f docker-compose.prod.yml ps
   curl -fsS http://127.0.0.1/api/health
   curl -sI http://127.0.0.1/ | grep -Ei 'content-security|x-frame|strict-transport|x-content-type'
   ```

8. **Update**
   ```bash
   git pull origin main
   ./deploy.sh prod      # rebuild + migrate
   ```

9. **Backups** (schedule via cron)
   ```bash
   docker exec ipcore_db_prod pg_dump -U ipcore ipcore > backup_$(date +%F).sql
   docker run --rm -v ipcore_uploads_prod:/data -v "$PWD":/b alpine tar czf /b/uploads_$(date +%F).tgz /data
   ```

10. **Rollback**
    ```bash
    git log --oneline -10
    git checkout <previous-commit>
    ./deploy.sh prod
    ```
    Database migrations are not rolled back automatically; review `prisma migrate` if the schema changed.

**Post-deploy security checklist**

- `JWT_SECRET` is random and >= 32 chars; `.env.prod` is mode `600`; `POSTGRES_PASSWORD` is strong.
- `ENABLE_DEMO_LOGIN=false` and `ENABLE_SEEDER=false`.
- `CORS_ORIGIN` is empty (same-origin) or an explicit domain list — never `*` in production.
- Only 80/443 (or the tunnel) are public; the database and backend stay internal.
- Bootstrap password changed and `BOOTSTRAP_MANAGER_PASSWORD` cleared.
- Rate limits are active (login 10/min, public ISR 8/min, public uploads 10/min, tracking 30/min);
  adjust if many users share one NAT IP.

### Production with an empty database (no demo data)

Production runs with `ENABLE_SEEDER=false` and its own `ipcore_pgdata_prod` volume, so the DB starts empty.
Migrations are applied automatically by the backend entrypoint.

The first MANAGER is created on the first deploy:

- `deploy.sh prod` generates `.env.prod` with `BOOTSTRAP_MANAGER_EMAIL=admin@ipcore.local` and a random password.
- The initial password is printed once at the end of the deploy output.
- Bootstrap only creates a user when there is **no active MANAGER** yet, so it is safe to run repeatedly.

To choose your own credentials:

```bash
# run once and cancel at the production confirmation so .env.prod is created
./deploy.sh prod
# edit .env.prod
BOOTSTRAP_MANAGER_NAME=Manager Name
BOOTSTRAP_MANAGER_EMAIL=manager@company.com
BOOTSTRAP_MANAGER_PASSWORD=strong-password-min-8-chars
# then deploy
./deploy.sh prod
```

If `.env.prod` already exists from a previous deploy, add the three `BOOTSTRAP_MANAGER_*` variables and deploy again.
After signing in, change the password and clear `BOOTSTRAP_MANAGER_PASSWORD` in `.env.prod`.

To fully reset production data (destructive: removes all tickets, users and attachments):

```bash
docker compose --env-file .env.prod -f docker-compose.prod.yml down
docker volume rm ipcore_pgdata_prod ipcore_uploads_prod
# make sure BOOTSTRAP_MANAGER_EMAIL/PASSWORD are set in .env.prod before redeploying
./deploy.sh prod
```

---

## Key API endpoints

```
POST  /api/auth/login                    GET  /api/auth/me
GET   /api/auth/demo-users               POST /api/auth/demo-login
POST  /api/auth/change-password          (self-service, any authenticated user)
GET   /api/auth/staff                    GET  /api/auth/engineers
POST  /api/public/isr                    GET  /api/public/track/:ticketId

GET   /api/tickets?filters               POST /api/tickets
POST  /api/tickets/emergency             GET  /api/tickets/:id
POST  /api/tickets/:id/{start|pause|resume|resolve|close|reopen}
POST  /api/tickets/:id/approve|weight    PUT  /api/tickets/:id/workers
PATCH /api/tickets/:id/details                    (MANAGER)
POST  /api/tickets/:id/worklogs          GET  /api/tickets/:id/audit
GET   /api/tickets/export?format=xlsx|csv        (MANAGER)

GET   /api/kpi?date_from&date_to         GET  /api/kpi/export?format=  (MANAGER)
GET   /api/overview                      (semua role)
GET   /api/dashboard                     (MANAGER)
GET   /api/settings                      PUT  /api/settings, /api/settings/sla (MANAGER)
GET   /api/categories                    POST/PUT/DELETE /api/categories (MANAGER)
GET   /api/users                         POST/PUT /api/users (MANAGER)
POST  /api/uploads                       GET  /api/events?token=   (SSE)
```

---

## SLA defaults (configurable by Manager)

| Priority | MTTA target | Active MTTR target |
|---|---|---|
| P1 | 15 min | 2 h |
| P2 | 30 min | 4 h |
| P3 | 2 h | 24 h |
| P4 | 4 h | 72 h |

Active MTTR excludes `PENDING` time. SLA compliance is evaluated against `active_work_seconds <= sla_target_seconds`.
