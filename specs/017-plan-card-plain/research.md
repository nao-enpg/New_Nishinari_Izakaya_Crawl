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
- `place-photo.tsx` と Maps の読み込み（`app/lib/google/`）は、ほかの画面（居酒屋の一覧・詳細・お気に入り・旅程表の一覧）で使い続けるので変えない。

### R-02 並び（FR-004・FR-005）

- `plan-item-list.tsx` の `PlanItemListProps` と `SortablePlanItems` から `maps` を外し、`PlanItemListItem` から `placeId` を外す。格子の class（`grid gap-4 sm:grid-cols-2 lg:grid-cols-3`）、dnd-kit のセンサー・戦略、「上へ」「下へ」「削除」は今のまま。
- `startsOnInteractive`（押し始めがリンク・ボタンならドラッグを始めない）の `composedPath()` は、写真の部品の shadow DOM のためにあったが、ほかの部品でも正しく動くので、そのまま残す（説明の文だけ直す）。

### R-03 loader（FR-002）

- `getMapsConfig()` を呼ばない。返す値は `plan`・`items`（`id`・`izakayaId`・`name`・`listed`）だけ。Maps の設定が無い環境でも画面は同じになる。
- 言語の切り替え（`LocaleSwitcher`）は、Maps を読み込んだページだけ読み込み直す（`window.google?.maps` を見る）。詳細を直接開いたときは読み込まなくなるので、ふつうの移動になる。居酒屋一覧などからサイト内で移ってきたときは、前の画面で読み込んだ Maps が残るので、今までどおり読み込み直す（害は無い。変える所は無い）。

### R-04 テスト（FR-006、憲法 VI）

テストを実装より前に書き、実装の前に失敗することを確かめる。

- `test/plans-route.test.ts`（詳細の loader。実装の前に書き直す）: 値のキーが `["items","plan"]`、items の各行のキーが `["id","izakayaId","listed","name"]`、Maps のキーを設定しても `maps` が無い、載せている店の place_id も `JSON.stringify` の結果に無い。今の「値は plan・items・maps だけ」「載せていない店は placeId は null」「maps: キーがあれば { browserKey } だけ」の3つを、この形に書き直す。FR-002・SC-004 の主な確かめはこのテストで、E2E は補い。
- `e2e/plans.spec.ts`
  - 詳細（ほかの人・ja / en）の各カードの `place-photo` の `data-place-id` の確かめを、「カードの中に `place-photo` が無い」に替える。
  - 載せていない店の入った旅程表（持ち主・ja / en）の「代替の画像が出る」を、「`place-photo` も代替の画像も無い」に替える（印・リンクにしない・「詳細」が無い、は今のまま）。HTML に place_id が無い確かめを、載せている店にも広げる。
  - 足す: 詳細を直接開いて（ページ全体を読み込んで。サイト内の移動では前の画面の記録が残るため）最後までスクロールした後、偽の Google の記録（`window.__e2eGoogle`）が無いか、あっても `loads` と `placeElements` が0件、`window.google` が無い、`main` の中に `gmp-` で始まる要素が0（持ち主・ほかの人）。偽の Google は `maps-loader` を読み込んだときだけ置かれるので、F17 の後は記録そのものが無いのがふつう。
  - 足す: スマホの幅（390×844）で、`openF5State(page, "plan-show-owner")`（知らせを使い切った後。公開・説明2行・「Xに投稿」のある、いちばん厳しい形）を開くと、最初の1画面に丸ごと入るカード（下の端が下のナビの `boundingBox().y` 以下）が日本語で3枚以上・英語で2枚以上（SC-002。英語はボタンが2行に折り返す。実際の数はテストの注記に残す）。
- `e2e/oji-consult.spec.ts`（SC-007 の「旅程表の詳細（持ち主。並べ替え）」）: 写真の部品の帰属を隠さないことの確かめ（`photoFrames`）を外し、テストの名前から「写真の部品の帰属」を除く（操作を隠さないことの確かめは今のまま）。並行の #67（おぢを一覧だけに）がこのテストを外すなら、後にマージした方が乗せ直しで合わせる。
- `e2e/plan-reorder.spec.ts`: 「写真の部品の付け直しの回数を数える（報告のため）」を、「並べ替えても部品は作られない（`gmp-place-details-compact` が0、`placeElements` が0件）」に替える。ほかのテストは変えない。
- 旅程表の一覧（`/plans`）のカードの写真の確かめ（`plans.spec.ts` の一覧の所）は変えない（C-003 の (4) のまま）。
- 撮影: `e2e/screenshots.spec.ts` に `@f17` で、旅程表の詳細（持ち主・ほかの人・載せていない店の入った旅程表）を、スマホとパソコンの幅 × ja / en、暗い配色（`colorScheme: "dark"`。F9 から暗い配色だけ）で撮る（`e2e/helpers/f5-screens.ts` の状態を使う。保存先は `specs/017-plan-card-plain/screenshots/`）。F1 の撮り方の除外に `@f17` を足す。
- 単体テスト（Vitest）: 新しいファイルは足さない（判断の処理は無い）。loader の返す値は、上の `test/plans-route.test.ts` の書き直しで確かめる。
- `e2e/helpers/f5-screens.ts`: `plan-show-*` の状態で呼ぶ `settlePhotos` は写真が0件でも動くので、そのまま。冒頭の説明の文だけ直す。

### R-05 文書

- `docs/architecture.md`: 2 節の部品の一覧の `plan-item-card.tsx` の説明、3 節の loader の説明（`/plans/:id` は Maps の設定と place_id を返さない、と書き足す）、4 節の R13（載せている店の place_id も返さない）、5 節の写真の部品の「カード」の画面の一覧から旅程表の詳細を外す、14 節の詳細（`getPlanDetail`）の行と「一覧などに出す店」の行（loader で全店の place_id を外す）。
- `docs/deviations.md`: C-003 の (5) の画面の一覧（旅程表の詳細を含む）に、(4) と同じく F17 の注記を足す（specify で済み）。
- `docs/design.md`: 4・5 節はカードの地・線・角・余白と並べ替えの見た目だけで、写真の行に触れていないので変えない。
- `docs/poc/2026-11-14-cost-estimate.md`: 見積もりの前提（全5画面）は記録として残し、変えない。STATUS.md の更新はマージの記録の PR で行う。

### R-06 費用（憲法 IV）

旅程表の詳細では、画面に入った店のカードごとに Place Details Compact の要素を1つ作り、Places UI Kit の Query を1件数えていた（日次の上限 645 件の内）。F17 の後は詳細で0件になり、Maps JavaScript API の読み込みも無くなる。地図の読み込み（Map loads）は詳細では元から無い。月 500 PV の見込みでは、もともと無料枠の内なので金額は $0 のまま変わらず、日次の上限に届きにくくなる。

## 設計のレビュー（2026-12-20。設計に関わっていないサブエージェント）

高 3・中 4・低 5。全部を反映した。

- 高: 詳細の loader の単体テスト（`test/plans-route.test.ts`）が `maps`・`placeId` を確かめていて、直すタスクが無かった → R-04 と T001a に足した。
- 高: `e2e/oji-consult.spec.ts` の旅程表の詳細のテストが写真の枠を求めていて、必ず落ちる → R-04 と T009a に足した。
- 高: SC-002 は英語の画面（ボタンが2行）では3枚に届かない見込み（日本語 約3枚、英語 約2枚） → 日本語3枚以上・英語2枚以上にした。
- 中: F17 の後は直接開いた詳細に `window.__e2eGoogle` が無い → 「無いか0件」の形にし、直接開いて測ると書いた。`architecture.md` の直す所（4 節の R13、14 節の2行）を足した。C-035 の細部は関門1で確かめると状態に書いた。T003 は `openF5State` の `plan-show-owner` を使うと決めた。
- 低: 撮影は暗い配色だけ、plan の Scale に変えるテストを足した、C-003 の (5) に注記、R-03 と quickstart の書き方（サイト内で移ってきたときは Maps が残る）、`f5-screens.ts` の説明、並行で作る例外を ROADMAP と plan に書いた。

## コードのレビュー（2026-12-20。実装に関わっていないサブエージェント）

高 1・中 2・低 4。低の2つ（5・6）のほかを直した。

- 高: `e2e/opening-hours.spec.ts` の「カードの写真の場所」の画面の一覧に旅程表の詳細が残り、部品が1件以上あることを求めていた → 外した（tasks.md T009b）。
- 中: `docs/design.md` の 7 節の幅の呼ぶ側に `plan-item-card.tsx` が残っていた → 外して F17 の注記を足した。ROADMAP の F17 の節の「店4件が入る」を SC-002 に合わせた。
- 低: `docs/architecture.md` の版の履歴に 0.15 を足した。パソコンの幅で隣り合うカードのボタンの行の高さがずれる → ボタンの行に `mt-auto` を付けた。
- 見送り（低）: SC-002 のテストは、ログイン中のおぢのボタンがカードに重なっても数える（spec の文は「下のナビを除く」なので合っている。おぢのボタンは並行の #67 で一覧だけに出す形になる）。`expectNoGoogle` の決まった時間の待ち（0件を確かめるので避けにくい）。

## main に乗せ直し（2026-12-20）

#64（PR #76）が先に main に入り、差分台帳の C-033 と v0.34 を使ったので、F17 の項目を C-034・v0.35 に付け直した（コード・テスト・文書の参照も）。

同じ日に #69（PR #78）も先に main に入り、C-034・v0.35 を使ったので、もう一度乗せ直して C-035・v0.36 に付け直した。#69 でマイページの旅程表が無くなったので、`e2e/opening-hours.spec.ts` のカードの画面は3つ（居酒屋一覧・お気に入り・旅程表一覧）になった。

PR #80 を作った後に #67（PR #79）と #74（PR #77）が main に入ったので、main を取り込んだ（merge）。差分台帳は v0.38（項目は C-035 のまま）。#67 で `e2e/oji-consult.spec.ts` の旅程表の詳細と居酒屋の詳細のテストが外れたので、T009a の直しは main の形に合わせた。撮影の除外の行は `@f17|@i74` にした。アプリのコードの重なりは無いので、Nao の「ci減らして」に従い CI は流し直していない。
