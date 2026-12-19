# Implementation Plan: 店の確認のテーブルでタグと紹介文を直し、タグを足す（F12）

**Branch**: `feat/f12-place-sheet-tags` | **Date**: 2026-12-19 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/012-place-sheet-tags/spec.md`（Parent roadmap: ROADMAP.md → entry F12。元の機能は F2）

**Note**: This template is filled in by the `/speckit-plan` command; its definition describes the execution workflow.

## Summary

F2 の取り込みの道具（`pnpm migrate:places` と `pnpm migrate:import`）の流れ・守り・1つのまとまりで当てる作りはそのままにして、Nao が自分の PC で旧番号の店のタグと紹介文を直し、新しいタグを足せるようにする。Worker のコードと DB のスキーマは変えない。

作り方の要点:

- **旧番号の行の欄に意味を足す**（R-01）: `タグ`・`紹介文` は「空 = 変えない／書いた = そのとおり／`なし` = 外す・消す」。新しい店の行は F2 のまま。
- **紹介文はそろえてから比べる**（R-02）: 改行を LF に、前後の空白（5つの文字）を除いた値で、PC と SQL の両方を同じ決まりで比べる。そろえて空になる値は、どちらでも NULL と同じに扱う。Excel を通しただけでは「変わった」にしない。
- **タグを足すファイル `.migration/tags.csv`**（R-03・R-09・R-10）: 名前の列だけ。DB に無い名前だけを表示順の最後へ足す。足す文は、検査を数える前に置き、同じ取り込みの店の行で使える。店のテーブルはタグを作らない。
- **表記違いを止める**（R-07）: `tags.csv` の名前が DB のタグと表記だけ違えば、当てる前の読むだけの問い合わせで止める。
- **`pnpm migrate:places` の写し**（S-07・R-08）: 移行データがあるとき、旧番号の行の今のタグ（表示順）と紹介文を、列ごとに、その列の欄がすべて空のときの1回だけ写す。写した後はテーブルが正で、空の欄は「変えない」。
- **見込み**（S-03・R-06）: `--check` と、`--places` の当てる前に、書かずに「足すタグ・タグが変わる店と足す組・外す組・紹介文が変わる店」の数と、変わる旧番号の行の番号を出す。Excel が値を変えた・触っていない行が変わる、といったことに、書く前に気づける。見込みはタグと紹介文だけで、取り込み全体が通るとは言わない。
- **突き合わせ**（R-04・R-05）: 旧番号の店のタグと紹介文、`tags.csv` の名前が DB にあるかを見る。`--data --places` では、テーブルのタグの集まりが移行データと違う店の組だけを、移行データの比べから外す。
- **欄が全部空なら F12 の前と同じ文**（R-03）: 旧番号の行の欄がすべて空で `tags.csv` の名前が無いとき、作る SQL は F12 の前と文字どおり同じ（実装の前に基準を保存してテストで比べる）。

技術の比較と決定は [research.md](research.md)。**関門1の選択 S-01〜S-08** は、下の「Selections for Gate 1」。

## Technical Context

**Language/Version**: TypeScript 6.0。実行は Nao の PC の Node 26（Windows の PowerShell・Mac・Linux）。テストは Node の Vitest と workerd のローカルの D1

**Primary Dependencies**: zod 4.6.7、wrangler（`d1 execute`。F2 のまま）。**依存は足さない**（CSV・`normalizeName`・`countGraphemes` は今あるもの。R-15）

**Storage**: D1（staging・本番・手元の `.migration/local-d1`）。書くのは `tags`（足すだけ）・`izakaya_tags`（タグを書いた旧番号の店）・`izakayas` の `description`・`updated_at`（紹介文を書いた旧番号の店）。**スキーマとマイグレーションは変えない**。入力は Nao の PC の `.migration/izakaya-places.csv`（F2）と `.migration/tags.csv`（新しい）

**Testing**

- Vitest（Node。`scripts/migrate/test/`）: 書く前の確かめ、SQL の文の作り、写し、見込み、表記違い、CLI の流れと出力（wrangler を差し替え）、出力に値が出ないこと
- Vitest（workerd のローカルの D1。`test/db/places-import.test.ts`）: 作った文を `batch()` で当てた結果、止まるときの巻き戻し、2回流して変わらないこと、見込みと実際の一致

**Target Platform**: Nao の PC（`pnpm migrate:places`・`pnpm migrate:import`）。書く先は Cloudflare D1

**Project Type**: Web アプリのリポジトリの中の、移行の道具（CLI）

**Performance Goals**: 1回の取り込みは、今と同じく1つの `wrangler d1 execute --file`。`--places` は、旧番号の行の欄に書いたものか `tags.csv` の名前があるとき、当てる前の読むだけの問い合わせが1回増える（どちらも無ければ F12 の前と同じ）。`--check` は、見込みのために読むだけの問い合わせが1回増える

**Constraints**

- F2 の決まりをすべて守る: 1つのまとまりで当てる（トランザクションを使わない）、upsert と差だけの書き込みで2回流しても同じ、書く前の確かめ、画面に値を出さない、個人データを読まない・出さない。
- 今の振る舞い（`--data`・`--hide-missing`・place_id と非表示・新しい店・`--rehearse-failure`・`--check` の今の行・`pnpm db:seed`）を変えない（FR-022）。
- テストのデータは合成だけ。

**Scale/Scope**

- 旧番号の店は約 185、タグは 30 種（2026-12-06 に staging に入れた数）。足す文は、旧番号の行の数とタグの数に比例する（D1 の上限に十分収まる。R-14）。
- 変えるファイルは `scripts/migrate/lib/` の7つと、そのテスト、`test/db/places-import.test.ts`、README・architecture.md・`docs/p6/migration-rehearsal.md`・`docs/STATUS.md`。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
| --- | --- | --- |
| I. Legacy Parity | 合格 | 利用者から見える振る舞い・画面・URL を変えない（ROADMAP の F12 の「台帳の項目」「差分台帳」は無し。spec の Legacy Coverage）。番号は引き継いだまま（足すタグは番号の続き） |
| II. Data Integrity on D1 | 合格 | 書く文は、F2 と同じ1つの SQL のファイル（1つのまとまり）に足す。トランザクションも連鎖削除も使わない。組は差だけを消して足す（店とタグの行は消さない）。タグは名前が無いときだけ足す。同じ入力で2回流して変わらないことをテストする（SC-001）。止まったとき、足したタグも残らないことを workerd でテストする |
| III. Security & Privacy | 合格 | テーブルと `tags.csv` は個人データを含まない。`pnpm migrate:places` が移行データから足して読むのは紹介文とタグと組だけ（zod の形に入れない値は読まない）。画面に出すのは数・行の番号・店の番号・合否・理由だけで、店名・紹介文・タグの名前・place_id を出さない（テストで確かめる）。DB から読むタグの名前と紹介文は PC の中で比べるだけ。トークンの扱いは F2 のまま |
| IV. Google Terms & External APIs | 合格 | Google の呼び出しは増えない（写しは移行データから）。保存するのは自前のデータ（タグの名前・紹介文）だけ |
| V. Bilingual ja/en | 合格（当てはまらない） | 画面の文言を足さない。道具の出力は Nao だけが読む日本語（F2 と同じ）。タグの名前は日本語のまま表示（Q-006） |
| VI. Test Coverage | 合格 | FR-023 のテストを tasks で実装の前に置く: ドメインロジック（欄の読み・名前の決まり・そろえ方・写し・見込み）の単体、D1 の結合（`batch()` の巻き戻しを含む）。画面が無いので E2E は無く、Vitest の結合テストで確かめる（憲法 VI の「画面の無いもの」） |
| Technology & Platform | 合格 | 構成は変えない。依存を足さない。`docs/architecture.md` の 14 節（更新日時の例外）を実装の PR で直す。Worker の CPU・バンドルに影響しない |
| Workflow & Gates | 合格（2026-12-19 に関門1。Nao「全部おすすめどおり」） | spec の `Input` に ROADMAP の ID（F12）がある。ROADMAP に F12 の行を足した（依存 F2・作業中）。clarify は行わない（Nao が specify の前に決めた）。S-01〜S-08 とチェックリストは Nao が判定する |

**Post-design re-check（Phase 1 の後）**: 合格（2026-12-19）。data-model と contracts で決めたこと（一時のテーブルの列と文の順、`tags.csv` の形、見込みの出し方、表記違いの読み、突き合わせの足し）は上の根拠に含めた。違反は無い。

## Selections for Gate 1

中身と比べた案は [research.md](research.md)。

| ID | 選択 | おすすめ | 台帳 |
| --- | --- | --- | --- |
| S-01 | 旧番号の行の `紹介文` の `なし` | **紹介文を消す**（タグの `なし` と同じ決まり。紹介文がちょうど「なし」の店は作れない） | 無し |
| S-02 | `tags.csv` を読む指定 | **`--places` のとき、ファイルがあれば自動で読み、入力の行に出す**（`--tags` は足さない。足すだけのファイルなので、F2 の「はっきり指定する」の例外にする） | 無し |
| S-03 | `--check` の見込み | **テーブルがあれば、見込みの数を出す**（取り込みが止まる見込みなら終了コード 1。DB の印が `migration` でなければ出さない） | 無し |
| S-04 | 移行データが無いときの、旧番号の行の欄 | **書いてあるまま残す**（写さない・消さない） | 無し |
| S-05 | `tags.csv` の表示順の列 | **置かない**（足すタグはファイルの順に最後へ。並べ替えはしない） | 無し |
| S-06 | タグの名前の長さ | **20 文字まで**（書記素で数える） | 無し |
| S-07 | `pnpm migrate:places` の写し（Clarifications の「空なら写す」を狭める） | **列ごとに、旧番号の行の欄がすべて空のときだけ写す**（最初の1回。その後はテーブルが正で、空の欄は「変えない」。1つでも書いてあれば列ごと写さず、そう出す） | 無し |
| S-08 | 新しい店の行の `紹介文` の `なし` | **F2 のまま（「なし」という文として入る）**。旧番号の行（消す印）との違いを README に並べて書く | 無し |

### Nao に知らせること

- **写しは最初の1回だけ。その後はテーブルが正**（S-07）: 写った後の空の欄は「変えない」で、`pnpm migrate:places` を流しても写り直らない。列の欄を全部空にしたときだけ写り直る。README と quickstart に書く。
- **`dataset.json` を消す前に、最初の写しを流す**: P6 の移行のリハーサルの 7 の片付けで `dataset.json` を消す（`docs/p6/migration-rehearsal.md`）。消した後は写せない（S-04）ので、`pnpm migrate:local` で作り直す（旧 DB が要る）。リハーサルの手順書の 7 に注意を足す。
- **F12 の前に旧番号の行のタグ・紹介文の欄に何か書いていたら、F12 から効く**: F2 では読まれなかった。その列は写されない（「写さなかった」と出る）。最初の `--check` の見込みの数と行の番号で分かる。
- **Excel が値を変えることがある**: 先頭が `=`・`+`・`-`・`@` の文を式として読む、`1-2` のような文を日付にする。`--check` と `--places` の見込みの行の番号に、触っていない行が出たら取り込まない。README に書く。
- **`--data` だけを流すと、テーブルで外した組が戻る**: `--data` は移行データの組を足すだけ。P7 の最初の取り込みは `--data --places` を一緒に流す。公開の後は `--data` を使わない（F2 のまま）。README の目立つところに書く。
- **`紹介文` の `なし` は、旧番号の行と新しい店の行で意味が違う**（S-01・S-08）: 旧番号の行は消す、新しい店の行は「なし」という文。README に並べて書く。
- **足したタグをおぢの題材に効かせるのは Nao**: `app/lib/oji/oji-topics.md` の「関わるタグ」に足す（F11 の決まり。文書を直したら `pnpm test`）。足さなくても、店のタグとしておぢの材料には入る。
- **タグの名前の変更・削除・並べ替えはできない**（S-05）: 要るようになったら、別の行で足す。名前を間違えて足したタグは、DB に残る（どの店にも付けなければ、絞り込みの欄に出るだけ）。消す・名前を変えるときは Claude に相談する。**その前に `tags.csv` からその名前を消す**（残っていると、次の取り込みで足し直される）。
- **紹介文を直した旧番号の店は、更新日時が変わる**: P7 の本番の最初の取り込み（`--data --places`）では、同じまとまりでテーブルの紹介文が入るので問題ない。`--data` だけを後から流すと、その店の店名と紹介文は移行データで上書きされない（F2 の S-04 の決まり）。公開の後は `--data` を使わない（F2 のまま）。
- **本番への反映**: staging で確かめた後、同じ手順（`--check` → `--places`）で対象を `production` にする。マイグレーションは無いので、Worker のデプロイとは関係なく流せる。

## Project Structure

### Documentation (this feature)

```text
specs/012-place-sheet-tags/
├── spec.md
├── plan.md              # この文書
├── research.md          # 比較と決定（S-01〜S-08、R-01〜R-15）
├── data-model.md        # ファイルの欄、取り込みに渡す形、書く列、一時のテーブルと文の順
├── quickstart.md        # 確かめ方（1〜3 はマージの前、4〜6 はマージの後）
├── contracts/
│   ├── places-table.md  # テーブルの旧番号の行、tags.csv、migrate:places の写し
│   └── migrate-import.md # 入力の行、--check の見込み、書く前の確かめ、止まる理由、書くもの、突き合わせ
├── checklists/
│   ├── requirements.md  # spec の自己点検
│   └── review.md        # /speckit-checklist で作る（Nao が印を付ける）
└── tasks.md             # /speckit-tasks で作る
```

### Source Code (repository root)

```text
scripts/migrate/
├── lib/
│   ├── places-sheet.ts      # PlacesSheet に tags・description・tagsToAdd、normalizeDescription、sheetCounts、TAGS_PATH
│   ├── places-table.ts      # CSV のテーブルの読みを共通に（見出しの一覧を受け取る）。tags.csv の読み
│   ├── import-validate.ts   # 旧番号の行のタグ・紹介文の欄、tags.csv の名前の決まり（R-10）、表記違い（ファイルの中・移行データと）
│   ├── import-sql.ts        # _sheet の3列、_sheet_old_tags・_tags_new、タグを足す文、旧番号の紹介文と組の文、検査の広げ
│   ├── import-verify.ts     # PLACES_VERIFY_QUERIES の足し、verifyPlaces の足し、--data の組の外し、previewPlaces、見込みの問い合わせ
│   ├── import-main.ts       # tags.csv の読み、入力の行、当てる前の表記違いの読み、--check の見込み、止まる理由の文
│   └── places-main.ts       # datasetShopsSchema の足し、旧番号の行の写し、写した数の行
└── test/
    ├── import-validate.test.ts・import-sql.test.ts・import-verify.test.ts・import.test.ts・places.test.ts・places-table.test.ts
    └── fixtures/            # import-sql-baseline.json（F12 の前の文の基準。T001）、合成のテーブルと tags.csv（要れば）
test/db/places-import.test.ts  # workerd のローカルの D1
scripts/migrate/README.md      # 2・「テーブルを Excel で直す」・3・4 の節
docs/architecture.md           # 14 節（更新日時の例外）
docs/p6/migration-rehearsal.md # 「道具は変わっていない」の行、7 の片付けの前の注意
docs/STATUS.md                 # P6・P7 の移行の手順
docs/staging-checks.md         # F12 の節（マージの後）
```

**Structure Decision**: F2 の道具の中に足す（新しいファイルは作らず、今の7つの部品とテストを広げる）。純粋な関数（欄の読み・名前の決まり・そろえ方・文の作り・見込み・突き合わせ）と、ファイルと wrangler に触る部分（`import-main.ts`・`places-main.ts`）の分け方は F2 のまま。`countGraphemes`（`app/lib/auth/name-rules.ts`）を道具から読むので、型チェックの範囲（`tsconfig.scripts.json`）に要れば足す。

### CI に足すもの

- 無い。`check` のジョブの `pnpm test` が F12 のテストを流す。

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

違反は無い。注記しておくもの:

| 項目 | なぜ要るか | より簡単な案を採らない理由 |
| --- | --- | --- |
| `tags.csv` を店のテーブルと分ける | 店の行の打ち間違いでタグが増えないように（2026-12-19 Nao の承認した形） | 店の行の知らない名前を自動で足すと、打ち間違いがそのままタグになる |
| 紹介文のそろえ方を PC と SQL で同じ5つの文字にする（R-02） | Excel を通しただけで、全部の店の更新日時が変わらないように | JavaScript の `trim()` に任せると、SQL の側でそろえられる文字と食い違う |
| `--places` の当てる前に読むだけの問い合わせを1回足す（R-06・R-07） | 表記違いの同じタグを作らない（SQL では NFKC ができない）。当てる前に、変わる数と行の番号を出す | 止めないと、絞り込みとおぢの題材が2つのタグに分かれる。数と行の番号が無いと、Excel が変えた値や思っていない行の変更が、突き合わせでは「一致」になって気づけない |
| 写しを列ごとに最初の1回だけにする（S-07。関門1） | 「空 = 変えない」を写しと取り込みで同じ意味にし、直した値が黙って戻らないように | 空の欄に毎回写すと、欄を空にした後の `pnpm migrate:places` で古い値が写り直る |
| `tags.csv` を自動で読む（S-02。関門1） | Nao の流れ（`--check` → `--places`）を変えない | F2 の S-02「ファイルの有無で決めない」の例外。足すだけのファイルで、読んだことを画面に出すので害が小さい |
