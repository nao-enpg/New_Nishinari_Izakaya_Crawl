# Implementation Plan: 旅程表の詳細の店のカードを写真なしにする（F17）

**Branch**: `feat/f17-plan-card-plain` | **Date**: 2026-12-20 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/017-plan-card-plain/spec.md`（Parent roadmap: ROADMAP.md → entry F17。Issue #70、親 #53）

## Summary

旅程表の詳細（`/plans/:id`）の店のカードから、Google の写真の部品（`PlacePhoto`）を外し、店名の見出しとボタンだけのカードにする。詳細の loader は Maps の設定と店の place_id を返さなくなり、詳細では Maps を読み込まない（C-034。2026-12-20 Nao 承認）。カードの見た目・文言・並べ替え・削除は F5・F7・F9 のまま。

作り方の要点（詳細は [research.md](research.md)）:

- **カード**（S-01・R-01）: `plan-item-card.tsx` から `PlacePhoto` の入れ物を外す。店名 → 載せていない店の印 → ボタンの行、の順は今のまま（写真の行だけが抜ける）。`maps` と `item.placeId` の受け取りをやめる。
- **並び**（R-02）: `plan-item-list.tsx` の `maps` を外す。格子（1〜3 列）・dnd-kit の設定・ボタンは今のまま。
- **loader**（S-02・R-03）: `plan.tsx` の loader は `maps` を返さず、`items` から `placeId` を除いて返す（`getPlanDetail` は変えない）。
- **テスト**（R-04）: 詳細の loader の単体テスト（`test/plans-route.test.ts`）を、Maps の設定と place_id を返さない形に書き直す。旅程表の詳細の E2E のうち、写真を確かめる所を「写真が無い・部品と Maps の読み込みが0件」の確かめに替え、スマホの1画面に入るカードの数を確かめる E2E を足す。並べ替えの「写真の部品の付け直しの回数」のテストは、部品を作らないことの確かめに替える。
- **文書**（R-05）: `docs/architecture.md` の 3 節（詳細の loader が返す値）と 5 節（写真の部品を使う画面の一覧）を直す。

## Technical Context

**Language/Version**: TypeScript 6.0。実行は workerd とブラウザ。CI は Node 26

**Primary Dependencies**: React Router 8.5、dnd-kit（今のまま）。**依存は足さない・外さない**（`place-photo.tsx` とその依存は、ほかの画面で使い続ける）

**Storage**: D1。テーブル・列・文は変えない（マイグレーションなし）

**Testing**: Vitest 5.1（`@cloudflare/vitest-plugin`）と Playwright（E2E のビルド。偽の Google の記録 `window.__e2eGoogle`）

**Target Platform**: Cloudflare Workers（Free）。スマホ優先

**Performance Goals**: 旅程表の詳細の CPU と D1 の読み取りは今以下（loader が返す値が減るだけ）。ブラウザでは Maps JavaScript API の読み込みと部品の作成が無くなる

**Constraints**: カードの見た目は docs/design.md の 4・5 のまま。押せる大きさ 44px を保つ

**Scale/Scope**: 変えるファイルは3つ（`plan-item-card.tsx`・`plan-item-list.tsx`・`routes/plan.tsx`）と、テスト（`test/plans-route.test.ts`、E2E の `plans.spec.ts`・`plan-reorder.spec.ts`・`oji-consult.spec.ts`、撮影）、`docs/architecture.md`

## Constitution Check

| 原則 | 照らした結果 |
| --- | --- |
| I. Legacy Parity | 写真を出さない違いを差分台帳 C-034 に書いた（承認）。対応表は spec の Legacy Coverage |
| II. Data Integrity on D1 | 書き込み・文・マイグレーションの変更なし |
| III. Security & Privacy | ブラウザに渡す値が減る（Maps のブラウザ用キーと place_id を渡さない）。持ち主の確かめ・ログは変えない |
| IV. Google の規約 | 旅程表の詳細では Places の情報も写真も出さないので、帰属の表示も要らない。有料の SKU の呼び出しは減る（増やさない） |
| V. Bilingual | 新しい文言は無い。代替の画像の alt（`izakayas.photo_alt` など）は、ほかの画面で使い続けるので消さない |
| VI. Test Coverage | テストを先に書く（FR-006）。E2E は偽の Google で、部品の作成と Maps の読み込みの数を数える |
| Platform Constraints | Free の CPU の内。依存を足さない |

違反なし。Complexity Tracking は無し。

## Selections for Gate 1

[research.md](research.md) の S-01・S-02。

- **S-01 カードの中の置き方**: A（おすすめ。店名の下にボタンの行。写真の行だけを抜く）／B（パソコンの幅では店名とボタンを横1行）
- **S-02 place_id の外し方**: A（おすすめ。loader で外す。`getPlanDetail` は変えない）／B（`getPlanDetail` の文から外す）

### Nao に知らせること

- 英語の画面では、スマホの幅でボタン（Details・Delete・Move up・Move down）が2行に折り返す（今もそう）。押せる大きさを保つため、ボタンは小さくしない。
- 載せていない店のカードでは、写真の場所の代替の画像も無くなる（「今は見られない店」の印は残る）。
- 旅程表の一覧とマイページの旅程表のカードの写真は今のまま。
- 憲法は機能を1つずつ作る決まりだが、F17 は #53 の分け方（2026-12-20 Nao「並行可能なタスクは並行で」）で、spec なしの4件（#64・#67・#69・#74）と並行で作る。Spec Kit の機能は F17 だけなので、`.specify/feature.json` の取り違えは起きない。辞書・差分台帳・ROADMAP・撮影の除外の行は、先にマージされたものの後に乗せ直す。

## Project Structure

### Documentation (this feature)

```text
specs/017-plan-card-plain/
├── spec.md
├── plan.md
├── research.md
├── quickstart.md
├── checklists/
│   ├── requirements.md
│   └── review.md
└── tasks.md
```

軽めの spec なので、data-model.md と contracts/ は作らない（データの形の変更は loader の値から `maps` と `placeId` を外すだけで、この plan に書いた）。

### Source Code (repository root)

```text
app/components/plan-item-card.tsx   # PlacePhoto を外す。maps・placeId を受け取らない
app/components/plan-item-list.tsx   # maps を外す。PlanItemListItem から placeId を外す
app/routes/plan.tsx                 # loader が maps を返さず、items から placeId を除く
test/plans-route.test.ts            # 詳細の loader の値（maps・placeId が無い）
e2e/plans.spec.ts                   # 詳細の写真の確かめを「無い」に替える。部品・Maps の読み込み0件、place_id が HTML に無い、スマホの1画面のカードの数
e2e/oji-consult.spec.ts             # 旅程表の詳細の写真の帰属の確かめを外す
e2e/plan-reorder.spec.ts            # 写真の部品の付け直しを数えるテストを、部品を作らない確かめに替える
e2e/screenshots.spec.ts             # @f17 の撮影（旅程表の詳細）
docs/architecture.md                # 3 節・5 節
```

### CI に足すもの

無し（今の `check`・`e2e` に入る）。

## Complexity Tracking

無し。
