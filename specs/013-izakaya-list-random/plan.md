# Implementation Plan: 居酒屋一覧のランダムな並び（F13）

**Branch**: `feat/f13-izakaya-list-random` | **Date**: 2026-12-19 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/013-izakaya-list-random/spec.md`（Parent roadmap: ROADMAP.md → entry F13。Issue #52）

## Summary

居酒屋一覧（`/izakayas`）の店を、開くたびに乱数の種で混ぜた並びで出す。種は URL の `random` に持ち、同じ種なら同じ並び。種の無い URL ではサーバーが種を決め、画面が動き出した後に URL に書き込む。「次の10件を表示」・言語の切り替え・検索とタグ・戻る・読み直しは種を保ち、一覧の外から開くと新しい種になる。地図のピンと近い10件は変えず、canonical・og:url と計測に種を入れない（C-032。2026-12-19 Nao 承認）。

作り方の要点（詳細は [research.md](research.md)）:

- **並び**（R-01・R-02・S-02）: loader が種を読む（無ければ決める）。D1 の文は `ORDER BY id` にし、取った店を、種と番号から決まるかぎの順に並べて返す（絞った店は全店の並びの中の順のまま）。loader の値に `seed` を足す。
- **URL**（R-03・R-04）: `random` を `shown` と同じやり方で置き換える関数を足す。動き出した後に今の URL へ種を書き込む（`replace`・loader を呼ばない）。一覧の中のリンクとフォーム、言語の切り替えに種を付ける。
- **変えないもの**（R-05・R-06）: canonical・og:url から `random` を除く。計測の許可リストは今のまま。近い10件の同じ距離は店の番号の順にする。
- **テスト**（R-07・S-01）: 単体テストと E2E。E2E のビルドだけ種を決まった値にして、本番と同じ流れを通す。

## Technical Context

**Language/Version**: TypeScript 6.0。実行は workerd とブラウザ。CI は Node 26

**Primary Dependencies**: React Router 8.5（`useNavigate` の `defaultShouldRevalidate`、`useRouteLoaderData`）。**依存は足さない**

**Storage**: D1。テーブル・列は変えない（マイグレーションなし）。一覧の店の文の `ORDER BY` だけを替える。ブラウザの保存は使わない（種は URL だけ）

**Testing**: Vitest 5.1（`@cloudflare/vitest-plugin`）と Playwright（E2E のビルド。S-01）

**Target Platform**: Cloudflare Workers（Free）。スマホ優先

**Performance Goals**: 一覧の CPU（F4 の S-08 の基準）を保つ。混ぜる処理は約185店で 0.1ms 未満の見込み

**Constraints**: 許可したパラメータだけを読む（憲法 III。`random` を足す）。canonical・計測に種を入れない

**Scale/Scope**: 変えるファイルは約8つ（`izakaya-search.ts`・新しい `seeded-shuffle.ts`・`izakaya-list.server.ts`・`routes/izakayas.tsx`・`locale-link.tsx`・`meta.ts`・`nearby.ts`・`wrangler.jsonc` の e2e）と、テスト

## Constitution Check

| 原則 | 照らした結果 |
| --- | --- |
| I. Legacy Parity | 並びの違いを差分台帳 C-032 に書いた（承認済み）。対応表は spec の Legacy Coverage |
| II. Data Integrity on D1 | 書き込みなし。トランザクション・連鎖削除なし。マイグレーションなし |
| III. Security & Privacy | `random` は形を決めて読む（`^[1-9][0-9]{0,8}$`）。種は秘密でも個人を示す値でもない。ログに足すものは無い |
| IV. Google の規約 | 写真の部品の数・保存するものは変えない |
| V. Bilingual | 新しい文言は無い。言語の切り替えで種を保つ |
| VI. Test Coverage | テストを先に書く（FR-010）。E2E は Google への通信と現在地を差し替える |
| Platform Constraints | Free の CPU の内（R-08）。依存を足さない |

違反なし。Complexity Tracking は無し。

## Selections for Gate 1

[research.md](research.md) の S-01・S-02。

- **S-01 E2E での種**: A（おすすめ。E2E のビルドだけ決まった種で、本番と同じ流れを通す）／B（E2E では混ぜない）
- **S-02 混ぜる前の並び**: A（おすすめ。店の番号の順）／B（今の表示順）

### Nao に知らせること

- F8 の E2E（`izakaya-list-more.spec.ts` など）は番号の順を前提にしているので、S-01 の A では期待の並びを混ぜる関数で作る形に直す。
- `sort_order`（表示順）は一覧では使わなくなる。

## Project Structure

### Documentation (this feature)

```text
specs/013-izakaya-list-random/
├── spec.md
├── plan.md
├── research.md
├── quickstart.md
├── checklists/
│   ├── requirements.md
│   └── review.md
└── tasks.md
```

軽めの spec なので、data-model.md と contracts/ は作らない（データの形の変更は loader の値に `seed` を足すだけで、この plan の「並び」に書いた）。

### Source Code (repository root)

```text
app/lib/izakaya-search.ts        # parseRandom・withRandom・withoutRandom・withoutListParams、izakayasHref に種
app/lib/seeded-shuffle.ts        # 新規。種で混ぜる（mulberry32 は app/lib/oji/random.ts から）
app/lib/izakaya-list.server.ts   # ORDER BY id、混ぜる
app/lib/nearby.ts                # 同じ距離は番号の順
app/lib/meta.ts                  # canonical・og:url から random も除く
app/lib/env.server.ts            # E2E の決まった種（S-01）
app/routes/izakayas.tsx          # loader の seed、URL への書き込み、リンクとフォームの種
app/components/locale-link.tsx   # 言語の切り替えに種
wrangler.jsonc                   # e2e の vars に LIST_SEED_FOR_TEST
test/…、e2e/…                    # テスト
docs/architecture.md             # 4 節の URL の互換表、10 節の計測
```

### CI に足すもの

無し（今の `check`・`e2e`・`legacy-sql` に入る）。

## Complexity Tracking

無し。
