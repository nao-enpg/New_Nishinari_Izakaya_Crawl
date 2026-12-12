# Implementation Plan: 旅程表（F5）

**Branch**: `feat/f5-plans` | **Date**: 2026-12-08 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/005-plans/spec.md`（Parent roadmap: ROADMAP.md → entry F5）

**Note**: This template is filled in by the `/speckit-plan` command; its definition describes the execution workflow.

## Summary

店を並べた旅程表を作り、公開して共有する。旅程表の一覧・作成・詳細・編集・削除・公開設定・X での共有、居酒屋一覧のカードからの店の追加、旅程表の中の店を外す・並べ替える（ドラッグと「上へ」「下へ」）、旅程表のカードの写真、マイページの旅程表一覧を作る。

作り方の要点:

- **経路**（R-01、contracts/http.md）: 現行の URL と方法（R10〜R19）を保つ。`/izakaya_plans` の3つの口は、F4 の `/favorites` と同じ「画面の経路」（GET は 404 のエラーページ）。
- **D1**（R-02〜R-04）: テーブルも列も足さない（マイグレーションなし）。要求の中では Prisma を使わず `env.DB` の文だけ。書く処理はどれも1つの文か、F2 の `deletePlan` の1つの `batch()`。どの文にも持ち主の条件を持たせ、先に読んで確かめる形にしない。
- **並べ替え**（S-06・R-05・R-06）: URL は現行のまま。本文は新しい順の全部（旅程表の店の番号の並び）。サーバーは1つの `UPDATE` で、持ち主で番号の組がちょうど同じときだけ位置を 0 からの連番に書き換える（合わなければ 409）。ブラウザは楽観的に並べ替え、要求を1つずつ送り、失敗したら元の順に戻して知らせる。通信の失敗とサーバーの失敗がエラーページにならないよう、並べ替えの経路の `clientAction` で包む（R-05）。
- **ドラッグ＆ドロップ**（S-01）: T14 で選んだ dnd-kit。カード全体をマウスとタッチでつかむ（現行と同じ）。キーボードでのドラッグは付けず、キーボードと読み上げは「上へ」「下へ」（S-02・D-032）。
- **削除の確認**（S-03）: ブラウザ標準の確認（現行どおり）。削除のボタンは画面が動き出すまで押せない。
- **写真**（S-09）: F4 の写真の部品と代替の画像。旅程表のカードは並べた順で載せている店の1件目。部品の上に文字を重ねない（現行の「背景に写真」はやめる）。載せていない店は「今は見られない店」の印と代替の画像（C-012・C-019）。
- **ログイン**（S-04）: 「旅程表を作成(Googleログイン)」は F3 のヘッダーのボタンと同じ流れで、ログインの後は作成の画面へ。
- **Free プランと費用**（S-08・R-12・R-13）: 2026-12-11 の計り直しで止める基準を超え、2026-12-12 に一覧の上に共有のプルダウンを1つ置く形に替えた（C-024。各カードは「追加」だけ）。以下は関門1の時点の見積もり。ログイン中で旅程表のある人の居酒屋一覧が F4 より重くなり、旅程表の数に比例して増える（3 件で +1〜2ms、10 件で +2〜4ms の見込み。遅い1割は 10 件で 10ms を超えうる）。マージの前に計り、基準を超えたら止めて Nao に相談する。マージの後に F4 の S-08 と同じ基準で staging でも測る。Google は月 500 PV で無料枠の内（UI Kit 約 3,400 件）。

技術の比較と決定は [research.md](research.md)。**関門1の選択 S-01〜S-10** は、下の「Selections for Gate 1」。

## Technical Context

**Language/Version**: TypeScript 6.0（`package.json` で固定）。実行は workerd（Worker）とブラウザ。CI の検査の道具は Node 26（クラウドのセッションは Node 22）

**Primary Dependencies**

- React Router 8.5（loader・action・`useFetcher`・`shouldRevalidate`・`Form`）
- **@dnd-kit/core 6.3.1・@dnd-kit/sortable 10.0.0・@dnd-kit/utilities 3.2.2**（F5 で足す。完全固定。T14 で実機の確認済み。R-15）
- lucide-react（矢印・印のアイコン。既にある）
- Places UI Kit（F4 の `PlacePhoto`。npm の依存は足さない）
- Prisma 7.10.1（スキーマとマイグレーションの生成だけ。F5 はマイグレーションを足さない）

**Storage**: D1（`--location apac`）。テーブルと列は変えない（[data-model.md](data-model.md)）。ブラウザの保存は使わない

**Testing**

- Vitest 5.1 と `@cloudflare/vitest-plugin`（workerd のローカルの D1。D1 をモックにしない）
- Playwright（E2E のビルドで、偽の Google、テスト用ログイン、要求の失敗の再現）

**Target Platform**: Cloudflare Workers（Free。CPU 10ms／要求）。スマホ（iPhone の Safari、Android の Chrome）とパソコンのブラウザ

**Project Type**: Web アプリ（SSR の1つのプロジェクト）

**Performance Goals**

- 旅程表一覧・詳細・マイページ: CPU 1〜2ms、D1 への往復1回。
- 作成・更新・追加・外す・並べ替え・削除: CPU 1ms 未満、文1つ（削除は `batch()` 1つ）。
- 居酒屋一覧（ログイン中・旅程表あり）: 関門1の時点の見込みは、旅程表 3 件で F4 + 1〜2ms、10 件で F4 + 2〜4ms（暖まった状態）。2026-12-11 に計ると基準を超え、共有のプルダウンに替えた（C-024。試作では旅程表の数によらず workerd で F4 + 0.8〜1.0ms の見込み。research.md の R-12）。マージの前の基準は、10 件・名前 50 文字で F4 + 2ms 以内、遅い1割 10ms 以内（S-08）。staging の合否は F4 の S-08 と同じ（1102 が0件、中央値 5ms 以下）。
- 写真の部品は画面に入ったときだけ作る。

**Constraints**

- Prisma の `$transaction`・ネストした書き込みを使わない。`CASCADE` を使わない。テーブルの作り直しをしない（マイグレーションが無い）。
- 行を変える・消す文には、子の文にも持ち主の条件。新しい行の持ち主はログイン中のユーザー。許可した項目だけを読む。
- Google の値を保存もキャッシュもしない。載せていない店の place_id をブラウザに渡さない。
- ログに項目を足さない。旅程表名・説明・X の投稿の本文をログに出さない。
- 偽の Google とテスト用ログインを、staging と本番のビルドに入れない。

**Scale/Scope**

- 旧データの旅程表 6 件（名前の無いもの 2 件、店の無いもの 1 件）、旅程表の店は数十件。ユーザーは旧 18 人と新しい人。月 500 PV の見込み。
- 画面は、旅程表一覧・作成・詳細・編集と、居酒屋一覧の差し込み口・マイページの旅程表。口は `/plans`・`/plans/:id`・`/izakaya_plans` の3つの形。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
| --- | --- | --- |
| I. Legacy Parity | 合格 | spec の Legacy Coverage で、F5 の台帳の項目と差分（D-001・D-002・D-004・D-005・D-007・D-008・D-014〜D-018・D-032・C-003・C-011・C-012・C-019・Q-004・Q-006・Q-010）を要件に対応させた。現行の URL・方法・フォームの名前（`plan[name]`・`izakaya_plan[plan_id]` など）・訳語のキーと文言・移り先と知らせの種類を引き継ぐ（contracts/http.md、data-model.md の 5）。現行と変わるところは、関門1で承認を受けてから差分台帳に書く（S ごとの台帳の ID は「Selections for Gate 1」。新しい C-022〈削除と外すに JavaScript が要る〉・C-023〈並べ替えの本文と応答〉、既にある C-003・C-021・Q-005 への書き足し） |
| II. Data Integrity on D1 | 合格 | テーブルと列を変えない。追加・外す・並べ替え・更新は1つの文（D1 の文は途中で止まらない）、削除は `deletePlan` の1つの `batch()`（子 → 親、両方に持ち主の条件）。並べ替えは件数と組を同じ文の条件で確かめ、同時の操作でも店が消えたり重なったりしない（R-04。SQLite で試した）。`$transaction`・ネストした書き込み・`CASCADE` は使わない。日時は `toDbDateTime`、行を変える文は `updated_at` を今にする。巻き戻しのテスト（削除の `batch()`、並べ替えの文の失敗）を tasks に置く |
| III. Security & Privacy | 合格 | 変える・消す文は、どれも文の中に持ち主の条件を持つ（R-03）。本人以外は 404（追加は同じ失敗の応答）で、他人の旅程表があることを明かさない（S-05）。新しい行の持ち主はログイン中のユーザー。読む項目は許可したものだけ（フォームの3つ、追加の2つ、並べ替えの `order`、`locale`）。本文の大きさに上限。番号は数字だけの形（S-10）。CSRF は F3 の入口の確かめ。ログに項目を足さない（FR-030）。載せていない店の place_id と他人の `user_id` をブラウザに渡さない。撮影とテストは合成データだけ |
| IV. Google Terms & External APIs | 合格 | 写真は F4 の部品が表示のたびに取る（保存・キャッシュしない）。帰属を隠さず、部品の上に重ねない（S-09）。部品は画面に入ったときだけ作る（費用は R-13。月 500 PV で $0）。X はブラウザが直接開き、サーバーは通信しない（R-10） |
| V. Bilingual ja/en | 合格 | 現行の訳語のキーを引き継ぐ。現行の直書き（3つの知らせ・og:title）は訳語にする（D-007）。英語の訳の無いもの（`plans.index.confirm_delete`）は D-005 のとおり。新しい文言は日英の案を出して Nao が承認（R-14）。リンク・フォーム・転送・X の URL で言語を保つ（FR-026）。店名は `lang="ja"`。E2E で日本語と英語を確かめる |
| VI. Test Coverage | 合格 | ドメインロジック（検証・名前の表示・番号と並べ替えの本文の読み方・上へ下へ・X の URL）の単体テストと、D1 の結合テスト（文ごと。カードの写真の店、他人と未ログインで1行も変わらないこと、巻き戻し）を、tasks で実装の前に置く。US1〜US6 の主なシナリオごとに E2E（並べ替えはマウスと「上へ」「下へ」とキーボード、保存の失敗の再現）。偽の Google とテスト用ログインが staging と本番のビルドに無いことを、ビルドの出力の検査で確かめる |
| Technology & Platform | 合格（S-08 の承認を受ける） | 構成は憲法のテーブルのまま。依存は dnd-kit の3つだけを足す（R-15。理由と比べた案を書いた）。CPU・D1・Google の SKU を見積もった（R-12・R-13）。Free の上限は、ログイン中で旅程表のある人の居酒屋一覧で F4 より重くなるので、S-08 で Nao に知らせる。architecture.md の直すところ（4 節の R10〜R19 の中身、2 節の `app/lib/plans`）は実装の PR で直す |
| Workflow & Gates | 合格（関門1の前） | spec の `Input` に ROADMAP の ID がある。clarify は 2026-12-08 に2回（7問）で済んだ。T14 は 2026-12-08 に済んだ（dnd-kit）。関門1で、S-01〜S-10 の承認、plan と tasks の独立したレビュー、analyze（CRITICAL・HIGH が無い）、チェックリスト（`checklists/review.md`）の印を受ける |

**Post-design re-check（Phase 1 の後）**: 合格。contracts と data-model で新しく決めたこと（経路と方法、応答の形、文、loader の値、辞書のキー、ブラウザの状態、合成データ）は、上の I〜VI の根拠に含めた。違反は無い。

- spec が「plan で決める」とした項目の決定は、research.md にある（ライブラリと使い方 S-01・R-15、戻り先 S-04、削除の確認と JavaScript が無いとき S-03・R-07、番号の読み方 S-10、本人以外の応答 S-05、並べ替えの要求の形 S-06・R-05、非公開の知らせの種類 S-07、カードの作り S-09、Prisma を使うか R-02、テーブルを足すか R-02、「上へ」「下へ」の見た目 S-02）。
- spec の見積もりの項目（CPU・SKU）は R-12・R-13。

## Selections for Gate 1

中身と比べた案は [research.md](research.md)。承認を受けたら、下の「台帳」の列のとおり差分台帳を直し、spec の Assumptions の該当箇所に決定を写す。

**2026-12-08、Nao が S-01〜S-10 を全部おすすめどおり承認した**。差分台帳 v0.16 と spec の Assumptions・対応表に写した（下書きの PR の関門1で、ほかの関門の項目と一緒に確かめる）。

| ID | 選択 | おすすめ | 台帳 |
| --- | --- | --- | --- |
| S-01 | ドラッグのつかみ方と、キーボードでのドラッグ | **カード全体を、マウスとタッチ（250ms の長押し）でつかむ**（現行と同じ。説明の文「カードを長押しして…」と合う）。**キーボードでのドラッグは付けない**（カードをボタンにすると中のリンクとボタンが入れ子になるため）。キーボードと読み上げは「上へ」「下へ」で並べ替える | D-032（承認済み。キーボードのドラッグを付けないことを書き足す） |
| S-02 | 「上へ」「下へ」の見た目と動き | **矢印のアイコンと文字のボタン**を、店のカードの下の操作の列（「詳細」「削除」と同じ列）に置く。先頭の「上へ」と最後の「下へ」は、出したまま押せない形。押した後もフォーカスはそのボタンに残し、「店名を n 番目に動かしました」を読み上げで知らせる。読み上げの名前は「上へ 店名 n 番目」（同じ店が2回入っても分かる） | D-032（承認済み） |
| S-03 | 削除の確認の出し方と、JavaScript が無いとき | **ブラウザ標準の確認**（現行どおり。訳語で出す）。削除のボタンは画面が動き出すまで押せない（JavaScript が無いと消せない。確認を経ずに消さない） | **新しい C-022**（削除と店を外すに JavaScript が要る。現行は推定） |
| S-04 | 「旅程表を作成(Googleログイン)」の後の戻り先 | **作成の画面**（もう一度「旅程表を作成」を押させない） | C-001・Q-005 の行に F5 の分（ログインの後は作成の画面）を書き足す |
| S-05 | 本人以外の応答（D-002） | 編集・更新・削除・店を外すは **404**、追加は**失敗の知らせ**（旅程表を選んでいないときと同じ）、並べ替えは **404 の JSON**（画面は元の順に戻して知らせ）。他人の旅程表があることを明かさない | D-001・D-002（承認済み） |
| S-06 | 並べ替えの要求の形 | **URL は現行のまま、本文は新しい順の全部**（旅程表の店の番号の並び）。サーバーは1つの文で、組がちょうど同じときだけ書き換える（合わなければ 409 で、画面は元に戻して知らせ、値を読み直す）。画面の順と保存された順が必ず一致する | **新しい C-023**（並べ替えの本文 `row_order_position` → `order`、応答 200 の本文なし → JSON と 400・401・404・409・500） |
| S-07 | 非公開の旅程表を開いたときの知らせの種類 | **注意（alert）** | D-004 に種類（alert）を書き足す |
| S-08 | 居酒屋一覧のプルダウンと Workers Free の CPU | **2026-12-12 に C の変形に替えた**（2026-12-11 の計り直しで止める基準を超えたため。一覧の上に共有のプルダウンを1つ、各カードは「追加」だけ。C-024。research.md の S-08・R-12）。関門1の時点の決定: **現行どおり各カードに描く**（ログイン中で旅程表のあるときだけ。ログインしていない人には増えない）。重さは旅程表の数に比例する。**マージの前に**旅程表 3・10・30 件で計り、10 件で F4 + 2ms か遅い1割 10ms を超えたら止めて相談。マージの後も F4 の S-08 と同じ基準で staging で測り、不合格なら本番の前に決める | 無し（現行どおり）。B・C なら新しい ID → **C-024**（2026-12-12） |
| S-09 | カードの作り | **旅程表のカード**: 見出しに旅程表名（リンクにしない）、写真（部品。リンクにしない）、「見る」と、旅程表一覧では持ち主の「編集」「削除」（マイページは「見る」だけ）。**店のカード**: 見出しに店名（店の詳細へのリンク）、写真、「詳細」と持ち主の「削除」「上へ」「下へ」。現行の「背景に写真、上に名前」はやめる（部品の上に文字を重ねない）。差分台帳の C-003 に F5 の分を書き足す | C-003 に F5 の分を書き足す |
| S-10 | URL と要求の番号の読み方 | **数字だけの形を読む**（F4 の C-021 を F5 の番号に広げる。`/plans/1-x` は 404）。差分台帳の C-021 に書き足す | C-021 に F5 の分を書き足す |

### Nao に知らせること（T7・憲法 IV）

- **Workers Free の上限**（S-08・R-12）: **2026-12-11 に計って止める基準を超え、2026-12-12 に Nao が一覧の作りを変えると決めた（C の変形。C-024）。有料プランには最終的に入る（時期は Nao）**。以下は関門1の時点の見積もり。ログイン中で旅程表のある人の居酒屋一覧は、各カードにプルダウンが付く分、F4 の一覧より重くなり、**旅程表の数に比例して増える**（3 件で +1〜2ms、10 件で +2〜4ms の見込み。F4 の一覧の遅い1割は 8.7ms なので、10 件では 10ms を超えうる）。ログインしていない人とクローラーには増えない。マージの前に計り、基準を超えたら実装を止めて相談する（「有料プランに入る」か「一覧の作りを変える」）。マージの後に、F4 の staging の測定（Phase 10。まだ）と一緒に測る。ほかの F5 の画面は上限に当たりそうに無い。
- **費用**（R-13）: 月 500 PV で Places UI Kit が約 775 件増え、F4 と合わせて約 3,425 件（無料枠 10,000）。$0 の見込み。
- **依存を足す**（R-15）: `@dnd-kit/core` 6.3.1・`@dnd-kit/sortable` 10.0.0・`@dnd-kit/utilities` 3.2.2。
- **計測**（R-10。推測）: GA4 の拡張計測の「離脱クリック」が有効なら、「Xに投稿」を押したときに、公開中の旅程表名を含む URL が GA4 に送られる。個人の値は入らないのでそのままにする案。止めたいときは GA4 の管理画面で離脱クリックを切る。
- **Nao の作業**: マージの後に staging で、実機の並べ替え・X の投稿の画面・CPU の測定（quickstart の 7）。新しい設定や secret は無い。
- **実装の中で文案を出し、Nao が承認するもの**: 3つの知らせの英語（D-007）、並べ替えの説明の英語（Q-010）、検証の失敗の知らせと決まりの説明（D-015）、「名前なし」、「今は見られない店」、「上へ」「下へ」、位置（「n 番目」）、動かした知らせ、並べ替えの失敗の知らせ（D-018）。

## Project Structure

### Documentation (this feature)

```text
specs/005-plans/
├── spec.md
├── plan.md              # この文書
├── research.md          # 比較と決定（S-01〜S-10、R-01〜R-16）と見積もり、レビューで直したこと
├── data-model.md        # 使うテーブル（足さない）、決まり、文、loader の値、辞書のキー、ブラウザの状態、合成データ
├── quickstart.md        # 確かめ方（1〜6 はマージの前、7 はマージの後）
├── contracts/
│   ├── http.md          # 経路と方法、作成・更新・削除・追加・外す・並べ替えの応答
│   └── screens.md       # 一覧・作成・編集・詳細・居酒屋一覧の差し込み口・マイページの約束、並べ替え、撮影
├── checklists/
│   ├── requirements.md  # spec の自己点検
│   └── review.md        # /speckit-checklist で作る（Nao が印を付ける）
├── screenshots/         # 関門2の画面の撮影（pnpm screenshots）
└── tasks.md             # /speckit-tasks で作る
```

### Source Code (repository root)

```text
app/
├── routes.ts                         # plans・plans/new・plans/:id・plans/:id/edit・izakaya_plans・izakaya_plans/:id・izakaya_plans/:id/reorder を足す
├── routes/
│   ├── plans.tsx                     # 一覧（loader）と作成（action。POST）。作成の検証の失敗のときはフォームを描く（R-01）
│   ├── plan-new.tsx                  # 作成の画面（要ログイン）
│   ├── plan.tsx                      # 詳細（loader。非公開の転送）と更新・削除（action）。更新の検証の失敗のときは編集のフォームを描く。shouldRevalidate（R-06）
│   ├── plan-edit.tsx                 # 編集の画面（持ち主だけ）
│   ├── izakaya-plans.tsx             # 追加（画面の経路。loader は 404、action は POST）
│   ├── izakaya-plan.tsx              # 外す（画面の経路。action は DELETE だけ）
│   ├── izakaya-plan-reorder.tsx      # 並べ替え（画面の経路。action は PATCH。JSON の応答。clientAction で通信とサーバーの失敗を包む。R-05）
│   ├── izakayas.tsx                  # loader に自分の旅程表を足し、カードの差し込み口に追加のフォーム
│   └── profile.tsx                   # loader に自分の旅程表を足し、カードを出す
├── root.tsx                          # shouldRevalidate に並べ替えの条件を足す（R-06）
├── components/
│   ├── izakaya-card.tsx              # 差し込み口に見出しの id を渡す（追加のフォームの読み上げの名前。contracts/screens.md）
│   ├── place-photo.tsx               # place_id が無いときは部品を作らずに代替の画像（リンクにしない）
│   ├── plan-card.tsx                 # 旅程表のカード（一覧とマイページ。マイページは「見る」だけ）
│   ├── plan-form.tsx                 # 作成と編集のフォーム（検証の失敗の表示）
│   ├── plan-item-list.tsx            # 詳細の店のカードの並び（dnd-kit、「上へ」「下へ」、保存の状態）
│   ├── plan-item-card.tsx            # 詳細の店のカード（載せていない店の印）
│   ├── add-to-plan-form.tsx          # 居酒屋一覧の上のプルダウン（共有のフォーム）と、カードの「追加」（C-024）
│   ├── delete-button.tsx             # 確認つきの削除のボタン（画面が動き出すまで disabled）
│   └── login-button.tsx              # 戻り先を渡せる「ログインを始める」リンク（旅程表を作成(Googleログイン)）を足す
├── i18n/ja.ts・en.ts                 # plans.*・activerecord.attributes.plan.*・izakayas.index.select_plan・add_izakaya・profiles.show.plan_list・flash.messages の足し（画面の訳語は使う Phase で足す）
├── i18n/fill.ts                      # 訳語の差し込み口（{n}・{name}）を埋める fillMessage（辞書は文字列のまま）
└── lib/
    ├── plans/rules.ts                # 検証・名前の表示・並べ替えの本文・上へ下へ・X の URL（純粋な関数）
    ├── plans.server.ts               # 文（一覧・詳細・作成・更新・追加・外す・並べ替え・マイページ・居酒屋一覧のプルダウン）
    ├── plans-request.server.ts       # 本文の読み取り（大きさの上限、許可した項目だけ）
    ├── plan-deletion.server.ts       # F2 のまま（deletePlan）
    ├── favorites.server.ts           # マイページのお気に入りの文を、旅程表の文と1つの batch() にできる形にする（R-11）
    └── izakaya-list.server.ts        # batch() に自分の旅程表の1文を足す

scripts/seed/synthetic.ts             # SYNTHETIC_SEED_DATASET に旅程表を足す（data-model.md の 7。F2 の SYNTHETIC_DATASET は変えない）
test/                                 # 単体（plans/rules、経路の方法）
test/db/                              # 結合（plans の文ごと、他人と未ログイン、巻き戻し）
e2e/                                  # plans・plan-add・plan-reorder・plan-edit・plan-share・plan-journey・plans-csrf・plans-bundle を足し、errors・profile・contrast・screenshots に足す（tasks.md）
docs/architecture.md                  # 2 節・4 節（R10〜R19 の中身）・14 節（旅程表の書く文）
docs/deviations.md                    # C-022・C-023 を足し、C-001・C-003・C-021・D-004・D-032・Q-005 に書き足した（v0.16。2026-12-08 の S-01〜S-10 の承認の後）。C-024 を足した（v0.17。2026-12-12）
package.json・pnpm-lock.yaml          # dnd-kit の3つ
```

**Structure Decision**: F1〜F4 と同じ1つのプロジェクト（React Router のフレームワークモード、`app/` と `workers/`）。経路は `app/routes/` に、ドメインロジックは `app/lib/plans/` の純粋な関数（Worker とブラウザの両方で使う）と `*.server.ts`（D1）に分ける。dnd-kit は `plan-item-list.tsx` からだけ読み込む。Worker の入口（`workers/`）は変えない。

### CI に足すもの

- 足すジョブは無い。`check` と `e2e` が F5 のテストを流す。`e2e` は `pnpm db:reset` の合成データ（F5 で足した旅程表）を使う。

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

違反は無い。憲法の SHOULD（フレームワークにある機能で足りるものに、自前の層を足さない）と照らして、注記しておくもの:

| 項目 | なぜ要るか | より簡単な案を採らない理由 |
| --- | --- | --- |
| 要求の中で Prisma を使わず `env.DB` の文を書く（R-02） | Worker を小さく保ち、冷えた状態の CPU を増やさない（Free の 10ms）。持ち主の条件と件数の確かめを1つの文に入れる | Prisma の client は Worker を約 1.4MB（gzip）と wasm 約 3.3MB にする（F3 の実験）。`$transaction` は D1 で原子的でない |
| 並べ替えを `json_each` を使う1つの `UPDATE` にする（S-06・R-04） | 件数と組の確かめと書き換えを1つの文にし、同時の操作でも途中で止まらない | 「読んで確かめてから batch() で書く」形は、読んだ後に別のタブの変更が入りうる。1行ずつの `UPDATE` を batch() にすると、組の確かめを各文に入れる必要があり、文が件数の分だけ増える |
| `/izakaya_plans` の口を、何も描かない画面の経路にする（R-01） | GET・HEAD を F1 の 404 のエラーページにするため（F4 の `/favorites` と同じ） | action だけの経路は、GET に React Router が 400 の JSON を返す |
| 並べ替えの経路に `clientAction` を置き、`serverAction()` を包む（R-05） | 通信の失敗と投げた失敗を、画面のエラーページでなく失敗の知らせにするため（FR-016・SC-003） | `useFetcher` だけでは、通信の失敗と `X-Remix-Response` の無い 4xx・5xx が、詳細の画面をエラーページに替える（React Router 8.5.3 で確かめた） |
| 並べ替えの未ログインを 401 の JSON にする（R-05） | 画面の中の要求で、ページを移さず元の順に戻して知らせるため（US3 の 2） | `requireUser` の 302 は、`useFetcher` がページごとログインの画面へ移してしまう |
