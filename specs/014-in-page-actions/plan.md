# Implementation Plan: 保存・削除で画面を移らない土台（F14）

**Branch**: `feat/f14-in-page-actions` | **Date**: 2026-12-20 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/014-in-page-actions/spec.md`（Parent roadmap: ROADMAP.md → entry F14。Issue #65、親 #53）

## Summary

旅程表に追加（居酒屋一覧・おぢのシート）・旅程表の店を外す・旅程表の削除の3つを、JavaScript があるときは画面を移らずに送り、結果を画面の下の帯で知らせる形にそろえる（C-036）。JavaScript が無いときは今のまま。F4 のお気に入りの `inline=1` と F7 の帯の作りに乗せる。

作り方の要点（詳細は [research.md](research.md)）:

- **送り方**（R-01）: 「追加」は共有のフォームを残し、動き出した後は `onSubmit` で `inline=1` を足して fetcher で送る。`DeleteButton` は送る本文に `inline=1` を足す。送っている間は押せない。
- **経路**（R-02）: `POST /izakaya_plans`・`DELETE /izakaya_plans/:id`・`DELETE /plans/:id` は、`inline=1` のとき 200 の `{ ok: true }`（追加は `planId` も）と、失敗の値（401・404・422）を返す。Cookie の知らせは付けない。`inline` なしは今のまま。`POST /izakaya_plans` に `clientAction`（`runServerAction`）を足す。
- **帯**（R-03）: `noticeKeyFor` で3つの操作を画面を移らない操作に移し、成功の知らせを選ぶ関数を足す。S-01 の A なら、帯に「旅程表を見る」のリンクを出す。
- **読み直し**（R-04）: 追加の後は居酒屋一覧と root を読み直さない。外す・削除の後は読み直す。
- **フォーカス**（R-05・S-03）: 外した・削除した後は、次のカードの見出しへ。
- **テスト**（R-06）: 経路の単体テストと `action-notice` の単体テストを先に書く。E2E は US1〜US4 を足し、追加の後に詳細へ移る前提の E2E を直す。

## Technical Context

**Language/Version**: TypeScript 6.0。実行は workerd とブラウザ。CI は Node 26

**Primary Dependencies**: React Router 8.5（`useFetcher`・`clientAction`・`shouldRevalidate`）。**依存は足さない**

**Storage**: D1。テーブル・列・文は変えない（マイグレーションなし）

**Testing**: Vitest 5.1（`@cloudflare/vitest-plugin`）と Playwright（E2E のビルド。偽の Google、F7 の `/__e2e/server-error` と通信を切る作り）

**Target Platform**: Cloudflare Workers（Free）。スマホ優先

**Performance Goals**: 追加の後の Workers の要求・CPU・D1 の読み取りは今より減る（R-07）。外す・削除は今と同じ

**Constraints**: 帯は F7 の見た目と読み上げの決まりのまま。押せる大きさ 44px。JavaScript が無いときの動きを変えない

**Scale/Scope**: 変える部品は `add-to-plan-form.tsx`・`delete-button.tsx`・`action-notice-bar.tsx`・`plan-item-list.tsx`・`plan-card.tsx`（フォーカスの受け口）、経路は `izakaya-plans.tsx`・`izakaya-plan.tsx`・`plan.tsx`・`plans.tsx`（フォーカスの戻り先）・`izakayas.tsx`（読み直し）・`root.tsx`（読み直し）、`app/lib/action-notice.ts`・`app/lib/plans-request.server.ts`、辞書（ja・en）

## Constitution Check

| 原則 | 照らした結果 |
| --- | --- |
| I. Legacy Parity | 足した後に詳細へ移らない違いを、差分台帳 C-036（承認待ち。関門1で承認）に書く。C-024 の「足した後に詳細へ移る」、C-028 の「ページを移る送信」の範囲を C-036 で替える。対応表は spec の Legacy Coverage |
| II. Data Integrity on D1 | 書き込みの文は変えない（`addPlanItem`・`removePlanItem`・`deletePlan` のまま）。トランザクション・連鎖削除は使わない |
| III. Security & Privacy | 読む欄は今の欄と `inline` だけ。持ち主の確かめ・行の持ち主・存在を明かさない応答は今のまま。応答の値は `ok`・`error`・`planId`（自分の旅程表の番号）だけ。ログに項目を足さない |
| IV. Google の規約 | 足した後に一覧を読み直さず、写真の部品を作り直さない（件数を増やさない） |
| V. Bilingual | 新しい文言（`izakaya_plans_destroy_not_found`・`plans_destroy_not_found`、S-01 の A なら `action_notice.view_plan`）は ja・en を同時に足す（案。関門2で承認） |
| VI. Test Coverage | テストを先に書く（FR-013）。E2E は合成データだけ |
| Platform Constraints | Free の CPU の内（追加は今より減る）。依存を足さない |

違反なし。Complexity Tracking は無し。

## Selections for Gate 1

[research.md](research.md) の S-01〜S-03。

- **S-01 追加した後の帯**: A（おすすめ。「旅程表に追加しました。」と「旅程表を見る」のリンク）／B（文だけ）
- **S-02 作成・編集の送った後**: A（おすすめ。今のまま詳細へ移る）／B（フォームの画面に留まる）
- **S-03 外した・削除した後のフォーカス**: A（おすすめ。次のカードの見出しへ）／B（いつも本文の見出しへ）

### Nao に知らせること

- JavaScript が無いとき（読み込みの途中を含む）の「追加」は、今のまま旅程表の詳細へ移る。
- 「すでに無い」ことの知らせを2つ足す（ほかの画面で消えたものを外そうとしたとき。今はエラーページ〈404〉になる）。文言は案で、関門2で見てもらう。
- 帯は今の F7 の帯のまま、次に画面を移るまで残る（時間では消えない）。
- F15（#66。追加を店の詳細へ）と F16（#68。おぢの結果に戻れる）は、F14 のマージの後にこの仕組みで作る。
- 辞書・差分台帳・ROADMAP・撮影の除外の行は、先にマージされたものの後に乗せ直す。

## Project Structure

### Documentation (this feature)

```text
specs/014-in-page-actions/
├── spec.md
├── plan.md
├── research.md
├── quickstart.md
├── checklists/
│   ├── requirements.md
│   └── review.md
└── tasks.md
```

軽めの spec なので、data-model.md と contracts/ は作らない（応答の形は research.md の R-02、帯の知らせは R-03 のテーブル）。

### Source Code (repository root)

```text
app/lib/action-notice.ts            # plan_item_add を足し、3つを IN_PAGE に。noticeForActionSuccess。NoticeSpec に link
app/lib/plans-request.server.ts     # readAddItemForm が inline も読む
app/routes/izakaya-plans.tsx        # inline の応答、clientAction
app/routes/izakaya-plan.tsx         # inline の応答
app/routes/plan.tsx                 # 削除の inline の応答
app/routes/izakayas.tsx             # shouldRevalidate（追加の後は読み直さない）、ActionRoutePreload
app/root.tsx                        # shouldRevalidate（同上）
app/components/add-to-plan-form.tsx # fetcher で送る、送っている間は押せない、帯
app/components/delete-button.tsx    # inline=1、成功の帯、送っている間は押せない、消えた後のフォーカスの知らせ
app/components/action-notice-bar.tsx# 行き先のリンク（S-01 の A）
app/components/plan-item-list.tsx   # 外した後のフォーカス（S-03）
app/routes/plans.tsx                # 削除の後のフォーカス（S-03）
app/components/oji-sheet.tsx        # ActionRoutePreload（追加の経路）
app/i18n/ja.ts・en.ts               # 新しい文言（案）
test/izakaya-plans-route.test.ts    # inline の応答
test/izakaya-plan-route.test.ts     # 同上
test/plans-route.test.ts            # 削除の inline の応答
test/action-notice.test.ts          # 新しい操作の帯
test/plans-request.test.ts          # readAddItemForm の inline（ファイルは今のものに足す）
test/plans-revalidate.test.ts       # 追加の後に一覧と root を読み直さない
test/add-to-plan-form.test.tsx      # fetcher で送る・送っている間は押せない・帯
test/delete-button.test.tsx         # inline=1・成功の帯・送っている間は押せない
test/action-notice-bar.test.tsx     # 行き先のリンク（S-01 の A）
e2e/in-page-actions.spec.ts         # US1〜US4（新しい）
e2e/（既にあるもの）                 # R-06 の直し
e2e/screenshots.spec.ts             # @f14 の撮影
docs/architecture.md                # 経路の応答と帯の操作の一覧
docs/deviations.md                  # C-036
```

### CI に足すもの

無し（今の `check`・`e2e` に入る）。

## Complexity Tracking

無し。
