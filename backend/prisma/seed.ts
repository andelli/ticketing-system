import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient, type Category, type Priority, type TicketStatus } from '@prisma/client';
import { generateTicketId, DEFAULT_TICKET_ID_FORMAT } from '../src/lib/ticketId.js';

const prisma = new PrismaClient();
const now = new Date();
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const SLA: Record<Priority, { mtta: number; target: number }> = {
  P1: { mtta: 15, target: 120 },
  P2: { mtta: 30, target: 240 },
  P3: { mtta: 120, target: 1440 },
  P4: { mtta: 240, target: 4320 },
};

interface SeedTicket {
  cat: Category;
  pri: Priority;
  title: string;
  desc: string;
  status: TicketStatus;
  csid?: string;
  hdid?: string;
  circuit?: string;
  prefix?: string;
  requester?: string;
  division?: string;
  email?: string;
  external?: boolean;
  assignee: number | null;
  complexity: number;
  mttaMin: number;
  activeMin: number;
  pendingMin?: number;
  pendingReason?: string;
  rootCause?: string;
  rca?: string;
  action?: string;
  createdAgoHours?: number;
  resolvedAgoHours?: number;
  closeDelayHours?: number;
  reopenCount?: number;
  approval?: 'APPROVED' | 'PENDING_APPROVAL' | 'REJECTED';
  weightOverride?: number;
  overrideReason?: string;
}

const specs: SeedTicket[] = [
  { cat: 'INC', pri: 'P1', title: 'BGP Session Down dengan Upstream Telin AS7713', desc: 'Sesi BGP ke upstream Telin (AS7713) down sejak 09:12. Semua prefix customer tidak teradvertise. Dampak luas ke layanan B2B.', status: 'CLOSED', csid: 'CS-2026-00123', hdid: 'HD-881234', rootCause: 'Upstream', assignee: 0, complexity: 5, mttaMin: 6, activeMin: 78, resolvedAgoHours: 50, closeDelayHours: 3, rca: 'Sesi BGP reset akibat maintenance tidak terjadwal di sisi upstream Telin.', action: 'Koordinasi dengan NOC Telin, soft reset BGP, verifikasi prefix advertisement kembali normal.' },
  { cat: 'INC', pri: 'P1', title: 'Packet Loss 12% pada Link Jakarta–Surabaya', desc: 'Monitoring mendeteksi packet loss 12% pada link backbone Jakarta–Surabaya. Investigasi ke arah optic / fiber.', status: 'RESOLVED', csid: 'CS-2026-00188', hdid: 'HD-882011', rootCause: 'Hardware/Optic', assignee: 1, complexity: 5, mttaMin: 9, activeMin: 96, resolvedAgoHours: 6, rca: 'RX power optic melemah drastis akibat konektor kotor dan degradasi SFP.', action: 'Bersihkan konektor, ganti SFP pada port Te0/0/1, monitoring bersih tanpa loss.' },
  { cat: 'INC', pri: 'P2', title: 'High Latency ke Prefix 103.47.12.0/24', desc: 'Customer melaporkan latency naik dari 12ms ke 140ms menuju prefix 103.47.12.0/24.', status: 'IN_PROGRESS', csid: 'CS-2026-00201', hdid: 'HD-882145', prefix: '103.47.12.0/24', rootCause: 'Internal Config', assignee: 2, complexity: 3, mttaMin: 22, activeMin: 64, createdAgoHours: 3 },
  { cat: 'INC', pri: 'P2', title: 'DDoS Volumetric 8 Gbps ke Customer Service ID', desc: 'Traffic anomali 8 Gbps menuju customer, perlu aktivasi mitigasi scrubbing center.', status: 'CLOSED', csid: 'CS-2026-00097', hdid: 'HD-881002', rootCause: 'Customer', assignee: 0, complexity: 5, mttaMin: 14, activeMin: 130, resolvedAgoHours: 8 * 24, closeDelayHours: 5, rca: 'Serangan DDoS UDP flood dari botnet terdistribusi.', action: 'Aktifkan BGP FlowSpec + scrubbing, traffic kembali normal setelah 40 menit.' },
  { cat: 'INC', pri: 'P3', title: 'Link Flap Berulang pada Interface Te0/0/1', desc: 'Interface experience flapping 6 kali dalam 1 jam. Perlu pengecekan fisik.', status: 'CLOSED', csid: 'CS-2026-00075', hdid: 'HD-880912', rootCause: 'Hardware/Optic', assignee: 3, complexity: 3, mttaMin: 55, activeMin: 220, resolvedAgoHours: 12 * 24, closeDelayHours: 4, rca: 'Konektor fiber longgar akibat getaran di rak.', action: 'Re-terminasi konektor dan pasang strain relief, flap berhenti.' },
  { cat: 'INC', pri: 'P1', title: 'Core Distribution Link Down Bandung', desc: 'Link distribusi Bandung down total. Semua site bawah Bandung kehilangan redundancy.', status: 'IN_PROGRESS', csid: 'CS-2026-00210', hdid: 'HD-882199', rootCause: 'Hardware/Optic', assignee: 1, complexity: 5, mttaMin: 11, activeMin: 41, createdAgoHours: 1 },
  { cat: 'INC', pri: 'P2', title: 'BGP Prefix Tidak Teradvertise ke Peer', desc: 'Prefix customer tidak muncul di looking glass peer. Menunggu konfirmasi upstream.', status: 'PENDING', csid: 'CS-2026-00167', hdid: 'HD-882100', prefix: '103.47.8.0/22', rootCause: 'Upstream', assignee: 0, complexity: 3, mttaMin: 18, activeMin: 52, pendingMin: 145, pendingReason: 'Menunggu konfirmasi dan action dari upstream provider Telin', createdAgoHours: 8 },
  { cat: 'INC', pri: 'P3', title: 'Packet Loss Intermittent pada MPLS VRF', desc: 'Packet loss 2-4% intermitten pada VRF customer enterprise.', status: 'CLOSED', csid: 'CS-2026-00061', hdid: 'HD-880850', rootCause: 'Internal Config', assignee: 2, complexity: 3, mttaMin: 70, activeMin: 400, resolvedAgoHours: 15 * 24, closeDelayHours: 6, rca: 'MTU mismatch pada tunnel VXLAN menyebabkan fragmentasi.', action: 'Sesuaikan MTU 9000 pada underlay dan 8950 pada VXLAN, loss hilang.' },
  { cat: 'INC', pri: 'P4', title: 'Monitoring Alert Flapping pada Interface', desc: 'Alert monitoring flapping setiap 5 menit, perlu validasi threshold.', status: 'CLOSED', csid: 'CS-2026-00033', hdid: 'HD-880701', rootCause: 'Internal Config', assignee: 3, complexity: 1, mttaMin: 130, activeMin: 90, resolvedAgoHours: 20 * 24, closeDelayHours: 3, rca: 'Threshold monitoring terlalu sensitif.', action: 'Sesuaikan threshold dan tambahkan suppression window.' },
  { cat: 'INC', pri: 'P2', title: 'Routing Loop Internal setelah Perubahan Config', desc: 'Routing loop di area OSPF setelah perubahan config maintenance.', status: 'CLOSED', csid: 'CS-2026-00140', hdid: 'HD-881877', rootCause: 'Internal Config', assignee: 2, complexity: 3, mttaMin: 25, activeMin: 155, resolvedAgoHours: 6 * 24, closeDelayHours: 3, reopenCount: 1, rca: 'Salah satu interface masuk area OSPF yang salah setelah perubahan config.', action: 'Rollback config, verifikasi adjacency, dan review proses CRQ.' },
  { cat: 'INC', pri: 'P1', title: 'Optic RX Power Degraded di Core Surabaya', desc: 'RX power pada port uplink turun ke -22 dBm. Berpotensi link down.', status: 'OPEN', csid: 'CS-2026-00221', hdid: 'HD-882301', rootCause: 'Hardware/Optic', assignee: null, complexity: 5, mttaMin: 0, activeMin: 0, createdAgoHours: 0.3 },
  { cat: 'INC', pri: 'P3', title: 'Jitter pada Layanan Voice Customer', desc: 'Jitter meningkat ke 45ms pada layanan voice, perlu QoS review.', status: 'CLOSED', csid: 'CS-2026-00018', hdid: 'HD-880601', rootCause: 'Internal Config', assignee: 1, complexity: 3, mttaMin: 88, activeMin: 300, resolvedAgoHours: 25 * 24, closeDelayHours: 12, rca: 'Queue QoS untuk voice tidak diprioritaskan pada peak hours.', action: 'Terapkan strict priority queue LLQ untuk trafik voice.' },

  { cat: 'ISR', pri: 'P3', title: 'Permintaan New BGP Peering AS64512', desc: 'Permintaan peering BGP baru dengan AS64512 untuk layanan transit enterprise.', status: 'IN_PROGRESS', prefix: '103.47.20.0/24', circuit: 'CKT-JKT-0091', requester: 'Budi Santoso', assignee: 0, complexity: 3, mttaMin: 35, activeMin: 120, approval: 'APPROVED', createdAgoHours: 5 },
  { cat: 'ISR', pri: 'P4', title: 'Penambahan IP Prefix Advertisement /24', desc: 'Divisi Enterprise Sales meminta advertisement prefix /24 baru untuk customer baru.', status: 'OPEN', prefix: '103.47.44.0/24', requester: 'Andi Kurniawan', division: 'Enterprise Sales', email: 'andi.kurniawan@corp.local', external: true, assignee: null, complexity: 1, mttaMin: 0, activeMin: 0, approval: 'PENDING_APPROVAL', createdAgoHours: 9 },
  { cat: 'ISR', pri: 'P3', title: 'Provisioning VLAN 210 untuk Layanan B2B', desc: 'Provisioning VLAN 210 dan subinterface untuk customer B2B baru di Jakarta.', status: 'OPEN', circuit: 'CKT-JKT-0102', requester: 'Rina Marlina', division: 'Product', email: 'rina.marlina@corp.local', external: true, assignee: null, complexity: 3, mttaMin: 0, activeMin: 0, approval: 'PENDING_APPROVAL', createdAgoHours: 20 },
  { cat: 'ISR', pri: 'P2', title: 'Permintaan MPLS VXLAN Segment Baru', desc: 'Pembuatan segment VXLAN baru untuk ekspansi data center.', status: 'CLOSED', circuit: 'CKT-JKT-0088', requester: 'Dewi Lestari', assignee: 2, complexity: 5, mttaMin: 20, activeMin: 210, resolvedAgoHours: 4 * 24, closeDelayHours: 6, approval: 'APPROVED', rootCause: 'Internal Config', rca: 'Provisioning VXLAN baru dengan VNI dan route-target terdefinisi.', action: 'Implementasi segment, uji end-to-end connectivity, dokumentasi update.' },
  { cat: 'ISR', pri: 'P3', title: 'Request Penambahan Bandwidth Peering', desc: 'Divisi Product meminta upgrade bandwidth peering 10G ke 20G.', status: 'OPEN', requester: 'Hendra Gunawan', division: 'Product', email: 'hendra.gunawan@corp.local', external: true, assignee: null, complexity: 3, mttaMin: 0, activeMin: 0, approval: 'PENDING_APPROVAL', createdAgoHours: 30 },

  { cat: 'CRQ', pri: 'P2', title: 'Upgrade IOS-XR Core Router Jakarta ke 7.7.2', desc: 'Planned maintenance upgrade IOS-XR pada core router Jakarta.', status: 'CLOSED', requester: 'Agus Wibowo', assignee: 3, complexity: 5, mttaMin: 15, activeMin: 240, resolvedAgoHours: 10 * 24, closeDelayHours: 8, approval: 'APPROVED', rootCause: 'Internal Config', rca: 'Upgrade OS untuk perbaikan bug BGP dampening.', action: 'Upgrade berhasil, rollback plan tidak dipakai, verifikasi semua peer up.' },
  { cat: 'CRQ', pri: 'P3', title: 'Traffic Rerouting Planned Maintenance Surabaya', desc: 'Rerouting traffic sebelum pekerjaan fisik fiber di Surabaya.', status: 'OPEN', circuit: 'CKT-SBY-0031', requester: 'Rizky Pratama', assignee: 1, complexity: 3, mttaMin: 0, activeMin: 0, approval: 'APPROVED', createdAgoHours: 26 },
  { cat: 'CRQ', pri: 'P2', title: 'Penambahan Kapasitas Uplink 100G', desc: 'Penambahan kapasitas uplink 100G ke upstream untuk antisipasi peak traffic.', status: 'OPEN', requester: 'Sari Wijaya', assignee: null, complexity: 5, mttaMin: 0, activeMin: 0, approval: 'PENDING_APPROVAL', createdAgoHours: 32 },
  { cat: 'CRQ', pri: 'P3', title: 'Replace Optic Module di Distribution Switch', desc: 'Penggantian optic module QSFP-40G pada distribution switch.', status: 'IN_PROGRESS', circuit: 'CKT-JKT-0044', requester: 'Dewi Lestari', assignee: 2, complexity: 3, mttaMin: 40, activeMin: 70, approval: 'APPROVED', createdAgoHours: 4 },

  { cat: 'ACT', pri: 'P4', title: 'Audit Konfigurasi BGP Prefix Filter', desc: 'Audit berkala prefix filter BGP pada seluruh core router.', status: 'CLOSED', requester: 'Rizky Pratama', assignee: 1, complexity: 1, mttaMin: 90, activeMin: 150, resolvedAgoHours: 7 * 24, closeDelayHours: 4, approval: 'APPROVED', rootCause: 'Internal Config', rca: 'Ditemukan 3 prefix filter tidak konsisten antar router.', action: 'Standarisasi prefix filter dan push via automation.' },
  { cat: 'ACT', pri: 'P3', title: 'Otomasi Backup Config Harian Core Devices', desc: 'Membuat otomasi backup konfigurasi harian seluruh core device.', status: 'CLOSED', requester: 'Budi Santoso', assignee: 0, complexity: 3, mttaMin: 60, activeMin: 260, resolvedAgoHours: 3 * 24, closeDelayHours: 5, approval: 'APPROVED', rootCause: 'Internal Config', rca: 'Backup manual rawan terlewat.', action: 'Implementasi cron + netmiko script, verifikasi 10 device.' },
  { cat: 'ACT', pri: 'P2', title: 'Capacity Tuning QoS pada Core Jakarta', desc: 'Tuning QoS dan buffer untuk antisipasi peak traffic kuartal ini.', status: 'OPEN', requester: 'Sari Wijaya', assignee: null, complexity: 3, mttaMin: 0, activeMin: 0, approval: 'PENDING_APPROVAL', createdAgoHours: 28 },
  { cat: 'ACT', pri: 'P4', title: 'Dokumentasi Topologi IP Core Q4', desc: 'Update dokumentasi topologi dan diagram IP core untuk Q4.', status: 'CLOSED', requester: 'Agus Wibowo', assignee: 3, complexity: 1, mttaMin: 120, activeMin: 200, resolvedAgoHours: 14 * 24, closeDelayHours: 6, approval: 'APPROVED', rootCause: 'Internal Config', rca: 'Dokumentasi lama tidak sinkron dengan topologi aktual.', action: 'Update diagram, review bersama tim, publish ke wiki.' },
];

async function main() {
  console.log('Seeding IP Core Ticketing System...');

  const existingUsers = await prisma.user.count();
  if (existingUsers > 0 && process.env.FORCE_SEED !== 'true') {
    console.log(
      `Seeder dilewati: ${existingUsers} user sudah ada. Set FORCE_SEED=true untuk reset penuh (menghapus semua data).`,
    );
    return;
  }

  const passwordHash = await bcrypt.hash('Demo123!', 10);

  await prisma.auditLog.deleteMany();
  await prisma.attachment.deleteMany();
  await prisma.worklog.deleteMany();
  await prisma.pendingLog.deleteMany();
  await prisma.ticket.deleteMany();
  await prisma.user.deleteMany();
  await prisma.setting.deleteMany();
  await prisma.ticketSequence.deleteMany();

  const manager = await prisma.user.create({
    data: { name: 'Sari Wijaya', email: 'manager@ipcore.local', passwordHash, role: 'MANAGER', division: 'IP Core Lead' },
  });

  const engineerData = [
    { name: 'Budi Santoso', email: 'budi@ipcore.local', division: 'NOC IP Core' },
    { name: 'Rizky Pratama', email: 'rizky@ipcore.local', division: 'NOC IP Core' },
    { name: 'Dewi Lestari', email: 'dewi@ipcore.local', division: 'NOC IP Core' },
    { name: 'Agus Wibowo', email: 'agus@ipcore.local', division: 'NOC IP Core' },
  ];
  const engineers = [];
  for (const e of engineerData) {
    engineers.push(await prisma.user.create({ data: { ...e, passwordHash, role: 'ENGINEER' } }));
  }

  await prisma.setting.createMany({
    data: [
      { key: 'ticket_id_format', value: DEFAULT_TICKET_ID_FORMAT },
      { key: 'org_name', value: 'IP Core Ticketing System' },
      { key: 'webhook_url', value: '' },
      { key: 'sla_targets', value: JSON.stringify(SLA) },
    ],
  });

  const sorted = [...specs].sort((a, b) => {
    const ta = a.resolvedAgoHours ?? a.createdAgoHours ?? 0;
    const tb = b.resolvedAgoHours ?? b.createdAgoHours ?? 0;
    return tb - ta;
  });

  let created = 0;
  for (const s of sorted) {
    const terminal = s.status === 'CLOSED' || s.status === 'RESOLVED';
    const complexity = s.complexity;
    const pendingSec = (s.pendingMin ?? 0) * 60;
    const activeSec = s.activeMin * 60;
    const mttaSec = s.mttaMin * 60;

    let createdAt: Date;
    let resolvedAt: Date | null = null;
    let closedAt: Date | null = null;
    let autoCloseAt: Date | null = null;
    let workStartedAt: Date | null = null;
    let pendingStartedAt: Date | null = null;
    let acknowledgedAt: Date | null = null;
    let activeWorkSeconds = 0;
    let pendingSeconds = 0;

    if (terminal) {
      resolvedAt = new Date(now.getTime() - (s.resolvedAgoHours ?? 24) * HOUR);
      createdAt = new Date(resolvedAt.getTime() - (mttaSec + activeSec + pendingSec + 3600) * 1000);
      acknowledgedAt = new Date(createdAt.getTime() + mttaSec * 1000);
      activeWorkSeconds = activeSec;
      pendingSeconds = pendingSec;
      if (s.status === 'CLOSED') {
        closedAt = new Date(resolvedAt.getTime() + (s.closeDelayHours ?? 3) * HOUR);
        if (closedAt > now) closedAt = new Date(now.getTime() - 30 * 60 * 1000);
      } else {
        autoCloseAt = new Date(resolvedAt.getTime() + 24 * HOUR);
      }
    } else {
      createdAt = new Date(now.getTime() - (s.createdAgoHours ?? 2) * HOUR);
      acknowledgedAt = s.mttaMin > 0 ? new Date(createdAt.getTime() + mttaSec * 1000) : null;
      if (s.status === 'IN_PROGRESS') {
        workStartedAt = new Date(now.getTime() - 12 * 60 * 1000);
        activeWorkSeconds = activeSec;
      } else if (s.status === 'PENDING') {
        pendingStartedAt = new Date(now.getTime() - 25 * 60 * 1000);
        activeWorkSeconds = activeSec;
        pendingSeconds = Math.max(0, pendingSec - 25 * 60);
      }
    }

    const approval =
      s.cat === 'INC' ? 'NOT_REQUIRED' : (s.approval ?? 'PENDING_APPROVAL');
    const finalWeight = terminal || approval === 'APPROVED' ? s.weightOverride ?? complexity : null;

    const ticketId = await generateTicketId(s.cat, DEFAULT_TICKET_ID_FORMAT, createdAt);

    const ticket = await prisma.ticket.create({
      data: {
        ticketId,
        category: s.cat,
        priority: s.pri,
        title: s.title,
        description: s.desc,
        status: s.status,
        approvalStatus: approval,
        channel: s.external ? 'PUBLIC_PORTAL' : 'WEB',
        requesterName: s.requester ?? 'NOC Helpdesk Escalation',
        requesterDivision: s.division ?? (s.cat === 'INC' ? 'NOC Helpdesk' : 'NOC IP Core'),
        requesterEmail: s.email ?? `${(s.requester ?? 'helpdesk').split(' ')[0].toLowerCase()}@ipcore.local`,
        isExternalRequest: !!s.external,
        createdById: s.external ? null : engineers[(s.assignee ?? 0) % engineers.length]?.id ?? manager.id,
        assignedToId: s.assignee !== null ? engineers[s.assignee].id : null,
        helpdeskTicketId: s.hdid ?? null,
        customerServiceId: s.csid ?? null,
        circuitId: s.circuit ?? null,
        ipPrefix: s.prefix ?? null,
        complexityWeight: complexity,
        finalWeight,
        weightOverriddenById: s.weightOverride ? manager.id : null,
        weightOverrideReason: s.overrideReason ?? null,
        rcaSummary: s.rca ?? null,
        actionTaken: s.action ?? null,
        rootCauseCategory: s.rootCause ?? null,
        slaMttaSeconds: SLA[s.pri].mtta * 60,
        slaTargetSeconds: SLA[s.pri].target * 60,
        mttaStartedAt: createdAt,
        acknowledgedAt,
        mttaSeconds: s.mttaMin > 0 ? mttaSec : null,
        resolvedAt,
        closedAt,
        autoCloseAt,
        activeWorkSeconds,
        workStartedAt,
        pendingSeconds,
        pendingStartedAt,
        reopenCount: s.reopenCount ?? 0,
        hasReopenPenalty: !!s.reopenCount,
        lastActivityAt: closedAt ?? resolvedAt ?? createdAt,
        createdAt,
      },
    });
    created++;

    // Pending logs
    if ((s.pendingMin ?? 0) > 0) {
      if (s.status === 'PENDING') {
        await prisma.pendingLog.create({
          data: {
            ticketId: ticket.id,
            reason: s.pendingReason ?? 'Menunggu pihak eksternal',
            createdById: s.assignee !== null ? engineers[s.assignee].id : null,
            startedAt: pendingStartedAt ?? new Date(now.getTime() - 25 * 60 * 1000),
          },
        });
      } else {
        const pStart = new Date((resolvedAt ?? now).getTime() - (pendingSec + 1800) * 1000);
        await prisma.pendingLog.create({
          data: {
            ticketId: ticket.id,
            reason: s.pendingReason ?? 'Menunggu konfirmasi vendor/upstream',
            createdById: s.assignee !== null ? engineers[s.assignee].id : null,
            startedAt: pStart,
            endedAt: new Date(pStart.getTime() + pendingSec * 1000),
            durationSeconds: pendingSec,
          },
        });
      }
    }

    // Worklogs
    const author = s.assignee !== null ? engineers[s.assignee] : null;
    const authorName = author?.name ?? manager.name;
    const logs: { body: string; publicUpdate: boolean; offsetMin: number }[] = [
      { body: `Tiket diterima. Mulai analisa awal: ${s.desc.slice(0, 120)}`, publicUpdate: false, offsetMin: Math.max(1, Math.round(mttaSec / 60)) },
    ];
    if (s.status === 'IN_PROGRESS' || s.status === 'PENDING') {
      logs.push({ body: 'Sedang dilakukan pengecekan pada device dan log terkait. Progress akan diupdate berkala.', publicUpdate: s.external ?? false, offsetMin: Math.round(mttaSec / 60) + 20 });
    }
    if (s.status === 'RESOLVED' || s.status === 'CLOSED') {
      logs.push({ body: s.action ?? 'Perbaikan telah dilakukan dan layanan kembali normal.', publicUpdate: true, offsetMin: Math.round(mttaSec / 60) + 30 });
    }
    for (const l of logs) {
      await prisma.worklog.create({
        data: {
          ticketId: ticket.id,
          userId: author?.id ?? null,
          authorName,
          body: l.body,
          isInternal: !l.publicUpdate,
          isPublicUpdate: l.publicUpdate,
          createdAt: new Date(createdAt.getTime() + l.offsetMin * 60 * 1000),
        },
      });
    }

    // Audit trail
    await prisma.auditLog.create({
      data: {
        ticketId: ticket.id,
        userId: s.external ? null : author?.id ?? manager.id,
        userName: s.external ? s.requester : authorName,
        action: 'TICKET_CREATED',
        newValue: ticketId,
        metadata: { category: s.cat, priority: s.pri, seeded: true },
        createdAt,
      },
    });
    if (approval !== 'NOT_REQUIRED') {
      await prisma.auditLog.create({
        data: {
          ticketId: ticket.id,
          userId: manager.id,
          userName: manager.name,
          action: approval === 'APPROVED' ? 'APPROVED' : 'PENDING_APPROVAL',
          field: 'approvalStatus',
          newValue: approval,
          createdAt: new Date(createdAt.getTime() + 10 * 60 * 1000),
        },
      });
    }
    if (acknowledgedAt) {
      await prisma.auditLog.create({
        data: {
          ticketId: ticket.id,
          userId: author?.id ?? null,
          userName: authorName,
          action: 'STATUS_IN_PROGRESS',
          field: 'status',
          oldValue: 'OPEN',
          newValue: 'IN_PROGRESS',
          createdAt: acknowledgedAt,
        },
      });
    }
    if (pendingStartedAt) {
      await prisma.auditLog.create({
        data: {
          ticketId: ticket.id,
          userId: author?.id ?? null,
          userName: authorName,
          action: 'STATUS_PENDING',
          field: 'status',
          oldValue: 'IN_PROGRESS',
          newValue: 'PENDING',
          metadata: { reason: s.pendingReason ?? 'Menunggu pihak eksternal' },
          createdAt: pendingStartedAt,
        },
      });
    }
    if (resolvedAt) {
      await prisma.auditLog.create({
        data: {
          ticketId: ticket.id,
          userId: author?.id ?? null,
          userName: authorName,
          action: 'STATUS_RESOLVED',
          field: 'status',
          oldValue: 'IN_PROGRESS',
          newValue: 'RESOLVED',
          createdAt: resolvedAt,
        },
      });
    }
    if (closedAt) {
      await prisma.auditLog.create({
        data: {
          ticketId: ticket.id,
          userId: author?.id ?? null,
          userName: authorName,
          action: 'STATUS_CLOSED',
          field: 'status',
          oldValue: 'RESOLVED',
          newValue: 'CLOSED',
          createdAt: closedAt,
        },
      });
    }
    if (s.weightOverride) {
      await prisma.auditLog.create({
        data: {
          ticketId: ticket.id,
          userId: manager.id,
          userName: manager.name,
          action: 'WEIGHT_OVERRIDDEN',
          field: 'finalWeight',
          oldValue: String(complexity),
          newValue: String(s.weightOverride),
          metadata: { reason: s.overrideReason ?? 'Koreksi bobot oleh manager' },
          createdAt: new Date(createdAt.getTime() + 30 * 60 * 1000),
        },
      });
    }
  }

  console.log(`Seeded ${created} tickets, ${engineers.length} engineers, 1 manager.`);
  console.log('Login demo: manager@ipcore.local / Demo123!  |  budi@ipcore.local / Demo123!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
