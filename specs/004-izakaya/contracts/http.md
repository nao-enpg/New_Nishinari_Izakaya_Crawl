# Contract: HTTP（F4）

F4 が足す経路と、入口の扱い。入口の順序・CSRF・要ログインの誘導は F3 のまま（`specs/003-auth-mypage/contracts/http.md`、architecture.md 3 節・7 節・13 節）。経路はどれも大文字と小文字を区別する（`caseSensitive`）。

## 入口の 0 番: 現行の形の URL の座標を外す（research.md R-13、S-01、C-015）

| 条件 | 応答 |
| --- | --- |
| 方法が GET か HEAD、パスが `/izakayas` か `/izakayas.data`、クエリに `lat` か `lng` のキーがある | 302。`Location` は、`lat` と `lng`（すべての値）だけを外した同じパスとクエリ（ほかのキーと順は残す。HTTP なら HTTPS に）。本文なし。セキュリティヘッダーを付ける。**要求のログの行も失敗のログも出さない** |
| そのほか | 次の段へ（F3 の 1〜6） |

- HTTPS への転送（F3 の 1）より前に置く（HTTP の `?lat=` の要求も、ログの行を出さずに1回で移す）。

## 経路

| ID | 方法 | URL | 要ログイン | 応答 |
| --- | --- | --- | --- | --- |
| R05 | GET | `/izakayas` | いいえ | 200 の一覧（読むクエリは `locale`・`q[name_cont]`・`q[tags_id_all][]` だけ。ほかは無視し、エラーにしない） |
| R06 | GET | `/izakayas/:id` | いいえ | 200 の詳細。`:id` が `^[1-9][0-9]{0,8}$` でない・店が無い・載せていない店は、404 のエラーページ（表示中の言語。同じ応答） |
| R07 | GET | `/izakayas/favorites` | — | 404（R06 の決まりで。作らない。D-X02） |
| R08 | POST | `/favorites?izakaya_id=:id` | はい | 下の「登録」 |
| R09 | DELETE・POST | `/favorites/:id` | はい | 下の「解除」 |

- action だけの経路（`/favorites`・`/favorites/:id`）への GET・HEAD と、受けない方法は 404（React Router の 405 を F1 の決まりで 404 にする）。
- 一覧・詳細は、ログインしていない訪問者にも D1 の読み取りが1回（`batch()`）ある。ログイン中の応答は F3 のとおり `Cache-Control: private, no-store`。
- 画面のデータの URL（`/izakayas.data` など）は React Router のまま（F3 の S-02）。

## 登録（`POST /favorites?izakaya_id=:id`）

1. 入口の CSRF の確かめ（他のオリジンは 403。F3）。
2. 未ログイン: 何も変えずに `302 /login?locale=<言語>&return_to=<一覧の URL>`（`requireUser`。戻り先は `/izakayas?locale=<言語>`）。
3. `izakaya_id` がクエリに無い・`^[1-9][0-9]{0,8}$` でない: 404。
4. 登録の `batch()`（data-model.md の 3）。

| 場合 | JavaScript があるとき（本文に `inline=1`） | JavaScript が無いとき |
| --- | --- | --- |
| 登録した・既にあった | 200 `{ "favoriteId": <番号> }` | 303 `/izakayas?locale=<言語>` |
| 店が無い・載せていない店（行は作らない） | 404 `{ "favoriteId": null }` | 404 のエラーページ |

## 解除（`DELETE /favorites/:id`、JavaScript が無いときは `POST /favorites/:id`）

1〜2 は登録と同じ。`:id` が `^[1-9][0-9]{0,8}$` でなければ 404。

| 場合 | JavaScript があるとき（本文に `inline=1`） | JavaScript が無いとき |
| --- | --- | --- |
| 本人の行を消した（載せていない店のお気に入りを含む） | 200 `{ "favoriteId": null }` | 303 `/izakayas?locale=<言語>` |
| 行が無い・他人の行（何も消さない） | 404 `{ "favoriteId": null, "notFound": true }`（画面は「Favorite not found」の訳語を警告の知らせで出す） | 303 `/izakayas?locale=<言語>` と、Cookie のフラッシュ（`alert`・`favorites_not_found`） |

- 本文は読まない値を含んでよい（`_method` など）。読むのは `inline` だけ（本文は 1,024 バイトまで。超えたら読まずに `inline` なしとして扱う）。
- 送信の後、一覧と root の loader は呼び直さない（`shouldRevalidate`。research.md R-09）。

## 一覧の画面の中の移動

| 操作 | 移り先 |
| --- | --- |
| 店名の検索（GET のフォーム） | `/izakayas?q[name_cont]=<語>&q[tags_id_all][]=<選んだタグ>…&locale=<言語>` |
| 検索解除 | 店名の条件だけを外した URL（タグと言語は残す） |
| タグを押す | そのタグを足した（選んでいれば外した）URL（店名と言語は残す。タグは表示順に並べる） |
| 絞り込み解除 | タグの条件だけを外した URL（店名と言語は残す） |
| 近い10件 | URL は変えない。履歴を1つ足す（`state: { nearby: true }`）。loader は呼ばない |
| 地図のピン・店名 | `/izakayas/<番号>?locale=<言語>` |

- クエリの名前は現行のまま（`q[name_cont]`・`q[tags_id_all][]`。URL では `q%5Bname_cont%5D` などにエンコードされる）。
