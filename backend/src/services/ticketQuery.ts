import type { Prisma } from '@prisma/client';
import { visibilityFilter } from '../lib/visibility.js';

export interface TicketQuery {
  status?: string;
  priority?: string;
  category?: string;
  assignee_id?: string;
  date_from?: string;
  date_to?: string;
  search?: string;
  scope?: string;
  approval?: string;
}

const csv = (v?: string) =>
  v
    ? v
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

export function buildTicketWhere(q: TicketQuery, userId: string, role: string): Prisma.TicketWhereInput {
  const where: Prisma.TicketWhereInput = {};
  const and: Prisma.TicketWhereInput[] = [];

  const visibility = visibilityFilter(role);
  if (visibility.approvalStatus) and.push(visibility);

  const statuses = csv(q.status);
  if (statuses.length) where.status = { in: statuses as never[] };

  const priorities = csv(q.priority);
  if (priorities.length) where.priority = { in: priorities as never[] };

  const categories = csv(q.category);
  if (categories.length) where.category = { in: categories as never[] };

  if (q.assignee_id) {
    if (q.assignee_id === 'unassigned') where.workers = { none: {} };
    else where.workers = { some: { userId: q.assignee_id } };
  }

  if (q.approval) where.approvalStatus = q.approval as never;

  if (q.scope === 'my') where.workers = { some: { userId } };
  if (q.scope === 'active') where.status = { in: ['OPEN', 'IN_PROGRESS', 'PENDING'] };
  if (q.scope === 'unassigned') {
    where.workers = { none: {} };
    where.status = { in: ['OPEN', 'REOPENED'] };
  }
  if (q.scope === 'pending_approval') where.approvalStatus = 'PENDING_APPROVAL';
  if (q.scope === 'pending_external') where.status = 'PENDING';

  if (q.date_from || q.date_to) {
    const createdAt: Prisma.DateTimeFilter = {};
    if (q.date_from) createdAt.gte = new Date(q.date_from);
    if (q.date_to) {
      const to = new Date(q.date_to);
      if (q.date_to.length <= 10) to.setHours(23, 59, 59, 999);
      createdAt.lte = to;
    }
    where.createdAt = createdAt;
  }

  if (q.search && q.search.trim()) {
    const term = q.search.trim();
    and.push({
      OR: [
        { ticketId: { contains: term, mode: 'insensitive' } },
        { title: { contains: term, mode: 'insensitive' } },
        { description: { contains: term, mode: 'insensitive' } },
        { helpdeskTicketId: { contains: term, mode: 'insensitive' } },
        { customerServiceId: { contains: term, mode: 'insensitive' } },
        { workOrderNumber: { contains: term, mode: 'insensitive' } },
        { circuitId: { contains: term, mode: 'insensitive' } },
        { requesterName: { contains: term, mode: 'insensitive' } },
        { workers: { some: { user: { name: { contains: term, mode: 'insensitive' } } } } },
      ],
    });
  }

  if (and.length) where.AND = and;
  return where;
}
