-- CreateEnum
CREATE TYPE "SessionStatus" AS ENUM ('ACTIVE', 'PAUSED', 'COMPLETED');

-- CreateTable
CREATE TABLE "StudySession" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "status" "SessionStatus" NOT NULL,
    "startedAt" TIMESTAMPTZ(3) NOT NULL,
    "endedAt" TIMESTAMPTZ(3),

    CONSTRAINT "StudySession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudySegment" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "startedAt" TIMESTAMPTZ(3) NOT NULL,
    "endedAt" TIMESTAMPTZ(3),

    CONSTRAINT "StudySegment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StudySession_workspaceId_status_idx" ON "StudySession"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "StudySession_workspaceId_taskId_startedAt_idx" ON "StudySession"("workspaceId", "taskId", "startedAt");

-- CreateIndex
CREATE INDEX "StudySegment_workspaceId_sessionId_startedAt_idx" ON "StudySegment"("workspaceId", "sessionId", "startedAt");

-- AddForeignKey
ALTER TABLE "StudySession" ADD CONSTRAINT "StudySession_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudySession" ADD CONSTRAINT "StudySession_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudySegment" ADD CONSTRAINT "StudySegment_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudySegment" ADD CONSTRAINT "StudySegment_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "StudySession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written partial unique indexes. Prisma cannot express partial
-- indexes in schema.prisma. One open (non-completed) session per workspace
-- is the database backstop behind the service-level 409
-- SESSION_ALREADY_ACTIVE; one open segment per session keeps pause/resume
-- honest under concurrency.
CREATE UNIQUE INDEX "study_session_one_open_per_workspace"
    ON "StudySession" ("workspaceId")
    WHERE "status" <> 'COMPLETED';

CREATE UNIQUE INDEX "study_segment_one_open_per_session"
    ON "StudySegment" ("sessionId")
    WHERE "endedAt" IS NULL;

-- Hand-written CHECK constraints, named like the ones in the init migration.
ALTER TABLE "StudySession"
    ADD CONSTRAINT "study_session_ended_after_started"
    CHECK ("endedAt" IS NULL OR "endedAt" >= "startedAt");

ALTER TABLE "StudySegment"
    ADD CONSTRAINT "study_segment_ended_after_started"
    CHECK ("endedAt" IS NULL OR "endedAt" >= "startedAt");
