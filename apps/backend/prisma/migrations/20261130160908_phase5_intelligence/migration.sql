-- AlterTable
ALTER TABLE "Company" ADD COLUMN     "employeeCount" INTEGER,
ADD COLUMN     "foundedYear" INTEGER,
ADD COLUMN     "provenance" JSONB,
ADD COLUMN     "wikidataId" TEXT,
ADD COLUMN     "wikipediaUrl" TEXT;

-- AlterTable
ALTER TABLE "CompanyReview" ADD COLUMN     "userId" TEXT;

-- AlterTable
ALTER TABLE "CompanySalary" ADD COLUMN     "userId" TEXT;

-- AlterTable
ALTER TABLE "Job" ADD COLUMN     "feedId" TEXT,
ADD COLUMN     "validThrough" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "CompanyReview_userId_idx" ON "CompanyReview"("userId");

-- CreateIndex
CREATE INDEX "CompanySalary_userId_idx" ON "CompanySalary"("userId");

-- AddForeignKey
ALTER TABLE "CompanyReview" ADD CONSTRAINT "CompanyReview_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanySalary" ADD CONSTRAINT "CompanySalary_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
