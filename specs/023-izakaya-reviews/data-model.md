# Data Model: 居酒屋のクチコミと詳細の操作の整理（F23）

**Spec**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Research**: [research.md](research.md) | **Date**: 2026-12-22

決まり（憲法 II、`docs/architecture.md` の 14 節）: `$transaction` を使わない（1つの文か `env.DB.batch`）。連鎖削除を使わない（`ON DELETE NO ACTION`）。持ち主の確かめは書く文の条件の中。値はすべて `prepare().bind()` で渡す（`?1` から飛ばさずに番号を振る）。要求の中では Prisma の client を使わず、`env.DB` の文を使う。日時は `toDbDateTime`（`+00:00` 付きの ISO 8601、ミリ秒まで）。`CHECK` の制約は使わない（項目どうしの決まりは書く処理とテストで守る）。

この文書は、S-02 が A、S-03 が A'（どちらもおすすめ。S-03 の小さな選択は a）のときの形で書く。ほかの案に決まったら、関門1の後に直す。

## 1. テーブル（`prisma/schema.prisma` に足す）

```prisma
/// 居酒屋のクチコミ（F23。specs/023-izakaya-reviews の data-model.md）。1件1行。消しても行は残し、本人が消した行は前の日より前のものを定期の処理で消す（S-03 の A'）
model IzakayaReview {
  id          Int       @id @default(autoincrement())
  /// どの店へのクチコミか
  izakayaId   Int       @map("izakaya_id")
  /// 書いた人（セッションのユーザー。画面と応答には出さない。FR-009）
  userId      Int       @map("user_id")
  /// 書くシート（か JavaScript が無いときのフォーム）が1回ごとに作る UUID（二重送信の確かめ。research.md R-05）
  requestId   String    @map("request_id")
  /// 名前の出し方: named（ユーザー名で出す）・anonymous（匿名で出す）
  display     String
  /// named のときだけ、投稿したときのユーザーの名前（FR-015）。anonymous と消した行は NULL
  displayName String?   @map("display_name")
  /// 整えた後の本文（200 書記素まで。research.md R-07）。消した行は空の文字
  body        String
  /// 日本時間の日付 YYYY-MM-DD（1日の上限の「1日」と、画面に出す日付。FR-007・FR-014）
  dayJst      String    @map("day_jst")
  createdAt   DateTime  @map("created_at")
  updatedAt   DateTime  @map("updated_at")
  /// 消した日時（消していなければ NULL）
  removedAt   DateTime? @map("removed_at")
  /// 誰が消したか: author（本人）・operator（運営）。消していなければ NULL
  removedBy   String?   @map("removed_by")
  izakaya     Izakaya   @relation(fields: [izakayaId], references: [id], onDelete: NoAction, onUpdate: NoAction)
  user        User      @relation(fields: [userId], references: [id], onDelete: NoAction, onUpdate: NoAction)

  @@unique([userId, requestId], map: "izakaya_reviews_user_id_request_id_key")
  @@index([izakayaId, removedAt, id], map: "izakaya_reviews_izakaya_id_removed_at_id_idx")
  @@index([userId, dayJst], map: "izakaya_reviews_user_id_day_jst_idx")
  @@map("izakaya_reviews")
}
```

- `User` に `izakayaReviews IzakayaReview[]`、`Izakaya` に `izakayaReviews IzakayaReview[]` を足す（Prisma の対の関係。両方のテーブルの列は増えない）。
- 索引の使い道:
  - `(izakaya_id, removed_at, id)`: 詳細の一覧（`WHERE izakaya_id = ? AND removed_at IS NULL ORDER BY id DESC LIMIT 50`）と件数。SQLite は `IS NULL` を索引の等しい条件として使い、番号の順に読める。結合テストで `EXPLAIN QUERY PLAN` がこの索引を使うことを確かめる。
  - `(user_id, day_jst)`: 1日の上限の数え上げ。ユーザーごとの行を探すとき（将来ユーザーを消す処理）にも先頭の列で使える。
  - `(user_id, request_id)` の一意: 二重送信を1行に限る守り（同時に届いた2つ）。
- 定期の処理の削除（3.6）の `removed_by = 'author' AND day_jst < ?` には索引を足さない（見込みの行の数ではテーブルの全部を読んでも数千行。research.md R-18）。
- 値どうしの決まり（書く処理とテストで守る）: `display` は `named`・`anonymous` だけ。`display = 'anonymous'` なら `display_name` は NULL。`removed_at` と `removed_by` は2つとも有るか2つとも無い。消した行は `body = ''`・`display_name` は NULL。
- 入れないもの: メールアドレス・Google の ID・IP・セッション ID・Cookie・緯度経度・ブラウザの情報。
- 大きさの見込み: 1行 1KB 未満（本文は UTF-8 で多くて約 6KB の値も入るが、ふつうは数百バイト）。1年に数千行までの見込み（D1 Free の 5GB に十分収まる）。

## 2. マイグレーション（`migrations/0005_izakaya_reviews.sql`）

- 作り方は CLAUDE.md の「D1 のマイグレーション」: 今の `prisma/schema.prisma` を一時のファイルに写してから 1 を足し、`pnpm exec prisma migrate diff --from-schema <直前の写し> --to-schema prisma/schema.prisma --script` で SQL を作る。出力が空でないこと（`CREATE TABLE` があること）を確かめる。
- 中身は次の4文だけの見込み（F10 の `0003_oji_consult.sql` と同じく、新しいテーブルが今のテーブルを参照するだけ。親のテーブルの作り直しは出ない）:

  ```sql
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
      "removed_at" DATETIME,
      "removed_by" TEXT,
      CONSTRAINT "izakaya_reviews_izakaya_id_fkey" FOREIGN KEY ("izakaya_id") REFERENCES "izakayas" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION,
      CONSTRAINT "izakaya_reviews_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION
  );
  -- CreateIndex（3つ）
  CREATE INDEX "izakaya_reviews_izakaya_id_removed_at_id_idx" ON "izakaya_reviews"("izakaya_id", "removed_at", "id");
  CREATE INDEX "izakaya_reviews_user_id_day_jst_idx" ON "izakaya_reviews"("user_id", "day_jst");
  CREATE UNIQUE INDEX "izakaya_reviews_user_id_request_id_key" ON "izakaya_reviews"("user_id", "request_id");
  ```

- **足すだけで、テーブルの作り直し（`DROP TABLE`）は無い**。生成した SQL に `DROP` があったら、止めて報告する（CLAUDE.md の「作業の分担」）。作り直しの決まった文と `test/helpers/migrate-to.ts` のテストは要らない。
- `node scripts/check-migrations.ts` で、スキーマとの食い違い・参照の動作（`NO ACTION`）を確かめる。
- 1つ前の版のコード（F22 まで）は新しいテーブルを読まないので、マイグレーションを先に当てても動く（`scripts/deploy.sh` はコードより先に当てる。憲法 II の SHOULD）。入れたら戻せないが、足すだけなので困らない。
- D1 のマイグレーションを含むので、staging に出すのは main に入れた後（CLAUDE.md の「デプロイ」）。

## 3. 文（`app/lib/reviews.server.ts`）

### 3.1 詳細の一覧と件数（詳細の読み取りの `batch()` に足す）

今の `getIzakayaDetail` の `batch()`（店・タグの2文）に、次の2文を足し、往復1回のまま読む。`?1` は店の番号、`?2` は見ている人の番号（ログインしていなければ `0`。どの行にも当たらない）。

```sql
-- 3つ目: 件数（消していない行）
SELECT COUNT(*) AS total FROM izakaya_reviews WHERE izakaya_id = ?1 AND removed_at IS NULL;

-- 4つ目: 新しい順の 50 件まで（REVIEW_LIST_MAX）
SELECT
  CASE WHEN user_id = ?2 THEN id END AS mine_id,
  display, display_name, body, day_jst
FROM izakaya_reviews
WHERE izakaya_id = ?1 AND removed_at IS NULL
ORDER BY id DESC
LIMIT ?3;
```

- `user_id`・`id`（他人の行）・`created_at`・`request_id` は選ばない（FR-009。research.md R-06）。
- 店の文が0行（無い・非表示・place_id なし）なら、今どおり `null` を返し、loader が 404 を投げる（クチコミの文の結果は使わない）。
- 行から 4 の `ReviewItem` に写すとき: `display = 'named'` で `display_name` があれば `{ anonymous: false, name }`、ほかは `{ anonymous: true }`（名前の欄を作らない）。`mine_id` が数のときだけ `mine: { id }` を付ける。
- 店とタグの文と同じ `batch()` にするので、関数の引数に見ている人の番号を足す（loader は `userContext` から取る。要求の値から取らない）。

### 3.2 書く（`createReview`。`POST /izakaya_reviews`）

経路は `new Date()` を1回だけ取り、`dayJst(now)` と `toDbDateTime(now)` を作る。値は検証（`validateReviewForm`）を通した後のもの。`env.DB.batch()` の1回に次の3文:

```sql
-- 1つ目: 作る（条件をすべて文の中に持つ）
INSERT INTO izakaya_reviews
  (izakaya_id, user_id, request_id, display, display_name, body, day_jst, created_at, updated_at)
SELECT i.id, ?1, ?3, ?4, CASE WHEN ?4 = 'named' THEN u.name ELSE NULL END, ?5, ?6, ?7, ?7
FROM izakayas i JOIN users u ON u.id = ?1
WHERE i.id = ?2 AND i.hidden = 0 AND i.place_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM izakaya_reviews WHERE user_id = ?1 AND request_id = ?3)
  AND (SELECT COUNT(*) FROM izakaya_reviews WHERE user_id = ?1 AND day_jst = ?6) < ?8
ON CONFLICT (user_id, request_id) DO NOTHING
RETURNING id;

-- 2つ目: 同じ request_id の行（二重送信の見分け）
SELECT id, izakaya_id, removed_at FROM izakaya_reviews WHERE user_id = ?1 AND request_id = ?2;

-- 3つ目: 載せている店か
SELECT 1 AS listed FROM izakayas WHERE id = ?1 AND hidden = 0 AND place_id IS NOT NULL;
```

- 引数: `?1` ログイン中のユーザーの番号、`?2` 店の番号、`?3` `request_id`、`?4` `named` か `anonymous`、`?5` 整えた本文、`?6` 日本時間の日付、`?7` 今の日時、`?8` 1日の上限（`REVIEW_DAILY_LIMIT` = 10。定数から渡す）。2つ目・3つ目の文の番号は、それぞれの文で `?1` から振り直す。
- 表示名は同じ文の中で `users.name` から写す（要求の値の名前は読まない。FR-015。research.md R-08）。
- `NOT EXISTS` は、二重送信のときに行を作ろうとしない（作ろうとすると番号の記録が進むことがある）。`ON CONFLICT` は同時に届いた2つの守り（F10 の 3.1 と同じ）。
- 1日の数は消した行も数える（`removed_at` で絞らない。FR-014、S-03 の A'。今日の行は 3.6 の定期の処理で消さない）。店を問わない。
- 結果の分け方:

| 1つ目 | 2つ目 | 3つ目 | 結果 |
| --- | --- | --- | --- |
| 行あり | — | — | 作った（`created`） |
| 行なし | 行あり（同じ店・消していない） | — | 二重送信（`duplicate`。1回目と同じ成功として返す。数え直さない） |
| 行なし | 行あり（違う店か消した行） | — | 食い違い（`conflict`。作らない） |
| 行なし | 行なし | 行なし | 店が無い・載せていない（`not_found`） |
| 行なし | 行なし | 行あり | 上限（`limited`） |

- D1 の失敗（例外）は捕まえずに投げる（F5 と同じ。React Router の `handleError` の行。本文は `bind` で渡すので、エラーの文に入らない）。

### 3.3 本人が消す（`removeOwnReview`。`DELETE /izakaya_reviews/:id`）

```sql
UPDATE izakaya_reviews
SET body = '', display_name = NULL, removed_at = ?3, removed_by = 'author', updated_at = ?3
WHERE id = ?1 AND user_id = ?2 AND removed_at IS NULL
RETURNING id;
```

- 1つの文の中に持ち主の条件（`user_id = ?2`。ログイン中のユーザー）を持つ。他人の行・無い番号・消した行は0行で、どれも同じ `not_found`。
- 店が載せていなくても、自分の行は消せる（お気に入りの解除と同じ。画面からは消せないが、口としては拒まない）。
- 行はここでは物理的に消さない（その日の1日の数に入れるため）。前の日より前のものは 3.6 の定期の処理が消す。

### 3.4 運営が消す（手順書。`docs/operations/review-removal.md`。research.md R-12）

`wrangler d1 execute` で流す。3.3 と同じ形で、持ち主の条件の代わりに番号だけ、`removed_by = 'operator'`:

```sql
UPDATE izakaya_reviews
SET body = '', display_name = NULL, removed_at = '<今の日時>', removed_by = 'operator', updated_at = '<今の日時>'
WHERE id = <番号> AND removed_at IS NULL;
```

- 手で `DELETE` は使わない（その日の1日の数が崩れる）。S-03 の小さな選択が a（おすすめ）なら、運営が消した行は定期の処理でも消さずに残る（乱用の調べ。期間は決めない）。b なら 3.6 の文が消す。

### 3.5 書く処理の決まり（`docs/architecture.md` の 14 節に足す）

- 行を変える文（消す）は `updated_at` を今にする。
- 新しく作る行の持ち主はログイン中のユーザー（`?1`）だけ。
- 消す文は文の中に持ち主の条件を持つ（先に読んで確かめてから書く形にしない）。

### 3.6 本人が消した行の定期の削除（`cleanupRemovedReviews`。`workers/review-cleanup.ts`。S-03 の A'。research.md R-18）

`workers/app.ts` の `scheduled` が、期限切れのセッションの削除の後に呼ぶ（今の Cron。毎時 23 分 UTC）。`?1` は前の日（日本時間）の日付（`dayJst(now)` の1日前。`YYYY-MM-DD`）。

```sql
DELETE FROM izakaya_reviews WHERE id IN (
  SELECT id FROM izakaya_reviews
  WHERE removed_by = 'author' AND removed_at IS NOT NULL AND day_jst < ?1
  ORDER BY id
  LIMIT 1000
);
```

- 文は1つ（D1 の問い合わせ1回）。1回に 1,000 行まで（`REVIEW_CLEANUP_LIMIT`。`workers/review-cleanup.ts` の定数）。残りは次の回。
- 今日と前の日に投稿した行は消さない（その日の1日の数に要る）。消していない行と、運営が消した行（S-03 の小さな選択が a のとき）は消さない。
- 子のテーブルは無く、参照の壊れは起きない。番号は `AUTOINCREMENT` なので使い直さない。
- 例外を外に投げない。ログは1回に1行（`{"type":"scheduled","job":"review-cleanup","ok":…,"deleted":…,"ms":…}`）で、番号・本文を出さない。

## 4. 画面に渡す値（詳細の loader。`app/routes/izakaya.tsx`）

今の値（`shop`・`links`・`maps`・`isLoggedIn`・`plans`）に、次を足す。

```ts
/** クチコミの1件（ブラウザに渡る。書いた人のユーザーの番号・Google の ID・作った時刻・他人の番号は持たない。FR-009） */
export type ReviewItem = {
  /** 名前で出したものは投稿したときの名前。匿名のものは名前の欄を持たない */
  author: { anonymous: true } | { anonymous: false; name: string };
  /** 日本時間の日付 YYYY-MM-DD（時刻は渡さない） */
  date: string;
  /** 整えた後の本文（改行を含む） */
  body: string;
  /** 見ている本人のクチコミだけ。消すのに使う番号（ほかの人の値には、この欄自体が無い） */
  mine?: { id: number };
};

export type ReviewListData = {
  /** その店の消していないクチコミの数（「クチコミ X」と節の件数） */
  total: number;
  /** 新しい順。多くて REVIEW_LIST_MAX（50）件 */
  items: ReviewItem[];
  /** total が items の数より多い（51 件目より古いものを出していない。S-02 の A） */
  capped: boolean;
};

// loader の返す値に足すもの
type IzakayaDetailReviewAdditions = {
  reviews: ReviewListData;
  /** ログイン中だけ: 書くフォームに出す本人の今の名前と、JavaScript が無いときの書くフォームの request_id（S-01 の A）。ログインしていなければ null */
  viewer: { name: string; requestId: string } | null;
};
```

- `viewer.name` は見ている本人の名前（`userContext`。FR-009 の例外の範囲）。`viewer.requestId` は loader が `newReviewRequestId()`（6）で作る（読み直すたびに替わる）。
- 詳細の HTML は、ログイン中は人ごとに変わる（今も `Cache-Control` を付けていない。変えない）。

## 5. 応答の値（`contracts/http.md`）

```ts
/** 書く口の応答（inline=1 のとき）。成功は値を持たない（画面は詳細の loader を読み直して出し直す。research.md R-04） */
type CreateReviewResult =
  | { ok: true }
  | { ok: false; error: "validation"; reasons: ReviewFormReason[] }
  | { ok: false; error: "invalid" | "unauthenticated" | "not_found" | "conflict" | "limited" };

/** 消す口の応答（inline=1 のとき） */
type DestroyReviewResult = { ok: true } | { ok: false; error: "unauthenticated" | "not_found" };

/** 本文の検証の理由（欄の下に出す。display はふつう届かない） */
type ReviewFormReason = "blank" | "too_long" | "display";
```

- `clientAction`（`runServerAction`）が、通信とサーバーの失敗を `{ ok: false, error: "network" | "server" }` にする（F7 のまま）。
- `ActionFailure`（`app/lib/action-failure.ts`）に `limited` を足す。

**操作 × 結果 → 知らせ（C1。`app/lib/action-notice.ts`）**: 操作 `review_create`（書く）・`review_destroy`（消す）を足す。キーは research.md の「文言の案」。出す所は、書くシートが開いていればシートの中（`InlineActionNotice`。S-04 の A）、閉じていれば画面の下の帯（送っている途中で閉じたとき。research.md R-02・R-05）。消すはいつも帯。

| 操作 | 結果 | 知らせ（種類:キー） |
| --- | --- | --- |
| `review_create` | `{ ok: true }` | `notice:izakaya_reviews_create_success`（`noticeForActionSuccess`。シートを閉じ終えてから帯。A1） |
| `review_create` | `validation`（`reasons` が `display` だけ） | `danger:izakaya_reviews_create_failure` |
| `review_create` | `validation`（`reasons` に `blank` か `too_long` がある） | 出さない（欄の下に理由。`display` も重なっていれば、直して送り直したときに上の行になる） |
| `review_create` | `invalid`・`not_found`・`conflict` | `danger:izakaya_reviews_create_failure`（種類を分けない） |
| `review_create` | `limited` | `danger:izakaya_reviews_limited` |
| `review_create`・`review_destroy` | `unauthenticated` | 今の `alert:session_expired`（ログインのボタン付き） |
| `review_create`・`review_destroy` | `network`・`server` | 今の `danger:action_network_failure`・`danger:action_server_failure` |
| `review_destroy` | `{ ok: true }` | `success:izakaya_reviews_destroy_success`（`noticeForActionSuccess`） |
| `review_destroy` | `not_found`（`invalid` も同じ扱い） | `danger:izakaya_reviews_destroy_not_found`（詳細を読み直す。research.md R-04） |
| `review_destroy` | ほかの種類（届かない） | 出さない |

- 作り: `ACTION_FAILURES` に `limited`、`IN_PAGE` に `review_create`・`review_destroy`（未ログインの 401 でログインのボタン付きの知らせを出すため）、`NOT_FOUND_KEYS` に2つの操作のキー。`noticeKeyFor` は、`review_create` の `validation`・`conflict` を `izakaya_reviews_create_failure`、`limited` を `izakaya_reviews_limited` にする（ほかの操作の `limited` は null）。`reasons` を見て `blank`・`too_long` のときに出さないのは `noticeForActionResult` の役目（`noticeKeyFor` は失敗の種類しか受けないため）。今の操作の結果は変えない。

## 6. 決まりの値（`app/lib/reviews/rules.ts`）

| 名前 | 値 | 根拠 |
| --- | --- | --- |
| `REVIEW_BODY_MAX_GRAPHEMES` | 200 | FR-011（Issue #99） |
| `REVIEW_BODY_MAX_CODE_UNITS` | 2,000 | 書記素を数える前の止め（research.md R-07） |
| `REVIEW_FORM_MAX_BYTES` | 32,768 | 書く本文の上限（UTF-16 で 2,000 の値を UTF-8 にしてフォームの形に符号化しても入り、ほかの欄も入る大きさ。F5 の作成のフォームと同じ考え） |
| `REVIEW_DESTROY_MAX_BYTES` | 1,024 | 消す本文（`inline` だけ。お気に入りと同じ） |
| `REVIEW_DAILY_LIMIT` | 10 | FR-014（Clarifications） |
| `REVIEW_LIST_INITIAL` | 5 | S-02 の A |
| `REVIEW_LIST_STEP` | 10 | S-02 の A |
| `REVIEW_LIST_MAX` | 50 | S-02 の A |

定期の処理の上限 `REVIEW_CLEANUP_LIMIT`（1,000）は `workers/review-cleanup.ts` に置く（3.6。`SESSION_CLEANUP_LIMIT` と同じ置き方）。

- 関数: `normalizeReviewBody(text)`、`validateReviewForm({ body, display })` → `{ ok: true; value: { body; display } } | { ok: false; reasons }`、`reviewAuthorLabel(author, anonymousLabel)`、`formatReviewDate(dayJst, locale)`、`visibleReviewCount(shown, total)`（「もっと見る」の件数）、`isReviewSubmission(formMethod, formAction)`（`POST` で `^/izakaya_reviews(\?|$)`、`DELETE` で `^/izakaya_reviews/[1-9][0-9]{0,8}(\?|$)`）、`newReviewRequestId(cryptoLike = globalThis.crypto)`（`randomUUID` があればそれ、無ければ `getRandomValues` の 16 バイトから版 4 の UUID の形〈小文字〉を作る。research.md R-05。テストで偽の `crypto` を渡せるように引数で受ける）。
- 番号の読み方は今の `parseId`（`^[1-9][0-9]{0,8}$`）。`request_id` は UUID の形（`^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`。小文字）だけ。

## 7. クチコミの状態の移り方

```text
（書く）
  ├─ 店が無い・載せていない ───→ 行を作らない（404）
  ├─ その日 10 件（消した行も数える） → 行を作らない（429）
  ├─ 同じ request_id の行がある ──→ 行を作らない（1回目と同じ 200）
  └─ 作る ──→ 載せている（removed_at が NULL）
                  ├─ 本人が消す ──→ 消した（removed_by = author。本文と名前を空に）
                  │                    └─ 投稿した日が前の日より前になった最初の定期の処理 ──→ 行を物理的に消す（3.6）
                  └─ 運営が消す ──→ 消した（removed_by = operator。同上。S-03 の小さな選択が a なら残す）
```

- 消した行は、一覧・件数・画面のどこにも出ない。戻す操作は作らない。
- 店を非表示にしても、クチコミの行は消さない（店を戻せばまた出る。spec の Assumptions）。
