-- AlterTable
ALTER TABLE "Application" ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "createdBy" TEXT NOT NULL DEFAULT 'USER';

-- CreateIndex
CREATE INDEX "AutomationTask_status_scheduledAt_idx" ON "AutomationTask"("status", "scheduledAt");
