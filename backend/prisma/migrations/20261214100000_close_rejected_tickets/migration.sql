UPDATE "Ticket"
SET "status" = 'CLOSED',
    "closedAt" = COALESCE("closedAt", CURRENT_TIMESTAMP),
    "autoCloseAt" = NULL
WHERE "approvalStatus" = 'REJECTED' AND "status" <> 'CLOSED';
