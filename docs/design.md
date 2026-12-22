# 画面の見た目の決まり（design）

F9（`specs/009-design-refresh/`）で決めた、全部の画面の見た目の正。画面の見た目を変えるときは、先にこの文書を直す。システムの作りは `docs/architecture.md`（5 節がこの文書を指す）。

- コンセプト: **落ち着いたネオン**。夜の西成の路地のような深い藍の暗い地に、控えめなシアンの光を、操作したところにだけ差す。写真を大きく、余白を多く。スマホが先、パソコンはその広がり。
- 暗い配色だけ（C-029）。OS のライト・ダークの設定によらない。
- 決めた元: Issue #15、モックの案2（2026-12-14 Nao が決定）、F9 の spec の Clarifications。

## 1. 配色

値は `app/app.css` の `:root` の変数に置く。コントラストの比は地 `--background`（#07091a）とカード `--card`（#0b0f24）に対して。

| 役割 | 変数 | 値 | 比（地／カード） | 使う所 |
| --- | --- | --- | --- | --- |
| 地 | `--background` | #07091a | — | 全部の画面の地 |
| カード | `--card` | #0b0f24 | — | 店・旅程表のカード、写真の部品の地、入口のカード |
| 入力欄の地 | `--input-surface` | #11162e | — | 検索の欄、入力欄 |
| 文字 | `--foreground` | #eef1f8 | 17.5 ／ 16.8 | 本文・見出し |
| 弱い文字 | `--muted-foreground` | #9aa6c2 | 8.1 ／ 7.8 | 説明・件数・タグ・ナビの選んでいない項目 |
| 差し色（シアン） | `--primary` | #4cc9e8 | 10.2 ／ 9.8 | リンク・主なボタンの地・今いるナビの項目・フォーカスの輪 |
| 差し色の明るい側 | `--primary-strong` | #8fe0f3 | 13.3 ／ 12.8 | 光る文字（今いるナビの文字、入口の名前） |
| 主なボタンの文字 | `--primary-foreground` | #07091a | 10.2（シアンの上） | シアンの地のボタンの文字 |
| アクセント（桃） | `--accent-neon` | #f07ab4 | 7.7 ／ 7.4 | ハートが入っているとき だけ |
| 飾りの線 | `--border` | #2a3256 | 1.6（飾り） | カードの枠・区切りの線（情報を持たない線だけ） |
| 操作の部品の枠 | `--input` | #5f6b9a | 3.8 ／ 3.7 | 入力欄・outline のボタンの枠（WCAG 1.4.11 の 3:1） |
| 失敗 | `--destructive` | #ff8a8a | 8.7 ／ 8.4 | 欄の誤り・削除の文字 |
| カードの文字 | `--card-foreground` ／ `--popover-foreground` | #eef1f8 | — ／ 16.8 | `--foreground` と同じ |
| 浮かぶ枠 | `--popover` | #0b0f24 | — | `--card` と同じ |
| 弱い地 | `--muted` | #11162e | — | `--input-surface` と同じ。弱い文字は 7.3 |
| タグの地 | `--secondary` | #1a2142 | — | タグ・副のボタンの地 |
| タグの文字 | `--secondary-foreground` | #d6dcef | 11.5（タグの地の上） | タグの文字 |
| 押す前の地（shadcn） | `--accent` | #1a2142 | — | メニューなどで指した項目の地。桃の `--accent-neon` とは別 |
| 押す前の文字（shadcn） | `--accent-foreground` | #eef1f8 | 13.9（`--accent` の上） | 同上 |
| フォーカスの輪 | `--ring` | #4cc9e8 | 10.2 ／ 9.8（入力欄の地 9.2） | 2px の輪と地の色の 2px の隙間（R-07）。今の `ring-ring/50`・`outline-ring/50` は使わない |
| ヘッダーの地 | `--header-background` | #07091a の 85% | — | 文字は 17.0 以上 |
| 写真の上の地 | `--photo-scrim` ／ `--photo-foreground` ／ `--photo-focus` ／ `--photo-focus-shadow` | 今の値のまま | 今のテストのまま | 写真の上の文字と輪 |

- 入力欄の地（#11162e）の上: 文字 15.8、弱い文字 7.3、シアン 9.2、桃 6.9、`--input` の枠 3.4。

- フラッシュと画面の下の帯（F7）の4種類（success・danger・notice・alert）は、地を暗い色、文字を明るい色にした今のダークの値を使い続け、比は 4.5:1 以上（`test/node/contrast.test.ts`）。
- 写真の上の文字は、今と同じく半透明の暗い地（`--photo-scrim`）か、下側を暗くするぼかしの上に置く。

## 2. 光（ネオン）

- 光は2種類だけ（`app/app.css` の `:root`）: 弱い `--glow-soft`（`0 0 8px #4cc9e859`。シアン 35%）と、中 `--glow`（`0 0 14px #4cc9e88c`。シアン 55%）。
- 付ける所:

| 所 | 光 | 付け方 |
| --- | --- | --- |
| 今いるナビの項目 | 中 | 文字に `text-shadow`、アイコンに `filter: drop-shadow()`（`bottom-nav.tsx`） |
| 選んだタグ | 弱い | `box-shadow`（シアンの枠と一緒に。`izakaya-list-toolbar.tsx`） |
| 一覧の上のボタン（タグを選んでいる「タグ」・開いている「地図」・近い10件を出している「近くの10件」。F20） | 弱い | `box-shadow`（シアンの枠と一緒に。`izakaya-list-toolbar.tsx`） |
| フォーカスの輪 | 弱い | `:focus-visible` の `box-shadow`（`app/app.css` の base の層） |
| トップの見出し | 弱い | `text-shadow`（`home.tsx`） |
| 並べ替えでつかんでいる店 | 中 | `box-shadow`（破線の枠と一緒に。`plan-item-card.tsx`） |

- **ボタン・カード・本文には付けない**（トップの入口のカードにも付けない）。
- 光で読みやすさを足さない（文字の色そのもので比を満たす）。
- 動きを減らす設定では、光の明滅とふわっと出る動きを止める。

## 3. 書体

| 用途 | 書体 | 太さ |
| --- | --- | --- |
| 本文・入力欄・ボタン・ナビの文字 | BIZ UDPGothic | 400・700 |
| 見出し（サイト名・h1〜h3・入口の名前・店の名前） | **RocknRoll One**（2026-12-15 Nao が候補 A〜O から選んだ） | 400 だけ（`font-synthesis: none` で偽の太字を作らない） |

- 見出しの書体に無い文字（まれな漢字など）は、次の BIZ UDPGothic で出る。長い店名は折り返し、字間は詰めない。
- どちらも Google Fonts から、描画を止めずに読む（`app/root.tsx`）。届くまでと届かないときは、端末の日本語の書体（Hiragino Sans など）。
- 文字の大きさ（スマホ）: 本文 16px、小さい文字 13px（これより小さくしない）、h1 28px、h2 22px、h3 18px、トップの見出し 32px（パソコンの幅 44px）、ログインの画面とマイページの一番下のリンクの文字 13px。行の高さは本文 1.7、見出し 1.25。

## 4. 余白・角の丸み・影

- 余白は 4px の倍数。画面の左右 16px、カードの中 16px、カードとカードの間 12px、節と節の間 32px。
- 角の丸み:

| 部品 | 丸み | 書く所 |
| --- | --- | --- |
| ボタン・入力欄（基準） | 12px | `app/app.css` の `--radius: 0.75rem`（`rounded-lg`）。`--radius-sm`〜`--radius-4xl` はこれの倍率 |
| 居酒屋一覧の上のボタンの列（「タグ」「近くの10件」「地図」）と条件を外すボタン（F20。モックの案A） | 丸い（`rounded-full`） | `izakaya-list-toolbar.tsx` |
| カード（店・旅程表・入口・紹介の各枚・開閉の欄・写真の上の枠） | 20px | 部品に直に書く（`ui/card.tsx` の `rounded-[1.25rem]`、ほかは `rounded-[20px]`）。基準の倍率では 20px にならないため |
| 写真の部品の枠 | 16px | `app/app.css` の `.place-photo-frame` と、その中の部品の要素の両方 |
| タグ・ヘッダーのナビの項目・紹介の点 | 999px（丸） | `rounded-full` |

- 影は使わない（暗い地では効かない）。重なりは地の明るさと線で分ける。`box-shadow` は 2 の光のためだけに使う。

## 5. 部品の決まり

- **ボタン**（`app/components/ui/button.tsx`）:

| 種類（`variant`） | 見た目 | 指したとき |
| --- | --- | --- |
| 主なボタン（`default`） | シアン（`--primary`）の地に暗い文字（`--primary-foreground`） | 地を明るい側のシアン（`--primary-strong`） |
| 副のボタン（`outline`） | 透明の地、`--input` の枠、`--foreground` の文字（親の色を継がない。写真の上の枠の中でも読める） | 地を `--input-surface` |
| 削除（`destructive`） | 副のボタンと同じ透明の地と `--input` の枠に、失敗の色（`--destructive`）の文字。地を赤く塗らない | 地に失敗の色の 10% |
| タグの形（`secondary`）・地の無いボタン（`ghost`）・リンクの形（`link`） | `--secondary` の地 ／ 透明 ／ シアンの文字 | — |

  - 高さは `default`・`lg` が 44px、`icon`・`icon-lg` が 44×44px（押せる大きさ）。`xs`・`sm`・`icon-xs`・`icon-sm` は shadcn/ui の既定の大きさのまま。
  - 旅程表の削除と店を外すのボタン（`delete-button.tsx`）は `destructive`。
- **入力欄**（`ui/input.tsx`）: `--input-surface` の地、`--input` の枠、角 12px、高さ 44px（ボタンとそろえる）、フォーカスで輪。欄の誤り（`aria-invalid`）は枠を失敗の色にする。欄の下の理由と残りの文字数（F7）は今のまま。
- **カード**（`ui/card.tsx`、店のカード `izakaya-card.tsx`・旅程表の店のカード `plan-item-card.tsx`）: `--card` の地、`--border` の線、角 20px、中の余白 16px（`size="sm"` は 12px）。影と光は付けない。白い地のカードは作らない。押せるカード（居酒屋のカード・旅程表のカード・旅程表の載せている店のカード。F18。`specs/018-card-link/`）は、マウスで指したときに枠の線をシアン（`--primary`）にし、指の形のカーソルにする（ドラッグできる旅程表の詳細の持ち主のカードは、つかむ形のカーソルのまま）。動かさない・影を付けない。
- **写真の上の枠**（問い合わせ・ログイン・マイページ・名前の編集）: 写真の背景の上に `--photo-scrim` の半透明の地、角 20px、`--border` の線、影なし。文字は `--photo-foreground`。
- **タグ**: 丸い角の小さな札。選んだタグは今のチェックの印を残し、シアンの枠と弱い光を足す（色だけで見分けさせない）。
- **フォーカスの輪**: `app/app.css` の base の層の `:focus-visible` だけで付ける（`outline: 2px solid var(--ring)`、`outline-offset: 2px`、`box-shadow: 0 0 0 2px var(--background), var(--glow-soft)`）。`outline-offset` の隙間を広がり 2px の box-shadow で地の色に塗るので、写真の上の半透明の枠の中でも、写真のカード（トップの入口）でも、シアンの輪と地の色の隙間の2色になる。光は輪の外側に出る。部品の側で `outline` を消さない。今の半透明の輪（`ring-ring/50`・`outline-ring/50`）は、地の上で 3:1 ぎりぎりなので使わない。F1〜F8 の写真の上の2色の輪（`--photo-focus`・`--photo-focus-shadow`）は変数だけ残し、今これを使う部品は無い（写真のカードに戻したトップの入口のカードも base の輪を使う）。
- **見出し**: base の層で h1〜h3・サイト名・入口の名前・店の名前に見出しの書体を付ける。`font-bold` は付けない（太さが1つのため）。
- **並べ替え（旅程表）**: つかんでいる店は、シアンの 2px の破線の枠と中の光（`--glow`）。破線の形があるので、色だけに頼らない。落とす場所は、つかんだカードそのものがそこへ動いて示し、ほかのカードはずれて空く（dnd-kit の並べ替えの動き。別の線は描かない。影と不透明度は使わない）。下のナビの近くまで動かしたときは、今の端の自動スクロールのまま（`<body>` の下の空きに `--nav-offset` があるので、最後の店の下にも落とせる）。
- **順番の数字（旅程表の詳細）**: 店のカードの店名の左に、丸い札（直径 28px、シアン〈`--primary`〉の 2px の線、地は透明、数字はカードの文字の色・太字・等幅の数字）で 1 からの順番を出す。読み上げない（`aria-hidden`）。数字の色にシアンを使わないのは、カードの地の上の小さい文字のコントラストを確かにするため（`plan-item-card.tsx`。Issue #93、差分台帳 C-041）。
- **アイコン**: lucide、線の太さ 1.75。飾りのアイコンは読み上げない（`aria-hidden`）。
- **トップの入口のカード**（`home.tsx` の `TopCard`）: 写真のカード。写真は CSS の背景（`app/app.css` の `.bg-photo-beer`・`.bg-photo-cheers`。「呑みに行く」はビール、「呑み計画を立てる」は乾杯。9）を `bg-cover bg-center` で敷き、届く前と届かないときは `--card` の地。カードの下側に `--photo-scrim` の半透明の地（角 12px）を置き、その上に名前（見出しの書体）と説明を `--photo-foreground` で載せる（写真が白でも黒でも読める。1 の「写真の上の地」）。`--border` の線・角 20px・最小の高さ 176px（パソコンの幅 224px）。指したときは線をシアン（`--primary`）にし、動きを減らす設定でなければ少し上へ動かす（`motion-safe:`。動かすのは transform だけで、フォーカスの輪は動かさない）。光と影は付けない。フォーカスの輪はほかと同じ base の層の輪（隙間を地の色に固めるので、写真の明るさに左右されない）。スマホは縦に2枚、パソコンは横に2枚。アイコンと矢印は付けない（写真が主役）。
- **フッター**: 出さない（どの画面にも。FR-021、C-031。スマホで見える範囲を広く取るため）。X での共有と ©（コピーライト）も、どこにも出さない。
- **サイトの情報へのリンク**（`legal-links.tsx`。ログインの画面とマイページの一番下だけ）: お問い合わせ・利用規約・プライバシーポリシーの3つ（言語を保つ `LocaleLink`。文言は `footer.*` の訳語）を、名前 `legal_links.label` の `<nav>` に並べる。写真の背景の上に置くので、写真の上の枠と同じ `--photo-scrim` の地・角 20px・`--border` の線に、`--photo-foreground` の文字（下線つき）。文字は 13px（3 の小さい文字。これより小さくしない）、押せる高さは 24px 以上。中央に寄せ、狭い幅では折り返す。ログインの画面では写真の上の枠の下、マイページではログアウトのボタンの下。
- **ログインの画面の紹介のスライド**（`login-intro.tsx`）: 各枚は 20px の角のカード（`--card` の地）に、絵（9）と見出しと説明。前後のボタンは副のボタン（44×44px のアイコンのボタン）、今の枚数の点は 8px の丸（今の枚はシアン、ほかは `--input`）。狭い幅（拡大 200% のスマホ。CSS の幅 195px）では、点の欄が縮んで折り返し、前後のボタンは 44×44px のまま枠の中に収まる。その下の Google のログインのボタン（`login-button.tsx`）は、枠の幅までにして文字を「Google」と「ログイン」の境目で折り返し、高さを 44px 以上で文字に合わせて伸ばす（ふつうの幅では1行・44px）。

## 6. 下のナビとヘッダー

- 部品は `app/components/bottom-nav.tsx` の `BottomNav`（`variant="header"` と `variant="bottom"` の2つの描き方）。項目は `app/lib/nav-items.ts` の `navItems` の1か所で決める。どちらも名前 `nav.label` の `<nav>` で、画面の幅ごとに片方だけが見える。
- **スマホ（768px 未満）**: 画面の下に4項目のナビ（ホーム・さがす・旅程表・4つ目）。DOM は `<header>` の外（root。ヘッダーの `backdrop-blur` の中に置くと下に貼り付かないため）。4つ目はログインしていなければ「ログイン」、ログイン中は「マイページ」。今いる項目はアイコンと文字を明るい側のシアン（`--primary-strong`）で中の光、ほかはアイコンだけ（`--muted-foreground`。名前は見えない文字で読み上げに伝える）。アイコンは 24px、押せる大きさは 48×44px 以上。地はヘッダーと同じ `--header-background` とぼかし、上に飾りの線。
- **パソコン（768px 以上）**: 下のナビは出さず、同じ4項目をヘッダーにアイコン（16px）と文字（14px）で並べる。項目は丸い角（999px）、高さ 44px 以上。
- **ヘッダー**: 上に貼り付き、`--header-background`（#07091a の 85%）とぼかし、下に飾りの線。高さ 56px 以上。サイト名（トップへのリンク。見出しの書体）と右上の言語の切り替え（JP / EN）だけ。ログインはナビの4つ目、ログアウトはマイページの最後。
- **高さの変数**（`app/app.css` の `:root`）:

| 変数 | スマホ（768px 未満） | パソコン（768px 以上） | 使う所 |
| --- | --- | --- | --- |
| `--nav-height` | 64px | 64px | 下のナビの高さ（下の端の余白を除く） |
| `--nav-offset` | `calc(var(--nav-height) + env(safe-area-inset-bottom))` | 0px | 下のナビの高さそのもの（上の線と下の端の余白を含む）、`<body>` の下の余白、`<html>` の `scroll-padding-bottom`、画面の下の帯（F7）の `bottom`、画面の高さいっぱいの枠（`100svh` から引く） |

- 下の端の余白（`env(safe-area-inset-bottom)`）は、viewport の meta に `viewport-fit=cover` を付けて効かせる。
- 幅の境目（768px）は、CSS でも Tailwind の md と同じ `@media (width >= 48rem)` で書く（ナビの `md:hidden`・`md:flex` とそろえる）。
- 横向きの iPhone の左右の安全域: `<body>` に `padding-inline: env(safe-area-inset-left) env(safe-area-inset-right)`（`app/app.css`）。上に貼り付くヘッダー（sticky）は `<body>` の中なので、この余白を受ける。画面に貼り付く下のナビと帯（fixed）は受けないので、部品の側に同じ左右の余白を付ける（地は画面の端まで）。
- ナビは、本文の最後（ログインの画面とマイページの一番下のリンクを含む）・画面の下の帯（F7）・フォーカスした部品・入力欄を隠さない。ナビの下の空きは `<body>` の下の余白1か所にまとめる（フッターは無いので、どの画面も本文〈`<main>`〉が最後）。帯はナビの上に出て、出ている間は `<html>` の `scroll-padding-bottom` に `calc(<帯の高さ>px + var(--nav-offset) + var(--oji-button-space, 0px))` を書き、消えたら外す。F10 の右下のおぢのボタンを出している間は、`<html>` の `--oji-button-space`（`calc(72px + 1rem)`）を `<body>` の下の余白と `scroll-padding-bottom` に足し、画面の高さいっぱいの枠から引く（specs/010-oji-consult の contracts/screens.md の 1）。
- 入力中（スマホのキーボードが出ているとき）は、下のナビを隠す（見た目を消して `inert`）。フォーカスが入力欄（文字を打つ input・textarea・select・contenteditable。checkbox・radio・ボタンの類・range・color・file の input は除く）にあり、`visualViewport` の高さが読み込んでからの `innerHeight` の最大の 75% 未満で、拡大率がほぼ 1 のときだけ。画面の向きが変わったら（`orientationchange` か `innerWidth` の変化）、`innerHeight` の最大をそのときの値に取り直す。JavaScript が無いときは隠さない。

## 7. 写真の部品（Places UI Kit）

- 変えてよいのは、部品の CSS の変数・書体・枠の線と角の丸みと、帰属の色（白・黒・灰色）だけ。上に何も重ねない、リンクで包まない、子（出す項目）を変えない（憲法 IV、C-003）。
- 部品を入れる枠の class `.place-photo-frame`（`app/app.css` の components の層）に、`color-scheme: dark`・角 16px・下の変数を置く（部品は既定で OS の設定に従うので、枠でダークに固める）。部品の要素（`gmp-place-details-compact`・`gmp-place-details`）にも角 16px を付ける。帰属の色は `place-photo.tsx` が帰属の要素に属性で付ける。変数の値:

| 変数 | 値 |
| --- | --- |
| `--gmp-mat-color-surface` | `--card`（#0b0f24） |
| `--gmp-mat-color-on-surface` | `--foreground` |
| `--gmp-mat-color-on-surface-variant` | `--muted-foreground` |
| `--gmp-mat-color-primary` | `--primary` |
| `--gmp-mat-color-positive` ／ `--gmp-mat-color-negative` | #7ee2a8 ／ #ff8a8a |
| `--gmp-mat-color-neutral-container` | `--input-surface` |
| `--gmp-mat-color-outline-decorative` | `--border` |
| `--gmp-mat-font-family` | `--font-sans`（BIZ UDPGothic と同じ並び） |
| 帰属 `dark-scheme-color` ／ `light-scheme-color` | white ／ white（OS がライトの設定でも地は暗い） |

- テーブルに無い変数（secondary-container・on-neutral-container・info など）は Google のダークの既定に任せる。
- 幅: カード（Compact）は 180〜300px、詳細（詳しい版）は 250〜400px の内。幅は部品の中（`place-photo.tsx`）ではなく、呼ぶ側の入れ物で決める（`izakaya-card.tsx`・`plan-card.tsx` は 180〜300px、`izakaya.tsx` は 250〜400px。カードがそれより広いときは真ん中に置く）。最初の画面で作る数はスマホ 4・パソコン 12 まで（今の上限）。旅程表の詳細の店のカード（`plan-item-card.tsx`）は、F17 から部品を入れない（差分台帳 C-035。`specs/017-plan-card-plain/`）。

## 8. 地図

- Google Cloud の Map ID に付けたダーク用のスタイルで出す。地図を作るとき（`izakaya-map.tsx` の `new Map(...)`）に `colorScheme: "DARK"` を渡す（型は `app/lib/google/maps-types.ts` の `MapColorScheme`。`core` のライブラリは読まない）。ダーク用のスタイルは Nao が Google Cloud の「地図のスタイル」で作り、今の Map ID（staging と本番）に付ける（Map ID は替えない）。ピン・開く操作・読み込む回数は今のまま。

## 9. 写真と絵

- 写真は今のトップのネオンの写真を大きく使う（トップの上と、問い合わせ・ログイン・マイページ・名前の編集の背景）。新しい写真は足さない。
- トップの入口のカードは、今までのビール（`public/images/beer.*`。呑みに行く）と乾杯（`cheers.*`。呑み計画を立てる）の写真を使い続ける（5。2026-12-15 Nao が関門2で決めた）。AVIF を読めないブラウザは JPEG（`image-set()`）。
- ログインの画面の紹介の絵は、アプリの画面を簡単にした SVG（架空の店名、この文書の配色）。実データと Google の写真は使わない。

- ホーム画面のアイコン（F21。`specs/021-pwa-install/`）は、藍の地（`--background`）に、今のファビコンと OGP のジョッキを線で描き直したネオンのジョッキ（取っ手と体は橙、泡は黄、中の線はシアン。細い光のにじみ）。2026-12-21 Nao が staging の iPhone で見て、案C（ネオン文字）から案A に替えた。Android の丸い切り抜き用は、ジョッキを安全な円の内側に収める。ファビコンは今のジョッキのまま（S-03）。作り方は `public/images/README.md`。
- ホーム画面に追加のカード（トップの入口のカードの下、マイページのサイトの情報へのリンクの上）は、カードの地（`--card`）・飾りの線（`--border`）・角 12px・中の余白 16px に、説明の一文と主なボタンを縦に並べて真ん中に寄せる（2026-12-21 Nao）。光は付けない（2）。押したときの手順は、おぢと同じ下から出るシート。

## 10. 確かめ方

- 配色の比: `test/node/contrast.test.ts`（このテーブルの組を全部）と、E2E の axe（OS のライトとダークの両方の設定で、暗い地で違反 0）。
- 画面の撮影: スマホとパソコンの幅 × 日本語と英語（合成データ。憲法 v1.1.0 の関門2）。

## 変更の履歴

- 2026-12-14: F9 の plan で作った。
- 2026-12-15: 見出しの書体を RocknRoll One に決めた（Nao）。
- 2026-12-15: 独立したレビューを受けて、足りない変数、タグの印、フォーカスの輪、見出しの付け方、並べ替え、ナビの DOM と `--nav-offset` を足した。
- 2026-12-15: F9 の実装（US1〜US4・US6）に合わせた。光の値と付ける所のテーブル、角の丸みのテーブル（`--radius` 12px、カード 20px、写真の部品の枠 16px）、ボタンの種類（削除は `destructive`）、フォーカスの輪の書き方（`outline` 2px と `outline-offset` 2px）、写真の上の枠、トップの入口のカード（写真を使わない）、フッター（暗い地・13px）、紹介のスライド、並べ替え（破線の枠と中の光。落とす場所に別の線は描かない）、ナビの高さ（`--nav-height` 64px と `--nav-offset`）と `<body>` の下の余白、写真の部品の枠（`.place-photo-frame`）と幅を決める所、地図のスタイル。9 の写真からトップのカードのビールと乾杯を外した。
- 2026-12-15: F9 のコードのレビュー（T039）を受けて、幅の境目の書き方（`width >= 48rem`）、横向きの左右の安全域、フォーカスの輪の隙間を地の色に固めること、入力中の判定（文字を打つ input だけ・向きが変わったら取り直す）、帰属の `light-scheme-color` を足した。
- 2026-12-15: 拡大 200%（CSS の幅 195px）のログインの画面で、紹介の前後のボタンの行と Google のログインのボタンが枠からはみ出さないようにした（T048）。
- 2026-12-15: Nao が関門2の撮影を見て決めたとおり、トップの入口のカードを今までのビールと乾杯の写真のカードに戻した（5・9。T049）。
- 2026-12-15: Nao が関門2の撮影を見て決めたとおり、フッターをやめた（5・6。FR-021、C-031）。お問い合わせ・利用規約・プライバシーポリシーへのリンクはログインの画面とマイページの一番下（`legal-links.tsx`）にだけ置き、X での共有と © はどこにも出さない（T050〜T052）。
- 2026-12-20: F18（カード全体を押して詳細へ）に合わせ、5 のカードに、押せるカードの指したときの見た目（枠の線のシアンと指の形のカーソル）を足した。
- 2026-12-21: F21 で、ホーム画面のアイコンと、ホーム画面に追加のカードの見た目を 9 に足した（Nao が関門1で案C と S-04 を承認）。
- 2026-12-21: ホーム画面のアイコンを案A（ネオンのジョッキ）に替え、ホーム画面に追加のカードの説明とボタンを真ん中に寄せた（Nao が staging の iPhone を見て）。
- 2026-12-21: 旅程表の詳細の店のカードに、順番の数字の札を足した（5。Issue #93。Nao が案を承認）。
