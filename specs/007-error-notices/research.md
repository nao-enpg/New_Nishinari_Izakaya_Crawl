# Research: エラーの知らせ（F7）

**Spec**: [spec.md](spec.md) | **Date**: 2026-12-13

2026-12-13 に Nao が決めた Q1〜Q5（spec の `## Clarifications`）と、既定で決めた読み上げとログ（spec の Assumptions の 4・6）は比べ直さない。ここで比べるのは、その作り方と、答えで決めていなかったところ。今の出し方は [current-state.md](current-state.md)（番号「洗い出しの N」は、そこの「揃っていない所」の番号）。

- 関門1で Nao が承認するもの: S-01〜S-04（下の「Selections for Gate 1」）。
- Nao の判断が要らないもの: R-01〜R-15（「Decisions」）。

## Selections for Gate 1（関門1で Nao が承認するもの）

### S-01 画面の下の帯に出す知らせの範囲（FR-007、Q4、C-028）

Q4 は、ハート・並べ替え・名前のその場の編集・地図・現在地の失敗を帯に出すと決めた。今のブラウザ側の知らせ（`useClientFlash`）には、もう1つ、Google ログインの失敗（Google から戻った後に出す）がある。

| 案 | 中身 | 良い点 | 悪い点 |
| --- | --- | --- | --- |
| **A（おすすめ）** | ブラウザ側で出す知らせは、すべて帯に出す。ヘッダーの下は Cookie のフラッシュ（画面を移った先の知らせ）だけにする | 「画面を移ったか」だけで出る場所が決まる。部品の決まりが1つで、今後の機能も迷わない | ログインの失敗は、戻った直後でページの一番上にいるので、ヘッダーの下でも見える（帯にする得は小さい） |
| B | Q4 の操作だけを帯にし、ログインの失敗はヘッダーの下のまま | 今の見え方に近い | ブラウザ側の知らせに出る場所が2つでき、部品が「どの知らせか」で場所を分けることになる（洗い出しの 9〜10 と同じ種類のずれが残る） |

- 台帳: C-028（帯）に「ブラウザ側の知らせはすべて」を書き足す。

### S-02 店の追加で旅程表を選んでいないとき、JavaScript が無いときの出し方（FR-002・FR-006、Q2、C-027）

Q2 は「誤った欄のすぐ下だけに出し、その欄へ移る」と決めた。店の追加のフォームは、一覧の上の旅程表を選ぶ欄と、各カードの「追加」でできている（F5 の S-05）。JavaScript があれば、送る前に確かめて欄へ移れる（R-08）。JavaScript が無いと、送った後にサーバー（`/izakaya_plans`）が 303 で一覧に戻すので、一覧の画面は理由を Cookie のフラッシュでしか知れない。

| 案 | 中身 | 良い点 | 悪い点 |
| --- | --- | --- | --- |
| **A（おすすめ）** | 選んでいないことだけを新しいキー（`izakaya_plans_plan_required`）で返し、一覧の画面はこのキーをヘッダーの下に出さず、旅程表を選ぶ欄の下に出して、欄に `autofocus` を付ける | JavaScript がある・無いで出る場所が同じ（Q2 のとおり） | 「欄の下に出す Cookie のフラッシュ」という決まりが1つ増える（`FIELD_FLASH_KEYS`。root の FlashArea が除き、一覧の部品が出す） |
| B | JavaScript が無いときだけ、ヘッダーの下に理由（「旅程表を選んでから追加してください」）を出す | 作りが今のまま | JavaScript がある・無いで場所が変わる。Q2 の「フォームの上の知らせは出さない」と合わない |

- どちらでも、JavaScript が無いときは一覧の条件と位置が消える（今のまま。spec の Assumptions）。
- 台帳: C-027 のまま（欄の下）。足すものは無い。

### S-03 知らせの色の種類（FR-009、洗い出しの 12、C-026）

今は、失敗に赤（`danger`。役割 `alert`、印は ×）と黄（`alert`。役割 `alert`、印は △）が混ざっている。黄の失敗: 「追加に失敗しました。」「お気に入りが見つかりませんでした」。どちらも読み上げの役割は `alert` で、種類の名前（「エラー」「注意」。D-020）だけが違う。

| 案 | 中身 | 良い点 | 悪い点 |
| --- | --- | --- | --- |
| **A（おすすめ）** | 失敗（操作が通らなかった）は赤にそろえる。黄は「失敗ではないが気を付けてほしいこと」（「この旅程表は非公開です」、ログインが切れた、現在地を取れない）だけ。成功の緑・お知らせの青は今のまま | 色と印と読み上げの種類の名前で、失敗かどうかが分かる | 現行の色（黄）から変わる知らせが2つ |
| B | 今のまま（現行の色を引き継ぐ） | 変える所が無い | 洗い出しの 12 が残る |

- 現在地の知らせは、D-030 で「警告の種類」として承認済みで、許可の設定を見直してほしい知らせでもあるので、黄のまま（D-030 を変えない。FR-013）。
- 「ログインが切れた」は、利用者の誤りでも失敗でもないので黄（`alert`）にする（R-04）。
- 文の終わりの「。」のそろえ方は、文言といっしょに関門2で決める（R-11）。
- 台帳: C-026（理由を出す）に「失敗は赤」を書き足す。

### S-04 ページを移る送信が、JavaScript があるときに通信やサーバーで失敗したとき（FR-001・FR-007、Q1・Q4、C-028）

旅程表の作成・編集（`PlanForm`）と、旅程表の削除（旅程表一覧のカード）・店を外す（旅程表の詳細）（`DeleteButton`）は、React Router の `<Form>` で送り、成功すれば 303 で画面を移る。通信やサーバーで失敗すると、今は画面全体がエラーページ（「サーバーで問題が起きました」）に替わり、入れた値が消える（洗い出しの 2・3）。Q1 は通信とサーバーの失敗に理由を出すと決めたが、Q4 は「画面を移らない操作」の出し方だけを決めた。

| 案 | 中身 | 良い点 | 悪い点 |
| --- | --- | --- | --- |
| **A（おすすめ）** | JavaScript があるときは、送信を `useFetcher` にし（成功の 303 には今どおり移る）、失敗は今の画面とフォームと入れた値をそのまま残して、帯に理由（通信・サーバー）を出す（R-03）。もう一度押せば送り直せる | 入れた値を失わない。「画面が移らなかった失敗は帯」で Q4 とそろう。通信の失敗を「サーバーで問題」と言わない | フォームの部品の送り方が、JavaScript がある・無いで分かれる（無いときは今の `<Form>` のふつうの送信） |
| B | 今のまま、エラーページに替える。エラーページの文だけ「通信」と「サーバー」に分ける（R-11） | 作りが少ない | 入れた値が消える |

- A では、旅程表の入力の誤り（422）も、JavaScript があるときは今の画面（`/plans/new`・`/plans/<番号>/edit`）のまま欄の下に出る（今は送り先の `/plans`・`/plans/<番号>` の URL に移ってフォームを描き直す）。URL が変わらないので、読み直しても作成の画面のまま。JavaScript が無いときは今のまま（送り先の URL でフォームを描く）。
- JavaScript が無いときは、ブラウザが画面ごと送るので、今のまま（通信の失敗はブラウザの画面、サーバーの失敗は 500 のエラーページ）。
- 名前の編集の画面（`/profile/edit`）は、JavaScript があってもふつうの POST（`reloadDocument`。F3 の R-15）なので、JavaScript が無いときと同じ扱い。店の追加はふつうの HTML のフォームなので同じ（R-08）。
- 台帳: C-028（帯）に「ページを移る送信の通信・サーバーの失敗（JavaScript があるとき）」を書き足す。

## Decisions（Nao の判断が要らないもの）

### R-01 画面の下の帯（`ActionNoticeBar`）の作り（FR-007・FR-009、Q4、spec の Assumptions の 4）

- 置き場所: root の Layout の本文の後。`position: fixed; inset-x: 0; bottom: 0`、`z-index` はヘッダーより上（地図の部品・`<details>` より上）。中身の幅は本文と同じ（`max-w-6xl`）で、左右に余白。
- iPhone の下の端: 下の余白に `env(safe-area-inset-bottom)` を足す（`pb-[max(0.75rem,env(safe-area-inset-bottom))]`）。viewport の `viewport-fit=cover` は付けない（今の見え方を変えないため。付けていなければ値は 0 で、ふつうの余白になる）。
- 下の内容とフォーカスを隠さない: 帯が出ている間は、`<html>` に帯の高さ（`ResizeObserver` で測る）の `scroll-padding-bottom` を付け、本文の最後に同じ高さの空きを置く。一番下のカードの操作も帯の上までスクロールでき、フォーカスした要素が帯に隠れない（WCAG 2.4.11）。
- 中身: `FlashMessage` と同じ色・印・種類の名前（読み上げだけ）に、閉じるボタン（`X` の印。読み上げの名前は `action_notice.close`。44×44 の押せる大きさ）と、ログインが切れたときだけログインのリンク（R-05）。
- 読み上げ: `role` は文の要素（印・種類の名前・文）にだけ付け、ボタンとリンクは含めない（ボタンの名前まで読み上げないため）。種類が `danger`・`alert` なら `role="alert"`、`success`・`notice` なら `role="status"`（`FlashMessage` と同じ）。フォーカスは動かさない（操作したボタンに残る。Assumptions の 4）。同じ文の知らせが続いても、`key` を替えて出し直し、読み上げ直す（今の R-16 と同じ）。
- 閉じた後のフォーカス: 閉じるボタンにフォーカスがあったときだけ動かす。帯を出した操作の要素（`show` のときに `document.activeElement` を覚える）が画面に残っていればそこへ、無ければ `<main>` の見出しへ。
- 残る間: 閉じるボタン・次の画面を移らない操作の開始（ハート・並べ替え・名前の更新・地図を開く・近い10件を押す・S-04 の送信）・画面の移動（`location.key` が変わる）で消える。時間では消えない（Q4）。
- 1つだけ: 新しい知らせは前の知らせを置き換える（積み重ねない。spec の Edge Cases）。
- 地図の読み込みの失敗: 地図を開いたときに部品の読み込みが失敗したら、帯に「地図を読み込めませんでした」の種類の文を出す（今は黙って出ない。洗い出しの 5）。読み直しのボタンは付けない（Google の読み込みを増やさない。もう一度開くか、ページを読み直せばよい）。
- 部品の状態は、今の `ClientFlashProvider` を作り替えた `ActionNoticeProvider`（`show({ type, key, login? })`・`clear()`）で持つ。今の `useClientFlash` を使っている所（ログインの流れ・名前・ハート・並べ替え・現在地）はすべて帯に移る（S-01 の A）。

### R-02 失敗の種類（`ActionFailure`）と、操作ごとの理由のキー（FR-001・FR-004・FR-012）

F5 の `PlanFailure`（`validation`・`unauthenticated`・`not_found`・`conflict`・`invalid`・`network`・`server`）を、そのまま `ActionFailure` として `app/lib/action-failure.ts` に移し、`PlanFailure` はその別名にする（F5 の型を使っている所を壊さない）。操作と失敗の種類から、帯の辞書のキーを決める純粋な関数 `noticeKeyFor(operation, failure)` を置き、全組み合わせを単体テストで確かめる。

| 操作 | network | server | unauthenticated | not_found・invalid | conflict | validation |
| --- | --- | --- | --- | --- | --- | --- |
| ハート | 通信の失敗の文 | サーバーの失敗の文 | ログインが切れた（ログインのリンク） | 外すとき: 今の `favorites_not_found`。入れるとき: 出さない（今のまま） | ― | ― |
| 名前のその場の編集 | 通信 | サーバー | ログインが切れた（ログインのリンク） | ― | ― | 欄の下（R-06） |
| 並べ替え | 通信 | サーバー | ログインが切れた（ログインのリンク） | 今の「並び順を保存できませんでした」（区別しない） | 今の並びに読み直した（`notice`） | ― |
| 旅程表の作成・編集・削除・店を外す（JS あり。S-04） | 通信 | サーバー | ―（302 でログインの画面。R-04） | ―（404 のエラーページ。今のまま） | ― | 欄の下（R-06） |
| 地図 | 地図を読み込めなかった | （同じ） | ― | ― | ― | ― |
| 現在地 | D-030 の今の文と種類（変えない） | ― | ― | ― | ― | ― |
| Google ログイン | 通信 | サーバー | ― | ― | ― | ― |

- 通信の文は「通信がつながらなかった。電波の良い所でもう一度」、サーバーの文は「サーバーで問題が起きた。時間を置いてもう一度」の形（R-11）。操作の名前を入れるか（「お気に入りを保存できませんでした。…」）は、文案で決める（関門2）。
- 他人のもの・無いもの・載せていないものは、今の文言のまま、区別しない（FR-004。Q1）。`not_found` と `invalid` は同じキー（単体テストで確かめる）。

### R-03 失敗を受け止める（`clientAction`・`useFetcher`。FR-007、S-04）

並べ替え（F5 の R-05）の `clientAction` を、共通の関数 `runServerAction(serverAction)` にする。

- `serverAction()` が値を返したら、そのまま返す（200・401・404・409・422 の `data()` の値）。投げた値を分けた失敗は、どの経路も `{ ok: false, error: "network" | "server" }` の1つの形で返す（data-model.md の 7）。部品の成功の判定は `ok === true`（名前）、`"favoriteId" in data`（ハート）で書く。
- 投げた値の分け方（`classifyThrown`。純粋な関数で単体テスト）:
  - React Router のリダイレクト（`Response` で 300〜399、または React Router が投げるリダイレクトの値）: **投げ直す**（ログインの画面への 302・成功の 303 を今どおり動かす）
  - エラーの応答で 400〜499（404 など）: **投げ直す**（404 のエラーページは今のまま。FR-004）
  - エラーの応答で 500 以上: `server`
  - `TypeError`（`fetch` が届かない・応答を読めない）: `network`
  - `AbortError`（画面の移動で送信が取り消された）: **投げ直す**（React Router に任せる。帯は出さない）
  - ほかの `Error`: `server`。お気に入り・名前・旅程表の action は D1 の例外を捕まえていない（`favorites.tsx`・`favorite.tsx`・`profile.tsx`・`plans.tsx`・`plan.tsx`）。捕まえない例外は、本番の単一の取得では、中身を消した `Error`（エラーの応答ではない）としてブラウザで投げ直されるため、これを `server` にしないと、サーバーの失敗が「通信の失敗」と出てしまう。単体テストに `new Error("Unexpected Server Error")` の形を入れる。
- React Router 8.5 の `serverAction()` が、単一の取得のリダイレクトと、捕まえない例外をどう表すかは、実装の最初に手元で確かめ（`node_modules/react-router` のソースと、動かして）、単体テストに見た形を入れる。並べ替えの E2E（`route.fulfill({ status: 500, contentType: "text/plain" })`）は、今の振る舞いのまま通る。
- 置く経路: `favorites.tsx`・`favorite.tsx`・`profile.tsx`・`plans.tsx`・`plan.tsx`・`izakaya-plan.tsx`・`izakaya-plan-reorder.tsx`（共通の関数に替える）。
- **送り方**（S-04 の A）: ハート・名前のその場の編集は今の `useFetcher` のまま。旅程表の作成・編集（`PlanForm`）と、削除・店を外す（`DeleteButton`）は、画面が動き出した後は `useFetcher` の `<fetcher.Form>` で送る（動き出す前と JavaScript が無いときは今の `<Form>` のふつうの送信）。成功の 303 は今どおり画面を移り（fetcher もリダイレクトに従う）、422 と失敗は `fetcher.data` に入って今の画面に残る。入れた値は欄（`defaultValue`）に残る（部品の `key` を替えない）。値を `request.clone()` で読む必要は無い。
- **読み直しを止める**: 送った後の loader の読み直しは、電波が無いと失敗し、結局エラーページになる。送った経路の `shouldRevalidate` と root の `shouldRevalidate` に「`actionResult` が `network`・`server`・`unauthenticated` の失敗の値なら `false`」を足す（純粋な関数 `isFailedActionResult` を共通にする）。ハートと並べ替えは今も読み直さない（root・`izakayas.tsx`・`plan.tsx`）。名前のその場の編集（root と `/profile`）、作成・編集・削除・店を外す（root と、今の画面の経路）に足す。
- **経路を先に読む**: F5 の T075 で分かったとおり、React Router は経路の情報（`/__manifest`）と経路の JavaScript を初めて使うときに取りに行く。最初の送信のときに電波が無いと、`clientAction` が動く前に止まり、エラーページか読み直しになる。並べ替えの `ReorderRoutePreload` と見えない `<Form>` を、共通の部品 `ActionRoutePreload({ action, method, routeId })` にし、居酒屋一覧（ハートの `/favorites`・`/favorites/<番号>`）、作成・編集の画面（`/plans`・`/plans/<番号>`）、旅程表一覧（削除の `/plans/<番号>`）、詳細（店を外す `/izakaya_plans/<番号>`）で、画面が動き出した後に読む。マイページの名前は、送り先が今の画面の経路（`/profile`）なので要らない。
- 削除の後の移動（`useFetcher` のリダイレクト）で、履歴が今と同じ数になるか、スクロールが一番上に戻るかを、旅程表一覧（削除）と詳細（店を外す）の E2E で確かめる。
- **T003 で確かめた形**（2026-12-13。react-router 8.5.3 の `dist/development/lib/dom/ssr/single-fetch.js` と `server-runtime/errors.js`・`server-runtime/single-fetch.js` を読んだ。分け方は上のとおりで変えない）:
  - action が `redirect()` を投げた・返した: サーバーは `.data` の応答に redirect の印を入れ、ブラウザの `unwrapSingleFetchResult` が `redirect(location, { status, headers })` を**投げる**。値は `Response`（状態 300〜399、`Location` の見出し）。→ `rethrow`。
  - action が 404 の `data()`・`Response` を**投げた**: サーバーは `ErrorResponse` として入れ、ブラウザは `ErrorResponseImpl`（`isRouteErrorResponse` が真、`status` 404）を投げる。→ `rethrow`。`data()` を**返した**ときは投げず、`serverAction()` の戻り値になる（200・401・404・409・422 の値）。
  - 捕まえない `Error`: 本番（`serverMode` が production）では、サーバーが `new Error("Unexpected Server Error")`（名前は `Error`、スタック無し）に置き換え、ブラウザは同じ形の `Error` を投げる。→ `server`。**dev では置き換えない**ので、サーバーの `TypeError` はブラウザでも `TypeError` として投げ直され、`network` に分けられる（dev だけの違い。E2E は本番のビルドで動くので影響しない）。
  - 応答が `X-Remix-Response` の見出しの無い 400 以上（Workers の手前の 5xx、E2E の `route.fulfill({ status: 500, contentType: "text/plain" })`）: ブラウザが `ErrorResponseImpl(status)` を投げる。500 以上 → `server`、400〜499 → `rethrow`。
  - 通信の失敗（`fetch` が届かない）: ブラウザの `fetch` が `TypeError` を投げ、そのまま `serverAction()` から出る。→ `network`。
  - 応答の途中で通信が切れて本文を読めない: `TypeError` ではなく、`new Error("Unable to decode turbo-stream response", { cause })` が投げられる（`cause` が `TypeError`）。上の「`TypeError`（応答を読めない）: `network`」の意図に合わせ、`classifyThrown` は **`cause` が `TypeError` の `Error` も `network`** にする（単体テストに入れる）。`cause` がほかのもの（壊れた応答）は `server`。
  - 画面の移動で取り消された: 要求の `signal` が中止され、`fetch` が `DOMException`（名前 `AbortError`）を投げる。→ `rethrow`。
  - 手元の dev での動作の確かめは、Phase 3・4 の E2E（本番のビルドで、通信の失敗とサーバーの失敗を起こす）で代える。

### R-04 「ログインが切れた」の理由を出す時（FR-001・FR-012、Q5、US2 のシナリオ 5・6）

- **出す時**: 状態を変える要求（POST・PATCH・PUT・DELETE）が来て、ログインしていなかったとき（`inline` の要求は R-05）。ページを移る送信は、ログインの画面への 302 に Cookie のフラッシュ `alert:session_expired` を付ける（`loginRedirect` の中。純粋な関数 `shouldExplainLogin(method)` を単体テスト）。名前の更新で行が無いとき（`!updated`）も同じ。
- **出さない時**: GET・HEAD でログインの画面に移るとき（ブックマークから `/profile` を開いた、など）。初めからログインしていない人に「切れた」と言わないため。
- ログインの画面（`/login`）は、Cookie のフラッシュとしてヘッダーの下に出す（画面を移った先の知らせ。S-01）。ログインの後の戻り先は今のまま（`return_to`）。書きかけの値は戻さない（Q5）。
- フラッシュの middleware は、応答に既に flash の Set-Cookie があれば消す Cookie を足さない（`appendSetCookieIfAbsent`）ので、投げた 302 に付けた Cookie は残る見込み。ふつうの POST と `.data` の要求の両方で、経路のテストで確かめる。
- ログインが切れたかどうか（Cookie が期限切れか、初めから無いか）は見分けない。状態を変える要求なら「画面を開いた時はログインしていた」ことになるので、「切れた（またはほかの画面でログアウトした）」と言えるため。
- 種類は黄（`alert`。S-03 の A）。
- spec の FR-012 は、この 302 の Set-Cookie と R-05 の 401 を、Q5 のための例外として書いた（2026-12-13 の plan のレビューで直した）。

### R-05 画面を移らない操作の未ログイン（FR-007・FR-012、Q5）

- 並べ替え: 今のまま 401 の `{ ok: false, error: "unauthenticated" }`。帯に「ログインが切れた」とログインのリンク。
- ハートと名前のその場の編集: 今は `requireUser` が 302 を投げ、`useFetcher` がログインの画面へ移る。`inline=1` のときは、移らずに 401 の JSON を返すように変える。`inline` は本文の中にあるので、**本文を読んでからログインを確かめる**順にする（方法の確かめ → 本文（上限は今のまま。お気に入り 1,024・名前 8,192 バイト）→ ログイン → 番号 → 書く）。`inline` でなければ、今どおり（R-04 の理由付きの）302。名前の更新で行が無いとき（`!updated`）も、`inline` なら 401 にする。
- 本文を先に読む危険は小さい: CSRF の確かめは React Router より前に入口で行う（`workers/csrf.ts`）。読む上限は今のまま。読んだ値は `inline` だけを使い、ほかは捨てる。
- 401 の形: お気に入りは `{ favoriteId: null, error: "unauthenticated" }`、名前は `{ error: "unauthenticated" }`（[contracts/http.md](contracts/http.md)）。ハートは押す前の形に戻す。
- 帯のログインのリンク: ふつうのリンク `/login?locale=<言語>&return_to=<今の画面>`（見た目はボタン。`Button` の `asChild`。spec の「ログインのボタン」はこの見た目のこと）（戻り先は `sanitizeReturnTo` に通る形）。ヘッダーの `LoginButton` は使わない。ログイン中に描いた画面では root の loader の `firebase` が `null` で（ログインしていない環境だけ設定を返す）、401 の後も root を読み直さないので、`LoginButton` は押してもすぐ失敗になるため。ログインの画面に移れば、root を読み直し、ヘッダーもログインしていない形になる。

### R-06 欄の下の理由と、最初の誤りの欄へのフォーカス（FR-002・FR-003・FR-006・FR-009、Q2）

- 新しい部品 `FieldError`（欄の下の理由。印＋文。色だけに頼らない）。欄は `aria-invalid="true"` と、`aria-describedby` に「理由の文の id」と「決まりの説明（残りの文字数）の id」を、この順で並べる。
- 欄の理由の文は、`fieldErrorKey` が返すキーで辞書を引く（`field_errors.*`。`test/i18n.test.ts` の `LOOKED_UP_BY_KEY` に足す）。店の追加の欄の下の文は、ブラウザの確かめもサーバーからも `flash.messages.izakaya_plans_plan_required` の1つにする。
- 名前の更新の 422 に `reason`（`blank`・`too_long`。`validateNameUpdate` の値をそのまま）を足す。本文が読めない・大きすぎて名前が無いとき（`name` が `null`）は `blank`（空と同じ。ふつうのブラウザの操作では起きない。spec の Edge Cases）。旅程表は今の `reasons` を使う。理由→辞書のキーは `fieldErrorKey(form, reason)`（純粋）。
- フォームの上の知らせ（旅程表の `failureMessage` と、名前の `profiles_update_danger`）は出さない（Q2）。ふつうの POST の名前の失敗で `flashContext` に入れていた知らせもやめる。
- フォーカス: JavaScript があるときは、送った結果（`fetcher.data`）が新しく届いたら、最初の誤りの欄（`firstInvalidField`。欄の順は画面の上から）に `focus()` する。JavaScript が無いときは、サーバーが描く HTML の最初の誤りの欄に `autoFocus`（HTML の `autofocus`）を付ける。どちらも、ブラウザが欄を画面に入れる。上に貼り付くヘッダーに隠れないよう、欄に `scroll-margin-top`（ヘッダーの高さ＋余白）を付ける。
- 入れた値は今のまま残る（FR-003）。

### R-07 問い合わせ（FR-002、Q2、洗い出しの 8）

- 今は `required` だけで、ブラウザ標準の吹き出し（端末の言語）が出る。決まり（空でないこと）は増やさない（メールの形の確かめは足さない）。
- JavaScript があるときは、画面が動き出したら `<form noValidate>` にし、送るときに空（前後の空白だけを含む）の欄を確かめ、R-06 と同じ欄の下の理由とフォーカスにする。通れば今どおり Google フォームへ送る。
- JavaScript が無いときは、`required` のまま（ブラウザ標準の吹き出し）。送り先が外のサイトで、サーバーで確かめて画面を返せないため（plan の「Nao に知らせること」）。

### R-08 店の追加（FR-002・FR-004・FR-006、S-02、洗い出しの 4・7）

- JavaScript があるとき: 共有のフォームの `onSubmit` で、押されたボタン（`event.submitter`）と旅程表の値を見て、旅程表が空なら送らずに、旅程表を選ぶ欄の下に理由を出し、欄にフォーカスする（欄は一覧の上にあるので、画面が上へ移る）。選べば理由は消える。
- JavaScript が無いとき（S-02 の A）: `parseAddItem` が「旅程表が空」（`plan_required`）と「ほかの形の誤り」（`invalid`）を分けて返すようにし、空のときだけ `izakaya_plans_plan_required`（欄の下に出す Cookie のフラッシュ）を付けて今の 303。一覧の画面が欄の下に出し、欄に `autofocus`。形の誤り・無い・他人のもの・載せていない店は、今の `izakaya_plans_create_failure`（区別しない。FR-004。S-03 で赤に）をヘッダーの下に出す。`plan_required` が旅程表の空のときだけで、ほかのどれもが同じ 303 と同じ Set-Cookie になることを経路のテストで確かめる。
- 通信とサーバーの失敗は、JavaScript があっても今のまま（ふつうの HTML のフォームで、ブラウザが画面ごと移る）。画面を移らない形に作り替えるのは F7 の範囲を超える（plan の「Nao に知らせること」）。

### R-09 残りの文字数（FR-015、Q3）

- 新しい部品 `CharCounter`。数え方は `countGraphemes`（`app/lib/auth/name-rules.ts`。サーバーの検証と同じ関数）。残り＝上限−数（名前・旅程タイトル 50、説明 500。`NAME_MAX_GRAPHEMES` などの定数をそのまま使う）。
- 表示: 上限以下は「残り◯文字」（ふつうの色）。超えたら「◯文字多い」の形で、印（△）と誤りの色（色だけに頼らない）。文言は関門2。
- 読み上げ: 表示の文は `aria-describedby` に入れる（欄に移ったときに聞ける）。入力のたびには読み上げない。上限を超えた瞬間だけ、見えない `role="status"` の領域に「◯文字までです」の種類の文を出して1回読み上げる（超えた後に戻って、また超えたらもう一度）。
- 送ることは止めない。`maxLength` を付けない（今のまま）。サーバーのコード単位の上限（名前 1,000・説明 10,000）は今のまま。
- JavaScript が無いとき（サーバーの描画）は、今の決まりの説明（旅程表の「必須・50 文字まで」「500 文字まで」）を出す。名前の欄には今は説明が無いので、新しいキー `profiles.name_hint`（「必須・50 文字まで」の形）を足す。動き出したら残りの文字数に替える。
- 合うかどうか: サーバーとブラウザの `Intl.Segmenter` のデータの版が違うと、まれな絵文字で数が1つずれうる。そのときはサーバーの結果（422 の理由）が正。単体テストは家族の絵文字・結合文字で数を確かめる（F3・F5 と同じ例）。

### R-10 Google ログインの失敗の分け方（US3、Q1）

今は、`postCredential` がどの例外も 200 以外も `null` にまとめ、Firebase の `getResult` は取り消し以外を `{ kind: "error" }` にまとめている。分けるには戻り値の形を変える。

- `postCredential` の戻り値を `{ ok: true; redirectTo } | { ok: false; failure: "network" | "server" }` にする。
- `firebase-client.ts` の `getResult` の `error` に、`network: boolean`（Firebase の `auth/network-request-failed` のとき真）を足す。
- `onFailure(failure)` に種類を渡す。

| 起きたこと | 種類 |
| --- | --- |
| `fetch` が例外（`/auth/session` に届かない） | network |
| Firebase の SDK の読み込み・開始が例外（`client.start`） | network |
| Google から戻った結果が `auth/network-request-failed` | network |
| `/auth/session` が 200 以外（ID トークンの確かめの失敗 401、500 など） | server |
| Google から戻った結果が、ほかの `error` | server |
| 設定が無い（`config === null`） | server |
| 取り消し（`cancelled`・`none`） | 出さない（今のまま） |

- 確かめの失敗（401）は、利用者が直せないので「サーバーで問題が起きた。時間を置いてもう一度」と同じ扱いにする（文を分けない）。
- E2E は、F3 のテスト用の差し替え（`firebase-client.e2e.ts`）に、失敗の種類を選ぶ指示を足す。差し替えが E2E のビルドだけに入り、staging・本番のビルドに無いことは、今の `scripts/check-build-artifacts.ts` の確かめに含まれることを確かめる（FR-014 の4つ目）。
- 帯に出す（S-01 の A）。アプリ内ブラウザの案内は今のまま（ボタンのすぐ下）。

### R-11 文言の形とエラーページ（FR-005・FR-010、US5）

- どの理由の文も「何が起きたか」＋「次にできること」の2つで書く（例: 「通信がつながりませんでした。電波の良い所で、もう一度お試しください」）。入力した値・番号は入れない（FR-011）。
- エラーページは今の形（大きな状態コードの数字、見出し、本文、トップへのリンク。F1 の C-013）のまま。500 の本文（`errors.server_error.body`。今も「サーバーで問題が起きました。しばらくしてから、もう一度お試しください。」）が、帯のサーバーの文と同じ形になるよう、文案で合わせる（キーは今のものを使う）。
- 画面を移るとき（検索・次の10件・リンク）に電波が無いと、ブラウザの中で loader のデータを取れずにエラーページになり、今は「サーバーで問題が起きました」と出る（洗い出しの 2）。ブラウザの中で描くエラーページ（`ErrorBoundary`）で、通信の失敗（エラーの応答でない `TypeError` で、`navigator.onLine === false` か、文が `fetch` の失敗の決まった文〈Chrome の `Failed to fetch`、Safari の `Load failed`、Firefox の `NetworkError when attempting to fetch resource.`〉のとき。画面のバグの `TypeError` を通信と言わないため）のときは、通信の文（新しいキー `errors.network_error.title`・`body`）を出す。サーバーの描画（最初の表示）では、これまでどおり状態コードで決める。状態コードの数字は出さない（通信の失敗には状態コードが無い）。
- 文の終わりの「。」は、新しく足す文と、F7 で文を替えるものはすべて付ける（日本語）。替えない文（現行の引き継ぎ）は関門2で Nao が決める。
- 文案は実装の中で出し、関門2で Nao が承認する（ROADMAP の F7）。

### R-12 費用と Free プラン（憲法の Technology、spec の Assumptions）

- D1: 問い合わせの数と文を変えない。未ログインのときに本文を読む順を変えるだけ。
- Google: SKU の呼び出しを増やさない。地図の失敗で読み直しのボタンを付けない（R-01）。
- CPU: サーバーの描画に足すのは、欄の下の理由（失敗のときだけ）と、決まりの説明（今もある）。帯はブラウザだけで描く（サーバーの描画では空）。経路の先読み（R-03）は、ブラウザが `/__manifest` と静的な JavaScript を取るだけで、Worker の CPU はほとんど使わない（`/__manifest` は F5 の T075 と同じ）。今と同じ程度で、10ms に近づかない見込み。実装の中で、旅程表の作成の 422 と名前の 422 を手元で計る（quickstart の 5）。

#### 計った結果（2026-12-13、tasks.md T054）

**やり方**: F5 の R-12 と同じ（道具は残っていなかったので作り直した。使い捨てで、scratchpad に置き、コミットしない）。

- 本番用のビルド（`CLOUDFLARE_ENV=production pnpm build` の `build/server`）の Worker の入口を Node で動かした。`cloudflare:workers` の `env` は道具が置き換え、D1 の代わりに `node:sqlite` の上に D1 の API を置いた（マイグレーションを当て、合成のユーザー1人とセッションだけを入れた）。
- ログイン中の文書の要求（JavaScript が無いときのふつうの POST）を、入口（CSRF・ヘッダー・要求のログ）→ root の middleware（セッション）→ action → loader → 描画 → 組み立て（本文を読み終えるまで）まで通して計った。SQLite の時間は引いた。
  - 旅程表の作成の 422: `POST /plans?locale=ja`（旅程タイトルが空、説明が 501 文字。両方の欄に理由）
  - 名前の 422: `POST /profile?locale=ja`（51 文字。マイページを描く。お気に入りと旅程表は無い）
- F7 の前は `main`（`30d7f52`）を別の作業ツリーで同じ設定でビルドした（作業ツリーは計った後に消した）。最初の1回の後、150 回暖めてから 600 回計った。Node 26.14.0 と Node 22.23.5 で、それぞれ3回流した。

**結果（暖まった状態。ms。HTML は圧縮の前）**:

| 画面 | Node | F7 の前の中央値 | F7 の中央値 | F7 の前の遅い1割 | F7 の遅い1割 | HTML（前 → F7） |
| --- | --- | --- | --- | --- | --- | --- |
| 旅程表の作成の 422 | 26 | 1.71〜1.81 | 1.82〜1.89 | 2.01〜2.26 | 2.28〜2.49 | 20,788 → 21,734 バイト |
| 旅程表の作成の 422 | 22 | 2.16〜2.42 | 2.24〜2.54 | 3.21〜3.52 | 2.89〜4.00 | 同上 |
| 名前の 422 | 26 | 1.37〜1.67 | 1.58〜1.74 | 1.78〜2.07 | 1.85〜2.19 | 16,344 → 16,729 バイト |
| 名前の 422 | 22 | 2.07〜2.19 | 2.11〜2.23 | 2.51〜2.78 | 2.60〜3.20 | 同上 |

- 中央値の増え方は、同じ回どうしで比べて、作成の 422 が +0.01〜0.17ms、名前の 422 が +0.02〜0.36ms（欄の下の理由・決まりの説明・`aria-describedby` の分）。HTML は作成で約 0.9KB、名前で約 0.4KB 増えた。
- 最初の1回（冷えた状態の目安）は、どちらも F7 の前と同じ程度（Node 26 で 65〜77ms、Node 22 で 89〜96ms）。
- F5 の R-12 の倍率（この道具の値は workerd の 3.7〜5.7 倍以上）で直すと、F7 の 422 の描画は workerd で中央値 0.5ms 前後、遅い1割も 1ms 前後で、増えた分は 0.1ms 未満の見込み。**R-12 の見込み（今と同じ程度で、10ms に近づかない）のとおり**。
- JavaScript があるとき（`fetcher.Form` の `.data` の POST）は、422 の値だけを返して画面を描かないので、ここで計った文書の要求より軽い見込み（計っていない）。

### R-13 現在地と地図（FR-007・FR-013、D-030）

- 現在地（近い10件）の失敗: 文言と種類（`geolocation_failed`・`geolocation_unsupported`。黄）は変えない。出る場所を帯にする（Q4）。
- 地図: R-01 のとおり、読み込みの失敗を帯に出す（新しいキー）。地図の場所は今のまま出さない。

### R-14 テスト（FR-014、SC-004・SC-005、憲法 VI）

- 単体（実装より前に書く）: `classifyThrown`（リダイレクト・4xx・5xx・`TypeError`・`AbortError`・中身を消した `Error`）・`runServerAction`・`isFailedActionResult`、`noticeKeyFor`（R-02 のテーブルのすべての組。`not_found` と `invalid` が同じキー）、`fieldErrorKey`・`firstInvalidField`、`charCount`、`shouldExplainLogin`、`parseAddItem` の `plan_required` と `invalid`、`postCredential` の分け方、辞書の日英のキーがそろうこと（今の辞書のテストに含まれる）。
- 経路: 名前の 422 の `reason`（`name` が `null` のときは `blank`）、お気に入りと名前の `inline` の未ログインの 401（お気に入りは番号の確かめより前に 401。番号の形が合わなくても 401 で、店があるかを明かさない）、状態を変える要求の 302 の `Set-Cookie: flash=alert:session_expired` がフラッシュの middleware で消されないこと（ふつうの POST と `.data`）、GET の 302 には付かないこと、店の追加の 303 の Cookie（R-08）。持ち主の確かめ・他人と未ログインの操作の今のテストが通ること（FR-012）。
- E2E（`e2e/error-notices.spec.ts` を足す。日本語・英語）:
  - US1: 名前（その場・画面。空・51 文字）、旅程表（作成・編集。空・51・501・両方）、店の追加（選んでいない）、問い合わせ（空）。JavaScript がある・無い。欄の下の理由、`aria-invalid`、`aria-describedby` の結び付き、フォーカスの移り先、入れた値が残る。
  - US2: ハート・名前のその場・並べ替え・旅程表の作成と編集・削除（旅程表一覧）・店を外す（詳細）で、通信の失敗（画面が動き出した後に `context.setOffline(true)`。送信だけを止める `route.abort("failed")` では、読み直しの失敗を確かめられないため）とサーバーの失敗（`route.fulfill({ status: 500 })`）。エラーページにならない、帯の文、見た目が戻る、通信を戻してもう一度押すと通る。最初の送信でも同じ（経路の先読み）。帯がスクロールの下の位置でも画面の中に見える（スマホの大きさ 390×844 で、一覧の下のカードのハートを押す）。閉じるボタン、閉じた後のフォーカス、次の操作・移動で消える、知らせが積み重ならない。ログインが切れた（Cookie を消してから押す）: 帯とログインのリンク（押すとログインの画面）／ログインの画面の理由と戻り先。削除の後の知らせと戻るボタン。
  - US3: テスト用のログインの差し替えで、通信の失敗とサーバーの失敗、取り消しは何も出ない。
  - US4（SC-004）: spec の冒頭のテーブルのすべての操作（ログイン・名前・ハート・作成と編集・削除と店を外す・店の追加・並べ替え・エラーページ）について、知らせの役割、欄の印、理由の結び付き、フォーカスの移り先を確かめる一覧のテスト。残りの文字数の読み上げの領域。
  - US5: 500 のエラーページの文とリンク（`/__e2e/server-error`）、画面を移るときに通信が切れたときの通信の文。
- 今の E2E で直すもの: `profile`・`plans`・`plan-reorder`（知らせの場所が帯に）、`izakayas`（ハート・追加・近い10件）、`auth`（ログインの失敗の場所と文）、`contact`、`contrast`（帯の色）、`screenshots`（F7 の撮影を足す）。今の文言に頼っている確かめは、テストのほうを直す（spec の Assumptions）。
- 撮影（関門2）: contracts/screens.md の 7。

### R-15 生きている文書（Workflow）

実装の PR で直す: `docs/architecture.md` の 5 節（知らせの2つの場所）・6 節（辞書）・7 節（お気に入りと名前で、本文を読んでからログインを確かめる順と 401）・11 節（通信の失敗の E2E のやり方: `setOffline` と経路の先読み）・13 節（要ログインの誘導の理由）・14 節（`ActionFailure`）、`docs/deviations.md` の C-026〜C-028（S の承認の中身）。

## レビューで直したこと

2026-12-13 に、別の Opus のエージェントが plan を読むだけで独立にレビューした（node_modules が無く、React Router のソースは読めていない。R-03 の手元の確かめで補う）。HIGH 4・MEDIUM 6・LOW 4 を、すべて直した。

- HIGH: 捕まえない D1 の例外は中身を消した `Error` で届くので、`TypeError` だけを通信の失敗にし、ほかは `server` にした（R-03）。
- HIGH: 失敗の後の loader の読み直しで結局エラーページになるので、`shouldRevalidate` で止め、作成・編集・削除・店を外すは JavaScript があるとき `useFetcher` で送ることにした（R-03・S-04）。通信の失敗の E2E を `setOffline` にした（R-14）。
- HIGH: 最初の送信で経路の情報と JavaScript を取りに行く問題（F5 の T075）を、共通の先読みの部品で防ぐことにした（R-03）。
- HIGH: 帯のログインのボタンは `LoginButton` だと動かないので、ログインの画面へのリンクにした（R-05）。
- MEDIUM: 401 と 302 の Set-Cookie を、spec の FR-012 に Q5 のための例外として書いた。名前の行が無いときも `inline` なら 401（R-04・R-05）。
- MEDIUM: 旅程表の削除は旅程表一覧のカードにあるので、書き方を直し、両方の画面の E2E を置いた（S-04・R-14）。
- MEDIUM: ログインの失敗の分け方で、戻り値の形を変え、`auth/network-request-failed` を通信の失敗にした（R-10）。
- MEDIUM: 現在地の知らせは D-030 で承認した黄のままにした（S-03・R-13）。
- MEDIUM: エラーページは今の形（状態コードの数字）とキーを使い、画面を移るときの通信の失敗の文を足した（R-11）。
- MEDIUM: FR-004・SC-004・フラッシュの middleware のテストを足した（R-14）。
- LOW: 名前の決まりの説明のキー（R-09）、`name` が無いときの `reason`（R-06）、帯の `role` の付け方・`scroll-padding-bottom`・閉じた後のフォーカス（R-01）、Constitution Check の I の書き方、spec の古い書き方、architecture.md の 7 節と 11 節（R-15）を直した。
