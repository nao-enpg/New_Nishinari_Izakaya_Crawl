# Implementation Plan: 西成おぢのおすすめに戻れる（F16）

**Branch**: `feat/f16-oji-return` | **Date**: 2026-12-20 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/016-oji-return/spec.md`（Parent roadmap: ROADMAP.md → entry F16。Issue #68、親 #53）

## Summary

おぢのおすすめの結果から画面を移った後、ブラウザで同じ一覧（同じ履歴の位置）に戻ると、シートを開いて同じ結果を出す。結果はブラウザのタブの中（`sessionStorage`）に持ち、相談の口と Gemini は呼び直さない。自分で閉じた・新しい相談を始めた・ログアウトしたら捨てる。「追加」は F14 のまま。

作り方の要点（詳細は [research.md](research.md)）:

- **持つ値**（R-01）: `app/lib/oji/return-state.ts`（新しい）に、持つ値の型・作る関数・読む関数（形の確かめ）・開き直すかの決まり・`sessionStorage` の読み書き（例外は黙って捨てる）を置く。
- **書く・捨てる**（R-02）: `oji-sheet.tsx` がおすすめの状態になったときと「詳細を見る」で書き、新しい相談で捨てる。`oji-button.tsx` が自分で閉じたときとログインしていないときに捨てる。
- **開き直す**（R-03）: `oji-button.tsx` が画面の移動とハイドレーションの後に読み、合えば開いて状態を渡す。`useOjiConsultation` は渡された状態で始める（口を呼ばない）。
- **フォーカス**（R-04）: `onOpenAutoFocus` を止め、押した「詳細を見る」のリンクへ。
- **テスト**（R-06）: 単体テストと部品のテストを先に書く。E2E は `e2e/oji-return.spec.ts`。

## Technical Context

**Language/Version**: TypeScript 6.0。実行はブラウザ（変えるのは画面の部品だけ）。CI は Node 26

**Primary Dependencies**: React Router 8.5（`useLocation` の `key`）、Radix の Sheet（`onOpenAutoFocus`）。**依存は足さない**

**Storage**: ブラウザの `sessionStorage`（1つの鍵、数 KB）。D1 は変えない（マイグレーションなし）

**Testing**: Vitest 5.1（部品は今の `oji-sheet*.test.tsx` と同じ作り）と Playwright（E2E のビルド。差し替えの Gemini）

**Target Platform**: Cloudflare Workers（Free）とスマホのブラウザ（iPhone の Safari を含む。`sessionStorage` と `history.state` は使える）

**Performance Goals**: 戻ったときの要求は0件（今は新しい相談で Gemini を数回呼ぶ）

**Constraints**: シートの見た目・読み上げは今のまま。押せる大きさ 44px。おぢの文は文字としてだけ出す

**Scale/Scope**: 変えるのは `app/components/oji-button.tsx`・`app/components/oji-sheet.tsx` と、新しい `app/lib/oji/return-state.ts`。辞書は変えない（新しい文言なし）

## Constitution Check

| 原則 | 照らした結果 |
| --- | --- |
| I. Legacy Parity | 現行におぢは無い。新しい実装で足した A-005 の「一時的なやりとり」を替えるので、差分台帳 A-005 に Issue #68 の変更を書く（関門1で承認）。F10 の spec は直さない（flow-forward） |
| II. Data Integrity on D1 | D1・相談の記録は変えない |
| III. Security & Privacy | 持つ値は決めた値だけ（メール・ユーザーの番号・セッションなし。SC-005 の単体テスト）。タブの中だけに持ち、サーバーに送らない。読むときに形を確かめる。ログアウトで捨てる。おぢの文は文字として出す（今のまま） |
| IV. Google の規約 | 店の写真・住所・営業時間は持たない（店名と理由と番号だけ。自前のデータと Gemini の文） |
| V. Bilingual | 新しい文言なし。持った言語と画面の言語が違えば開かない |
| VI. Test Coverage | テストを先に書く（FR-012）。E2E は合成データだけ |
| Platform Constraints | 要求が減る。依存を足さない |

違反なし。Complexity Tracking は無し。

## Selections for Gate 1

[research.md](research.md) の S-01〜S-03。

- **S-01 戻り方**: A（おすすめ。タブの中に結果を持ち、戻ったらシートを開く）／B（詳細をシートの中に出す）／C（詳細を別のタブで開く）
- **S-02 いつ開き直すか**: A（おすすめ。結果を出していた一覧の同じ履歴の位置に戻ったら。戻る・進む・読み直し）／B（「詳細を見る」から戻ったときだけ）
- **S-03 戻ったときのフォーカス**: A（おすすめ。押した「詳細を見る」のリンクへ）／B（いつもおすすめの見出しへ）

### Nao に知らせること

- 「追加」でシートと結果が残るのは F14 で済んでいる。F16 では、戻ったシートでも同じに動くことだけを確かめる。
- 結果はそのタブを閉じると消える。ほかのタブ・ほかの端末には出ない。
- 画面の見た目は変わらないので、撮影は足さない。新しい文言も無い。
- 差分台帳は A-005 に書き足す（C 表の行は足さない）。F15（#66）と重なるのは ROADMAP・差分台帳の改訂履歴・STATUS なので、後にマージする方が乗せ直す。

## Project Structure

### Documentation (this feature)

```text
specs/016-oji-return/
├── spec.md
├── plan.md
├── research.md
├── quickstart.md
├── checklists/
│   └── requirements.md
└── tasks.md
```

軽めの spec なので、data-model.md と contracts/ は作らない（持つ値の形は research.md の R-01）。

### Source Code (repository root)

```text
app/lib/oji/return-state.ts        # 新しい: 持つ値の型・作る・読む・開き直すかの決まり・sessionStorage の読み書き
app/components/oji-sheet.tsx        # 渡された状態で始める・書く・新しい相談で捨てる・「詳細を見る」で書く・フォーカス
app/components/oji-button.tsx       # 画面の移動で読んで開き直す・自分で閉じたら捨てる・ログインしていなければ捨てる
test/oji-return-state.test.ts       # 新しい: R-06 の単体テスト
test/oji-sheet-return.test.tsx      # 新しい: 渡した状態で口を呼ばない・書く・捨てる
test/oji-button.test.tsx            # 開き直すかの決まりの部品の側（今のものに足す）
e2e/oji-return.spec.ts              # 新しい: US1・US2
docs/deviations.md                  # A-005 に Issue #68 の変更、改訂履歴
docs/architecture.md                # おぢの節に、ブラウザに持つ値を1行
```

### CI に足すもの

無し（今の `check`・`e2e` に入る）。

## Complexity Tracking

無し。
