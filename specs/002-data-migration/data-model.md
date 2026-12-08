# Data Model: データ層と移行（F2）

**Date**: 2026-12-06 | **Plan**: [plan.md](plan.md) | **Spec**: [spec.md](spec.md)

D1（SQLite）のテーブルと、移行の道具が扱うファイルの形。正は `prisma/schema.prisma` と `migrations/`（実装で作る）。ここは設計と、各項目の根拠（spec の FR、差分台帳の ID、research.md の S・R）。

## 共通の決まり

- テーブルと列の名前は snake_case（旧 DB と同じ）。Prisma のモデルと項目の名前は PascalCase・camelCase で、`@@map`・`@map` で結ぶ（R-01）。
- 番号（`id`）は `INTEGER PRIMARY KEY AUTOINCREMENT`。旧 DB の行は旧番号のまま入れ、新しい行は番号の記録（`sqlite_sequence`）の続き。消した番号は使わない（FR-002、S-04）。テーブルの作り直しは番号の記録を戻すので、作り直しのマイグレーションには決まった文を付ける（R-04）。
- 日時は `+00:00` 付きの ISO 8601 の文字列（例 `2025-06-07T12:34:56.789+00:00`。Prisma の D1 アダプターと同じ形）。取り込み・合成データ・定期の処理も同じ形で書く（R-01）。旧 DB の作成日時・更新日時はそのまま引き継ぐ（FR-013。旧 DB のマイクロ秒はミリ秒に切り捨てる）。
- 行を変える処理は、更新日時を今の時刻にする（取り込みが、新しいサイトで変えた行を上書きしないため。S-04、R-01）。例外: 取り込みが店の確認のテーブルから書く place_id・`sheet_place_id`・非表示（旧 DB の店）と、定期の処理が書く座標・日時・確認の結果。
- 真偽は 0 と 1（Prisma の `Boolean`）。
- テーブルどうしの参照は、全部 `ON DELETE NO ACTION ON UPDATE NO ACTION`（S-01）。親に子が残っていれば、親を消す文は失敗する。消すときは子から親の順に1つの `batch()` で消す（FR-012）。`CASCADE` は使わない。
- `CHECK` の制約は使わない（Prisma のスキーマに書けず、テーブルの作り直しで消えるため。R-01）。項目どうしの決まりは、書く処理とテストで守る。

## テーブル

### izakayas（店）

| 列 | 型 | NULL | 既定 | 中身と根拠 |
| --- | --- | --- | --- | --- |
| id | INTEGER | 不可 | 自動 | 旧番号（FR-002）。新しい店は番号の記録の続き（FR-050） |
| name | TEXT | 不可 | | 店名。既にある店は旧 DB の値のまま（前後の空白は移行データで除いてある）、新しい店は Nao がテーブルに書いたもの（FR-001、clarify Q5） |
| description | TEXT | 可 | | 紹介文。空は NULL（Edge Cases） |
| sort_order | INTEGER | 不可 | | 表示順。最初の取り込みで旧番号と同じ値、新しい店は今の最大値の続き。取り込み直しでは変えない（FR-004） |
| hidden | BOOLEAN | 不可 | false | 非表示の印。店の確認のテーブルの「非表示」（FR-004、FR-025、C-012） |
| place_id | TEXT | 可 | | Google の店の ID（今使うもの）。一意（FR-003）。無い店は一覧などに出さない（C-019）。定期の処理が新しい ID に置き換える（FR-031） |
| sheet_place_id | TEXT | 可 | | 店の確認のテーブルで Nao が選んだ place_id。一意。取り込みだけが書き、定期の処理は変えない。テーブルの値がこれと違うときだけ、取り込みが `place_id` を書き直す。新しい店は、これをキーに同じ店と見なす（S-05。FR-050） |
| place_id_status | TEXT | 可 | | place_id の確認の結果。`not_found`（Google に無い）か `conflict`（新しい ID がほかの店と同じ）。問題が無ければ NULL。定期の処理が書き、テーブルで選び直すと NULL（FR-031。S-06） |
| lat | REAL | 可 | | 緯度。取得から 30 日まで（FR-005、C-007） |
| lng | REAL | 可 | | 経度。同上 |
| location_fetched_at | DATETIME | 可 | | 座標を取得した日時。`lat`・`lng` と、3つとも有るか3つとも無いか（FR-005。書くのは定期の処理と合成データだけで、1つの文で3つを書く） |
| location_checked_at | DATETIME | 可 | | 定期の処理が最後に Google に問い合わせた日時（成功・失敗とも）。同じ店に1日に2回問い合わせないために使う（S-06）。自前のデータ |
| created_at | DATETIME | 不可 | | 旧 DB の値（新しい店は取り込みの時刻） |
| updated_at | DATETIME | 不可 | | 同上。新しい店は、テーブルの中身が変わったときだけ取り込みの時刻にする（2回目で値を変えない。SC-002） |

- 索引: `place_id` と `sheet_place_id` に一意の索引（NULL は何件でもよい）。
- 持たないもの: 住所・営業時間・写真の参照・Google が返す店名・手入力の「Google Mapで見る」の URL・CID（FR-005、FR-006、D-X05、C-004）。

### tags（タグ）

| 列 | 型 | NULL | 中身と根拠 |
| --- | --- | --- | --- |
| id | INTEGER | 不可 | 旧番号（FR-002） |
| name | TEXT | 不可 | タグ名（前後の空白は移行データで除いてある） |
| sort_order | INTEGER | 不可 | 表示順。旧番号の順（移行データの `sortOrder`。FR-007） |
| created_at / updated_at | DATETIME | 不可 | 旧 DB の値（FR-013） |

- 名前に一意の制約は付けない（旧 DB に無く、FR も求めない）。店の確認のテーブルでタグを名前で探すとき、同じ名前が2つあれば取り込みが止まる（取り込みの SQL の中の検査。R-05）。

### izakaya_tags（店とタグの組）

| 列 | 型 | NULL | 中身と根拠 |
| --- | --- | --- | --- |
| izakaya_id | INTEGER | 不可 | → izakayas.id |
| tag_id | INTEGER | 不可 | → tags.id |

- 主キー: `(izakaya_id, tag_id)`（同じ組は1件。FR-007）。番号の列は持たない（移行データにも無い）。
- 索引: `tag_id`（タグでの絞り込み。F4）。

### users（ユーザー）

| 列 | 型 | NULL | 中身と根拠 |
| --- | --- | --- | --- |
| id | INTEGER | 不可 | 旧番号（FR-002） |
| name | TEXT | 不可 | 名前 |
| google_sub | TEXT | 不可 | Google アカウントの ID（旧 DB の `authentications.uid`）。一意（FR-011）。F3 の紐付けに使う |
| created_at / updated_at | DATETIME | 不可 | 旧 DB の値 |

- 持たないもの: メールアドレス（C-018）、パスワードの列（D-X05）。ログインにだけ要る列とセッションのテーブルは F3 で足す。

### plans（旅程表）

| 列 | 型 | NULL | 既定 | 中身と根拠 |
| --- | --- | --- | --- | --- |
| id | INTEGER | 不可 | 自動 | 旧番号（URL で共有されている。FR-002） |
| user_id | INTEGER | 不可 | | → users.id（持ち主） |
| name | TEXT | 可 | | 旅程表名。空を許す（D-015 は F5。FR-009） |
| is_public | BOOLEAN | 不可 | false | 公開設定（旧 DB の NULL は移行データで非公開。FR-010） |
| description | TEXT | 可 | | 説明 |
| created_at / updated_at | DATETIME | 不可 | | 旧 DB の値 |

- 索引: `user_id`。

### plan_items（旅程表の店）

| 列 | 型 | NULL | 中身と根拠 |
| --- | --- | --- | --- |
| id | INTEGER | 不可 | 旧番号（FR-002） |
| plan_id | INTEGER | 不可 | → plans.id |
| izakaya_id | INTEGER | 不可 | → izakayas.id |
| position | INTEGER | 不可 | 旅程表の中の並び順（0 からの連番。移行データで振り直し済み。FR-009） |
| created_at / updated_at | DATETIME | 不可 | 旧 DB の値 |

- 索引: `(plan_id, position)`（一意にしない。並べ替えの文の途中で同じ値になりうるため）、`izakaya_id`。
- 同じ店を同じ旅程表に重ねることに制約を付けない（D-014 は F5。FR-009）。

### favorites（お気に入り）

| 列 | 型 | NULL | 中身と根拠 |
| --- | --- | --- | --- |
| id | INTEGER | 不可 | 旧番号（FR-002） |
| user_id | INTEGER | 不可 | → users.id |
| izakaya_id | INTEGER | 不可 | → izakayas.id |
| created_at | DATETIME | 不可 | 旧 DB の値（更新日時は持たない。移行データにも無い） |

- 一意: `(user_id, izakaya_id)`（D-013。FR-008）。索引: `izakaya_id`。

### db_meta（DB の印）

| 列 | 型 | NULL | 中身と根拠 |
| --- | --- | --- | --- |
| key | TEXT | 不可 | 主キー |
| value | TEXT | 不可 | |

- 今使うのは `key = 'dataset'` の1行だけ。値は `migration`（取り込みが書く）か `synthetic`（合成データが書く）。相手の印のある DB には書かない（S-07、FR-042）。

## 関係（参照）

```text
users ─┬─< plans ─< plan_items >─┐
       └─< favorites >────────────┤
tags ─< izakaya_tags >────────── izakayas
```

| 子 → 親 | 消すとき（NO ACTION） |
| --- | --- |
| izakaya_tags → izakayas・tags | 組を先に消す |
| plans → users | 旅程表（とその店）を先に消す |
| plan_items → plans・izakayas | 旅程表の店を先に消す |
| favorites → users・izakayas | お気に入りを先に消す |

F2 で作る削除の処理は、旅程表の削除（`app/lib/plan-deletion.server.ts` の `deletePlan(db, { planId, userId })`）だけ。旅程表の店 → 旅程表の2文を1つの `batch()` で消し、**両方の文に持ち主の条件を付ける**（旅程表の店の文は `plan_id IN (SELECT id FROM plans WHERE id = ? AND user_id = ?)`）。D1 の `batch()` は、0 行しか消さない文があっても巻き戻さないので、親の文だけに条件を付けると、他人の旅程表の店が消えるため（憲法 III）。原子性と、持ち主でないときに1件も消えないことのテストを F2 で書く（FR-044）。F5 はこの関数を使う。

## 決まり（関数として置くもの。R-10）

| 決まり | 中身 | 使う機能 |
| --- | --- | --- |
| 一覧などに出す店 | `hidden = false` かつ `place_id` がある | F4（一覧・地図・近い10件）、F5（旅程表に入った店の見せ方） |
| 座標が有効 | `location_fetched_at` があり、今から 30 日前より新しい | F4（地図・近い10件）、定期の処理 |
| 座標を取り直す店 | `place_id` があり、座標が無いか取得から 20 日を過ぎ、前の問い合わせから1日たった | 定期の処理 |

定数（30 日・20 日・1日・1回 10 店）は `app/lib/izakaya-rules.ts` の1か所に置く。

## 状態の移り変わり（店の place_id と座標）

```text
[place_id なし] ──テーブルの取り込み（place_id を書く）──▶ [place_id あり・座標なし]
      ▲                                                      │ 定期の処理（取得の成功）
      └──テーブルの取り込み（「なし」）──┐                          ▼
                                  └──────────────── [place_id あり・座標あり（30日まで）]
                                                          │ 20日を過ぎる → 取り直し（成功で戻る）
                                                          │ 30日を過ぎる → 座標と取得日時を消す
                                                          ▼
                                               [place_id あり・座標なし]
```

- テーブルの取り込みで place_id を選び直す（テーブルの値が `sheet_place_id` と違う）と、座標・取得日時・問い合わせ日時・確認の結果も消え、「place_id あり・座標なし」に戻る（前の店の座標を残さない）。
- 定期の処理で Google が別の place_id を返したら `place_id` だけを置き換える（ほかの店の `place_id`・`sheet_place_id` に同じ ID が無いときだけ。あれば `place_id_status = conflict`）。`NOT_FOUND` なら place_id を変えず `place_id_status = not_found`。どちらも店の番号をログに出す（FR-031）。
- テーブルに無くなった店（新しい店の place_id を直した前の店など）は、テーブルの取り込みで非表示になる（消さない）。表示中の店がテーブルに無いときは、取り込みに `--hide-missing` を付けたときだけ非表示にし、付けなければ止まる（一部だけのテーブルで店がまとめて非表示にならないように。2026-12-06 のコードのレビュー）。

## 移行の道具が扱うファイル（`.migration/` の下。git が無視する）

| ファイル | 作るもの | 中身 | 個人データ |
| --- | --- | --- | --- |
| `legacy-export/*.csv` | `pnpm migrate:local`（今の道具） | 旧 DB の書き出し | 含む |
| `dataset.json` | 同上 | 移行データ（`scripts/migrate/lib/dataset.ts` の `Dataset`） | 含む（メールアドレス。取り込みは読まない） |
| `dataset-report.json` | 同上（F2 で足す） | 移行データのレポート（旧 DB の件数・移さなかった行・新しい番号の振り始め。件数と番号だけ） | 含まない |
| `izakaya-places.csv`（と `.bak`） | `pnpm migrate:places`（F2）と Nao | 店の確認のテーブル（[contracts/izakaya-places-table.md](contracts/izakaya-places-table.md)） | 含まない（公開の後に店を足すときも使うので残してよい） |
| `import-<対象>.sql` | `pnpm migrate:import`（F2） | 取り込みの SQL（R-05） | 含む（ユーザーの名前と Google アカウントの ID） |
| `logs/` | 同上 | wrangler の出力と、wrangler 自身のデバッグのログ（`WRANGLER_LOG_PATH`。R-07） | 含みうる |
| `local-d1/` | `pnpm migrate:import local` | 取り込みを手元で試す D1（`--persist-to`。R-07） | 含みうる（実データで試したとき） |

使い終わったら消す（CLAUDE.md）。`import-*.sql` と `logs/` は、取り込みが成功したら道具が消すかを聞く。`local-d1/` は、手元で試し終わったら消す（quickstart）。
