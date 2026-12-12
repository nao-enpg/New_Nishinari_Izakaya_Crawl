# Contract: 画面（F5）

E2E と撮影が確かめる、画面の約束。見た目の細部（色・余白）は実装で決め、C-008 の配色とコントラスト（4.5:1 以上）、D-019・D-020 の知らせ、F1 の共通の枠に従う。文言は辞書のキー（data-model.md の 5）。写真の場所は F4 の `PlacePhoto`（`data-testid="place-photo"`。画面に入ったときに部品を作る。部品はリンクにしない。表示できないときは代替の画像）。

## 共通

- 旅程表名・説明は、利用者が入れたまま出す（訳さない。HTML として解釈しない。説明は改行を保つ）。名前が無い旅程表は「名前なし」（`plans.untitled`）を斜体で出す（R-09）。
- 店名は、英語の画面でも日本語のまま、その要素に `lang="ja"`（日本語の画面では付けない。FR-027）。
- 同じ名前のボタンが並ぶもの（「見る」「編集」「削除」「詳細」「上へ」「下へ」）は、読み上げの名前を「ボタンの文字 + カードの見出し」にする（`aria-labelledby="<ボタンの文字の id> <見出しの id>"`。S-02）。旅程表の店のカードは、見た目は隠した位置の文字（`plans.show.position` の `{n}` を `fillMessage` で埋めたもの。「n 番目」）も足す（`aria-labelledby="<ボタンの文字の id> <見出しの id> <位置の id>"`。同じ店が2回入っても分かる。D-014）。
- 削除のボタン（旅程表・旅程表の店）は、画面が動き出すまで `disabled`。押すとブラウザ標準の確認（表示中の言語の `confirm_delete`）を出し、取り消したら何も送らない（S-03）。React Router の `<Form method="delete">` は HTML では `method="post"` になるので、JavaScript が無いまま送られないことを `disabled` で守る（店を外すの経路は POST を受けない。contracts/http.md）。
- 削除・外すの後は画面の移り（303）なので、フォーカスと知らせは、移った先の画面の決まり（F3 の Cookie の知らせ）に従う。
- 写真の部品の上に文字を重ねない（S-09・C-003）。

## 旅程表一覧（`/plans`）

上から順に:

1. ログイン中: 「旅程表を作成」（`plans.index.create_plan`。`/plans/new?locale=<言語>` へのリンク）。未ログイン: 「旅程表を作成(Googleログイン)」（`create_plan_login`。押すとヘッダーの「Googleログイン」と同じ流れでログインし、ログインの後は `/plans/new?locale=<言語>` に移る。JavaScript が無いときは `/login?locale=<言語>&return_to=…` へのリンク。S-04）。
2. カードの並び（1〜3列）。並びは作った日時の新しい順。0 件なら何も出さない（案内の文言は無い。現行どおり）。

旅程表のカード（`<article aria-labelledby>`）:

- 見出し（`h2`）: 旅程表名（リンクにしない）。
- 写真の場所: 並べた順で載せている店の1件目（`coverPlaceId`）。無ければ代替の画像（リンクにしない）。
- 操作の列: 「見る」（`plans.index.show`。`/plans/<番号>?locale=<言語>` へのリンク）。旅程表一覧では、持ち主に「編集」（`/plans/<番号>/edit?locale=<言語>`）と「削除」（`<Form method="delete" action="/plans/<番号>?locale=<言語>">`。確認つき）。マイページでは「見る」だけ（FR-023）。

## 作成（`/plans/new`）と編集（`/plans/:id/edit`）

- フォーム: 作成は `method="post" action="/plans?locale=<言語>"`、編集は `method="post" action="/plans/<番号>?locale=<言語>"`（JavaScript があってもなくても POST。R-01）。
- 欄（上から）: 旅程タイトル（`plan[name]`。`<input>`。ラベルは `activerecord.attributes.plan.name`。下に決まりの説明 `plans.form.name_hint`）、「他の人に公開する」（`plan[public]`。ふつうの `<input type="checkbox">`〈JavaScript が無くても切り替わる。R-07〉。値 `1`。隠し欄は付けない。作成は外れた状態）、旅程の説明（`plan[description]`。作成は1行の `<input>`、編集は4行の `<textarea>`。下に `plans.form.description_hint`）。
- ボタン: 作成は「作成」（`plans.new.submit`）、編集は「更新」（`plans.edit.submit`）。「戻る」（`back`。`/plans?locale=<言語>` へのリンク）。
- 検証に通らなかったとき（422）: フォームは、action を持つ経路の画面（作成は `/plans`、編集は `/plans/<番号>`）に描かれる（contracts/http.md）。入れた値を残し、フォームの上に失敗の知らせ（F1 の `FlashMessage`、種類は `danger`。`plans_create_danger`・`plans_update_danger`。shadcn/ui の `Alert` には `danger` の形が無いので使わない）。通らなかった欄に `aria-invalid="true"`。フォーカスは知らせを包む枠（`tabIndex={-1}`）に移す（JavaScript があるとき）。描くフォームと欄の並びは、作成・編集の画面と同じ（同じ部品）。
- 編集の画面は今の値を入れて出す（名前が無い旅程表は、旅程タイトルの欄を空で出す）。

## 詳細（`/plans/:id`）

上から順に:

1. 見出し（`h1`）: 旅程表名。その下に説明（無ければ枠を出さない）。
2. 持ち主だけ（FR-008）:
   - 公開設定: `plans.show.public` と、`public_true`「公開」か `public_false`「非公開」。
   - 公開中なら「Xに投稿」（`x_share`。`https://x.com/intent/tweet?text=…` へのリンク、`target="_blank"`・`rel="noopener noreferrer"`。R-10）。
   - 「居酒屋を追加」（`add_izakaya`。`/izakayas?locale=<言語>` へのリンク）。
   - 並べ替えの説明（`plans.show.description`）。
3. 店のカードの並び（並べた順。`<ol>`）。

店のカード（`<li>` の中の `<article aria-labelledby>`）:

- 見出し（`h2`）: 自前の店名（店の詳細 `/izakayas/<店の番号>?locale=<言語>` へのリンク）。
- 写真の場所（F4 の部品）。
- 操作の列: 「詳細」（`plans.show.show`。店の詳細へのリンク）。持ち主には「削除」（`<Form method="delete" action="/izakaya_plans/<行の番号>?locale=<言語>">`。確認つき）、「上へ」「下へ」（S-02）。
- **載せていない店**（`listed: false`。FR-024）: 見出しの店名はリンクにしない。「今は見られない店」（`plans.show.unavailable`。アイコンと文字。色だけに頼らない）の印を出す。写真の場所は代替の画像（リンクにしない。部品を作らない）。「詳細」は出さない。持ち主の「削除」「上へ」「下へ」はほかの店と同じ。

並べ替え（持ち主だけ。画面が動き出してから。S-01・S-02・research.md R-06）:

- ドラッグ: カード全体を、マウス（5px 動かしたら開始）とタッチ（250ms の長押し。その間に 5px 動けばスクロール）でつかむ。押し始めた場所がリンク・ボタン・入力の部品（写真の部品の中のリンクを含む。`composedPath()` で見る）なら始めない。カードは文字の選択と iOS の長押しのメニューを出さない。ドラッグ中のカードは、破線の枠・影・不透明度で見分ける（色だけに頼らない）。画面の端に近づけると自動でスクロールする。
- dnd-kit の既定の読み上げ（英語）は出さない（`accessibility.announcements` はどれも何も返さない。`screenReaderInstructions.draggable` は `plans.show.description` の訳語。S-01）。
- 「上へ」「下へ」: `<button type="button">`。矢印のアイコン（飾り）と文字。高さ 44px 以上。先頭の「上へ」と最後の「下へ」は `aria-disabled="true"`（押しても何もしない）。画面が動き出すまでは `disabled`。押した後、フォーカスは動かした店の同じボタンに残す。
- 動かしたら（ドラッグ・ボタンとも）: 画面の順をすぐ変え、保存の要求を出す（contracts/http.md の「並べ替え」）。読み上げの領域（`aria-live="polite"`、見た目は隠す）に `plans.show.moved`（`{name}`・`{n}` を `fillMessage` で店名と新しい位置に埋めたもの）を出す（同じ文が続いても読まれるよう、いったん空にしてから入れる）。
- 保存に失敗したら（400・401・404・409・500・通信の失敗のどれも）: 画面の順を並べ替える前の順に戻し、ブラウザ側の知らせ（F3 の `useClientFlash`。`danger`・`plans_reorder_danger`）を出す。画面はエラーページにならない。409 なら画面の値を読み直す。
- 画面の値（loader の店の並び）が替わったら（店を外した後・409 の読み直しの後）、画面の順を作り直す。
- 持ち主でない人には、ドラッグも「上へ」「下へ」も「削除」も出さない。

## 居酒屋一覧（`/izakayas`。F4 の差し込み口）

ログイン中で自分の旅程表が1つ以上あり、カードが1件以上あるとき（2026-12-12 の Nao の決定で、プルダウンは一覧の上に1つ。差分台帳 C-024、research.md の S-08・R-12）:

- **一覧の上の共有のフォーム**（地図の後、カードの並びの直前。追従はさせない）:
  - `<form id="<一意の id>" method="post" action="/izakaya_plans?locale=<言語>">`。id は `useId` で作る。
  - `<select name="izakaya_plan[plan_id]">`: 最初の項目は「旅程表を選択」（`izakayas.index.select_plan`、値は空）。続けて自分の旅程表（作った日時の新しい順。名前が無いものは「名前なし」）。読み上げの名前は「旅程表を選択」（見た目は隠した `label`）。`required` は付けない（選ばずに押したときは、サーバーの失敗の知らせ。US2 の 4）。
  - フォームの中には、ほかの入力の欄を置かない（店の番号の隠し欄は無い）。
- **各カードの差し込み口（ハートの後）**:
  - 「追加」（`izakayas.index.add_izakaya`）: `<button type="submit" form="<共有のフォームの id>" name="izakaya_plan[izakaya_id]" value="<その店の番号>">`。押したボタンの名前と値だけが送られるので、その店の番号と、一覧の上で選んだ旅程表の番号が送られる。
  - 読み上げの名前は「追加 + 店名」（`aria-labelledby` で、ボタンの文字とカードの見出しを指す。見出しの id は `IzakayaCard` が差し込み口に渡す）。
- JavaScript が無くても動く（ふつうのフォームの送信。`form` 属性はブラウザの標準）。要求の形（contracts/http.md の R17）と、足した後に旅程表の詳細へ移ることは変えない。
- 新しい文言は無い。居酒屋の詳細とマイページのお気に入りのカードには出さない。ログインしていないとき・旅程表が無いときは、プルダウンも「追加」も出さない。

## マイページ（`/profile`）

F4 のお気に入りの後、「戻る」の前に:

- 見出し（`h2`）「作成した旅程表」（`profiles.show.plan_list`）。
- 自分の旅程表のカード（旅程表一覧と同じカードの部品。中身は写真・旅程表名・「見る」だけで、「編集」「削除」は出さない。FR-023・S07）。並びは作った日時の新しい順。無いときは見出しだけ。
- 現行の「背景に1件目の店の写真」のカードはやめる（S-09・C-003）。

## 撮影（関門2。`e2e/screenshots.spec.ts`）

合成データと偽の Google で、ライト／ダーク × 日本語／英語:

- 旅程表一覧（未ログイン・ログイン中）、作成の画面（初め・検証の失敗）、編集の画面、詳細（持ち主・公開中で X の投稿あり／他人の公開中の旅程表／載せていない店の入った旅程表）、並べ替えの保存の失敗の知らせ、居酒屋一覧のプルダウン（一覧の上のプルダウンと、カードの「追加」）、マイページの旅程表。
