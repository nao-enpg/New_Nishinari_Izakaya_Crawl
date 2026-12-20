# Research: 旅程表の詳細の店のカードを写真なしにする（F17）

**Feature**: [spec.md](spec.md)　**Plan**: [plan.md](plan.md)　**Date**: 2026-12-20

変える中身は #53 の本文で Nao が決めている（店名タイトルと各ボタンにする）。決めることは少なく、F5（`specs/005-plans/research.md` の S-09・R-13）と F9（`specs/009-design-refresh/`）の作りに乗せる。

## Selections for Gate 1（関門1で Nao が承認するもの）

### S-01 カードの中の置き方（FR-001・FR-004、SC-002）

今のカードは、上から店名の見出し → 載せていない店の印 → 写真の部品（幅 180〜300px、最小の高さ 180px ほど）→ ボタンの行。

| 案 | 中身 | 良い点 | 弱い点 |
| --- | --- | --- | --- |
| **A（おすすめ）** | 写真の行だけを抜く。店名 → 印 → ボタンの行（折り返す）。カードの余白・角・ドラッグ中の見た目は今のまま | 変える所が少なく、F14（#65）と F18（#71）が後で同じカードを触りやすい。スマホでカードの高さが約 120px（日本語。今は約 330px）になり、店4件の旅程表で最初の1画面に3〜4枚入る見込み | パソコンの幅では横に空きが残る |
| B | A に加え、パソコンの幅（768px 以上）では店名とボタンを横1行に並べる | パソコンでカードがさらに低くなる | 1〜3 列の格子の中ではカードの幅が狭く、横1行に入らないことが多い。見た目の決まりを増やす |

### S-02 place_id の外し方（FR-002、SC-004）

詳細の loader は今、載せている店の place_id をブラウザに渡している（写真の部品に渡すため。載せていない店は `getPlanDetail` が null にしている）。

| 案 | 中身 | 良い点 | 弱い点 |
| --- | --- | --- | --- |
| **A（おすすめ）** | `routes/plan.tsx` の loader で、`items` の各行から `placeId` を除いて返す。`getPlanDetail`（`app/lib/plans.server.ts`）は変えない | 触るファイルが #70 の範囲（3つ）に収まる。D1 の文とそのテスト（`test/db/plans.test.ts`）を変えない | 使わない列を D1 から読み続ける（1行あたり数十バイト） |
| B | `getPlanDetail` の文と型から `place_id` を外す | 読む値も減る | `plans.server.ts` と D1 のテストも変える（並行で進む #65 などと重なりやすい） |

## Decisions（Nao の判断が要らないもの）

### R-01 カードから外すもの・残すもの（FR-001・FR-003・FR-004）

- 外す: `PlacePhoto` の入れ物（`<div class="mx-auto w-full max-w-[300px] min-w-[180px]">`）と、`maps`・`item.placeId` の受け取り。ファイルの冒頭の説明から写真の行を消し、F17 の行を足す。
- 残す: `<article aria-labelledby>`、見出し（h2）の店名とリンク（載せている店だけ）と `lang`、載せていない店の印（`EyeOff` と `plans.show.unavailable`）、位置の文字（`sr-only`）、「詳細」とその `aria-labelledby`、`actions` の差し込み口、`draggable`・`dragging` の class。
- `place-photo.tsx` と Maps の読み込み（`app/lib/google/`）は、ほかの5画面で使い続けるので変えない。

### R-02 並び（FR-004・FR-005）

- `plan-item-list.tsx` の `PlanItemListProps` と `SortablePlanItems` から `maps` を外し、`PlanItemListItem` から `placeId` を外す。格子の class（`grid gap-4 sm:grid-cols-2 lg:grid-cols-3`）、dnd-kit のセンサー・戦略、「上へ」「下へ」「削除」は今のまま。
- `startsOnInteractive`（押し始めがリンク・ボタンならドラッグを始めない）の `composedPath()` は、写真の部品の shadow DOM のためにあったが、ほかの部品でも正しく動くので、そのまま残す（説明の文だけ直す）。

### R-03 loader（FR-002）

- `getMapsConfig()` を呼ばない。返す値は `plan`・`items`（`id`・`izakayaId`・`name`・`listed`）だけ。Maps の設定が無い環境でも画面は同じになる。
- 言語の切り替え（`LocaleSwitcher`）は、Maps を読み込んだページだけ読み込み直す（`window.google?.maps` を見る）。詳細は読み込まなくなるので、ふつうの移動になる（変える所は無い）。

### R-04 テスト（FR-006、憲法 VI）

テストを実装より前に書き、実装の前に失敗することを確かめる。

- `e2e/plans.spec.ts`
  - 詳細（ほかの人・ja / en）の各カードの `place-photo` の `data-place-id` の確かめを、「カードの中に `place-photo` が無い」に替える。
  - 載せていない店の入った旅程表（持ち主・ja / en）の「代替の画像が出る」を、「`place-photo` も代替の画像も無い」に替える（印・リンクにしない・「詳細」が無い、は今のまま）。HTML に place_id が無い確かめを、載せている店にも広げる。
  - 足す: 詳細を開いて最後までスクロールした後、偽の Google の記録（`window.__e2eGoogle`）の `loads` と `placeElements` が0件、`window.google` が無い（持ち主・ほかの人）。
  - 足す: スマホの幅（390×844）で持ち主が店4件の旅程表を開くと、最初の1画面（下のナビの上まで）に丸ごと入るカードが3枚以上（SC-002。実際の数はテストの注記に残す）。
- `e2e/plan-reorder.spec.ts`: 「写真の部品の付け直しの回数を数える（報告のため）」を、「並べ替えても部品は作られない（`gmp-place-details-compact` が0、`placeElements` が0件）」に替える。ほかのテストは変えない。
- 旅程表の一覧（`/plans`）・マイページの旅程表のカードの写真の確かめ（`plans.spec.ts` の一覧の所、`profile.spec.ts`）は変えない（C-003 の (4) のまま）。
- 撮影: `e2e/screenshots.spec.ts` に `@f17` で、旅程表の詳細（持ち主・ほかの人・載せていない店の入った旅程表）を、スマホとパソコンの幅 × ja / en で撮る（`e2e/helpers/f5-screens.ts` の状態を使う。保存先は `specs/017-plan-card-plain/screenshots/`）。F1 の撮り方の除外に `@f17` を足す。
- 単体テスト（Vitest）: 足さない。変えるのは部品の中身と loader の返す値だけで、判断の処理（ドメインロジック）は無い。loader の返す値は E2E の「HTML に place_id が無い」で確かめる。

### R-05 文書

- `docs/architecture.md`: 3 節の loader の説明（`/plans/:id` は Maps の設定と place_id を返さない）、2 節の部品の一覧の `plan-item-card.tsx` の説明、5 節の写真の部品の「カード」の画面の一覧から旅程表の詳細を外す。
- `docs/design.md`: 4・5 節はカードの地・線・角・余白と並べ替えの見た目だけで、写真の行に触れていないので変えない。
- `docs/poc/2026-11-14-cost-estimate.md`: 見積もりの前提（全5画面）は記録として残し、変えない。STATUS.md の更新はマージの記録の PR で行う。

### R-06 費用（憲法 IV）

旅程表の詳細では、画面に入った店のカードごとに Place Details Compact の要素を1つ作り、Places UI Kit の Query を1件数えていた（日次の上限 645 件の内）。F17 の後は詳細で0件になり、Maps JavaScript API の読み込みも無くなる。地図の読み込み（Map loads）は詳細では元から無い。月 500 PV の見込みでは、もともと無料枠の内なので金額は $0 のまま変わらず、日次の上限に届きにくくなる。
