# Data Model: 基盤と静的ページ（F1）

**Feature**: F1 | **Spec**: [spec.md](spec.md) の Key Entities

F1 は D1（データベース）を使わない。ここでは、画面の間で受け渡す値の形を決める。D1 のスキーマは F2 で作る（方針は research.md R-17）。

## Locale（表示言語）

| 項目 | 型 | 規則 |
| --- | --- | --- |
| 値 | `"ja" \| "en"` | `LOCALES = ["ja", "en"] as const`。既定は `ja` |

- 決め方とリンクの規則は [contracts/locale.md](contracts/locale.md)。
- 保存しない（Cookie にも D1 にも入れない）。要求ごとに URL から決める（D-023）。

## Messages（訳語の辞書）

| 項目 | 型 | 規則 |
| --- | --- | --- |
| `ja` | 入れ子のオブジェクト（葉は文字列） | 正。`as const` |
| `en` | `Messages`（`ja` と同じ形） | `satisfies Messages`。キーの欠けは型エラー |
| `messages` | `Record<Locale, Messages>` | |

- キーの形は、現行の訳語のキー（`header.login` など）を引き継ぐ。識別子に使えない文字は `_` にする。
- F1 で持つキーの範囲（実装で中身を写す。文言は台帳の `source/locales/views.*.yml`）:

| 上の階層 | 中身 | 出どころ |
| --- | --- | --- |
| `layouts.application` | `title`（サイト名） | 現行のキー |
| `header` | `title`、`login`、`locale_ja`（JP）、`locale_en`（EN） | 現行のキーと、直書き（D-007）。Google のロゴの alt は持たない（飾りにして空に。D-028） |
| `footer` | `contact`、`terms_of_use`、`privacy_policy`、`tag`、`title`、`x_logo_alt` | 現行のキーと、直書き（D-007） |
| `static_pages.top` | `welcome`（両方とも英語。Q-007）、`description`、`izakaya`、`izakaya_description`、`plan`、`plan_description` | 現行のキーと、直書き（D-007）。カードの aria-label（直書きの「呑みに行く」「呑み計画を立てる」）は、同じ文言の `izakaya`・`plan` を使う |
| `static_pages.contact` | `contact_form`、`e_mail`、`msg`、`submit`、`email_placeholder` | 現行のキー（`e-mail` → `e_mail`）と、直書き（D-007） |
| `meta` | `description` | 新しい（D-022。2026-12-05 に Nao が承認） |
| `errors` | `not_found.title`・`not_found.body`、`server_error.title`・`server_error.body`、`back_to_top` | 新しい（C-013・Q-006） |
| `flash` | `types`（`success`・`danger`・`notice`・`alert`。種類の読み上げの名前）と `messages`（操作ごとの文言。F1 では空。使う機能（F3 以降）が足す） | 新しい（D-020）。種類の名前と文言を分け、種類の名前を文言として送れないようにする |

- `header.mypage`・`header.logout` など、ログイン後の文言は F3 で足す（使わないキーは置かない。FR-013）。
- 画面のコードでは、訳語を `t.<道筋>`（`useT()`）か `messages[locale].<道筋>`（`meta` など、フックを使えない所）で、道筋を省略せずに書く（途中の階層を変数に入れない）。未使用の訳語のテストは、この書き方を探す。種類で引く `flash.types` だけは例外で、テストの許可の一覧に理由と一緒に書く。エラーページの文言は、状態コードで `t.errors.not_found.title` と `t.errors.server_error.title` を書き分ける（種類で引かない）。

## Flash（操作の結果の知らせ）

| 項目 | 型 | 規則 |
| --- | --- | --- |
| `type` | `"success" \| "danger" \| "notice" \| "alert"` | 現行の4種類 |
| `key` | 辞書の `flash.messages` の下のキー（文字列のリテラルの型） | 文言そのものは持たない。Cookie を読む関数は、許すキーの一覧を受け取る |

- 生まれ方と消え方:

```text
（なし）──操作の応答で setFlash──▶ Cookie に保存 ──次の要求で root の middleware が読む──▶ 画面に表示 ＋ Cookie を消す ──▶（なし）
```

- Cookie の形と属性は [contracts/http.md](contracts/http.md)。
- 読めない・知らない値は「なし」と同じ（失敗にしない）。
- 1回に出すのは1つ（現行も1つ）。

## RequestLog（要求のログの1行）

| 項目 | 型 | 規則 |
| --- | --- | --- |
| `type` | `"request"` | |
| `method` | 文字列 | |
| `path` | 文字列 | クエリと `#` を除く |
| `locale` | `Locale` | |
| `status` | 数 | |
| `ms` | 数 | 壁時計のミリ秒（CPU 時間ではない） |
| `colo`・`country` | 文字列か無し | `request.cf` から |

- 項目は許可したものだけ（[contracts/http.md](contracts/http.md)）。ここに無い項目を足すときは、憲法 III の禁止に当たらないことを plan で確かめる。

## ErrorLog（失敗のログの1行）

| 項目 | 型 | 規則 |
| --- | --- | --- |
| `type` | `"error"` | |
| `path` | 文字列 | クエリと `#` を除く |
| `status` | 数 | 500、または React Router の内部のエラーの状態コード（5xx だけ。4xx と、他のオリジンからの要求の拒否は、行を出さない） |
| `name` | 文字列か無し | React Router の内部のエラーでは出さない |
| `message` | 文字列か無し | 同上。`?` から後ろ（空白・引用符・改行の前まで）を `?…` に伏せる |
| `stack` | 文字列か無し | 同上。`message` と同じく伏せる |

- 出す場所は、`app/entry.server.tsx` の `handleError` と描画の `onError`、Worker の入口（[contracts/http.md](contracts/http.md)）。

## RootLoaderData（root の loader が返すもの）

| 項目 | 型 | 規則 |
| --- | --- | --- |
| `origin` | 文字列 | 要求の URL のオリジン（canonical・og:url・og:image に使う） |
| `gaMeasurementId` | 文字列か `null` | `GA_MEASUREMENT_ID` があるときだけ（本番と e2e） |
| `flash` | `Flash` か `null` | |

- 秘密の値を返さない（ブラウザに渡るため）。
