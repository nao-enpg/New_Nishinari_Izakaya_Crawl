# Quickstart: 居酒屋のチェックインと来店回数（F24）

関門1の推し（S-01〜S-04 は A）のときの手順。決まりの中身は [contracts/](contracts/) と [data-model.md](data-model.md) を見る。

## 1. 手元の検査（マージの前）

```sh
pnpm install
pnpm exec prisma generate
node scripts/check-migrations.ts          # 0007 が足すだけで、スキーマと食い違わない・参照は NO ACTION
pnpm typecheck
pnpm test                                 # 単体・ローカルの D1 の結合（test/db/izakaya-checkins.test.ts など）
pnpm check:forbidden
CLOUDFLARE_ENV=production pnpm build && pnpm check:build
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm test:e2e   # この作業環境だけ変数を付ける（CI と手元の PC では付けない）
```

- `migrations/0007_izakaya_checkins.sql` に `DROP` が無いこと（`grep -c DROP` が 0）。
- ステージした差分に実データの形（`ChIJ|AIza|@gmail` など）と、合成でない座標が無いこと。

## 2. 手元の画面（`pnpm db:reset` の後に `pnpm dev`。合成データ。スマホの幅 390px）

現在地は、ブラウザの開発者ツールのセンサー（位置の上書き）で、合成データの店の座標の近くに置く。

1. ログインしないで店の詳細を開く → 店名とタグの下に「チェックイン」の横長のボタン（丸いボタンの列の上）。来店回数の文は無い。押すとログインの画面へ移り、ログインすると同じ店の詳細へ戻る。
2. ログインした後、店から 50m の所に現在地を置いて「チェックイン」→ 「現在地を確かめています…」の後、帯「チェックインしました」。ボタンの下に「来店 1回・最後は M月D日」、ボタンは「今日はチェックイン済み」で押せない形。画面は移らない。
3. 読み直す → 済みの形のまま（同じ日）。ほかのタブで同じ店を開いておき、先のタブでチェックインした後にそのタブで押す → 帯「今日はチェックイン済みです」、回数は増えない。
4. 店から 300m の所に置いて、ほかの店で押す → 帯「お店から約300m離れています（100m 以内でチェックインできます）」。回数は変わらない。開発者ツールのネットワークで、要求が出ていないこと。
5. 位置情報の許可を取り消して押す → 断られたときの帯（ブラウザの設定で許可する案内）。画面は落ちず、ほかのボタンも使える。
6. 座標の無い合成の店の詳細 → ボタンは押せない形で、「この店は位置を確かめられないため、今はチェックインできません」。
7. 一覧（ふつうの一覧と近い10件）とマイページのお気に入り → チェックインした店のカードに「来店 1回」。していない店には何も無い。旅程表の詳細の店のカードには出ない。
8. 開発者ツールで、チェックインの要求の URL と本文に、座標（`lat`・`lng`・緯度経度の数）が無いこと。本文は `izakaya_id` と `inline` だけ。応答に `visits` の回数と最後の日だけがあること。
9. ほかの合成のユーザーでログインし直す・ログアウトする → 先の人の回数はどの画面にも出ない（`.data` の応答にも無い）。
10. ログインの画面 → 紹介が5枚で、4枚目が「お店でチェックイン」、5枚目がマイページ。「n / 5」。
11. ブラウザの JavaScript を切って、ログインして詳細を開く → 「チェックイン」は押せない。回数の文とカードの「来店 n回」は読める。
12. 英語（`?locale=en`）→ "Check in"、"1 visit · last Dec 25"、カードの "Visits: 1"。店名・タグは日本語のまま。
13. パソコンの幅 → 同じ並び。ボタンは詳細の幅いっぱい。

## 3. マージの後（staging。結果は `docs/staging-checks.md` の F24）

D1 のマイグレーションを含むので、main に入れてから「Deploy staging」で出す（`0007` が staging の D1 に当たる。入れたら戻せないが、足すだけ）。本番公開（P7）の1日目と2日目の間には main に入れない。

1. `pnpm exec wrangler d1 execute DB --env staging --remote --command "SELECT COUNT(*) FROM izakaya_checkins"` が通る（テーブルがある）。値は件数だけを記録に書く。
2. Nao のスマホ（iPhone の Safari）で、西成の店の中と店の前でチェックインし、2〜7 を確かめる（位置情報の許可の聞かれ方・帯・回数・カード）。
3. 店の中で 100m に届かないことがあるかを見る（何軒かで試し、届かなかった軒数を記録する。位置の粗さでの足切りを入れるかは、この結果で決め直す。research.md R-02）。
4. Workers の metrics で、詳細（`/izakayas/:id`）と一覧（`/izakayas`）の CPU 時間を見る。合否の基準は、CPU の上限を超えたエラー（1102）が0件で、中央値 5ms 以下（F4 と同じ）。
5. 運営の手順書（`docs/operations/checkin-removal.md`）のとおりに、staging で合成のユーザーのチェックインを `DELETE` で消し、詳細とカードから回数が消えることを確かめる（`--env staging`。番号は記録に写さない）。
6. Workers Logs に、チェックインの店の番号・座標が出ていないこと（要求の1行の URL が `/izakaya_checkins?locale=…` だけであること）。
