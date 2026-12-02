-- CreateTable
CREATE TABLE "VisitorQuestion" (
    "id" TEXT NOT NULL,
    "visitorId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VisitorQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MatchRating" (
    "id" TEXT NOT NULL,
    "visitorId" TEXT NOT NULL,
    "contentId" TEXT NOT NULL,
    "answerId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MatchRating_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VisitorQuestion_createdAt_idx" ON "VisitorQuestion"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "MatchRating_visitorId_contentId_key" ON "MatchRating"("visitorId", "contentId");

-- CreateIndex
CREATE INDEX "MatchRating_contentId_idx" ON "MatchRating"("contentId");
