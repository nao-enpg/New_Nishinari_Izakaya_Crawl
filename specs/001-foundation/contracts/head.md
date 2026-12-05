# Contract: `<head>` の中身と計測

**Feature**: F1 | **Requirements**: FR-019〜FR-025 | **Decision**: research.md S-01・S-03・R-09・R-10

## 各画面の `<head>`（順不同。どれも `<head>` の中に1つずつ）

| 要素 | 値 | 根拠 |
| --- | --- | --- |
| `<meta charset>` | `utf-8` | D-021（現行に無い。spec の対応表） |
| `<meta name="viewport">` | `width=device-width, initial-scale=1` | |
| `<title>` | 表示言語のサイト名（`layouts.application.title`: 西成泥酔旅行 / Nishinari Izakaya Crawl） | D-022 |
| `<meta name="description">` | 表示言語の説明（`meta.description`。文案は実装の中で出し Nao が承認） | D-022 |
| `<link rel="canonical">` | 開いた URL（オリジン＋パス＋クエリ。`?locale=` を含む） | screens.md S00 |
| `og:site_name` | 表示言語のサイト名 | S00、D-007 |
| `og:title` | 表示言語のサイト名 | S00、D-007 |
| `og:description` | `meta.description` と同じ | D-022 |
| `og:type` | `website` | S00 |
| `og:url` | canonical と同じ | S00 |
| `og:image` | `<オリジン>/images/ogp.png`（絶対 URL） | S00 |
| `og:locale` | `ja_JP`（固定。現行どおり） | S00、spec Assumptions |
| `twitter:card` | `summary_large_image` | S00 |
| `twitter:image` | og:image と同じ | S00（`application_helper.rb` の `twitter.image`。題名と説明は X が og から読む） |
| `<link rel="icon">` | `/favicon.ico` | C-014 |
| `<link rel="apple-touch-icon">` | `/apple-touch-icon.png` | C-014 |
| フォント | Google Fonts の BIZ UDPGothic（400・700、`display=swap`）と preconnect。CSS は描画を止めない読み方（小さなスクリプトが `<link rel="stylesheet">` を足す。`<noscript>` に同じ `<link>`） | S-01 |
| 計測 | 本番だけ（下記）。エラーページでは読み込まない | S-03 |

- 題名は、どの画面もサイト名だけ（現行どおり。画面ごとの題名は付けない）。
- `keywords` は出さない（現行は空）。
- FR-019 の「スクリプト」で `<head>` に入れるのは、計測（`gtag.js` と設定）と、Google Fonts の CSS を足す小さなスクリプトだけ。アプリのスクリプト（React Router の `<Scripts />`）は、標準どおり `<body>` の最後に置く。
- 旅程表の詳細の og:title（F5）は、この形を引き継いで変える。
- オリジンは要求の URL から取る（staging と本番で違う）。

## 計測（GA4）

| 環境 | `gtag.js` | page_view |
| --- | --- | --- |
| production | 読み込む（`G-9MPR30BKGN`。エラーページでは読み込まない） | 送る（エラーページでは送らない） |
| e2e | 読み込む（偽の ID。E2E は Google への通信を止める） | 送ろうとする（E2E で数える） |
| staging・local | 読み込まない | 送らない |

- `gtag('config', ID, { send_page_view: false })` のあと、場所（パス＋クエリ）が変わるたびに1回、`gtag('event', 'page_view', { page_location, page_title })` を送る。最初の表示でも1回。
- 同じ場所への移動（同じリンクをもう一度押すなど）では送らない。
- エラーページ（404・500）では送らない（現行の 404・500 は計測を読み込まない静的なページ。現行どおり。research.md R-10）。
- GA の管理画面の「ブラウザの履歴イベントに基づくページの変更」は、P7 の前に Nao がオフにする（S-03）。
- `gtag.js` が読み込めなくても、画面の表示と操作は止まらない（`async`。`gtag` は `dataLayer` に積むだけ）。

## 確かめ方（FR-033、SC-007）

- HTTP の応答の HTML を読み、上の表の要素が `<head>` の中に1つずつあり、`<body>` に無いこと。
- E2E（e2e の環境）で、最初の表示・サイト内の移動・言語の切り替えのたびに、`dataLayer` の page_view がちょうど1つ増えること。エラーページでは増えないこと。
- 設定のテストで、`GA_MEASUREMENT_ID` が production（と e2e）にだけあること。
