# Implementation Plan: 居酒屋一覧の上の操作の整理（F20）

**Branch**: `feat/f20-izakaya-list-toolbar` | **Date**: 2026-12-20 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/020-izakaya-list-toolbar/spec.md`（Parent roadmap: ROADMAP.md → entry F20。Issue #73、親 #53）

## Summary

居酒屋一覧の上を、モックの案A（2026-12-20 Nao「案aで進めて」）の形にする: いつも開いている店名の検索の欄、「タグ」「近くの10件」「地図」のボタンの列、件数と今の条件（1つずつ外せる）の行。条件の中身・URL・地図・近い10件・段階表示・種・戻るの動きは変えない。

作り方の要点（詳細は [research.md](research.md)）:

- **部品**（R-01）: 一覧の上を `app/components/izakaya-list-toolbar.tsx`（新しい）に移す。状態と押したときの関数は `izakayas.tsx` に残す。
- **タグの開閉**（R-02）: 今と同じ `<details>`。列の先頭に置き、開いたときだけ列の幅いっぱいにする。
- **件数と条件の行**（R-03）: 件数・条件ごとの外すリンク・「すべて解除」。href は今の `izakayasHref`・`toggleTag`。
- **テスト**（R-05）: 単体テストを先に書く。新しい E2E と、今の E2E のボタンの名前と置き場所の直し。

## Technical Context

**Language/Version**: TypeScript 6.0。変えるのは画面の部品だけ。CI は Node 26

**Primary Dependencies**: React Router 8.5、Tailwind CSS v4、shadcn/ui の Button・Input、lucide-react のアイコン（今あるもの）。**依存は足さない**

**Storage**: 無し（D1・loader・応答のヘッダーは変えない。マイグレーションなし）

**Testing**: Vitest 5.1（サーバーの描画。`test/izakayas-page.test.tsx` に倣う）と Playwright（E2E のビルド。スマホの幅）

**Target Platform**: Cloudflare Workers（Free）とスマホのブラウザ（iPhone の Safari を含む。`<details>` の開閉と flex の折り返しだけを使う）

**Performance Goals**: 要求の数・読み込む量は今のまま（画面の部品の並べ替えだけ）

**Constraints**: JavaScript が無くても、店名の検索・タグ・条件を外すが動く。docs/design.md の色・光・角・押せる大きさ。スマホの幅で、最初の画面に店名の欄・3つのボタン・件数が入る（SC-001）

**Scale/Scope**: `app/routes/izakayas.tsx`・`app/components/izakaya-list-toolbar.tsx`（新しい）・辞書（`ja.ts`・`en.ts`）・テストと E2E

## Constitution Check

| 原則 | 照らした結果 |
| --- | --- |
| I. Legacy Parity | 一覧の上のボタンの並びと文言が現行（screens.md の S02）と変わる。差分台帳に C-040 を足す（関門1で承認）。Q-001 の「検索解除」「絞り込み解除」は条件ごとの外す・「すべて解除」に置き換える（C-040 に書く）。マージ済みの spec は直さない（flow-forward） |
| II. Data Integrity on D1 | D1 は変えない |
| III. Security & Privacy | 読む URL のパラメータは今のまま（許可したものだけ）。現在地は今のまま useRef だけ。ブラウザに渡す値は増やさない |
| IV. Google の規約 | 地図と写真の部品は今のまま。Places UI Kit の部品の数は変わらない |
| V. Bilingual | 新しい文言は日本語と英語を辞書に置く（research.md の文言の案。関門1で承認） |
| VI. Test Coverage | 単体テストを先に書く（FR-011）。E2E は合成データだけ |
| Platform Constraints | 要求・CPU は変わらない。依存を足さない |

違反なし。Complexity Tracking は無し。

## Selections for Gate 1

[research.md](research.md) の S-01〜S-05 と文言の案。

- **S-01 ボタンの列の並び**: A（おすすめ。「タグ」を先頭に）／B（モックどおり「タグ」を最後に）
- **S-02 条件の外し方**: A（おすすめ。条件ごとの外す＋2つ以上で「すべて解除」。今の2つの解除はやめる）／B（今の2つの解除を残す）
- **S-03 件数を上に出すか**: A（おすすめ。出す。0件も）／B（出さない）
- **S-04 「地図」のボタン**: A（おすすめ。文字は「地図」のまま、枠と光で開いていることを示す）／B（文字を替える）
- **S-05 画面の撮影**: A（おすすめ。スマホ・日本語の4枚を撮影のワークフローで1回）／B（撮らない）
- **文言の案**: research.md のテーブル

### Nao に知らせること

- 「運営のおすすめ」（#75）は扱わない（Nao が Issue を閉じた）。
- 一覧の上の作りが変わるので、今の E2E のうち一覧のボタンを押すもの（12 ファイルほど）を新しい形に合わせて直す。確かめる中身は変えない。
- 差分台帳に C-040 を足す。

## Project Structure

### Documentation (this feature)

```text
specs/020-izakaya-list-toolbar/
├── spec.md
├── plan.md
├── research.md
├── quickstart.md
├── checklists/
│   └── requirements.md
└── tasks.md
```

軽めの spec なので、data-model.md と contracts/ は作らない（画面の形は research.md と、モックの案A）。

### Source Code (repository root)

```text
app/components/izakaya-list-toolbar.tsx   # 新しい: 店名の検索・ボタンの列とタグの欄・件数と条件の行
app/routes/izakayas.tsx                   # 上の部分を新しい部品に替える（状態と関数は残す）
app/i18n/ja.ts・en.ts                     # 新しい文言を足し、使わない文言を外す
test/izakayas-page.test.tsx               # R-05 の単体テスト
e2e/izakaya-list-toolbar.spec.ts          # 新しい: US1・US2
e2e/*.spec.ts・e2e/helpers/*              # ボタンの名前と置き場所の直し
e2e/screenshots.spec.ts                   # @f20 の4枚（S-05 の A）
docs/deviations.md                        # C-040 と改訂履歴
docs/design.md                            # 光を付ける所に「開いている地図・近い10件のボタン、タグのボタン」
```

### CI に足すもの

無し（今の `check`・`e2e` に入る）。

## Complexity Tracking

無し。
