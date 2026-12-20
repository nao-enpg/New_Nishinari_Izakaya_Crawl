# Implementation Plan: カード全体を押して詳細へ（F18）

**Branch**: `feat/f18-card-link` | **Date**: 2026-12-20 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/018-card-link/spec.md`（Parent roadmap: ROADMAP.md → entry F18。Issue #71、親 #53）

## Summary

居酒屋のカード（一覧・お気に入り）、旅程表のカード（旅程表一覧）、旅程表の店のカード（旅程表の詳細）で、ボタンでない所を押すと、カードの中の詳細へのリンク（店名・「見る」）を押したのと同じ移動をする（C-038）。写真の部品の中・ハートなどの操作の部品・ドラッグの後・修飾キー付きの押しでは移らない。リンク・Tab の止まる所・読み上げは今のまま。

作り方の要点（詳細は [research.md](research.md)）:

- **判断**（R-01・R-02）: 純粋な関数 `shouldFollowCardClick`（`app/lib/card-link.ts`）が、押し方・文字の選択・ドラッグ・押した所からカードまでの要素の並びから、移るかを決める。
- **受け口**（R-01・R-03）: フック `useCardLink`（`app/components/card-link.ts`）が、リンクに付ける `linkRef` と、カードに付ける `onClick`・`onPointerDown` を返す。移るときはリンクの `click()` を呼ぶ（React Router のサイト内の移動。言語の指定は `LocaleLink` が保つ）。
- **3つのカード**（R-05）: `izakaya-card.tsx`・`plan-card.tsx`・`plan-item-card.tsx` でフックを使い、押せるカードに `cursor-pointer hover:border-primary`（ドラッグできるカードは `cursor-grab` のまま）を足す（R-04）。
- **テスト**（R-06）: 判断の単体テストと、4つの画面の E2E。撮影は2枚。
- **文書**（R-04）: `docs/design.md` の 5 に、押せるカードの指したときの見た目を足す。

## Technical Context

**Language/Version**: TypeScript 6.0。実行は workerd とブラウザ。CI は Node 26

**Primary Dependencies**: React Router 8.5、React 19.3、dnd-kit（今のまま）。**依存は足さない・外さない**

**Storage**: D1。変えない（マイグレーションなし）

**Testing**: Vitest 5.1（`@cloudflare/vitest-plugin`）と Playwright（E2E のビルド。偽の Google の部品）

**Target Platform**: Cloudflare Workers（Free）。スマホ優先

**Performance Goals**: サーバーの処理・D1・Places UI Kit の件数は変わらない。ブラウザで押したときに、要素の並びを1回たどるだけ

**Constraints**: 部品の上に何も重ねない（FR-027）。カードに役割・Tab の止まる所を足さない（FR-006）

**Scale/Scope**: 新しいファイル2つ（`app/lib/card-link.ts`・`app/components/card-link.ts`）と、変えるファイル3つ（3つのカード）。テスト（`test/card-link.test.ts`・`e2e/card-link.spec.ts`・撮影）と `docs/design.md`・`docs/deviations.md`

## Constitution Check

| 原則 | 照らした結果 |
| --- | --- |
| I. Legacy Parity | 現行のカードの押せる所との違いを差分台帳 C-038 に書く（関門1で承認）。対応表は spec の Legacy Coverage |
| II. Data Integrity on D1 | 書き込み・文・マイグレーションの変更なし |
| III. Security & Privacy | ブラウザの中の移動だけ。サーバーに送る値・ログは変えない。移る先はカードの中に既にあるリンクだけ（ほかの URL を作らない） |
| IV. Google の規約 | 部品の上に何も重ねず、帰属を隠さない（S-01 の A は部品の中の押しに何もしない）。Places UI Kit の件数は増えない（E2E で数える） |
| V. Bilingual | 新しい文言は無い。移る先は `LocaleLink` のまま言語を保つ |
| VI. Test Coverage | テストを先に書く（FR-008）。判断は純粋な関数にして単体テスト、動きは E2E |
| Platform Constraints | Free の CPU の内（サーバーは変えない）。依存を足さない |

違反なし。Complexity Tracking は無し。

## Selections for Gate 1

[research.md](research.md) の S-01・S-02。

- **S-01 写真の部品の中を押したとき**: A（おすすめ。部品の中は Google の動きだけ）／B（中が開いた作りで、リンクでない所と分かるときだけ詳細へ。閉じた作りなら A と同じ）
- **S-02 押せることが分かる見た目**: A（おすすめ。指したら指の形のカーソルと枠の線をシアンに）／B（A に加え、カードに「›」の印）

### Nao に知らせること

- 写真の部品は居酒屋のカードの広い所を占めるので、S-01 が A のとき、写真そのものを押しても詳細へは移らない（店名・タグ・余白・縁では移る）。Google の部品の中で、写真とリンク（帰属や「マップ」）をサイトから見分けられないため。
- 旅程表の詳細（F17 の後）は、カードのほとんどが店名と余白なので、押せる所の広がりがいちばん大きい。
- スマホでは「指す」が無いので、押せることの見た目の手がかりは増えない（S-02 の A）。

## Project Structure

### Documentation (this feature)

```text
specs/018-card-link/
├── spec.md
├── plan.md
├── research.md
├── quickstart.md
├── tasks.md
└── checklists/
    ├── requirements.md
    └── review.md
```

data-model と contracts は無い（データ・経路・応答を変えない）。

### Source Code (repository root)

```text
app/
├── lib/card-link.ts              # 新しい: shouldFollowCardClick（純粋な関数）
└── components/
    ├── card-link.ts              # 新しい: useCardLink（フック）
    ├── izakaya-card.tsx          # フックを使う。店名のリンクへ回す
    ├── plan-card.tsx             # フックを使う。「見る」へ回す
    └── plan-item-card.tsx        # フックを使う（載せている店だけ）。dragging を渡す
test/card-link.test.ts            # 新しい: 判断の単体テスト
e2e/card-link.spec.ts             # 新しい: 4つの画面の E2E
e2e/screenshots.spec.ts           # @f18 の撮影（2枚）
docs/design.md                    # 5 のカードに、指したときの見た目
docs/deviations.md                # C-038
```

**Structure Decision**: 判断（`app/lib/`）と React の受け口（`app/components/`）を分ける。判断は DOM を使わないので、Workers の上の Vitest で確かめられる。
