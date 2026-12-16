# Research: デザイン刷新（F9）

**Feature**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Date**: 2026-12-14

比べた案と決めたこと。S-01〜S-05 は関門1で Nao が選ぶ（plan.md の「Selections for Gate 1」）。R-01〜R-10 は spec と憲法から決まるもの。

## S-01 見た目の作り方（Tailwind v4 と shadcn/ui をどう扱うか）

- **Decision（おすすめ）**: 道具は Tailwind v4 のまま使い、見た目の決まりを `app/app.css` の `@theme` の変数（配色・書体・余白・角の丸み・光）に集める。shadcn/ui の部品（`app/components/ui/` の6つ）は、管理画面らしさの元（白い枠のカード、細い枠の入力欄、角の小さいボタン）を変数と部品の中の class で替える。部品の数と使い方は変えない。
- **Rationale**: Nao が気にしているのは「管理画面チック」な見た目で、道具そのものではない。見た目は変数と部品の class で替えられ、HTML の構造・読み上げ・E2E のセレクタを変えずに済む（FR-015、SC-005）。依存を足さず、CSP も変わらない。
- **Alternatives considered**:
  - CSS Modules（Vite の標準）に移す: 全部の部品の class を書き直し、Tailwind を抜く。見た目の差は出ず、差分が大きく、取りこぼしの危険が増える。
  - vanilla-extract・Panda CSS など: 依存とビルドの手順が増える。Workers の SSR では得が無い。
  - shadcn/ui を抜いて自前の部品にする: ボタン・入力欄のキーボードと読み上げの扱いを作り直すことになり、F3〜F7 で確かめた振る舞いを崩す危険がある。

## S-02 見出しの書体

- 見比べるモック: 「見出しの書体の候補」のページ（候補 A〜O の15案。トップの大きな文字・入口の名前・店の名前・節の見出しを同じ文で出す。2026-12-15 に Nao の依頼で G〜O の9案を足した）。
- **Decision（2026-12-15 Nao が選んだ）**: **L. RocknRoll One**（太さは1つ）。見出し（h1〜h3、サイト名、入口の名前、店の名前）だけに使い、本文・入力欄・ボタンの文字は今の BIZ UDPGothic のまま。
- **Rationale**: 丸い角の看板の文字で、夜の街の看板らしさと遊び心があり、ネオンの雰囲気に合う（Nao の選択）。英字もこの書体で出る。Google Fonts は日本語を文字の範囲（`unicode-range`）で分けて配るので、画面にある文字の分だけ読む。
- **扱いの決まり**:
  - 太さが1つ（400）なので、見出しには `font-weight: 400` を明示し、`font-synthesis: none` で偽の太字を作らせない。
  - この書体に無い文字（まれな漢字など）は、並びの次の BIZ UDPGothic で出る。店名の中で書体が混ざることがあるので、実装の中で、合成データの店名と移行データの店名の文字（値は記録しない）で、無い文字があるかを確かめる。
  - 長い店名は、行を折り返す（字間を詰めたり縮めたりしない）。
- **Alternatives considered**: A（今のまま）、B（Zen Kaku Gothic New。Claude のはじめのおすすめ）、C〜K（ほかの日本語のゴシックと明朝）、M〜O（英字と日本語で書体を分ける組み合わせ）。比べた見た目はモックのページのとおり。
- 読み方は今と同じ（描画を止めない。小さなスクリプトで `<link>` を足し、`<noscript>` にも置く）。読む先は fonts.googleapis.com と fonts.gstatic.com のままなので CSP は変えない。読み込みの URL に `family=RocknRoll+One` を1つ足す。

## S-03 地図の暗いスタイル

- **Decision（おすすめ）**: 今の Map ID はそのままにし、Google Cloud の「地図のスタイル」でダーク用のスタイルを作って同じ Map ID に付ける（Nao の作業）。コードは地図を作るときに `colorScheme: "DARK"`（`google.maps.ColorScheme.DARK` の値）を渡す。`core` のライブラリは読まない（読むライブラリは今の `maps`・`marker` のまま）。型は `app/lib/google/maps-types.ts` の MapOptions に足し、E2E の偽物（`app/lib/google/maps-loader.e2e.ts`）は受け取った `colorScheme` を `mapOptions` に記録する。値が `"DARK"` であることは実装の中で Google の型の説明で確かめ、違えば `core` を読む形に替える。
- **Rationale**: 1つの Map ID には、ライト用とダーク用のスタイルを1つずつ付けられる（Google のスタイルの説明）。`colorScheme` は地図を作るときにだけ効く。Map ID が替わらないので、wrangler の `MAPS_MAP_ID` と環境ごとの値は変えない。読み込む回数（地図を開いたときだけ）と Map loads の数は今のまま。
- **Alternatives considered**: ダーク用の Map ID を別に作る（vars が増え、staging と本番で2つずつ管理する）。JSON のスタイルをコードに埋め込む（Map ID と一緒には使えず、ベクターの地図とピンの部品で使えない）。
- 費用（2026-12-15 に Google の説明を読んだ）: Maps JavaScript API の料金の説明では、地図は読み込むたびに Dynamic Maps の SKU で数える。Map ID とスタイルの説明にも、ウェブの地図でスタイルに別の料金があるとは書かれていない。地図を読む回数は変わらないので、Map loads の数と日次のクォータ（320）は今のまま。まだ確かめていないこと: 実際の請求に別の行が出ないか（マージの後、staging の請求の画面で Nao が見る。quickstart の 6）。staging でダークの見た目になるか（マージの後）。

## S-04 ログインの画面の紹介のスライド

- **Decision（おすすめ）**: ライブラリを足さず、CSS の `scroll-snap`（横にめくる。`overflow-x: auto` と `scroll-snap-type: x mandatory`）と、前後のボタン・今が何枚目かの点で作る。前後のボタンとキーボードの矢印は `scrollIntoView` で移す。勝手には送らない。JavaScript が無いときは、横に並べず縦に積む（`<noscript>` ではなく、動き出す前の HTML を縦にし、`data-hydrated` で横にする）。
- **Rationale**: 依存を足さず、スマホの指の動きはブラウザの標準のまま。読み上げは `role="region"`・`aria-roledescription="スライド"`・各枚に「n / 4」のラベル。
- **Alternatives considered**: Embla Carousel・Swiper（依存が増え、SSR とアクセシビリティの扱いを確かめ直すことになる）。
- 絵: アプリの画面を簡単にした SVG（架空の店名、色は design.md の変数）。4枚（お気に入り／旅程表を作って並べる／公開して X で共有／マイページでまとめて見る）。画像のファイルは足さず、部品の中の SVG にする（英語の画面では絵の中の文字も英語。憲法 V）。

## S-05 画面の撮影の決まり（憲法の改定）

- **Decision（おすすめ）**: 憲法の関門2の「主な画面の撮影（ライト／ダーク、日本語／英語）」を「主な画面の撮影（スマホとパソコンの幅、日本語／英語）」に改める（F9 の PR で改定する。Nao の承認で確定。憲法のバージョンを 1.1.0 に。関門2で求める中身が変わるので、憲法の Governance の「大きな拡張は2つ目」に当たる）。`docs/plan.md` 第2章の同じ文も直す。
- **Rationale**: F9 からライトの配色が無くなる（C-029）ので、ライトとダークの撮影は同じ画面になる。代わりに、スマホ優先（FR-006）を確かめるため、幅で分ける。
- 作成済みの spec への影響: 無い（F1〜F8 はマージ済みで、flow-forward のため直さない）。

## R-01 暗い配色だけにする

- `:root` に `color-scheme: dark` を置き、`@media (prefers-color-scheme: dark)` の分岐と `@custom-variant dark` を消す。
- 今ある `dark:` の class（`ui/button.tsx`・`input.tsx`・`textarea.tsx`・`add-to-plan-form.tsx`・`profile-name-form.tsx`・`contact.tsx` の10か所）は、暗い側の値をふつうの class に移して消し、以後 `dark:` を使わない。Tailwind v4 の `dark` は、`@custom-variant` を消しても既定で OS のダークの設定のときだけ効くので、残すと OS がライトの端末で入力欄や枠の色が変わる（FR-001 に反する）。`app/` に `dark:` が無いことを単体テストで確かめる。値は design.md の配色のテーブル。ブラウザの既定の部品（スクロールバー・日付・選択）も暗い側になる。
- `<meta name="color-scheme" content="dark">` と `<meta name="theme-color" content="#07091a">` を root に足す（iPhone の上の帯も暗くなる）。
- Places UI Kit の部品は、既定で OS の設定に従うので、部品の枠にも `color-scheme: dark` を付け、ダークで固める（Google の custom styling の説明）。
- 配色のテスト（`test/node/contrast.test.ts`）はダークのテーブルだけにし、E2E の `contrast.spec.ts` は OS のライトとダークの両方の設定で、暗い地で出て違反 0 を確かめる（SC-001・SC-002）。

## R-02 写真の部品（Places UI Kit）の見た目

- 変えてよいのは CSS の変数と枠の `border`・`border-radius` だけ。使う変数: `--gmp-mat-color-surface`（地）・`--gmp-mat-color-on-surface`・`--gmp-mat-color-on-surface-variant`（文字）・`--gmp-mat-color-primary`（差し色）・`--gmp-mat-color-positive`／`--gmp-mat-color-negative`（営業中・時間外）・`--gmp-mat-color-neutral-container`（読み込み中の形）・`--gmp-mat-color-outline-decorative`（枠）・`--gmp-mat-font-family`（本文の書体）。
- 帰属（`gmp-place-attribution`）は `dark-scheme-color="white"`（白・黒・灰色のどれかの決まり）。
- 子（出す項目）・遅延の読み込み・作る数の上限は変えない（FR-013・FR-014）。上に何も重ねない、リンクで包まない、も今のまま。

## R-03 下のナビとヘッダー

- 部品 `BottomNav`（新）: `<nav aria-label="メイン">` の中の `<ul>` に4つの `LocaleLink`。今いる項目は `aria-current="page"` と文字。ほかはアイコンと、見えない文字（`sr-only`）。4つ目は、ログインしていなければ「ログイン」（`/login?locale=…&return_to=今の画面`）、ログイン中は「マイページ」。
- スマホの幅（768px 未満）だけ下に貼り付け、`env(safe-area-inset-bottom)` を足す（viewport の meta に `viewport-fit=cover` を足す。無いと iPhone で 0 になる）。パソコンの幅では出さず、同じ4項目をヘッダーに文字で並べる。
- DOM: 2つの描き方（ヘッダーの中の `hidden md:flex` と、`<header>` の外〈root〉で下に貼り付く `md:hidden`）。項目は `navItems` の1か所で決め、どちらも名前 `nav.label` の `<nav>`。画面の幅ごとに片方だけが見え、もう片方は `display: none` で読み上げにも出ない。下のナビを `<header>` の中に置かないのは、ヘッダーの `backdrop-blur` があると `position: fixed` がヘッダーを基準に置かれるため。E2E は `getByRole("navigation", { name })` で引く。
- 変数 `--nav-offset`（スマホは `calc(var(--nav-height) + env(safe-area-inset-bottom))`、768px 以上は 0）を1つ作り、本文の最後の空き・`<html>` の `scroll-padding-bottom`・帯の `bottom` はこれを使う。F7 の帯（`ActionNoticeBar`）は今、`<html>` の `scrollPaddingBottom` に帯の高さを直に書き、消えると `""` に戻すので、ナビの分を上書きする。帯は `calc(<帯の高さ>px + var(--nav-offset))` を書き、消えたら書いた値を外す（CSS の `var(--nav-offset)` に戻る）。スマホでは帯の下の余白（safe-area）を二重に足さない。帯の振る舞い（1つだけ・閉じるボタン・読み上げ）は変えない。
- 画面の高さいっぱいの枠（`min-h-[calc(100svh-3.5rem)]` の6画面: エラー・トップ・問い合わせ・ログイン・マイページ・名前の編集）は、`--nav-offset` も引く。
- ヘッダー: サイト名（トップへのリンク）と、右上の言語の切り替えだけ。「Googleログイン」と「ログアウト」はヘッダーから外す（C-030）。ログアウトのフォーム（`/logout` への POST、`reloadDocument`）はマイページの中へ移す（中身は同じ部品）。
- 入力中（スマホのキーボードが出ているとき）は、ナビが入力欄を隠さないよう、次の3つがそろったときだけナビを隠す: フォーカスが入力欄（input・textarea・select・contenteditable）にある、`visualViewport.height` が読み込んでからの `innerHeight` の最大の 75% 未満、`visualViewport.scale` がほぼ 1（ピンチで拡大しただけでは隠さない）。隠すときは見た目を消して `inert` を付ける（フォーカスの順から外れる）。JavaScript が無いときは隠さない。

## R-04 ログインへの入口をログインの画面にまとめる

- ヘッダーの「Googleログイン」（押すとその場でログインを始める）は無くなり、ナビの「ログイン」はふつうのリンクで `/login` へ移る（FR-020）。
- ログインが要る操作の誘導（ハートを押せない人へのリンク、「旅程表を作成(Googleログイン)」）は、今どこへ移るかを実装の前に洗い出し（tasks の最初）、直接 Google へ進むものは `/login?…&return_to=…` へのリンクに替える。`return_to` の確かめ（自サイトの道だけ）は今の関数を使い、変えない。
- `/login` の Google のログインのボタン（`LoginPageButton`）・アプリ内ブラウザの案内・`<noscript>` の文は今のまま。紹介のスライドを、その上に置く。ログイン中に `/login` を開いたときの振る舞いは今のまま。

## R-05 トップ・一覧・詳細（案2）

- トップ: 写真を画面いっぱいに近く（スマホで高さの 65% 程度）出し、写真の下側を暗くぼかした上に、見出し・説明、その下に2枚の入口のカード（アイコン・名前・説明）。リンクの名前と説明の読み上げ（`aria-describedby`）は今のまま。フッター（トップだけ）は暗い地で、中身は今のまま。
  - 追記（2026-12-15）: 関門2で Nao が、入口のカードは今までのビールと乾杯の写真を使い続けると決め、アイコンのカードをやめた（tasks.md T049。contracts/screens.md の 3）。
- 一覧: 検索の欄・タグ・地図・近い10件・カード・段階表示の並びは今のまま。カードは地を `--card` にし、角を大きく、枠を薄く。写真の部品はカードの幅いっぱい（スマホで 300px 以下）。
- 詳細: モックの順（店名とタグ、写真の部品、3つのリンクの行、紹介文）。上に「一覧に戻る」は足さない（今の画面に無い。ナビの「さがす」で戻れる）。

## R-06 光（ネオン）の付け方

- 光は `box-shadow` と `text-shadow` の決まった2種類（弱い・中）だけを変数にし、付ける所を決める: 今いるナビの項目、選んだタグ、フォーカスの輪、トップの見出し（弱い）。ボタンや カードには付けない（控えめ。Clarifications）。
- 光は色のコントラストの計算に入れない（文字の色そのもので 4.5:1 を満たす）。
- 動きを減らす設定のときは、光の明滅・ふわっと出る動き・スライドの滑らかな移動を止める（FR-005。`@media (prefers-reduced-motion: reduce)`）。

## R-07 フォーカスの輪

- 2色の輪（外側シアン `#4cc9e8`、内側に地の色の隙間 2px）で、どの地の上でも 3:1 以上。写真の上の輪（`--photo-focus`）の仕組みは今のまま、色だけ合わせる。

## R-08 アイコン

- 今の lucide のまま（依存を足さない）。ナビは Home・Search・Route（旅程表）・UserRound（マイページ）・LogIn（ログイン）。太さは 1.75 にそろえる。

## R-09 費用と Free プラン

- D1 の問い合わせ・Google の SKU・Places UI Kit の要素の数・Map loads は増えない。書体の CSS と字形のファイルが1つ増える（Google Fonts。費用は無い）。Worker の CPU は、HTML の class が替わるだけで今と同じ程度。

## R-10 テストの変え方

- 見た目の class に頼る E2E は無い前提で、読み上げの名前・役割で探すセレクタは変えない（SC-005）。
- ヘッダーの「Googleログイン」をその場で押してログインする E2E と、ヘッダーのログアウト・マイページを探す E2E は約30ファイルある（tasks.md の T013a に一覧）。共通の手順 `loginViaNav`（ナビの「ログイン」→ `/login` → ログインのボタン → ナビの「マイページ」が出るまで待つ）と `logoutViaProfile` を `e2e/helpers/login.ts` に作り、全部をそれに替える。その場で始まるログインそのものを確かめていたテスト（ヘッダーに出るアプリ内ブラウザの案内など）は、C-030 によりその入口が無くなるので消し、同じことを `/login` のボタンで確かめるテストが残っていることを確かめる。
- 足す E2E: 下のナビ（4項目・`aria-current`・言語・ログインの有無で4つ目が替わる・帯と本文を隠さない・パソコンの幅でヘッダーに並ぶ）、紹介のスライド（めくる・ボタン・矢印・何枚目かの読み上げ・JavaScript が無いと縦・ログイン中は出ない）、ログインへの入口が全部 `/login` へ移り戻り先が今のまま、OS のライトの設定でも暗い地、写真の部品の枠に `color-scheme: dark`、地図を作るときに `colorScheme` が DARK。
- 単体: 配色のテーブルのコントラスト、ナビの項目の決め方（ログインの有無・今いる画面）。

## 独立したレビューで直したこと（2026-12-15）

plan と tasks を、設計に関わっていないサブエージェントが1つずつ読んで確かめた（読むだけ。plan: 高 2・中 8・低 6、tasks: 高 2・中 9・低 6。重なる指摘がある）。全部を反映した。主なもの:

- `dark:` の class を全部消す（R-01）。Tailwind v4 の `dark` は既定で OS の設定に従うため。
- ナビの「ログイン」の戻り先は、今と同じ `pathname + search`（言語の指定を含む）。`/login` では今の `return_to` を引き継ぐ（data-model.md の 2）。言語を除くと、英語の人がログインの後に日本語の画面へ戻っていた。
- ナビの DOM の置き場所、帯とナビの高さ（`--nav-offset`）、入力中に隠す条件（R-03、contracts/screens.md の 1）。
- 既存の E2E の直し（R-10、tasks.md の T013a）。
- 地図は `colorScheme: "DARK"` を渡し、`core` を読まない（S-03）。
- design.md に足りない変数の値と比を足し、選んだタグのチェックの印、フォーカスの輪、見出しの書体の付け方、並べ替えの見た目を書いた。
- 紹介のスライドの読み上げ（種別の名前を辞書に、横の並びに `tabindex`、絵は読み上げない、JavaScript の有無で縦と横を CSS の `scripting` で分ける。contracts/screens.md の 6）。
- 写真の部品の枠の幅（180〜300px。contracts/screens.md の 4）。
- 憲法の版は 1.1.0（S-05）。
