# Contract: テスト用ログインと、ビルドの検査

**Feature**: F3 | **Requirements**: FR-028・FR-029・FR-032・SC-006 | **Decision**: research.md R-21・R-23

## テスト用ログインの口（`POST /__e2e/login`）

- **ある環境**: E2E のビルド（`CLOUDFLARE_ENV=e2e`）だけ。
  - 経路の表（`app/routes.ts`）は、ビルドの時に `process.env.CLOUDFLARE_ENV === "e2e"` のときだけ、この経路を足す。
  - 経路の中でも、`APP_ENV` が `e2e` でなければ 404 にする。
- **要求**: `Content-Type: application/json`。本文は `{ "googleSub": string, "name"?: string, "returnTo"?: string }`。
  - `googleSub` は `^[0-9a-z-]{1,64}$`（合成データの `synthetic-user-000N` と、数字だけの値を受ける）。
  - 入口の CSRF の確かめを通る（ブラウザの中から `fetch` で送る）。
- **処理**: ふつうのログインと同じ関数（contracts/session.md の「紐付けとセッションの作成」）に `{ googleSub, name }` を渡す。ID トークンの確かめだけを飛ばす。
- **応答**: `POST /auth/session` と同じ（200 `{ redirectTo }` とセッション・フラッシュの Cookie。名前が無い新しい人は 401 `{"error":"no_name"}`）。`auth` のログの `via` は `e2e`。
- **staging・本番・手元のビルド**: 経路が無いので、どの方法でも 404 のエラーページ（GET・HEAD 以外は F1 の 405 → 404）。

## ブラウザ側の差し替え（E2E のビルドだけ）

- `vite.config.ts` が、`CLOUDFLARE_ENV === "e2e"` のときだけ、`resolve.alias` で `app/lib/auth/firebase-client.ts` を `app/lib/auth/firebase-client.e2e.ts` に替える。
- 差し替える部分は「Google でログインして ID トークンを得る」ところだけ。ボタン、二重押し、アプリ内ブラウザ、`login.pending`、戻り先、移動、知らせは本物と同じコードを通る。
- E2E 用の部品は、`localStorage` の `e2e.login` の指示に従う（Playwright が `page.addInitScript` で入れる）。

| 指示 | 動き |
| --- | --- |
| `{ "result": "success", "googleSub": "...", "name"?: "..." }` | 始めたときに、本物と同じく `login.pending` を書いて画面を読み直す（Google へ行く代わり）。戻ったときに `/__e2e/login` へ送る |
| `{ "result": "cancel" }` | 戻ったときに「結果が無い」と同じ（何もしない） |
| `{ "result": "sdk_error" }` | 戻ったときに SDK のエラーと同じ（失敗の知らせ） |
| `{ "result": "bad_token" }` | 戻ったときに、でたらめなトークンを本物の `/auth/session` へ送る（401 の経路。失敗の知らせ） |

- E2E 用の部品と経路のファイルには、目印の文字列（`E2E_TEST_LOGIN_MARKER` の値）を置く。ビルドの検査がこれを探す。

## ビルドの出力の検査（`scripts/check-build-artifacts.ts`）

```text
node scripts/check-build-artifacts.ts [--expect-present] [ビルドの出力のディレクトリ（既定 build）]
```

| 向き | 確かめること | 終了コード |
| --- | --- | --- |
| 既定（staging・本番・手元のビルド） | 出力の下のすべての文字のファイル（`.js`・`.mjs`・`.html`・`.json`・`.map`・`.css`・`.txt`）に、`__e2e/login` と目印の文字列が1つも無い | 無ければ 0。あれば 1 |
| `--expect-present`（E2E のビルド） | 両方の文字列が、どこかに1つ以上ある | あれば 0。無ければ 1 |

- 見つけたとき・見つからないときは、ファイルの名前（出力のディレクトリからの相対）と、どの文字列かだけを出す。ファイルの中身は出さない。
- 出力のディレクトリが無い・空なら 2（ビルドを忘れて素通りしないように）。

## 検査の置き場

| 場所 | 順番 |
| --- | --- |
| CI の `check` のジョブ | `CLOUDFLARE_ENV=production pnpm build`（今の `pnpm build` を替える）→ `node scripts/check-build-artifacts.ts` |
| CI の `e2e` のジョブ | `pnpm test:e2e` の前に `pnpm build:e2e` → `node scripts/check-build-artifacts.ts --expect-present`。その後の Playwright の webServer はビルドをやり直す（今のまま） |
| `scripts/deploy.sh` | 1/4 のビルドの直後（マイグレーションの前）に `node scripts/check-build-artifacts.ts`。失敗したら止まる |

## テスト

- Node の Vitest
  - 検査の道具: 目印のある・無い・ディレクトリが無いの3つで、終了コードと出力（中身を出さない）を確かめる。
  - `app/routes.ts`: `CLOUDFLARE_ENV` が `e2e` のときだけ `/__e2e/login` を含み、`staging`・`production`・無しでは含まない。
- workerd の Vitest
  - `/__e2e/login` の経路の関数が、`APP_ENV` の4つの値（`local`・`e2e`・`staging`・`production`）のうち `e2e` でだけ動く。
- E2E: テスト用ログインで US1〜US4 を通す（旧ユーザー = 合成データの `synthetic-user-0001`、新しい人 = 合成データに無い値）。
