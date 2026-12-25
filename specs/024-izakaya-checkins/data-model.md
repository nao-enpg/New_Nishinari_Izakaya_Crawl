# Data Model: 居酒屋のチェックインと来店回数（F24）

spec: [spec.md](spec.md)、research: [research.md](research.md)

## 1. テーブル（`prisma/schema.prisma` に足す）

```prisma
/// 居酒屋のチェックイン（F24。specs/024-izakaya-checkins の data-model.md の 1）。1回1行。座標・距離・位置の粗さは持たない（FR-019）
model IzakayaCheckin {
  id         Int      @id @default(autoincrement())
  /// どの店に来たか
  izakayaId  Int      @map("izakaya_id")
  /// 来た人（セッションのユーザー。画面と応答には、本人の回数としてだけ出す。FR-018）
  userId     Int      @map("user_id")
  /// 日本時間の朝5時区切りの日付 YYYY-MM-DD（1店1日1回・1日30店の「1日」と、詳細の「最終来店 M月D日」。FR-006。research.md R-05）
  visitDay   String   @map("visit_day")
  createdAt  DateTime @map("created_at")
  izakaya    Izakaya  @relation(fields: [izakayaId], references: [id], onDelete: NoAction, onUpdate: NoAction)
  user       User     @relation(fields: [userId], references: [id], onDelete: NoAction, onUpdate: NoAction)

  @@unique([userId, izakayaId, visitDay], map: "izakaya_checkins_user_id_izakaya_id_visit_day_key")
  @@index([userId, visitDay], map: "izakaya_checkins_user_id_visit_day_idx")
  @@map("izakaya_checkins")
}
```

- `Izakaya` と `User` に対の関係（`checkins IzakayaCheckin[]`）を足す。
- 行は作ったら変えない（取り消し・編集が無い。FR-010）ので、`updated_at` は持たない。
- 一意の索引 `(user_id, izakaya_id, visit_day)` が、1店1日1回を DB で守る（FR-019）。前の2列で、本人の店ごとの回数（一覧・マイページの `GROUP BY izakaya_id`、詳細の1店の `COUNT`・`MAX`）も読める。
- 索引 `(user_id, visit_day)` は、1日30店の数え上げ（書く文の副問い合わせ）に使う。
- 書きは1件ごとに行1つと索引2つ（D1 は索引の更新も書きの行に数える）。

| 列 | 型 | 空 | 中身 |
| --- | --- | --- | --- |
| `id` | INTEGER | NOT NULL | 番号（自動。画面と応答には出さない） |
| `izakaya_id` | INTEGER | NOT NULL | 店（`izakayas.id`。`ON DELETE NO ACTION`） |
| `user_id` | INTEGER | NOT NULL | 来た人（`users.id`。`ON DELETE NO ACTION`） |
| `visit_day` | TEXT | NOT NULL | 朝5時区切りの日付 `YYYY-MM-DD` |
| `created_at` | DATETIME | NOT NULL | 作った日時（`toDbDateTime` の形） |

## 2. マイグレーション（`migrations/0007_izakaya_checkins.sql`）

- `prisma migrate diff --from-schema <0006 までの schema> --to-schema prisma/schema.prisma --script` で作る（CLAUDE.md。出力に `CREATE TABLE` があることを確かめる）。見込みは次の形（足すだけ。テーブルの作り直しは無いので、作り直しの決まった文は要らない）。

```sql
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
```

- 番号 `0007` は、タグの見出し分けの `0006_tag_categories.sql`（2026-12-25 に main 入り）の後（research.md R-16）。
- 1つ前の版のコードでも動く（テーブルを足すだけ）。`scripts/deploy.sh` はコードより先にマイグレーションを当てる。
- `node scripts/check-migrations.ts` で、スキーマとの食い違いが無いことと、参照が `ON DELETE NO ACTION` だけであることを確かめる。

## 3. 文（`app/lib/checkins.server.ts`）

値はいつも `bind` で渡す（文に埋め込まない）。要求の中では Prisma の client を使わず `env.DB` の文だけ。

### 3.1 本人の回数（読み出し）

**一覧・マイページ**（店ごと。`checkinCountsStatement(db, userId)`。ログイン中だけ、それぞれの読み取りの `batch()` に足す）

```sql
SELECT izakaya_id, COUNT(*) AS n FROM izakaya_checkins WHERE user_id = ?1 GROUP BY izakaya_id
```

結果は `Record<number, number>`（1回以上の店だけ。0回の店は行が無いので入らない）。一覧では載せていない店の行も数に入るが、カードは載せている店だけなので出ない。

**詳細**（1店。`checkinVisitStatement(db, userId, izakayaId, today)`。ログイン中だけ、詳細の `batch()` に足す）

```sql
SELECT COUNT(*) AS n, MAX(visit_day) AS last_day, COALESCE(SUM(visit_day = ?3), 0) AS today
FROM izakaya_checkins WHERE user_id = ?1 AND izakaya_id = ?2
```

`?3` は loader が取った今の時刻の `visitDayJst(now)`。結果は `{ count: n, lastDay: last_day（0回なら null）, today: today > 0 }`。

**詳細の店の文**（`getIzakayaDetail` の1文目）に `lat, lng, location_fetched_at` を足し、ログイン中だけ `isLocationValid` で有効な座標（`{ lat, lng }` か `null`）にして返す（research.md R-07）。

### 3.2 チェックインする（`createCheckin`。`POST /izakaya_checkins`）

`batch()` の1回に4文。値は `?1` ユーザー、`?2` 店、`?3` `visitDayJst(now)`、`?4` `toDbDateTime(now)`、`?5` `toDbDateTime(locationExpiryCutoff(now))`、`?6` `CHECKIN_DAILY_LIMIT`（30）。

```sql
-- 1. 作る（載せている店・有効な座標・その日の数が 30 未満。同じ人・店・日は一意の索引で作らない）
INSERT INTO izakaya_checkins (izakaya_id, user_id, visit_day, created_at)
SELECT i.id, ?1, ?3, ?4 FROM izakayas i
WHERE i.id = ?2 AND i.hidden = 0 AND i.place_id IS NOT NULL
  AND i.lat IS NOT NULL AND i.lng IS NOT NULL
  AND i.location_fetched_at IS NOT NULL AND i.location_fetched_at > ?5
  AND (SELECT COUNT(*) FROM izakaya_checkins WHERE user_id = ?1 AND visit_day = ?3) < ?6
ON CONFLICT (user_id, izakaya_id, visit_day) DO NOTHING
RETURNING id;

-- 2. 同じ日の同じ店の行（1 で作らなかったときの「済み」の見分け）
SELECT 1 AS done FROM izakaya_checkins WHERE user_id = ?1 AND izakaya_id = ?2 AND visit_day = ?3;

-- 3. 店が載っているか・座標が有効か（1 で作らなかったときの理由の見分け）
SELECT (lat IS NOT NULL AND lng IS NOT NULL AND location_fetched_at IS NOT NULL AND location_fetched_at > ?5) AS located
FROM izakayas WHERE id = ?2 AND hidden = 0 AND place_id IS NOT NULL;

-- 4. 新しい回数と最後の日（応答に入れる。research.md R-06）
SELECT COUNT(*) AS n, MAX(visit_day) AS last_day FROM izakaya_checkins WHERE user_id = ?1 AND izakaya_id = ?2;
```

- 結果の分け方（`CreateCheckinOutcome`）: 1 が行を返した → `created`。返さず、2 に行がある → `already`（1回目と同じ成功。回数は増えない。上限より先に見る）。3 に行が無い → `not_found`。3 の `located` が偽 → `no_location`。ほか → `limited`。
- `location_fetched_at` の比べ方は、保存されている形（`toDbDateTime` の文字）と同じ形の文字で比べる。境（30 日ちょうど）が `isLocationValid`（`>`）と同じになることを結合テストで確かめる。保存の形が混ざっているときは、`julianday()` で比べる形に替える（実装のときに今の行の形を確かめて決める）。
- 1 の `SELECT` に `WHERE` があるので、`INSERT … SELECT … ON CONFLICT` の構文のあいまいさは起きない（SQLite の決まり）。
- 2つのタブから同時に届いても、一意の索引で行は1つ（2つ目は `already`）。30 店目と 31 店目が同時に届くと、D1 は文を1つずつ流すので、1つの文の中の数え上げと書き込みの間にほかの書き込みは入らない。

### 3.3 運営が消す（手順書。`docs/operations/checkin-removal.md`。research.md R-14）

```sql
DELETE FROM izakaya_checkins WHERE user_id = <番号>;                       -- その人の全部
DELETE FROM izakaya_checkins WHERE user_id = <番号> AND izakaya_id = <番号>;  -- 特定の店だけ
```

`izakaya_checkins` を参照するテーブルは無いので、連鎖削除も参照の壊れも無い（憲法 II）。

### 3.4 書く処理の決まり（`docs/architecture.md` の 14 節に足す）

- チェックインは1回1行。作るのは `createCheckin` の1つの `INSERT … SELECT` だけで、変えない・消さない（運営の手順書の `DELETE` を除く）。
- ユーザーを消す機能は今は無い。作るときは、先にその人の `izakaya_checkins` の行を消す（参照は NO ACTION。D1）。店の行を消す機能も無い（非表示にするだけ）。

## 4. 画面に渡す値

### 4.1 詳細の loader（`app/routes/izakaya.tsx`）に足す値

```ts
type CheckinDetail = {
  /** 店の有効な座標（取得から 30 日以内）。無ければ null（ボタンを押せない形にする。FR-013） */
  location: { lat: number; lng: number } | null;
  visits: {
    /** 本人のこの店の回数（0 以上） */
    count: number;
    /** 最後の visit_day（YYYY-MM-DD）。0回なら null */
    lastDay: string | null;
    /** 今日（朝5時区切り）もう記録があるか（S-01 の A の済みの形） */
    today: boolean;
  };
};
// loader の値: { ...今の値, checkin: CheckinDetail | null }  … ログインしていなければ null
```

### 4.2 一覧の loader（`IzakayaListData`）に足す値

```ts
/** 本人の店ごとの回数（店の番号 → 回数。1回以上の店だけ）。ログインしていなければ {} */
visitCounts: Record<number, number>;
```

### 4.3 マイページの loader（`app/routes/profile.tsx`）に足す値

```ts
/** お気に入りの店の、本人の回数（1回以上の店だけ） */
visitCounts: Record<number, number>;
```

### 4.4 カード（`IzakayaCard`）に足す引数

```ts
/** 本人の来店回数。1以上のときだけ「来店 n回」を描く。渡さない・0 なら描かない（旅程表・おぢのシートは渡さない） */
visitCount?: number;
```

- どの値にも、チェックインの番号・作った日時（時刻まで）・ユーザーの番号・ほかの人の値を入れない（FR-018。research.md R-09）。

## 5. 応答の値（`contracts/http.md`）

```ts
type CheckinResponse =
  | { ok: true; status: "created" | "already"; visits: { count: number; lastDay: string } }
  | { ok: false; error: "unauthenticated" | "not_found" | "no_location" | "limited" }
  | { ok: false; error: "network" | "server" }; // clientAction（runServerAction）が作る
```

## 6. 決まりの値と関数（`app/lib/checkins/rules.ts`。純粋。サーバーとブラウザの両方で使う）

| 名前 | 値・中身 |
| --- | --- |
| `CHECKIN_RADIUS_METERS` | 100 |
| `CHECKIN_DAILY_LIMIT` | 30 |
| `CHECKIN_DAY_START_HOUR_JST` | 5 |
| `CHECKIN_POSITION_OPTIONS` | `{ enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 }` |
| `visitDayJst(now)` | 朝5時区切りの日付 `YYYY-MM-DD`（R-05） |
| `isWithinCheckinRadius(meters)` | `meters <= 100` |
| `formatCheckinDistance(meters, texts)` | 10m 単位で切り上げて「約110m」「約240m」、切り上げて 1,000m 以上は小数第1位の km「約1.2km」（100m より遠いのに 100m 以下と出さない。徒歩の分は出さない） |
| `formatVisitDay(day, locale)` | 「12月24日」／「Dec 24」 |
| `checkinFailureNotice(reason)` | 位置情報の失敗の理由 → 帯の文のキー（S-02 の A なら3つ） |
| `isCheckinSubmission(formMethod, formAction)` | チェックインの送信か（`shouldRevalidate` が使う） |

## 7. チェックインの状態の移り方（詳細のボタン）

```text
ログインしていない ─────────────────────────────▶ ログインへのリンク（いつも押せる）
ログイン中・動き出す前 ─────────────────────────▶ 押せない
ログイン中・座標が無い ─────────────────────────▶ 押せない＋添え書き
ログイン中・今日済み（S-01 の A）──────────────▶ 「今日はチェックイン済み」押せない
ログイン中・押せる ──押す──▶ 確かめている ──位置情報の失敗──▶ 帯（理由）→ 押せる
                                         ├─遠い────────────▶ 帯（距離）→ 押せる
                                         └─100m 以内──▶ 送っている ──created / already──▶ 帯・回数を替える → 今日済み
                                                                    └─失敗・断られた───▶ 帯 → 押せる（limited・no_location・not_found のあとも押せる形のまま）
```
