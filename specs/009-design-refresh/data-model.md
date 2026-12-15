# Data Model: デザイン刷新（F9）

**Feature**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Date**: 2026-12-14

D1 のテーブル・列は変えない。ここに書くのは、画面の側で持つ決まり（配色の変数、ナビの項目、紹介のスライド、辞書のキー）。

## 1. 配色と光の変数（`app/app.css`）

値と比は [docs/design.md](../../docs/design.md) の 1・2。決まり:

- `:root` に値を1組だけ置く（ライトの値と `@media (prefers-color-scheme: dark)` の分岐を消す）。`color-scheme: dark`。
- 今の変数の名前（shadcn/ui の `--background`・`--primary` など、`--header-background`・`--photo-*`・`--flash-*`）は残し、値を替える。足す変数: `--input-surface`・`--primary-strong`・`--accent-neon`・`--glow-soft`・`--glow`・`--nav-height`。
- `@theme` の `--font-heading` を `"RocknRoll One"` と `--font-sans` の並びにする（今は `var(--font-sans)`。S-02）。見出しは `font-weight: 400` と `font-synthesis: none`。
- 配色のテスト（`test/node/contrast.test.ts`）は、design.md の 1 のテーブルの「比」の列の組を全部確かめる（文字は 4.5:1、操作の部品の枠とフォーカスの輪は 3:1）。

## 2. ナビの項目（`app/lib/nav-items.ts`）

```ts
type NavItemId = "home" | "search" | "plans" | "account";
interface NavItem {
  id: NavItemId;
  href: string;          // 言語の指定を付ける前の道。LocaleLink が言語を保つ
  labelKey: string;      // 辞書のキー
  icon: "Home" | "Search" | "Route" | "UserRound" | "LogIn";
  current: boolean;      // 今いる画面か（aria-current="page"）
}
navItems(input: { pathname: string; signedIn: boolean; returnTo: string }): NavItem[]
```

| 順 | id | href | 名前（ja / en の案） | 今いるとする画面 |
| --- | --- | --- | --- | --- |
| 1 | home | `/` | ホーム / Home | `/` |
| 2 | search | `/izakayas` | さがす / Search | `/izakayas`・`/izakayas/:id`（店の詳細も一覧の続き） |
| 3 | plans | `/plans` | 旅程表 / Plans | `/plans` で始まる画面（作成・編集・詳細） |
| 4（未ログイン） | account | `/login?return_to=<今の画面>` | ログイン / Log in（今の `header.login` は「Googleログイン」。ナビの名前は文案で決める） | `/login` |
| 4（ログイン中） | account | `/profile` | マイページ / My page（今の `header.mypage`） | `/profile` で始まる画面 |

- `return_to` は今の道（言語の指定を除く）。今の `return_to` の確かめの関数をそのまま通す。`/login` そのものにいるときは付けない。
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
| `login_intro.slide_n` | {n} / {total} | {n} of {total} |
| `login_intro.prev` ／ `login_intro.next` | 前へ ／ 次へ | Previous ／ Next |
| `login_intro.favorites.title` ／ `.body` | 気になる店をお気に入りに | Save shops you like |
| `login_intro.plans.title` ／ `.body` | 呑み歩きの旅程表を作って並べる | Build and order a crawl plan |
| `login_intro.share.title` ／ `.body` | 公開して X で共有 | Publish and share on X |
| `login_intro.mypage.title` ／ `.body` | マイページでまとめて見る | See everything on My page |

- 文言はすべて案。実装の中で日英の文案を出し、関門2で Nao が承認する（F7 と同じやり方）。
- 消すキーは無い（`header.login`・`header.logout` はナビの名前とマイページのログアウトで使い続けるか、文案で決める）。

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
- 絵の中の店名は架空（例: 「立ち呑み いろは」「串かつ ほたる」）。英語の画面では英語の表記。

## 5. 写真の部品の変数（`app/components/place-photo.tsx` の枠）

design.md の 7 のテーブルを、部品を入れる枠の `style` か class で付ける。部品の子の組（`app/lib/google/place-elements.ts`）は変えない。帰属の要素に `dark-scheme-color="white"` を付ける（帰属は組に入っている子なので、属性を足すだけ）。
