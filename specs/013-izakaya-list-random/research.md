# Research: 居酒屋一覧のランダムな並び（F13）

**Feature**: [spec.md](spec.md)　**Plan**: [plan.md](plan.md)　**Date**: 2026-12-19

軽めの spec（2026-12-19 Nao「軽めの spec で」）なので、決めることは少なく、F8（`specs/008-izakaya-list-more/research.md`）の作りに乗せる。

## Selections for Gate 1（関門1で Nao が承認するもの）

### S-01 E2E での種の扱い（FR-010、憲法 VI）

E2E は、今は一覧が番号の順で出ることを前提にしたもの（`e2e/izakaya-list-more.spec.ts` の「次の10件」の店の番号など）がある。

| 案 | 中身 | 良い点 | 弱い点 |
| --- | --- | --- | --- |
| **A（おすすめ）** | E2E のビルドだけ、種の無い URL で開いたときに決める種を決まった値にする（`wrangler.jsonc` の e2e の vars `LIST_SEED_FOR_TEST`。ほかの環境には置かない。置いてあっても e2e のとき以外は読まない）。混ぜる・URL に書く流れは本番と同じに通す。並びや URL に頼る E2E は、同じ混ぜる関数で期待の並びを作る形に直す | 本番と同じ流れ（種を決める → 混ぜる → URL に書く）を E2E で確かめられる | 今の E2E のうち、並びと一覧の URL に頼るものを直す手間がある |
| B | E2E のビルドでは、種が無いときは混ぜない（今の順）。F13 の E2E だけ、種の付いた URL で確かめる | 今の E2E を直さずに済む | 種が無いときの流れ（決める・URL に書く）を E2E で通さない。単体テストと staging だけになる |

本番の値に頼らないよう、A でも「決まった値を使うのは `CLOUDFLARE_ENV=e2e` のビルドだけ」をビルドの出力の検査（`scripts/check-build-artifacts.ts`）で確かめる。

### S-02 混ぜる前の並び（FR-001）

| 案 | 中身 |
| --- | --- |
| **A（おすすめ）** | 店の番号の順に並べてから混ぜる（`ORDER BY id`） |
| B | 今の表示順（`ORDER BY sort_order, id`）に並べてから混ぜる |

同じ種でも、混ぜる前の並びが変わると結果が変わる。表示順は取り込み（F12）で変わりうるが、番号は変わらない。A なら、店が足されたり非表示になったりしない限り、同じ種で同じ並びのまま。

## Decisions（Nao の判断が要らないもの）

### R-01 混ぜ方（FR-001）

Fisher–Yates の混ぜ方を、種から決まる乱数（F11 の `app/lib/oji/random.ts` の `mulberry32`）で回す。どの並びもほぼ同じ確からしさで出る。部品は `app/lib/seeded-shuffle.ts` に置き、`mulberry32` は `app/lib/oji/random.ts` から読み込む（移さない。おぢの部品は変えない）。約185店なら1回の混ぜる処理は 0.1ms 未満の見込み（CPU の上限 10ms の内。実測はマージの後に staging）。

### R-02 種の読み方と決め方（FR-002）

- 読み方: `random` の最後の値を、番号と同じ形（`^[1-9][0-9]{0,8}$`。`parseId`）で読む。合わない・無いときは null。
- 決め方: null のとき、サーバーが `crypto.getRandomValues` で 1〜999,999,999 の数を決める（種は秘密ではないが、Workers で使える乱数の口はこれが素直）。決めた種を loader の値（`seed`）で返す。
- 種はサーバーに保存しない。ログにも出さない（要求の URL には入るが、秘密でも個人を示す値でもない）。

### R-03 URL への書き込み（FR-002、Clarifications の Q1）

URL の種（`parseRandom`）が loader の `seed` と違うとき（無い・形に合わない）、画面が動き出した後（`useEffect`）に、`navigate({ pathname, search: withRandom(search, seed), hash }, { replace: true, preventScrollReset: true, state: location.state, defaultShouldRevalidate: false })` で今の URL を置き換える（F8 の「次の10件を表示」と同じやり方。loader を呼ばない。履歴は増えない）。`shouldRevalidate` は変えない（`defaultShouldRevalidate: false` で root と一覧の loader を呼ばない）。

### R-04 リンクとフォームに種を付ける（FR-003〜FR-006）

- `withRandom(search, seed)` / `withoutRandom(search)`: `shown` と同じく、今のクエリの文字と順を保って `random` だけを置き換える・除く（F8 の `withShown`・`withoutShown` に倣う）。
- 一覧の中: 「次の10件を表示」の href は `withRandom(location.search, seed)` を元に作る。検索・タグ・解除の href（`izakayasHref`）に種を足す（`shown` は今のとおり付けない）。店名検索のフォームに `<input type="hidden" name="random">` を足す。
- 言語の切り替え（`LocaleSwitcher`）: 今の URL を元に作るので、URL に種が書き込まれた後は種が残る。サーバーの描画（JavaScript が無いとき）でも付くよう、一覧の経路の loader の値（`useRouteLoaderData("routes/izakayas")`）に `seed` があり、今の URL に有効な種が無ければ、`withRandom` で足す。
- 一覧の外から一覧へのリンク（ヘッダー・下のナビ・トップのカード・旅程表の「居酒屋を追加」・失敗のときの戻り先）は今のまま（種を付けない）。
- 近い10件の「条件の変更」の見方（`latest.current.path`）と F8 の「頼んだ件数」の比べ方（`withoutShown`）は、`random` も除いた形で比べる（URL への書き込みを条件の変更とみなさない）。

### R-05 canonical・og:url と計測（FR-008・FR-009）

- `app/lib/meta.ts`: `withoutShown` を、`shown` と `random` の両方を除く `withoutListParams` に替える。
- 計測（`app/lib/analytics-location.ts`）: 許可リストに `random` を足さない（今のまま）。URL への書き込みでは、絞った URL が変わらないので page_view を送らない。テストで確かめる。

### R-06 近い10件（FR-007）

`selectNearest` は、距離が同じ店を、渡した配列の順で並べる。混ぜた並びを渡すと、距離が同じ店の選ばれ方が種で変わるので、距離が同じときは店の番号の順にする（`index` でなく `id` で比べる）。地図のピンは店の組だけで決まるので、そのまま。

### R-07 テストの作り（FR-010、憲法 VI）

- 単体テスト（Vitest）: `parseRandom`・`withRandom`・`withoutRandom`・`izakayasHref` の種、混ぜ方（同じ種で同じ並び、組が変わらない、種を変えて先頭の回数がおおよそそろう）、loader（種の有無で `seed` と並び）、canonical・og:url、計測、`selectNearest` の同じ距離。
- E2E（Playwright。S-01 の A）: 種の書き込み（履歴が増えない）、同じ種で同じ並び、JavaScript を止めて「次の10件」を押しても重なりと抜けが無い、言語の切り替え・戻る・読み直しで同じ並び、検索とタグで種が残る、ヘッダーから開き直すと種が変わる。既にある一覧の E2E と撮影は、決まった種での並びに合わせて直す。

### R-08 Free プランと費用

D1 の文の数は変わらない（`ORDER BY` を替えるだけ）。混ぜる処理は小さい。URL の書き込みはサーバーに要求しない。Google の写真の部品の数は F8 のまま（最初は10件）。費用は増えない。
