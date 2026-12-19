-- AlterTable
ALTER TABLE "oji_consultations" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'normal';
ALTER TABLE "oji_consultations" ADD COLUMN "variety_json" TEXT;
ALTER TABLE "oji_consultations" ADD COLUMN "others_count" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "oji_consultation_turns" ADD COLUMN "reaction" TEXT;

-- AlterTable
ALTER TABLE "oji_recommendations" ADD COLUMN "round" INTEGER NOT NULL DEFAULT 0;
