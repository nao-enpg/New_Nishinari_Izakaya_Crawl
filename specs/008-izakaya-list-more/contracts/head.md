# Contract: head と計測（F8）

F1 の `specs/001-foundation/contracts/head.md` の canonical・og:url と page_view の決まりを、この feature で上書きする（F1 の文書は直さない。flow-forward）。`docs/architecture.md` の 10 節を実装の中で直す。

## canonical と og:url（R-07、FR-012）

| 項目 | F1 | F8 |
| --- | --- | --- |
| `<link rel="canonical">` | オリジン＋パス＋クエリ（開いた URL のまま） | オリジン＋パス＋**`shown` を除いた**クエリ（`withoutShown`。ほかのクエリは元の文字と順のまま。残りが無ければ `?` なし） |
| `og:url` | canonical と同じ | canonical と同じ |

- どの画面にも当てる（`buildMeta` で除く）。
- 例: `/izakayas?locale=ja&shown=20` → `https://<オリジン>/izakayas?locale=ja`。`/izakayas?shown=20&q%5Bname_cont%5D=a` → `…/izakayas?q%5Bname_cont%5D=a`。

## page_view を送る時（R-06、FR-011）

| 項目 | F1・F4 | F8 |
| --- | --- | --- |
| 送る時 | 最初の描画と、パスかクエリが変わった移動のたび | 最初の描画と、**計測に送る URL**（`analyticsPageLocation` で許可したクエリだけに絞った URL）が前に送ったものから変わった移動のたび（`shouldSendPageView`） |
| `page_location` | 絞った URL | 変えない |
| 計測の許可リスト | `locale`・`q[name_cont]`・`q[tags_id_all][]` | 変えない（`shown` を足さない） |

- 結果として、「次の10件を表示」（`shown` だけが変わる）では送らない。読み直しはページの読み込みなので、F1 のまま送る。
- 同じ決まりはサイトのどの画面にも当たる。許可していないクエリだけが違う移動（例: `/login?return_to=…` の値だけ違う移動）でも、続けては送らない（計測に送る URL が同じなので、同じページの page_view が続かなくなるだけ）。
- E2E: F1・F4 の `e2e/head-and-analytics.spec.ts` の回数の確かめはそのまま通ること。F8 で、押しても数が増えないこと、検索で1回増えることを足す。
