# Implementation Plan: 居酒屋一覧の段階表示（F8）

**Branch**: `feat/f8-izakaya-list-more` | **Date**: 2026-12-12 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/008-izakaya-list-more/spec.md`（Parent roadmap: ROADMAP.md → entry F8。Issue #30）

**Note**: This template is filled in by the `/speckit-plan` command; its definition describes the execution workflow.

## Summary

居酒屋一覧（`/izakayas`）のカードを最初は10件だけ出し、「次の10件を表示」（残りが10件未満なら「残りの◯件を表示」）で10件ずつ足す。出している件数は URL の `shown` に持ち、読み直し・「戻る」・言語の切り替えで件数を戻す。検索・タグ・解除では10件に戻す。地図のピンは条件に合う全店、近い10件は今のまま。押しても page_view を送らず、canonical と og:url に `shown` を入れない（C-025。Nao が 2026-12-12 に承認）。

作り方の要点:

- **データ**（R-02）: loader と D1 の文は変えない（条件に合う全店を返す）。`shown` は画面の部品が URL から読み、カードにする店を `shops.slice(0, shown)` で切る。地図のピンは全店から作る。
- **押したときの移り方**（S-01）: ボタンは、今の URL の `shown` だけを置き換えて `#izakaya-<番号>` を付けたリンク。JavaScript が動いていれば、`#` を除いた URL へ `navigate`（`replace`・`preventScrollReset`・`defaultShouldRevalidate: false`）。最後の指定で、一覧と root のどちらの loader も呼ばない（F4 の近い10件と同じやり方。Issue #30 は一覧の `shouldRevalidate` だけを書いていたが、それでは root の loader が呼ばれることが分かった）。押した後は、足した最初の店の見出しのリンクにフォーカスし、件数の文（`role="status"`）が読み上げられる。
- **計測と head**（R-06・R-07）: page_view は「計測に送る URL（許可したクエリだけ）」が変わったときだけ送る（サイトのどの画面も）。canonical と og:url から `shown` を除く。
- **テスト**（S-02・R-10）: 合成データの載せている店を 15 → 25 店にし、「次の10件」→「残りの5件」→ ボタンが消える、を E2E で確かめる。全店が1ページに出ることを前提にした E2E を直す。
- **Free プランと費用**（R-08・R-09）: サーバーの描画のカードが減るので CPU は下がる見込み。押してもサーバーへの要求は出ない。Google の写真の部品は1回の表示で最大10件（押すごとに +10）で、F4 の見積もりより増えない。

技術の比較と決定は [research.md](research.md)。**関門1の選択 S-01〜S-03** は、下の「Selections for Gate 1」。

## Technical Context

**Language/Version**: TypeScript 6.0（`package.json` で固定）。実行は workerd（Worker）とブラウザ。CI の検査の道具は Node 26（クラウドのセッションも Node 26）

**Primary Dependencies**

- React Router 8.5（`useLocation`・`useNavigate` の `defaultShouldRevalidate`・root の `<ScrollRestoration />`）
- shadcn/ui の `Button`（既にある。`asChild` で `<a>` にする）
- Places UI Kit（F4 の `PlacePhoto`。変えない）
- **依存は足さない**

**Storage**: D1。テーブル・列・文を変えない（マイグレーションなし）。ブラウザの保存は使わない（件数は URL だけ）

**Testing**

- Vitest 5.1 と `@cloudflare/vitest-plugin`（純粋な関数と経路の関数。D1 の文は変えないので結合テストは足さない）
- Playwright（E2E のビルドで、偽の Google の写真の部品と地図、GA4 の送信の数え方は F1・F4 のまま）

**Target Platform**: Cloudflare Workers（Free。CPU 10ms／要求）。スマホ（iPhone の Safari、Android の Chrome）とパソコンのブラウザ

**Project Type**: Web アプリ（SSR の1つのプロジェクト）

**Performance Goals**

- 一覧の SSR: F4 の一覧（全店のカード）より CPU が下がる（カードは最大で `shown` 件）。loader・D1 の往復は変わらない。
- 押下: サーバーへの要求 0、page_view 0。足すカードは10件まで。
- 写真の部品: 画面に入ったカードだけ（F4 のまま）。1回の表示で最大 `shown` 件。

**Constraints**

- `shown` は計測に送らない（許可リストに足さない）。canonical・og:url に入れない。
- ほかのクエリ（検索・タグ・言語）の文字と順を変えない。`izakayasHref` は `shown` を付けない。
- 押したときに、前に出していたカードと写真の部品を作り直さない（`key` は店の番号のまま）。
- JavaScript が無くても、リンクとして動く（`shown` の付いた URL の画面を、足した最初の店の位置で開く）。
- 合成データの F2 の部分（`SYNTHETIC_DATASET`・`SYNTHETIC_IZAKAYA_EXTRAS`）は変えない。
- 撮影とテストは合成データだけ。

**Scale/Scope**

- staging の載せている店は 155 店。一覧は最初10件、押すごとに +10（全部で最大 15 回）。
- 変える画面は居酒屋一覧だけ。計測（page_view を送る時）と head（canonical）はサイト全体。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
| --- | --- | --- |
| I. Legacy Parity | 合格 | 現行の一覧は全店を1ページに出す（routes.md「`/izakayas` の検索仕様」の「ページ分けはない」）。変えるのは C-025（2026-12-12、Nao が Issue #30 で承認）に書いた範囲だけ。現行の URL（`q[name_cont]`・`q[tags_id_all][]`・`locale`）の読み方と、検索・タグ・解除のリンクを変えない。spec の Legacy Coverage で台帳の項目と差分を要件に対応させた |
| II. Data Integrity on D1 | 合格 | テーブル・列・文を変えない。書く処理は無い |
| III. Security & Privacy | 合格 | 新しく読む値は `shown` だけで、F4 の `parseId` と同じ数字だけの形で読む（R-01）。`shown` は計測に送らない。ログに項目を足さない。撮影とテストは合成データだけ |
| IV. Google Terms & External APIs | 合格 | 写真は F4 の部品のまま（保存・キャッシュしない。画面に入ったときに作る）。部品の数は1回の表示で最大 `shown` 件で、F4 の見積もりより増えない（R-09）。地図は変えない |
| V. Bilingual ja/en | 合格 | 新しい文言（ボタン2つと件数の文）は日英を Nao が承認済み（Clarifications の6）。辞書のキーを足し、差し込みは F5 の `fillMessage`。言語の切り替えで `shown` を残す（今の `LocaleSwitcher` のまま） |
| VI. Test Coverage | 合格 | `shown` の読み方・URL の作り・canonical・page_view を送る時・文言の選び方の単体テストを、tasks で実装の前に置く。US1〜US4 の主なシナリオごとに E2E（写真の部品の数、`.data` の要求が出ないこと、page_view の数、フォーカス、JavaScript が無いとき、戻る・読み直し、ボタンと件数の文のコントラスト） |
| Technology & Platform | 合格 | 構成は憲法のテーブルのまま。依存を足さない。CPU は下がる見込みで、実装の中で手元で計る（R-08）。Google の SKU は増えない（R-09）。architecture.md の 3 節（loader を呼ばない移動）・4 節（R05）・5 節（一覧のカード）・7 節（日次の上限）・10 節（page_view）と費用の見積もりを実装の PR で直す |
| Workflow & Gates | 合格（関門1の前） | spec の `Input` に ROADMAP の ID（F8）がある。clarify は Issue #30 の「決めること」1〜6 を 2026-12-12 に Nao が決めた。外の準備（T10・T11・T25）は F8 の実装を止めない（spec の Assumptions）。関門1で、S-01〜S-03 の承認、plan と tasks の独立したレビュー、analyze（CRITICAL・HIGH が無い）、チェックリスト（`checklists/review.md`）の印を受ける |

**Post-design re-check（Phase 1 の後）**: 合格。contracts と data-model で新しく決めたこと（`shown` の読み方、URL の作り、loader を呼ばない仕組み、辞書のキー、カードの id、合成データ）は、上の I〜VI の根拠に含めた。違反は無い。

## Selections for Gate 1

**2026-12-12 Nao 承認**: S-01〜S-03 はすべておすすめのとおり（PR #31。Nao がチャットで答え、今回に限り Claude が代理で本文に記入）。

中身と比べた案は [research.md](research.md)。どれも C-025（承認済み）の範囲で、差分台帳に足すものは無い。承認を受けたら、spec の Assumptions に決定を写す。

| ID | 選択 | おすすめ | 台帳 |
| --- | --- | --- | --- |
| S-01 | 押したときの移り方 | **今の URL の `shown` だけを置き換え、`#` を付けたリンク**。JavaScript が動いていれば `#` を除いた URL に `navigate`（`replace`・`preventScrollReset`・`defaultShouldRevalidate: false`）。一覧と root のどちらの loader も呼ばない（サーバーへの要求 0。近い10件と同じやり方） | C-025（承認済み） |
| S-02 | 合成データの足し方 | **載せている店を10店足して 25 店**（座標とタグは無し。近い10件とタグの件数のテストの前提を変えない） | 無し |
| S-03 | 件数の文を出す条件 | **条件に合う店が10件を超えるとき**に出し、全部を出した後も残す（「25件中25件を表示」）。10件以下のときは出さない | C-025（承認済み） |

### Nao に知らせること

- **F8 を新しい機能の行にした**: Issue #30 は F4・F1 の spec を直す前提で書かれていたが、F4・F1 はマージ済みで、決まり（flow-forward）ではマージ済みの spec を書き直さない。ROADMAP に F8（居酒屋一覧の段階表示）を足し、この spec が F4 の「全店を1ページ」と F1 の「page_view はパスかクエリが変わるたび」を上書きする。生きている文書（architecture.md・deviations.md・費用の見積もり）は直す。
- **順番**: F8 を F6・F7 の前にした（Issue #30 で今やると決めたため）。
- **Issue に無かったこと**（S-01）: Issue のとおり一覧の `shouldRevalidate` だけを止めると、押すたびに root の loader の `.data` の要求が出る。近い10件と同じ `defaultShouldRevalidate: false` で両方を止め、経路の `shouldRevalidate` は変えない。
- **page_view を送る時の変更はサイト全体**（R-06）: 許可していないクエリだけが違う移動（例: ログインの戻り先の値だけが違う移動）では、page_view を送らなくなる。数えすぎを防ぐ方向で、計測に送る URL は今と同じ。
- **F4・F5 の画面の撮影は撮り直さない**（flow-forward）。F8 の撮影を `specs/008-izakaya-list-more/screenshots/` に撮る。
- **Nao の作業**: マージの後に staging で、実機の「次の10件を表示」・戻る・読み直し、CPU の測定（quickstart の 6）。新しい設定や secret は無い。日次クォータ（T11）は F8 と別。

## Project Structure

### Documentation (this feature)

```text
specs/008-izakaya-list-more/
├── spec.md
├── plan.md              # この文書
├── research.md          # 比較と決定（S-01〜S-03、R-01〜R-10）、レビューで直したこと
├── data-model.md        # shown、全店と出す店、地図のピン、辞書のキー、カードの id、合成データ
├── quickstart.md        # 確かめ方（1〜5 はマージの前、6 はマージの後）
├── contracts/
│   ├── http.md          # R05 の `shown`、一覧の中の移り方、loader を呼ばない仕組み
│   ├── screens.md       # ボタン、件数の文、フォーカス、カードの id、撮影
│   └── head.md          # page_view を送る時、canonical と og:url
├── checklists/
│   ├── requirements.md  # spec の自己点検
│   └── review.md        # /speckit-checklist で作る（Nao が印を付ける）
├── screenshots/         # 関門2の画面の撮影（pnpm screenshots）
└── tasks.md             # /speckit-tasks で作る
```

### Source Code (repository root)

```text
app/
├── routes/izakayas.tsx               # shown を読み、カードを slice。ピンは全店。ボタンと件数の文。押下（defaultShouldRevalidate: false）とフォーカス
├── components/
│   ├── izakaya-card.tsx              # 任意の anchorId（<article id="izakaya-<番号>">）
│   ├── izakaya-list-more.tsx         # 新しい部品: 件数の文（role="status"）と「次の10件を表示」のリンク
│   └── analytics.tsx                 # 前に送った値の比べ方を analyticsPageLocation に（R-06）
├── i18n/ja.ts・en.ts                 # izakayas.index.show_more・show_remaining・shown_count
└── lib/
    ├── izakaya-search.ts             # parseShown・withShown・withoutShown・izakayasMoreHref（純粋な関数）
    ├── analytics-location.ts         # shouldSendPageView（純粋な関数。R-06）
    ├── izakaya-list-more.ts          # 出す件数・次の件数・残りの件数・ボタンと件数の文を出すか（純粋な関数。文言は部品が remaining で選ぶ）
    └── meta.ts                       # canonical と og:url から shown を除く（R-07）

scripts/seed/synthetic.ts             # SYNTHETIC_SEED_DATASET・SYNTHETIC_SEED_EXTRAS に載せている店を10店（S-02）
test/                                 # izakaya-search・izakaya-list-more・meta・analytics-location の単体。izakayas-route・db/izakaya-list の番号の並びを直す
scripts/seed/test/                    # 合成データの件数と前提（「新しい店はどれも fresh」を 9〜18 に絞る）
e2e/                                  # izakaya-list-more を足し、izakayas・map・nearby・helpers/f4-screens・head-and-analytics・screenshots・contrast を直す（research.md R-10）
docs/architecture.md                  # 3 節・4 節（R05 の shown）・5 節・7 節（日次の上限）・10 節（page_view）
docs/deviations.md                    # C-025（specify で足した。F6 の後に取り込み v0.20）
docs/poc/2026-11-14-cost-estimate.md  # 一覧の写真の部品の見積もり
```

**Structure Decision**: F1〜F5 と同じ1つのプロジェクト（React Router のフレームワークモード、`app/` と `workers/`）。決まり（`shown` の読み方、URL、文言の選び方）は `app/lib/` の純粋な関数にし、画面の部品から使う。Worker の入口（`workers/`）と loader・D1 の文は変えない。

### CI に足すもの

- 足すジョブは無い。`check` と `e2e` が F8 のテストを流す。`e2e` は `pnpm db:reset` の合成データ（F8 で足した店）を使う。

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

違反は無い。憲法の SHOULD（フレームワークにある機能で足りるものに、自前の層を足さない）と照らして、注記しておくもの:

| 項目 | なぜ要るか | より簡単な案を採らない理由 |
| --- | --- | --- |
| 押下で `<a>` の既定の動きを止め、`navigate` を呼ぶ（S-01） | `#` を除いた URL にするため（読み直しで `#` の位置に飛ばない）。JavaScript が無いときは `#` で足した店の位置を開く。修飾キーと中ボタンは止めない | `<Link replace preventScrollReset>` は `#` を落とせない。`#` の無い href にすると、JavaScript が無いときに一番上に戻る |
