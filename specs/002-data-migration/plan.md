# Implementation Plan: データ層と移行（F2）

**Branch**: `claude/busy-turing-qetrqu` | **Date**: 2026-12-06 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/002-data-migration/spec.md`（Parent roadmap: ROADMAP.md → entry F2）

**Note**: This template is filled in by the `/speckit-plan` command; its definition describes the execution workflow.

## Summary

旧サイトのデータ（店・タグ・ユーザー・旅程表・お気に入り）を、番号を変えずに D1 に移し、店に Google の place_id を付け、座標を Google の規約どおり（30 日まで）に保つ。後の機能（F3〜F6）が使うスキーマ・マイグレーションの検査・合成データもここで作る。

作り方の要点:

- **スキーマ**: 7つのテーブルと DB の印（`db_meta`）。番号は `AUTOINCREMENT` で旧番号のまま入れ、消した番号を使わない。テーブルどうしの参照は全部 `NO ACTION`。ローカルの D1 の実験で、Prisma の生成する「テーブルの作り直し」は子の行を残すが、参照の壊れを黙って捨て、番号の記録も「今ある最大の番号」に戻すと分かったので、作り直しには「決まった文」（番号の記録を保つ文と参照の検査）を足す決まりにし、CI で確かめる（S-01、R-04）。
- **取り込み**: Nao の PC で、移行データと店の確認のテーブルから取り込みの SQL のファイルを作り、`wrangler d1 execute --remote --file` で当てる（1回の取り込みが1つのまとまり。失敗すれば D1 が元に戻る）。何を取り込むかは `--data`（移行データ）と `--places`（店の確認のテーブル）で指定する。行は旧番号（新しい店はテーブルの place_id）で upsert し、DB の状態に依る確かめ（同じ番号で作成日時の違う行とのぶつかり・消した行の生き返り・印の無い DB の行・place_id の重複・タグの名前）は SQL のファイルの中の検査で行う。権限は D1 の編集だけの API トークンを実行のたびに入力（S-02〜S-04、T23）。
- **place_id の付与**: Nao の PC の道具が、店名で Text Search (New) を呼び、候補の `googleMapsUri` の CID と旧 URL の CID を照合して「確定」と「要確認」に分けた店の確認のテーブル（CSV）を作る。Nao がテーブルを直し（要確認の店、非表示の印、新しい店の行）、取り込む。テーブルの place_id は「Nao が選んだ ID」として DB の別の列（`sheet_place_id`）にも残し、定期の処理が置き換えた ID を、テーブルの取り込み直しで古い ID に戻さない（S-05、T16）。
- **座標の定期の更新**: 毎時の Cron で、1回 10 店まで、取得から 20 日を過ぎた座標を Place Details (New) で取り直し、30 日を過ぎた座標は消す。同じ問い合わせで place_id の変わりも確かめ、問題のある店は店の列（`place_id_status`）に残して、Nao が取り込みの道具の `--check` で見る。書き込みは店ごとの文（S-06）。
- **検査と合成データ**: スキーマとマイグレーションの食い違いの検査は、空の出力（T27）でも素通りしないよう、道具が動くかと「空の印」を確かめる（R-03）。合成データは取り込みと同じ関数で手元の D1 だけに入れる（S-07）。
- **Free プランと費用**: Workers Free の上限に当たる機能は無い。Google の呼び出しは無料の枠に収まり、月の費用は 0 円の見込み（R-11、R-12。T7 と憲法 IV の報告）。

技術の比較と決定は [research.md](research.md)。**関門1の選択 S-01〜S-08 は、2026-12-06 に Nao が全部おすすめどおり承認した**（下の「Selections for Gate 1」）。

## Technical Context

**Language/Version**: TypeScript 6.0（`package.json` で固定）。実行は workerd（Worker と定期の処理）と Node 26（移行の道具と CI の検査。Node の型の注釈を除いて実行する機能でそのまま動かす。クラウドのセッションは Node 22）

**Primary Dependencies**: Prisma 7.10.1（`prisma-client` ジェネレータ、`runtime = "cloudflare"`、`@prisma/adapter-d1`）、wrangler 4.171（D1 のマイグレーションと取り込み）、zod 4（移行データとテーブルの形の確かめ）、Node の `node:sqlite`（CI の検査の一時の DB）。**依存は足さない**（R-15）

**Storage**: D1（`--location apac`。手元・staging・本番の3つ）。テーブルは [data-model.md](data-model.md)。移行データと店の確認のテーブルは Nao の PC の `.migration/`（git が無視する）

**Testing**: Vitest 5.1 と `@cloudflare/vitest-plugin`（workerd のローカルの D1。マイグレーションをテストの前に当てる）、Vitest（Node 上。道具と CI の検査）。Google への通信と日時は差し替える。E2E と画面の撮影は無い（利用者の画面が無い）

**Target Platform**: Cloudflare Workers（Free。CPU 10ms／要求・Cron の1回）と Cron Triggers。Nao の PC（Windows の PowerShell・Mac・Linux）

**Project Type**: Web アプリ（SSR の1つのプロジェクト）＋ Node の道具（`scripts/`）

**Performance Goals**: 定期の処理の1回が CPU 10ms・外部への問い合わせ 50（D1 の問い合わせを含めて 22）・D1 の問い合わせ 50（12）に収まる（R-11）。取り込み（約 900 行）が1つのまとまりで終わる

**Constraints**: Prisma の `$transaction` とネストした書き込みに頼らない。`CASCADE` を使わない。保存してよい Google のデータは place_id と 30 日までの座標だけ。画面とログに名前・メールアドレス・Google アカウントの ID・座標・キーを出さない。個人データを Nao の PC から出さない

**Scale/Scope**: 店 約 190（旧 185 と新しい店）、タグ 約 30、ユーザー 18、旅程表 6、旅程表の店 約 35、お気に入り 約 30（docs/legacy/db-survey.md。実データの値はここに書かない）。Google の呼び出しは月 約 300〜500 件（R-12）

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
| --- | --- | --- |
| I. Legacy Parity | 合格 | spec の Legacy Coverage で、F2 の台帳の項目と差分（C-003・C-004・C-007・C-012・C-018・C-019・D-013・D-X04・D-X05）をすべて要件に対応させた（どれも承認済み）。番号・作成日時・並び順・公開設定を引き継ぐ（data-model.md）。旧 URL は D1 に入れず照合にだけ使う（C-004） |
| II. Data Integrity on D1 | 合格 | 取り込みは旧番号（新しい店は place_id）で upsert し、全件を消さない。1回の取り込みを1つのまとまりで当て、失敗すれば元に戻る（S-02。D1 の取り込みの API）。テストは同じ文を `batch()` で当てて確かめる。`$transaction` とネストした書き込みは使わない。参照は `NO ACTION`、削除は子から親の `batch()`（data-model.md）。テーブルの作り直しの手順は実験で確かめ、番号の記録を保つ文と参照の検査を足す決まりと CI の検査にした（S-01、R-04）。取り込みは、新しいサイトの行とのぶつかりを作成日時で見分けて止まる（S-04）。マイグレーションは `prisma migrate diff` から作り、食い違いの検査は空の出力でも素通りしない（R-03） |
| III. Security & Privacy | 合格 | 移行データとそれから作るファイルは Nao の PC の `.migration/` だけ。取り込みのメールアドレスは DB に入れない（C-018）。画面とログは件数・番号・合否だけ（contracts）。wrangler の出力は画面に出さず `.migration/logs/`（R-07）。wrangler 自身のログも `.migration/logs/` に書かせ、`local` の取り込みは `.migration/local-d1` に書く（R-07）。PC から D1 に書く権限は D1 の編集だけのトークンを毎回入力（S-03）。旅程表の削除は、子の文にも持ち主の条件を付ける（data-model.md）。Places のサーバー用キーは Workers の secret と、PC では毎回入力（保存しない）。キーは URL でなくヘッダーで送る（R-08）。合成データは実在の人の値を含まない |
| IV. Google Terms & External APIs | 合格 | 保存するのは place_id と座標（30 日まで）と自前のデータだけ。店の確認のテーブルにも Google の店名・住所を書かない（S-05）。座標は 20 日で取り直し 30 日で消し、使う側も 30 日で無いものとする（S-06、R-10）。Places API (New) で要る項目だけを頼む（R-08）。費用の見積もりは R-12（0 円）。失敗・上限でも処理を止めず、その店を飛ばす |
| V. Bilingual ja/en | 対象外 | F2 は利用者の画面を作らない。道具の画面は Nao 向けで日本語だけ |
| VI. Test Coverage | 合格 | 取り込み・テーブルの取り込み・定期の処理・合成データ・マイグレーションを workerd のローカルの D1 で結合テストする（D1 をモックにしない）。原子性（取り込み・子から親の削除）は途中の失敗で何も残らないことをテストする。道具と CI の検査は Node でテストする（R-13）。テストのタスクを実装より前に置く（tasks で） |
| Technology & Platform | 合格 | 構成は憲法のテーブルのまま。依存を足さない（R-15）。Workers Free の上限に当たる機能は無い（R-11。T7 の報告） |
| Workflow & Gates | 合格 | spec の `Input` に ROADMAP の ID がある。関門1の選択（S-01〜S-08）は 2026-12-06 に Nao が承認した。チェックリストの 22 項目は 2026-12-06 に Nao が全部 ok にした（関門1を通過）。全体の設計は architecture.md に写す（R-16、FR-049） |

**Post-design re-check（Phase 1 の後）**: 合格。contracts と data-model で新しく決めたこと（`db_meta` のテーブル、`location_checked_at`・`sheet_place_id`・`place_id_status` の列、取り込みの `--data`・`--places`・`--check`・`--rehearse-failure`、Cron のログの項目、Places の結果の種類）は、上の II〜IV と VI の根拠に含めた。違反は無い。plan で spec を次のとおり直した: FR-031 と US3 の「年に1回」を「年に1回以上」に（座標の取り直しと同じ問い合わせで確かめるため。S-06）、FR-019 の「座標を変えない」を「座標を書かない（place_id を選び直した店は前の店の座標を消す）」に（R-05）、FR-050 に「テーブルから消した新しい店は非表示にする」を足した（S-05）。Key Entities の店に `sheet_place_id` と確認の結果を、店の確認のテーブルから CID の欄を外した（S-05）。

**独立したレビュー（2026-12-06）**: 別のサブエージェントが plan の文書を読み、実験を再現した。指摘（高 3・中 13・低 13）はすべて反映した（[research.md](research.md) の末尾「レビューで直したこと」）。大きな変更は3つ: テーブルの作り直しで番号の記録が戻る件（決まった文を足した）、新しいサイトの行とのぶつかりを作成日時で見分けること、定期の処理が置き換えた place_id をテーブルの取り込みで戻さないための `sheet_place_id`。

## Selections for Gate 1

**2026-12-06 に Nao が全部おすすめどおり承認した**（会話で。spec の FR-019・FR-050・Key Entities の変更も一緒に承認）。中身と比べた案は [research.md](research.md)。

| ID | 選択 | おすすめ |
| --- | --- | --- |
| S-01 | テーブルどうしの参照と、テーブルの作り直し | 参照は全部 `NO ACTION`。作り直しのマイグレーションには「決まった文」（番号の記録を保つ文と参照の検査）を足し、CI が確かめる。デプロイはマイグレーションの後に参照を確かめる |
| S-02 | 取り込みの実行の仕方 | Nao の PC で取り込みの SQL のファイルを作り、`wrangler d1 execute --remote --file` で当てる。1回の取り込みが1つのまとまり（`pnpm migrate:import <対象> --data --places`。公開の後は `--places` だけ） |
| S-03 | PC から D1 に書く権限（T23） | D1 の編集だけの API トークン（期限つき）を、取り込みのたびに入力（保存しない） |
| S-04 | 番号を再利用しない仕組みと、取り込みの後の行の見分け方 | `AUTOINCREMENT` で旧番号のまま入れる。移行データに番号の無い行が新しいサイトの行。同じ番号で作成日時が違う行（ぶつかり）、消した行の生き返り、印の無い DB に行があるときは止まる。新しいサイトで変わった行は上書きしない（F3〜F6 は更新日時を必ず上げる） |
| S-05 | 店の確認のテーブルと place_id の付与（T16） | Nao の PC の道具（`pnpm migrate:places`）。サーバー用キーを毎回入力。Text Search (New) の `googleMapsUri` の CID で照合。CID が取れなければ候補とリンクを並べて Nao が選ぶ。新しい店は共有リンクか place_id。知らないタグは止める。テーブルの place_id は DB の `sheet_place_id` にも残し、定期の処理が替えた ID を戻さない。テーブルに無くなった店は非表示 |
| S-06 | 座標の定期の更新と place_id の確認 | 毎時、1回 10 店、20 日で取り直し、失敗は1日あけ、30 日で消す。place_id の確認は同じ問い合わせで（年1回以上）。結果は店の列に残し、`--check` で見る。書き込みは店ごとの文 |
| S-07 | 合成データと DB の見分け方 | 取り込みと同じ関数で、手元の D1 だけに（`pnpm db:seed`・`pnpm db:reset`）。`db_meta` の印で、移行データの DB と見分ける。合成データでは生き返りとぶつかりの検査を外す |
| S-08 | `match-takeout.ts` と `pnpm migrate:local` | テイクアウトの突き合わせの道具を消し、`migrate:local` は書き出しと移行データの作成だけにする |

### Nao に知らせること（T7・憲法 IV）

- **Workers Free の上限**: F2 で上限に当たりそうな機能は無い。定期の処理の1回は、外部への問い合わせ 22（Google 10 と D1 12。上限 50）、D1 の問い合わせ 12（上限 50）、CPU は数 ms の見込み（上限 10ms。マージの後に staging の metrics で確かめる）。Cron はアカウントの5つのうち2つ（R-11）。
- **Google の費用**: 座標の取り直しは月 約 300 件（Place Details Essentials。無料の枠 10,000）、place_id の付与は最初に 約 200 件（Text Search Pro。無料の枠 5,000）。**月の費用は 0 円の見込み**（R-12）。

## Project Structure

### Documentation (this feature)

```text
specs/002-data-migration/
├── spec.md
├── plan.md              # この文書
├── research.md          # 比較と決定（S-01〜S-08、R-01〜R-16）と実験の結果
├── data-model.md        # テーブル・列・参照・決まり・状態の移り変わり・移行のファイル
├── quickstart.md        # 確かめ方（5 は実装の前、6 はマージの後）
├── contracts/
│   ├── migrate-import.md          # 取り込みの道具（pnpm migrate:import）
│   ├── izakaya-places-table.md    # 店の確認のテーブルと place_id の付与の道具（pnpm migrate:places）
│   ├── location-refresh.md        # 定期の処理と Google の店の情報の呼び出し口
│   └── checks-and-seed.md         # マイグレーションの検査、デプロイの後の確かめ、合成データ
├── checklists/
│   ├── requirements.md  # spec の自己点検
│   └── review.md        # /speckit-checklist で作る（Nao が印を付ける）
└── tasks.md             # /speckit-tasks で作る
```

### Source Code (repository root)

```text
prisma/
└── schema.prisma               # 7つのテーブルと db_meta（data-model.md）。仮の Tag を置き換える。関係はすべて onDelete・onUpdate: NoAction
prisma.config.ts                # datasource.url を足す（既定 file:./prisma/dev.db。検査では PRISMA_DIFF_DATABASE_URL。R-02）
migrations/
└── 0001_init.sql               # 最初のマイグレーション（--from-empty）

app/lib/
├── google-places.ts            # Places API (New) の呼び出し口（Worker と Node の両方。R-08）
├── izakaya-rules.ts            # 表示と座標の有効の決まり、日数と上限の定数（R-10）
├── db-datetime.ts              # D1 に書く日時の形（+00:00 の ISO 8601、ミリ秒まで。取り込み・合成データ・定期の処理が使う。R-01）
├── db.server.ts                # PrismaClient の入口（F3〜F6 が使う。R-14）
└── plan-deletion.server.ts     # 旅程表の削除（旅程表の店 → 旅程表の batch。両方の文に持ち主の条件。F5 が使う）

workers/
├── app.ts                      # scheduled を足す（R-09）
├── location-refresh.ts         # 座標の定期の更新（contracts/location-refresh.md）
└── env.d.ts                    # PLACES_SERVER_KEY?: string の宣言（R-09）

scripts/
├── check-migrations.ts         # 食い違い・参照の動作・作り直しの検査（check-migrations.sh を置き換える。R-03）
├── check-forbidden.sh          # migrations の CASCADE・SET NULL と、NoAction 以外の参照の動作を足す
├── deploy.sh                   # マイグレーションの後の PRAGMA foreign_key_check を足す
├── test/
│   ├── check-migrations.test.ts
│   └── check-forbidden.test.ts
├── migrate/
│   ├── import.ts               # pnpm migrate:import（contracts/migrate-import.md）
│   ├── places.ts               # pnpm migrate:places（contracts/izakaya-places-table.md）
│   ├── run-local.ts            # テイクアウトの段を除く（S-08）
│   ├── build-dataset.ts        # レポートを .migration/dataset-report.json にも書き出す（件数と番号だけ。S-04）
│   ├── README.md               # 流れを書き直す（書き出し → 移行データ → place_id → 取り込み）、T23 のトークンの作り方、PowerShell の手順
│   ├── lib/
│   │   ├── import-sql.ts       # 取り込みの SQL を作る純粋な関数（workerd のテストからも使う。R-05）
│   │   ├── import-validate.ts  # 書く前の確かめ（R-06）
│   │   ├── import-verify.ts    # 取り込みの後の突き合わせ（R-06）
│   │   ├── places-table.ts     # 店の確認のテーブルの読み書き
│   │   ├── places-match.ts     # 照合と振り分け、短縮リンクの転送先
│   │   ├── wrangler.ts         # wrangler を起こす（WRANGLER_LOG_PATH・WRANGLER_SEND_METRICS・local の --persist-to）・出力を .migration/logs に残す・理由を取り出す（R-07）
│   │   ├── dataset.ts・legacy-export.ts・google-maps-url.ts・names.ts・csv.ts・output-path.ts   # そのまま
│   │   └── （消す）takeout.ts・match.ts
│   ├── （消す）match-takeout.ts
│   └── test/                   # 上の lib のテスト（Node）。（消す）takeout-and-match.test.ts
├── seed/
│   ├── synthetic.ts            # 合成データ（FR-040）
│   ├── seed.ts                 # pnpm db:seed（手元の D1 だけ）
│   ├── reset.ts                # pnpm db:reset（手元の D1 を消す → マイグレーション → 合成データ）
│   ├── write-synthetic-dataset.ts   # 合成の移行データとレポートを書き出す（quickstart の 3）
│   └── test/                   # 合成データの形とコマンドのテスト（Node）
└── legacy-db/lib/secret-prompt.ts   # そのまま（トークンとキーの入力にも使う）

test/                           # Vitest（workerd。ローカルの D1）
├── helpers/
│   └── migrate-to.ts           # 途中の版までマイグレーションを当てる道具（R-04。後の機能の作り直しのテストで使う）
├── db/
│   ├── import.test.ts          # US1
│   ├── places-import.test.ts   # US2（テーブルの取り込み）
│   ├── migrations.test.ts      # US5・FR-046（作り直しの決まった文の働きも）
│   ├── seed.test.ts            # US4
│   ├── plan-deletion.test.ts   # FR-044（子から親の原子性と、持ち主でないときに消えないこと）
│   └── datetime.test.ts        # Prisma と取り込みの日時の往復（R-01）
├── location-refresh.test.ts    # US3
├── izakaya-rules.test.ts       # FR-004・FR-030
└── google-places.test.ts       # FR-036

wrangler.jsonc                  # env.staging・env.production に triggers.crons（"23 * * * *"）
vitest.config.ts                # 今のまま migrations を当てる。マイグレーションを当てない2つ目の D1（MIGRATION_TEST_DB）を足す
vitest.scripts.config.ts        # 今のまま（scripts/** を含む）
package.json                    # migrate:import・migrate:places・db:seed・db:reset を足す。migrate:local の使い方を変える
.github/workflows/ci.yml        # check-migrations.sh → node scripts/check-migrations.ts
.dev.vars.example               # PLACES_SERVER_KEY の行（値は空）
CLAUDE.md                       # 「D1 のマイグレーション」の節を R-04 の手順に、よく使うコマンドに migrate:import・db:seed
docs/architecture.md            # 14 節「データ（D1）」を足し、13 節のスキーマを移す。9 節・2 節・11 節も直す（R-16）
docs/STATUS.md・ROADMAP.md      # F2 の進み具合、T13・T16・T17・T23・T24 の手順
```

**Structure Decision**: 1つのプロジェクトのまま。D1 に触るアプリの決まりは `app/lib/`、定期の処理は Worker の入口の周り（`workers/`）、Nao の PC で動く道具は `scripts/migrate/`（今の道具の続き）、合成データは `scripts/seed/`。取り込みの SQL を作る関数と Places の呼び出し口は、Node と workerd の両方から読むので、外の部品を読み込まない純粋な TypeScript にする。

### CI に足すもの

- `check` のジョブ: `scripts/check-migrations.sh` を `node scripts/check-migrations.ts` に替える（`prisma generate` の後。Prisma のエンジンを取りに行く）。`pnpm test` は workerd と Node のテストの両方を流す（今のまま）。
- E2E のジョブは変えない（F2 は画面を作らない）。

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

違反は無い。憲法の SHOULD と照らして、注記しておくもの:

| 項目 | なぜ要るか | より簡単な案を採らない理由 |
| --- | --- | --- |
| 取り込みを Prisma でなく SQL のファイルで書く | 遠隔の D1 に1つのまとまりで当てるため（S-02）。Prisma の書き込みには原子性が無い | Prisma の書き込みを並べても1つのまとまりにならない（`$transaction` に原子性が無い。技術検証 c）。遠隔の D1 に Node の Prisma から書く手段も別に要る |
| 定期の処理で Prisma を使わない | 1回の CPU 10ms に余裕を持たせるため。place_id の置き換えのぶつかりを、1つの文の `CASE` で判定するため（R-09） | Prisma でも書けるが、読み込みの CPU がかかり、条件つきの置き換えを1つの文にできない |
| `db_meta` のテーブル | 合成データと移行データの DB を、書き込みのまとまりの中で見分けるため（S-07） | 名前やアカウントの ID の形で見分けると、ユーザーの無い DB などで外れる |
| 店の `sheet_place_id`・`place_id_status` の列（アプリの画面は使わない） | 定期の処理が置き換えた place_id をテーブルの取り込みで戻さないため、新しい店を2件にしないため（S-05）。place_id の確認の結果を Nao が見られるようにするため（S-06、FR-031） | 取り込みの前に食い違いを見つけて止め、テーブルを DB に合わせるコマンドを足す案は、Nao の手順が増え、staging と本番で置き換えの時期がずれると迷う。結果をログだけに出す案は、Nao が気づけない |
