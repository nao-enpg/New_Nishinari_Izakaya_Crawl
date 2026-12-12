# Research: 居酒屋一覧の段階表示（F8）

**Spec**: [spec.md](spec.md) | **Date**: 2026-12-12

Issue #30 の「決めた仕様」と、2026-12-12 に Nao が決めた「決めること」1〜6（spec の `## Clarifications`）は比べ直さない。ここで比べるのは、その作り方と、Issue に書かれていなかったところ。

- 関門1で Nao が承認するもの: S-01〜S-03（下の「Selections for Gate 1」）。
- Nao の判断が要らないもの: R-01〜R-10（「Decisions」）。

## Selections for Gate 1（関門1で Nao が承認するもの）

### S-01 「次の10件を表示」を押したときの移り方（FR-003・FR-004・FR-007、C-025）

| 案 | 中身 | 良い点 | 悪い点 |
| --- | --- | --- | --- |
| **A（おすすめ）** | ボタンは `<a href="<今の URL の shown だけを置き換えたもの>#izakaya-<足した最初の店の番号>">`。JavaScript が動いていれば、押したときに既定の動きを止め、React Router の `navigate`（`#` の無い URL、`replace: true`、`preventScrollReset: true`、**`defaultShouldRevalidate: false`**）で移る。最後の指定で、root と一覧の両方の `shouldRevalidate` が既定の値として `false` を受け取り、どの loader も呼ばない（`.data` の要求が出ない）。F4 の近い10件と同じやり方（`app/routes/izakayas.tsx` の近い10件の `navigate`。`e2e/nearby.spec.ts` が「`.data` も出ない」ことを確かめている） | URL・`useLocation`・言語の切り替え・近い10件が同じ URL を見る。読み直しと「戻る」で件数が戻る。サーバーに要求しないので CPU と Workers の要求の数が増えない。root と一覧の `shouldRevalidate` を変えない | 押下の部品が `navigate` の指定を1つ多く持つ |
| B | `history.replaceState` を直に呼んで URL だけを替え、件数は一覧の部品の状態で持つ | 実装が短い | `useLocation` が変わらず、言語の切り替えと近い10件が古い URL を使う（Issue #30 で退けた） |
| C | A の `defaultShouldRevalidate: false` の代わりに、一覧と root の `shouldRevalidate` に「`shown` だけが変わった移動」の条件を足す（Issue #30 の書き方を root にも広げる） | 押下でない移動（手で URL を変える等）にも効く | 2つの経路の関数に条件が増える。同じ URL への2回目の押下は「`shown` が違う」に当たらず、root の loader を呼ぶ。Issue #30 のとおり一覧だけに足すと、押すたびに root の loader の `.data` が1回出る（FR-003 を満たさない） |

- **見つけたこと**: Issue #30 は一覧の `shouldRevalidate` だけを書いていたが、React Router は、URL のクエリが変わった移動では root の loader も呼び直す（root の `shouldRevalidate` は、お気に入りと並べ替えの送信のときだけ `false`）。一覧だけを止めても `.data` の要求は出る。A は `navigate` の `defaultShouldRevalidate: false` で両方を止める（独立したレビューで、C より簡単で漏れが無いと分かった）。
- 移る先は、**今の `location.search` の `shown` だけを置き換えて**作る（`withShown(search, n)`。R-05）。整えた検索の条件（`izakayasHref`）から作り直すと、`locale` の無い URL・旧サイトの `utf8`・前後に空白のある店名などで `shown` 以外も変わり、page_view が出て、ハートの結果が捨てられる。
- 台帳: C-025（承認済み）のまま。足すものは無い。

### S-02 合成データの足し方（FR-015）

今の合成データの載せている店は 15 店（1・2・4・5・6・9〜18）で、「次の10件を表示」を2回押す形を確かめられない。

| 案 | 中身 | 良い点 | 悪い点 |
| --- | --- | --- | --- |
| **A（おすすめ）** | 載せている店を **10 店**（番号 19〜28）足して 25 店にする。どれも**座標とタグが無い**（`location: null`、店とタグの組を足さない） | 「次の10件を表示」→「残りの5件を表示」→ ボタンが消える、の3つの形を確かめられる。近い10件・地図のピン・タグの件数（`e2e/nearby.spec.ts` の前提）を変えない | 店の数が増え、一覧の E2E が少し遅くなる |
| B | 6 店足して 21 店にする（Issue #30 の最小） | 足すのが少ない | 2回目の押下が「残りの1件を表示」だけになり、「残りの◯件」の数の差し込みを1件でしか確かめられない |

- 足すのは `SYNTHETIC_SEED_DATASET` と `SYNTHETIC_SEED_EXTRAS`（手元の D1 用）だけ。F2 の移行のテストが件数を直に書いている `SYNTHETIC_DATASET`・`SYNTHETIC_IZAKAYA_EXTRAS` は変えない（`scripts/seed/synthetic.ts` の注のとおり）。
- 店名は今の合成の店と同じ `架空酒場 ` で始め、後ろは店名検索のテストの語に当たらない名前にする。E2E の語（`100`・`a_b`・`c\d`・`abc`）と、単体の語（`test/db/izakaya-list.test.ts` の いろは・にほへ・とちり・ぬるを・たれそ・つねな・`bar`・`%`・`_`・`\`）。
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

- `app/lib/izakaya-search.ts` に `parseShown(params)` を足す。`params.getAll("shown").at(-1)` を、F4 の `parseId` と同じ形（`^[1-9][0-9]{0,8}$`）で読み、合わなければ 10。10 未満は 10。10 の倍数でなければ `Math.ceil(n / 10) * 10`。返すのは「出す件数」（`total` を超えてよい。表示では `min(shown, total)` に切る）。
- `parseIzakayaSearch` は変えない（検索の条件と出す件数を分ける。`izakayasHref` も `shown` を付けない。FR-008）。
- 許可したクエリ（`locale`・`q[name_cont]`・`q[tags_id_all][]`）に `shown` を足す。計測の許可リスト（`analytics-location.ts`）には足さない（`shown` は計測に送らない）。

### R-02 表示する店の切り出しと地図のピン（FR-001・FR-009・FR-010）

- loader は今のまま、条件に合う全店を返す（`listIzakayas` を変えない。spec の「データは今どおり」）。`shown` は loader では読まず、画面の部品が `useLocation().search` から `parseShown` で読む（`shown` だけが変わった移動で loader を呼ばないため。読み直し・「戻る」では、サーバーの描画も同じ値を `useLocation` で読むので、最初の描画で件数がそろう）。
- 一覧の部品は、`nearbyMarked` でないとき `shownShops = shops.slice(0, shown)` をカードにし、`markers = toMapMarkers(shops)`（全店）にする。近い10件のときは今どおり、`selectNearest(shops, …)` をカードとピンの両方に使う。ピンの配列は、近い10件でないとき `useMemo(() => toMapMarkers(shops), [shops])` で作る（`location.key` や出す件数に頼らない。地図の部品は配列が替わるとピンを立て直すため、押しても同じ配列を渡す）。
- カードの `key` は今どおり店の番号。`shops` の先頭からの切り出しなので、押しても前の10件の要素はそのまま残り、写真の部品を作り直さない（F4 の R-06）。
- ハートの最後の応答（`favoriteResults`）は `shops` が替わったときだけ捨てるので、押しても残る（`shops` は loader を呼ばない限り同じ配列）。

### R-03 ボタンと件数の文の作り（FR-002・FR-004・FR-006、S-03）

- カードの並びの直後に、ボタン（見た目は今の「Googleマップを表示」と同じ outline の `Button` を `asChild` にした `<a>`）と、件数の文（`<p role="status">`）を置く。件数の文は、ボタンの直前に置く（読み上げで「25件中10件を表示」「次の10件を表示」の順）。
- ボタンの `href` は、今の `pathname` と `location.search` の `shown` だけを置き換え、`#izakaya-<番号>` を足したもの（R-05 の `izakayasMoreHref`）。ほかのクエリ（言語を含む）は元の文字と順のまま。
- 各カードの `<article>` に `id="izakaya-<番号>"` を付ける（`IzakayaCard` に任意の `anchorId` を足す。マイページのカードには付けない）。番号は数字だけなので、ページの中で重ならない。ヘッダーは画面の上に貼り付く（`sticky`）ので、`#` で移ったときとフォーカスで動いたときにカードの上が隠れないよう、`scroll-margin-top`（ヘッダーの高さより大きい値）を付ける。
- ボタンは React Router の `<Link>` でなく、ふつうの `<a>` で描く（`<Link>` は自分で `#` 付きの URL に移って履歴を足すため）。
- JavaScript が動いていれば、押したときに `event.preventDefault()` して `navigate(href の # の前, { replace: true, preventScrollReset: true, defaultShouldRevalidate: false })`。ただし、修飾キー（Ctrl・⌘・Shift・Alt）か中ボタンの押下は止めない（新しいタブで開く操作をブラウザに任せる。`app/components/locale-link.tsx` と同じ条件）。
- 素早く2回押したとき（1回目の描画の前の2回目）は、spec の Edge Cases のとおり、1回目で増えた件数から10件を足す（同じ10件を2回足さない）。押したときに「頼んだ件数」を `useRef` に持ち、次の押下はそこから10件を足す（描画の後の `href` に頼らない）。`location.search` の `shown` が頼んだ件数に追いついたら ref を空にする。loader を呼ばない移動は `useNavigation().state` が `loading` にならないので、それには頼らない。
- 押した後のフォーカス: 押したときに「足した最初の店の番号」を `useRef` に置き、移動の後の描画（その店のカードが出た後）の `useEffect` で、そのカードの見出しのリンク（`#izakaya-<番号> h2 a`）に `focus()` する。`focus()` は既定のまま（見出しが画面の外なら、ブラウザが見出しの位置までスクロールする）。フォーカスを移したら `useRef` を空にし、ほかの移動（「戻る」・読み直し・検索）ではフォーカスを動かさない。
- 読み上げ: 件数の文は `role="status"`（`aria-live="polite"` 相当）。押した後に文字が変わるので読み上げられる。最初の描画では読み上げない（中身が変わったときだけ）。
- ボタンはふつうの `<a>` なので、読み上げでは「リンク」になり、Space キーでは押せない（Enter で押せる。FR-006 の「キーボードでも押せる」は満たす）。JavaScript が無いときに動かすための選択として受け入れる（コードのレビュー、2026-12-12）。

### R-04 戻る・読み直し・スクロールの位置（FR-007）

- root の `<ScrollRestoration />`（既にある）が、履歴の項目ごとにスクロールの位置を覚えて戻す。押した移動は `replace` なので、詳細へ移るときに覚える位置は、押した後の項目の位置になる。
- 読み直しでは、サーバーが `shown` の件数のカードを描くので、ブラウザと `ScrollRestoration` が位置を戻せる（最初の描画で高さがそろう。写真の部品の枠は最小 180px を先に取る〈F4〉）。
- 確かめは E2E（スマホの幅で、20件目あたりまでスクロールして詳細へ移り、戻る。`window.scrollY` が近い値に戻ること。写真の部品の高さの差があるので、誤差を許す）。

### R-05 URL の作り（FR-004・FR-008）

- `izakayasHref` は変えない（検索・検索解除・タグ・絞り込み解除は `shown` を付けない。F4 の GET のフォームも `shown` を送らない）。
- `withShown(search, n)` を足す（`withoutShown(search)` の後ろに `shown=<n>`。ほかのクエリは元の文字と順のまま）。ボタン用の `izakayasMoreHref(pathname, search, nextShown, anchorId)` は `pathname + withShown(search, nextShown) + "#" + anchorId`。`navigate` には `#` の前を渡す。
- これで、`/izakayas`（言語の指定なし）・旧サイトの `utf8`・`commit`・前後に空白のある店名・空のタグの値の URL でも、押下で変わるのは `shown` だけになる（page_view を送らない。`shops` が作り直されない）。
- 言語の切り替え（`LocaleSwitcher`）は今もクエリを残すので、直さない（`shown` が残る）。
- 近い10件は今の `pathname`・`search`（`shown` を含む）に印を付けて移るので、「戻る」で元の件数に戻る（直さない）。

### R-06 page_view を送る時（FR-011、Clarifications の1）

- `app/components/analytics.tsx` の `Analytics` で、前に送った値の比べ方を「パス＋クエリ」から「`analyticsPageLocation` で絞った URL」に替える（判定は `app/lib/analytics-location.ts` の純粋な関数 `shouldSendPageView(前に送った URL, 今の URL)` にして単体テストする）。`shown` は許可リストに無いので、`shown` だけが変わっても page_view を送らない。
- サイトのほかの画面にも当たる。違いが出るのは、続けて移った2つの URL が、許可していないクエリだけ違うとき（例: `/login?return_to=…` の値だけが違う移動）。どれも計測に送る URL が同じで、同じページの page_view が続かなくなるだけ（数えすぎを防ぐ方向）。
- F1 の `specs/001-foundation/contracts/head.md`（42・51 行。パスかクエリが変わるたびに送る）は直さない（flow-forward）。この feature の `contracts/head.md` と `docs/architecture.md` の 10 節を正にする。

### R-07 canonical と og:url（FR-012、Clarifications の3）

- `app/lib/meta.ts` の `buildMeta` で、URL を作るときに `search` から `shown` のキー（すべての値）だけを除く（ほかのクエリは元の文字と順のまま。残るクエリが無ければ `?` を付けない）。除く関数は `app/lib/izakaya-search.ts` の `withoutShown(search)`（純粋な関数）。
- どの画面にも当てる（`shown` を読むのは一覧だけだが、ほかの画面の URL に付いていても canonical に入れない）。

### R-08 CPU と Workers の要求（憲法 Technology & Platform Constraints、F4 の S-08）

- サーバーの描画で作るカードが、条件に合う全店（staging で 155）から最大10件（`shown` の付いた URL では、その件数）になる。loader の値（全店の番号・店名・place_id・タグの番号・座標）は変わらないので、値の書き出しの CPU は同じ。カードの描画の分だけ下がる見込みで、上がるところは無い。
- 押しても Worker への要求は出ない（S-01 の A）。
- 実測: 実装の中で、F5 の R-12 と同じ手元の計り方で、全店の一覧（F4 の S-08 の形）と `shown` なしの一覧を比べ、下がることを記録する（数値は記録しない決まりなら、下がったかどうかだけ）。staging の合否（1102 が0件、中央値 5ms 以下）はマージの後に F4 と同じく測る。

#### 計り直しの結果（2026-12-12、tasks.md T027。Opus）

**やり方**: F5 の R-12 の「計り直しの結果（2026-12-11、tasks.md T032）」と同じやり方で、道具を作り直した（使い捨て。リポジトリの外に置き、コミットしない）。

- 本番用のビルド（`CLOUDFLARE_ENV=production pnpm build` の `build/server`。React は本番用）の Worker の入口を Node で動かした。`cloudflare:workers` の `env` は計測の道具が置き換え（vars は `build/server/wrangler.json` の本番の値。本番では secret の Maps と Firebase の値は合成の値）、D1 の代わりに `node:sqlite` の上に D1 の API を置いた。DB のテーブルは `migrations/` をそのまま当てて作った。
- 合成のデータは、載せている店 185（ほかに載せていない店 5）・タグ 30・店とタグの組 616。店名・タグ名は架空のもの。座標はどれも有効（取得から 30 日以内）。ログイン中の状態は、旅程表 10 件（名前はどれも 50 文字）・お気に入り 5。
- `GET /izakayas?locale=ja` の文書の要求を、入口（CSRF・ヘッダー・要求のログ）→ root の middleware（セッション）→ loader → 描画 → loader の値の書き出し → 組み立て（本文を読み終えるまで）まで通して計った。SQLite の時間は引いた（Workers では D1 は I/O）。要求のログの行は作るが、書き出さない（`console.log` を何もしない関数に替えた）。
- 状態は `shown` なし（10件）・`shown=30`・`shown=200`（全店の 185 件。F4 の全店の一覧に当たる）。それぞれ、ログインしていない状態と、ログイン中で旅程表 10 件の状態。状態ごとに別の過程で計った。最初の1回の後、150 回暖めてから 600 回計った。Node 26.15.0 で3回、Node 22.23.5 で2回流した。どの回も応答は 200 で、カードの数は 10・30・185 だった。

**結果（暖まった状態。ms。HTML は圧縮の前）**:

| 状態 | Node 26 中央値 | Node 26 遅い1割 | Node 22 中央値 | Node 22 遅い1割 | HTML | カード |
| --- | --- | --- | --- | --- | --- | --- |
| 未ログイン・`shown` なし（F8 の既定） | 2.8〜3.0 | 4.2〜4.7 | 4.1 | 7.5〜7.6 | 80KB | 10 |
| 未ログイン・`shown=30` | 3.3〜3.4 | 5.0〜5.4 | 4.8〜5.0 | 8.5〜9.2 | 99KB | 30 |
| 未ログイン・`shown=200`（全店） | 6.9〜7.4 | 9.9〜10.8 | 13.3〜13.4 | 18.4〜20.0 | 244KB | 185 |
| ログイン中・旅程表 10 件・`shown` なし | 3.4〜3.5 | 4.8〜5.0 | 4.9〜5.0 | 6.2〜6.6 | 110KB | 10 |
| ログイン中・旅程表 10 件・`shown=30` | 4.7〜4.8 | 6.2 | 6.6〜6.8 | 8.7〜9.7 | 181KB | 30 |
| ログイン中・旅程表 10 件・`shown=200`（全店） | 14.7〜15.0 | 17.8〜18.7 | 24.5〜26.4 | 28.9〜31.2 | 723KB | 185 |

- 最初の1回（冷えた状態の目安）は、Node 26 で、未ログインの 10件が 71〜92ms、全店が 87〜96ms。ログイン中の 10件が 74〜77ms、全店が 103〜127ms。Node 22 では、どれも 93〜224ms。冷えた状態の多くは、カードの数によらないモジュールの読み込みと最初の描画の準備で、件数を減らしても大きくは下がらない。
- **10件の一覧は、全店の一覧より下がった**。中央値で、未ログインは全店の約 4 割（Node 26）〜約 3 割（Node 22）、ログイン中は約 2 割。遅い1割も同じくらい下がった。HTML は、未ログインで 244KB から 80KB、ログイン中で 723KB から 110KB になった。
- 10件でも残るのは、要求の全体（入口・middleware・組み立て）と loader の値の書き出し（全店の番号・店名・place_id・タグの番号・座標。上の見込みどおり変わらない）。カードの描画の分だけが減った。
- 全店の一覧（`shown=200`）の値は、F5 の R-12 の計り直し（未ログイン 9〜14ms、ログイン中・旅程表 10 件 18.2ms。どれも Node 26 の中央値）より小さく出た。道具の作りは同じなので、機械と Node の小さな版の違いと見る。F5 の倍率（この道具の値は workerd の 3.7〜5.7 倍以上）は F5 の回の機械で決めたものなので、この回の値を workerd の値に直すことはしない。比べるのは、同じ回の中の状態どうしだけ。
- **F4 の S-08 の基準との関係**: 基準（staging で 1102 が0件、CPU 時間の中央値 5ms 以下）は、F4 の全店の一覧で合格している（`docs/staging-checks.md` の F4 の 6）。F8 の既定の 10件の一覧は、同じ道具で全店の一覧の 2〜4 割の CPU なので、基準への余裕は F4 より大きくなる。全店を出した後（`shown=200`）は F4（F5 の C の変形を含む）と同じ重さで、上がるところは無い。staging の合否は、マージの後に F4 と同じく測る（quickstart の 6）。

### R-09 Google の費用（憲法 IV）

- Places UI Kit Query: 一覧で作る写真の部品は、出しているカードのうち画面に入ったものだけ。最後までスクロールしても、1回の表示で最大 10 件（押すごとに +10）。F4 の R-18 の見積もり（一覧 1 PV あたり 12 件）より多くならない。Issue #30 の目安（1人あたり約 23〜35 件）は spec の Assumptions。
- Dynamic Maps（地図）: 変わらない（開いたときだけ作る。押しても作り直さない）。
- 日次クォータの値は STATUS.md の T11（Nao）。`docs/architecture.md` の 7 節と `docs/poc/2026-11-14-cost-estimate.md` の「日次の上限は設けない」「一覧は全店を1ページ」は、2026-12-05 の決定と F8 に合わせて実装の中で直す。

### R-10 テストの作り（FR-015、憲法 VI）

- 単体（Vitest。`test/izakaya-search.test.ts`・`test/meta.test.ts`・`test/analytics-location.test.ts`・新しい `test/izakaya-list-more.test.ts`）: `parseShown`（spec の Edge Cases の値）、`withShown`・`withoutShown`・`izakayasMoreHref`（言語の指定なし・`utf8`・前後に空白のある店名・空のタグの値でも `shown` だけが変わる）、`buildMeta` の canonical・og:url、page_view を送るかの判定（`shouldSendPageView(前に送った URL, 今の URL)` を純粋な関数にする）、`listMoreState`（残りがちょうど10件で「次の10件」、9件で「残りの9件」、全件10・11・20・25）。
- 既にある単体のうち直すもの: 合成データの番号の並び（1〜18）を直に持つ `test/izakayas-route.test.ts`（67 行のあたり）と `test/db/izakaya-list.test.ts`（16 行のあたり）、`scripts/seed/test/synthetic.test.ts` の「新しい店はどれも fresh」（座標のある 9〜18 に絞る）。`scripts/seed/synthetic.ts` の注も直す。
- 合成データ（`scripts/seed/test/synthetic.test.ts`）: 載せている店が 25、座標とタグの無い店が10店増え、近い10件とタグの件数の前提が変わらないこと。
- E2E（Playwright）: spec の US1〜US4。写真の要素の数（スマホの幅で最後までスクロールして 10 以下、1回押して 20 以下。パソコンの幅で押しても残った要素が作り直されない）、`.data` の要求が出ないこと、page_view の数、canonical、フォーカス、件数の文、JavaScript を止めたときのリンクと `#`、戻る・読み直し・言語の切り替え・検索とタグでの件数、近い10件と地図のピン、F5 の「追加」が足したカードで動くこと。
- 既にある E2E のうち、全店が1ページに出ることを前提にしているもの（`expectCards(page, LISTED_IDS)` や `toHaveCount(LISTED_IDS.length)` を使うもの）を、10件で始まる形に直す。独立したレビューで見つけた箇所: `e2e/izakayas.spec.ts`（172・239 行のあたりと、写真の要素の数の確かめ）、`e2e/nearby.spec.ts`（255・312・411・446・465・492 行のあたり）、`e2e/map.spec.ts`（215・288 行のあたり）、`e2e/helpers/f4-screens.ts`（176・202 行のあたり。`e2e/contrast.spec.ts`・`e2e/screenshots.spec.ts` の一覧が使う）。
- 色のコントラスト（C-008）: `e2e/contrast.spec.ts` に、ボタンと件数の文が出た状態（最初の10件、残りの5件）を、ライトとダーク、日本語と英語で足す。
- 押してもピンを立て直さないこと（地図に付けた印が残ること）と、言語の指定の無い `/izakayas` で開いて押しても `.data` と page_view が出ないことを E2E で確かめる。
- 画面の撮影（関門2）: F8 の撮影を `specs/008-izakaya-list-more/screenshots/` に撮る。F4・F5 の撮影のファイルは撮り直さない（flow-forward）。`e2e/screenshots.spec.ts` の F4・F5 の一覧の撮影は、手元で流すと今の画面（10件）を撮るが、コミットしない。

## 独立したレビューで直したこと

2026-12-12、plan を別のエージェントが読んで確かめた（読むだけ。手元に依存が入っていないので、React Router の中身とテストの実行は確かめていない）。直したこと:

- **S-01（HIGH）**: 移る先を整えた検索の条件から作ると、言語の指定の無い URL などで `shown` 以外も変わり、loader と page_view が出る。今の `location.search` の `shown` だけを置き換える形にした（R-05 の `withShown`）。
- **S-01（MEDIUM）**: 経路の `shouldRevalidate` に条件を足す案は、同じ URL への2回目の押下で root の loader を呼ぶ。近い10件と同じ `defaultShouldRevalidate: false` に替え、root と一覧の `shouldRevalidate` は変えないことにした。（このとき「押した後、`location.search` が変わるまでの押下は無視する」とした決まりは、tasks のレビューで spec の Edge Cases〈2回目は1回目で頼んだ件数から足す〉に改めた。R-03）
- **S-02（HIGH）**: 直す既存のテストの一覧が足りなかった。R-10 に足した。店名に当たってはいけない語に、単体テストの語を足した。
- **ボタンの文言の境目（MEDIUM）**: spec（FR-002）は「残りが10件以上なら次の10件」。data-model は「10件を超えるとき」だった。spec にそろえた。
- **修飾キーと中ボタン（MEDIUM）**: 押下を止めない条件を足した（R-03）。
- **コントラスト（MEDIUM）**: ボタンと件数の文の状態を、色のコントラストの E2E に足した（R-10）。
- **tasks のレビュー（2026-12-12）で直したこと**は tasks.md の最後。研究の文書に関わるもの: 素早い2回押しは spec の Edge Cases（2回目は1回目で増えた件数から足す）にそろえ、contracts/screens.md の「無視する」を直した（R-03）。`scroll-margin-top` とふつうの `<a>`（R-03）。`parseShown` の引数をそろえた（R-01）。
- **小さなこと**: ピンの配列は近い10件でないとき `shops` だけに頼る（R-02）。`focus()` の書き方。architecture.md の直す節を文書の間でそろえた（3・4・5・7・10 節）。Node のバージョン。
