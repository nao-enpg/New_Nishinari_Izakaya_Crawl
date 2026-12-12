# Research: 居酒屋一覧の段階表示（F8）

**Spec**: [spec.md](spec.md) | **Date**: 2026-12-12

Issue #30 の「決めた仕様」と、2026-12-12 に Nao が決めた「決めること」1〜6（spec の `## Clarifications`）は比べ直さない。ここで比べるのは、その作り方と、Issue に書かれていなかったところ。

- 関門1で Nao が承認するもの: S-01〜S-03（下の「Selections for Gate 1」）。
- Nao の判断が要らないもの: R-01〜R-10（「Decisions」）。

## Selections for Gate 1（関門1で Nao が承認するもの）

### S-01 「次の10件を表示」を押したときの移り方（FR-003・FR-004・FR-007、C-025）

| 案 | 中身 | 良い点 | 悪い点 |
| --- | --- | --- | --- |
| **A（おすすめ）** | ボタンは `<a href="/izakayas?…&shown=20#izakaya-<足した最初の店の番号>">`。JavaScript が動いていれば、押したときに既定の動きを止め、React Router の `navigate`（`#` の無い URL、`replace: true`、`preventScrollReset: true`）で移る。**一覧と root の両方の `shouldRevalidate`** で、`shown` だけが変わった移動は `false` を返す（どの loader も呼ばない＝`.data` の要求が出ない） | URL・`useLocation`・言語の切り替え・近い10件が同じ URL を見る。読み直しと「戻る」で件数が戻る。サーバーに要求しないので CPU と Workers の要求の数が増えない | root の `shouldRevalidate` にも条件が1つ増える |
| B | `history.replaceState` を直に呼んで URL だけを替え、件数は一覧の部品の状態で持つ | 実装が短い | `useLocation` が変わらず、言語の切り替えと近い10件が古い URL を使う（Issue #30 で退けた） |
| C | A と同じだが、root の `shouldRevalidate` は直さない | 直すところが少ない | 押すたびに root の loader の `.data` の要求が1回出る（Worker の要求と、ログイン中は D1 のセッションの読み取りが1回ずつ増える）。spec の FR-003「サーバーに要求しない」を満たさない |

- **見つけたこと**: Issue #30 は一覧の `shouldRevalidate` だけを書いていたが、React Router は、URL のクエリが変わった移動では root の loader も呼び直す（root の `shouldRevalidate` は、お気に入りと並べ替えの送信のときだけ `false`）。一覧だけを止めても `.data` の要求は出る。A は root にも同じ条件を足す。
- `shown` だけが変わった、の判定は両方で同じ関数（`app/lib/izakaya-search.ts` の `isShownOnlyChange(currentUrl, nextUrl)`。パスが `/izakayas`〈末尾の `/` を含む〉で同じ、送信が無い、`shown` のキーを除いたクエリが文字と順まで同じ）を使う。
- 台帳: C-025（承認済み）のまま。足すものは無い。

### S-02 合成データの足し方（FR-015）

今の合成データの載せている店は 15 店（1・2・4・5・6・9〜18）で、「次の10件を表示」を2回押す形を確かめられない。

| 案 | 中身 | 良い点 | 悪い点 |
| --- | --- | --- | --- |
| **A（おすすめ）** | 載せている店を **10 店**（番号 19〜28）足して 25 店にする。どれも**座標とタグが無い**（`location: null`、店とタグの組を足さない） | 「次の10件を表示」→「残りの5件を表示」→ ボタンが消える、の3つの形を確かめられる。近い10件・地図のピン・タグの件数（`e2e/nearby.spec.ts` の前提）を変えない | 店の数が増え、一覧の E2E が少し遅くなる |
| B | 6 店足して 21 店にする（Issue #30 の最小） | 足すのが少ない | 2回目の押下が「残りの1件を表示」だけになり、「残りの◯件」の数の差し込みを1件でしか確かめられない |

- 足すのは `SYNTHETIC_SEED_DATASET` と `SYNTHETIC_SEED_EXTRAS`（手元の D1 用）だけ。F2 の移行のテストが件数を直に書いている `SYNTHETIC_DATASET`・`SYNTHETIC_IZAKAYA_EXTRAS` は変えない（`scripts/seed/synthetic.ts` の注のとおり）。
- 店名は今の合成の店と同じ `架空酒場 ` で始め、後ろは店名検索の E2E の語（`100`・`a_b`・`c\d`・`abc` など）に当たらない名前にする。
- 台帳: 無し（テストのデータ）。

### S-03 件数の文を出す条件（FR-002、Clarifications の4）

Issue #30 は「ボタンの近くに『155件中20件を表示』の文を出し、読み上げる」とだけ書き、いつ出すかを書いていない。

| 案 | 中身 | 良い点 | 悪い点 |
| --- | --- | --- | --- |
| **A（おすすめ）** | 条件に合う店が**10件を超えるとき**に出し、全部を出した後も残す（「25件中25件を表示」）。10件以下のときは出さない | 最後に押してボタンが消えても、件数の文が変わって読み上げられる。10件以下の一覧は今と同じ見た目 | 全部を出した後も1行残る |
| B | ボタンがあるときだけ出す | 全部を出した後に1行減る | 最後に押したときに文が消え、読み上げで「全部出た」ことが伝わらない |
| C | カードが1件以上あれば、いつも出す | 一覧の件数がいつも分かる | 10件以下の一覧の見た目も変わる（F8 の範囲を広げる） |

- 台帳: C-025（承認済み）の範囲。足すものは無い。

## Decisions（R-01〜R-10。Nao の判断が要らないもの）

### R-01 `shown` の読み方（FR-005、Clarifications の2）

- `app/lib/izakaya-search.ts` に `parseShown(params, total)` を足す。`params.getAll("shown").at(-1)` を、F4 の `parseId` と同じ形（`^[1-9][0-9]{0,8}$`）で読み、合わなければ 10。10 未満は 10。10 の倍数でなければ `Math.ceil(n / 10) * 10`。返すのは「出す件数」（`total` を超えてよい。表示では `min(shown, total)` に切る）。
- `parseIzakayaSearch` は変えない（検索の条件と出す件数を分ける。`izakayasHref` も `shown` を付けない。FR-008）。
- 許可したクエリ（`locale`・`q[name_cont]`・`q[tags_id_all][]`）に `shown` を足す。計測の許可リスト（`analytics-location.ts`）には足さない（`shown` は計測に送らない）。

### R-02 表示する店の切り出しと地図のピン（FR-001・FR-009・FR-010）

- loader は今のまま、条件に合う全店を返す（`listIzakayas` を変えない。spec の「データは今どおり」）。`shown` は loader では読まず、画面の部品が `useLocation().search` から `parseShown` で読む（`shown` だけが変わった移動で loader を呼ばないため。読み直し・「戻る」では、サーバーの描画も同じ値を `useLocation` で読むので、最初の描画で件数がそろう）。
- 一覧の部品は、`nearbyMarked` でないとき `shownShops = shops.slice(0, shown)` をカードにし、`markers = toMapMarkers(shops)`（全店）にする。近い10件のときは今どおり、`selectNearest(shops, …)` をカードとピンの両方に使う。ピンの配列は `shops` が替わったときだけ作り直す（押しても地図のピンを立て直さない）。
- カードの `key` は今どおり店の番号。`shops` の先頭からの切り出しなので、押しても前の10件の要素はそのまま残り、写真の部品を作り直さない（F4 の R-06）。
- ハートの最後の応答（`favoriteResults`）は `shops` が替わったときだけ捨てるので、押しても残る（`shops` は loader を呼ばない限り同じ配列）。

### R-03 ボタンと件数の文の作り（FR-002・FR-004・FR-006、S-03）

- カードの並びの直後に、ボタン（見た目は今の「Googleマップを表示」と同じ outline の `Button` を `asChild` にした `<a>`）と、件数の文（`<p role="status">`）を置く。件数の文は、ボタンの直前に置く（読み上げで「25件中10件を表示」「次の10件を表示」の順）。
- ボタンの `href` は `izakayasHref` に `shown` と `#izakaya-<番号>` を足したもの（R-05 の `izakayasMoreHref`）。言語の指定は今の画面の言語。
- 各カードの `<article>` に `id="izakaya-<番号>"` を付ける（`IzakayaCard` に任意の `anchorId` を足す。マイページのカードには付けない）。番号は数字だけなので、ページの中で重ならない。
- JavaScript が動いていれば、押したときに `event.preventDefault()` して `navigate(href の # の前, { replace: true, preventScrollReset: true })`。続けて押したときに同じ10件を2回足さないよう、`href` は描画のたびに今の `location.search` から作る（2回目の押下は、1回目の移動の後の描画の `href`）。移動の途中の押下（`navigation.state !== "idle"`）は無視する。
- 押した後のフォーカス: 押したときに「足した最初の店の番号」を `useRef` に置き、移動の後の描画（その店のカードが出た後）の `useEffect` で、そのカードの見出しのリンク（`#izakaya-<番号> h2 a`）に `focus()` する。ブラウザが勝手にスクロールしないよう `focus({ preventScroll: false })`（見出しが画面に入るように、既定のスクロールは許す）。
- 読み上げ: 件数の文は `role="status"`（`aria-live="polite"` 相当）。押した後に文字が変わるので読み上げられる。最初の描画では読み上げない（中身が変わったときだけ）。

### R-04 戻る・読み直し・スクロールの位置（FR-007）

- root の `<ScrollRestoration />`（既にある）が、履歴の項目ごとにスクロールの位置を覚えて戻す。押した移動は `replace` なので、詳細へ移るときに覚える位置は、押した後の項目の位置になる。
- 読み直しでは、サーバーが `shown` の件数のカードを描くので、ブラウザと `ScrollRestoration` が位置を戻せる（最初の描画で高さがそろう。写真の部品の枠は最小 180px を先に取る〈F4〉）。
- 確かめは E2E（スマホの幅で、20件目あたりまでスクロールして詳細へ移り、戻る。`window.scrollY` が近い値に戻ること。写真の部品の高さの差があるので、誤差を許す）。

### R-05 URL の作り（FR-004・FR-008）

- `izakayasHref` は変えない（検索・検索解除・タグ・絞り込み解除は `shown` を付けない。F4 の GET のフォームも `shown` を送らない）。
- ボタン用に `izakayasMoreHref(query, locale, nextShown, anchorId)` を足す（`izakayasHref` の後ろに `&shown=<n>` と `#<anchorId>`）。`navigate` には `#` の前を渡す。
- 言語の切り替え（`LocaleSwitcher`）は今もクエリを残すので、直さない（`shown` が残る）。
- 近い10件は今の `pathname`・`search`（`shown` を含む）に印を付けて移るので、「戻る」で元の件数に戻る（直さない）。

### R-06 page_view を送る時（FR-011、Clarifications の1）

- `app/components/analytics.tsx` の `Analytics` で、前に送った値の比べ方を「パス＋クエリ」から「`analyticsPageLocation` で絞った URL」に替える。`shown` は許可リストに無いので、`shown` だけが変わっても page_view を送らない。
- サイトのほかの画面にも当たる。違いが出るのは、続けて移った2つの URL が、許可していないクエリだけ違うとき（例: `/login?return_to=…` の値だけが違う移動）。どれも計測に送る URL が同じで、同じページの page_view が続かなくなるだけ（数えすぎを防ぐ方向）。
- F1 の `specs/001-foundation/contracts/head.md`（42・51 行。パスかクエリが変わるたびに送る）は直さない（flow-forward）。この feature の `contracts/head.md` と `docs/architecture.md` の 10 節を正にする。

### R-07 canonical と og:url（FR-012、Clarifications の3）

- `app/lib/meta.ts` の `buildMeta` で、URL を作るときに `search` から `shown` のキー（すべての値）だけを除く（ほかのクエリは元の文字と順のまま。残るクエリが無ければ `?` を付けない）。除く関数は `app/lib/izakaya-search.ts` の `withoutShown(search)`（純粋な関数）。
- どの画面にも当てる（`shown` を読むのは一覧だけだが、ほかの画面の URL に付いていても canonical に入れない）。

### R-08 CPU と Workers の要求（憲法 Technology & Platform Constraints、F4 の S-08）

- サーバーの描画で作るカードが、条件に合う全店（staging で 155）から最大10件（`shown` の付いた URL では、その件数）になる。loader の値（全店の番号・店名・place_id・タグの番号・座標）は変わらないので、値の書き出しの CPU は同じ。カードの描画の分だけ下がる見込みで、上がるところは無い。
- 押しても Worker への要求は出ない（S-01 の A）。
- 実測: 実装の中で、F5 の R-12 と同じ手元の計り方で、全店の一覧（F4 の S-08 の形）と `shown` なしの一覧を比べ、下がることを記録する（数値は記録しない決まりなら、下がったかどうかだけ）。staging の合否（1102 が0件、中央値 5ms 以下）はマージの後に F4 と同じく測る。

### R-09 Google の費用（憲法 IV）

- Places UI Kit Query: 一覧で作る写真の部品は、出しているカードのうち画面に入ったものだけ。最後までスクロールしても、1回の表示で最大 10 件（押すごとに +10）。F4 の R-18 の見積もり（一覧 1 PV あたり 12 件）より多くならない。Issue #30 の目安（1人あたり約 23〜35 件）は spec の Assumptions。
- Dynamic Maps（地図）: 変わらない（開いたときだけ作る。押しても作り直さない）。
- 日次クォータの値は STATUS.md の T11（Nao）。`docs/architecture.md` の 7 節と `docs/poc/2026-11-14-cost-estimate.md` の「日次の上限は設けない」「一覧は全店を1ページ」は、2026-12-05 の決定と F8 に合わせて実装の中で直す。

### R-10 テストの作り（FR-015、憲法 VI）

- 単体（Vitest。`test/izakaya-search.test.ts`・`test/meta.test.ts`・`test/izakayas-route.test.ts`・root の `shouldRevalidate` のテスト・`test/analytics*.test.ts`）: `parseShown`（spec の Edge Cases の値）、`izakayasMoreHref`、`withoutShown`、`isShownOnlyChange`、一覧と root の `shouldRevalidate`（`shown` だけが変わった移動で `false`、ほかは今のまま）、`buildMeta` の canonical・og:url、`Analytics` の送る時。ボタンの文字と件数の文を決める純粋な関数（`moreButtonLabel` など）。
- 合成データ（`scripts/seed/test/synthetic.test.ts`）: 載せている店が 25、座標とタグの無い店が10店増え、近い10件とタグの件数の前提が変わらないこと。
- E2E（Playwright）: spec の US1〜US4。写真の要素の数（スマホの幅で最後までスクロールして 10 以下、1回押して 20 以下。パソコンの幅で押しても残った要素が作り直されない）、`.data` の要求が出ないこと、page_view の数、canonical、フォーカス、件数の文、JavaScript を止めたときのリンクと `#`、戻る・読み直し・言語の切り替え・検索とタグでの件数、近い10件と地図のピン、F5 の「追加」が足したカードで動くこと。
- 既にある E2E のうち、全店が1ページに出ることを前提にしているもの（`e2e/izakayas.spec.ts` の「載せている店が表示順に出る」「許可していないパラメータ」「JavaScript を止めたとき」「スマホでスクロールすると写真が増える」「パソコンで残った店を作り直さない」、`e2e/map.spec.ts` のピン、`e2e/screenshots.spec.ts`・`e2e/contrast.spec.ts` の一覧）を、10件で始まる形に直す。
- 画面の撮影（関門2）: F8 の撮影を `specs/006-izakaya-list-more/screenshots/` に撮る。F4・F5 の撮影のファイルは撮り直さない（flow-forward）。`e2e/screenshots.spec.ts` の F4・F5 の一覧の撮影は、手元で流すと今の画面（10件）を撮るが、コミットしない。

## 独立したレビューで直したこと

（plan の独立したレビューの後に書く）
