import type { Category, Priority, Ticket } from '@prisma/client';
import { prisma } from '../prisma.js';

export interface SlaTarget {
  mttaMinutes: number;
  targetMinutes: number;
}

export type SlaTargets = Record<Priority, SlaTarget>;

export const DEFAULT_SLA_TARGETS: SlaTargets = {
  P1: { mttaMinutes: 15, targetMinutes: 120 },
  P2: { mttaMinutes: 30, targetMinutes: 240 },
  P3: { mttaMinutes: 120, targetMinutes: 1440 },
  P4: { mttaMinutes: 240, targetMinutes: 4320 },
};

export const APPROVAL_CATEGORIES: Category[] = ['ISR', 'CRQ', 'ACT'];

export function approvalRequired(category: Category): boolean {
  return APPROVAL_CATEGORIES.includes(category);
}

export async function getSlaTargets(): Promise<SlaTargets> {
  const setting = await prisma.setting.findUnique({ where: { key: 'sla_targets' } });
  if (!setting) return { ...DEFAULT_SLA_TARGETS };
  try {
    const parsed = JSON.parse(setting.value) as Partial<SlaTargets>;
    return {
      P1: { ...DEFAULT_SLA_TARGETS.P1, ...(parsed.P1 || {}) },
      P2: { ...DEFAULT_SLA_TARGETS.P2, ...(parsed.P2 || {}) },
      P3: { ...DEFAULT_SLA_TARGETS.P3, ...(parsed.P3 || {}) },
      P4: { ...DEFAULT_SLA_TARGETS.P4, ...(parsed.P4 || {}) },
    };
  } catch {
    return { ...DEFAULT_SLA_TARGETS };
  }
}

export interface SlaSnapshot {
  activeWorkSeconds: number;
  pendingSeconds: number;
  slaTargetSeconds: number;
  remainingSeconds: number;
  running: boolean;
  breached: boolean;
}

type TimerTicket = Pick<
  Ticket,
  | 'activeWorkSeconds'
  | 'pendingSeconds'
  | 'workStartedAt'
  | 'pendingStartedAt'
  | 'slaTargetSeconds'
  | 'status'
  | 'resolvedAt'
  | 'closedAt'
>;

export function activeWorkSecondsOf(ticket: TimerTicket, now: Date = new Date()): number {
  const base = ticket.activeWorkSeconds ?? 0;
  if (ticket.status === 'IN_PROGRESS' && ticket.workStartedAt) {
    return base + Math.max(0, Math.floor((now.getTime() - new Date(ticket.workStartedAt).getTime()) / 1000));
  }
  return base;
}

export function pendingSecondsOf(ticket: TimerTicket, now: Date = new Date()): number {
  const base = ticket.pendingSeconds ?? 0;
  if (ticket.status === 'PENDING' && ticket.pendingStartedAt) {
    return base + Math.max(0, Math.floor((now.getTime() - new Date(ticket.pendingStartedAt).getTime()) / 1000));
  }
  return base;
}

export function slaSnapshot(ticket: TimerTicket, now: Date = new Date()): SlaSnapshot {
  const active = activeWorkSecondsOf(ticket, now);
  const pending = pendingSecondsOf(ticket, now);
  const remaining = (ticket.slaTargetSeconds ?? 0) - active;
  const stopped = ticket.status === 'RESOLVED' || ticket.status === 'CLOSED';
  return {
    activeWorkSeconds: active,
    pendingSeconds: pending,
    slaTargetSeconds: ticket.slaTargetSeconds ?? 0,
    remainingSeconds: remaining,
    running: ticket.status === 'IN_PROGRESS',
    breached: !stopped && remaining <= 0,
  };
}

export function minutes(seconds: number | null | undefined): number | null {
  if (seconds === null || seconds === undefined) return null;
  return Math.round((seconds / 60) * 100) / 100;
}
