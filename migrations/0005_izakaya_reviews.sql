-- CreateTable
CREATE TABLE "izakaya_reviews" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "izakaya_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,
    "request_id" TEXT NOT NULL,
    "display" TEXT NOT NULL,
    "display_name" TEXT,
    "body" TEXT NOT NULL,
    "day_jst" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "izakaya_reviews_izakaya_id_fkey" FOREIGN KEY ("izakaya_id") REFERENCES "izakayas" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT "izakaya_reviews_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION
);

-- CreateIndex
CREATE INDEX "izakaya_reviews_izakaya_id_id_idx" ON "izakaya_reviews"("izakaya_id", "id");

-- CreateIndex
CREATE INDEX "izakaya_reviews_user_id_day_jst_idx" ON "izakaya_reviews"("user_id", "day_jst");

-- CreateIndex
CREATE UNIQUE INDEX "izakaya_reviews_user_id_request_id_key" ON "izakaya_reviews"("user_id", "request_id");

