import type { Prisma, PrismaClient } from '@prisma/client';

type Db = PrismaClient | Prisma.TransactionClient;

export interface AuditInput {
  ticketId?: string | null;
  userId?: string | null;
  userName: string;
  action: string;
  field?: string | null;
  oldValue?: string | null;
  newValue?: string | null;
  metadata?: Prisma.InputJsonValue;
}

export async function writeAudit(db: Db, input: AuditInput) {
  return db.auditLog.create({
    data: {
      ticketId: input.ticketId ?? null,
      userId: input.userId ?? null,
      userName: input.userName,
      action: input.action,
      field: input.field ?? null,
      oldValue: input.oldValue ?? null,
      newValue: input.newValue ?? null,
      metadata: input.metadata,
    },
  });
}
