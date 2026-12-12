# Contract: HTTP と一覧の中の移り方（F8）

F4 の `specs/004-izakaya/contracts/http.md` の R05 に、`shown` を足す。ほかの経路・方法・応答は変えない。

## R05 `GET /izakayas`

| 項目 | F4 | F8 |
| --- | --- | --- |
| 読むクエリ | `locale`・`q[name_cont]`（最後の値）・`q[tags_id_all][]` | 左に加え、画面の部品が `shown`（最後の値）を読む（data-model.md の 1）。loader は `shown` を読まない |
| loader の値 | 条件に合う全店・タグ・ログイン状態・Maps の設定 | 変えない |
| HTML | 全店のカード | 最初の `min(shown, 全件)` 件のカード、件数の文、ボタン（contracts/screens.md） |
| 状態コード | 200 | 200（`shown` の値が何でも。エラーにしない） |
| 入口の 0 番（`lat`・`lng` を外す 302） | あり | 変えない（`shown` は残る） |

- `shown` の値が形に合わないとき（`abc`・`0`・`-1`・`1e3`・10 桁以上）は 10 件。URL は書き換えない（転送しない）。
- `shown` が全件より多いときは全部を出し、URL は書き換えない。

## 一覧の中の移り方（S-01）

| 操作 | URL | 履歴 | loader（一覧・root） | page_view |
| --- | --- | --- | --- | --- |
| 「次の10件を表示」（JavaScript あり） | 今の URL の `shown` だけを `次の件数` にしたもの（`#` なし。ほかのクエリは元の文字と順のまま） | 置き換え（`replace`） | **呼ばない**（`.data` の要求 0） | 送らない |
| 「次の10件を表示」（JavaScript なし） | 同じ URL に `#izakaya-<足した最初の店の番号>` | 足す（ふつうのリンク） | ページの読み込み（Worker への要求 1） | 送れない（JavaScript が無いので計測が動かない） |
| 検索・検索解除・タグ・絞り込み解除 | `shown` なし | 足す | 呼ぶ（F4 のまま） | 送る |
| 言語の切り替え | `shown` を残す | 足す | 呼ぶ（Maps を読み込んだ後はページの読み込み。F4 のまま） | 送る |
| 近い10件 | 今の URL（`shown` を含む）に履歴の印 | 足す | 呼ばない（F4 のまま） | 送らない |
| 読み直し・「戻る」 | そのまま | — | F4 のまま | F1 のまま |

## loader を呼ばない仕組み（S-01）

- 押下の `navigate` に `defaultShouldRevalidate: false` を渡す（F4 の近い10件と同じ）。root と一覧の `shouldRevalidate` は、どちらも最後に `defaultShouldRevalidate` を返すので、`false` になる。**root と一覧の `shouldRevalidate` は変えない**。
- 描画の前の2回目の押下は、1回目で頼んだ件数から10件を足した URL（例: `?locale=ja` から `?locale=ja&shown=30`）に移る。これも同じ指定なので loader を呼ばない（spec の Edge Cases、research.md R-03、contracts/screens.md）。
- 押した後にログアウトしていた等で root の値が古くなっても、次の移動で読み直す。押下はサーバーの値を変えない。
