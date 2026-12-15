# Contract: 画面（F9）

**Feature**: [../spec.md](../spec.md) | **Date**: 2026-12-14

見た目の値は [docs/design.md](../../../docs/design.md)。ここには、画面ごとに何をどこに置くか、と振る舞いの決まりを書く。中身・文言・URL・読み上げの名前は、書いていないかぎり今のまま。

## 1. 共通の枠（全部の画面）

- 地は暗い配色だけ。`<html>` に `color-scheme: dark`、`<meta name="color-scheme" content="dark">`、`<meta name="theme-color" content="#07091a">`。
- ヘッダー（上に貼り付く）: 左にサイト名（トップへのリンク）、右に言語の切り替え（JP / EN）。パソコンの幅（768px 以上）では、サイト名と言語の間に、ナビの4項目を文字で並べる（ナビは2つの描き方〈ヘッダーの中と、`<header>` の外の下〉で、どちらも名前 `nav.label`。画面の幅ごとに片方だけが見える。research.md R-03）。
- ナビ（スマホの幅）: 下に貼り付き、4項目。高さ 64px と `env(safe-area-inset-bottom)`（viewport の meta に `viewport-fit=cover`）。`<main>` の最後の空きと `<html>` の `scroll-padding-bottom` は `var(--nav-offset)`。画面の高さいっぱいの枠（`min-h-[calc(100svh-3.5rem)]`）も `--nav-offset` を引く。
- 画面の下の帯（F7）: `bottom: var(--nav-offset)`（スマホではナビの上）。帯が `<html>` に書く `scrollPaddingBottom` は `calc(<帯の高さ>px + var(--nav-offset))` で、帯が消えたら書いた値を外す。帯の振る舞いは今のまま。
- 入力中: フォーカスが入力欄にあり、`visualViewport.height` が読み込んでからの `innerHeight` の最大の 75% 未満で、`visualViewport.scale` がほぼ 1 のときだけ、ナビを隠す（見た目を消して `inert`）。JavaScript が無いときは隠さない（research.md R-03）。
- フラッシュ（ヘッダーの下）: 位置と振る舞いは今のまま。色は暗い地の4種類。
- フッター: トップだけ（今のまま）。暗い地。

## 2. ナビの項目

- [data-model.md](../data-model.md) の 2 の4項目。今いる項目は `aria-current="page"`、アイコンと文字。ほかはアイコンと見えない文字（読み上げで名前が伝わる）。押せる大きさ 48×44px 以上。
- リンクは `LocaleLink`（言語の指定を保つ。D-008）。JavaScript が無くてもふつうのリンク。
- 4つ目: 未ログインは「ログイン」（`nav.login`）で `/login?locale=<言語>&return_to=<今の画面の道とクエリ。言語の指定を含む>`（`/login` にいるときは今の `return_to` を引き継ぐ）。ログイン中は「マイページ」で `/profile`。
- E2E は `getByRole("navigation", { name: <nav.label> })` で引き、href は URL を分けて道とクエリの値で比べる。

## 3. トップ（`/`）

- 写真（今のネオンの写真）を、スマホで画面の高さの 65% 程度、パソコンで 70% 程度に出し、下側を地の色へぼかす。
- 写真の下側の上に、見出し（`home.welcome`。見出しの書体、弱い光）と説明（`home.description`）。
- その下に入口のカード2枚（「呑みに行く」→ `/izakayas`、「呑み計画を立てる」→ `/plans`。アイコン・名前・説明）。リンクの名前と説明の結び付き（`aria-describedby`）は今のまま。スマホは縦に2枚、パソコンは横に2枚。
- フッター。

## 4. 居酒屋の一覧（`/izakayas`）

- 並び: 見出し、店名検索とタグ（`<details>` のまま）、地図の欄、近い10件、カードの並び、件数の文と段階表示のボタン（F8）。順と振る舞いは今のまま。
- 店名検索の欄は `--input-surface` の地で丸い角。タグは丸い札、選んだタグは今のチェックの印を残したまま、枠の色と弱い光を足す（色だけで見分けさせない。WCAG 1.4.1）。
- カード: スマホは1列、パソコンは2〜3列。上から店名（見出しの書体、詳細へのリンク）、写真の部品（枠は `min-width: 180px`・`max-width: 300px`。カードがそれより広いときは真ん中に置く）、タグ、（ログイン中は）ハートと追加。ハートは入っているときだけ桃色。
- 写真の部品の上には何も重ねず、リンクで包まない。最初の画面で作る数はスマホ 4・パソコン 12 まで。

## 5. 居酒屋の詳細（`/izakayas/:id`）

- 順: 店名（h1、見出しの書体）とタグ → 写真の部品（詳しい版、`--card` の地の枠の中、250〜400px） → 3つのリンク（Google マップ・行き方・YouTube。1行ずつ、アイコンと外へ出る印） → 紹介文。（ログイン中の）ハートと追加の位置は今のまま。

## 6. ログイン（`/login`）

- 上から: 見出し（`login.heading`）、紹介のスライド（4枚）、Google のログインのボタン（`LoginPageButton`。今のまま）、説明（`login.description`）、アプリ内ブラウザの案内、`<noscript>` の文。
- ボタンはスライドの外にあり、どの枚を見ていても見える（スマホでスクロールしなくても、スライドとボタンが最初の画面に入る高さにする）。
- スライド: `<section role="region" aria-roledescription={login_intro.carousel} aria-label={login_intro.label}>`。各枚は `role="group" aria-roledescription={login_intro.slide} aria-label="1 / 4"`（種別の名前は辞書のキー。data-model.md の 3）。横の並び（スクロールする欄）は `tabindex="0"` と名前を持つ。絵の SVG は読み上げない。前後のボタン（端では押せない見た目と `aria-disabled`）と、今の枚数の点（飾り。読み上げは各枚のラベル）。左右の矢印のキーは、並びにフォーカスがあるときにブラウザのスクロールで動く（自前のキーの処理は足さない。scroll-snap で1枚ずつ止まる）。勝手には送らない。動きを減らす設定では、滑らかに動かさない。
- JavaScript が無いとき（`@media (scripting: none)`）: 4枚を縦に積み、前後のボタンと点は出さない。JavaScript があるときは最初から横の並びで描く（動き出した後に縦から横へ切り替えない）。
- ログイン中に開いたとき: 今の振る舞いのまま（紹介は出さない）。

## 7. ログインへの入口

- ナビの「ログイン」、ログインが要る操作の誘導（「旅程表を作成(Googleログイン)」など）は、どれも `/login?locale=<言語>&return_to=<戻り先>` へのふつうのリンク。戻り先は今と同じ（ログインの後は元の画面、「旅程表を作成」は作成の画面）。直接 Google へ進む入口は残さない。
- 洗い出し（どの入口がどこへ移るか）は tasks の最初で行い、tasks.md に一覧を書く。

## 8. マイページ（`/profile`）

- 中身と順は今のまま。最後に「ログアウト」（今のヘッダーのものと同じフォーム。`/logout` への POST、`reloadDocument`、CSRF の確かめ）を置く。

## 9. ほかの画面

- 旅程表の一覧・詳細・作成・編集・公開の画面、名前の編集、問い合わせ、規約・プライバシー、エラーページ、404: 構成・文言・操作は今のまま、design.md の配色・書体・部品で出す。写真の背景（問い合わせ・ログイン・マイページ）は今のまま、上の枠を暗い地に。

## 10. 地図

- 地図を作るとき（`new Map(...)`）に `colorScheme: "DARK"` を渡す（`core` は読まない。research.md S-03）。Map ID・ピン・開く操作・読む回数は今のまま。
