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

> Konteks lengkap proyek, keputusan, dan riwayat perubahan: [CONTEXT.md](./CONTEXT.md)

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
├── nginx.conf
├── docker-compose.staging.yml
├── docker-compose.prod.yml
├── deploy.sh
├── CONTEXT.md
└── .env.example
```

---

## Local development

Prerequisites: Node 20+, PostgreSQL 14+.

```bash
# 1) Backend
cd backend
cp ../.env.example .env          # then set DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/ipcore?schema=public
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
(plus rizky/dewi/agus). Demo quick-switcher is enabled only when `APP_ENV=staging|development`.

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
2. auto-generates `.env` with secure random `JWT_SECRET` & `POSTGRES_PASSWORD` on first run,
3. builds images and starts the isolated stack,
4. waits on `/api/health` and prints status.

Staging uses isolated volumes `ipcore_*_staging`, `ENABLE_SEEDER=true` (idempotent — seeds only when empty),
demo login enabled. Production uses isolated `ipcore_*_prod` volumes, `ENABLE_SEEDER=false`, `restart: always`,
and `APP_ENV=production` (demo login disabled).

Nginx reverse-proxies `/api`, `/api/events` (SSE, buffering off), `/uploads`, with `client_max_body_size 50M`.

### Production dengan database kosong (tanpa data demo)

Production memakai `ENABLE_SEEDER=false` dan volume `ipcore_pgdata_prod` yang terpisah, jadi DB dimulai kosong. Migration dijalankan otomatis oleh entrypoint backend.

Manager pertama dibuat otomatis saat deploy pertama:

- `deploy.sh prod` membuat `.env` dengan `BOOTSTRAP_MANAGER_EMAIL=admin@ipcore.local` dan password acak.
- Password awal dicetak sekali di akhir proses deploy.
- Bootstrap hanya membuat user jika **belum ada MANAGER aktif**; aman dijalankan berulang.

Jika ingin email/password sendiri:

```bash
# jalankan sekali, batalkan saat konfirmasi production agar .env terbentuk
./deploy.sh prod
# edit .env
BOOTSTRAP_MANAGER_NAME=Nama Manager
BOOTSTRAP_MANAGER_EMAIL=manager@perusahaan.com
BOOTSTRAP_MANAGER_PASSWORD=password-kuat-minimal-8-karakter
# lalu deploy
./deploy.sh prod
```

Jika `.env` sudah ada dari deploy sebelumnya, tambahkan tiga variabel `BOOTSTRAP_MANAGER_*` lalu jalankan ulang deploy. Setelah login, ganti password dan kosongkan `BOOTSTRAP_MANAGER_PASSWORD` di `.env`.

Untuk reset total data production (hati-hati, menghapus semua tiket/user/attachment):

```bash
docker compose --env-file .env -f docker-compose.prod.yml down
docker volume rm ipcore_pgdata_prod ipcore_uploads_prod
# pastikan BOOTSTRAP_MANAGER_EMAIL/PASSWORD terisi di .env sebelum deploy ulang
./deploy.sh prod
```

---

## Key API endpoints

```
POST  /api/auth/login                    GET  /api/auth/me
GET   /api/auth/demo-users               POST /api/auth/demo-login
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
