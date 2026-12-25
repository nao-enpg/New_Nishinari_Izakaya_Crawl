-- CreateTable
CREATE TABLE "izakaya_checkins" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "izakaya_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,
    "visit_day" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL,
    CONSTRAINT "izakaya_checkins_izakaya_id_fkey" FOREIGN KEY ("izakaya_id") REFERENCES "izakayas" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT "izakaya_checkins_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION
);

-- CreateIndex
CREATE INDEX "izakaya_checkins_user_id_visit_day_idx" ON "izakaya_checkins"("user_id", "visit_day");

-- CreateIndex
CREATE UNIQUE INDEX "izakaya_checkins_user_id_izakaya_id_visit_day_key" ON "izakaya_checkins"("user_id", "izakaya_id", "visit_day");

