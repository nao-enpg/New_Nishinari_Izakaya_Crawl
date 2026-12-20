# 西成泥酔旅行 TS版（nishinari-next）

現行の Rails 版（nao-enpg/Nishinari_Izakaya_Crawl）を、React Router v8 + Cloudflare Workers + D1 + Prisma で作り直すリポジトリ。
工程計画は `docs/plan.md`、現行仕様は `docs/legacy/`、現行との違いは `docs/deviations.md`、機能の分け方は `ROADMAP.md`、機能の設計と実装の原則は `.specify/memory/constitution.md`（憲法）、システム全体の設計は `docs/architecture.md`（F1 で作る）、マージの後の確認の記録は `docs/staging-checks.md` を正とする。今の進み具合と次の一手は `docs/STATUS.md`。

## 技術スタック（版は package.json で完全固定。`^` を付けない。版の正は package.json で、ここの版は目安）

- React Router 8.5（フレームワークモード、SSR）/ React 19.3 / Vite 8 / `@cloudflare/vite-plugin`
- Tailwind CSS v4 + shadcn/ui
- Cloudflare Workers（有料プランへの加入の時期は Nao が決め、それまでは Free。Free の上限に当たりそうな機能は、plan でそれを Nao に知らせる。`docs/STATUS.md` の T7）+ D1（`--location apac`）
- Prisma 7.10.1（`prisma-client` ジェネレータ、`runtime = "cloudflare"`、`@prisma/adapter-d1`）
- 認証: Firebase Authentication（Google ログインのみ）+ `jose` によるサーバー側検証 + 自前セッション（D1）
- テスト: Vitest 5.1（`@cloudflare/vitest-plugin` 1.10。旧名 `vitest-pool-workers` は非推奨）+ Playwright
- 実行環境と道具: Node.js 26（`engines` と CI）/ TypeScript 6.0 / pnpm 12（`packageManager` で固定）
  - pnpm の設定は `pnpm-workspace.yaml` に書く。pnpm 11 以降は `package.json` の `"pnpm"` 欄と、`.npmrc` の認証以外の設定を読まない。インストール時にビルドスクリプトを動かしてよい依存は `allowBuilds` に足す。
  - 公開から1日経っていない版は入らない（pnpm の `minimumReleaseAge` の既定値）。版を上げるときは、1日以上前に出た版を選ぶ。
  - TypeScript は 6.0 系にとどめる。7.0 には JS の API が無く、typescript-eslint が対応していない（2026-12-04）。lint を入れるときに、TS 7 で動く Oxlint と比べて決め直す。
  - Node 25 以降は Corepack が同梱されない。手元の PC では pnpm を別に入れる。

## 必ず守ること

規則の正は憲法（`.specify/memory/constitution.md`）。ここは、spec-kit を使わない作業でも守るための要約。食い違ったら憲法に合わせて直す。

- **Prisma でトランザクションを使わない**。D1 アダプターでは次のとおり原子性が無い。
  - 対話型 `$transaction(async tx => …)` は、実行前に例外になる。
  - 配列形式 `$transaction([...])` は、警告だけ出して1文ずつ実行する。途中で失敗しても前の更新は残る。
  - **ネストした書き込み**（親と子を一度に `create` するなど）も同じ。子の作成に失敗しても親の行が残る。
  - 原子性が必要な処理（並べ替え、削除、取り込み、親子の同時作成）は `env.DB.batch([...])` か1本の SQL で書く。
- **連鎖削除（`onDelete: Cascade`）を使わない**。子から親の順に `batch()` で削除する。D1 では外部キーの強制を止められず、テーブルの作り直しで子の行が消えるため。
- **D1 のマイグレーション**は `prisma migrate diff --from-schema <直前> --to-schema prisma/schema.prisma --script`（最初は `--from-empty`）で SQL を作り、`migrations/` に置いて `wrangler d1 migrations apply` で適用する。手順の正は `specs/002-data-migration/research.md` の R-03・R-04 と `docs/architecture.md` の 14 節。
  - 生成 SQL にテーブルの作り直し（`DROP TABLE`）が含まれていたら、Prisma の SQL はそのまま使い、**前に1文、後ろに6文の決まった文**（`scripts/lib/redefine-guard.ts`。`withRedefineGuard()` で付けられる）を足す。前の文は番号の記録を取っておき、後ろの文はそれを戻し（消した番号を使わない）、参照の壊れがあればマイグレーションごと失敗させる。
  - `node scripts/check-migrations.ts` で、スキーマとマイグレーションの食い違い・参照の動作（`ON DELETE NO ACTION` だけ）・作り直しの決まった文を確かめる（CI の `check` でも流れる）。
  - 作り直しのマイグレーションを足す機能は、`test/helpers/migrate-to.ts` でその直前の版まで当てて合成の行を入れ、残りを当てて、行の数・子の行が指す親・`PRAGMA foreign_key_check`・番号の記録が変わらないことを、ローカルの D1 のテスト（`test/db/migrations.test.ts` に倣う）で確かめる。
  - **migrate diff は、schema engine が失敗しても、エラーを出さずに空の出力で正常終了することがある**（`prisma.config.ts` に `datasource` が無いとき、`PRISMA_SCHEMA_ENGINE_BINARY` を付けたとき。2026-12-06 に確かめた）。出力が空でないこと（`CREATE`・`ALTER` などがあること）を必ず確かめる。接続はしないので、`datasource` の URL はローカルの SQLite のファイル（例: `file:./prisma/dev.db`）でよい。
- **データの取り込みは upsert のみ**。同じ入力で何度流しても同じ結果にする（行のキーは旧番号か place_id）。全削除して入れ直さない。
- **店名検索は LIKE のワイルドカード（`%` と `_`）をエスケープし、前後の空白を除く**（現行の ransack と同じ）。Prisma の `contains` はエスケープしない。
- `prisma` CLI の版は 7.10.1。npm の latest タグは 8.0 RC を指すので、`npx prisma` ではなく `pnpm exec prisma` を使う。
- Google Maps Platform の規約: 無期限に保存してよいのは place_id と自前データだけ。座標は取得から30日を過ぎる前に取り直し、過ぎたら消す。写真・住所・営業時間は保存もキャッシュもしない。
- 秘密情報を `VITE_` で始まる変数に入れない（ブラウザ向けバンドルに埋め込まれる）。
- 利用者の要求でユーザーのデータを変える・消す操作では、必ず持ち主を確認する。新しく作る行の持ち主はログイン中のユーザーにする（現行のバグを再現しない）。
- 検索などのパラメータは、許可したものだけを読む（現行の ransack の全列検索のバグを再現しない）。
- 現行との違いを作るときは、`docs/deviations.md` に記録する。
- 旧 DB と staging・本番の D1 から書き出したファイルと、それから作ったファイル（メールアドレスを含む）は `.migration/` の下（git が無視する）にだけ置き、使い終わったら消す。コミットしない。ログにも行の値を出さない（リポジトリは public）。
- アプリのログと Workers Logs（要求の URL も記録される）に、メールアドレス・Google アカウントの ID・利用者の緯度経度・セッション ID・Cookie・ID トークンを出さない。
- PR・Issue・リポジトリの記録（画面の撮影を含む）に、移行データと staging・本番の実データの値を載せない。画面の撮影は合成データで行う。

## spec-kit（1.4.7）

- 機能ごとに `/speckit-specify` → `/speckit-clarify` → `/speckit-plan` → `/speckit-checklist` → `/speckit-tasks` → `/speckit-analyze` → `/speckit-implement` → `/speckit-converge`（Converged まで）を回す。機能の一覧と順番は `ROADMAP.md`、関門は憲法の「Development Workflow & Quality Gates」。
- spec.md の `Input` に `Parent roadmap: ROADMAP.md → entry F3` のように書く。成果物の本文は日本語、テンプレートの見出しと記号は英語のまま。
- 会話と文書では「表」と言わず「テーブル」と言う（2026-12-06 Nao。DB のテーブルも、Excel で開く店の確認のテーブルも、文書の中の Markdown のテーブルも）。旅程表・表示・表記・対応表など、言葉の一部の「表」はそのまま。既にある文書は、その部分を直すついでに置き換える（差分台帳の「A 表」〜「X 表」の名前は今はそのまま）。
- 今どの機能を扱っているかは `.specify/feature.json`（git 管理外。新しいセッションには無い）で決まる。セッションをまたいだら、作業の前に `.specify/feature.json` を `{"feature_directory":"specs/<機能のディレクトリ>"}` の1行で作る。`export SPECIFY_FEATURE_DIRECTORY=…` は、Bash の呼び出しをまたいで残らないので使わない。
- 機能のブランチは、ROADMAP の「spec」列に書いた名前のブランチ（名前の付け方は下の「ブランチとコミットメッセージ」）。specify のときに名前を決め、ディレクトリと並べて書く。
- `/speckit-checklist` で作ったチェックリストの項目は Nao が判定する。Nao は下書きの PR の本文で印を付け、Claude はその印だけをファイルの `[x]` に写す（自分の判断で付けない）。`checklists/requirements.md`（spec の自己点検）は specify と clarify が更新してよい。憲法が spec に求めるもの（技術上の要件とその根拠、テストを求める文、台帳との対応表）は、requirements.md の「実装の詳細を含まない」などに反するものとしない。
- 手順の詳細は `docs/plan.md` 第2章（下書きの PR、analyze に渡す引数、画面の撮影、マージの後の確認）。

## ブランチとコミットメッセージ（2026-12-06 Nao 承認）

- **ブランチ名は `種類/内容`**（英小文字・数字・ハイフン）。種類はコミットの種類と同じ（`feat`・`fix`・`docs`・`chore`・`poc`）。
  - 機能のブランチは `feat/<ROADMAP の ID の小文字>-<spec のディレクトリ名から番号を除いたもの>`（例: `specs/003-auth-mypage` なら `feat/f3-auth-mypage`）。1機能 = 1ブランチ = 1PR。
  - 試作は `poc/…`（本線には入れない）。
- **作業環境（Claude のクラウドセッション）が付ける `claude/…` のブランチは、セッションの作業用**。機能や PR にする段階で、規則どおりの名前への push を Nao が許可する（`poc/staging` と同じやり方）。
  - 作業環境は `claude/…` 以外への push を禁じているので、セッションごとに、作業の前に Nao に許可をもらう。許可が無いうちは `claude/…` で作業し、規則どおりのブランチに移すことを Nao に知らせる。
  - 続きのセッションは、Nao が ROADMAP の「spec」列のブランチを選んで始める。別のブランチで始まったら、作業の前に Nao に知らせる。
  - F1・F2 は前の決まり（specify を始めたセッションのブランチ）で `claude/busy-turing-qetrqu` を使った。F2 は下書きの PR #13 のまま進める（GitHub の PR は元のブランチを替えられない）。F3 から、この決まりにする。
- **コミットメッセージの件名は `種類: 内容`**。内容は日本語で、何をしたかを1行で書く。
  - 種類は `feat`・`fix`・`docs`・`chore`・`test`・`poc`。機能のブランチの中では、種類の代わりに ROADMAP の ID と区切り（`F3:`・`F3 US1:`・`F3 Phase 2:`）を使ってよい。
  - 本文（2行目より後）は、要るときだけ日本語で、変えた理由と主な中身を箇条で書く。タスクの番号（`T012` など）と差分台帳の ID を書いてよい。
  - 末尾の行（共同作成者とセッションの URL）は、作業環境の指示どおりに付ける。件名と本文には、モデルの ID を書かない。
  - 実データの値（店名・メールアドレス・place_id・アカウント ID など）を書かない（リポジトリは public）。

## 作業の分担（2026-12-06 Nao 承認。トークンの節約）

メインのセッション（Opus、effort xhigh）が全体をまとめ、実装はサブエージェント（Agent ツール、`subagent_type: general-purpose`）に渡す。手順の詳細は `docs/plan.md` 第2章「P4 の1機能あたりのサイクル」。F3 の Phase 1・2 で試し、漏れの数と確かめる手間を見て続けるかを決める。

- **メインの Opus がすること**: specify・clarify・plan・checklist・tasks・analyze・converge。サブエージェントへの依頼文、サブエージェントの成果の確かめ、コミット・push・PR・CI も Opus がする。
- **Opus のサブエージェント（`model: opus`。effort は指定しない）**: plan と、コードの独立したレビュー。
- **Sonnet のサブエージェント（`model: sonnet`）**:
  - 実装（`/speckit-implement` の Phase ごと。Opus が起こして、Phase を1つずつ渡す）、画面の撮影、E2E は、`effort: high` で渡す。
  - STATUS・ROADMAP・README への写しなどの機械的な文書の更新は、`effort: medium` で渡す。
  - 1回に渡すのは、Phase か US を1つ。同じファイルを触るものを並べて動かさない（1つずつ）。「（Nao）」「（CI）」のタスクは渡さない。
- **依頼文に書くこと**:
  - 対象のタスクの番号と、読む文書（tasks.md、plan.md、関係する contracts と data-model、research の番号）。
  - CLAUDE.md と憲法を読んで守ること。本文とコメントは日本語で書き、「表」と言わず「テーブル」と言う。合成データだけを使う。
  - テストを先に書き、実装の前に失敗することを確かめる（憲法 VI）。
  - 検査（`pnpm typecheck`・`pnpm test`・`pnpm check:forbidden`。マイグレーションを変えたら `node scripts/check-migrations.ts`）を流す。
  - tasks.md の `[X]` と記録は付けてよい。コミットと push はしない。
  - 次のときは、自分で決めずに止めて報告する。
    - tasks・契約・data-model に無い判断が要るとき。
    - 依存を足すとき。
    - テーブルの作り直しが生じるとき。
    - CLI の引数・画面の文言・契約を変えるとき。
    - テストを飛ばさないと通らないとき。
  - 報告の形:
    - タスクごとに、変えたファイルと、足したテストの名前と、実装の前の失敗の理由（1行）。
    - 検査の結果。
    - tasks に無い判断とその理由（無ければ「無し」）。
    - 止めた点。
- **Opus が確かめること**（報告をそのまま信じない）:
  - 検査を自分で流す。
  - 差分は、テストと要所を読む。認証・セッション・Cookie・持ち主の確認・ログに出す値など、安全に関わるところは全部読む。
  - ステージした差分に、実データの形（`ChIJ|AIza|@gmail` など）が無いことを確かめる。
  - 報告の「tasks に無い判断」を確かめる。足りなければ、同じ Phase をもう一度 Sonnet に渡すか、自分で直す。
- 機能の区切り（関門1を通ったとき、マージの後）で、Claude は Nao に新しいセッションに替えることを勧める（長いセッションは、やりとりのたびに会話の全体を読み直すので）。替える前に、STATUS.md の「今すぐできる」に次の一手を書いておく。

## よく使うコマンド

```sh
pnpm install
pnpm dev                                  # ローカル開発（workerd 上で動く）
pnpm typecheck                            # app / workers / test / 設定ファイルを型チェック
pnpm test                                 # Vitest（アプリは Workers 上、scripts/ は Node 上。両方を実行）
pnpm test:scripts                         # scripts/ の下（移行の下準備など）のテストだけ
pnpm check:forbidden                      # $transaction と onDelete: Cascade の検出（ESLint を入れるまでの暫定）
pnpm test:e2e                             # E2E（Playwright。E2E 用のビルドを vite preview で動かして Chromium で開く）
pnpm screenshots                          # 画面の撮影（specs/<機能>/screenshots/ に JPEG。保存先は SCREENSHOTS_DIR）
pnpm exec wrangler d1 migrations apply DB --local
pnpm exec prisma generate
node scripts/check-migrations.ts          # スキーマとマイグレーションの食い違い・参照の動作・作り直しの決まった文（prisma generate の後）
node scripts/check-build-artifacts.ts     # ビルドの出力にテスト用ログインが無いことを確かめる（CLOUDFLARE_ENV=production pnpm build の後。pnpm check:build と同じ）
node scripts/check-build-artifacts.ts --expect-present   # E2E のビルド（pnpm test:e2e の後）にテスト用ログインがあることを確かめる
pnpm db:seed                              # 手元の D1 に合成データを入れる（何度流しても同じ結果。staging・本番では止まる）
pnpm db:reset                             # 手元の D1 を消して作り直し、マイグレーションと合成データを入れる（pnpm dev を止めてから）
pnpm migrate:places                       # 店に place_id を付ける（Nao の PC。サーバー用キーが要る。scripts/migrate/README.md）
pnpm migrate:import <local|staging|production> --data --places   # 移行データと店の確認のテーブルを D1 に取り込む（Nao の PC。同上）
```

## デプロイ

- **staging も本番も、GitHub Actions の画面から手動で実行する**（ワークフロー「Deploy staging」「Deploy production」）。push では自動でデプロイしない。CI（検査）も自動では動かない。必要なときに Actions の画面から「CI」を手動で実行する（デプロイの前には自動で呼ばれる。ただし「Deploy staging」は、出すコミットとファイルの木が同じコミットで CI が成功していれば飛ばす。`scripts/find-passed-ci.ts`。2026-12-19 Nao の選択。実行の画面で「CI を飛ばす」に印を付ければ、同じ木の CI が無くても飛ばす。2026-12-20 Nao。本番は毎回流す）。Claude は push の前に、同じ検査を手元で流す。機能の PR では、Claude が gh で CI の手動の実行を起こし、結果を PR に書く（起こせなければ Nao に頼む）。CI は PR の最後のコミットで流す（その後に記録だけのコミットを足すと、staging のデプロイで CI を飛ばせない）。
- 本番は main からだけ。staging は選んだブランチを出せるが、D1 のマイグレーションを含むブランチは main に入れてから出す（staging の DB に当たると戻せない）。
- 手順の中身は `scripts/deploy.sh`（ビルド → D1 マイグレーション → デプロイ）。手元から出すときも `pnpm deploy:staging` / `pnpm deploy:production` でこれを使う。
- **環境はビルド時に `CLOUDFLARE_ENV` で決まる**。`wrangler deploy --env` だけでは切り替わらない（`scripts/deploy.sh` が両方を付ける）。
- `wrangler.jsonc` の最上位（`nishinari-next-local`）はローカル専用。本番と同じ名前にしない。

## この作業環境（Claude のクラウドセッション）での注意

- `binaries.prisma.sh` に届く（2026-12-06 に確かめた。STATUS.md の T27）。`prisma generate` も `prisma migrate diff` も、変数を付けずにこの作業環境で動く。`PRISMA_SCHEMA_ENGINE_BINARY` は付けない（付けると migrate diff が何も出力せずに正常終了する）。
- クラウドの environment「new_nishinari_izakaya_crawl」では、`ui.shadcn.com`・`developers.google.com`・`developers.cloudflare.com`・`qiita.com`・`zenn.dev` に届く（2026-11-14 に追加）。Default の environment では届かないので、shadcn/ui の部品追加は CI か手元の PC で行う。
- 旧 DB（Koyeb の Postgres）にはここから接続できない。
- **E2E**（`pnpm test:e2e`・`pnpm screenshots`）は、入っている Chromium を使うため、その場で `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium` を付けて流す（このコンテナの Chromium は Playwright 1.63 のもので、package.json の版と違う。`playwright install` はしない）。CI と手元の PC では付けない（`pnpm exec playwright install chromium` で入れる）。
  - 2026-12-05 に確かめたこと: `vite preview` でも `public/_headers` と `public/.assetsignore` が効く。miniflare の「Unable to fetch Request.cf」の警告は、workers.cloudflare.com に届かないためで、害は無い。Google Fonts には届くので、撮影は本物のフォントで撮れる（E2E では止めている）。
- **Node は、environment のセットアップスクリプトが 26.14.0（`engines` と CI と同じ）にする**（2026-12-09 から）。公式の tar.xz を SHASUMS256.txt で確かめて `/opt/node26` に入れ、`/root/.local/bin` に `node`・`npm`・`npx` を置く（PATH で `/opt/node22/bin` より先）。イメージの Node 22 は残っていて、導入に失敗したときは Node 22 のまま始まるので、`node -v` で確かめる。pnpm は 10.28 で、`packageManager` を読んで 12 に自動で切り替わる。2026-12-09 に、Node 26 で型チェックと Vitest が通ることを確かめた。
  - セットアップスクリプトが動かなかったときは、同じ手順（公式の tar.xz を SHASUMS256.txt で確かめて展開し、PATH の先頭に足す）をその場で行う（2026-12-04 に PR #1 の確認で使った）。
- **Cloudflare CLI `cf`**（1.0.0。2026-12-08 に GA）は、environment のセットアップスクリプトが、Node 26 の npm で `cf@1.0.0` を入れ、`/root/.local/bin` に `cf`・`cloudflare` を置く（npm が workerd のインストール時のスクリプトを動かさないので、`cf dev` は動かない。使わないので困らない）。公開から1日を待たずに入れたのは、Nao が決めた例外（2026-12-09）。
  - このリポジトリは `wrangler.jsonc` を使うので、`dev`・`build`・`deploy`・マイグレーションは今までどおり Wrangler（`pnpm` のスクリプトと `scripts/deploy.sh`）で行う。`cf dev`・`cf build`・`cf deploy` と、`--dry-run` を付けない `cf migrate` は使わない。`cloudflare.config.ts` へ移す時期は、Nao が決める（STATUS.md）。
  - この作業環境で使うのは、コマンドの検索（`cf cli search "…"`）、API の形（`cf schema …`）、要求の下見（`--dry-run`）、文書の検索（`cf docs search "…"`）。Cloudflare の API トークンは入れていないので、アカウントに触るコマンドは動かない。
  - ネットに出るコマンド（`cf docs search` など）は、`NODE_USE_ENV_PROXY=1` を付けて流す（Node の fetch が `HTTPS_PROXY` を読まないため）。文書の検索のホスト `ai-search.developers.cloudflare.com` は、2026-12-09 に environment の許可に足した。
