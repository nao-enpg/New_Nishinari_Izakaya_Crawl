# Data Model: デザイン刷新（F9）

**Feature**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Date**: 2026-12-14

D1 のテーブル・列は変えない。ここに書くのは、画面の側で持つ決まり（配色の変数、ナビの項目、紹介のスライド、辞書のキー）。

## 1. 配色と光の変数（`app/app.css`）

値と比は [docs/design.md](../../docs/design.md) の 1・2。決まり:

- `:root` に値を1組だけ置く（ライトの値と `@media (prefers-color-scheme: dark)` の分岐と `@custom-variant dark` を消す）。`color-scheme: dark`。`dark:` の class は使わない（research.md R-01）。値は design.md と同じ16進で書く。
- 今の変数の名前（shadcn/ui の `--background`・`--primary` など、`--header-background`・`--photo-*`・`--flash-*`）は残し、値を替える。足す変数: `--input-surface`・`--primary-strong`・`--accent-neon`・`--glow-soft`・`--glow`・`--nav-height`・`--nav-offset`（research.md R-03）。
- `@theme` の `--font-heading` を `"RocknRoll One"` と `--font-sans` の並びにする（今は `var(--font-sans)`。S-02）。base の層で h1〜h3・サイト名・入口の名前・店の名前に `font-family: var(--font-heading)`・`font-weight: 400`・`font-synthesis: none` を付け、見出しに付いている `font-bold` は、その画面を触るときに外す。
- 配色のテスト（`test/node/contrast.test.ts`）は、design.md の 1 のテーブルの「比」の列の組を全部確かめる（文字は 4.5:1、操作の部品の枠とフォーカスの輪は 3:1）。組はテストの中に書き、値は `app/app.css` の `:root` から読む（16進を読めるようにする。今の oklch の読み方も残す）。

## 2. ナビの項目（`app/lib/nav-items.ts`）

```ts
type NavItemId = "home" | "search" | "plans" | "account";
interface NavItem {
  id: NavItemId;
  href: string;          // 1〜3 と「マイページ」は言語の指定を付ける前の道（LocaleLink が言語を保つ）。「ログイン」は言語の指定まで付けた完全な URL
  labelKey: string;      // 辞書のキー
  icon: "Home" | "Search" | "Route" | "UserRound" | "LogIn";
  current: boolean;      // 今いる画面か（aria-current="page"）
}
navItems(input: { pathname: string; search: string; locale: Locale; signedIn: boolean }): NavItem[]
```

| 順 | id | href | 名前（ja / en の案） | 今いるとする画面 |
| --- | --- | --- | --- | --- |
| 1 | home | `/` | ホーム / Home | `/` |
| 2 | search | `/izakayas` | さがす / Search | `/izakayas`・`/izakayas/:id`（店の詳細も一覧の続き） |
| 3 | plans | `/plans` | 旅程表 / Plans | `/plans` で始まる画面（作成・編集・詳細） |
| 4（未ログイン） | account | `/login?locale=<言語>&return_to=<今の画面>` | ログイン / Log in（`nav.login`。今の `header.login`〈Googleログイン〉は使わない。文言は関門2で承認） | `/login` |
| 4（ログイン中） | account | `/profile` | マイページ / My page（今の `header.mypage`） | `/profile` で始まる画面 |

- `return_to` は今の `pathname + search`（言語の指定とほかのクエリを含む。今の `LoginButton`・帯の知らせのリンクと同じ）。`/login` そのものにいるときは、今の `return_to`（無ければ付けない）をそのまま使う。値の確かめ（`sanitizeReturnTo`）は今と同じく `/login` の loader が行い、この関数では確かめない。
- 「ログイン」の href は `/login?locale=<言語>` に `&return_to=<encodeURIComponent した値>` を続けて組み立てる（`withLocale` を通さない。今の `LoginButton` と同じ並び）。
- 規約・プライバシー・問い合わせ・エラーページは、どの項目も今いるとしない。

## 3. 辞書のキー（足すもの）

| キー | ja（案） | en（案） |
| --- | --- | --- |
| `nav.label` | メイン | Main |
| `nav.home` | ホーム | Home |
| `nav.search` | さがす | Search |
| `nav.plans` | 旅程表 | Plans |
| `nav.login` | ログイン | Log in |
| `nav.mypage` | `header.mypage` を使う | — |
| `login_intro.label` | ログインするとできること | What you can do after logging in |
| `login_intro.track` | スライドの一覧（左右の矢印のキーで移ります） | Slides (use the left and right arrow keys) |
| `login_intro.slide_n` | {n} / {total} | {n} of {total} |
| `login_intro.prev` ／ `login_intro.next` | 前へ ／ 次へ | Previous ／ Next |
| `login_intro.carousel` | スライドショー | carousel |
| `login_intro.slide` | スライド | slide |
| `login_intro.favorites.title` ／ `.body` | 気になる店をお気に入りに | Save shops you like |
| `login_intro.plans.title` ／ `.body` | 呑み歩きの旅程表を作って並べる | Build and order a crawl plan |
| `login_intro.share.title` ／ `.body` | 公開して X で共有 | Publish and share on X |
| `login_intro.mypage.title` ／ `.body` | マイページでまとめて見る | See everything on My page |
| `legal_links.label` | サイトの情報 | Site information |

- 文言はすべて案。実装の中で日英の文案を出し、関門2で Nao が承認する（F7 と同じやり方）。
- `legal_links.label` は、ログインの画面とマイページの一番下の、お問い合わせ・利用規約・プライバシーポリシーへのリンクの並び（`app/components/legal-links.tsx` の `<nav>`）の名前（FR-021、C-031。2026-12-15 に足した。案）。3つのリンクの文言は、今のフッターの訳語 `footer.contact`・`footer.terms_of_use`・`footer.privacy_policy` を使い続ける（キーの名前も今のまま）。
- 消すキー: `footer.title`（©サイト名）・`footer.tag`（X の共有の本文のタグ）・`footer.x_logo_alt`（X の共有のリンクの名前）。F9 でフッターをやめ、X の共有と © をどこにも出さなくなったため（FR-021、C-031。2026-12-15）。`header.login`〈Googleログイン〉は `/login` のボタンで、`header.logout` はマイページのログアウトで使い続ける。ナビの「ログイン」は `nav.login`。

## 4. 紹介のスライド（`app/components/login-intro.tsx`）

```ts
interface IntroSlide {
  id: "favorites" | "plans" | "share" | "mypage";
  titleKey: string;
  bodyKey: string;
  illustration: () => JSX.Element;   // アプリの画面を簡単にした SVG（文字は辞書から）
}
```

- 4枚、この順。状態は「今の枚数」だけで、ブラウザの保存に残さない。スクロールの位置から決める（`IntersectionObserver`）。
- 絵の中の店名は、明らかに作り物と分かる架空の名前（「立ち呑み みほん」「串かつ ためし」「おでん サンプル」、英語は「Sample Standing Bar」「Kushikatsu Tameshi」「Oden Sample」。T039 のレビュー）。英語の画面では英語の表記。絵の SVG は `aria-hidden="true"`（読み上げは各枚の見出しと説明で伝える）。

## 5. 写真の部品の変数（`app/components/place-photo.tsx` の枠）

design.md の 7 のテーブルを、部品を入れる枠の `style` か class で付ける。部品の子の組（`app/lib/google/place-elements.ts`）は変えない。帰属の要素に `dark-scheme-color="white"` と `light-scheme-color="white"`（OS がライトの設定でも暗い地で読める白。T039 のレビュー）を付ける。子は `createPlaceElement` がタグの名前だけで作るので、`place-photo.tsx` で作った後に帰属の要素へ属性を付け、単体テスト（`test/place-photo.test.tsx`）で確かめる。テーブルに無い変数（secondary-container・on-neutral-container・info など）は Google のダークの既定に任せる。変数の名前は、実装の中で Google の一覧と照らす。
