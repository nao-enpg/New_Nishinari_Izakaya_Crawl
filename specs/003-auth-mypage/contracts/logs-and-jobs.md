# Contract: ログと定期の処理

**Feature**: F3 | **Requirements**: FR-003・FR-023・FR-026・SC-004・SC-005 | **Decision**: research.md R-18・R-19・R-20

architecture.md 8 節（Workers Logs）に足すもの。F1 の要求のログと失敗のログ、F2 の定期の処理のログの約束はそのまま。

## ログの行

| `type` | 出す時 | 項目 | 変わったところ |
| --- | --- | --- | --- |
| `request` | 入口の 6（要求ごとに1行） | F1 のまま（`method`・`path`〈クエリを除く〉・`locale`・`status`・`ms`・`colo`・`country`） | `/__/auth/*` の中継では出さない |
| `error` | サーバーの失敗 | F1 のまま | `/__/auth/*` の中継では出さない。ID トークンの確かめの失敗（4xx）は出さない。D1 の失敗（`/auth/session` の 500、セッションの読み取り）では出すが、D1 のエラーの文は出さない |
| `auth` | ログインの成功・失敗、ログアウト | 下のテーブル | 足す |
| `scheduled` | 定期の処理の1回 | `job: "location-refresh"` は F2 のまま。`job: "session-cleanup"` を足す（下のテーブル） | 足す |

### `type: "auth"`（`app/lib/auth/auth-log.server.ts`）

| `event` | 足す項目 | 例 |
| --- | --- | --- |
| `login` | `newUser`（真偽）、`via`（`firebase` か `e2e`） | `{"type":"auth","event":"login","newUser":false,"via":"firebase"}` |
| `login_failed` | `reason`（contracts/http.md の理由のコード）、`via` | `{"type":"auth","event":"login_failed","reason":"stale_login","via":"firebase"}` |
| `logout` | `hadSession`（真偽。有効なセッションを消したか） | `{"type":"auth","event":"logout","hadSession":true}` |

- 入口の CSRF の 403、本文の形の誤り（400・413・415）は、要求のログの状態コードだけで足りるので、`auth` の行を出さない。
- `/auth/session` の D1 の失敗（500 `server_error`）は、`type: "error"` の行（D1 のエラーの文を出さない）だけを出し、`auth` の行を出さない（`reason` は確かめの理由のコード・`keys_unavailable`・`no_name` に限る）。
- 番号（ユーザー・セッション）も出さない。件数を数えるのは Workers Logs の検索で行う。

### `job: "session-cleanup"`（`workers/session-cleanup.ts`）

| 項目 | 中身 |
| --- | --- |
| `type` | `"scheduled"` |
| `job` | `"session-cleanup"` |
| `ok` | 真偽（D1 の文が成功したか） |
| `deleted` | 消した行の数（`ok` が偽なら 0） |
| `ms` | 壁時計 |

- D1 のエラーの文は出さない（F2 と同じ。`ok: false` だけ）。

## 出さないもの（憲法 III、FR-003・FR-026。テストで確かめる）

| 値 | 入りうる所 | 守り方 |
| --- | --- | --- |
| メールアドレス | ID トークンの `email` | 確かめの関数が読まない。トークンも本文もログに渡さない |
| Google アカウントの ID | トークン、紐付けの文 | `auth` の行に入れない。D1 のエラーの文を出さない |
| セッション ID・Cookie | `Cookie` の見出し、`Set-Cookie` | 要求のログはヘッダーを出さない（F1） |
| ID トークン | `/auth/session` の本文 | 本文をログに出さない。理由のコードに替える |
| `/__/auth/*` の URL（Google の認可の値を含むクエリ） | 中継の要求 | 中継の間は `console` に何も出さない（Cloudflare が行に URL を付けるため。architecture.md 8 節） |
| 利用者の緯度経度 | F3 では扱わない | — |

テスト（Vitest）:

- 入口と各口のログを集め、次のものが1つも無いことを確かめる。
  - テストで使ったトークン、セッション ID、合成の Google アカウントの ID。
  - `eyJ` で始まる3つの部分の文字列。
  - `@` を含むメールアドレスの形。
- 中継の要求で、ログの関数が1回も呼ばれないことを確かめる。

## 定期の処理（Cron。R-20）

| 項目 | 約束 |
| --- | --- |
| 時刻 | F2 と同じ Cron（staging と本番、毎時 23 分 UTC）。Cron の数を増やさない |
| 順番 | `scheduled` が、座標の更新（F2）→ 期限切れのセッションの削除の順に呼ぶ（`workers/scheduled.ts` の `runScheduledJobs`）。それぞれ失敗を捕まえ、片方が失敗しても、もう片方を動かす。捕まえた例外は `{"type":"scheduled","job":<仕事>,"ok":false}` の1行だけを出す（エラーの文を出さない） |
| 文 | `DELETE FROM sessions WHERE id_hash IN (SELECT id_hash FROM sessions WHERE expires_at <= ? ORDER BY expires_at LIMIT 1000)`（`?` は今。`toDbDateTime`） |
| 1回の上限 | 1,000 行。残りは次の回 |
| 外部への問い合わせ | D1 の1回（F2 の 22 と合わせて 23。上限 50） |
| 手元 | `pnpm dev` の `/cdn-cgi/local/scheduled` |

テスト（workerd のローカルの D1）:

- 期限切れの行だけが消え、期限内の行が残る。
- 1,000 行の上限。
- 座標の更新が失敗（例外）しても、セッションの削除が動く（逆も）。
- ログの行の形。
