# Implementation Plan: 旅程表への追加を居酒屋の詳細へ移す（F15）

**Branch**: `feat/f15-detail-add-to-plan` | **Date**: 2026-12-20 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/015-detail-add-to-plan/spec.md`（Parent roadmap: ROADMAP.md → entry F15。Issue #66、親 #53）

## Summary

居酒屋一覧の上の旅程表を選ぶ欄とカードの「追加」を外し、居酒屋の詳細（`/izakayas/:id`）に「旅程表に追加」の枠（旅程表を選ぶ欄と「追加」）を置く。送った後は F14 の画面を移らない送信と帯のまま。旅程表が無い人には作成の画面への案内を、ログインしていない人には何も出さない（S-02 の B）。JavaScript が無いときの失敗とログインの戻り先は、店の詳細にする（C-037）。

作り方の要点（詳細は [research.md](research.md)）:

- **詳細の部品**（S-01・S-03・R-01）: `add-to-plan-form.tsx` に `DetailAddToPlan` を足す。送り方・帯・二重送信の止め方・欄の下の理由は、今の `AddToPlanForm` と共通のフックで持つ（おぢのシートは変えない）。
- **詳細の loader**（R-02）: ログイン中だけ自分の旅程表を並べて読み、`isLoggedIn`・`plans` を返す。足した後は呼び直さない（`shouldRevalidate`）。
- **一覧**（R-03）: 欄と「追加」を外し、`listIzakayas` の旅程表の文と `plans` を外す。`shouldRevalidate` の追加の決まりは、おぢのシートのために残す。
- **経路**（R-04）: `POST /izakaya_plans` の `inline` なしの失敗と未ログインの戻り先を、本文の店の番号から作る詳細の道にする。
- **文言**（R-06）: 枠の見出しと、旅程表が無いときの案内の2つを ja・en に足す。

## Technical Context

**Language/Version**: TypeScript 6.0。実行は workerd とブラウザ。CI は Node 26

**Primary Dependencies**: React Router 8.5。**依存は足さない・外さない**

**Storage**: D1。テーブル・列は変えない（マイグレーションなし）。文は、一覧の batch から旅程表の文を外し、詳細で同じ文（`ownPlanOptionsStatement`）を使う

**Testing**: Vitest 5.1（`@cloudflare/vitest-plugin`）と Playwright（E2E のビルド。偽の Google）

**Target Platform**: Cloudflare Workers（Free）。スマホ優先

**Performance Goals**: 居酒屋一覧（ログイン中）の D1 の文が1つ減る。詳細（ログイン中）は1つ増えるが並べて読む。足した後の読み直しは0件

**Constraints**: 押せる大きさ 44px。見た目は docs/design.md の 4・5（カード・入力欄・ボタン）

**Scale/Scope**: 変えるファイルは `add-to-plan-form.tsx`・`routes/izakaya.tsx`・`routes/izakayas.tsx`・`routes/izakaya-plans.tsx`・`lib/izakaya-list.server.ts`・辞書（ja・en）と、テスト（単体: `test/add-to-plan-form.test.tsx`・`test/izakaya-plans-route.test.ts`・一覧と詳細の loader のテスト。E2E: research.md の R-07 の一覧）、`docs/architecture.md`、`docs/deviations.md`、`ROADMAP.md`

## Constitution Check

| 原則 | 照らした結果 |
| --- | --- |
| I. Legacy Parity | 追加の場所を移す違いを差分台帳 C-037 に書く（承認待ち。関門1で承認）。対応表は spec の Legacy Coverage |
| II. Data Integrity on D1 | 書き込み・マイグレーションの変更なし。足す文は今の `addPlanItem` のまま |
| III. Security & Privacy | 詳細の loader が返すのは自分の旅程表の番号と名前だけ（ログイン中かは `userContext`）。読む欄・持ち主の確かめ・存在を明かさない応答は今のまま。戻り先の道は形を確かめた番号だけで作る（開いたリダイレクトにならない） |
| IV. Google の規約 | 写真の部品は今のまま。足した後に作り直さないので件数は増えない |
| V. Bilingual | 新しい文言は ja・en を同時に足す（R-06） |
| VI. Test Coverage | テストを先に書く（FR-013） |
| Platform Constraints | Free の CPU の内。一覧の CPU と D1 は減る |

違反なし。Complexity Tracking は無し。

## Selections for Gate 1

[research.md](research.md) の S-01〜S-03。

- **S-01 置き場所**: A（おすすめ。紹介文の後、「行き方を調べる」の前に「旅程表に追加」の枠）／B（店名とタグのすぐ下）
- **S-02 ログインしていない人**: A（おすすめ。ログインすると足せることの一言と「ログイン」〈戻り先はこの詳細〉）／B（何も出さない）
- **S-03 欄の最初の値**: A（おすすめ。旅程表が1つだけならそれを選んでおく）／B（いつも「旅程表を選択」から）

**決まった（2026-12-20 Nao「66の2はなにも出さない　あとは両方おけ」）**: S-01 は A、S-02 は B、S-03 は A。

### Nao に知らせること

- C-037（新しい差分台帳の項目）は、この関門の答えの形で承認（2026-12-20）。
- おぢのシートの「追加」は変えない（F16。#68）。
- 旅程表が無い人が「旅程表を作成」から作った後は、旅程表の詳細へ移る（この店には戻らない）。
- 憲法は機能を1つずつ作る決まりだが、F15 は #53 の分け方（2026-12-20 Nao「並行可能なタスクは並行で」）で F16（#68）と並行で作る。触るアプリのファイルは重ならない。辞書・差分台帳・ROADMAP は、先にマージされたものの後に乗せ直す（差分台帳の番号は、F16 が先なら付け直す）。

## Project Structure

### Documentation (this feature)

```text
specs/015-detail-add-to-plan/
├── spec.md
├── plan.md
├── research.md
├── quickstart.md
├── checklists/
│   ├── requirements.md
│   └── review.md
└── tasks.md
```

軽めの spec なので、data-model.md と contracts/ は作らない（loader の値の変更と経路の戻り先は research.md の R-02〜R-04 に書いた）。

### Source Code (repository root)

```text
app/components/add-to-plan-form.tsx   # DetailAddToPlan を足す。送り方を共通のフックに切り出す
app/routes/izakaya.tsx                # loader が isLoggedIn・plans を返す。shouldRevalidate。枠を置く
app/routes/izakayas.tsx               # 欄と「追加」を外す
app/routes/izakaya-plans.tsx          # inline なしの失敗と未ログインの戻り先
app/lib/izakaya-list.server.ts        # 旅程表の文と plans を外す
app/i18n/ja.ts・en.ts                  # R-06 の文言
test/…                                # 単体テスト
e2e/…                                 # R-07
docs/architecture.md                  # 一覧と詳細の loader が返す値
```

### CI に足すもの

無し（今の `check`・`e2e` に入る）。

## Complexity Tracking

無し。
