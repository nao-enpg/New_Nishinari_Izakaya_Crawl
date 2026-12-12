# Data Model: 居酒屋一覧の段階表示（F8）

F8 は**テーブル・列・文を変えない**（マイグレーションは無い）。一覧の loader は F4 のまま、条件に合う全店を返す。新しく持つ値は URL の `shown` だけで、画面の部品が URL から読む（research.md R-01・R-02）。

## 1. URL の値 `shown`

| 項目 | 決まり |
| --- | --- |
| 名前 | `shown`（`/izakayas` のクエリ。ほかの画面では読まない） |
| 意味 | 一覧に出しているカードの件数 |
| 読み方 | `params.getAll("shown")` の**最後の値**を `^[1-9][0-9]{0,8}$` で読む。合わない・無い → 10。10 未満 → 10。10 の倍数でない → 10 の倍数に切り上げ（例: 15 → 20、11 → 20） |
| 全件より多いとき | 全部を出す。URL は書き換えない |
| 付くところ | 「次の10件を表示」のリンクだけ。検索・検索解除・タグ・絞り込み解除のリンクと検索のフォームは付けない（10件に戻る） |
| 残るところ | 言語の切り替え（`LocaleSwitcher` がクエリを残す）、近い10件の印を付けた移動と「戻る」、読み直し |
| 計測 | 送らない（`analytics-location.ts` の許可リストに足さない） |
| canonical・og:url | 入れない（`withoutShown`。R-07） |

## 2. 純粋な関数（単体テストを実装の前に書く）

| 関数 | 置き場所 | 入力 → 出力 | 決まり |
| --- | --- | --- | --- |
| `parseShown(params)` | `app/lib/izakaya-search.ts` | `URLSearchParams` → 数（10 以上の 10 の倍数） | 1 の決まり。`total` は見ない（表示で `min(shown, total)` に切る） |
| `withoutShown(search)` | 同上 | `"?a=1&shown=20&b=2"` → `"?a=1&b=2"` | `shown` のキー（すべての値。キーを `decodeURIComponent` した後に比べる）だけを除く。ほかは元の文字と順のまま。残りが無ければ `""` |
| `withShown(search, n)` | 同上 | `"?locale=ja&shown=10"`・20 → `"?locale=ja&shown=20"` | `withoutShown(search)` の後ろに `shown=<n>`（残りが空なら `?shown=<n>`）。ほかのクエリは元の文字と順のまま（言語の指定が無ければ足さない。旧サイトの `utf8` なども残す） |
| `izakayasMoreHref(pathname, search, nextShown, anchorId)` | 同上 | → `"<pathname><withShown(search, nextShown)>#<anchorId>"` | 今の URL の `shown` だけを置き換える（整えた検索の条件から作り直さない）。`izakayasHref` は変えない |
| `listMoreState(total, shown)` | `app/lib/izakaya-list-more.ts` | 条件に合う件数・`parseShown` の値 → `{ visible, next, remaining, showButton, showCount }` | `visible = min(shown, total)`。`remaining = total - visible`。`showButton = remaining > 0`。`next = visible + 10`。ボタンの文言は `remaining >= 10` なら「次の10件」、ほかは「残りの◯件」（◯ = `remaining`。spec の FR-002）。`showCount = total > 10`（S-03） |

- `parseShown` は今の画面の `useLocation().search` から読む（サーバーの描画も同じ値）。loader は `shown` を読まない。
- `shouldSendPageView(lastSent, url)`（`app/lib/analytics-location.ts`）: `analyticsPageLocation(url)` が `lastSent` と違うときだけ真（research.md R-06）。

## 3. 一覧の部品の値（`app/routes/izakayas.tsx`）

| 値 | 今（F4・F5） | F8 |
| --- | --- | --- |
| `shops` | 条件に合う全店（loader） | 変えない |
| カードにする店 | 近い10件なら `selectNearest(shops, position, 10)`、ほかは `shops` | 近い10件なら今のまま。ほかは `shops.slice(0, visible)` |
| 地図のピン | カードにする店と同じ | 近い10件なら今のまま。ほかは **`shops` 全店**（`useMemo(…, [shops])`。`location.key` や出す件数に頼らない） |
| ボタンと件数の文 | 無い | 近い10件でないとき、`listMoreState` に従って出す。近い10件のときは出さない |
| 「追加」のプルダウン（C-024） | カードにする店が1件以上のとき | 変えない（足したカードにも「追加」が出る） |
| ハートの最後の応答 | `shops` が替わったら捨てる | 変えない（押しても `shops` は同じ配列） |

- 近い10件の印が付いた画面でも、URL の `shown` は残る（「戻る」で元の件数に戻すため）。印が外れたとき（地図を閉じる・検索）の決まりは F4 のまま。

## 4. カードの id（`app/components/izakaya-card.tsx`）

- 任意の `anchorId` を足す。一覧のカードは `<article id="izakaya-<番号>">`（番号は数字だけ。ページの中で重ならない）と、貼り付くヘッダーに隠れないための `scroll-margin-top`。マイページのお気に入りのカードには付けない。
- 見出しのリンク（`h2 a`）は今のまま。押した後のフォーカスの先。

## 5. 辞書のキー（`app/i18n/ja.ts`・`en.ts`、`izakayas.index`）

| キー | ja | en |
| --- | --- | --- |
| `show_more` | 次の10件を表示 | Show next 10 |
| `show_remaining` | 残りの{n}件を表示 | Show remaining {n} |
| `shown_count` | {total}件中{shown}件を表示 | Showing {shown} of {total} |

- 文言は Nao が 2026-12-12 に承認（spec の Clarifications の6）。差し込みは F5 の `fillMessage`（辞書は文字列のまま）。
- 数は半角の数字のまま（桁区切りを付けない。staging で最大 155）。

## 6. 合成データ（`scripts/seed/synthetic.ts`。S-02）

- `SYNTHETIC_SEED_DATASET.izakayas` に番号 19〜28 の10店（`izakaya(n, "<名前>", "合成の紹介文です。", SEED_STAMP(n - 9))`。名前は店名検索のテストの語〈E2E の `100`・`a_b`・`c\d`・`abc`、単体〈`test/db/izakaya-list.test.ts`〉の いろは・にほへ・とちり・ぬるを・たれそ・つねな・`bar`・`%`・`_`・`\`〉に当たらないもの）。
- `SYNTHETIC_SEED_EXTRAS` に同じ10店（`placeId(n)`・`hidden: false`・`location: null`）。
- 店とタグの組は足さない。
- 載せている店: 15 → 25 店。表示順（`sort_order, id`）では 19〜28 が最後。最初の10件は 1・2・4・5・6・9〜13、次の10件は 14〜23、残りの5件は 24〜28。
- 変えないもの: `SYNTHETIC_DATASET`・`SYNTHETIC_IZAKAYA_EXTRAS`（F2 の移行のテストが件数を直に持つ）、座標のある店の数（近い10件の前提）、タグの件数（`TAG_A` の 2〜9 件）。
- 旅程表の合成データ（F5）は変えない。
- 直す既存のテストと注は research.md R-10。
