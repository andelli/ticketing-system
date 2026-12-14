export type Role = 'ENGINEER' | 'MANAGER';
export type Category = string;

export interface TicketCategory {
  code: string;
  name: string;
  color: string;
  description?: string | null;
  active: boolean;
  sortOrder: number;
  requiresApproval: boolean;
  requiresReference: boolean;
}
export type Priority = 'P1' | 'P2' | 'P3' | 'P4';
export type TicketStatus = 'OPEN' | 'IN_PROGRESS' | 'PENDING' | 'RESOLVED' | 'CLOSED' | 'REOPENED';
export type ApprovalStatus = 'NOT_REQUIRED' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  title?: string | null;
  division: string | null;
}

export interface Attachment {
  id: string;
  filename: string;
  storedName: string;
  mimeType: string;
  size: number;
  url: string;
  isImage?: boolean;
  createdAt?: string;
}

export interface Worklog {
  id: string;
  ticketId: string;
  userId: string | null;
  authorName: string;
  body: string;
  isInternal: boolean;
  isPublicUpdate: boolean;
  createdAt: string;
  user?: { id: string; name: string } | null;
  attachments: Attachment[];
}

export interface PendingLog {
  id: string;
  reason: string;
  startedAt: string;
  endedAt: string | null;
  durationSeconds: number | null;
}

export interface AuditLog {
  id: string;
  userId: string | null;
  userName: string;
  action: string;
  field: string | null;
  oldValue: string | null;
  newValue: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface SlaInfo {
  activeWorkSeconds: number;
  pendingSeconds: number;
  slaTargetSeconds: number;
  remainingSeconds: number;
  running: boolean;
  breached: boolean;
  activeWorkMinutes: number;
  pendingMinutes: number;
  targetMinutes: number;
}

export interface TicketWorker {
  userId: string;
  user: { id: string; name: string; email?: string; division?: string | null };
  createdAt?: string;
}

export interface Ticket {
  id: string;
  ticketId: string;
  category: Category;
  priority: Priority;
  title: string;
  description: string;
  status: TicketStatus;
  approvalStatus: ApprovalStatus;
  channel: string;
  requesterName: string;
  requesterDivision: string | null;
  requesterEmail: string | null;
  isExternalRequest: boolean;
  createdById: string | null;
  helpdeskTicketId: string | null;
  customerServiceId: string | null;
  workOrderNumber: string | null;
  circuitId: string | null;
  complexityWeight: number;
  finalWeight: number | null;
  effectiveWeight: number;
  weightOverriddenById: string | null;
  weightOverrideReason: string | null;
  rcaSummary: string | null;
  actionTaken: string | null;
  rootCauseCategory: string | null;
  slaMttaSeconds: number;
  slaTargetSeconds: number;
  mttaStartedAt: string;
  acknowledgedAt: string | null;
  mttaSeconds: number | null;
  resolvedAt: string | null;
  closedAt: string | null;
  autoCloseAt: string | null;
  activeWorkSeconds: number;
  workStartedAt: string | null;
  pendingSeconds: number;
  pendingStartedAt: string | null;
  reopenCount: number;
  hasReopenPenalty: boolean;
  lastReopenedAt: string | null;
  lastActivityAt: string;
  createdAt: string;
  updatedAt: string;
  sla: SlaInfo;
  workers?: TicketWorker[];
  createdBy?: { id: string; name: string; email?: string; division?: string | null } | null;
  weightOverriddenBy?: { id: string; name: string } | null;
  worklogs?: Worklog[];
  attachments?: Attachment[];
  pendingLogs?: PendingLog[];
  auditLogs?: AuditLog[];
}

export interface PaginatedTickets {
  items: Ticket[];
  total: number;
  page: number;
  pageSize: number;
}

export interface EngineerKpi {
  engineerId: string;
  engineerName: string;
  engineerEmail: string;
  division: string | null;
  ticketsClosed: number;
  weightedPoints: number;
  avgMttaMinutes: number;
  avgMttrMinutes: number;
  slaCompliance: number;
  firstTimeFixRate: number;
  rcaCompliance: number;
  reopenCount: number;
  resolvedCount: number;
}

export interface KpiResult {
  range: { from: string; to: string };
  engineers: EngineerKpi[];
  team: Omit<EngineerKpi, 'engineerId' | 'engineerName' | 'engineerEmail' | 'division'>;
}

export interface OverviewTeam {
  counts: { pendingApproval: number; inProgress: number; unassigned: number };
  sla: { approaching: number; breached: number };
  approvals: Ticket[];
  inProgress: Ticket[];
  unassigned: Ticket[];
}

export interface OverviewData {
  counts: {
    active: number;
    open: number;
    inProgress: number;
    pending: number;
    unassigned: number;
    teamActive: number;
    closed30: number;
  };
  sla: { compliance: number; approaching: number; breached: number };
  kpi: {
    weightedPoints: number;
    avgMttaMinutes: number;
    avgMttrMinutes: number;
    firstTimeFixRate: number;
    rcaCompliance: number;
  };
  tickets: Ticket[];
  attention: Ticket[];
  team: OverviewTeam | null;
  generatedAt: string;
}

export interface DashboardData {
  metrics: {
    activeP1P2: number;
    activeTotal: number;
    teamSlaCompliance: number;
    avgTeamMttrMinutes: number;
    approachingBreach: number;
    breached: number;
    closedLast30Days: number;
  };
  statusCounts: { OPEN: number; IN_PROGRESS: number; PENDING: number };
  byCategory: { name: string; value: number }[];
  byPriority: { name: string; value: number }[];
  rootCause: { name: string; value: number }[];
  recentActive: {
    id: string;
    ticketId: string;
    title: string;
    category: Category;
    priority: Priority;
    status: TicketStatus;
    slaTargetSeconds: number;
    activeWorkSeconds: number;
    pendingSeconds: number;
  }[];
}

export interface ManagedUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  title: string | null;
  division: string | null;
  active: boolean;
  lastLoginAt: string | null;
  lastActiveAt: string | null;
  createdAt: string;
  updatedAt: string;
  _count?: { workingTickets: number };
}

export interface SlaTarget {
  mttaMinutes: number;
  targetMinutes: number;
}

export interface SettingsResponse {
  settings: Record<string, string>;
  slaTargets: Record<Priority, SlaTarget>;
  defaultSlaTargets: Record<Priority, SlaTarget>;
  defaultTicketIdFormat: string;
}

export interface PublicTrack {
  ticketId: string;
  title: string;
  category: Category;
  priority: Priority;
  status: TicketStatus;
  approvalStatus: ApprovalStatus;
  assignedEngineer: string | null;
  requesterDivision: string | null;
  createdAt: string;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
  slaTargetMinutes: number;
  attachments: { filename: string; url: string; mimeType: string }[];
  updates: { author: string; body: string; createdAt: string; attachments: { filename: string; url: string; mimeType: string }[] }[];
}

export interface DemoUser extends User {}
