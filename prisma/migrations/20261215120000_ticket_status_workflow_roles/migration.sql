-- Workflow roles move from code (constants/workflow.ts) onto the status itself,
-- ticked on Settings -> Workflow -> Statuses. Carries today's mapping so nothing
-- changes on day one. TicketStatus syncs "full", so the counters pick the values up.
-- Release order: counters first, then d_office applies it.

-- AlterTable
ALTER TABLE "TicketStatus" ADD COLUMN "workflowRoles" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Carry today's constant
UPDATE "TicketStatus" SET "workflowRoles" = ARRAY['shipToService'] WHERE "id" = 'S62';
UPDATE "TicketStatus" SET "workflowRoles" = ARRAY['atServiceCentre'] WHERE "id" = 'S65';
UPDATE "TicketStatus" SET "workflowRoles" = ARRAY['readyToBill', 'repairReady'] WHERE "id" = 'S6';
UPDATE "TicketStatus" SET "workflowRoles" = ARRAY['repairReceived'] WHERE "id" = 'S1';
