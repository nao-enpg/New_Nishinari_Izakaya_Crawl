# Quickstart: 基盤と静的ページ（F1）の確かめ方

**Feature**: F1 | **Plan**: [plan.md](plan.md)

F1 ができたことを確かめる手順。中身の約束は [contracts/](contracts/) と [data-model.md](data-model.md) を見る。

## 前提

- Node 26 と pnpm 12（`packageManager` で固定）。手元の PC か CI。クラウドのセッションでは Node 22 でも動く（CLAUDE.md）。
- `pnpm install` 済み。
- E2E: CI と手元の PC は `pnpm exec playwright install chromium` で `@playwright/test` と同じ版のブラウザを入れる。クラウドのセッションでは、入っている Chromium を `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` で指定する（実装で確かめて CLAUDE.md に書く）。
- 外部への通信は要らない（テストでは Google Fonts・GA・Google フォームへの通信を止める）。

## 1. 検査（push の前に毎回）

```sh
pnpm typecheck        # 訳語の欠けも型エラーになる
pnpm check:forbidden
pnpm test             # Workers 上と Node 上の Vitest
pnpm build
```

期待: すべて成功。

- `test/` の Vitest: 言語の規則（[contracts/locale.md](contracts/locale.md) の表のすべての行）、言語を保つリンク、辞書の未使用キーが無いこと、セキュリティヘッダーと HTTPS の転送（301・308）と staging の noindex、ログの項目（クエリと Cookie が出ないこと。クエリを含む 405 のエラーでも）、フラッシュ（4種類が見分けられること、知らない値を無視すること）、E2E 用の経路が e2e 以外で 404 になること。
- `test/node/` の Vitest: `wrangler.jsonc` の約束（測定 ID は production と e2e だけ、`APP_ENV` が環境ごとに正しい、invocation logs がすべての環境で切れている）、藍の配色のコントラスト（ライト／ダーク、写真の上の地は白と黒の両方を仮定）。

## 2. E2E（Playwright）

```sh
pnpm test:e2e
```

E2E 用のビルド（`CLOUDFLARE_ENV=e2e`）を作り、`vite preview`（workerd）で動かして Chromium で開く。期待: すべて成功。主な確認:

| User Story | 確かめること |
| --- | --- |
| US1 | トップの見出し・説明・カード2枚・フッターの文言とリンク先（日本語と英語）。JP / EN で言語が変わり、ほかのクエリが残る。サイト内のリンクをたどっても言語が変わらない。トップ以外にフッターが無い。JavaScript を切っても表示と移動ができる |
| US2 | 問い合わせの項目名と入力欄が結び付いている（項目名を押すと入力欄に移る）。送信先と項目名が Google フォームと同じ（送信は止めて、送ろうとした要求を確かめる）。規約・プライバシーポリシーは英語の画面でも日本語の本文 |
| US3 | 存在しない URL（`/up`、`/izakayas`、`/__/auth/x` を含む）、大文字の違う URL（`/Contact`）、`POST /contact` が 404 で、表示言語のエラーページとトップへの戻るリンク。`/__e2e/server-error` が 500 で、詳細を出さない |
| US4 | `<head>` の中身が1つずつ（[contracts/head.md](contracts/head.md)）。page_view が、最初の表示とサイト内の移動ごとに1回。エラーページでは送らない |
| 共通 | ライトとダークの両方で、axe の color-contrast の違反が0件。すべての応答（画面・静的ファイル）に4つのセキュリティヘッダー。favicon・apple-touch-icon・画像が中身つきで返る。遅い 4G 相当でトップの見出しとカードが3秒以内に見える（research.md R-18） |

## 3. 画面の撮影（PR に貼る）

```sh
pnpm screenshots
```

期待: `specs/001-foundation/screenshots/` に、スマホ幅の6画面（トップ・問い合わせ・規約・プライバシー・404・500）と PC 幅の2画面（トップ・問い合わせ）が、ライト／ダーク × 日本語／英語で保存される。PR の説明から貼り、Nao が見る（SC-008）。フォントは Google Fonts に届く環境で撮る（届かないと端末のフォントで撮れてしまうので、その旨を PR に書く）。

## 4. 手元で開いて見る（任意）

```sh
pnpm dev
```

- `http://localhost:5173/` と `http://localhost:5173/?locale=en` を開く。
- OS のライト／ダークを切り替えて、配色が変わることを見る。
- 手元では計測を送らない（`gtag.js` を読み込まない）ことを、開発者ツールの「ネットワーク」で見る。

## 5. マージの後（spec の Assumptions。`docs/staging-checks.md` に書く）

staging（T10 の後）で:

1. F1 の画面が手元と同じに出る（日本語と英語、ライトとダーク）。
2. 応答に4つのセキュリティヘッダーと `X-Robots-Tag: noindex, nofollow` が付く。画面を HTTP で開くと HTTPS に移る。画像（静的ファイル）を HTTP で開いても HTTPS に移る（Worker を通らないので、Cloudflare の設定で移る。research.md R-02）。
3. 計測のスクリプトを読み込んでいない。
4. Workers Logs に、要求ごとの1行（許可した項目だけ）があり、クエリ・Cookie が無い。Cloudflare の自動の要求のログ（invocation logs）が無い。**その1行の付加情報（Cloudflare が足す項目）に、要求の URL（クエリ）が無い**（`?locale=en&x=1` のように開いて確かめる。結果は F4 の C-015 が頼るので、`docs/staging-checks.md` に必ず残す）。
5. Workers の metrics で、CPU 時間が 10ms に収まっている（Free プラン。超えたら Nao に知らせ、有料プランへ上げるかを決めてもらう。T7）。

P7 の前に Nao が行うこと: GA の管理画面で「ブラウザの履歴イベントに基づくページの変更」をオフにする（research.md S-03）。公開の後、GA のリアルタイムの画面で page_view が届くことを見る。
