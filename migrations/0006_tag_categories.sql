-- AlterTable
ALTER TABLE "tags" ADD COLUMN "category" TEXT;

-- 今あるタグに見出しを入れる（差分台帳 C-054。2026-12-25 Nao の決定の分け方）。見出しが空の行だけを書く。
-- 取り込み（scripts/migrate/lib/import-sql.ts）も同じ文（app/lib/tag-categories.ts の TAG_CATEGORY_SEED_SQL）を流す（本番〈P7〉はこの後にタグを取り込むため）。
-- 当て済みになったら、このファイルは変えない（test/node/tag-categories-migration.test.ts が固定の写しと比べる）。分け方を変えるときは新しいマイグレーションを足す。
UPDATE "tags" SET "category" = CASE trim("name")
  WHEN '西成エリア' THEN 'area'
  WHEN '新世界エリア' THEN 'area'
  WHEN '立ち呑み' THEN 'style'
  WHEN '座り呑み' THEN 'style'
  WHEN '朝呑み' THEN 'time'
  WHEN '昼呑み' THEN 'time'
  WHEN '串カツ' THEN 'food'
  WHEN 'ホルモン' THEN 'food'
  WHEN 'たこ焼き' THEN 'food'
  WHEN 'お好み焼き' THEN 'food'
  WHEN '焼き鳥' THEN 'food'
  WHEN '寿司' THEN 'food'
  WHEN '刺身' THEN 'food'
  WHEN '焼肉' THEN 'food'
  WHEN 'おでん' THEN 'food'
  WHEN 'うどんそば' THEN 'food'
  WHEN 'ラーメン' THEN 'food'
  WHEN '中華料理' THEN 'food'
  WHEN '韓国料理' THEN 'food'
  WHEN 'カレー' THEN 'food'
  WHEN 'お鍋' THEN 'food'
  WHEN 'レトロ' THEN 'mood'
  WHEN '酒が濃い' THEN 'mood'
  WHEN '食堂' THEN 'mood'
  WHEN 'バー' THEN 'mood'
  WHEN '喫茶店' THEN 'mood'
  WHEN 'カラオケ' THEN 'mood'
  WHEN 'ライブ演奏' THEN 'mood'
  WHEN '銭湯' THEN 'mood'
  END WHERE "category" IS NULL AND trim("name") IN ('西成エリア', '新世界エリア', '立ち呑み', '座り呑み', '朝呑み', '昼呑み', '串カツ', 'ホルモン', 'たこ焼き', 'お好み焼き', '焼き鳥', '寿司', '刺身', '焼肉', 'おでん', 'うどんそば', 'ラーメン', '中華料理', '韓国料理', 'カレー', 'お鍋', 'レトロ', '酒が濃い', '食堂', 'バー', '喫茶店', 'カラオケ', 'ライブ演奏', '銭湯');
