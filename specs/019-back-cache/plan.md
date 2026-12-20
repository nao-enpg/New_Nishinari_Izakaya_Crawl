# Implementation Plan: 戻ったときに呼び直さない（F19）

**Branch**: `feat/f19-back-cache` | **Date**: 2026-12-20 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/019-back-cache/spec.md`（Parent roadmap: ROADMAP.md → entry F19。Issue #72、親 #53）

## Summary

居酒屋一覧・旅程表一覧・旅程表の詳細・マイページへブラウザの戻る・進むで来たときは、前に読んだ loader の値をタブのメモリから出し、サーバーへ `.data` を要求しない。送信が始まったら全部捨て、画面の読み直しで消え、決めた長さ（S-02）を過ぎたら使わない。HTTP のキャッシュは変えない。

作り方の要点（詳細は [research.md](research.md)）:

- **持つ・使う・捨てる**（R-01〜R-04）: `app/lib/back-cache.ts`（新しい）に、メモリの入れ物（新しいものから10件）・世代・`popstate` の印・持つ関数・使う関数・全部捨てる関数を置く。
- **4つの経路**（R-02・R-03）: `clientLoader`（当たれば持っている値、外れれば `serverLoader()`）と、描いた後に持つフック（`useRememberForBack`）を足す。
- **root**（R-03・R-04）: `shouldRevalidate` で当たる戻る・進むのときは読み直さない。送信が始まったら全部捨てる。移動が済んだら `popstate` の印を忘れる。
- **テスト**（R-07）: 単体テスト `test/back-cache.test.ts` を先に書く。E2E は `e2e/back-cache.spec.ts`。

## Technical Context

**Language/Version**: TypeScript 6.0。変えるのはブラウザで動く部分（経路の `clientLoader`・部品・root の `shouldRevalidate`）。CI は Node 26

**Primary Dependencies**: React Router 8.5（フレームワークモード、single fetch。`clientLoader`・`serverLoader`・`shouldRevalidate`・`useNavigation`・`useFetchers`・`location.key`）。**依存は足さない**

**Storage**: タブの JavaScript のメモリだけ（10件まで）。D1・応答のヘッダーは変えない（マイグレーションなし）

**Testing**: Vitest 5.1（`back-cache.ts` は DOM を使わない関数にし、`window` の部分を差し替えて試す）と Playwright（E2E のビルド。`.data` の要求を数える）

**Target Platform**: Cloudflare Workers（Free）とスマホのブラウザ（iPhone の Safari を含む。`popstate` と `history.state` は使える）

**Performance Goals**: 戻る・進むで当たるときの要求は0件（今は1件。一覧は全店を D1 から読む）

**Constraints**: 最初の表示（SSR）・見た目・文言は今のまま。P7 の C-3-2（一覧の HTML の `cf-cache-status` が `HIT` でない）を保つ

**Scale/Scope**: 変えるのは `app/root.tsx`・`app/routes/izakayas.tsx`・`plans.tsx`・`plan.tsx`・`profile.tsx` と、新しい `app/lib/back-cache.ts`。辞書は変えない

## Constitution Check

| 原則 | 照らした結果 |
| --- | --- |
| I. Legacy Parity | 現行（Turbo）は戻ると写しを出す（推定）。新しい実装の F1〜F18 は読み直している。差分台帳に C-038 を足す（関門1で承認）。マージ済みの spec は直さない（flow-forward） |
| II. Data Integrity on D1 | D1 は変えない。読む回数が減るだけ |
| III. Security & Privacy | 持つのは、今もブラウザに渡している loader の値だけ。メモリだけに持ち、ブラウザの保存・サーバーに出さない。ログイン・ログアウトは画面の読み直しなので消える。送信で全部捨てる |
| IV. Google の規約 | 写真・住所・営業時間は loader の値に無い（今のまま）。座標は今も渡している値を、最大で決めた長さ（S-02）メモリに持つだけ（30日の決まりに響かない）。Places UI Kit の部品の数は変わらない（R-06） |
| V. Bilingual | 新しい文言なし。言語の切り替えは画面の読み直しなので、前の言語の値は残らない（URL にも `locale` がある） |
| VI. Test Coverage | テストを先に書く（FR-010）。E2E は合成データだけ |
| Platform Constraints | 戻る・進むの要求が減る。外れたときは、`clientLoader` の経路の分と root の分が別の要求になる（1件 → 2件。root の loader は D1 を読まない。R-03）。Workers Free の1日 10 万件に近づく量ではない。依存を足さない |

違反なし。Complexity Tracking は無し。

## Selections for Gate 1

[research.md](research.md) の S-01・S-02。

- **S-01 前の結果を使うとき**: A（おすすめ。戻る・進むで同じ履歴の位置に来たときだけ）／B（同じ URL ならいつでも）
- **S-02 持つ長さ**: A（おすすめ。30分。送信・画面の読み直しでも捨てる）／B（時間では捨てない）／C（5分）

### Nao に知らせること

- 旅程表一覧・旅程表の詳細・マイページも、戻るたびに読み直していたので、同じく直す。
- 写真の場所の部品（Places UI Kit）は、戻ると今と同じく画面の中の分を作り直す。データを持っても数は変わらない（前の画面を残すのは範囲の外）。
- 当たらないとき（初めて開く・長さを過ぎた）は、要求が1件から2件に分かれる（React Router の決まり。root の分は D1 を読まない）。
- 差分台帳に C-038 を足す。見た目は変わらないので撮影は足さない。新しい文言も無い。F18（#71）と重なるのは ROADMAP・差分台帳の改訂履歴・STATUS と、`izakayas.tsx`（F18 はカード、F19 は loader の周り）なので、後にマージする方が乗せ直す。

## Project Structure

### Documentation (this feature)

```text
specs/019-back-cache/
├── spec.md
├── plan.md
├── research.md
├── quickstart.md
├── checklists/
│   └── requirements.md
└── tasks.md
```

軽めの spec なので、data-model.md と contracts/ は作らない（持つ形は research.md の R-01）。

### Source Code (repository root)

```text
app/lib/back-cache.ts          # 新しい: メモリの入れ物・世代・popstate の印・持つ・使う・捨てる・root の判定
app/root.tsx                   # shouldRevalidate（当たる戻る・進むは読み直さない）・送信で捨てる・移動が済んだら印を忘れる
app/routes/izakayas.tsx        # clientLoader と、描いた後に持つ
app/routes/plans.tsx           # 同じ
app/routes/plan.tsx            # 同じ
app/routes/profile.tsx         # 同じ
test/back-cache.test.ts        # 新しい: R-07 の単体テスト
e2e/back-cache.spec.ts         # 新しい: US1〜US3
docs/deviations.md             # C-038 と改訂履歴
docs/architecture.md           # 画面の移動とデータの読み込みに1行
```

### CI に足すもの

無し（今の `check`・`e2e` に入る）。

## Complexity Tracking

無し。
