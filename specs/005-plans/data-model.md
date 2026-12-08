# Data Model: 旅程表（F5）

F5 は**テーブルも列も足さない**（マイグレーションは無い。research.md R-02）。F2 で作った `plans`・`plan_items` を読み書きし、`izakayas` を読む。要求の中では Prisma を使わず、`env.DB` の文だけを使う。

## 1. 使うテーブル（F2 のスキーマのまま）

| テーブル | 列 | F5 での使い方 |
| --- | --- | --- |
| `plans` | `id`・`user_id`・`name`（NULL 可）・`is_public`・`description`（NULL 可）・`created_at`・`updated_at` | 作成・更新・削除・一覧・詳細。索引 `plans_user_id_idx` |
| `plan_items` | `id`・`plan_id`・`izakaya_id`・`position`・`created_at`・`updated_at` | 追加・外す・並べ替え・詳細・カードの写真。索引 `(plan_id, position)`・`(izakaya_id)`。同じ店を重ねてよい（D-014。一意の制約は無い） |
| `izakayas` | `id`・`name`・`hidden`・`place_id` | 読むだけ。載せている店 = `hidden = 0 AND place_id IS NOT NULL`（`app/lib/izakaya-rules.ts` の `isListed` と同じ決まり。C-012・C-019） |

- 参照の動作は `NO ACTION`。消すのは子 → 親の順（`deletePlan`。architecture.md 14 節）。
- 日時は `toDbDateTime`（`+00:00` 付きの ISO 8601、ミリ秒まで）。行を変える文は `updated_at` を今にする。

## 2. 決まり（純粋な関数。`app/lib/plans/`。単体テストを実装の前に書く）

| 関数 | 入力 → 出力 | 決まり |
| --- | --- | --- |
| `validatePlanForm(input)` | `{ name, isPublic, description }`（フォームの文字列）→ `{ ok: true, value }` か `{ ok: false, reasons }` | 旅程タイトル: 前後の空白を除き、空なら `blank`、50 書記素を超えたら `name_too_long`（UTF-16 で 1,000 を超えても）。説明: 前後の空白を除き、空なら `null`、500 書記素を超えたら `description_too_long`（UTF-16 で 10,000 を超えても）。公開: `"1"` だけが公開（R-08）。書記素は F3 の `countGraphemes` |
| `planDisplayName(name)` | `string \| null` → `{ text, untitled }` | `NULL`・空・空白だけ → 「名前なし」の訳語（`untitled: true`）。ほかはそのまま（R-09） |
| `parseId(value)` | 文字列 → 番号か `null` | F4 の `app/lib/izakaya-search.ts` のものを使う（`^[1-9][0-9]{0,8}$`。S-10） |
| `parseReorderBody(json, movedId)` | 本文の値 → `{ ok: true, order: number[] }` か `{ ok: false }` | `order` が配列、要素が `parseId` に通る数（JSON の数か数字だけの文字列）、重ならない、1〜200 件、`movedId` を含む（R-05） |
| `moveItem(order, itemId, direction)` | 番号の並び・番号・`"up" \| "down"` → 新しい並びか `null` | 隣と入れ替える。先頭の `up`・最後の `down`・無い番号は `null`（動かさない。D-032） |
| `moveItemTo(order, activeId, overId)` | ドラッグの結果 → 新しい並び | dnd-kit の `arrayMove` と同じ（同じ番号・無い番号なら元のまま） |
| `coverPlaceId(items)` | 並び順の店（`{ listed, placeId }`）→ place_id か `null` | 並べた順で、載せている店の1件目（D-016・C-012・C-019）。無ければ `null`（代替の画像。D-017） |
| `buildXShareUrl({ origin, planId, locale, displayName, message })` | → URL の文字列 | `https://x.com/intent/tweet?text=<名前> <x_message> <origin>/plans/<番号>?locale=<言語>`（R-10） |

- 失敗の種類の型（FR-031）: `PlanFailure = "validation" | "unauthenticated" | "not_found" | "conflict" | "invalid" | "network" | "server"`。サーバーは前の5つを応答や知らせに持ち、ブラウザは通信の失敗（`network`）とサーバーの失敗（`server`）を足して区別する。画面の文言は、今はどれも同じ（F7 で種類ごとにする）。

## 3. 文（`app/lib/plans.server.ts` ほか。どれも `prepare().bind()`。値を文に埋め込まない）

`?me` はログイン中のユーザーの番号（`requireUser` か userContext の結果だけ）。

### 一覧（R10。FR-001・FR-002）

```sql
SELECT p.id, p.name, p.user_id = ?me AS mine,
  (SELECT i.place_id FROM plan_items pi JOIN izakayas i ON i.id = pi.izakaya_id
     WHERE pi.plan_id = p.id AND i.hidden = 0 AND i.place_id IS NOT NULL
     ORDER BY pi.position, pi.id LIMIT 1) AS cover_place_id
FROM plans p
WHERE p.is_public = 1 OR p.user_id = ?me
ORDER BY p.created_at DESC, p.id DESC
```

- 未ログインは `?me` に `0`（どのユーザーにも当たらない番号。番号は 1 から）。

### 詳細（R13。FR-007・FR-008・FR-009・FR-024）

1回の `batch()` で2文:

```sql
SELECT id, user_id, name, is_public, description FROM plans WHERE id = ?1;
SELECT pi.id, pi.izakaya_id, i.name, (i.hidden = 0 AND i.place_id IS NOT NULL) AS listed,
  CASE WHEN i.hidden = 0 AND i.place_id IS NOT NULL THEN i.place_id END AS place_id
FROM plan_items pi JOIN izakayas i ON i.id = pi.izakaya_id
WHERE pi.plan_id = ?1 ORDER BY pi.position, pi.id;
```

- 1文目が無ければ 404。非公開で持ち主でなければ、2文目の値は使わずに旅程表一覧へ移す（FR-009）。
- 載せていない店の place_id は返さない（ブラウザに渡さない）。

### 作成（R12。FR-005）

```sql
INSERT INTO plans (user_id, name, is_public, description, created_at, updated_at)
VALUES (?me, ?name, ?public, ?description, ?now, ?now) RETURNING id
```

### 更新（R15。FR-006）

```sql
UPDATE plans SET name = ?name, is_public = ?public, description = ?description, updated_at = ?now
WHERE id = ?id AND user_id = ?me
```

- 変えた行が 0 なら 404（他人の旅程表・無い旅程表。存在を明かさない）。
- 編集の画面（R14）と更新の前の確かめは `SELECT id, name, is_public, description FROM plans WHERE id = ?id AND user_id = ?me`（無ければ 404）。

### 削除（R16。FR-020）

- F2 の `deletePlan`（`app/lib/plan-deletion.server.ts`）。旅程表の店 → 旅程表の2文を1つの `batch()` で、両方に持ち主の条件。`deleted: false` なら 404。

### 店の追加（R17。FR-012、D-014）

```sql
INSERT INTO plan_items (plan_id, izakaya_id, position, created_at, updated_at)
SELECT p.id, i.id,
  COALESCE((SELECT MAX(position) + 1 FROM plan_items WHERE plan_id = p.id), 0), ?now, ?now
FROM plans p, izakayas i
WHERE p.id = ?plan AND p.user_id = ?me AND i.id = ?izakaya AND i.hidden = 0 AND i.place_id IS NOT NULL
RETURNING id
```

- 1文。返った行が無ければ失敗（旅程表を選んでいない・他人の旅程表・無い旅程表・無い店・載せていない店。どれも同じ応答。S-05）。同じ店でも、もう1件として最後に入る。

### 店を外す（R18。FR-014）

```sql
DELETE FROM plan_items
WHERE id = ?item AND plan_id IN (SELECT id FROM plans WHERE user_id = ?me)
RETURNING plan_id
```

- 返った行が無ければ 404。残りの位置は書き換えない（R-04）。

### 並べ替え（R19。FR-017、S-06）

```sql
UPDATE plan_items
SET position = (SELECT j.key FROM json_each(?order) j WHERE j.value = plan_items.id), updated_at = ?now
WHERE plan_id = (SELECT pi.plan_id FROM plan_items pi JOIN plans p ON p.id = pi.plan_id WHERE pi.id = ?moved AND p.user_id = ?me)
  AND (SELECT COUNT(*) FROM plan_items x WHERE x.plan_id = plan_items.plan_id) = json_array_length(?order)
  AND NOT EXISTS (SELECT 1 FROM plan_items y WHERE y.plan_id = plan_items.plan_id
                  AND y.id NOT IN (SELECT value FROM json_each(?order)))
```

- `?order` は確かめた番号の配列を JSON にした文字列（`parseReorderBody` の結果を `JSON.stringify`）。
- 変えた行の数が `order` の件数と同じなら成功。0 なら、続けて `SELECT 1 FROM plan_items pi JOIN plans p ON p.id = pi.plan_id WHERE pi.id = ?moved AND p.user_id = ?me` を読み、行が無ければ 404、あれば 409（組が合わない）。
- 1文なので、途中で止まって一部だけ書き換わることは無い（`batch()` は要らない。巻き戻しのテストは、文が失敗したときに位置が変わらないことを確かめる）。

### マイページの旅程表（FR-023）

F4 の `listProfileFavorites` と同じ `batch()` に、次の1文を足す:

```sql
SELECT p.id, p.name, (…一覧と同じ cover_place_id の副問い合わせ…) AS cover_place_id
FROM plans p WHERE p.user_id = ?me ORDER BY p.created_at DESC, p.id DESC
```

### 居酒屋一覧のプルダウン（FR-011）

ログイン中だけ、F4 の一覧の `batch()` に次の1文を足す（往復は1回のまま）:

```sql
SELECT id, name FROM plans WHERE user_id = ?me ORDER BY created_at DESC, id DESC
```

## 4. loader の値（ブラウザに渡すもの）

| 画面 | 値 |
| --- | --- |
| 旅程表一覧 `/plans` | `plans: { id, name: string \| null, mine: boolean, coverPlaceId: string \| null }[]`、`isLoggedIn`、`maps: { browserKey } \| null` |
| 作成 `/plans/new` | なし（要ログインの確かめだけ）。action の失敗: `{ values: { name, isPublic, description }, reasons }` |
| 詳細 `/plans/:id` | `plan: { id, name, description, isPublic, mine }`、`items: { id, izakayaId, name, listed, placeId: string \| null }[]`、`maps` |
| 編集 `/plans/:id/edit` | `plan: { id, name, isPublic, description }`。action の失敗は作成と同じ形 |
| マイページ `/profile` | F4 の値に `plans: { id, name, coverPlaceId }[]` を足す |
| 居酒屋一覧 `/izakayas` | F4 の値に `plans: { id, name }[]`（ログイン中だけ。未ログインは空の配列）を足す。店ごとには足さない |

- 送らないもの: 他人の旅程表の `user_id`、載せていない店の place_id、メールアドレスなどのユーザーの値。

## 5. 辞書のキー（`app/i18n/ja.ts`・`en.ts`）

現行の訳語（そのまま。英語の訳の無いものは D-005 のとおり）:

| キー | ja | en |
| --- | --- | --- |
| `plans.index.create_plan` | 旅程表を作成 | Create Itinerary |
| `plans.index.create_plan_login` | 旅程表を作成(Googleログイン) | Create Itinerary (Google Login) |
| `plans.index.show`・`edit`・`delete` | 見る・編集・削除 | View・Edit・Delete |
| `plans.index.confirm_delete` | 削除しますか？ | Are you sure you want to delete?（D-005） |
| `plans.show.add_izakaya`・`show`・`delete` | 居酒屋を追加・詳細・削除 | Add Izakaya・Details・Delete |
| `plans.show.confirm_delete` | 削除しますか？ | Are you sure you want to delete? |
| `plans.show.public`・`public_true`・`public_false` | 他の人に公開する・公開・非公開 | Public Status・Public・Private |
| `plans.show.description` | カードを長押しして、行きたい順に動かせます（Q-010） | （実装の中で案を出す） |
| `plans.show.x_share`・`x_message` | Xに投稿・を企画しました！ #西成泥酔旅行 | Post on X・Planned! #Nishinari_Izakaya_Crawl |
| `plans.new.submit`・`back`、`plans.edit.submit`・`back` | 作成・戻る、更新・戻る | Create・Back、Update・Back |
| `activerecord.attributes.plan.name`・`public`・`description` | 旅程タイトル・他の人に公開する・旅程の説明 | Plan Title・Public Status・Plan Description |
| `izakayas.index.select_plan`・`add_izakaya` | 旅程表を選択・追加 | Select Itinerary・Add |
| `profiles.show.plan_list` | 作成した旅程表 | Created Itineraries |

フラッシュ（`flash.messages`。種類は括弧の中）:

| キー | ja | en |
| --- | --- | --- |
| `plans_create_success`（notice） | 旅程表を作成しました | Plan created successfully |
| `plans_update_success`（notice） | 更新しました | Updated successfully |
| `plans_destroy_success`（success） | 削除しました | Deleted successfully |
| `plans_public_false`（alert。S-07） | この旅程表は非公開です | This plan is private |
| `izakaya_plans_create_success`（notice） | 旅程表に追加しました。 | 案を出す（D-007） |
| `izakaya_plans_create_failure`（alert） | 追加に失敗しました。 | 案を出す（D-007） |
| `izakaya_plans_destroy_success`（notice） | 旅程表から削除しました。 | 案を出す（D-007） |
| `plans_reorder_danger`（danger。ブラウザ側） | 案を出す（D-018） | 案を出す |
| `plans_create_danger`・`plans_update_danger`（danger。画面の中） | 案を出す（D-015） | 案を出す |

新しい文言（実装の中で日英の案を出し、Nao が承認。research.md R-14）: `plans.untitled`（「名前なし」）、`plans.show.unavailable`（「今は見られない店」）、`plans.show.move_up`・`move_down`（「上へ」「下へ」）、`plans.show.moved`（動かした知らせ。店名と位置を入れる関数の訳語）、`plans.form.name_hint`・`description_hint`（決まりの説明）。

- 現行の訳語の値は `docs/legacy/source/locales/` から写した。

## 6. ブラウザの状態（旅程表の詳細。research.md R-06）

| 値 | 置き場 | 中身 |
| --- | --- | --- |
| `order` | 部品の状態 | 画面の順（旅程表の店の番号の並び） |
| `confirmed` | 部品の状態（`useRef`） | サーバーが受け付けた最後の順 |
| `pending` | 部品の状態（`useRef`） | 保存中に並べ替えたときの、次に送る順（最後の1つだけ） |
| 読み上げの知らせ | 部品の状態 | 動かした後の「店名を n 番目に…」 |

- ブラウザの保存（`localStorage` など）は使わない。

## 7. 合成データ（手元の D1。`scripts/seed`）

F2 の `SYNTHETIC_DATASET` は変えない（移行のテストが使う）。F4 と同じく、手元の D1 の分（`SYNTHETIC_SEED_DATASET`）に足す:

- 合成ユーザー 2 の公開中の旅程表（他人の公開の旅程表を見る・操作できないことの E2E）。
- 載せていない店（非表示の印のある店と place_id の無い店）が入った、合成ユーザー 1 の旅程表（C-012・C-019）。
- 店が 6 件以上の合成ユーザー 1 の旅程表（並べ替えとスクロールの E2E・撮影）。
- 既にあるもの（同じ店が2回入った旅程表、名前の無い旅程表、店の無い旅程表、合成ユーザー 2 の非公開の旅程表）はそのまま使う。
- 実在の店名・人の名前は使わない（「架空酒場」「合成の旅程表」の形）。
