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
- 並べ替えは、組が合わないと 0 行（409）。削除は途中の失敗で何も消えない（`deletePlan` の巻き戻し）。並べ替えの文の失敗（一時的なトリガーの `RAISE(ABORT)`）で位置が変わらない。D1 の失敗で、並べ替えの action が 500 の JSON を返す（投げない）。
- カードの写真の店（一覧とマイページの文の副問い合わせ）: 並べた順の1件目、載せていない店を飛ばす、店が無いと `null`。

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

- 通しの流れ（SC-009）: ログイン → 旅程表を作る → 居酒屋一覧から店を3つ足す → 並べ替える → 公開にする → 「Xに投稿」のリンクの URL。
- 並べ替え: マウスでドラッグして離す → 読み直しても同じ順。「上へ」「下へ」をキーボードだけ（Tab と Enter）で押せる → 同じ順。先頭の「上へ」は押せない。保存の失敗で、元の順に戻り、知らせが出て、**エラーページにならない**: 409（別のページで店を外してから並べ替える。画面の値を読み直し、外した店が消える）、401（Cookie を消してから並べ替える）、通信の失敗（`page.route` の `abort()`）、500（`page.route` で 500 を返す）。
- 店を外した後に、画面の順が作り直され、外した店が出ない。並べ替えの後に、詳細と root の loader の要求が出ない。
- 写真の部品の付け直し（research.md R-13）: 並べ替えで、部品の要素（`gmp-place-details-compact`）が DOM から外されて付け直された回数を `MutationObserver` で数える（偽の部品は作った回数しか数えないため。増えても失敗にせず、記録して Nao に知らせる。本物の部品が取り直すかは 7 で見る）。
- dnd-kit の既定の英語の読み上げ（`Picked up draggable item` など）が DOM に無い。
- 削除の確認: 取り消すと何も消えない。確かめると消えて知らせが出る。
- 非公開の旅程表を他人・未ログインで開く → 一覧に移り「この旅程表は非公開です」。英語の画面は「This plan is private」。
- 居酒屋一覧の上のプルダウンで旅程表を選び、カードの「追加」で追加 → 詳細に移り「旅程表に追加しました。」（プルダウンは一覧の上に1つだけ。C-024）。選ばずに押す → 一覧に戻り「追加に失敗しました。」。
- 作成の検証の失敗: 422 で、`/plans` に作成のフォームと失敗の知らせが出て、入れた値が残る。編集も同じ（`/plans/<番号>`）。JavaScript を切っても作成・編集・公開の切り替えができる。
- マイページの旅程表のカードは「見る」だけ（「編集」「削除」が無い）。
- 載せていない店の入った旅程表: 「今は見られない店」の印、店名はリンクでない、写真は代替の画像、カードの写真は次の載せている店。
- X の投稿のリンクの URL（X には通信しない）。
- 言語の切り替えで、言語の指定が保たれる。

## 4. ビルドの出力

```sh
CLOUDFLARE_ENV=production pnpm build
node scripts/check-build-artifacts.ts
```

期待: テスト用ログインと偽の Google が入っていない。dnd-kit が旅程表の詳細の経路の JavaScript にだけ入っている（`/`・`/izakayas`・`/plans`・`/profile` で読み込んだ JavaScript に dnd-kit の印の文字〈`DndLiveRegion`〉が無く、持ち主の `/plans/<番号>` では有る。`e2e/plans-bundle.spec.ts`。tasks.md の T056）。

## 5. CPU の見積もりの計り直し（research.md R-12。マージの前）

- F4 の R-17 と同じやり方（Node、本番用の React、合成の 185 店）で、居酒屋一覧を「未ログイン」「ログイン中・旅程表 3 件」「10 件」「30 件」（旅程表の名前はどれも 50 文字）で描き、loader の値の書き出しを含めて計る（中央値と遅い1割）。HTML の大きさも記録する。結果を research.md の R-12 に書き、PR の説明に載せる。
- **止める基準**（S-08）: 10 件で、暖まった状態の中央値が F4 の一覧（未ログイン）+ 2ms を超えるか、遅い1割が 10ms を超えたら、実装を止めて Nao に報告する。
- 2026-12-11 に計ると基準を超え、2026-12-12 に Nao が一覧の上に1つのプルダウンに替えると決めた（C-024）。作り直した後に、同じやり方で計り直す（tasks.md の T074）。

## 6. 撮影

```sh
pnpm db:reset
SCREENSHOTS_DIR=specs/005-plans/screenshots pnpm screenshots --grep @f5   # JPEG。合成データだけ。このコンテナでは PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium を付ける
```

- 保存先の既定は `specs/001-foundation/screenshots/` なので、`SCREENSHOTS_DIR` を付ける（`e2e/screenshots.spec.ts` の冒頭のコメント）。

- contracts/screens.md の「撮影」の画面を、ライト／ダーク × 日本語／英語で撮る。

## 7. マージの後（staging。Nao が実機で。結果は docs/staging-checks.md の F5）

1. Actions で「Deploy staging」を main で実行する（マイグレーションは無い）。
2. 旧ユーザー（Nao）でログインし、旧サイトの旅程表（6 件のうち自分のもの）が一覧・マイページに出ること。名前の無い旅程表に「名前なし」が出ること。**実データの値は記録に書かない**。
3. iPhone の Safari と Android の Chrome で、旅程表の詳細のドラッグ（カードの長押し）と「上へ」「下へ」で並べ替え、読み直しても同じ順であること。スクロールと取り違えないこと。本物の写真の部品の中のリンク（帰属など）を長押ししたときに、ドラッグが始まらないこと（部品が閉じた shadow DOM なら、押し始めの場所を見分けられない。2026-12-12 の独立したレビューの低-4。始まるなら、写真の部品の要素を押し始めの除外に足すかを決める）。
4. 「Xに投稿」で X の投稿の画面が開き、本文が「<旅程表名> を企画しました！ #西成泥酔旅行 <URL>」であること（投稿はしなくてよい）。
5. 居酒屋一覧の上のプルダウンで旅程表を選び、カードの「追加」で追加できること（スマホで、選んでからスクロールして押しても足せること）。
6. 旅程表一覧・詳細・マイページで、本物の写真の部品が出ること（帰属が見え、部品の上に文字が重ならない）。載せていない店は「今は見られない店」と代替の画像。
7. **CPU**（S-08）: F4 の Phase 10 と同じく Workers の metrics（CPU 時間の中央値・最大と 1102 の数）で、ログイン中で旅程表のある人の居酒屋一覧と、旅程表一覧・詳細の CPU 時間を見る。要求のログの `ms` は壁時計なので使わない。metrics は経路ごとに分けられないと思われるので、ほかの人が使っていない時間に、計る画面だけを続けて開く。合否の基準は F4 の S-08 と同じ（1102 のエラーが0件、中央値 5ms 以下）。F4 の Phase 10 の測定と一緒に行ってよい。
8. Google Cloud のコンソールで、Places UI Kit の件数が見込み（research.md R-13）から大きく外れていないこと（月末か、数日分で）。並べ替えの後に件数が増えていないか（R-13 の気になる点）。
