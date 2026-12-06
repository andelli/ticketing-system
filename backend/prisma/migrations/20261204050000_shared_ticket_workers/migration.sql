CREATE TABLE "TicketWorker" (
    "ticketId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TicketWorker_pkey" PRIMARY KEY ("ticketId","userId")
);

CREATE INDEX "TicketWorker_userId_idx" ON "TicketWorker"("userId");

ALTER TABLE "TicketWorker" ADD CONSTRAINT "TicketWorker_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TicketWorker" ADD CONSTRAINT "TicketWorker_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "TicketWorker" ("ticketId", "userId", "createdAt")
SELECT "id", "assignedToId", CURRENT_TIMESTAMP
FROM "Ticket"
WHERE "assignedToId" IS NOT NULL;

DROP INDEX IF EXISTS "Ticket_assignedToId_idx";
ALTER TABLE "Ticket" DROP CONSTRAINT IF EXISTS "Ticket_assignedToId_fkey";
ALTER TABLE "Ticket" DROP COLUMN "assignedToId";
