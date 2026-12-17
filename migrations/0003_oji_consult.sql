-- CreateTable
CREATE TABLE "oji_consultations" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "user_id" INTEGER NOT NULL,
    "request_id" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "counted" BOOLEAN NOT NULL,
    "day_jst" TEXT NOT NULL,
    "gemini_calls" INTEGER NOT NULL DEFAULT 0,
    "input_tokens" INTEGER NOT NULL DEFAULT 0,
    "output_tokens" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "oji_consultations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION
);

-- CreateTable
CREATE TABLE "oji_consultation_turns" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "consultation_id" INTEGER NOT NULL,
    "turn_no" INTEGER NOT NULL,
    "greeting" TEXT,
    "question" TEXT NOT NULL,
    "choices_json" TEXT NOT NULL,
    "answer_index" INTEGER,
    "created_at" DATETIME NOT NULL,
    "answered_at" DATETIME,
    CONSTRAINT "oji_consultation_turns_consultation_id_fkey" FOREIGN KEY ("consultation_id") REFERENCES "oji_consultations" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION
);

-- CreateTable
CREATE TABLE "oji_recommendations" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "consultation_id" INTEGER NOT NULL,
    "izakaya_id" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL,
    CONSTRAINT "oji_recommendations_consultation_id_fkey" FOREIGN KEY ("consultation_id") REFERENCES "oji_consultations" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT "oji_recommendations_izakaya_id_fkey" FOREIGN KEY ("izakaya_id") REFERENCES "izakayas" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION
);

-- CreateIndex
CREATE INDEX "oji_consultations_user_id_day_jst_idx" ON "oji_consultations"("user_id", "day_jst");

-- CreateIndex
CREATE INDEX "oji_consultations_day_jst_idx" ON "oji_consultations"("day_jst");

-- CreateIndex
CREATE UNIQUE INDEX "oji_consultations_user_id_request_id_key" ON "oji_consultations"("user_id", "request_id");

-- CreateIndex
CREATE UNIQUE INDEX "oji_consultation_turns_consultation_id_turn_no_key" ON "oji_consultation_turns"("consultation_id", "turn_no");

-- CreateIndex
CREATE INDEX "oji_recommendations_izakaya_id_idx" ON "oji_recommendations"("izakaya_id");

-- CreateIndex
CREATE UNIQUE INDEX "oji_recommendations_consultation_id_position_key" ON "oji_recommendations"("consultation_id", "position");

