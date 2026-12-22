# Implementation Plan: ヘッダーとボタンの管理画面らしさを抜く（F22）

**Branch**: `feat/f22-header-buttons` | **Date**: 2026-12-22 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/022-header-buttons/spec.md`（Parent roadmap: ROADMAP.md → entry F22。Issue #96）

## Summary

モックの案A（2026-12-22 Nao「案Aで」、太さは比べの1）の形にする: ヘッダーをジョッキの絵と光るサイト名の看板と丸い言語の切り替えにし、下の線をやめる。ボタンを枠の線から塗りの形に替え、カードの「詳細」「見る」を外し、旅程表の「編集」「削除」を「…」の中へ入れる。画面の中身・移動先・URL・サーバーは変えない。

作り方の要点（詳細は [research.md](research.md)）:

- **看板**（R-01）: 小さなジョッキの SVG の部品（新しい）とサイト名で1つのリンク。明るい側のシアンに弱い光。
- **言語の切り替え**（R-02）: 今の `LocaleSwitcher` を丸い枠にし、今の言語に `aria-current`。
- **ボタン**（R-03）: `ui/button.tsx` の `outline`・`destructive` を暗い塗りに、文字を普通の太さに。角は S-02。
- **カード**（R-04・R-05）: 「詳細」「見る」を外す。旅程表の名前をリンクに。持ち主の「編集」「削除」は `<details>` の「…」（S-03）。
- **テスト**（R-06）: 単体テストを先に。新しい E2E と、今の E2E のボタンの名前と置き場所の直し。

## Technical Context

**Language/Version**: TypeScript 6.0。変えるのは画面の部品と CSS だけ。CI は Node 26

**Primary Dependencies**: React Router 8.5、Tailwind CSS v4、shadcn/ui の Button と AlertDialog、lucide-react のアイコン（今あるもの）。**依存は足さない**

**Storage**: 無し（D1・loader・action・応答のヘッダーは変えない。マイグレーションなし）

**Testing**: Vitest 5.1（サーバーの描画。`test/card-link-cards.test.tsx` に倣う）と Playwright（E2E のビルド。スマホの幅）

**Target Platform**: Cloudflare Workers（Free）とスマホのブラウザ（iPhone の Safari を含む。`<details>` の開閉と flex だけを使う）

**Performance Goals**: 要求の数・読み込む量は今のまま（画像のファイルを足さない。ジョッキは HTML の中の SVG）

**Constraints**: docs/design.md の色の変数だけ。写真の部品の上に何も重ねない（憲法 IV）。JavaScript が無くても「編集」へ行ける。押せる大きさ 44px 以上

**Scale/Scope**: `site-header.tsx`・`locale-link.tsx`・`neon-jug.tsx`（新しい）・`ui/button.tsx`・`izakaya-card.tsx`・`favorite-button.tsx`・`plan-card.tsx`・`plan-item-card.tsx`・`izakaya-list-toolbar.tsx`・辞書・docs/design.md・テストと E2E

## Constitution Check

| 原則 | 照らした結果 |
| --- | --- |
| I. Legacy Parity | ヘッダーの見た目と言語の切り替え、ボタンの形、カードの「詳細」「見る」、旅程表の「編集」「削除」の置き場所が、現行（screens.md の S00・S02・S04・S07）と F9・F18 の形から変わる。差分台帳に C-042 を足す（関門1で承認）。C-030・C-039 の行は直さず、C-042 から参照する。マージ済みの spec は直さない（flow-forward） |
| II. Data Integrity on D1 | D1 は変えない |
| III. Security & Privacy | 移動先・フォーム・CSRF の確かめ・持ち主の確かめは今のまま。ブラウザに渡す値は増やさない |
| IV. Google の規約 | 写真の部品の上に、今の透明の覆い（C-039）のほかに見えるものを重ねない（「…」はカードの中が伸びる形。S-03 の A）。部品の数は変わらない。Google のログインのボタンはブランドの決まりのまま |
| V. Bilingual | 新しい文言（言語の枠の名前、「…」の名前）は日本語と英語を辞書に置く。使わない文言は外す |
| VI. Test Coverage | 単体テストを先に書く（FR-014）。E2E は合成データだけ |
| Platform Constraints | 要求・CPU は変わらない。依存を足さない |

違反なし。Complexity Tracking は無し。

## Selections for Gate 1

[research.md](research.md) の S-01〜S-06 と文言の案。

- **S-01 ヘッダーの地**: A（おすすめ。半透明の地とぼかしは残し、下の線だけやめる）／B（モックどおり下へ透ける）
- **S-02 ボタンの角**: A（おすすめ。全部のボタンを丸く。入力欄は 12px のまま）／B（12px のまま）
- **S-03 旅程表の「…」**: A（おすすめ。カードの中に「編集」「削除」の行が開く。JavaScript が無くても開ける）／B（下から出るシート）／C（「…」を使わず「編集」とごみ箱を並べる）
- **S-04 一覧の上の丸いボタン**: A（おすすめ。塗りにそろえる）／B（枠の線のまま）
- **S-05 画面の撮影**: A（おすすめ。スマホ5枚・パソコン1枚、日本語）／B（撮らない）
- **S-06 旅程表の詳細の店のカードの「詳細」**: A（おすすめ。外す）／B（残す）
- **文言の案**: research.md のテーブル

### Nao に知らせること

- ボタンの形は `ui/button.tsx` 1か所で替えるので、モックに無い画面（ログインの紹介の前後のボタン、おぢのシート、フォームの「戻る」、削除の確認の「キャンセル」、マイページの名前の編集とログアウト、画面の下の帯〈F7・F14〉の「旅程表を見る」などのボタン、一覧の「次の10件を表示」、居酒屋の詳細の旅程表に追加、旅程表の詳細の「Xに投稿」「居酒屋を追加」）のボタンも同じ塗りの形になる。Google のログインのボタンだけは、Google のブランドの決まりに合わせて今の枠の線のまま残す（R-03）。
- 副のボタンの地に新しい変数 `--button-surface`（#2b3251。今の2色を混ぜた色）を1つ足す。タグの札と見分けるため（R-03）。ジョッキの橙と黄は、ホーム画面のアイコンと同じ絵の色（R-01）。
- 今の E2E のうち「詳細」「見る」「編集」「削除」を押すもの（14 ファイルほど）を新しい形に合わせて直す。確かめる中身は変えない。
- 差分台帳に C-042 を足す。並行の #23 の PR とは辞書が重なりうるので、後に入る方を乗せ直す。

## Project Structure

### Documentation (this feature)

```text
specs/022-header-buttons/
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
app/components/neon-jug.tsx           # 新しい: 看板のジョッキの SVG（読み上げない）
app/components/site-header.tsx        # 看板・下の線をやめる（S-01）
app/components/locale-link.tsx        # 言語の切り替えの丸い枠と aria-current（R-02）
app/components/ui/button.tsx          # outline・destructive を塗りに、文字を普通の太さに、角（S-02）
app/components/izakaya-card.tsx       # 「詳細」を外す
app/components/favorite-button.tsx    # 塗りの丸い 44px のハート
app/components/plan-card.tsx          # 名前のリンク、「見る」を外す、持ち主の「…」（S-03）
app/components/plan-item-card.tsx     # 「詳細」を外す（S-06）
app/components/izakaya-list-toolbar.tsx  # 丸いボタンを塗りに（S-04）
app/i18n/ja.ts・en.ts                 # 新しい文言を足し、使わない文言を外す
docs/design.md                        # 2・4・5・6 の節を先に直す
docs/deviations.md                    # C-042 と改訂履歴
test/site-header.test.tsx             # 新しい: 看板と言語の切り替え
test/card-link-cards.test.tsx         # カードのボタン
test/node/contrast.test.ts            # 新しい色の組
e2e/header-buttons.spec.ts            # 新しい: US1・US3
e2e/*.spec.ts・e2e/helpers/*          # ボタンの名前と置き場所の直し
e2e/screenshots.spec.ts               # @f22 の6枚（S-05 の A）
```

### CI に足すもの

無し（今の `check`・`e2e` に入る）。

## Complexity Tracking

無し。
