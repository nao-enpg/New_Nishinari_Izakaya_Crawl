# Quickstart: エラーの知らせ（F7）の確かめ方

1〜5 はマージの前（作業環境と CI）、6 はマージの後（staging。Nao の実機）。中身の約束は [contracts/http.md](contracts/http.md)・[contracts/screens.md](contracts/screens.md)・[data-model.md](data-model.md)。

## 0. 準備

```sh
pnpm install
pnpm exec prisma generate
pnpm db:reset        # 手元の D1 を作り直し、合成データを入れる（F7 で足すデータは無い）
```

- 新しいセッションでは、作業の前に `.specify/feature.json` を `{"feature_directory":"specs/007-error-notices"}` で作る。
- マイグレーションは無い（`node scripts/check-migrations.ts` は変わらず通ること）。

## 1. 検査

```sh
pnpm typecheck
pnpm test                  # 単体（classifyThrown・runServerAction・isFailedActionResult・noticeKeyFor・fieldErrorKey・firstInvalidField・charCount・shouldExplainLogin・parseAddItem・postCredential）と経路（401・422・302 の Set-Cookie と middleware・店の追加の 303）
pnpm check:forbidden
node scripts/check-migrations.ts
```

## 2. E2E

```sh
pnpm build:e2e && pnpm test:e2e
```

期待（`e2e/error-notices.spec.ts` と直した既存の E2E。research.md R-14）:

- 入力の誤り（名前・旅程表・店の追加・問い合わせ）: 欄の下に理由、`aria-invalid` と `aria-describedby`、最初の誤りの欄にフォーカス、入れた値が残る、フォームの上の知らせが無い。JavaScript がある・無い、日本語・英語。
- 残りの文字数: 51 文字で「◯文字多い」と印。送れる（サーバーの理由が出る）。JavaScript が無いときは決まりの説明。
- 通信の失敗（画面が動き出した後の `context.setOffline(true)`）とサーバーの失敗（`route.fulfill({ status: 500 })`）: ハート・名前のその場・並べ替え・旅程表の作成と編集・削除（旅程表一覧）・店を外す（詳細）で、エラーページにならず、帯に理由、見た目が戻り、通信を戻してもう一度押すと通る。画面を開いて最初の送信でも同じ（経路の先読み）。
- 帯: 幅 390 px で一覧の下のほうのハートを押したとき、帯が画面の中に見える。閉じる・次の操作・移動で消える。続けて失敗しても1つだけ。
- ログインが切れた（Cookie を消してから操作）: 画面を移らない操作は帯とログインの画面へのリンク。旅程表の作成はログインの画面に理由、ログインの後に作成の画面へ戻る。GET でログインの画面に移るときは理由が出ない。
- Google ログイン（テスト用の差し替え）: 通信・サーバーの失敗が帯に出る。取り消しは何も出ない。
- 500 のエラーページ（`/__e2e/server-error`）の文とトップへのリンク。画面を移るときに通信が切れたときの通信の文。
- SC-004: すべての操作の知らせの役割・欄の印・理由の結び付き・フォーカスの移り先の一覧のテスト。
- 帯・欄の理由・残りの文字数の色のコントラスト（ライトとダーク）。

Chromium を取れない環境では E2E を流さず、GitHub Actions の CI に任せる。

## 3. 撮影

```sh
SCREENSHOTS_DIR=specs/007-error-notices/screenshots pnpm screenshots --grep @f7
```

撮るものは contracts/screens.md の 7。

## 4. 文言（関門2）

- 足すキーと替えるキー（data-model.md の 5）の日英の文案を、PR の本文に一覧にし、Nao の承認を受ける。

## 5. CPU（手元）と文書

- 旅程表の作成の 422 と名前の 422 の描画を、F5 の R-12 と同じ手元の計り方で、F7 の前と比べる（research.md R-12）。
- `docs/architecture.md` の 5 節（知らせの2つの場所）・6 節（辞書）・7 節（本文→ログインの順と 401）・11 節（`setOffline` と経路の先読み）・13 節（要ログインの誘導の理由）・14 節（`ActionFailure`）、`docs/deviations.md` の C-026〜C-028（S の承認の中身）を直す。

## 6. マージの後（staging。Nao）

- 実機（iPhone の Safari、Android の Chrome）で、帯の見え方（下の端・横向き・キーボードが開いているとき）、欄の下の理由と最初の欄へ移ること、残りの文字数。
- 読み上げ（iPhone の VoiceOver）で、帯の知らせ、欄の誤りと理由、残りの文字数の超過が読まれること。
- 本物の Google ログインで、取り消したときに何も出ないこと。
- 結果を `docs/staging-checks.md` に書く。
