# Research: 旅程表への追加を居酒屋の詳細へ移す（F15）

**Feature**: [spec.md](spec.md)　**Plan**: [plan.md](plan.md)　**Date**: 2026-12-20

送った後の動き（画面を移らない送信・帯・「旅程表を見る」・失敗の知らせ）は F14 がすでに持っている（`specs/014-in-page-actions/` の R-01〜R-05）。F15 は「追加」の置き場所を居酒屋一覧から居酒屋の詳細へ移し、詳細に合う形（欄とボタンが1つずつ）にする。

## Selections for Gate 1（関門1で Nao が承認するもの）

### S-01 詳細のどこに置くか（FR-001）

今の詳細（スマホ）は、上から 店名とタグ → 写真の部品（写真・営業時間・帰属。高さはおよそ 500px） → 紹介文 → 「行き方を調べる」 → 「YouTube」。

| 案 | 中身 | 良い点 | 弱い点 |
| --- | --- | --- | --- |
| **A（おすすめ）** | 紹介文の後、「行き方を調べる」の前に、見出し「旅程表に追加」付きの枠（`--card` の地）を置く。枠の中は、旅程表を選ぶ欄、その下に「追加」（スマホでは幅いっぱい、高さ 44px） | 写真・営業時間・紹介文を見て決めた後に、そのまま押せる（読む順と決める順が合う）。外へ出る2つのリンクより前なので、サイトの中の操作が先に来る | スマホでは、開いた直後の1画面には入らない（下へ送る） |
| B | 店名とタグのすぐ下（写真の部品の上）に置く | 開いた直後の1画面に入る | 店を見る前に操作が来る。写真の部品が下へ押される |

### S-02 ログインしていない人に何を出すか（FR-006）

| 案 | 中身 | 良い点 | 弱い点 |
| --- | --- | --- | --- |
| **A（おすすめ）** | S-01 の枠と同じ場所に、案内の一言（案「ログインすると、旅程表に追加できます。」）と「ログイン」（`/login`。戻り先はこの詳細）を出す | 旅程表という機能があることに気づける。ログインした後は、この店の詳細に戻ってすぐ足せる | 文言が1つ増える。未ログインの詳細に、一行と1つのボタンが足される |
| B | 何も出さない | 画面が今のまま静か。文言が増えない | 旅程表の機能に気づく場所が、下のナビとログインの画面の紹介だけになる |

### S-03 旅程表を選ぶ欄の最初の値（FR-001）

| 案 | 中身 | 良い点 | 弱い点 |
| --- | --- | --- | --- |
| **A（おすすめ）** | 旅程表が1つだけのときは、それを選んだ状態で出す。2つ以上のときは「旅程表を選択」（空）から | 旅程表が1つの人は「追加」を1回押すだけで足せる（スマホで押す回数が減る）。1つなら取り違えが起きない | 旅程表の数で最初の値が変わる |
| B | いつも「旅程表を選択」（空）から（今の一覧と同じ） | 決まりが今と同じで短い | 旅程表が1つでも、毎回選んでから押す |

## Decisions（Nao の判断が要らないもの）

### R-01 詳細の部品（FR-001・FR-002・FR-004・FR-009）

- 新しい部品 `DetailAddToPlan`（`app/components/add-to-plan-form.tsx` に置く）: `<form method="post" action="/izakaya_plans?locale=…">` の中に、見出しで名前を付けた欄（`<label>`「旅程表を選択」は見た目で隠す。今の一覧と同じ）、`<input type="hidden" name="izakaya_plan[izakaya_id]">`、「追加」（`type="submit"`）。読み上げの名前は「追加」（画面の主題の店は h1 で分かるので、店名を足さない）。
- 送り方・帯・二重送信の止め方・旅程表を選んでいないときの理由は、今の `AddToPlanForm` と同じ決まりを使う。共通の部分（fetcher・帯・`nextPlanRequired`・`onSubmit`）は、1つのフック（`useAddToPlanSubmit`。案）に切り出し、一覧の部品（おぢのシートが使う）と詳細の部品の両方が使う。おぢのシートの動きと見た目は変えない。
- 経路の JavaScript を先に読む（`ActionRoutePreload`。F7）は、詳細の部品にも置く。

### R-02 詳細の loader（FR-003・FR-007）

- `app/routes/izakaya.tsx` の loader は、`context.get(userContext)` でログイン中かを見る（要求の値から読まない）。ログイン中のときだけ、`getIzakayaDetail` と `ownPlanOptionsStatement` を並べて読む（`Promise.all`。往復の待ちを足さない）。返す値に `isLoggedIn` と `plans`（番号と名前だけ）を足す。ログインしていないときは旅程表を読まない。
- `shouldRevalidate` を足し、店の追加の送信（`isAddItemSubmission`）の後は呼び直さない（root は F14 で済み）。写真の部品は `key` が同じなので作り直されないが、loader の D1 の読み取りと CPU を増やさないため。
- 詳細の HTML は、ログイン中は人ごとに変わる。今も詳細はキャッシュしていない（`Cache-Control` は付けていない）ので、変えない。

### R-03 居酒屋一覧から外す（FR-008）

- `app/routes/izakayas.tsx` から `AddToPlanForm`・`AddToPlanButton`・`planRequiredFlashId` を外す。
- `listIzakayas`（`app/lib/izakaya-list.server.ts`）から旅程表の文（`ownPlanOptionsStatement`）と、返す値の `plans` を外す（ログイン中の batch の文が5つから4つに）。
- 一覧の `shouldRevalidate` の「店の追加の後は呼び直さない」（F14）は残す。おぢのシート（一覧の画面の上に開く）からの追加が、今も一覧の画面で送られるため。

### R-04 JavaScript が無いときの戻り先（FR-010・FR-011）

- `POST /izakaya_plans` の action で、`inline` の無い要求の失敗と未ログイン（`requireUser` の戻り先）の道を、本文の `izakaya_plan[izakaya_id]` から作る。`parseId` と同じ形（`^[1-9][0-9]{0,8}$`）なら `/izakayas/<番号>?locale=<言語>`、合わなければ今の `/izakayas?locale=<言語>`。店が載せているかは見ない（存在を明かさない。FR-010）。
- 本文は今の `readAddItemRequest` で1回だけ読む（今も方法の確かめの後、ログインの確かめの前に読んでいる）。読む欄は今のまま。
- 詳細の画面は、root の loader のフラッシュが `izakaya_plans_plan_required` のとき、その id を詳細の部品に渡す（今の一覧の作り）。欄の下に理由を出し、欄に `autofocus`。

### R-05 旅程表が無いとき（FR-005）

- 枠の中に、案内の文（新しいキー。案「旅程表を作ると、この店を旅程表に追加できます。」）と、ボタンの見た目のリンク「旅程表を作成」（`plans.index.create_plan`。`/plans/new?locale=…`）を出す。おぢのシートの `oji.no_plans` と同じ形。
- 作った後は旅程表の詳細へ移る（F14 の S-02 の A のまま）。この店の詳細へ戻す仕組みは作らない（作成の画面に戻り先を足すのは F15 の範囲の外）。

### R-06 新しい文言（ja・en。案で、関門2で Nao が承認する）

| キー（案） | ja | en |
| --- | --- | --- |
| `izakayas.show.add_to_plan`（枠の見出し） | 旅程表に追加 | Add to a plan |
| `izakayas.show.no_plans`（R-05） | 旅程表を作ると、この店を旅程表に追加できます。 | Create a plan to add this izakaya to it. |
| `izakayas.show.login_to_add`（S-02 の A） | ログインすると、旅程表に追加できます。 | Log in to add this izakaya to a plan. |

「旅程表を選択」「追加」「旅程表を作成」「ログイン」は、今の辞書のキーを使う。一覧だけで使っていた `izakayas.index.select_plan`・`add_izakaya` は、詳細とおぢのシートが使い続けるので残す。

### R-07 既にある E2E の直し方（FR-013）

居酒屋一覧から足す前提の E2E は、次のように直す。

- `plan-add.spec.ts`（F5 US2 の中心）: 居酒屋一覧のプルダウンと「追加」の確かめを、詳細の欄とボタンの確かめに替える。一覧に追加が無いことの確かめを足す。JavaScript を止めた確かめは、詳細から足す形に替えて残す。
- `plan-journey.spec.ts`・`izakaya-list-more.spec.ts`・`in-page-actions.spec.ts`・`error-notices.spec.ts`・`e2e/helpers/error-notices.ts`・`e2e/helpers/f5-screens.ts`・`plans-csrf.spec.ts`・`contrast.spec.ts`・`screenshots.spec.ts`: 一覧から足していた所を、詳細から足す形に替える。`izakaya-list-more.spec.ts` の「足しても件数が保たれる」は、一覧で足せなくなるので外す（F14 の SC-002 の一覧の部分は、F15 で前提が無くなる）。
- おぢのシートから足す E2E（`oji-consult.spec.ts`・`oji-variety.spec.ts`）は変えない。

### R-08 費用と CPU（Platform Constraints）

- 居酒屋一覧（ログイン中）: D1 の batch の文が1つ減る。描く要素（プルダウンとカードごとのボタン）が減り、SSR の CPU も少し減る。
- 居酒屋の詳細（ログイン中）: 旅程表の文が1つ足される（自分の旅程表だけ。並べて読むので待ちは増えない）。ログインしていないときは今のまま。
- 足した後: 詳細を読み直さない。写真の部品（Place Details）を作り直さないので、Places UI Kit の件数は増えない。
