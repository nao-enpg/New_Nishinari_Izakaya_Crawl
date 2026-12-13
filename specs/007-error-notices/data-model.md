# Data Model: エラーの知らせ（F7）

**Spec**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Date**: 2026-12-13

D1 のテーブル・列・文は変えない（マイグレーションなし）。ここに書くのは、コードの中の値の形と、辞書のキー。

## 1. 失敗の種類 `ActionFailure`（R-02）

```ts
// app/lib/action-failure.ts
export type ActionFailure =
  | "validation"       // 入力の検証（欄ごとの理由は 3）
  | "unauthenticated"  // ログインしていない（切れた）
  | "not_found"        // 無い・他人の・載せていない（区別しない。FR-004）
  | "conflict"         // ほかの画面で変わっていた（並べ替えの 409）
  | "invalid"          // 本文の形が合わない（並べ替えの 400。ふつうは起きない）
  | "network"          // 通信の失敗（clientAction が受け止めた TypeError）
  | "server";          // サーバーの失敗（500 以上のエラーの応答と、中身を消した Error）

// app/lib/plans/rules.ts（F5 の型を壊さない）
export type PlanFailure = ActionFailure;
```

- `classifyThrown(error): { kind: "rethrow" } | { kind: "failure"; failure: "network" | "server" }`（R-03。純粋）。リダイレクト・400〜499 のエラーの応答・`AbortError` は `rethrow`、500 以上のエラーの応答と、`TypeError` でない `Error` は `server`、`TypeError` は `network`。
- `runServerAction(serverAction)`: 返した値はそのまま、投げた値は `classifyThrown` で分ける。
- `isFailedActionResult(actionResult): boolean`（純粋）: `network`・`server`・`unauthenticated` の失敗の値なら真。root と送った経路の `shouldRevalidate` が使い、真なら読み直さない（R-03）。

## 2. 操作 `ActionOperation` と帯のキー（R-02）

```ts
// app/lib/action-notice.ts
export type ActionOperation =
  | "favorite_add" | "favorite_remove"   // ハート
  | "profile_inline"                     // 名前のその場の編集
  | "reorder"                            // 並べ替え
  | "plan_create" | "plan_update" | "plan_destroy" | "plan_item_destroy"  // ページを移る送信（S-04）
  | "map_load"                           // 地図
  | "login";                             // Google ログイン

export function noticeKeyFor(operation: ActionOperation, failure: ActionFailure): NoticeSpec | null;

type NoticeSpec = { type: FlashType; key: FlashKey; login?: true };  // login: 帯にログインの画面へのリンク（/login?locale&return_to=今の画面。R-05）
```

- 返す値は research.md R-02 のテーブルのとおり。`null` は「帯を出さない」（ハートを入れるときの `not_found`、`validation`〈欄の下に出す〉、ページを移る送信の `unauthenticated`〈302 で移る〉）。
- 現在地（`geolocation_*`）は操作の失敗の種類を持たないので、今のキーをそのまま帯に出す。

## 3. 欄の誤り（R-06〜R-08）

| フォーム | 欄（画面の上からの順） | 理由（サーバーの値） | 辞書のキー |
| --- | --- | --- | --- |
| 名前（その場・画面） | `name` | `blank`・`too_long`（本文に名前が無いときも `blank`） | `field_errors.name_blank`・`field_errors.name_too_long` |
| 旅程表（作成・編集） | `name` → `description` | `blank`・`name_too_long`・`description_too_long` | `field_errors.plan_name_blank`・`plan_name_too_long`・`plan_description_too_long` |
| 店の追加 | `plan_id` | `plan_required`（ブラウザの確かめ、または Cookie のフラッシュ） | `flash.messages.izakaya_plans_plan_required`（ブラウザの確かめもサーバーからも同じ1つ） |
| 問い合わせ | `email` → `message` | `blank`（ブラウザの確かめだけ） | `field_errors.contact_email_blank`・`contact_message_blank` |

- `fieldErrorKey(form, reason)` と `firstInvalidField(form, reasons)`（純粋）。
- 理由の文に、上限の数（50・500）は定数から差し込む（`fillMessage`。F5 と同じ）。入力した値は入れない。

## 4. 残りの文字数（R-09）

```ts
// app/lib/char-count.ts
export function charCount(value: string, max: number): { count: number; remaining: number; over: number };
```

- `count = countGraphemes(value)`、`remaining = max - count`（負にもなる）、`over = max(0, count - max)`。
- 上限: 名前 `NAME_MAX_GRAPHEMES`（50）、旅程タイトル `PLAN_NAME_MAX_GRAPHEMES`（50）、説明 `PLAN_DESCRIPTION_MAX_GRAPHEMES`（500）。新しい定数は作らない。

## 5. 辞書のキー（R-02・R-04・R-06・R-09・R-11）

文言は実装の中で文案を出し、関門2で Nao が承認する。ここではキーと意味だけ決める。

| キー | 意味 | 種類（S-03） |
| --- | --- | --- |
| `flash.messages.session_expired` | ログインが切れた。もう一度ログインして続ける | alert |
| `flash.messages.izakaya_plans_plan_required` | （欄の下に出す）旅程表を選んでから追加する | ―（欄の下） |
| `flash.messages.action_network_failure` | 通信がつながらなかった。電波の良い所でもう一度 | danger |
| `flash.messages.action_server_failure` | サーバーで問題が起きた。時間を置いてもう一度 | danger |
| `flash.messages.map_load_failure` | 地図を読み込めなかった | danger |
| `flash.messages.plans_reorder_conflict` | ほかの画面で並びが変わっていたので、今の並びにした | notice |
| `field_errors.*` | 3 のテーブルの欄の理由 | ―（欄の下） |
| `char_count.remaining`・`char_count.over`・`char_count.limit_reached` | 残り◯文字／◯文字多い／（読み上げ）◯文字までです | ― |
| `profiles.name_hint` | （JavaScript が無いときの）名前の決まりの説明。必須・50 文字まで | ― |
| `action_notice.close`・`action_notice.login` | 帯の閉じるボタン・ログインの画面へのリンク | ― |
| `errors.network_error.title`・`errors.network_error.body` | （ブラウザの中で画面を移るときに通信が切れた）エラーページの見出しと本文（R-11） | ― |

- エラーページの 404・500 は、今のキー（`errors.not_found.*`・`errors.server_error.*`・`errors.back_to_top`）をそのまま使う。500 の本文は、帯のサーバーの文と同じ形になるよう文案で合わせる（R-11）。
- 欄の理由と残りの文字数は、`errors` の下に置かない（`errors` はエラーページの文の場所のため）。

- 操作の名前を文に入れるか（「お気に入りを保存できませんでした。通信が…」）で、通信とサーバーの文を操作ごとに分けるかが変わる。文案で決め、分けるならキーを `<操作>_network_failure` の形で足す（関門2）。
- 使わなくなるキー: `profiles_update_danger`・`plans_create_danger`・`plans_update_danger`（欄の下の理由に替わる）。`oauth_login_failure` は通信・サーバーの文に替わる。使っている所が無くなったら消す。
- `test/i18n.test.ts` の「使われていない訳語が無い」は、`flash.messages.*` と、キーで引く `field_errors.*`（`LOOKED_UP_BY_KEY` に足す）を確かめから外す。この2つは tasks の最後で、キーごとに `grep` で使う所を見る。ほかのキー（`char_count.*`・`action_notice.*`・`profiles.name_hint`・`errors.network_error.*`）は画面のコードに道筋で書くので、今の確かめが働く。
- 種類を変えるキー（S-03 の A）: `izakaya_plans_create_failure`・`favorites_not_found` を `alert` → `danger`（使う所で渡す種類を替える）。`geolocation_failed`・`geolocation_unsupported` は D-030 のとおり `alert` のまま。

## 6. 知らせの2つの場所（R-01、S-01）

| 場所 | 中身 | 持ち方 | 消える時 |
| --- | --- | --- | --- |
| ヘッダーの下（`FlashArea`） | Cookie のフラッシュ（画面を移った先）。`FIELD_FLASH_KEYS`（`izakaya_plans_plan_required`）は除く | root の loader の `flash`（今のまま） | 次の移動（今のまま） |
| 画面の下の帯（`ActionNoticeBar`） | ブラウザ側の知らせ（S-01 の A なら、すべて） | `ActionNoticeProvider` の `{ notice: NoticeSpec \| null; id: number; returnFocusTo: HTMLElement \| null }` | 閉じる・次の画面を移らない操作の開始・移動 |

- `returnFocusTo`: `show` のときの `document.activeElement`。閉じるボタンにフォーカスがあって閉じたときだけ、これが画面に残っていればそこへ、無ければ `<main>` の見出しへフォーカスを戻す（R-01）。

## 7. 応答の値の形（contracts/http.md の要約）

```ts
// clientAction（runServerAction）が作る失敗は、どの経路もこの1つの形
type ClientActionFailure = { ok: false; error: "network" | "server" };

// 名前の更新（profile.tsx）。成功の判定は ok === true（"ok" in data にしない）
type ProfileActionResult =
  | { ok: true }
  | { error: "invalid_name"; reason: "blank" | "too_long"; name: string }   // 422（reason を足す。名前が読めないときは blank と空の name）
  | { error: "unauthenticated" }                                            // 401（inline だけ。行が無い !updated も。足す）
  | ClientActionFailure;

// お気に入り（favorites.tsx・favorite.tsx）。成功の判定は "favoriteId" in data で、error が無いとき
type FavoriteResult =
  | { favoriteId: number | null; notFound?: true }
  | { favoriteId: null; error: "unauthenticated" }                          // 401（inline だけ。足す）
  | ClientActionFailure;

// 旅程表の作成・編集（plans.tsx・plan.tsx）
type PlanFormActionResult =
  | { failure: "validation"; values: PlanFormValues; reasons: PlanFormReason[] }   // 422（今のまま）
  | ClientActionFailure;                                                           // 入れた値は欄に残る（fetcher で送るため）

// 削除・店を外す（fetcher.data）
type DestroyActionResult = ClientActionFailure;                                    // 成功は 303

// 店の追加（parseAddItem）
type AddItemResult =
  | { ok: true; planId: number; izakayaId: number }
  | { ok: false; failure: "validation"; reason: "plan_required" | "invalid" };     // reason を足す
```
