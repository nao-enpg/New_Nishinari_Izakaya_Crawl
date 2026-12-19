# Research: 居酒屋一覧のランダムな並び（F13）

**Feature**: [spec.md](spec.md)　**Plan**: [plan.md](plan.md)　**Date**: 2026-12-19

軽めの spec（2026-12-19 Nao「軽めの spec で」）なので、決めることは少なく、F8（`specs/008-izakaya-list-more/research.md`）の作りに乗せる。

## Selections for Gate 1（関門1で Nao が承認するもの）

### S-01 E2E での種の扱い（FR-010、憲法 VI）

E2E は、今は一覧が番号の順で出ることを前提にしたもの（`e2e/izakaya-list-more.spec.ts` の「次の10件」の店の番号など）がある。

| 案 | 中身 | 良い点 | 弱い点 |
| --- | --- | --- | --- |
| **A（おすすめ）** | E2E のビルドだけ、種の無い URL で開いたときに決める種を決まった値にする（`wrangler.jsonc` の e2e の vars `LIST_SEED_FOR_TEST`。ほかの環境には置かない。置いてあっても `APP_ENV` が `e2e` のとき以外は読まない）。混ぜる・URL に書く流れは本番と同じに通す。並びや URL に頼る E2E は、同じ混ぜる関数で期待の並びを作る形に直す。F13 の E2E は、決まった種と違う種（例: `random=777`）の URL から始め、移った先の URL と各リンク・フォームの `random` の値をはっきり確かめる（決まった種のままでは、種の引き継ぎが漏れても同じ並びになり、見逃すため） | 本番と同じ流れ（種を決める → 混ぜる → URL に書く）を E2E で確かめられる | 今の E2E のうち、並びと一覧の URL に頼るものを直す手間がある |
| B | E2E のビルドでは、種が無いときは混ぜない（今の順）。F13 の E2E だけ、種の付いた URL で確かめる | 今の E2E を直さずに済む | 種が無いときの流れ（決める・URL に書く）を E2E で通さない。単体テストと staging だけになる |

A でも「決まった値を使うのは e2e だけ」を2つで確かめる: `APP_ENV` が local・staging・production のときに決まった種を使わない単体テスト（`test/e2e-route-guard.test.ts` と同じ形）と、ビルドの出力の検査（`scripts/check-build-artifacts.ts`。本番のビルドに値が無く、`--expect-present` で E2E のビルドにはある〈検査が素通りしていないこと〉）。決まった種は、F8 と近い10件の E2E の前提（足した10件に詳細へ移る店がある、最初の10件の外に座標のある店がある）が成り立つ値を選び、その前提を確かめるテストを置く。

### S-02 混ぜる前の並び（FR-001）

| 案 | 中身 |
| --- | --- |
| **A（おすすめ）** | 店の番号の順に並べてから混ぜる（`ORDER BY id`） |
| B | 今の表示順（`ORDER BY sort_order, id`）に並べてから混ぜる |

同じ種でも、混ぜる前の並びが変わると結果が変わる。表示順は取り込み（F12）で変わりうるが、番号は変わらない。A なら、店が足されたり非表示になったりしない限り、同じ種で同じ並びのまま。

## Decisions（Nao の判断が要らないもの）

### R-01 混ぜ方（FR-001、Clarifications の Q2）

店ごとに「種と店の番号」から決まる乱数のかぎ（MurmurHash3 の混ぜ方で種と番号を混ぜ、F11 の `app/lib/oji/random.ts` の `mulberry32` に通した 0 以上 1 未満の数）を作り、かぎの小さい順に並べる（同じなら番号の順）。部品は `app/lib/seeded-shuffle.ts`（`seededShuffle`・`seededKey`）。

- かぎは店ごとに決まるので、検索やタグで絞った店は、全店の並びの中の順のまま残る（同じ並びの中で絞る。Q2 のとおり）。
- かぎはほぼ一様でたがいに独立なので、どの店もどの位置にもほぼ同じ確からしさで出る（単体テストで、25店 × 4000 の種の全部の位置を確かめる）。
- 実装の途中（2026-12-19）で、はじめの Fisher–Yates では絞った店の組を混ぜ直すことになり、Q2 の「同じ並びの中で絞る」と合わないと分かったので、この形に替えた。
- 約185店なら1回の並べ替えは 0.1ms 程度の見込み（CPU の上限 10ms の内。実測はマージの後に staging）。

### R-02 種の読み方と決め方（FR-002）

- 読み方: `random` の最後の値を、番号と同じ形（`^[1-9][0-9]{0,8}$`。`parseId`）で読む。合わない・無いときは null。
- 決め方: null のとき、サーバーが `crypto.getRandomValues` で 1〜999,999,999 の数を決める（種は秘密ではないが、Workers で使える乱数の口はこれが素直）。決めた種を loader の値（`seed`）で返す。
- 種はサーバーに保存しない。ログにも出さない（要求の URL には入るが、秘密でも個人を示す値でもない）。

### R-03 URL への書き込み（FR-002、Clarifications の Q1）

URL の種（`parseRandom`）が loader の `seed` と違うとき（無い・形に合わない）、画面が動き出した後（`useEffect`。依存は `[seed, location.search]`。一覧にいるまま下のナビで開き直したとき〈部品は作り直されず、loader の値だけが新しい種に替わる〉も書き込む）に、`navigate({ pathname, search: withRandom(search, seed), hash }, { replace: true, preventScrollReset: true, state: location.state, defaultShouldRevalidate: false })` で今の URL を置き換える（F8 の「次の10件を表示」と同じやり方。loader を呼ばない。履歴は増えない）。書き込みが終わる前に「次の10件を表示」を押しても種が落ちないよう、押したときの `navigate` も `withRandom(location.search, seed)` を元にする。`shouldRevalidate` は変えない（`defaultShouldRevalidate: false` で root と一覧の loader を呼ばない）。

### R-04 リンクとフォームに種を付ける（FR-003〜FR-006）

- `withRandom(search, seed)` / `withoutRandom(search)`: `shown` と同じく、今のクエリの文字と順を保って `random` だけを置き換える・除く（F8 の `withShown`・`withoutShown` に倣う）。
- 種は1つだけ: リンクに付ける種は、いつも loader の `seed`（URL から読んだ値ではない）。`IzakayaQuery` には足さず、`izakayasHref(query, locale, seed)` の別の引数で渡す（URL の値を渡すと、JavaScript が無いときに種の無いリンクが残り、描画の食い違いも起きるため）。「0件の印」（`search.none`）で早く返る道でも `seed` を返す。
- 一覧の中: 「次の10件を表示」の href は `withRandom(location.search, seed)` を元に作る。検索・タグ・解除の href（`izakayasHref`）に種を足す（`shown` は今のとおり付けない）。店名検索のフォームに `<input type="hidden" name="random">` を足す。
- 言語の切り替え（`LocaleSwitcher`）: 今の URL を元に作るので、URL に種が書き込まれた後は種が残る。サーバーの描画（JavaScript が無いとき）でも付くよう、一覧の経路の loader の値（`useRouteLoaderData("routes/izakayas")`）に `seed` があり、今の URL に有効な種が無ければ、`withRandom` で足す。
- 一覧の外から一覧へのリンク（下のナビ・トップのカード・旅程表の「居酒屋を追加」・失敗のときの戻り先）は今のまま（種を付けない）。
- 近い10件の「条件の変更」の見方（`latest.current.path`）と F8 の「頼んだ件数」の比べ方（`withoutShown`）は、`withoutShown(withRandom(search, seed))` で比べる（種の無い URL への書き込みは同じとみなし、下のナビで開き直して種が変わったときは条件の変更とみなす）。
- ログインの戻り先（`return_to`）は今の URL から作るので、書き込みの後は種が入る（ログインの後も同じ並び。spec の Edge Cases）。

### R-05 canonical・og:url と計測（FR-008・FR-009）

- `app/lib/meta.ts`: `withoutShown` を、`shown` と `random` の両方を除く `withoutListParams` に替える。
- 計測（`app/lib/analytics-location.ts`）: 許可リストに `random` を足さない（今のまま）。URL への書き込みでは、絞った URL が変わらないので page_view を送らない。テストで確かめる。

### R-06 近い10件（FR-007）

`selectNearest` は、距離が同じ店を、渡した配列の順で並べる。混ぜた並びを渡すと、距離が同じ店の選ばれ方が種で変わるので、距離が同じときは店の番号の順にする（`index` でなく `id` で比べる）。地図のピンは、置く順（重なったピンの上下）が種で変わらないよう、店の番号の順に並べてから作る。

### R-07 テストの作り（FR-010、憲法 VI）

- 単体テスト（Vitest）: `parseRandom`・`withRandom`・`withoutRandom`・`izakayasHref` の種、混ぜ方（同じ種で同じ並び、組が変わらない、25店を4000回混ぜて 25×25 のどの位置の回数も期待の 0.6〜1.4 倍。種が決まっているので結果はぶれない。先頭だけでなく全部の位置を見るので、素朴な混ぜ方の偏りも捕まえる）、loader（種の有無で `seed` と並び。乱数を差し込んで、種の無い要求2回で違う種）、canonical・og:url、計測、`selectNearest` の同じ距離、地図のピンの順。今の並び・型に頼る単体テストと結合テスト（`test/db/izakaya-list.test.ts` の表示順、`test/nearby.test.ts` の同じ距離、`test/izakayas-route.test.ts` の返す値、`test/izakaya-search.test.ts`・`test/izakayas-page.test.tsx`・`test/locale-link.test.tsx` の href）は、先に書き直す。
- E2E（Playwright。S-01 の A）: 決まった種と違う種の URL から始め、種の書き込み（履歴が増えない）、同じ種で同じ並び、JavaScript を止めて「次の10件」を押しても重なりと抜けが無い（移った先の URL の `random` も見る）、言語の切り替え・戻る・読み直しで同じ並び、検索とタグで種が残る（href とフォームの hidden の値も見る）。下のナビとトップのカードの href に `random` が無いこと（開き直すと種が変わることは、単体テストで確かめる）。既にある一覧の E2E と撮影は、決まった種での並びに合わせて直す。`goto` の直後に URL を見るときは、書き込みを待つ helper（`e2e/helpers/` に足す）を使う。

### R-08 Free プランと費用

D1 の文の数は変わらない（`ORDER BY` を替えるだけ）。混ぜる処理は小さい。URL の書き込みはサーバーに要求しない。Google の写真の部品の数は F8 のまま（最初は10件）。費用は増えない。

## 独立したレビューで直したこと（2026-12-19。Opus のサブエージェント。高 1・中 5・低 10）

全部を反映した。

- 高1: 決まった種のままでは種の引き継ぎの漏れを E2E で見逃す → F13 の E2E は別の種から始め、URL・href・hidden の `random` を確かめる（S-01、R-07、T021）。
- 中: 開き直すと種が変わることの確かめ（単体テストに移し、SC-001 を測れる形に）／書き込みの effect の依存と、書き込み前の「次の10件」（R-03）／種を `IzakayaQuery` に入れず loader の `seed` だけにする（R-04）／書き直す今のテスト（T005・T005a・T010・T016）／今の E2E の直しの対象と helper と種の選び方（T022）。
- 低: `return_to` に種が入る（Edge Cases）／失敗のときの戻り先で種が消える（Edge Cases）／e2e 以外で決まった種を使わない確かめ（S-01、T010、T023、CHK010）／偏りのテストを全部の位置に（R-07、T002）／「ヘッダー」を「下のナビ」に／FR-001 の言い方／地図のピンの順（FR-007、R-06）／HTML のキャッシュ（Assumptions、T025）／比べ方（R-04）／F8 の頃の URL（Edge Cases）。

## 実装の後のコードの独立したレビュー（2026-12-19。Opus のサブエージェント。高 0・中 2・低 6）

- 中: 書き込みの effect の確かめ → workerd に DOM が無いので E2E で確かめると tasks.md の T011 に書き、`.data` の要求が出ないことを E2E に足した。
- 中: architecture.md とコードの食い違い（10 節の canonical、14 節の一覧の並び、R05 の前半、2 節の部品、版の履歴）と、tasks.md の T013・T014 の名前 → 直した。
- 低: 言語の切り替えで経路の loader の値を読むのに、例外を受け止める書き方をやめ、経路の状態の文脈を直に読む形にした。
- 低: おぢのシートが種の書き込みで閉じる → 画面の移動の見分けから `random` を除いた。帯も書き込みで消えうるので、コントラストと暗い配色の E2E は書き込みを待ってから操作する。
- 低: 履歴の確かめを、書き込みの前に記録した値で比べる形にした。
- 低: `#` 付きの F8 の頃の URL と、JavaScript が無いときに種の無い URL で始めたときの「戻る」・ログインは、spec の Edge Cases に書いた（直さない）。
- 低: `izakayasHref`（`random` を `locale` の前）と `withRandom`（末尾）で種の位置が違う → 動きに影響しないので今のまま。
