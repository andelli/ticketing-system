import type { Prisma } from '@prisma/client';

export const HIDDEN_APPROVAL_STATUSES = ['PENDING_APPROVAL', 'REJECTED'] as const;

export function hiddenForRole(role: string): boolean {
  return role !== 'MANAGER';
}

export function visibilityFilter(role: string): Prisma.TicketWhereInput {
  if (!hiddenForRole(role)) return {};
  return { approvalStatus: { notIn: [...HIDDEN_APPROVAL_STATUSES] as never[] } };
}

export function isTicketVisible(approvalStatus: string, role: string): boolean {
  if (!hiddenForRole(role)) return true;
  return !(HIDDEN_APPROVAL_STATUSES as readonly string[]).includes(approvalStatus);
}
