# Implementation Plan: 居酒屋（F4）

**Branch**: `feat/f4-izakaya` | **Date**: 2026-12-07 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/004-izakaya/spec.md`（Parent roadmap: ROADMAP.md → entry F4）

**Note**: This template is filled in by the `/speckit-plan` command; its definition describes the execution workflow.

## Summary

居酒屋の一覧（店名検索・タグの AND 絞り込み・開閉・地図・現在地から近い10件）と詳細、お気に入り、マイページのお気に入り一覧を作る。一覧のカードの「旅程表に追加」は F5、営業時間と閉業は F6。

作り方の要点:

- **一覧と検索**（R-01〜R-03）
  - 読むパラメータは `locale`・`q[name_cont]`・`q[tags_id_all][]` だけ（D-024）。
  - 店名は前後の空白を除き、LIKE のワイルドカードを逃がす。SQLite の LIKE が ASCII だけを同じに扱うので、Q-009 と同じ結果になる。
  - タグは `GROUP BY … HAVING COUNT(*)` で AND。店名とタグは組み合わせる（Q-001）。
  - 4つの読み取りを1回の `batch()` で行う。
  - 店名検索とタグの欄は `<details>` で、JavaScript が無くても開閉できる。一覧の中の移動で開いたまま（Q-002）。
- **近い10件**（S-01・S-02・R-04）
  - 現在地はブラウザの中だけで使い、サーバーに送らない（C-015）。表示中の結果（条件に合う店。Q-008）から、有効な座標で近い10件を選ぶ。
  - 条件を変えると、ふつうの一覧に戻る。「戻る」で近い10件の前に戻る。
  - `lat`・`lng` の付いた URL（現行の形）は、どのパスでも入口で2つを外した URL に 302 で移し、ログの行を出さない（R-13）。
  - 近い10件の履歴は `defaultShouldRevalidate: false` で足し、サーバーへの要求を出さない。
  - 位置情報が取れないときは、画面の中の知らせを出す（D-030）。
- **地図**（R-05）: 初めて開いたときに Maps JavaScript API を読み込み、地図を1つだけ作る。ピンは Map ID を使う `AdvancedMarkerElement`。閉じても、一覧の中で移っても作り直さない（C-006）。
- **写真**（S-03・S-04・R-06）
  - Places UI Kit の Place Details Compact の要素を、カードが画面に入ったときに初めて作る（課金は要素ごと）。
  - 要素の中に Google の表記の店名を入れない（店名は自前のものを見出しに出す）。部品は詳細へのリンクにしない。
  - 表示できないときは代替の画像を出す。
- **お気に入り**（R-09）
  - 登録は `INSERT … SELECT … WHERE … NOT EXISTS … ON CONFLICT DO NOTHING` の1文（と読み取り）の `batch()` で、載せていない店では作らず、番号の記録も進めない（D-013）。解除は本人の行だけの1文。
  - `/favorites`・`/favorites/:id` は、loader が 404 を投げる画面の経路（GET は 404 のエラーページ）。
  - ハートは `useFetcher` で送り、応答のサーバーの状態に合わせる。読み上げの名前と状態を付ける（S-06）。
  - JavaScript が無いときは、フォームの送信で一覧に戻る。
- **D1**（S-05）: F3 と同じく、要求の中で Prisma の client を使わず、`env.DB` の文だけにする。テーブルも列も足さない。
- **Google の差し替え**（R-15）: E2E のビルドだけ、Maps の読み込み口を偽物に替える。偽物が staging と本番のビルドに無いことを、ビルドの出力の検査で確かめる。
- **Free プランと費用**（S-08・R-17・R-18）
  - 一覧は、暖まった状態で 4〜6ms（遅い1割で最大 約 9ms）、冷えた状態の最初の1回は 22〜44ms（Node での計り直し）。**Free の 10ms を超えうる**ので、loader の値を減らし、staging で合否の基準を当てて測る（S-08。本番の前に決める）。
  - Google は月 500 PV で無料枠の内（UI Kit 約 2,650 件、地図 約 20〜40 件）。写真の部品を画面に入ったときだけ作ることが前提。

技術の比較と決定は [research.md](research.md)。**関門1の選択 S-01〜S-09** は、下の「Selections for Gate 1」。独立したレビューの指摘 21 件を反映した（research.md の最後）。

## Technical Context

**Language/Version**: TypeScript 6.0（`package.json` で固定）。実行は workerd（Worker）とブラウザ。CI の検査の道具は Node 26（クラウドのセッションは Node 22）

**Primary Dependencies**

- React Router 8.5（loader・action・`useFetcher`・`shouldRevalidate`）
- lucide-react（ハート・代替の画像のアイコン。既にある）
- Maps JavaScript API と Places UI Kit（ブラウザが Google から読む。npm の依存は足さない。R-07・R-20）
- Prisma 7.10.1（スキーマとマイグレーションの生成だけ。F4 はマイグレーションを足さない）

**Storage**: D1（`--location apac`）。テーブルと列は変えない（[data-model.md](data-model.md)）。ブラウザの保存は使わない（現在地はメモリだけ。`history.state` には「近い10件」の印だけ）

**Testing**

- Vitest 5.1 と `@cloudflare/vitest-plugin`（workerd のローカルの D1。D1 をモックにしない）
- Node の Vitest（設定の約束、ビルドの検査の道具）
- Playwright（E2E のビルドで、偽の Google、位置情報の差し替え、テスト用ログイン）

**Target Platform**: Cloudflare Workers（Free。CPU 10ms／要求）。スマホ（iPhone の Safari、Android の Chrome）とパソコンのブラウザ。Google Maps Platform（Maps JavaScript API・Places UI Kit）

**Project Type**: Web アプリ（SSR の1つのプロジェクト）

**Performance Goals**

- 一覧: 暖まった isolate で CPU 4〜6ms（Node での計り直し。workerd では staging で測る）、D1 への往復1回（R-17）。staging の合否の基準: CPU の上限を超えたエラー（1102）が0件、中央値 5ms 以下（S-08）。
- 詳細・マイページ: CPU 1〜2ms、D1 への往復1回。お気に入りの登録・解除: 1ms 未満、往復1回。
- 近い10件: サーバーへの要求なし。
- 写真の部品は画面に入ったときだけ作る。地図は開いたときだけ1回作る。

**Constraints**

- Prisma の `$transaction`・ネストした書き込みを使わない。`CASCADE` を使わない。テーブルの作り直しをしない（F4 はマイグレーションが無い）。
- 現在地の緯度経度を、URL・ログ・計測・D1・ブラウザの保存に出さない（C-015）。
- Google の値（写真・Google の表記の店名・評価など）を保存もキャッシュもしない。帰属を隠さない。
- 秘密を `VITE_` の変数に入れない。`AIza…` の値をリポジトリに書かない。
- 偽の Google とテスト用ログインを、staging と本番のビルドに入れない。

**Scale/Scope**

- 店は約 190（載せるのは約 185）、タグは 30（店とタグの組 約 600、1店に最大 7）、ユーザーは旧 18 人と新しい人。月 500 PV の見込み。
- 画面は、一覧・詳細・マイページのお気に入りの3か所。口は `/favorites` と `/favorites/:id`。入口に `lat`・`lng` を外す扱いを1つ足す。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
| --- | --- | --- |
| I. Legacy Parity | 合格 | spec の Legacy Coverage で、F4 の台帳の項目と差分（D-007・D-008〈2〜4〉・D-013・D-024・D-030・D-X02・D-X04・C-003〜C-007・C-011・C-012・C-015・C-019・Q-001・Q-002・Q-004・Q-006・Q-008・Q-009）を要件に対応させた。現行の URL・クエリの名前（`q[name_cont]`・`q[tags_id_all][]`）・訳語のキーと文言・地図の中心とズーム・距離の式・お気に入りの移り先を引き継ぐ（contracts/http.md、data-model.md の 5）。現行と変わるところ（写真の部品の中身と押したとき、現在地の扱い、ハートの読み上げ）は S-01・S-03・S-04・S-06 で承認を受けてから差分台帳（C-015・C-003・D-031）に書く |
| II. Data Integrity on D1 | 合格 | テーブルと列を変えない（マイグレーションなし）。お気に入りの登録は1つの `batch()`（`INSERT … SELECT … NOT EXISTS … ON CONFLICT DO NOTHING` と読み取り）で、一意制約（F2）と合わせて同時の要求でも1件、番号の記録も進めない。解除は1文。`$transaction` とネストした書き込みは使わない。作成日時は `toDbDateTime`。親子の同時作成は無い。**F4 の書き込みはどれも1文**（登録の `batch()` の2文目は読み取り）なので、途中で失敗して書きかけが残る処理が無く、途中の失敗のテスト（巻き戻しの確かめ）は当たらない |
| III. Security & Privacy | 合格 | お気に入りを変える文は、ログイン中のユーザーの番号だけで行を指す（他人の行は消えない。未ログインは何も変えずに誘導）。新しい行の持ち主はログイン中のユーザー。検索は許可したパラメータだけを読み（D-024）、LIKE のワイルドカードを逃がし、番号とタグは数字だけの形を読む（S-09）。現在地はサーバーに届かない（S-01）。`lat`・`lng` の付いた URL は、どのパスでも入口で外し、ログの行を出さない（R-13）。計測の URL を FR-028 の3つのクエリに絞る（R-12）。CSRF は F3 の入口の確かめ。ログに新しい項目は無い。ブラウザ用キーは secret から loader が返す（S-07）。撮影とテストは合成データだけ |
| IV. Google Terms & External APIs | 合格 | 写真は Places UI Kit の部品が表示のたびに取る（保存・キャッシュしない）。座標は F2 の 30 日の決まりの値だけ。帰属を隠さず、部品の上に重ねない（S-04。マイページの背景の写真もやめる）。地図と部品は、開いたとき・画面に入ったときだけ読み込む（費用は R-18。月 500 PV で $0。最初の表示の枚数を E2E で確かめる）。Google が失敗しても、地図と写真の場所が表示を落とすだけ（R-05・R-06）。部品が pre-GA であるリスクと備えを R-06 に書いた。キーはリファラーと API の種類で制限する（quickstart の 7） |
| V. Bilingual ja/en | 合格 | F4 の文言は辞書の訳語（現行のキーを引き継ぐ。現行の直書きは D-007 で訳語にする。新しい文言は日英の案を出して Nao が承認）。リンク・フォーム・転送で言語を保つ（D-008）。店名・タグ名・紹介文は日本語のまま `lang="ja"`（Q-006）。Maps の文言の言語は、言語の切り替えで読み込み直してそろえる（R-07）。E2E で日本語と英語を確かめる |
| VI. Test Coverage | 合格 | ドメインロジック（検索のパラメータ・LIKE・URL・距離・近い10件・ボタンの URL・計測の URL・入口の 302）の単体テストと、D1 の結合テスト（一覧・詳細・お気に入り・マイページ）を、tasks で実装の前に置く。お気に入りは他人と未ログインで変わらないことを確かめる。US1〜US6 の主なシナリオごとに E2E（偽の Google と位置情報の差し替え）。偽の Google が staging と本番のビルドに無いことを、ビルドの出力の検査とそのテストで確かめる（R-15・R-19） |
| Technology & Platform | 合格（S-08 を 2026-12-07 に承認） | 構成は憲法のテーブルのまま。依存は足さない（R-20）。CPU・D1・Worker の大きさ・Google の SKU を見積もった（R-17・R-18）。Free の上限は、一覧で超えうるので S-08 で Nao に決めてもらう（おすすめは staging で測って本番の前に決める）。architecture.md の直すところを R-21 に書いた（同じ PR で v0.5 にする） |
| Workflow & Gates | 合格（関門1の前） | spec の `Input` に ROADMAP の ID がある。clarify は 2026-12-07 に2回（10問）で済んだ。関門1で、S-01〜S-09 の承認（2026-12-07 に受けた。全部おすすめ）、plan と tasks の独立したレビュー（plan は 2026-12-07 に受け、21 件を反映した）、analyze（CRITICAL・HIGH が無い）、チェックリスト（`checklists/review.md`）の印を受ける |

**Post-design re-check（Phase 1 の後）**: 合格。contracts と data-model で新しく決めたこと（経路と方法、入口の 0 番、文、loader の値、辞書のキー、設定、偽の Google の約束）は、上の I〜VI の根拠に含めた。違反は無い。

- S-04 の承認を受けて、spec の US2 の受け入れシナリオ 1 を「店名を押す（代替画像も）」に直した（2026-12-07）。spec の Edge Cases の「タグの誤った値は現行の振る舞いに合わせて plan で決める」は、S-09 の承認で決まる（現行を確かめられなかったので、推定と違いを S-09 に書いた）。
- spec が「plan で決める」とした項目の決定は、research.md の S と R にある（座標の受け渡し S-01、部品の中の店名 S-03、読み込み方 R-05〜R-07、Map ID の置き場 S-07、ボタンの URL R-08、Prisma S-05、お気に入りの応答 R-09、タグの誤った値と長い語 R-01・S-09、ハートの読み上げ S-06、JavaScript が無いとき R-03、テーブルを足さない data-model.md、時間切れ 10 秒 R-04、戻る・進む R-03・R-04、現行の形の URL R-13）。

## Selections for Gate 1

中身と比べた案は [research.md](research.md)。**2026-12-07 に Nao が全部おすすめどおりに承認した**。差分台帳（C-015・C-003・D-031・C-021）は v0.14 で直した。architecture.md 7 節は実装の PR で直す（R-21）。S-08 の決定は STATUS.md の決定の記録に書く。

| ID | 選択 | おすすめ |
| --- | --- | --- |
| S-01 | 現在地の座標の扱い（C-015） | **ブラウザの中で近い10件を選び、現在地をサーバーに送らない**。一覧の loader が、表示中の結果の有効な座標（番号・店名・座標だけ）を返す。`lat`・`lng` の付いた URL（現行の `/izakayas?lat=…&lng=…` など）は、**どのパスでも**（Firebase の中継を除く）入口で2つを外した同じ URL へ 302 で移し、ログの行を出さない。C-015 に書き足す |
| S-02 | 近い10件の後に、店名やタグの条件を変えたとき | **ふつうの一覧に戻る**（現行と同じ。新しいボタンも文言も要らない。条件を先に選んでから近い10件を押せば組み合わせになる）。近い10件は履歴を1つ足し、「戻る」で前の一覧に戻る。比べた案は「近い10件のまま選び直す」 |
| S-03 | 写真の部品の中の Google の表記の店名 | **出さない**（`gmp-place-name` を入れない。写真・評価・種類・価格帯・営業中かどうか・帰属は出す）。カードに店名が2つ並ばない。C-003 に書き足す。本物で出ないことは staging で確かめる |
| S-04 | 写真（部品）を押したときと、マイページのカード | **詳細に移らず、拡大もしない**（店名のリンクで移る。部品の中の帰属のリンクと入れ子にせず、帰属に重ねない）。代替の画像は現行どおり詳細へのリンク。**マイページのお気に入りも一覧と同じカード**にする（現行の「背景に写真、上に店名」は部品の上に文字を重ねるのでやめる）。「戻る」は現行どおり最後。C-003 に書き足し、spec の US2 の1を直す |
| S-05 | D1 の読み書きの道具 | **`env.DB` の文だけ（F3 と同じ）**。Prisma の client を Worker に入れない（約 1.2MB と wasm 約 3.3MB を足さない）。冷えた状態の CPU を増やさない |
| S-06 | ハートの読み上げ | **名前「お気に入り」（英語「Favorite」）と、押されているか（`aria-pressed`）を付ける**。差分台帳に D-031（現行のハートに名前が無い）を足す。文言はここで承認を受ける |
| S-07 | Maps の設定の置き場 | **`MAPS_BROWSER_KEY` は secret（既定どおり）、`MAPS_MAP_ID` は `wrangler.jsonc` の `vars`**（staging・本番。1つを両方に使ってよい。手元は `DEMO_MAP_ID`）。e2e は合成の値。キーはブラウザに渡るので、リファラーと API の種類で制限する。architecture.md 7 節の「日次クォータで守る」を、2026-11-14 の決定（日次の上限は設けない）に合わせて直す |
| S-08 | Workers Free の CPU の上限（10ms）と一覧 | **Free のまま、staging で測って決める**。一覧は冷えた isolate の最初の1回で上限を超えうる（Node で 22〜44ms）。loader の値を減らしたうえで、staging で「1102 のエラーが0件、CPU 時間の中央値 5ms 以下」なら合格。不合格なら、本番の前に「有料プランに入る」か「一覧の作りを変える」を Nao が決める。比べた案は「今、有料プランに入る」「一覧の作りを今変える」 |
| S-09 | URL の番号とタグの値の読み方 | **数字だけの形を読む**（`^[1-9][0-9]{0,8}$`）。`/izakayas/01`・`/izakayas/1-x` は 404、数でないタグの値は0件（条件を黙って広げない。空の値は除く）。現行の Rails は整数に直して店 1 を出す（推定）。サイトが作るリンクは全部数字だけの形なので、ふつうの利用者には違いが出ない。差分台帳に C-021 を足す。比べた案は「現行に合わせて先頭の数字を読む」 |

### Nao に知らせること（T7・憲法 IV）

- **Workers Free の上限**（S-08・R-17）
  - レビューの計り直し（Node 22・本番用の React、タグ 30・組 約 600・loader の値の書き出しを含む）: 暖まった状態で中央値 4〜6ms・遅い1割で最大 約 8.7ms、**冷えた最初の1回 22〜44ms**。初めの実験（描画だけ、タグ 20）の 1.5ms・10.5ms は低すぎた。
  - workerd では値がずれるが、**一覧は Free の 10ms を超えうる**（月 500 PV では isolate が冷えていることが多い）。超えた要求はエラー（1102）になりうる。
  - loader の値を減らす（タグの名前は1回だけ）。S-08 で、staging で測って本番の前に決めるか、今有料プランに入るかを決めてもらう（quickstart の 7 の 6 に合否の基準）。本番はまだ公開していないので、staging で不合格でも利用者には影響しない。
  - 詳細・マイページ・お気に入り・近い10件は、上限に当たりそうに無い。D1 の読み取りは、一覧1回で約 1,000 行（Free の1日 500 万行に対して余裕がある）。
- **費用**（R-18）: 月 500 PV で、Places UI Kit 約 2,650 件（無料枠 10,000）、Dynamic Maps 約 20〜40 件（無料枠 10,000）。$0 の見込み。日次の上限は設けない（2026-11-14 の決定）。
- **Nao の作業**
  - マージの後（staging の確認の前）: Google Cloud で Maps JavaScript API と Places UI Kit が有効か確かめる。T11 で Map ID を作り、値を教えてもらう（`env.staging.vars.MAPS_MAP_ID` に入れる小さな PR は Claude が作る）。staging の secret `MAPS_BROWSER_KEY` を入れ、そのキーに HTTP リファラー（staging のホストだけ）と API（Maps JavaScript API・Places UI Kit）の制限を付ける。staging の確認（quickstart の 7。CPU の合否を含む）。
  - 本番の前: T26 のときに、本番の `MAPS_BROWSER_KEY` と `MAPS_MAP_ID`。
- **実装の中で文案を出し、Nao が承認するもの**: 「Favorite not found」の日本語、位置情報が使えないときの日本語、位置情報を取得できないときの英語、代替の画像の説明（現行の alt「izakaya」）の日英。

## Project Structure

### Documentation (this feature)

```text
specs/004-izakaya/
├── spec.md
├── plan.md              # この文書
├── research.md          # 比較と決定（S-01〜S-09、R-01〜R-21）と実験の結果、レビューで直したこと
├── data-model.md        # 使うテーブル（足さない）、決まり、文、loader の値、辞書のキー、設定、ブラウザの状態、合成データ
├── quickstart.md        # 確かめ方（1〜6 はマージの前、7 はマージの後）
├── contracts/
│   ├── http.md          # 入口の 0 番、経路と方法、お気に入りの応答、一覧の中の移動
│   ├── screens.md       # 一覧・詳細・マイページの約束、ハート、近い10件、撮影
│   └── google.md        # 読み込み口、写真の部品、地図、位置情報、E2E の差し替え、ビルドの検査、設定
├── checklists/
│   ├── requirements.md  # spec の自己点検
│   └── review.md        # /speckit-checklist で作る（Nao が印を付ける）
├── screenshots/         # 関門2の画面の撮影（pnpm screenshots）
└── tasks.md             # /speckit-tasks で作る
```

### Source Code (repository root)

```text
app/
├── routes.ts                         # izakayas・izakayas/:id・favorites・favorites/:id を足す
├── routes/
│   ├── izakayas.tsx                  # 一覧（loader・shouldRevalidate・開閉・地図・近い10件・カード）
│   ├── izakaya.tsx                   # 詳細（loader・404・ボタン）
│   ├── favorites.tsx                 # 登録（画面の経路。loader は 404 を投げ、部品は null。action は POST）
│   ├── favorite.tsx                  # 解除（同じ形。action は POST・DELETE）
│   └── profile.tsx                   # loader にお気に入りと Maps の設定を足し、カードを出す。「戻る」を最後に移す
├── components/
│   ├── izakaya-card.tsx              # カード（見出し・写真・タグ・ハートの差し込み口）
│   ├── favorite-button.tsx           # ハート（フォームと useFetcher、aria-pressed）
│   ├── place-photo.tsx               # 写真の部品と代替の画像（遅延の作成）
│   ├── izakaya-map.tsx               # 地図とピン
│   ├── locale-link.tsx               # LocaleSwitcher: Maps を読み込んだページでは読み込み直す（R-07）。useHydrated を地図と近い10件のボタンに使う
│   └── analytics.tsx                 # page_location を FR-028 の3つのクエリに絞る（R-12）
├── i18n/ja.ts・en.ts                 # izakayas.*・profiles.show.favorite_izakaya・flash.messages の足し
└── lib/
    ├── izakaya-search.ts             # パラメータの読み取り、LIKE の語、一覧の URL の組み立て
    ├── izakaya-list.server.ts        # 一覧と詳細の batch()
    ├── favorites.server.ts           # 登録・解除・マイページの文
    ├── izakaya-links.ts              # 詳細のボタンの URL
    ├── nearby.ts                     # 距離と近い10件、地図のピンの値
    ├── analytics-location.ts         # 計測の URL の絞り込み
    └── google/
        ├── maps-loader.ts            # 読み込み口（ページで1回）
        ├── maps-loader.e2e.ts        # E2E のビルドだけの偽物（目印 E2E_FAKE_GOOGLE_MAPS）
        ├── maps-types.ts             # 使う所だけの型
        └── maps-config.server.ts     # MAPS_BROWSER_KEY・MAPS_MAP_ID の読み取り

workers/
├── handler.ts                        # 入口の 0 番（stripLocationParams）を足す
├── legacy-location.ts                # lat・lng を外す 302（どのパスでも。中継する /__/auth/ を除く。ログの行を出さない）
└── env.d.ts                          # MAPS_BROWSER_KEY の secret の型

wrangler.jsonc                        # 最上位の MAPS_MAP_ID（DEMO_MAP_ID）、e2e の MAPS_BROWSER_KEY・MAPS_MAP_ID（合成の値）。staging・本番の MAPS_MAP_ID はマージの後
vite.config.ts                        # E2E の alias に maps-loader を足す
scripts/
├── check-build-artifacts.ts          # E2E_FAKE_GOOGLE_MAPS の検査を足す
└── seed/synthetic.ts・seed-sql.ts   # 手元の D1 の分（SYNTHETIC_SEED_DATASET）に店とお気に入りを足す。F2 の SYNTHETIC_DATASET は変えない（R-16）

test/                                 # 単体（izakaya-search・nearby・izakaya-links・analytics-location・legacy-location・経路）
test/db/                              # 結合（izakaya-list・izakaya-detail・favorites・profile-favorites）
test/node/wrangler-config.test.ts     # e2e の Maps の合成の値
e2e/                                  # izakayas・izakaya-detail・favorites・nearby・map、profile・screenshots に足す
docs/architecture.md                  # v0.5（R-21）
docs/deviations.md                    # C-015・C-003・D-031・C-021（関門1の承認の後）
```

**Structure Decision**: F1〜F3 と同じ1つのプロジェクト（React Router のフレームワークモード、`app/` と `workers/`）。F4 の経路は `app/routes/` に、ドメインロジックは `app/lib/` の純粋な関数（Worker とブラウザの両方で使えるもの）と `*.server.ts`（D1）に分ける。Google の読み込みは `app/lib/google/` の1か所にまとめ、E2E のビルドで差し替える。

### CI に足すもの

- 足すジョブは無い。`check` の `check-build-artifacts.ts` と、`e2e` の `--expect-present` が、偽の Google の目印も確かめるようになる（R-15）。
- `e2e` のジョブは、`pnpm db:reset` の合成データ（F4 で足した店とお気に入り）を使う。

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

違反は無い。憲法の SHOULD（フレームワークにある機能で足りるものに、自前の層を足さない）と照らして、注記しておくもの:

| 項目 | なぜ要るか | より簡単な案を採らない理由 |
| --- | --- | --- |
| 一覧・お気に入りで Prisma を使わず `env.DB` の文を書く（S-05） | Worker を小さく保ち、冷えた状態の CPU を増やさない（Free の 10ms）。4つの読み取りを1回の往復にする。お気に入りの登録を1つの `batch()` にする | Prisma の client は Worker を約 1.4MB（gzip）と wasm 約 3.3MB にする（F3 の実験）。`contains` はワイルドカードを逃がさないので、店名検索は結局 SQL の断片が要る |
| Maps の読み込み口と型を自前で持つ（R-07） | ページで1回だけ読み込み、E2E のビルドで差し替える口を1か所にする | `@googlemaps/js-api-loader` と `@types/google.maps` を足すと、依存が2つ増える。使うのは `importLibrary`・`Map`・`AdvancedMarkerElement` と写真の要素だけ |
| 入口の 0 番（`lat`・`lng` を外す。R-13） | Workers Logs は `console.log` の行に要求の URL をクエリごと付ける（architecture.md 8 節）ので、座標を含む要求で行を出さないため。どのパスでも当てる（経路の照合が末尾の `/` を許し、404 の画面もログの行を出すため） | React Router の loader で無視するだけでは、要求のログの行に URL が付いて残る。`/izakayas` だけに絞ると、`/izakayas/?lat=…` などが抜ける |
| お気に入りの口を、何も描かない画面の経路にする（R-09） | GET・HEAD を F1 の 404 のエラーページにするため（契約 C-013） | action だけの経路（リソースの経路）は、GET に React Router が 400 の JSON を返し、投げた 404 も本文の無い 404 になる |
| 近い10件の印を `history.state` に置き、その移動で loader を呼ばない（R-04） | 「戻る」で近い10件の前に戻る（現行もページを移った）。座標は URL と保存に置かない。`defaultShouldRevalidate: false` で root と一覧の loader を呼ばず、要求も CPU も増やさない | 履歴を足さないと、「戻る」で一覧から出てしまう。座標を URL に置くと C-015 に合わない。既定のままでは、同じ URL への移動で root の loader も呼び直す |
