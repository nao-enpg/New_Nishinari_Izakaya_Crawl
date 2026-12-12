# Implementation Plan: 営業時間と閉業（F6）

**Branch**: `feat/f6-opening-hours` | **Date**: 2026-12-12 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/006-opening-hours/spec.md`（Parent roadmap: ROADMAP.md → entry F6）

**Note**: This template is filled in by the `/speckit-plan` command; its definition describes the execution workflow.

## Summary

店の詳細ページに曜日ごとの1週間の営業時間を出し、全部の画面の写真の部品で評価・種類・価格帯を出さない。閉業と営業時間の情報が無い店の見せ方は Google の部品に任せ、自前では何もしない（clarify）。

作り方の要点:

- **取り方**（S-01・R-03）: Places UI Kit の詳しい版（Place Details。`gmp-place-details`）の子の要素 `gmp-place-opening-hours` で出す。今の Compact には置けない（R-01）。Places API (New) で取る案（B）は、Enterprise の単価とサーバー用のキーに上限が無いことで採らない。
- **詳細ページの組み方**（S-02・R-06）: 詳しい版に替えるか（A1）、今の Compact を残して営業時間だけの詳しい版を下に足すか（A2）を、`poc/staging` の試作で本物を見て決める。見る前のおすすめは A2（写真の見た目を今のカードと同じに保ち、営業時間だけを落とせる）。
- **写真の部品の中身**（R-04）: 子の要素の組を1つの関数で決め、単体テストで確かめる。カードは「写真・営業中かどうか・帰属」。評価・種類・価格帯・店名はどの組にも入れない。
- **失敗のとき**（R-07）: 写真の部品は今までどおり代替の画像。A2 の営業時間の部品は、その枠を出さないだけ。知らせは出さない。
- **費用**（R-02）: 月 500 PV で、A1 は増えない、A2 は UI Kit +150 件（合わせて約 3,575 件。無料枠 10,000）で $0。詳細以外の画面は増えない。新しい上限は付けない（clarify）。
- **変えないもの**（R-09）: D1・マイグレーション・Worker の入口と loader・ログ・CPU。npm の依存も足さない。

技術の比較と決定は [research.md](research.md)。**関門1の選択 S-01〜S-03** は、下の「Selections for Gate 1」。

## Technical Context

**Language/Version**: TypeScript 6.0（`package.json` で固定）。実行は workerd（Worker）とブラウザ。CI の検査の道具は Node 26

**Primary Dependencies**

- React Router 8.5、React 19.3（変えない）
- Places UI Kit（Maps JavaScript API の `places`。F4 の読み込み口 `app/lib/google/maps-loader.ts`。npm の依存は足さない）

**Storage**: 変えない（D1 のテーブル・列・マイグレーションは無し。ブラウザの保存も使わない）

**Testing**

- Vitest 5.1 と `@cloudflare/vitest-plugin`（子の要素の組の単体テスト。A2 なら営業時間の部品のサーバーの描画）
- Playwright（E2E のビルドで、偽の Google の部品。画面ごとの子の要素の組、詳細の営業時間の部品、失敗のとき、自前の文言を足さないこと〈US1 の3・4〉、ブラウザの保存〈SC-005〉）

**Target Platform**: Cloudflare Workers（Free）と、スマホ（iPhone の Safari、Android の Chrome）・パソコンのブラウザ

**Project Type**: Web アプリ（SSR の1つのプロジェクト）

**Performance Goals**: Worker の CPU は変わらない（部品はブラウザが作る）。詳細ページの部品は、今までどおり枠が画面に入ったときに作る

**Constraints**

- Google の値（営業時間・閉業・営業中かどうか）を保存もキャッシュもしない。帰属を隠さない。部品の上に何も重ねない。
- 評価・種類・価格帯・Google の表記の店名を、どの画面の部品にも入れない。写真を拡大させない。部品を詳細へのリンクにしない。
- 詳細以外の画面の Google の件数を増やさない。偽の Google を staging と本番のビルドに入れない。

**Scale/Scope**: 画面は6つ（居酒屋一覧・詳細・マイページのお気に入り・旅程表一覧・旅程表の詳細・マイページの旅程表）だが、変えるのは写真の部品（`app/components/place-photo.tsx`）と詳細ページ（`app/routes/izakaya.tsx`）。月 500 PV の見込み

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
| --- | --- | --- |
| I. Legacy Parity | 合格 | F6 は現行に無い追加（A-001）と、承認済みの変更（C-003 の (5)）だけ。spec の Legacy Coverage で A-001・C-003・C-011 を要件に対応させた。S-02 で決める詳細の見た目は、関門1の承認を受けてから差分台帳の A-001 に書く（下の「Selections for Gate 1」） |
| II. Data Integrity on D1 | 合格（対象なし） | D1 に触らない。マイグレーションも無い |
| III. Security & Privacy | 合格 | サーバーに新しい口も値も無い。ログに項目を足さない。ブラウザに渡すのは今までどおりブラウザ用のキーと place_id（載せている店だけ）。試作のページは staging の D1 から place_id を読んで出すだけで、値をコミットに入れない（R-06）。撮影とテストは合成データだけ |
| IV. Google Terms & External APIs | 合格 | 営業時間は部品が表示のたびに取り、保存もキャッシュもしない。帰属は部品が出し、隠さない。費用を見積もった（R-02。月 500 PV で $0）。Places API (New) を使わない（B を採らない）。部品は pre-GA で、失敗のときはその部分を落とす（R-07） |
| V. Bilingual ja/en | 合格 | 自前の文言を足さない（FR-012）。部品の文言は Google が表示中の言語で出す（R-08）。E2E で日本語と英語を確かめる |
| VI. Test Coverage | 合格 | 子の要素の組の単体テストを、tasks で実装の前に置く（R-04）。US1・US2 の主なシナリオごとに E2E（偽の部品。R-05）。偽の部品が staging と本番のビルドに無いことを、今の検査で確かめる |
| Technology & Platform | 合格 | 構成は憲法のテーブルのまま。依存を足さない。CPU・D1 は変わらない。Google の SKU を見積もった（R-02） |
| Workflow & Gates | 合格（関門1の前） | spec の `Input` に ROADMAP の ID がある。clarify は 2026-12-12 に1回（3問）で済んだ。範囲の変更（評価・種類・価格帯）は、先に ROADMAP を直した。S-02 は試作（R-06）の後に決め、関門1で S-01〜S-03 の承認、plan と tasks の独立したレビュー、analyze（CRITICAL と HIGH が無い）、チェックリストの印を受ける |

**Post-design re-check（Phase 1 の後）**: 合格。contracts と data-model で決めたこと（画面ごとの子の要素の組、偽の部品の名前と指示、失敗のときの見せ方）は、上の I〜VI の根拠に含めた。違反は無い。

- spec が「plan で決める」とした項目の決定は、research.md にある（取り方 S-01・R-03、費用 R-02、詳細の組み方 S-02・R-06、子の要素の組 R-04、偽の部品 R-05、失敗の扱い R-07）。

## Selections for Gate 1

中身と比べた案は [research.md](research.md)。

- **試作の直後（checklist の前）**: S-02 の結果に合わせて、plan・research・data-model・contracts・quickstart を直し、使わない案を消す。A2 なら、spec の「写真の場所に」の文（FR-001、US1 の本文・Independent Test・1、US2 の4）も「写真のすぐ下に」などに直す。直したところだけ、独立したレビューをもう一度受ける（research.md の R-06 の最後）。
- **関門1の承認を受けたら**: 下の「台帳」の列のとおり差分台帳を直し、spec の Assumptions の該当箇所に決定を写す。

| ID | 選択 | おすすめ | 台帳 |
| --- | --- | --- | --- |
| S-01 | 営業時間の取り方 | **A: Places UI Kit の詳しい版（Place Details）の子の要素で出す**。B（Places API (New) で取って自前で出す）は採らない（Enterprise の単価、サーバー用のキーに上限が無い、自前の帰属と見出しが要る） | A-001 の「（Places API、費用の上限つき）」を、選んだ方式に直す |
| S-02 | 詳細ページの組み方 | **`poc/staging` の試作（R-06）で、P1〜P4 を Nao が見てから決める**。見る前のおすすめは **A2**（今の Compact の写真を残し、その下に営業時間だけの詳しい版を置く。写真の見た目がカードと同じで、営業時間の部品だけを落とせる。詳細1回で UI Kit +1、月 500 PV で $0）。A2 の弱点は、営業時間の情報が無い店で中身の無い枠が出るおそれがあること（試作で必ず見る。出たら A1 を選ぶ理由になる）。営業中かどうかを写真と営業時間のどちらに置くか（P3 か P4 か）と、部品の幅の上限も、試作で決める | A-001 に詳細の見た目を書き足す |
| S-03 | 詳細ページの営業時間の置き場所（A2 のとき） | **写真のすぐ下**（店名 → 写真 → 営業時間 → タグ → 3つのボタン → 紹介文）。営業時間の部品も、枠が画面に入ったときに作る | 無し（A-001 の中） |

### Nao に知らせること（T7・憲法 IV）

- **費用**（R-02）: 月 500 PV で、A1 なら増えない。A2 なら Places UI Kit が約 150 件増え、合わせて約 3,575 件（無料枠 10,000）で $0。今の UI Kit の1日の上限の中で動く。上限に当たると、写真と営業時間が一緒に止まる（どちらも代替の画像か、その部分を出さないだけで、ページは動く）。
- **Workers Free**: CPU は変わらない（部品はブラウザが作る）。
- **依存**: 足さない。
- **Nao の作業**: (1) 試作を staging に出してスマホとパソコンで見る（R-06。`poc/staging` への push の許可と、「Deploy staging」を `poc/staging` で実行、見た後に main で出し直す）。(2) マージの後に staging で、本物の営業時間と、全部の画面に評価・種類・価格帯が出ないことを確かめる（quickstart の 6）。新しい設定や secret は無い。
- **実装の中で文案を出し、Nao が承認するもの**: 無い見込み（自前の文言を足さない。FR-012）。

## Project Structure

### Documentation (this feature)

```text
specs/006-opening-hours/
├── plan.md              # この文書
├── research.md          # 比べた案と決定（R-01〜R-10）
├── data-model.md        # 画面ごとの子の要素の組（データの変更は無い）
├── quickstart.md        # 確かめ方（試作・検査・E2E・撮影・マージの後）
├── contracts/
│   └── google.md        # 写真の部品と営業時間の部品、偽の部品（F4 の contracts/google.md の続き）
├── checklists/
│   └── requirements.md  # spec の自己点検
└── tasks.md             # /speckit-tasks が作る
```

### Source Code (repository root)

```text
app/
├── components/
│   ├── place-photo.tsx          # 子の要素の組を使う形に変える。詳細の組（A1 なら詳しい版）を受ける
│   └── place-opening-hours.tsx  # A2 のとき足す: 営業時間だけの詳しい版（画面に入ったときに作る。高さを取っておかない。失敗は部品を外す）
├── lib/google/
│   ├── place-elements.ts        # 新しく足す: 画面ごとの子の要素の組（単体テストの対象）
│   └── maps-loader.e2e.ts       # 偽の部品に gmp-place-details・gmp-place-opening-hours と、営業時間だけの失敗の指示を足す
└── routes/
    └── izakaya.tsx              # 詳細に営業時間の部品を置く（A2 のとき）
test/
├── place-elements.test.ts       # 子の要素の組の単体テスト（実装の前。部品の種類ごとに置ける子だけであることも）
├── place-opening-hours.test.tsx # A2 のとき足す: 営業時間の部品のサーバーの描画（設定が無ければ何も出さない。キーと gmp- を出さない）
└── place-photo.test.tsx         # 既にある: 組の名前（variant）を受ける形に合わせて直す
e2e/
├── opening-hours.spec.ts        # US1・US2 の E2E（6つの画面の子の要素、詳細の営業時間、失敗、自前の文言を足さないこと、ブラウザの保存、日本語と英語）
├── izakaya-detail.spec.ts       # 既にある: 詳細の部品の数と種類の確かめを、選んだ形に合わせて直す（A2 なら placeElements が2件、A1 なら gmp-place-details が1つ）
├── screenshots.spec.ts          # 既にある: F6 の撮影（@f6）を足す
└── helpers/
    ├── f4-screens.ts            # 既にある: settlePhotos を、写真の枠の中の偽の箱（e2e-place-photo か e2e-place-details）を数える形に直す
    └── f6-screens.ts            # F6 の撮影の状態を作る道具（F4 の道具を使い回せるなら足さない）
docs/
└── architecture.md              # 1・5・11 節を写し、版を 0.7 に上げる（R-10）
```

**Structure Decision**: 今の1つのプロジェクトのまま。足すアプリのファイルは、子の要素の組（`app/lib/google/place-elements.ts`）と、A2 のときの営業時間の部品（`app/components/place-opening-hours.tsx`）だけ。既にある E2E と撮影の道具は、上のとおり直す。試作のページは `poc/staging` にだけ置き、本線に入れない。

### CI に足すもの

- 足すジョブは無い。`check` と `e2e` が F6 のテストを流す。

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

違反は無い。注記しておくもの:

| 項目 | なぜ要るか | より簡単な案を採らない理由 |
| --- | --- | --- |
| 試作（`poc/staging`）で本物の部品を見てから S-02 を決める（R-06） | 詳しい版の見た目（コラージュ・ギャラリー・タブ・「Open in Maps」・高さ）が文書から分からず、F4・F5 で承認した写真の見た目を崩すおそれがある | 作ってからマージの後に見る形は、見た目が合わなかったときに、spec を作らない小さな修正では済まない（差分台帳と承認のやり直し）おそれがある |
| A2 では詳細に部品が2つになる（R-03） | 写真の見た目をカードと同じに保ち、営業時間だけを落とせる | A1（1つにまとめる）は件数が増えないが、写真の場所の見た目が変わるおそれがある。試作の結果で A1 を選んでもよい |
