CREATE TABLE IF NOT EXISTS "GuideVisit" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "campaign" TEXT NOT NULL,
    "landing" TEXT NOT NULL,
    "maps" DATETIME,
    "ratingStart" DATETIME,
    "formView" DATETIME,
    "photo" DATETIME,
    "saved" DATETIME
);

CREATE INDEX IF NOT EXISTS "GuideVisit_createdAt_idx" ON "GuideVisit"("createdAt");
