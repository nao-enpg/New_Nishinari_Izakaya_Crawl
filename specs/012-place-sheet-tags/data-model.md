# Data Model: 店の確認のテーブルでタグと紹介文を直し、タグを足す（F12）

**Spec**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Research**: [research.md](research.md)

DB のスキーマは変えない（マイグレーションは無い）。F2 のテーブル（`specs/002-data-migration/data-model.md`）のうち、F12 の取り込みが書く列と、PC の上のファイル・型・一時のテーブルだけを書く。

## 1. 入力のファイル（Nao の PC の `.migration/`。git が無視する）

### 1.1 店の確認のテーブル `.migration/izakaya-places.csv`（F2。列は変えない）

旧番号の行（`番号` がある行）の2つの欄の意味を足す。新しい店の行（`番号` が空）の意味は F2 のまま。

| 欄 | 空 | 書いた | `なし` |
| --- | --- | --- | --- |
| `タグ`（旧番号の行） | 変えない | その名前のとおりにそろえる（`、` 区切り） | 全部外す |
| `紹介文`（旧番号の行） | 変えない（空白だけも同じ） | そろえた値（research.md R-02）が DB と違えば書く | 消す（S-01 の案A。関門1） |
| `タグ`（新しい店の行。F2） | 全部外す | そのとおりにそろえる | 知らないタグの名前で止まる（F2 のまま） |
| `紹介文`（新しい店の行。F2） | NULL にする | そのまま書く | 「なし」という文として書く（F2 のまま。S-08 の案A。関門1） |

- 紹介文の比べでは、そろえて空になる値（DB の空文字・空白だけ）を NULL と同じに扱う（research.md R-02）。
- `pnpm migrate:places` は、列ごとに、旧番号の行の欄がすべて空のときだけ、移行データの値を写す（最初の1回。S-07。research.md R-08）。写した後は、テーブルがその2列の正になる。
- 個人データを含まない。

### 1.2 タグを足すファイル `.migration/tags.csv`（新しい）

| 列 | 書く人 | 中身 |
| --- | --- | --- |
| `名前` | Nao | 足すタグの名前。1行に1つ。DB にある名前を書いてもよい（足さないだけ） |
| ほかの列 | Nao | メモ（読まない） |

- 形: BOM 付きの UTF-8、改行は CRLF、1行目は見出し、区切りはカンマ（Excel の「CSV UTF-8」）。すべての欄が空の行は読み飛ばす。`名前` が空でメモの列に何か書いてある行は止める（research.md R-09）。
- 名前の決まり（research.md R-10）: 前後の空白を除いて、空でない・20 書記素まで（S-06）・制御文字を含まない・`、`・`・`・`|` を含まない・`なし` でない（使えない文字と `なし` は NFKC でそろえた形でも確かめる）・ファイルの中でそろえた名前（`normalizeName`）が重ならない。
- 個人データを含まない。道具は書かない（Nao が作る）。

## 2. 取り込みに渡す形（`PlacesSheet`。`scripts/migrate/lib/places-sheet.ts`）

F2 の形に、旧番号の店の2つの項目と、`tags.csv` の名前を足す（書く前の確かめを通った後の値）。

```ts
type KeepOr<T> = { kind: "keep" } | ({ kind: "set" } & T);

type PlacesSheet = {
  shops: {
    id: number;
    line: number;
    decided: boolean;
    placeId: string | null;
    hidden: boolean;
    tags: KeepOr<{ names: string[] }>;              // F12。「なし」は names が空
    description: KeepOr<{ value: string | null }>; // F12。「なし」は value が null（S-01）
  }[];
  newShops: { line: number; placeId: string; name: string; description: string | null; hidden: boolean; tags: string[] }[]; // F2 のまま
  tagsToAdd: { line: number; name: string }[];      // F12。tags.csv の名前（ファイルの順。無ければ空）
};
```

- `sheetCounts`（画面の入力の行）は、旧番号の `tags.kind === "set"` の数（うち `names` が空）と、`description.kind === "set"` の数（うち `value` が null）を足す。`tagsToAdd` の数は別の行に出す（contracts/migrate-import.md の 2）。

## 3. DB の列（F2 のテーブル。F12 が書くもの）

| テーブル | キー | F12 で書く列 | 書かない |
| --- | --- | --- | --- |
| `tags` | 名前（DB に無いときだけ足す） | `name`・`sort_order`（今の最大値の続きを、ファイルの順に）・`created_at`・`updated_at`（取り込みの時刻） | ある行の `name`・`sort_order`。行を消さない |
| `izakaya_tags` | 組 | `tags_set` の旧番号の店: 欄に無い組を消し、足りない組を足す | `tags_set` でない店の組。新しい店の組は F2 のまま |
| `izakayas`（旧番号の店） | 番号 | `description_set` で、そろえた値が違う店: `description`・`updated_at`（取り込みの時刻） | 組を変えただけの店の `updated_at`。F2 が書く列（place_id・非表示など）は F2 のまま |

- 番号: `tags` の番号は今の番号の続き（`AUTOINCREMENT`。消した番号を使わない。F2 の FR-002）。`--data --places` では、移行データのタグ（旧番号）を入れた後に足すので、旧番号とぶつからない。
- 更新日時: 紹介文を書いた旧番号の店は、取り込みの時刻にする（後の `--data` が上書きしない。F2 の S-04）。`docs/architecture.md` の 14 節の決まりに合わせる（research.md R-13）。

## 4. 取り込みの SQL の一時のテーブルと文の順（`import-sql.ts`）

F2 の順（research.md R-05）に足す。太字が F12。F12 の列・一時のテーブル・文は、要るものだけ作る（research.md R-03）: タグを書いた旧番号の行があるときだけ `tags_set`・`_sheet_old_tags`・5.5、紹介文を書いた旧番号の行があるときだけ `description_set`・`description`・5.4、`tags.csv` に名前があるときだけ `_tags_new`・4。どれも無ければ、作る文は F12 の前と文字どおり同じ（SC-004。T001 で保存する基準と比べる）。

1. `_import_guard`（F2 のまま。新しい検査の列は無い）。
2. 一時のテーブル（`--places` のとき）:
   - `_sheet`（F2 の列に、要るときだけ **`tags_set` INTEGER NOT NULL DEFAULT 0・`description_set` INTEGER NOT NULL DEFAULT 0・`description` TEXT** を足す）
   - `_sheet_new`・`_sheet_tags`（F2 のまま）
   - **`_sheet_old_tags`（`id` INTEGER NOT NULL・`line` INTEGER NOT NULL・`name` TEXT NOT NULL）**: `tags_set` の旧番号の店の名前
   - **`_tags_new`（`line` INTEGER NOT NULL・`name` TEXT NOT NULL）**: `tags.csv` の名前
3. `--data` の検査と行（F2 のまま）。
4. **タグを足す**: `_tags_new` の名前のうち `tags` に同じ名前が無いものを、行の順に、表示順を今の最大値の続きにして足す（1文）。
5. `--places`（F2 の文に足す）:
   1. 選び直しの印（F2）。
   2. 検査を数える（F2）。`unknown_tag_names` と `tag_name_not_unique` は、`_sheet_tags` と **`_sheet_old_tags`** の両方の名前を数える（4 の後なので、足したタグも「ある」）。
   3. place_id・非表示・新しい店・新しい店の組（F2）。
   4. **旧番号の店の紹介文**: `description_set = 1` で、`NULLIF(<そろえた DB の値>, '') IS NOT _sheet.description`（research.md R-02 の式。空と NULL を同じに扱う）の店の `description` と `updated_at` を書く。`_sheet.description` は、そろえた空でない文か NULL（`なし`）。
   5. **旧番号の店の組**: `tags_set = 1` の店について、`_sheet_old_tags` に無い組を消し（`DELETE`）、足りない組を足す（`INSERT … SELECT … WHERE … ON CONFLICT DO NOTHING`）。
   6. テーブルに無くなった店を非表示に（F2）。
6. DB の印（F2）。
7. 片付け: **`_tags_new`・`_sheet_old_tags`** も、作ったときは消す。

- ファイル全体が1つのまとまり。どの検査で止まっても、4 のタグの追加も残らない（F2 の S-02）。
- `tags.csv` が無いときは `_tags_new` と 4 の文を作らない。旧番号の行の欄が全部空で `tags.csv` の名前も無ければ、文は F12 の前と文字どおり同じ（SC-004）。

## 5. 読むだけの問い合わせ（`import-verify.ts`）

| 使うところ | 足す問い合わせ | 返す値（画面には出さない） |
| --- | --- | --- |
| 取り込みの後の突き合わせ（`PLACES_VERIFY_QUERIES`） | タグ（`id`・`name`）、組（`izakaya_id`・`tag_id`）、`izakaya_places` に `description` | タグの名前と紹介文は PC の中で比べるだけ |
| `--check` の見込み（S-03） | DB の印、タグ（`id`・`name`）、組、店（`id`・`description`） | 同上 |
| `--places` の当てる前（research.md R-06・R-07。旧番号の行の欄に書いたものか `tags.csv` の名前があるときだけ） | タグ（`id`・`name`）、組、店（`id`・`description`）。`--data` と一緒のとき、見込みは移行データと比べる | 同上 |

- 画面に出すのは、数・行の番号・店の番号・合否だけ（FR-020）。
- 見込み（`previewPlaces`）が出すのは、足すタグの数、タグが変わる店の数（うち全部外す）・足す組・外す組の数、紹介文が変わる店の数（うち消す）、タグと紹介文それぞれの変わる行の番号（テーブルの行の番号と店の番号）。取り込みの検査に当たるもの（知らない名前・表記違い・DB に無い店）は数えない。

## 6. 状態の移り変わり（旧番号の行の欄）

```text
（F12 の前のテーブル）列の欄がすべて空
   │ pnpm migrate:places（移行データがあるとき。列ごとに最初の1回だけ。S-07）
   ▼
移行データの値が写った欄（取り込みでは、DB と同じなら何も変わらない）
   │ Nao が直す（ここからはテーブルがその列の正）
   ▼
直した欄 ──--check / --places の見込み（変わる数と行の番号）──▶ 取り込み ──▶ DB が欄のとおり
   │ Nao が欄を空にする
   ▼
空の欄 ＝「変えない」（pnpm migrate:places は、列の欄が1つでも書いてあれば写し直さない）
   │ 列の欄を全部空にしたときだけ
   ▼
次の pnpm migrate:places で、移行データの値が写り直る
```
