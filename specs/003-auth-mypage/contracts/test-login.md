# Contract: テスト用ログインと、ビルドの検査

**Feature**: F3 | **Requirements**: FR-028・FR-029・FR-032・SC-006 | **Decision**: research.md R-21・R-23

## テスト用ログインの口（`POST /__e2e/login`）

- **ある環境**: E2E のビルド（`CLOUDFLARE_ENV=e2e`）だけ。
  - 経路の一覧（`app/routes.ts`）は、ビルドの時に `process.env.CLOUDFLARE_ENV === "e2e"` のときだけ、この経路を足す。
  - 経路の中でも、`APP_ENV` が `e2e` でなければ 404 にする。
  - 経路の型は手で書く（`pnpm typecheck` の型の生成は `CLOUDFLARE_ENV` を付けずに動き、この経路の `+types` を作らないため）。
- **要求**: `POST /__e2e/login?locale=<表示中の言語>`、`Content-Type: application/json`。本文は `{ "googleSub": string, "name"?: string, "marker": string, "returnTo"?: string }`。
  - `marker` は E2E の部品が送る目印の値（下の「目印の値」）。経路は、目印の値と同じでなければ 400 `{"error":"bad_request"}`。
  - `googleSub` は `^[0-9a-z-]{1,64}$`（合成データの `synthetic-user-000N`、数字だけの値、テストごとの一意の値を受ける）。
  - 入口の CSRF の確かめを通る（ブラウザの中から `fetch` で送る）。
- **処理**: ふつうのログインと同じ関数（contracts/session.md の「紐付けとセッションの作成」）に `{ googleSub, name }` を渡す。ID トークンの確かめだけを飛ばす。
  - 処理の関数は `app/lib/auth/test-login.server.ts`（`handleE2eLogin`）に置き、経路のファイルは `loader`・`action` と目印の値だけを持つ（経路のファイルが `.server` のモジュールに依る export を持つと、React Router がビルドを止めるため。Phase 5 で分けた）。このファイルは経路からだけ読み込まれ、E2E のビルドの外には入らない。
- **応答**: `POST /auth/session` と同じ（200 `{ redirectTo }` とセッション・フラッシュの Cookie。名前が無い新しい人は 401 `{"error":"no_name"}`。D1 の失敗は 500）。成功の応答に、ヘッダー `x-e2e-marker: <目印の値>` を付ける。`auth` のログの `via` は `e2e`。
- **staging・本番・手元のビルド**: 経路が無いので 404 のエラーページ（GET・HEAD 以外は、入口の CSRF の確かめを通れば F1 の 405 → 404、通らなければ 403）。

## ブラウザ側の差し替え（E2E のビルドだけ）

- `vite.config.ts` が、`CLOUDFLARE_ENV === "e2e"` のときだけ、`resolve.alias` で `app/lib/auth/firebase-client.ts` を `app/lib/auth/firebase-client.e2e.ts` に替える。
  - 読み込みの書き方は `~/lib/auth/firebase-client` の1つだけにする（alias は書き方が合わないと効かない）。
- E2E のビルドの `vars`（`wrangler.jsonc` の `env.e2e`）に、Firebase の3つの設定を合成の値で置く（`e2e-dummy`・`e2e-dummy.invalid`・`AIza` で始まらない API キー。data-model.md の 8）。E2E は本物と同じ「始める」の段（設定が無ければ止める）を通る。Google にも Firebase にも届かない。
- 差し替える部分は「Google でログインして ID トークンを得る」ところだけ。ボタン、二重押し、アプリ内ブラウザ、`login.pending`、戻り先、移動、知らせは本物と同じコードを通る。
- E2E 用の部品は、`localStorage` の `e2e.login` の指示に従う（Playwright が `page.addInitScript` で入れる）。

| 指示 | 動き |
| --- | --- |
| `{ "result": "success", "googleSub": "...", "name"?: "...", "delayMs"?: 数 }` | 戻ったときの「結果を得る」は `{ kind: "credential", endpoint: "/__e2e/login", body: { googleSub, name?, marker } }`。`delayMs` があれば、その時間（30 秒まで）待ってから返す（待ちの間に画面を移るテスト） |
| `{ "result": "cancel" }` | 「結果を得る」は `{ kind: "none" }`（何もしない） |
| `{ "result": "sdk_error" }` | 「結果を得る」は `{ kind: "error" }`（失敗の知らせ） |
| `{ "result": "bad_token" }` | 「結果を得る」は `{ kind: "credential", endpoint: "/auth/session", body: { idToken: <JWT の形をしない値> } }`。公開鍵を取りに行く前に `malformed` の 401 になる（外へ通信しない）。E2E は 401 の状態コードと失敗の知らせを確かめる |

- 「始める」は、どの指示でも画面を読み直すだけ（Google へ行く代わり）。`login.pending` は、本物と同じく共有の流れ（`login-flow.client.ts`）が書いてから「始める」を呼ぶ。
- 形は contracts/session.md の「firebase-client の形」。POST は共有の流れが `endpoint?locale=<表示中の言語>` に行う。部品は `fetch` しない。

- **目印の値**: E2E 用の部品と経路のファイルには、目印の値（`E2E_TEST_LOGIN_MARKER` の値）を置く。ビルドの検査がこれを探す。ビルドで縮めるときに使わない値が消えないように、実行時に使う（部品は本文の `marker` に入れ、経路は受けた値と比べて、成功の応答のヘッダー `x-e2e-marker` に入れる）。
- 共有のコード（E2E のビルドだけのファイル以外）には、`__e2e/login` の文字を、コメントにも書かない（サーバーのソースマップにコメントごと入るため。下の検査）。例外は `app/routes.ts`（経路を足すために書く。ビルドの時に読むだけで、出力にもソースマップにも入らない。レビューの実験で、production のビルドに入らないことを確かめた）。

## ビルドの出力の検査（`scripts/check-build-artifacts.ts`）

```text
node scripts/check-build-artifacts.ts [--expect-present] [ビルドの出力のディレクトリ（既定 build）]
```

| 向き | 確かめること | 終了コード |
| --- | --- | --- |
| 既定（staging・本番・手元のビルド） | 出力の下のすべての文字のファイル（`.js`・`.mjs`・`.html`・`.json`・`.map`・`.css`・`.txt`）に目印の値が無く、`.map` 以外のファイルに `__e2e/login` が無い | 無ければ 0。あれば 1 |
| `--expect-present`（E2E のビルド） | 目印の値と `__e2e/login`（`.map` 以外）が、どこかに1つ以上ある | あれば 0。無ければ 1 |

- `__e2e/login` を `.map` で探さないのは、サーバーのソースマップ（`upload_source_maps: true`）の `sourcesContent` に、コメントを含むソースが入るため（レビューの実験）。共有のコードのコメントに書いた文字で、staging と本番のデプロイが止まらないように。目印の値は E2E のビルドだけのファイルにしか無いので、`.map` を含めて探す。

- 見つけたとき・見つからないときは、ファイルの名前（出力のディレクトリからの相対）と、どの文字列かだけを出す。ファイルの中身は出さない。
- 出力のディレクトリが無い・空なら 2（ビルドを忘れて素通りしないように）。

## 検査の置き場

| 場所 | 順番 |
| --- | --- |
| CI の `check` のジョブ | `CLOUDFLARE_ENV=production pnpm build`（今の `pnpm build` を替える）→ `node scripts/check-build-artifacts.ts` |
| CI の `e2e` のジョブ | `pnpm db:reset`（手元の D1 にマイグレーションと合成データ。今の CI には無い）→ `pnpm test:e2e`（Playwright の webServer が `pnpm build:e2e` でビルドする）→ `node scripts/check-build-artifacts.ts --expect-present`（webServer が作ったビルドを確かめる。ビルドを2回しない） |
| `scripts/deploy.sh` | 1/4 のビルドの直後（マイグレーションの前）に `pnpm check:build`（`package.json` の `"check:build": "node scripts/check-build-artifacts.ts"`）。失敗したら止まる。`node` で直に呼ばない（`test/node/wrangler-config.test.ts` は偽の `pnpm` で deploy.sh を流すので、`pnpm` を通せば本物の `build/` を見ずに順序だけを確かめられる） |

## テスト

- Node の Vitest
  - 検査の道具: 目印のある・無い・ディレクトリが無いの3つで、終了コードと出力（中身を出さない）を確かめる。
  - `app/routes.ts`: `CLOUDFLARE_ENV` が `e2e` のときだけ `/__e2e/login` を含み、`staging`・`production`・無しでは含まない。
- workerd の Vitest
  - `/__e2e/login` の経路の関数が、`APP_ENV` の4つの値（`local`・`e2e`・`staging`・`production`）のうち `e2e` でだけ動く。
- Node の Vitest（`test/node/wrangler-config.test.ts`）: e2e の Firebase の `vars` が合成の値であること、どの環境の `vars` にも `AIza` の形が無いこと。
- E2E: テスト用ログインで US1〜US4 を通す。
  - 旧ユーザーは合成データの `synthetic-user-0001` などで、読むだけにする（名前を変えない）。
  - 名前を変えるテストと新しい人のテストは、テストごとに一意の `googleSub`（例: テストの名前と時刻から作る数字）を使う。E2E は並べて動き（`fullyParallel`）、同じ D1 を使うため。
