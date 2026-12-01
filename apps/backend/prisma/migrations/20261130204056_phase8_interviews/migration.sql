-- AlterTable
ALTER TABLE "MockInterview" ADD COLUMN     "difficulty" TEXT,
ADD COLUMN     "questionIds" TEXT[];

-- AlterTable
ALTER TABLE "MockInterviewAnswer" ADD COLUMN     "bankQuestionId" TEXT;
