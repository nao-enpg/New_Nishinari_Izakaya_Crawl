# Implementation Plan: デザイン刷新（F9）

**Branch**: `feat/f9-design-refresh` | **Date**: 2026-12-14 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/009-design-refresh/spec.md`（Parent roadmap: ROADMAP.md → entry F9。Issue #15）

**Note**: This template is filled in by the `/speckit-plan` command; its definition describes the execution workflow.

## Summary

全部の画面を、落ち着いたネオンの暗い見た目にそろえ（C-029）、スマホは画面の下のナビ、パソコンはヘッダーに同じ4項目を置き（C-030）、ログインしていない人にはログインの画面で、ログインするとできることを紹介する（A-004）。トップ・一覧・詳細はモックの案2に合わせる。構成・文言・操作は今のまま（FR-015）。見た目の決まりは [docs/design.md](../../docs/design.md) に集め、以後の正にする（FR-016）。

作り方の要点:

- **道具は今のまま**（S-01・R-01）: Tailwind v4 と shadcn/ui の部品を使い続け、見た目の決まりを `app/app.css` の変数に集める。ライトの値と `prefers-color-scheme` の分岐を消し、`color-scheme: dark` にする。依存は足さない。
- **見出しの書体を1つ足す**（S-02）: 見出しだけ RocknRoll One（2026-12-15 Nao が15案から選んだ）。本文は BIZ UDPGothic のまま。CSP は変えない。
- **下のナビ**（R-03）: 新しい部品 `BottomNav`。スマホは下に貼り付き、パソコンはヘッダーに文字で並ぶ。F7 の帯はナビの上。ヘッダーは「サイト名＋言語」だけにし、ログアウトはマイページへ移す。
- **ログインの入口を `/login` にまとめる**（R-04）: ナビの「ログイン」と、ログインが要る操作の誘導を、全部ログインの画面へのリンクにする。戻り先の扱いは今のまま。
- **紹介のスライド**（S-04）: `/login` に、横にめくる4枚（CSS の scroll-snap。ライブラリなし）と、いつも見える Google のログインのボタン。JavaScript が無いと縦に積む。
- **写真の部品と地図**（R-02・S-03）: UI Kit は許された変数だけで暗くし、帰属は白。地図は同じ Map ID にダークのスタイルを足し（Nao）、作るときに `colorScheme: DARK`。
- **トップ・一覧・詳細**（R-05）: 案2の並べ方と見た目。中身・順・読み上げは今のまま（詳細はモックの順）。
- **撮影の決まり**（S-05）: 憲法の関門2の撮影を「スマホとパソコンの幅 × 日本語と英語」に改める。

比べた案と決定は [research.md](research.md)。**関門1の選択 S-01〜S-05** は下の「Selections for Gate 1」。

## Technical Context

**Language/Version**: TypeScript 6.0（`package.json` で固定）。実行は workerd（Worker）とブラウザ。CI の検査の道具は Node 26

**Primary Dependencies**

- React Router 8.5、Tailwind CSS 4.3（`@theme` の変数）、shadcn/ui（`app/components/ui/` の6つ）、lucide-react（印）
- Google Fonts（BIZ UDPGothic と、見出しの RocknRoll One）
- Maps JavaScript API（`colorScheme`。`core` のライブラリ）、Places UI Kit（CSS の変数）
- **依存は足さない**

**Storage**: D1。テーブル・列・文を変えない（マイグレーションなし）。ブラウザの保存は使わない（スライドの位置も残さない）

**Testing**

- Vitest 5.1（配色のコントラストのテーブル、ナビの項目の決め方）
- Playwright と axe（[quickstart.md](quickstart.md) の 1〜4。OS のライトとダークの両方の設定。合成データ。Google への通信は今の差し替え）

**Target Platform**: Cloudflare Workers（Free。CPU 10ms／要求）。スマホ（iPhone の Safari、Android の Chrome）を優先し、パソコンのブラウザでも使える

**Project Type**: Web アプリ（SSR の1つのプロジェクト）

**Performance Goals**

- 応答と D1 の往復は今と同じ。HTML の class が替わり、ナビの部品が1つ増えるだけ
- 書体: 見出しの書体の CSS と字形のファイル（画面にある文字の分だけ）が増える。描画は止めない（届くまでは端末の書体）
- 写真の部品の数は今の上限（最初の画面でスマホ 4・パソコン 12）のまま。地図は開いたときだけ読む

**Constraints**

- 構成・文言・操作・URL・要求で読む項目は変えない（FR-015）。変わるのは C-029・C-030・A-004 の分だけ
- 写真の部品は、許された変数と枠と帰属の色だけで変える。上に重ねない、リンクで包まない（憲法 IV、FR-013）
- CSP（architecture.md 7 節）の範囲に収める（Google Fonts の2つの先は今の許可の内）
- 撮影とテストは合成データだけ。紹介の絵も架空の店名

**Scale/Scope**

- 変える画面: 全部（トップ、居酒屋の一覧・詳細、旅程表の一覧・詳細・作成・編集・公開、マイページ、名前の編集、ログイン、問い合わせ、規約・プライバシー、エラーページ、404）
- 変える部品: `app/app.css`、`root.tsx`（書体・meta・ナビ）、`site-header.tsx`、`site-footer.tsx`、`action-notice-bar.tsx`（ナビの上へ）、`components/ui/` の6つ、カードの部品、`place-photo.tsx`（変数と帰属）、`izakaya-map.tsx`（`colorScheme`）、`login.tsx`（紹介）、`profile.tsx`（ログアウト）
- 足す部品: `bottom-nav.tsx`、`login-intro.tsx`（スライドと絵）
- 辞書のキー: ナビの4項目の名前、紹介の4枚の見出しと文、スライドの操作の名前（[data-model.md](data-model.md) の 3）

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
| --- | --- | --- |
| I. Legacy Parity | 合格 | 現行と違う見た目と振る舞いは C-029（暗い配色だけ）・C-030（下のナビ・ヘッダー）・A-004（ログインの画面の紹介）で、どれも 2026-12-14 に Nao が clarify で承認した。C-008（見た目の変更は可）の範囲。構成・文言・URL・操作は今のまま（spec の Legacy Coverage） |
| II. Data Integrity on D1 | 合格 | テーブル・列・文・書く処理を変えない |
| III. Security & Privacy | 合格 | ログアウトは今と同じ POST のフォーム（CSRF の確かめも同じ）を、マイページへ移すだけ。`return_to` の確かめは今の関数のまま。CSP は変えない。紹介の絵に実データを使わない |
| IV. Google Terms & External APIs | 合格 | 写真の部品は許された変数・枠・帰属の色（白）だけで変え、上に重ねず、子を変えない。作る数の上限・地図を開いたときだけ読む、は今のまま。地図のスタイルは Google Cloud の Map ID のスタイルで持つ |
| V. Bilingual ja/en | 合格 | ナビの名前・紹介の文・絵の中の文字を辞書のキーで日英に持つ。文案は実装の中で出し、関門2で Nao が承認する |
| VI. Test Coverage | 合格 | 配色の比とナビの項目の決め方の単体テスト、ナビ・紹介・入口・暗い地・UI Kit の変数・地図の `colorScheme` の E2E を、tasks で実装の前に置く（FR-017、research.md R-10）。今の E2E は確かめる中身を弱めない |
| Technology & Platform | 合格 | 構成は憲法のテーブルのまま。依存を足さない。D1 と Google の呼び出しを増やさない（R-09）。architecture.md の 5 節（レイアウトとテーマ。design.md を指す）を実装の PR で直す |
| Workflow & Gates | 合格（関門1の前。S-05 の承認が条件） | spec の `Input` に ROADMAP の ID（F9）がある。clarify は2回とも 2026-12-14 に Nao が決めた。S-05 は憲法の関門2の撮影の文の改定で、この PR で改め、Nao の承認で確定する（憲法の「改定」の決まり。作成済みの spec への影響は無い） |

**Post-design re-check（Phase 1 の後）**: 合格。data-model・contracts で決めたこと（配色の変数、ナビの項目、紹介のスライド、ログインの入口、UI Kit の変数、地図の `colorScheme`）は、上の I〜VI の根拠に含めた。違反は無い。

## Selections for Gate 1

中身と比べた案は [research.md](research.md)。

| ID | 選択 | おすすめ | 台帳 |
| --- | --- | --- | --- |
| S-01 | 見た目の作り方 | **Tailwind v4 と shadcn/ui の部品を使い続け、見た目の決まりを `app/app.css` の変数に集める**。管理画面らしさは変数と部品の class で消す。依存を足さない | C-008 |
| S-02 | 見出しの書体 | **L: RocknRoll One**（2026-12-15 Nao が候補 A〜O の15案から選んだ。見出しだけ。本文は BIZ UDPGothic のまま。無い文字は BIZ UDPGothic で出る） | C-008 |
| S-03 | 地図の暗いスタイル | **今の Map ID にダークのスタイルを足し（Nao が Google Cloud で作る）、地図を作るときに `colorScheme: DARK`**。Map ID は替えない | C-029 |
| S-04 | 紹介のスライドの作り | **ライブラリを足さず、CSS の scroll-snap と前後のボタンで作る**。勝手には送らない。JavaScript が無いと縦に積む | A-004 |
| S-05 | 画面の撮影の決まり | **憲法の関門2の撮影を「スマホとパソコンの幅 × 日本語と英語」に改める**（ライトが無くなるため）。憲法 1.1.0、`docs/plan.md` 第2章も同じに | C-029 |

### Nao に知らせること

- **ヘッダーの「Googleログイン」は無くなる**（C-030）: 今はヘッダーのボタンを押すとその場でログインが始まる。F9 からは、ナビの「ログイン」でログインの画面へ移り、紹介を見てから Google のボタンを押す（1回多くなる。A-004 で承認済み）。
- **ログアウトはマイページの中**（C-030）: 動き（JavaScript が無くても動く POST）は今のまま。
- **スマホで入力中はナビを隠す**（R-03）: キーボードが出ている間、ナビが入力欄を隠さないため。
- **地図のダークのスタイルは Nao の作業**（S-03）: Google Cloud のコンソールで、地図のスタイルを「ダーク」で作り、今の Map ID（staging と、本番の準備で作るもの）に付ける。手順は quickstart.md の 5。作るまでの間は、地図はライトのスタイルのまま出る（壊れない）。
- **費用**: D1・Places UI Kit・Map loads は増えない。地図のスタイルを付けて費用が増えないかは、Google の料金の説明でまだ確かめていない（作る前に Nao と確かめる）。
- **文言**: ナビの名前・紹介の4枚の文（日英）は、実装の中で文案を出し、関門2で承認をもらう。
- **Nao の作業（マージの後）**: staging で、スマホの実機のナビの見え方（iPhone の下の端）、入力中にナビが隠れること、地図のダーク、写真の部品の見た目と帰属、本物の Google ログインまでの流れを確かめる（quickstart.md の 6）。

## Project Structure

### Documentation (this feature)

```text
specs/009-design-refresh/
├── spec.md
├── plan.md              # この文書
├── research.md          # 比較と決定（S-01〜S-05、R-01〜R-10）
├── data-model.md        # 配色の変数、ナビの項目、紹介のスライド、辞書のキー
├── quickstart.md        # 確かめ方（1〜4 はマージの前、5 は Nao の準備、6 はマージの後）
├── contracts/
│   └── screens.md       # 画面ごとの見た目と並べ方、ナビ・紹介・入口の決まり
├── checklists/
│   ├── requirements.md  # spec の自己点検（全項目済み）
│   └── review.md        # /speckit-checklist で作る（Nao が印を付ける）
└── tasks.md             # /speckit-tasks で作る

docs/design.md           # 画面の見た目の決まり（この plan で作った。以後の正）
```

### Source Code (repository root)

```text
app/
├── app.css                       # 配色・光・書体・角の丸みの変数。暗い配色だけに
├── root.tsx                      # 見出しの書体、color-scheme と theme-color の meta、BottomNav
├── components/
│   ├── bottom-nav.tsx            # 新: 下のナビ（スマホ）とヘッダーの4項目（パソコン）
│   ├── login-intro.tsx           # 新: ログインの画面の紹介のスライドと絵（SVG）
│   ├── site-header.tsx           # サイト名と言語だけに（パソコンは BottomNav の文字の版を中に。下の版は header の外）
│   ├── site-footer.tsx           # 暗い地に
│   ├── action-notice-bar.tsx     # bottom と scroll-padding に --nav-offset を足す
│   ├── izakaya-card.tsx・plan-card.tsx・plan-item-card.tsx  # カードの見た目
│   ├── place-photo.tsx           # 枠に color-scheme: dark と UI Kit の変数、帰属は白
│   ├── izakaya-map.tsx           # 地図を作るときに colorScheme: "DARK"（core は読まない）
│   ├── login-button.tsx          # LoginButton を消し、LoginStartButton を /login へのリンクに
│   └── ui/*.tsx                  # ボタン・入力欄・カードなどの見た目
├── routes/
│   ├── home.tsx                  # 案2のトップ
│   ├── izakayas.tsx・izakaya.tsx # 案2の一覧と詳細
│   ├── login.tsx                 # 紹介のスライドを足す
│   └── profile.tsx               # ログアウトのフォームを中へ
├── i18n/ja.ts・en.ts             # ナビ・紹介のキー
├── lib/nav-items.ts              # 新: ナビの項目の決め方（ログインの有無・今いる画面・戻り先）
└── lib/google/maps-types.ts・maps-loader.e2e.ts  # MapOptions に colorScheme、偽物が記録する
test/node/contrast.test.ts        # ダークのテーブルだけに、design.md の組を全部（16進も読む）。app/ に dark: が無いこと
e2e/                              # bottom-nav・login-intro・dark-theme の spec を足す。helpers/login.ts に loginViaNav・logoutViaProfile を作り、ヘッダーのログインを使う約30ファイルを替える
.specify/memory/constitution.md   # S-05 の改定（1.1.0）
docs/plan.md・docs/architecture.md # 撮影の文（S-05）と 5 節（design.md を指す）
```

### CI に足すもの

無い（今の型チェック・禁止パターンの検査・テスト・ビルドのまま）。

## Complexity Tracking

憲法の違反は無いので、空。
