import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient, type Priority, type TicketStatus } from '@prisma/client';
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
  cat: string;
  pri: Priority;
  title: string;
  desc: string;
  status: TicketStatus;
  csid?: string;
  hdid?: string;
  circuit?: string;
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
  { cat: 'INC', pri: 'P1', title: 'BGP Session Down with Upstream Telin AS7713', desc: 'BGP session to upstream Telin (AS7713) has been down since 09:12. All customer prefixes are not advertised. Broad impact on B2B services.', status: 'CLOSED', csid: 'CS-2026-00123', hdid: 'HD-881234', rootCause: 'Upstream', assignee: 0, complexity: 5, mttaMin: 6, activeMin: 78, resolvedAgoHours: 50, closeDelayHours: 3, rca: 'BGP session reset due to unscheduled maintenance on the upstream Telin side.', action: 'Coordinated with Telin NOC, performed BGP soft reset, verified prefix advertisement returned to normal.' },
  { cat: 'INC', pri: 'P1', title: '12% Packet Loss on Jakarta–Surabaya Link', desc: 'Monitoring detected 12% packet loss on the Jakarta–Surabaya backbone link. Investigation points to optic / fiber.', status: 'RESOLVED', csid: 'CS-2026-00188', hdid: 'HD-882011', rootCause: 'Hardware/Optic', assignee: 1, complexity: 5, mttaMin: 9, activeMin: 96, resolvedAgoHours: 6, rca: 'Optic RX power dropped sharply due to a dirty connector and SFP degradation.', action: 'Cleaned connectors, replaced the SFP on port Te0/0/1, monitoring shows no loss.' },
  { cat: 'INC', pri: 'P2', title: 'High Latency to Prefix 103.47.12.0/24', desc: 'Customer reported latency increasing from 12ms to 140ms toward prefix 103.47.12.0/24.', status: 'IN_PROGRESS', csid: 'CS-2026-00201', hdid: 'HD-882145', rootCause: 'Internal Config', assignee: 2, complexity: 3, mttaMin: 22, activeMin: 64, createdAgoHours: 3 },
  { cat: 'INC', pri: 'P2', title: '8 Gbps Volumetric DDoS on Customer Service ID', desc: 'Anomalous 8 Gbps traffic toward the customer; scrubbing center mitigation needs activation.', status: 'CLOSED', csid: 'CS-2026-00097', hdid: 'HD-881002', rootCause: 'Customer', assignee: 0, complexity: 5, mttaMin: 14, activeMin: 130, resolvedAgoHours: 8 * 24, closeDelayHours: 5, rca: 'DDoS UDP flood from a distributed botnet.', action: 'Enabled BGP FlowSpec + scrubbing; traffic returned to normal after 40 minutes.' },
  { cat: 'INC', pri: 'P3', title: 'Recurring Link Flap on Interface Te0/0/1', desc: 'Interface flapped 6 times in 1 hour. Physical inspection required.', status: 'CLOSED', csid: 'CS-2026-00075', hdid: 'HD-880912', rootCause: 'Hardware/Optic', assignee: 3, complexity: 3, mttaMin: 55, activeMin: 220, resolvedAgoHours: 12 * 24, closeDelayHours: 4, rca: 'Loose fiber connector due to rack vibration.', action: 'Re-terminated the connector and installed strain relief; flapping stopped.' },
  { cat: 'INC', pri: 'P1', title: 'Core Distribution Link Down in Bandung', desc: 'Bandung distribution link is completely down. All downstream Bandung sites have lost redundancy.', status: 'IN_PROGRESS', csid: 'CS-2026-00210', hdid: 'HD-882199', rootCause: 'Hardware/Optic', assignee: 1, complexity: 5, mttaMin: 11, activeMin: 41, createdAgoHours: 1 },
  { cat: 'INC', pri: 'P2', title: 'BGP Prefix Not Advertised to Peer', desc: 'Customer prefix is not visible on the peer looking glass. Waiting for upstream confirmation.', status: 'PENDING', csid: 'CS-2026-00167', hdid: 'HD-882100', rootCause: 'Upstream', assignee: 0, complexity: 3, mttaMin: 18, activeMin: 52, pendingMin: 145, pendingReason: 'Waiting for confirmation and action from upstream provider Telin', createdAgoHours: 8 },
  { cat: 'INC', pri: 'P3', title: 'Intermittent Packet Loss on MPLS VRF', desc: 'Intermittent 2-4% packet loss on the enterprise customer VRF.', status: 'CLOSED', csid: 'CS-2026-00061', hdid: 'HD-880850', rootCause: 'Internal Config', assignee: 2, complexity: 3, mttaMin: 70, activeMin: 400, resolvedAgoHours: 15 * 24, closeDelayHours: 6, rca: 'MTU mismatch on the VXLAN tunnel caused fragmentation.', action: 'Set MTU 9000 on the underlay and 8950 on VXLAN; loss disappeared.' },
  { cat: 'INC', pri: 'P4', title: 'Monitoring Alert Flapping on Interface', desc: 'Monitoring alerts flap every 5 minutes; threshold validation is needed.', status: 'CLOSED', csid: 'CS-2026-00033', hdid: 'HD-880701', rootCause: 'Internal Config', assignee: 3, complexity: 1, mttaMin: 130, activeMin: 90, resolvedAgoHours: 20 * 24, closeDelayHours: 3, rca: 'Monitoring threshold was too sensitive.', action: 'Adjusted the threshold and added a suppression window.' },
  { cat: 'INC', pri: 'P2', title: 'Internal Routing Loop After Config Change', desc: 'Routing loop in the OSPF area after a maintenance config change.', status: 'CLOSED', csid: 'CS-2026-00140', hdid: 'HD-881877', rootCause: 'Internal Config', assignee: 2, complexity: 3, mttaMin: 25, activeMin: 155, resolvedAgoHours: 6 * 24, closeDelayHours: 3, reopenCount: 1, rca: 'One interface was placed in the wrong OSPF area after the config change.', action: 'Rolled back the config, verified adjacency, and reviewed the CRQ process.' },
  { cat: 'INC', pri: 'P1', title: 'Optic RX Power Degraded on Core Surabaya', desc: 'RX power on the uplink port dropped to -22 dBm. Potential link down.', status: 'OPEN', csid: 'CS-2026-00221', hdid: 'HD-882301', rootCause: 'Hardware/Optic', assignee: null, complexity: 5, mttaMin: 0, activeMin: 0, createdAgoHours: 0.3 },
  { cat: 'INC', pri: 'P3', title: 'Jitter on Customer Voice Service', desc: 'Jitter increased to 45ms on the voice service; QoS review is needed.', status: 'CLOSED', csid: 'CS-2026-00018', hdid: 'HD-880601', rootCause: 'Internal Config', assignee: 1, complexity: 3, mttaMin: 88, activeMin: 300, resolvedAgoHours: 25 * 24, closeDelayHours: 12, rca: 'The voice QoS queue was not prioritized during peak hours.', action: 'Applied strict priority LLQ for voice traffic.' },

  { cat: 'ISR', pri: 'P3', title: 'New BGP Peering Request AS64512', desc: 'New BGP peering request with AS64512 for the enterprise transit service.', status: 'IN_PROGRESS', circuit: 'CKT-JKT-0091', requester: 'Budi Santoso', assignee: 0, complexity: 3, mttaMin: 35, activeMin: 120, approval: 'APPROVED', createdAgoHours: 5 },
  { cat: 'ISR', pri: 'P4', title: 'Add /24 IP Prefix Advertisement', desc: 'Enterprise Sales division requested a new /24 prefix advertisement for a new customer.', status: 'OPEN', csid: 'SVC-ENT-4471', requester: 'Andi Kurniawan', division: 'Enterprise Sales', email: 'andi.kurniawan@corp.local', external: true, assignee: null, complexity: 1, mttaMin: 0, activeMin: 0, approval: 'PENDING_APPROVAL', createdAgoHours: 9 },
  { cat: 'ISR', pri: 'P3', title: 'Provision VLAN 210 for B2B Service', desc: 'Provision VLAN 210 and subinterface for a new B2B customer in Jakarta.', status: 'OPEN', csid: 'SVC-B2B-2109', circuit: 'CKT-JKT-0102', requester: 'Rina Marlina', division: 'Product', email: 'rina.marlina@corp.local', external: true, assignee: null, complexity: 3, mttaMin: 0, activeMin: 0, approval: 'PENDING_APPROVAL', createdAgoHours: 20 },
  { cat: 'ISR', pri: 'P2', title: 'New MPLS VXLAN Segment Request', desc: 'Create a new VXLAN segment for data center expansion.', status: 'CLOSED', circuit: 'CKT-JKT-0088', requester: 'Dewi Lestari', assignee: 2, complexity: 5, mttaMin: 20, activeMin: 210, resolvedAgoHours: 4 * 24, closeDelayHours: 6, approval: 'APPROVED', rootCause: 'Internal Config', rca: 'Provisioned a new VXLAN with a defined VNI and route-target.', action: 'Implemented the segment, tested end-to-end connectivity, and updated documentation.' },
  { cat: 'ISR', pri: 'P3', title: 'Peering Bandwidth Increase Request', desc: 'Product division requested a peering bandwidth upgrade from 10G to 20G.', status: 'OPEN', hdid: 'HD-ONLY-3310', requester: 'Hendra Gunawan', division: 'Product', email: 'hendra.gunawan@corp.local', external: true, assignee: null, complexity: 3, mttaMin: 0, activeMin: 0, approval: 'PENDING_APPROVAL', createdAgoHours: 30 },

  { cat: 'CRQ', pri: 'P2', title: 'IOS-XR Upgrade on Jakarta Core Router to 7.7.2', desc: 'Planned maintenance IOS-XR upgrade on the Jakarta core router.', status: 'CLOSED', requester: 'Agus Wibowo', assignee: 3, complexity: 5, mttaMin: 15, activeMin: 240, resolvedAgoHours: 10 * 24, closeDelayHours: 8, approval: 'APPROVED', rootCause: 'Internal Config', rca: 'OS upgrade to fix a BGP dampening bug.', action: 'Upgrade succeeded, rollback plan was not used, verified all peers up.' },
  { cat: 'CRQ', pri: 'P3', title: 'Traffic Rerouting for Planned Maintenance Surabaya', desc: 'Reroute traffic before physical fiber work in Surabaya.', status: 'OPEN', circuit: 'CKT-SBY-0031', requester: 'Rizky Pratama', assignee: 1, complexity: 3, mttaMin: 0, activeMin: 0, approval: 'APPROVED', createdAgoHours: 26 },
  { cat: 'CRQ', pri: 'P2', title: 'Add 100G Uplink Capacity', desc: 'Add 100G uplink capacity to the upstream to anticipate peak traffic.', status: 'OPEN', requester: 'Sari Wijaya', assignee: null, complexity: 5, mttaMin: 0, activeMin: 0, approval: 'PENDING_APPROVAL', createdAgoHours: 32 },
  { cat: 'CRQ', pri: 'P3', title: 'Replace Optic Module on Distribution Switch', desc: 'Replace the QSFP-40G optic module on the distribution switch.', status: 'IN_PROGRESS', circuit: 'CKT-JKT-0044', requester: 'Dewi Lestari', assignee: 2, complexity: 3, mttaMin: 40, activeMin: 70, approval: 'APPROVED', createdAgoHours: 4 },

  { cat: 'ACT', pri: 'P4', title: 'BGP Prefix Filter Configuration Audit', desc: 'Periodic audit of BGP prefix filters across all core routers.', status: 'CLOSED', requester: 'Rizky Pratama', assignee: 1, complexity: 1, mttaMin: 90, activeMin: 150, resolvedAgoHours: 7 * 24, closeDelayHours: 4, approval: 'APPROVED', rootCause: 'Internal Config', rca: 'Found 3 inconsistent prefix filters between routers.', action: 'Standardized prefix filters and pushed via automation.' },
  { cat: 'ACT', pri: 'P3', title: 'Daily Core Device Config Backup Automation', desc: 'Build automated daily configuration backups for all core devices.', status: 'CLOSED', requester: 'Budi Santoso', assignee: 0, complexity: 3, mttaMin: 60, activeMin: 260, resolvedAgoHours: 3 * 24, closeDelayHours: 5, approval: 'APPROVED', rootCause: 'Internal Config', rca: 'Manual backups are prone to being missed.', action: 'Implemented cron + netmiko script, verified 10 devices.' },
  { cat: 'ACT', pri: 'P2', title: 'QoS Capacity Tuning on Jakarta Core', desc: 'Tune QoS and buffers to anticipate peak traffic this quarter.', status: 'OPEN', requester: 'Sari Wijaya', assignee: null, complexity: 3, mttaMin: 0, activeMin: 0, approval: 'PENDING_APPROVAL', createdAgoHours: 28 },
  { cat: 'ACT', pri: 'P4', title: 'IP Core Topology Documentation Q4', desc: 'Update IP core topology documentation and diagrams for Q4.', status: 'CLOSED', requester: 'Agus Wibowo', assignee: 3, complexity: 1, mttaMin: 120, activeMin: 200, resolvedAgoHours: 14 * 24, closeDelayHours: 6, approval: 'APPROVED', rootCause: 'Internal Config', rca: 'Old documentation was out of sync with the actual topology.', action: 'Updated diagrams, reviewed with the team, and published to the wiki.' },
];

async function main() {
  console.log('Seeding IP Core Ticketing System...');

  const existingUsers = await prisma.user.count();
  if (existingUsers > 0 && process.env.FORCE_SEED !== 'true') {
    console.log(
      `Seeder skipped: ${existingUsers} users already exist. Set FORCE_SEED=true for a full reset (deletes all data).`,
    );
    return;
  }

  const passwordHash = await bcrypt.hash('Demo123!', 10);

  await prisma.auditLog.deleteMany();
  await prisma.attachment.deleteMany();
  await prisma.worklog.deleteMany();
  await prisma.pendingLog.deleteMany();
  await prisma.ticketWorker.deleteMany();
  await prisma.ticket.deleteMany();
  await prisma.user.deleteMany();
  await prisma.setting.deleteMany();
  await prisma.ticketSequence.deleteMany();
  await prisma.ticketCategory.deleteMany();

  await prisma.ticketCategory.createMany({
    data: [
      { code: 'INC', name: 'Incident', color: 'rose', sortOrder: 0, requiresApproval: false, requiresReference: true, description: 'Operational incident escalated from Helpdesk' },
      { code: 'ISR', name: 'Internal Service Request', color: 'sky', sortOrder: 1, requiresApproval: true, requiresReference: false, description: 'Service request from another division' },
      { code: 'CRQ', name: 'Change Request', color: 'violet', sortOrder: 2, requiresApproval: true, requiresReference: false, description: 'Planned network change' },
      { code: 'ACT', name: 'Activity', color: 'emerald', sortOrder: 3, requiresApproval: true, requiresReference: false, description: 'Internal work / routine activity' },
    ],
  });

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
        workers: s.assignee !== null ? { create: { userId: engineers[s.assignee].id } } : undefined,
        helpdeskTicketId: s.hdid ?? null,
        customerServiceId: s.csid ?? null,
        circuitId: s.circuit ?? null,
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
            reason: s.pendingReason ?? 'Waiting for external party',
            createdById: s.assignee !== null ? engineers[s.assignee].id : null,
            startedAt: pendingStartedAt ?? new Date(now.getTime() - 25 * 60 * 1000),
          },
        });
      } else {
        const pStart = new Date((resolvedAt ?? now).getTime() - (pendingSec + 1800) * 1000);
        await prisma.pendingLog.create({
          data: {
            ticketId: ticket.id,
            reason: s.pendingReason ?? 'Waiting for vendor/upstream confirmation',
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
      { body: `Ticket received. Starting initial analysis: ${s.desc.slice(0, 120)}`, publicUpdate: false, offsetMin: Math.max(1, Math.round(mttaSec / 60)) },
    ];
    if (s.status === 'IN_PROGRESS' || s.status === 'PENDING') {
      logs.push({ body: 'Checking the device and related logs. Progress will be updated periodically.', publicUpdate: s.external ?? false, offsetMin: Math.round(mttaSec / 60) + 20 });
    }
    if (s.status === 'RESOLVED' || s.status === 'CLOSED') {
      logs.push({ body: s.action ?? 'Remediation completed and service returned to normal.', publicUpdate: true, offsetMin: Math.round(mttaSec / 60) + 30 });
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
          metadata: { reason: s.pendingReason ?? 'Waiting for external party' },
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
