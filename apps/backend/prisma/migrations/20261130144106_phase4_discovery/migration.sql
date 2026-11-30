-- CreateEnum
CREATE TYPE "FeedProvider" AS ENUM ('GREENHOUSE', 'LEVER', 'ASHBY', 'REMOTIVE');

-- CreateTable
CREATE TABLE "JobFeed" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" "FeedProvider" NOT NULL,
    "token" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "lastRunAt" TIMESTAMP(3),
    "lastSuccessAt" TIMESTAMP(3),
    "lastError" TEXT,
    "lastFound" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobFeed_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "JobFeed_userId_provider_token_key" ON "JobFeed"("userId", "provider", "token");

-- AddForeignKey
ALTER TABLE "JobFeed" ADD CONSTRAINT "JobFeed_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
