# Quickstart: 旅程表（F5）の確かめ方

1〜6 はマージの前（作業環境と CI）、7 はマージの後（staging。Nao の実機）。中身の約束は [contracts/http.md](contracts/http.md)・[contracts/screens.md](contracts/screens.md)・[data-model.md](data-model.md)。

## 0. 準備

```sh
pnpm install
pnpm exec prisma generate
pnpm db:reset        # 手元の D1 を作り直し、合成データ（F5 で足した旅程表を含む。data-model.md の 7）を入れる
```

- 新しいセッションでは、作業の前に `.specify/feature.json` を `{"feature_directory":"specs/005-plans"}` で作る。
- マイグレーションは無い（`node scripts/check-migrations.ts` は変わらず通ること）。

## 1. 検査

```sh
pnpm typecheck
pnpm test                  # 単体（app/lib/plans の決まり）と、ローカルの D1 の結合（文）
pnpm check:forbidden       # $transaction・onDelete: Cascade が無いこと
node scripts/check-migrations.ts
```

期待: すべて通る。結合テストで、次が確かめられている（FR-032）:

- 作成の持ち主はログイン中のユーザー。更新・削除・追加・外す・並べ替えは、他人と未ログインでは1行も変わらない。
- 一覧の旅程表と並び順（作った日時の新しい順）、カードの写真の店（並べた順で載せている店の1件目）。
- 追加は最後に入り、同じ店を重ねて足せる。載せていない店は足せない。
- 並べ替えは、組が合わないと 0 行（409）。削除は途中の失敗で何も消えない（`deletePlan` の巻き戻し）。並べ替えの文の失敗で位置が変わらない。

## 2. 画面を手元で見る

```sh
pnpm dev
```

- `http://localhost:5173/plans`（未ログイン）: 公開中の旅程表だけ。「旅程表を作成(Googleログイン)」。
- テスト用ログインは E2E のビルドだけにあるので、手元の画面で持ち主の操作を見るときは 3 の E2E か撮影を使う。

## 3. E2E

```sh
pnpm test:e2e          # このコンテナでは PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium を付ける
node scripts/check-build-artifacts.ts --expect-present
```

期待: US1〜US6 の主なシナリオが通る。特に:

- 並べ替え: マウスでドラッグして離す → 読み直しても同じ順。「上へ」「下へ」をキーボードだけ（Tab と Enter）で押せる → 同じ順。先頭の「上へ」は押せない。保存の要求を 500・409・401 にすると、元の順に戻り、知らせが出る（409 は画面の値を読み直す）。
- 削除の確認: 取り消すと何も消えない。確かめると消えて知らせが出る。
- 非公開の旅程表を他人・未ログインで開く → 一覧に移り「この旅程表は非公開です」。英語の画面は「This plan is private」。
- 居酒屋一覧のプルダウンから追加 → 詳細に移り「旅程表に追加しました。」。選ばずに押す → 一覧に戻り「追加に失敗しました。」。
- 載せていない店の入った旅程表: 「今は見られない店」の印、店名はリンクでない、写真は代替の画像、カードの写真は次の載せている店。
- X の投稿のリンクの URL（X には通信しない）。
- 言語の切り替えで、言語の指定が保たれる。

## 4. ビルドの出力

```sh
CLOUDFLARE_ENV=production pnpm build
node scripts/check-build-artifacts.ts
```

期待: テスト用ログインと偽の Google が入っていない。dnd-kit が旅程表の詳細の経路の JavaScript にだけ入っている（ほかの経路のファイルに `@dnd-kit` の印が無い。tasks で確かめ方を決める）。

## 5. CPU の見積もりの計り直し（research.md R-12）

- F4 の R-17 と同じやり方（Node、本番用の React、合成の 185 店）で、居酒屋一覧を「未ログイン」「ログイン中・旅程表 3 件」「ログイン中・旅程表 10 件」で描き、loader の値の書き出しを含めて計る。結果を research.md の R-12 に書き、PR の説明に載せる。

## 6. 撮影

```sh
pnpm screenshots       # specs/005-plans/screenshots/ に JPEG。合成データだけ
```

- contracts/screens.md の「撮影」の画面を、ライト／ダーク × 日本語／英語で撮る。

## 7. マージの後（staging。Nao が実機で。結果は docs/staging-checks.md の F5）

1. Actions で「Deploy staging」を main で実行する（マイグレーションは無い）。
2. 旧ユーザー（Nao）でログインし、旧サイトの旅程表（6 件のうち自分のもの）が一覧・マイページに出ること。名前の無い旅程表に「名前なし」が出ること。**実データの値は記録に書かない**。
3. iPhone の Safari と Android の Chrome で、旅程表の詳細のドラッグ（カードの長押し）と「上へ」「下へ」で並べ替え、読み直しても同じ順であること。スクロールと取り違えないこと。
4. 「Xに投稿」で X の投稿の画面が開き、本文が「<旅程表名> を企画しました！ #西成泥酔旅行 <URL>」であること（投稿はしなくてよい）。
5. 居酒屋一覧のプルダウンから追加できること。
6. **CPU**（S-08）: Workers Logs（または Cloudflare のダッシュボードの Workers の CPU 時間）で、ログイン中で旅程表のある人の居酒屋一覧と、旅程表一覧・詳細の CPU 時間を見る。合否の基準は F4 の S-08 と同じ（1102 のエラーが0件、中央値 5ms 以下）。F4 の Phase 10 の測定と一緒に行ってよい。
7. Google Cloud のコンソールで、Places UI Kit の件数が見込み（research.md R-13）から大きく外れていないこと（月末か、数日分で）。
