# P7 本番公開の手順

`nishinari-izakaya.net` で新しいサイトを公開する（[../plan.md](../plan.md) の P7）。P6 の3つ（受け入れ・移行のリハーサル・公開のリハーサル）は 2026-12-20 に合格した（[../p6/README.md](../p6/README.md)）。この手順は、その記録と「P7 に持ち帰ること」（[../p6/publish-rehearsal.md](../p6/publish-rehearsal.md)）をもとにしている。

**公開の日は Nao が決める。** 日が決まるまで、Claude は本番へのデプロイ・本番の D1 への取り込み・DNS とドメインの変更・secret の登録をしない。

## 今の状態（2026-12-20 に確かめた）

- 本番の Worker（`nishinari-next`）は、まだ無い。「Deploy production」は一度も動いていない。本番の D1（`nishinari-production`）は作ってある。
- `wrangler.jsonc` の production の Firebase の設定（`FIREBASE_PROJECT_ID`・`FIREBASE_AUTH_DOMAIN`）と `MAPS_MAP_ID` は、2026-12-25 に足した（A-2）。
- 本番の Worker の secret は4つ要る: `FIREBASE_API_KEY`・`MAPS_BROWSER_KEY`・`PLACES_SERVER_KEY`・`GEMINI_API_KEY`。
- apex と `www` は、旧サイト（Koyeb）を向いた CNAME。旧サイトは 404 を返す。Page Rule は `www` から apex への 301 だけ。
- ゾーンの設定は staging と同じものが本番にも効く: Rocket Loader と Speed Brain はオフ、WAF は日本以外を Block（2026-12-26 から、確認済みのロボットは通す）、Cache Rules は無い、Always Use HTTPS はオン（2026-12-26）。
- 座標は、取り込みの後に定期の処理（毎時 23 分）が **1回に 10 店ずつ** 取る（`LOCATION_REFRESH_LIMIT`）。リハーサルでは座標の無い店が 202 あったので、全部そろうまで約 21 時間かかる。座標の無い店は地図と「近い10件」に出ない。

## 進め方: 2日に分ける

| 段階 | いつ | 何をするか | 公開されるか |
| --- | --- | --- | --- |
| A 準備 | いつでも（日を決める前でよい） | Google 側の本番の準備、`wrangler.jsonc` の PR、キーが漏れたときの手順の確かめ | されない |
| B 1日目 | 公開の前の日 | 本番の Worker を出す、secret を入れる、本番の D1 に取り込む | されない（本番は `workers_dev: false`・`preview_urls: false` で、ドメインも無い） |
| C 2日目 | 公開の日 | 座標がそろったのを見て、ドメインを付ける。スモークテストの後に告知 | ドメインを付けた瞬間に公開 |

日を分ける理由は2つ。

1. **座標がそろうのを待つため**。取り込みの直後に公開すると、地図と「近い10件」に出る店が少ない状態が約1日続く。
2. **本番には Access が無いため**。ドメインを付けた瞬間に誰でも開けるので、それより前に、取り込みと secret を落ち着いて済ませておく。取り込みは「印の無い DB に行がある」で止まるので、誰かがログインする前（ドメインの前）に済ませる必要もある。

## 分担と、触らないもの

- **Nao**: Cloudflare・Firebase・Google Cloud・GitHub の画面での設定、PC での取り込み、スマホと PC での確かめ。時刻と合否と件数だけを Claude に伝える（キー・トークン・メールアドレスは渡さない。エラーの文の中にあれば `***` に置き換える）。
- **Claude**: `wrangler.jsonc` の PR（A-2）、結果の記録の PR、困ったときの切り分け。
- API トークンの権限は広げない（ドメインはダッシュボードで付けるので、ゾーンの Workers Routes Write は要らない。P6-3 の 6 で、デプロイの後もドメインが残ると確かめた）。
- staging（`workers.dev` と `staging.nishinari-izakaya.net`）は今のまま残す。

## A 準備（日を決める前でよい）

### A-1 Google 側の本番の準備（Nao。STATUS.md の T26）

staging と同じ作り方で、本番用を作る。ホスト名は `nishinari-izakaya.net` だけ（`www` は apex に転送するので要らない）。

| 番号 | 場所 | すること |
| --- | --- | --- |
| A-1-1 | Firebase | 本番用のプロジェクトを Spark プランで作る（staging の `nishinari-stg` とは別）。Google ログインを有効にする。Identity Platform にアップグレードされていないことを確かめる |
| A-1-2 | Firebase → Authentication → 設定 → 承認済みドメイン | `nishinari-izakaya.net` を足す |
| A-1-3 | Google Cloud（本番の Firebase のプロジェクト）→ 認証情報 → Firebase が作った Web クライアント | 承認済みのリダイレクト URI に `https://nishinari-izakaya.net/__/auth/handler`、承認済みの JavaScript 生成元に `https://nishinari-izakaya.net` |
| A-1-4 | Google Cloud（本番の Firebase のプロジェクト）→ 認証情報 → Firebase が自動で作ったブラウザ用の API キー | ウェブサイトの制限に `https://nishinari-izakaya.net/*`（**忘れるとログインが 403 で失敗する**。P6-3 で分かった）。API の制限は staging のキーに合わせる |
| A-1-5 | Google Cloud（本番の Firebase のプロジェクト）→ OAuth の同意画面 | アプリ名を入れ、公開ステータスを「本番」にする（「テスト」のままだと、テストユーザーしかログインできない） |
| A-1-6 | Google Cloud（Maps のプロジェクト）→ 認証情報 | 本番用のブラウザ用キーを作る（API の制限は Maps JavaScript API と Places UI Kit、リファラーは `https://nishinari-izakaya.net/*`）。本番用のサーバー用キーを作る（API の制限は Places API (New)） |
| A-1-7 | Google Cloud（Maps のプロジェクト）→ Map ID | 本番用の Map ID を、staging と同じ設定（JavaScript・ベクター）で作る |
| A-1-8 | Google AI Studio | 本番用の Gemini のキーを作る（staging のキーと分けるのがおすすめ。片方が漏れても、もう片方を止めずに済む）。月の上限（前払い ¥800）は同じプロジェクトで共有になる |
| A-1-9 | GA の管理画面 | データストリーム → 拡張計測機能 → ページビュー → 詳細設定 →「ブラウザの履歴イベントに基づくページの変更」をオフ（F1 の S-03） |

- 日次クォータ（地図の読み込みと Places UI Kit）と予算アラートは、Maps のプロジェクトに付いているので、staging と本番で共有になる。今の値のままでよい（公開の後に件数を見て見直す）。
- キーの値は、この時点ではどこにも入れない（B-4 で Worker に入れる）。控えるときはパスワードの管理の道具に入れ、チャットとファイルに貼らない。
- **Claude に伝えるもの**: 本番の Firebase のプロジェクトの ID、authDomain（`<サイトID>.firebaseapp.com`。ランダムな文字が付くことがある）、本番の Map ID。3つとも公開してよい値（`wrangler.jsonc` に書く）。

### A-2 `wrangler.jsonc` の PR（Claude）

A-1 の3つの値を、`wrangler.jsonc` の production の `vars` に足す（`FIREBASE_PROJECT_ID`・`FIREBASE_AUTH_DOMAIN`・`MAPS_MAP_ID`）。`test/node/wrangler-config.test.ts` の「production には、まだ無い」の約束も直す。CI を通して、Nao がマージする。B-2 の前に main に入っていること。

### A-3 キーが漏れたときの手順を読む（Nao）

[key-leak.md](key-leak.md) を読み、足りないところを Claude に伝える（T26）。

### A-4 回数の制限とセキュリティの設定を確かめる（Nao。日を決める前でよい）

Cloudflare の記事「Lessons from the front lines: Defending against AI-powered cyber attacks」（2026-12-22）と照らし合わせて足した手順。AI で自動化した攻撃やクローラーが増えていて、西成で足りないのは回数の制限だけだった（ほかは対応済み）。

**なぜ要るか**: Workers は Free のまま（STATUS.md の T7）。Free の1日の上限（要求 10 万回、D1 の読み 500 万行・書き 10 万行）は**アカウント全体**のもので、staging と本番で分け合っている。上限を超えると、UTC の 0 時（日本時間 9 時）まで本番も staging も止まる（要求はエラー 1027、D1 はエラー）。今の回数の制限は西成おぢ（1人1日10回・全体500回）だけで、ほかの口には無い。

#### A-4-1 無料のレート制限ルールを1本付ける

ゾーンのルールなので、`staging.nishinari-izakaya.net` にも、公開の後の `nishinari-izakaya.net` にも効く。staging で先に試せるので、公開の日より前に付ける。Free で作れるのは1本だけで、数えるのは IP ごと・10 秒、止め方は Block・10 秒に決まっている。

1. Cloudflare → `nishinari-izakaya.net` → Security → Security rules → **Create rule** → **Rate limiting rules**。
2. 名前: `nishinari-rate-limit`。
3. **When incoming requests match** で **Edit expression** を押し、次を貼る（静的ファイル・Firebase のログインの中継・Cloudflare の口を数えない。Free の式で使えるのはパスだけ）。

```txt
not starts_with(http.request.uri.path, "/assets/")
and not starts_with(http.request.uri.path, "/icons/")
and not starts_with(http.request.uri.path, "/images/")
and not starts_with(http.request.uri.path, "/__/auth/")
and not starts_with(http.request.uri.path, "/cdn-cgi/")
and not http.request.uri.path in {"/favicon.ico" "/apple-touch-icon.png" "/manifest.webmanifest" "/robots.txt"}
```

4. **With the same characteristics**: IP（Free は IP だけ）。
5. **When rate exceeds**: Requests `20`、Period `10 seconds`。
6. **Then take action**: Block。**For duration**: `10 seconds`。
7. **Deploy**。

付けた後に、iPhone の Safari で staging（`staging.nishinari-izakaya.net`）をふだんどおり使う。ログイン、一覧の「次の10件を表示」を続けて押す、ハートを続けて押す、西成おぢに1回相談する。Security → Events で、このルールに当たった要求が自分のものに無いかを見る。ふだんの操作が止められたら、Requests を `30` に上げる。

- これで止まるのは、短い間に大量に送るもの（1つの IP から 10 秒に 21 回以上）。1つの IP からゆっくり送り続けるもの（例: 1 秒に 2 回を1日中）は、このルールでは止まらず、Free の上限に届きうる。
- 上限で止まらないようにするには、Workers Paid（月 $5 から。使った分だけ費用が増える）に入る。入る時期は Nao が決める（T7）。
- `workers.dev` の staging にはゾーンのルールが効かない（Access で守っているので、そのままでよい）。

#### A-4-2 ダッシュボードで4つを確かめる

コードからは分からないので、画面で見る。どれも数分。

| 番号 | 見るところ | 確かめること |
| --- | --- | --- |
| A-4-2-1 | Workers & Pages → `nishinari-next-staging` → Domains（または Settings → Domains & Routes） | Preview URLs が「オフ」か、オンなら Access が効いている。`wrangler.jsonc` の staging は `preview_urls` を書いていないので、`workers.dev` と同じく既定でオン。staging はプレビュー URL を使っていないので、オンで Access が無ければ、オフにする（`preview_urls` を書いていない間は、デプロイしても画面の設定が残る） |
| A-4-2-2 | `nishinari-izakaya.net` → Security → WAF → Managed rules | Cloudflare Free Managed Ruleset（有料プランなら Cloudflare Managed Ruleset）が有効で、動作が Log でない（Log だけでは攻撃を止めない） |
| A-4-2-3 | `nishinari-izakaya.net` → Security → Settings | Browser Integrity Check がオン（よくあるボットの要求を止める。既定はオン） |
| A-4-2-4 | `nishinari-izakaya.net` → Security → Overview（Security Insights） | 出ている項目の見出しを控える（中身の値やアドレスは控えなくてよい） |

- **Claude に伝えるもの**: A-4-1 を付けたか、試したときに止められた操作があったか（あれば Requests の値をいくつにしたか）。A-4-2 の4つの合否と、A-4-2-4 の見出し。Claude が結果を記録し、見出しに要る対応があれば知らせる。

## B 1日目: 本番を出して、取り込む（まだ公開しない）

### B-1 デプロイ用のトークンを、一時的に Workers Admin にする（Nao）

新しい Worker を `wrangler deploy` で作るには Workers の Admin が要る（STATUS.md の T7 の注。staging の初回と同じ）。Cloudflare → アカウントの管理 → Account API Tokens → デプロイ用のトークン（`nishinari-deploy`）の Workers の権限を Admin にする。

### B-2 「Deploy production」を main で動かす（Nao）

1. Actions →「Deploy production」→ Branch は `main` → Run。CI が先に流れる（本番は飛ばせない）。
2. 成功したら、出した main の短い番号を Claude に伝える。マイグレーション（`migrations/` の全部。2026-12-25 の時点で `0001`〜`0008`）が本番の D1 に当たり、Worker `nishinari-next` ができる。Cron も動き始める（店が無いうちは何もしない）。

### B-3 トークンを Workers Editor に戻す（Nao）

B-1 で上げた権限を、すぐ Editor に戻す。以後のデプロイは Editor で足りる。

### B-4 本番の Worker に secret を4つ入れる（Nao）

Workers & Pages → `nishinari-next` → 設定 → 変数とシークレット で、種類を「シークレット」にして入れ、**Deploy** を押す（Actions のデプロイは要らない）。

| 名前 | 値 |
| --- | --- |
| `FIREBASE_API_KEY` | A-1-4 のキー（本番の Firebase のプロジェクトのもの） |
| `MAPS_BROWSER_KEY` | A-1-6 のブラウザ用キー |
| `PLACES_SERVER_KEY` | A-1-6 のサーバー用キー（座標の定期の更新で使う） |
| `GEMINI_API_KEY` | A-1-8 のキー |

入れた後に、同じ画面で4つの名前が並んでいることを見る（値は見えなくてよい）。

### B-5 本番の D1 に取り込む（Nao の PC）

手順の正は [../../scripts/migrate/README.md](../../scripts/migrate/README.md) の「流す順（本番。P7）」。使うのは、リハーサルと同じ手元の `.migration/dataset.json` と `izakaya-places.csv`（`tags.csv` は無い）。

1. `git switch main`、`git pull`、`npx pnpm@12.26.0 install`。
2. D1 の編集だけのトークンを作り直す（同じ README の「Cloudflare の API トークンを作る」。期限は数日後まで）。
3. 次を順に流す。どれも対象の名前（`production`）を打ち直して確かめる。

```powershell
npx pnpm@12.26.0 migrate:import production --check                              # DB の印は「なし」、行は 0 件のはず
npx pnpm@12.26.0 migrate:import production --data --places --rehearse-failure   # 失敗の練習（1回）
npx pnpm@12.26.0 migrate:import production --data --places                      # 取り込む
npx pnpm@12.26.0 migrate:import production --check                              # 参照の違反 0、問題のある店 0
```

- **よい結果**: 取り込みが「すべて一致」。店 226・非表示 26・place_id の未定 24（リハーサルと同じ。テーブルを直していれば、その分だけ違う）。最後の `--check` で、参照の違反 0・DB の印 `migration`・問題のある店 0。
- **`--data` だけは流さない**（テーブルで外したタグの組が戻る）。
- 「印の無い DB に行がある」で止まったら、何も書かれていない。Claude に相談する。
- 終わったら `import-*.sql` と `logs/` を消す（「消しますか？」で `Y`）。`legacy-export\`・`dataset.json` は、C が済むまで残す（戻し方で、取り込みのやり直しに使う）。
- **Claude に伝えるもの**: 各コマンドの合否と、店・非表示・未定の数。

### B-6 翌日、座標がそろったかを見る（Nao の PC）

C の前に `migrate:import production --check` を流し、「place_id があって座標の無い店」が 0 か、ほぼ 0 になっているのを見る（毎時 10 店ずつ減る）。減っていなければ、`PLACES_SERVER_KEY` が入っていないか、キーの制限が合っていない。Workers Logs の `location-refresh` の行（`keyMissing`・`denied` など）を Claude に伝える。

## C 2日目: 公開する

おすすめの時間帯は、Nao が1時間ほど続けて画面の前にいられる日中。公開のリハーサルでは、付けてから3分でスマホから開けた。

### C-1 付ける前の確かめ（Nao）

| 番号 | 見るところ | 確かめること |
| --- | --- | --- |
| C-1-1 | Cloudflare → Speed → Optimization | Rocket Loader と Speed Brain がオフ（オンなら切る） |
| C-1-2 | Cloudflare → Security → WAF → Custom rules | 日本以外を Block のルールが有効 |
| C-1-3 | Cloudflare → Caching → Cache Rules、Rules → Page Rules | Cache Rules は無い。Page Rules は `www` から apex への 301 だけ |
| C-1-4 | A-1-2〜A-1-4・A-1-6 | 4か所に `nishinari-izakaya.net` が入っている（とくに A-1-4 の Firebase の API キー） |
| C-1-5 | B-6 | 座標の無い店がほぼ 0 |
| C-1-6 | Workers & Pages → `nishinari-next` → 変数とシークレット | secret が4つ |
| C-1-7 | Cloudflare → Security → Security rules | A-4-1 のレート制限ルールが有効（本番のドメインにも、付けた瞬間から効く） |

### C-2 apex の CNAME を消して、すぐにドメインを付ける（Nao）

カスタムドメインは、CNAME のあるホスト名には付けられない。消してから付けるまでの間は、apex は何も返さない（今も旧サイトは 404 なので、困る人はいない）。

1. Cloudflare → `nishinari-izakaya.net` → DNS → Records で、apex（`nishinari-izakaya.net`）の CNAME の行の中身を控えてから、消す。`www` の行は、ここでは触らない。
2. **すぐに**、Workers & Pages → `nishinari-next` → **Domains** タブ → **Add domain** → ゾーンに `nishinari-izakaya.net` を選び、サブドメインは空欄で追加する。**押した時刻を T0 として控える**。
3. 一覧のそのドメインが有効になった時刻、または PC で `https://nishinari-izakaya.net/` を開けた時刻を **T1** として控える。
4. スマホ（モバイル回線。Wi-Fi を切る）で開けた時刻を **T2** として控える。開けなければ1分おきに試す。旧サイトを開いたことのある端末は、証明書が出るまで HSTS のため開けない（待てば開ける）。
5. DNS → Records に、apex の Worker 用のレコードが自動で足されたことを見る（触らない）。

### C-3 スモークテスト（Nao）

主に iPhone の Safari で行う。開発者ツールが要るもの（C-3-2・C-3-3）は PC の Chrome。

| 番号 | 確かめること |
| --- | --- |
| C-3-1 | トップ・居酒屋一覧・詳細・旅程表一覧が出る。写真の部品と営業時間の部品が出る |
| C-3-2 | 一覧・詳細の応答のヘッダーに `Strict-Transport-Security`・`Content-Security-Policy` が付き、`X-Robots-Tag` は**付いていない**（本番は検索に出してよい）。一覧の HTML の `cf-cache-status` が無いか `DYNAMIC`（`HIT` でない。F13 の種の無い一覧が全員で同じ並びにならないため） |
| C-3-3 | 一覧・詳細・マイページ・旅程表で、コンソールに CSP の違反（「Refused to …」）が無く、Cloudflare が足した `<script>`（`rocket-loader`・`email-decode`・`beacon` など）が無い |
| C-3-4 | 旧アカウントで Google ログインが通り、マイページに旧サイトの旅程表とお気に入りが出る。ログアウトもできる（iPhone の Safari と PC の Chrome。Android の Chrome があればそれも） |
| C-3-5 | 店名で探す・タグで絞る・地図のピン・「近い10件」が動く |
| C-3-6 | 旅程表を1つ作り、店を足して並べ替え、消す（試しの行を残さない） |
| C-3-7 | X で共有済みの旧 URL（`/plans/<番号>` と `/izakayas/<番号>`。staging で開けた番号でよい）が開ける。旅程表の「X で共有」のリンクの URL が `https://nishinari-izakaya.net/plans/…` |
| C-3-8 | 西成おぢに1回だけ相談して、答えが返る |
| C-3-9 | GA のリアルタイムに page_view が届く（[../staging-checks.md](../staging-checks.md) の「CSP と Permissions-Policy」の 7） |
| C-3-10 | `https://www.nishinari-izakaya.net/plans/1` が `https://nishinari-izakaya.net/plans/1` に 301 で移る |

どれかが NG なら、D の戻し方を見て、Claude に画面の文（`***` で伏せたもの）を伝える。

### C-4 `www` のレコードを、旧サイトを指さない形に替える（Nao。おすすめ）

`www` は Page Rule で apex に転送しているので、レコードの行き先には届かない。それでも旧サイト（Koyeb）を指したままにすると、P8 で Koyeb を片付けた後に、その名前を他人が取れる余地が残る。Cloudflare の文書（Workers の Custom Domains「Redirect between www and root domain」）にある、転送だけのための形に替える。

1. DNS → Records で、`www` の CNAME を消す。
2. **すぐに**、種類 `AAAA`・名前 `www`・IPv6 アドレス `100::`・プロキシ「オン」で足す。
3. C-3-10 をもう一度確かめる。

### C-5 告知（任意。Nao）

C-3 が全部合格してから出す。旧サイトの利用者には、同じ Google アカウントでログインすれば旅程表とお気に入りが引き継がれることを伝える（plan.md の P7 の 6）。

### C-6 結果を Claude に伝える

T0・T1・T2 の時刻、C-1 で直したもの、C-3 の合否、C-4 をしたか。Claude が README.md の結果と STATUS.md に書く。

## D 戻し方

旧サイトへ戻すことは無い（旧サイトは止まっている）。

| 起きたこと | 戻し方 |
| --- | --- |
| コードの問題 | Workers & Pages → `nishinari-next` → Deployments → 前の版の「…」→ Rollback（`wrangler rollback` と同じ）。ドメインはそのまま。初回のデプロイの前の版は無いので、公開の日は、直して出し直すか下の「重大な問題」 |
| データの問題 | D1 の Time Travel で、取り込みの直後か公開の前の時点に戻す（Workers Free では7日まで）。または、D1 を空にして B-5 をやり直す（Claude と相談してから） |
| 重大な問題 | Domains タブでカスタムドメインを外す（自動で足されたレコードも消える）。公開の前の「止まっている状態」に戻る。直したら C-2 からやり直す |
| ログインだけが失敗する | まず C-1-4 の4か所を見る（とくに Firebase の API キーのウェブサイトの制限）。Google の設定は反映に数分かかることがある |

## E 公開の後（P8 に回すもの）

- `.migration/` の `legacy-export\`・`dataset.json` を消す。消す前に `pnpm migrate:places` の最初の写しが済んでいることを確かめる（scripts/migrate/README.md の「4. 片付け」）。B-5 の D1 の編集のトークンも消す。
- CI の `legacy-sql` と旧 DB の調査のワークフローを消す（STATUS.md の 2026-12-08 の決定）。
- Places UI Kit と地図の件数、Gemini の使用量、Workers の CPU を数日見て、日次クォータと有料プランの時期を見直す。
- WAF の確認済みのボットの例外（検索と X のカード）は、2026-12-26 に足した（差分台帳 C-017）。
- A-4-1 のレート制限ルールの Security → Events を数日見て、ふだんの利用が止められていないかと、Free の上限に近づいていないか（Workers と D1 の使用量）を見る。必要なら Requests の値と、Workers Paid の時期を見直す。ログインユーザーごとの回数の制限（Workers の Rate Limiting の仕組み。書き込みの口に付ける）を足すかも、ここで決める。
- 旧環境（Koyeb の DB、旧 Maps キー、旧 OAuth クライアント）の片付けは、旧 DB の保管期限の後（plan.md の P8）。
