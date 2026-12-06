# IP Core Ticketing System — Project Context

> Dokumen konteks tunggal untuk proyek di `/opt/its`.
> Snapshot: **2026-12-03**. Jika ada perbedaan, kode di repo adalah sumber kebenaran.
> Repo ini **bukan git repository** (tidak ada `.git`), jadi perubahan tidak tercatat sebagai commit.

---

## 1. Ringkasan Produk

Sistem tiket internal **NOC IP Core** untuk pekerjaan Tier-2/Tier-3:

- tiket yang dieskalasi dari NOC Helpdesk (`INC`),
- pekerjaan yang dimulai internal (`ISR`, `CRQ`, `ACT`),
- permintaan dari divisi lain lewat portal publik.

Tujuan utama: antrian kerja yang jelas, SLA transparan, stopwatch kerja aktif, pause yang terukur, audit trail immutable, dan KPI staff berbobot yang tidak memberi reward untuk ticket farming.

UI is fully in **English**; networking terms remain standard (`BGP`, `ASN`, `RCA`, `MTTA`, `MTTR`, `SLA`, `CRQ`, `ISR`, `INC`, `ACT`).

---

## 2. Stack & Runtime

| Layer | Teknologi |
|---|---|
| Frontend | React 18, TypeScript, Vite 5, Tailwind CSS, shadcn/ui (Radix), Tremor, Recharts, TanStack Table, TanStack Query, React Router 6 |
| Backend | Node.js 24, TypeScript, Fastify 5, Prisma 6, Zod, bcryptjs |
| Database | PostgreSQL (lokal: `ipcore` di `127.0.0.1:5432`) |
| Realtime | Server-Sent Events `/api/events?token=` |
| Export | ExcelJS (`.xlsx`) dan CSV |
| File storage | filesystem via `UPLOAD_DIR`, maks 25 MB/file |
| Auth | JWT 12 jam, role `ENGINEER` / `MANAGER` |
| Deploy | Docker Compose staging/prod + Nginx, Cloudflare Tunnel untuk akses publik |

Port lokal saat ini:

- Backend: `http://127.0.0.1:4000`
- Frontend: `http://127.0.0.1:5173`
- Frontend dev mem-proxy `/api` dan `/uploads` ke backend.

---

## 3. Struktur Repo & File Penting

```
/opt/its
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma          # skema aktif (tanpa device/handover)
│   │   ├── migrations/0_init/     # baseline bersih, sudah di-squash
│   │   └── seed.ts                # demo: 1 manager, 4 engineer, 25 tiket
│   └── src/
│       ├── app.ts                 # registrasi route, auth hook, error handler
│       ├── bootstrap.ts           # bootstrap MANAGER pertama untuk DB kosong
│       ├── server.ts
│       ├── jobs.ts                # SLA warning / auto-close / dsb.
│       ├── routes/                # auth, public, tickets, uploads, kpi,
│       │                          # dashboard, overview, settings, categories, users, events
│       ├── services/              # tickets (state machine), kpi, dashboard, overview,
│       │                          # export, ticketQuery
│       └── lib/                   # ticketId, sla, audit, files, webhook, events
├── frontend/
│   └── src/
│       ├── components/
│       │   ├── layout/AppShell.tsx
│       │   ├── tickets/NewTicketDialog.tsx
│       │   ├── tickets/TicketDetail.tsx
│       │   ├── public/{LoginForm,IsrForm,TrackerForm}.tsx
│       │   ├── settings/UsersPanel.tsx
│       │   ├── settings/CategoriesPanel.tsx
│       │   ├── ui/*               # primitives shadcn
│       │   ├── Composer.tsx, CommandPalette.tsx, EmergencyDialog.tsx
│       │   └── ticket-badges.tsx
│       ├── pages/                 # Landing, Overview, Workspace, Tickets, Dashboard, Settings
│       ├── lib/                   # api, auth, theme, types, utils
│       └── index.css              # semantic light/dark tokens
├── Dockerfile.backend
├── Dockerfile.frontend
├── docker-compose.staging.yml
├── docker-compose.prod.yml
├── nginx.conf
├── deploy.sh
├── design.md                      # referensi TouchFlow
├── README.md
├── .env.example
└── CONTEXT.md                     # dokumen ini
```

---

## 4. Menjalankan & Operasional

### Development lokal

```bash
# Backend
cd /opt/its/backend
npx prisma generate
npx prisma db push          # atau migrate deploy
npx tsx prisma/seed.ts      # FORCE_SEED=true untuk reset data
npm run dev                 # :4000

# Frontend
cd /opt/its/frontend
npm install
npm run dev                 # :5173
```

Saat sesi terakhir, kedua server dijalankan via `nohup`:

```bash
# log
/tmp/its-backend.log
/tmp/its-frontend.log
```

### Cloudflare Tunnel

Vite dikonfigurasi dengan:

- `server.host = 0.0.0.0`
- `server.allowedHosts = ['its.andeli.my.id', '.andeli.my.id', 'localhost', '127.0.0.1']`
- HMR via `wss` port `443`

Tujuannya agar Host header dari Cloudflare Tunnel (`its.andeli.my.id`) tidak ditolak Vite.

### Docker / staging / production

```bash
./deploy.sh staging   # http://localhost:8080
./deploy.sh prod      # http://localhost:80
```

`deploy.sh` membuat `.env` dengan `JWT_SECRET` dan `POSTGRES_PASSWORD` acak saat pertama kali, build image, start stack, lalu health check. Staging memakai volume terpisah dan seeder idempotent; production mematikan demo login dan seeder.

### Production dengan DB kosong (tanpa seed)

Production memakai `ENABLE_SEEDER=false` dan volume `ipcore_pgdata_prod`, sehingga database mulai kosong. Migration dijalankan otomatis oleh `docker-entrypoint.sh` (`prisma migrate deploy`, fallback `db push`).

Manager pertama dibuat oleh `backend/src/bootstrap.ts` (dijalankan entrypoint sebelum API start) jika tiga env ini diisi:

```env
BOOTSTRAP_MANAGER_NAME=IP Core Manager
BOOTSTRAP_MANAGER_EMAIL=admin@ipcore.local
BOOTSTRAP_MANAGER_PASSWORD=password-kuat-minimal-8-karakter
```

Perilaku bootstrap:

- Hanya membuat user jika **belum ada MANAGER aktif**.
- Aman dijalankan berulang; jika manager sudah ada, bootstrap skip.
- Password di-hash bcrypt; password tidak dicetak di log container.
- `deploy.sh prod` pertama kali meng-generate email `admin@ipcore.local` + password acak, dan mencetak password sekali di akhir deploy.

Untuk kredensial sendiri: jalankan `./deploy.sh prod`, batalkan saat konfirmasi (agar `.env` terbentuk), edit tiga variabel di `.env`, lalu jalankan lagi. Jika `.env` sudah ada, tambahkan variabel tersebut dan deploy ulang.

Reset total data production (menghapus user/tiket/attachment):

```bash
docker compose --env-file .env -f docker-compose.prod.yml down
docker volume rm ipcore_pgdata_prod ipcore_uploads_prod
# pastikan BOOTSTRAP_MANAGER_EMAIL/PASSWORD terisi di .env sebelum deploy ulang
./deploy.sh prod
```

Entrypoint juga menjalankan seeder hanya saat `ENABLE_SEEDER=true` (staging). Production tidak pernah menjalankan seed demo.

### Akun demo seed

| Role | Email | Password |
|---|---|---|
| MANAGER | `manager@ipcore.local` | `Demo123!` |
| ENGINEER | `budi@ipcore.local` | `Demo123!` |
| ENGINEER | `rizky@ipcore.local` | `Demo123!` |
| ENGINEER | `dewi@ipcore.local` | `Demo123!` |
| ENGINEER | `agus@ipcore.local` | `Demo123!` |

Demo quick-login hanya aktif saat `APP_ENV=development|staging`.

---

## 5. Domain & Aturan Bisnis

### Role

- `ENGINEER`: membuat/mengerjakan tiket, worklog, start/pause/resume/resolve/close/reopen, atur In Progress By.
- `MANAGER`: semua akses engineer + approve ISR/CRQ/ACT, override bobot, KPI, dashboard, export, settings, user management.

### Shared tickets & In Progress By

Semua tiket bersifat shared; tidak ada satu assignee tetap. Relasi `TicketWorker` menyimpan banyak staff per tiket. Siapa pun yang login dapat mengubah daftar **In Progress By** lewat `PUT /api/tickets/:id/workers`. Start work otomatis menambahkan user yang memulai. KPI poin tiket dibagi rata ke worker ber-role `ENGINEER`; `MANAGER` yang ikut mengerjakan tidak mengurangi porsi engineer.

### Kategori

Kategori sekarang **data-driven** lewat model `TicketCategory`, bukan enum hardcoded. Manager dapat menambah, mengubah nama/warna/urutan, menonaktifkan, atau menghapus kategori (hanya jika belum dipakai tiket). Kode kategori dipakai pada Ticket ID dan tidak dapat diubah.

Default seed:

- `INC` — Incident, wajib referensi (CS ID atau Helpdesk ID), tanpa approval.
- `ISR` — Internal Service Request, butuh approval.
- `CRQ` — Change Request, butuh approval.
- `ACT` — Activity / pekerjaan internal, butuh approval.

Setiap kategori punya flag `requiresApproval` dan `requiresReference` yang menentukan workflow form dan tombol start.

### State machine

```
OPEN → IN_PROGRESS → PENDING ⇄ IN_PROGRESS → RESOLVED → CLOSED
                     ↘ REOPENED (dari CLOSED/RESOLVED)
```

- `ISR`/`CRQ`/`ACT` melewati approval manager (`PENDING_APPROVAL → APPROVED/REJECTED`).
- P1/P2 punya gate RCA sebelum close.
- Auto-close 24 jam setelah `RESOLVED`.
- Reopen memberi penalti 48 jam.

### Ticket ID

Default: `NOC-{CAT}-{YYYY}{MM}-{SEQ:4}`.
Sequence atomic per kategori/periode memakai PostgreSQL upsert, dapat diubah manager lewat Settings.

### SLA

| Priority | MTTA | Active MTTR |
|---|---|---|
| P1 | 15 menit | 2 jam |
| P2 | 30 menit | 4 jam |
| P3 | 2 jam | 24 jam |
| P4 | 4 jam | 72 jam |

- `active_work_seconds` tidak menghitung waktu `PENDING`.
- SLA dianggap MET jika `active_work_seconds <= sla_target_seconds`.
- MTTA terkunci saat tiket pertama kali di-start.

### KPI

- Bobot kompleksitas `1 / 3 / 5`; manager bisa override dengan alasan.
- Metrik: weighted output, avg MTTA, avg active MTTR, SLA compliance, first-time-fix, RCA compliance.
- Tidak ada reward untuk volume tiket mentah (anti ticket farming).

### Audit & realtime

- `AuditLog` immutable untuk perubahan tiket, approval, override bobot, dan user management.
- SSE meng-invalidate cache React Query untuk tiket/dashboard/KPI.
- `POST /api/tickets/emergency` untuk quick-log P1.
- Worklog mendukung upload file dan paste screenshot (`Ctrl+V`).

---

## 6. Aturan Form & Validasi (penting)

### Public ISR (`/`)

Field: nama, divisi, email, judul, deskripsi, **Service ID** dan **Work Order Number** (terpisah, wajib minimal salah satu), lampiran.

- Prioritas **tidak dapat ditentukan pemohon**; tiket ISR publik default `P3` dan manager dapat mengubahnya saat review.
- Service ID dan Work Order Number wajib diisi minimal salah satu; manager dapat mengoreksi/melengkapinya lewat `PATCH /api/tickets/:id/details`.
- Tidak ada field teknis: device, interface, remote ASN, circuit ID, IP prefix.
- Placeholder Service ID / Work Order bersifat umum (tanpa contoh nomor).
- Divisi memakai 4 direktorat:
  - Direktorat Operasional
  - Direktorat Infrastruktur
  - Direktorat Komersil
  - Direktorat Technical

### Internal ticket (`NewTicketDialog`)

Field: kategori, prioritas, bobot, referensi, judul, deskripsi, lampiran.

- Requester tidak diisi manual; tiket internal menampilkan **Created by** dari user pembuat.
- Untuk kategori dengan `requiresReference` (default `INC`): **minimal salah satu** dari Customer Service ID atau Helpdesk Ticket ID.
  - Helpdesk Ticket ID opsional jika Service ID sudah diisi.
  - Berlaku juga di backend (`services/tickets.ts`) dan Emergency P1.
- Label tidak lagi memakai `*` pada kedua referensi; ada helper “Minimal salah satu referensi wajib diisi.”
- Placeholder: `Nomor Service ID` dan `Nomor tiket Helpdesk`, tanpa contoh kode.

### User management (`Settings → Users & Role`)

- MANAGER only.
- Create/edit user: nama, email, password, role `ENGINEER|MANAGER`, divisi, status aktif.
- Divisi: `NOC IP Core` + 4 direktorat.
- Reset password lewat field password saat edit (kosongkan jika tidak diubah).
- Password di-hash bcrypt.
- Guard server-side:
  - tidak bisa menonaktifkan akun sendiri,
  - tidak bisa menurunkan role sendiri,
  - minimal harus ada satu MANAGER aktif.
- User tidak dihapus permanen; dinonaktifkan (`active=false`).
- Setiap request terautentikasi mengecek ulang user dari DB, sehingga deaktivasi/perubahan role langsung berlaku tanpa menunggu JWT expired.

---

## 7. Halaman & Fitur UI

### Landing `/`

- Hero ringkas: **“Ticketing IP Core”** + satu baris deskripsi.
- Tiga tab: Login Staff, Request ISR, Cek Status.
- Theme toggle light/dark.
- Copy marketing panjang (“Kendali penuh insiden…”, “Emergency P1 quick-log”, “Immutable audit trail”) sudah dihapus.

### Dashboard `/overview`

Halaman ringkasan untuk semua role. Engineer melihat dashboard personal; manager melihat antrian operasional.

- Engineer: tiket aktif, SLA compliance, poin KPI, MTTA/MTTR, FTF, RCA, daftar tiket aktif, tiket yang mendekati/melewati SLA, dan ringkasan antrian tim.
- Manager: kartu **Perlu Approval**, **Sedang Berjalan**, **Belum Diambil**, dan **SLA At Risk**, plus tiga daftar tiket terpisah agar approval vs pekerjaan berjalan tidak tercampur.
- “Belum Diambil” hanya berisi tiket OPEN/REOPENED yang belum butuh approval, sehingga tidak duplikat dengan daftar approval.
- Engineer diarahkan ke `/overview` setelah login; manager tetap ke `/dashboard` (Command Center), dan bisa membuka Dashboard Operasional dari nav.

### Antrian Kerja `/workspace`

Fokus: antrian tiket aktif dan eksekusi (start/pause/resume/resolve/close, worklog, detail).

- Default hanya tiket aktif.
- Baris 3-line ringkas; kategori, prioritas, SLA, status, In Progress By.
- Filter cepat: Aktif, Tiket Saya, Belum Diambil, Perlu Approval, Menunggu Eksternal.
- Tab kategori mengikuti konfigurasi `TicketCategory` (aktif), bukan daftar hardcoded.
- Tombol **+ Baru** hanya ada di queue workspace; tombol “Buat Tiket Baru” di sidebar sudah dihapus.
- Panel detail desktop bisa di-collapse lewat tombol “Sembunyikan detail”; saat tertutup list memakai lebar penuh dan tombol “Tampilkan detail” muncul jika ada tiket terpilih.
- Mobile: daftar dulu, buka detail full-screen dengan tombol Kembali.

### Arsip Tiket `/tickets`

Fokus: histori semua status (termasuk CLOSED), pencarian, filter lanjutan, dan export (MANAGER). Bukan antrian kerja aktif.

- Tabel master 6 kolom: tiket, prioritas, status, engineer, SLA, dibuat.
- Search + filter status/kategori (utama), prioritas/worker/tanggal (lanjutan).
- Pagination client-side; fetch sampai 200 baris.
- Export XLSX/CSV manager-only.
- **Perbaikan penting:** data tabel di-memoize (`tableData`) agar TanStack Table tidak menerima array kosong baru setiap render saat query pending; sebelumnya ini menyebabkan freeze saat filter.

### Dashboard `/dashboard` (manager)

- Tab **Ringkasan**: metric cards, P1/P2 aktif, SLA compliance, avg MTTR, approaching breach, KPI leaderboard.
- Tab **Analitik**: root-cause chart, **Kategori Aktif** donut, dan ringkasan kategori/prioritas/status.
- Tidak ada chart “Top Affected Core Devices”.

### Settings `/settings` (manager)

Tab yang tersisa:

1. Ticket ID format
2. SLA Targets
3. Kategori (custom code/nama/warna/urutan/aktif/approval/referensi)
4. Users & Role
5. Webhook (Telegram/Slack)

Tab **Core Devices sudah dihapus**.

### Command palette

- `Ctrl/Cmd + K`.
- Mencari tiket berdasarkan Ticket ID, judul, Helpdesk ID, Customer Service ID, IP prefix, Circuit ID.
- Aksi cepat: buat tiket, emergency P1, workspace, semua tiket, command center, settings.

---

## 8. API Surface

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

Endpoint yang sudah **tidak ada**:

- `/api/handover`
- `/api/devices`

---

## 9. Export Tiket (kolom aktif)

Export manager-only, CSV/XLSX, mengikuti filter yang aktif:

```
Ticket ID, Category, Priority, Title, Status, Requester, Requester Division,
In Progress By, Helpdesk Ticket ID, Customer Service ID, Circuit ID,
Created At, Acknowledged At, Resolved At, Closed At,
MTTA (Minutes), Active Work / MTTR (Minutes), Total Pending (Minutes),
Pending Reasons History, SLA Target (Minutes), SLA Result (MET/BREACHED),
Complexity Weight (Final), Reopen Count, Root Cause Category, RCA Summary, Action Taken
```

Tidak ada kolom Device Hostname, Interface, Remote ASN. `Circuit ID` masih dipertahankan; `IP Prefix` sudah dihapus.

---

## 10. UI/UX & Design System

Mengacu `design.md` “TouchFlow”, diadaptasi dari Next.js ke Vite + Tailwind dan dibuat mendukung dua tema.

### Token warna

- Primary blue `#3B82F6`
- Coral `#F97171`
- Mint `#34D399`
- Warning `#FBBF24`
- Error `#EF4444`
- Light: background putih, surface `#F9FAFB`
- Dark: background `#09090B`, surface/card `#121215`, border `#27272A`

Warna memakai **CSS variables semantik** (`background`, `surface`, `card`, `border`, `foreground`, `muted`, dll.) di `index.css` + Tailwind config, bukan hardcode per komponen.

### Tipografi

- Heading: **Figtree**
- Body: **DM Sans**
- Mono (Ticket ID/prefix/timer): **Roboto Mono**

### Prinsip UI

- Minimalis: hanya informasi penting; detail teknis di balik tab/toggle.
- Touch target minimal 44px; input 48px.
- Responsif penuh: drawer mobile, workspace list/detail, tabel scroll, dialog stack.
- Light & dark mode dengan toggle; pilihan disimpan di `localStorage`, default mengikuti `prefers-color-scheme`.
- Action labels in English; networking terms remain standard.

---

## 11. Database & Migration

Status saat ini:

- Schema bersih: **tidak ada** `CoreDevice`, `ShiftHandover`, `deviceHostname`, `interface`, `remoteAsn`.
- `Shift` enum dan tabel `ShiftHandover` sudah di-drop.
- Kolom `Circuit ID` tetap ada; `IP Prefix` sudah dihapus.
- Baseline `0_init` sesuai schema sebelum kategori dinamis; migration `20261203201658_configurable_categories` mengubah `Ticket.category` enum → TEXT (data lama dipertahankan dengan cast), menghapus enum `Category`, membuat `TicketCategory`, dan mengisi 4 kategori default.
- `npx prisma migrate status` → **Database schema is up to date**.
- Model aktif: `User`, `Setting`, `TicketCategory`, `TicketSequence`, `Ticket`, `Worklog`, `Attachment`, `PendingLog`, `AuditLog`.

Catatan: baseline migration dibuat karena sebelumnya tidak ada riwayat migrate yang benar-benar diterapkan (DB lokal dibentuk via `db push`). Jika ada environment lain yang sudah menerapkan migration lama, environment tersebut perlu di-reset atau dibuat migration transisi tersendiri.

### Seed

- 1 MANAGER, 4 ENGINEER, 25 tiket demo.
- Tidak membuat device registry.
- Tidak membuat shift handover.
- Tidak menulis field device/interface/remote ASN.
- Seed dapat dijalankan ulang dengan `FORCE_SEED=true`.

---

## 12. Fitur yang Sudah Dihapus

### Shift Handover

Dihapus end-to-end:

- halaman, route `/handover`, menu, command palette,
- endpoint `/api/handover`,
- model `ShiftHandover`, enum `Shift`, relasi User/Ticket,
- seed notes handover,
- tipe frontend `ShiftHandover`, `Shift`, field `handovers`/`handoverNote`,
- response detail tiket tidak lagi menyertakan `handovers`,
- tabel & enum di database sudah drop.

Catatan: indikator “Shift Pagi/Sore/Malam” di header tetap ada; **Shift Workload Heatmap** sudah dihapus dari dashboard.

### Shift Workload Heatmap

Dihapus dari tab Analitik dan response `/api/dashboard`. Data heatmap sebelumnya diturunkan dari tiket, jadi tidak ada tabel/kolom database yang perlu dihapus.

### Core Devices & field teknis

Dihapus end-to-end:

- Settings → Core Devices,
- endpoint `/api/devices`,
- model `CoreDevice` + tabel DB,
- kolom Ticket `deviceHostname`, `interface`, `remoteAsn`,
- input form internal, emergency, dan public ISR,
- export columns,
- ticket detail (Info Teknis),
- pencarian server & command palette,
- dashboard chart “Top Affected Core Devices” (diganti “Kategori Aktif”),
- seed fields & device seeding.

Catatan: teks demo seperti tiket “Otomasi Backup Config Harian Core Devices” tetap ada karena itu **isi/judul tiket**, bukan field atau fitur device registry.

---

## 13. Pembersihan Teknis Terakhir

- Hapus import tidak terpakai di frontend/backend.
- Hapus komponen `ui/tooltip.tsx` dan `ui/skeleton.tsx` yang tidak dipakai.
- Hapus dependency `@radix-ui/react-popover` dan `@radix-ui/react-tooltip`.
- Hapus export util yang tidak dipakai: `formatDate`, `PRIORITY_LABEL`, `STATUS_LABEL`, `APPROVAL_LABEL`, `useRole`.
- Perbaiki seed: hapus `devices.length` log, field device/iface/asn, handover block; `requester` dibuat opsional; seed sekarang lolos typecheck.
- Hapus folder `.run` berisi log lama.
- Tidak ada lagi referensi `handover`, `deviceHostname`, `remoteAsn`, `CoreDevice`, atau `/api/devices` di source code.
- Satu-satunya sisa kata “Shift Handover” ada di `.commandcode/taste/taste.md` (catatan preferensi yang dikelola sistem; jangan diedit manual).

---

## 14. Bug / Insiden yang Pernah Terjadi & Solusinya

| Masalah | Penyebab | Solusi |
|---|---|---|
| Cloudflare Tunnel diblokir Vite | Host header `its.andeli.my.id` tidak diizinkan | `server.allowedHosts` + HMR `wss:443` |
| UI terlalu kompleks | Terlalu banyak info teknis tampil | Simplifikasi layout, detail di balik tab |
| Mobile berantakan | Layout desktop dipaksa | Drawer, workspace list/detail, form stack, tabel scroll |
| Dark mode tidak konsisten | Banyak warna hardcoded | Semantic CSS variables + varian dark |
| Shift handover tidak dibutuhkan | Scope berubah | Dihapus end-to-end |
| Field teknis tidak dibutuhkan | Scope berubah | Dihapus dari form, export, detail, DB |
| Filter “Semua Tiket” freeze | `useReactTable` menerima array kosong baru setiap render saat query pending | Data tabel di-memoize (`useMemo`) |
| Tooltip tidak terbaca di dark mode | `bg-ink` + `text-white` | Diganti `bg-foreground text-background` (tooltip kemudian dihapus karena tak terpakai) |
| Perubahan role/deaktivasi user tidak langsung berlaku | JWT masih membawa role lama | Auth hook membaca ulang user dari DB setiap request |
| Parallel edit saling menimpa | Dua edit ke file yang sama dalam satu batch | Edit file yang sama dilakukan berurutan |

---

## 15. Verifikasi Terakhir

Per snapshot ini:

```bash
cd backend && npx tsc --noEmit                    # lolos
cd backend && npx prisma validate                 # valid
cd backend && npx prisma migrate status           # up to date
npx tsc ... prisma/seed.ts                        # lolos
cd frontend && npx tsc --noEmit                   # lolos
cd frontend && npm run build                      # lolos
cd backend && npm run build                       # lolos, menghasilkan dist/bootstrap.js
```

Bootstrap manager diuji pada database terpisah (`ipcore_bootstrap_test`): `migrate deploy` membuat schema, bootstrap membuat MANAGER pertama, dan run kedua ter-skip karena sudah ada MANAGER aktif. Database uji dihapus setelahnya.

Kategori dinamis diuji melalui API: create/update/delete kategori custom, guard MANAGER, validasi `requiresReference`, approval otomatis `PENDING_APPROVAL`, dan penolakan hapus kategori yang masih dipakai. Migration kategori mempertahankan seluruh data tiket lama (26 tiket) dan mengisi 4 kategori default.

Dashboard `/overview` diuji untuk kedua role: engineer mendapat ringkasan personal (tiket aktif, SLA, KPI), manager mendapat antrian terpisah — 5 perlu approval, 2 sedang berjalan, 3 belum diambil — dengan “Belum Diambil” tidak menduplikasi tiket approval.

Runtime:

- `GET /api/health` → `{"status":"ok"}`
- `GET /api/tickets/export?format=csv` → header bersih tanpa device/interface/remote ASN
- `GET /api/devices` → 404
- `GET /api/tickets/:id` → tidak ada key `handovers`
- Browser: filter search + status di `/tickets` berjalan tanpa freeze
- Browser: Settings hanya menampilkan Ticket ID / SLA Targets / Users & Role / Webhook
- Browser: dashboard tab Analitik menampilkan “Kategori Aktif”, bukan “Top Affected Core Devices”
- Browser: detail tiket tidak menampilkan Device / Interface / Remote ASN
- Browser viewport 390×844: landing, workspace, tickets, dashboard tanpa horizontal overflow

---

## 16. Keputusan & Trade-off

- Monorepo TypeScript (Fastify + React) untuk menghindari split stack Go/Node.
- JWT disimpan di `localStorage` (`ipcore_token`, `ipcore_user`); sederhana, cocok untuk internal tool.
- SSE memakai token di query string karena `EventSource` tidak bisa mengirim header Authorization.
- User tidak dihapus permanen agar histori tiket/audit tetap utuh; gunakan deaktivasi.
- Satu user bisa menjadi MANAGER; guard menjaga minimal satu manager aktif.
- `page_size=200` untuk tabel “Semua Tiket” dan pagination client-side; cukup untuk volume NOC saat ini.
- `Circuit ID` dipertahankan karena masih relevan sebagai referensi tiket; `IP Prefix` sudah dihapus dari skema dan UI.
- Migration history disquash karena belum ada deployment yang memakai migration lama.

---

## 17. Known Gaps / Belum Ada

- Belum ada automated test (unit/integration/e2e) dan CI pipeline.
- Belum ada self-service “lupa password”; reset password hanya oleh manager.
- Belum ada halaman profil/ubah password untuk user sendiri.
- Belum ada UI audit log global untuk perubahan user (data audit sudah ditulis ke DB).
- Belum ada rate limiting/login throttling eksplisit.
- Notifikasi hanya webhook (Telegram/Slack), belum email.
- Export besar masih dimuat penuh di memori.
- Demo quick-login harus tetap dimatikan di production (`APP_ENV=production`).
- Tidak ada git repository; disarankan `git init` sebelum kolaborasi/deploy.

---

## 18. Catatan untuk Agent/Developer Berikutnya

1. **Jangan** mengembalikan field Device Hostname / Interface / Remote ASN ke form, export, detail, atau schema tanpa permintaan eksplisit.
2. **Jangan** menambahkan kembali Shift Handover.
3. Untuk kategori dengan `requiresReference`, referensi wajib divalidasi sebagai “salah satu”, bukan “keduanya”.
4. Pertahankan empat direktorat pada form ISR.
5. Pertahankan semantic color tokens; jangan hardcode warna light-only.
6. Uji layout di viewport 390px dan mode dark setiap kali mengubah UI.
7. Untuk tabel TanStack, memoize data agar tidak mengirim array baru setiap render.
8. Edit file yang sama secara berurutan, jangan paralel.
9. Jangan mengedit `.commandcode/taste/*`.
10. Setelah perubahan: jalankan typecheck backend/frontend, build frontend, dan cek `/api/health`.

---

## 19. Perintah Cepat

```bash
# cek kesehatan
curl -s http://127.0.0.1:4000/api/health

# typecheck
cd /opt/its/backend && npx tsc --noEmit
cd /opt/its/frontend && npx tsc --noEmit

# build
cd /opt/its/frontend && npm run build

# prisma
cd /opt/its/backend
npx prisma validate
npx prisma migrate status
npx prisma db push

# seed reset (hati-hati: menghapus data)
cd /opt/its/backend && FORCE_SEED=true npx tsx prisma/seed.ts

# restart dev server
kill $(lsof -t -i:4000) 2>/dev/null
cd /opt/its/backend && nohup npm run dev > /tmp/its-backend.log 2>&1 &

kill $(lsof -t -i:5173) 2>/dev/null
cd /opt/its/frontend && nohup npm run dev > /tmp/its-frontend.log 2>&1 &
```
