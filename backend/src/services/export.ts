import ExcelJS from 'exceljs';
import type { Prisma, Ticket } from '@prisma/client';
import { prisma } from '../prisma.js';
import { decimalMinutes, formatDateTime } from '../lib/format.js';
import { getSetting, DEFAULT_SETTINGS } from '../lib/settings.js';
import type { KpiResult } from './kpi.js';

type ExportFormat = 'xlsx' | 'csv';

function csvEscape(value: unknown): string {
  if (value === null || value === undefined) return '';
  const s = String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function toCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(csvEscape).join(',')];
  for (const row of rows) lines.push(row.map(csvEscape).join(','));
  return '\uFEFF' + lines.join('\r\n');
}

async function sheetToBuffer(workbook: ExcelJS.Workbook): Promise<Buffer> {
  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

const TICKET_HEADERS = [
  'Ticket ID', 'Category', 'Priority', 'Title', 'Status', 'Created By / Requester', 'Requester Division',
  'In Progress By', 'Helpdesk Ticket ID', 'Customer Service ID', 'Work Order', 'Circuit ID', 'Created At', 'Acknowledged At', 'Resolved At', 'Closed At',
  'MTTA (Minutes)', 'Active Work / MTTR (Minutes)', 'Total Pending (Minutes)', 'Pending Reasons History',
  'SLA Target (Minutes)', 'SLA Result (MET/BREACHED)', 'Complexity Weight (Final)', 'Reopen Count',
  'Root Cause Category', 'RCA Summary', 'Action Taken',
];

type ExportTicket = Ticket & {
  createdBy: { name: string } | null;
  workers: { user: { name: string } }[];
  pendingLogs: { reason: string; startedAt: Date }[];
};

function ticketRow(t: ExportTicket): unknown[] {
  const finalWeight = t.finalWeight ?? t.complexityWeight;
  return [
    t.ticketId, t.category, t.priority, t.title, t.status,
    t.isExternalRequest ? t.requesterName : t.createdBy?.name ?? t.requesterName,
    t.requesterDivision ?? '',
    t.workers.map((w) => w.user.name).join(', '), t.helpdeskTicketId ?? '', t.customerServiceId ?? '', t.workOrderNumber ?? '', t.circuitId ?? '', formatDateTime(t.createdAt),
    formatDateTime(t.acknowledgedAt), formatDateTime(t.resolvedAt), formatDateTime(t.closedAt),
    decimalMinutes(t.mttaSeconds), decimalMinutes(t.activeWorkSeconds), decimalMinutes(t.pendingSeconds),
    t.pendingLogs.map((p) => `${formatDateTime(p.startedAt)}: ${p.reason}`).join(' | '),
    decimalMinutes(t.slaTargetSeconds), t.activeWorkSeconds <= t.slaTargetSeconds ? 'MET' : 'BREACHED',
    finalWeight, t.reopenCount, t.rootCauseCategory ?? '', t.rcaSummary ?? '', t.actionTaken ?? '',
  ];
}

export async function exportTickets(where: Prisma.TicketWhereInput, format: ExportFormat) {
  const tickets = await prisma.ticket.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: {
      createdBy: { select: { name: true } },
      workers: { include: { user: { select: { name: true } } }, orderBy: { createdAt: 'asc' } },
      pendingLogs: { orderBy: { startedAt: 'asc' }, select: { reason: true, startedAt: true } },
    },
  });

  const rows = tickets.map(ticketRow);

  if (format === 'csv') {
    return { buffer: Buffer.from(toCsv(TICKET_HEADERS, rows), 'utf-8'), contentType: 'text/csv; charset=utf-8' };
  }

  const orgName = (await getSetting('org_name'))?.trim() || DEFAULT_SETTINGS.org_name;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = orgName;
  const sheet = workbook.addWorksheet('Tickets');
  sheet.addRow(TICKET_HEADERS);
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF18181B' } };
  header.alignment = { vertical: 'middle', horizontal: 'center' };
  rows.forEach((r) => sheet.addRow(r));

  const widths = [22, 10, 10, 40, 14, 22, 22, 22, 22, 22, 18, 18, 22, 22, 22, 22, 14, 22, 20, 60, 18, 22, 20, 12, 22, 50, 50];
  widths.forEach((w, i) => {
    sheet.getColumn(i + 1).width = w;
  });
  sheet.views = [{ state: 'frozen', xSplit: 1, ySplit: 1 }];
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: TICKET_HEADERS.length } };

  return {
    buffer: await sheetToBuffer(workbook),
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
}

const KPI_HEADERS = [
  'Engineer', 'Email', 'Division', 'Tickets Closed', 'Weighted Points', 'Avg MTTA (Minutes)',
  'Avg Active MTTR (Minutes)', 'SLA Compliance (%)', 'First-Time Fix (%)', 'RCA Compliance (%)',
  'Reopen Count', 'Resolved Count',
];

function kpiRows(kpi: KpiResult): unknown[][] {
  const rows = kpi.engineers.map((e) => [
    e.engineerName, e.engineerEmail, e.division ?? '', e.ticketsClosed, e.weightedPoints, e.avgMttaMinutes,
    e.avgMttrMinutes, e.slaCompliance, e.firstTimeFixRate, e.rcaCompliance, e.reopenCount, e.resolvedCount,
  ]);
  const t = kpi.team;
  rows.push(['TEAM TOTAL', '', '', t.ticketsClosed, t.weightedPoints, t.avgMttaMinutes, t.avgMttrMinutes, t.slaCompliance, t.firstTimeFixRate, t.rcaCompliance, t.reopenCount, t.resolvedCount]);
  return rows;
}

export async function exportKpi(kpi: KpiResult, format: ExportFormat) {
  const rows = kpiRows(kpi);
  if (format === 'csv') {
    return { buffer: Buffer.from(toCsv(KPI_HEADERS, rows), 'utf-8'), contentType: 'text/csv; charset=utf-8' };
  }
  const orgName = (await getSetting('org_name'))?.trim() || DEFAULT_SETTINGS.org_name;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = orgName;
  const sheet = workbook.addWorksheet('Staff KPI');
  sheet.addRow([`Staff KPI Report — ${formatDateTime(kpi.range.from)} s/d ${formatDateTime(kpi.range.to)}`]);
  sheet.mergeCells(1, 1, 1, KPI_HEADERS.length);
  sheet.getRow(1).font = { bold: true, size: 13 };
  sheet.addRow(KPI_HEADERS);
  const header = sheet.getRow(2);
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF18181B' } };
  rows.forEach((r) => sheet.addRow(r));
  const widths = [26, 30, 22, 14, 16, 18, 24, 18, 18, 18, 14, 16];
  widths.forEach((w, i) => {
    sheet.getColumn(i + 1).width = w;
  });
  return {
    buffer: await sheetToBuffer(workbook),
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
}
