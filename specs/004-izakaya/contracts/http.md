# Contract: HTTP（F4）

F4 が足す経路と、入口の扱い。入口の順序・CSRF・要ログインの誘導は F3 のまま（`specs/003-auth-mypage/contracts/http.md`、architecture.md 3 節・7 節・13 節）。経路はどれも大文字と小文字を区別する（`caseSensitive`）。

## 入口の 0 番: URL の座標を外す（research.md R-13、S-01、C-015）

| 条件 | 応答 |
| --- | --- |
| 方法が GET か HEAD、実際に中継する `/__/auth/` の要求でない（Firebase の設定があり、2 番が中継する形のパス。T071）、クエリに `lat` か `lng` のキーがある（**どのパスでも**。`/izakayas`・`/izakayas/`・`/Izakayas`・`/izakayas.data`・ほかの画面） | 302。`Location` は、`lat` と `lng`（すべての値）だけを外した、要求と**同じスキーム・ホスト・パス**とクエリ（ほかのキーと順は残す）。本文なし。セキュリティヘッダーを付ける。**要求のログの行も失敗のログも出さない** |
| そのほか | 次の段へ（F3 の 1〜6） |

- HTTPS への転送（F3 の 1）より前に置く（HTTP の `?lat=` の要求も、ログの行を出さずに移す）。移り先は HTTPS に変えない。HTTP なら、移った先の要求が 1 で HTTPS に移る（`localhost`・`127.0.0.1` は HTTP のまま。`workers/security-headers.ts`）。
- 実際に中継する `/__/auth/*` の要求（Firebase の中継。2 番）は扱わない。中継しない `/__/auth/*` の要求（エンコードした区切りを含むパス、Firebase の設定が無い環境）は、ほかのパスと同じに外す（2026-12-07、T071 で、中継しない `/__/auth/` の要求も外すように直した）。GET・HEAD 以外の方法も扱わない（`lat`・`lng` を付けて送るフォームは無い）。

## 経路

| ID | 方法 | URL | 要ログイン | 応答 |
| --- | --- | --- | --- | --- |
| R05 | GET | `/izakayas` | いいえ | 200 の一覧（読むクエリは `locale`・`q[name_cont]`・`q[tags_id_all][]` だけ。ほかは無視し、エラーにしない） |
| R06 | GET | `/izakayas/:id` | いいえ | 200 の詳細。`:id` が `^[1-9][0-9]{0,8}$` でない（`01`・`1-x` を含む。S-09）・店が無い・載せていない店は、404 のエラーページ（表示中の言語。同じ応答） |
| R07 | GET | `/izakayas/favorites` | — | 404（R06 の決まりで。作らない。D-X02） |
| R08 | POST | `/favorites?izakaya_id=:id` | はい | 下の「登録」 |
| R09 | DELETE・POST | `/favorites/:id` | はい | 下の「解除」 |

- `/favorites`・`/favorites/:id` は**画面の経路**（loader・action・`null` を返す部品。research.md R-09）。
  - GET・HEAD: loader がいつも 404 を投げる。文書の要求は F1 の 404 のエラーページ（HTML、表示中の言語）、`.data` の要求は 404。
  - 受けない方法（`/favorites` の POST 以外、`/favorites/:id` の POST・DELETE 以外）: action が 404 を投げる（他のオリジンからは、その前に入口で 403。F3）。
  - action だけの経路（リソースの経路）にしない（GET が React Router の 400 の JSON になり、エラーページが出ないため）。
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
| 店が無い・載せていない店（行は作らない） | 404 `{ "favoriteId": null }`（投げずに `data()` で返す） | 404 のエラーページ（投げる） |

## 解除（`DELETE /favorites/:id`、JavaScript が無いときは `POST /favorites/:id`）

1〜2 は登録と同じ。`:id` が `^[1-9][0-9]{0,8}$` でなければ 404。

| 場合 | JavaScript があるとき（本文に `inline=1`） | JavaScript が無いとき |
| --- | --- | --- |
| 本人の行を消した（載せていない店のお気に入りを含む） | 200 `{ "favoriteId": null }` | 303 `/izakayas?locale=<言語>` |
| 行が無い・他人の行（何も消さない） | 404 `{ "favoriteId": null, "notFound": true }`（投げずに `data()` で返す。画面は「Favorite not found」の訳語を警告の知らせで出す） | 303 `/izakayas?locale=<言語>` と、Cookie のフラッシュ（`alert`・`favorites_not_found`） |

- 本文は読まない値を含んでよい（`_method` など）。読むのは `inline` だけ（本文は 1,024 バイトまで。超えたら読まずに `inline` なしとして扱う）。
- 送信の後、一覧と root の loader は呼び直さない（`shouldRevalidate`。research.md R-09）。
- 登録の文は、既にあるときに番号の記録を進めない（`NOT EXISTS`。data-model.md の 3）。

## 一覧の画面の中の移動

| 操作 | 移り先 |
| --- | --- |
| 店名の検索（GET のフォーム） | `/izakayas?q[name_cont]=<語>&q[tags_id_all][]=<選んだタグ>…&locale=<言語>` |
| 検索解除 | 店名の条件だけを外した URL（タグと言語は残す） |
| タグを押す | そのタグを足した（選んでいれば外した）URL（店名と言語は残す。タグは表示順に並べる） |
| 絞り込み解除 | タグの条件だけを外した URL（店名と言語は残す） |
| 近い10件 | URL は変えない。履歴を1つ足す（`navigate({ pathname, search }, { state: { nearby: true }, defaultShouldRevalidate: false })`）。`.data` の要求は出ない（root も一覧も loader を呼ばない） |
| 近い10件の後の「戻る」「進む」（同じ URL の間） | 一覧の loader は呼ばない（一覧の `shouldRevalidate` が、URL が同じで送信が無いときに `false`）。root の loader は呼ぶ（セッションの読み取りだけ） |
| 地図のピン・店名 | `/izakayas/<番号>?locale=<言語>` |

- クエリの名前は現行のまま（`q[name_cont]`・`q[tags_id_all][]`。URL では `q%5Bname_cont%5D` などにエンコードされる）。
