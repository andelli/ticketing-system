/*
  Warnings:

  - Changed the type of `category` on the `Ticket` table. No cast exists, the column would be dropped and recreated, which cannot be done if there is data, since the column is required.

*/
-- AlterTable (preserve existing category values)
ALTER TABLE "Ticket" ALTER COLUMN "category" TYPE TEXT USING "category"::text;

-- DropEnum
DROP TYPE "Category";

-- CreateTable
CREATE TABLE "TicketCategory" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT 'blue',
    "description" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT false,
    "requiresReference" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TicketCategory_pkey" PRIMARY KEY ("code")
);

-- CreateIndex
CREATE INDEX "TicketCategory_active_sortOrder_idx" ON "TicketCategory"("active", "sortOrder");

-- Seed default categories
INSERT INTO "TicketCategory" ("code", "name", "color", "description", "active", "sortOrder", "requiresApproval", "requiresReference", "createdAt", "updatedAt")
VALUES
  ('INC', 'Incident', 'rose', 'Insiden operasional dari Helpdesk', true, 0, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('ISR', 'Internal Service Request', 'sky', 'Permintaan layanan dari divisi lain', true, 1, true, false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('CRQ', 'Change Request', 'violet', 'Perubahan terencana pada jaringan', true, 2, true, false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('ACT', 'Activity', 'emerald', 'Pekerjaan internal / aktivitas rutin', true, 3, true, false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;
