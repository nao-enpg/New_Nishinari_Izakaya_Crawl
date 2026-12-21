# Quickstart: ホーム画面に追加（PWA）の導線とアイコン（F21）

## 1. 手元の検査

```sh
pnpm typecheck
pnpm test
pnpm test:scripts
pnpm check:forbidden
```

## 2. E2E と撮影（CI。流す前に Nao の許可を取る）

- CI の `e2e` で `e2e/pwa-install.spec.ts`・`e2e/head-and-analytics.spec.ts`・`e2e/headers.spec.ts` が通る。
- 撮影は Actions の「Screenshots」で `@f21`。

## 3. マージの後の staging（Nao の実機）

1. iPhone の Safari で staging のトップを開き、入口のカードの下の「ホーム画面に追加」を押す。手順のシートが出る。
2. 手順どおりに追加する。ホーム画面のアイコンで「西成泥酔」の4文字が読め、名前が「西成泥酔旅行」になっている。
3. ホーム画面から開く。ブラウザの枠が無く、暗い画面でトップが出る。下のナビが iPhone の下の端に隠れない。
4. ホーム画面から開いた画面でログインする（最初の1回）。Google から戻ってきてログインできる。
5. マイページの一番下にカードが無い（ホーム画面から開いているため）。
6. Android があれば: Chrome でトップのカードの「追加」を押し、確認が出るか、手順が出るかを見る。
