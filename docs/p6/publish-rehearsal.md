# P6 公開のリハーサルの手順（P6-3）

P7 の公開（[../plan.md](../plan.md) の P7 の 3「Workers のカスタムドメインに `nishinari-izakaya.net` を割り当てる」）を、本番の前に staging で一度通しておく。staging の Worker（`nishinari-next-staging`）に `staging.nishinari-izakaya.net` を、本番と同じ方式（Workers のカスタムドメイン）で付け、次の3つを確かめる（plan.md の P6「公開のリハーサル」、第5章のリスク「公開時の DNS・証明書・HSTS・Firebase の設定ミス」）。

1. **証明書の発行にかかる時間**: P7 で、公開の告知をいつ出せるかの目安にする。
2. **独自ドメインでのログイン**: Firebase のログイン（`/__/auth` の中継）が、`workers.dev` でないホストでも通る。
3. **ゾーンの設定が効いた後も今どおり動く**: `workers.dev` にはゾーン（`nishinari-izakaya.net`）の設定が効かないが、カスタムドメインには効く（WAF の国の制限 C-017、Rocket Loader、キャッシュなど）。CSP（PR #40）がこれで壊れないかと、一覧の HTML がキャッシュされないかを、本番の前にここで見る。

## 分担と、触らないもの

- **Nao**: Cloudflare・Firebase・Google Cloud の画面での設定と、スマホと PC での確かめ。時刻と合否だけを Claude に伝える（値やキー・メールアドレスは渡さない）。
- **Claude**: 結果をこの文書の「結果」と [README.md](README.md) に書く PR。
- コードと `wrangler.jsonc` は変えない（staging の `env` に `routes` は書かない。ダッシュボードで付ける）。Cloudflare の API トークンの権限も変えない（ダッシュボードで付けるので、ゾーンの Workers Routes Write は要らない）。
- 本番の Worker・本番の D1・`nishinari-izakaya.net`（apex）の DNS レコードは触らない。
- `workers.dev` の staging（`nishinari-next-staging.nishinari-izakaya-stg.workers.dev`）は残す。リハーサルの間も両方で開ける。

## 手順

時刻は、日本時間で分まで控える（例: 21:04）。

### 1. 事前の確かめ（変えるものは無い。Rocket Loader だけ例外）

Cloudflare のダッシュボードで、`nishinari-izakaya.net` のゾーンを開く。

| 番号 | 見るところ | 確かめること |
| --- | --- | --- |
| 1-1 | DNS → Records | `staging` の名前のレコードが無い（あるとカスタムドメインを付けられない。あれば、何のためのものかを Claude に知らせて止まる） |
| 1-2 | SSL/TLS → Edge Certificates | Universal SSL が有効（Active）。Always Use HTTPS の状態を控える |
| 1-3 | Speed → Optimization（Rocket Loader） | **オフ**。オンなら、オフにする（CSP の nonce の付いていない `<script>` が足され、画面の JavaScript が止まる） |
| 1-4 | Scrape Shield（Email Address Obfuscation）、Web Analytics の自動挿入、Zaraz | それぞれオンかオフかを控える（どれも画面に `<script>` を足す。オンのものがあれば、5 の 3 で CSP の違反が出ないかを特に見る） |
| 1-5 | Security → WAF → Custom rules | C-017 のルール（`(ip.src.country ne "JP")` で Block）が有効。`staging` にも効く（日本からは開ける） |
| 1-6 | Caching → Cache Rules、Rules → Page Rules | `nishinari-izakaya.net` 全体や `*` に当たるキャッシュのルールがあれば、控える |

### 2. Access を先にかける

カスタムドメインを付けた瞬間に、誰でも開ける状態にしないため、**付ける前に** Access を `staging.nishinari-izakaya.net` にかける。

1. Workers & Pages → `nishinari-next-staging` → **Access** タブを開き、今の守り方を見る。
   - 「この Worker を守る」（**All traffic**。Worker のどのドメインにも効く）になっていれば、そのままでよい。2-2 へ。
   - `workers.dev` のホスト名だけの守り方（2026-12-05 に付けた形）なら、Zero Trust → Access → Applications → **Create new application → Self-hosted** で、公開のホスト名に `staging.nishinari-izakaya.net` を足す。ポリシーは `workers.dev` のものと同じ（Nao だけ）にする。
2. どちらの形にしたかを控える（P7 の本番は Access をかけないので、ここだけのこと）。

### 3. Google 側に新しいホストを足す（`workers.dev` の分は消さない）

付けてすぐにログインと地図を試せるように、先に足しておく。

| 番号 | 場所 | 足すもの |
| --- | --- | --- |
| 3-1 | Firebase（staging のプロジェクト `nishinari-stg`）→ Authentication → 設定 → 承認済みドメイン | `staging.nishinari-izakaya.net` |
| 3-2 | Google Cloud（`nishinari-stg`）→ API とサービス → 認証情報 → Firebase が作った Web クライアント | 承認済みのリダイレクト URI に `https://staging.nishinari-izakaya.net/__/auth/handler`。承認済みの JavaScript 生成元に `workers.dev` のホストが入っていれば、`https://staging.nishinari-izakaya.net` も同じように足す |
| 3-3 | Google Cloud（Maps のプロジェクト）→ 認証情報 → ブラウザ用キー → ウェブサイトの制限 | `https://staging.nishinari-izakaya.net/*` |

Google の設定は反映に数分かかることがある。5 の 4・5 が失敗したら、5分待ってから試し直す。

### 4. カスタムドメインを付けて、時間を測る

1. Workers & Pages → `nishinari-next-staging` → Settings → **Domains & Routes** → Add → **Custom domain** に `staging.nishinari-izakaya.net` を入れて追加する。**押した時刻を T0 として控える**。
2. 一覧のそのドメインの状態が有効（証明書が Active）になった時刻を **T1** として控える（画面を数分おきに読み込み直す）。
3. スマホ（モバイル回線。Wi-Fi を切る）で `https://staging.nishinari-izakaya.net/` を開き、Access のログイン画面が出た時刻を **T2** として控える。開けなければ1分おきに試す。
4. **すぐに**、PC のシークレットウィンドウで同じ URL を開き、**Access のログイン画面が出る**ことを確かめる。アプリの画面がログインなしで出たら、すぐに Domains & Routes でカスタムドメインを外し、2 に戻る。
5. DNS → Records に、`staging` の Worker 用のレコードが自動で足されたことを見る（触らない）。

### 5. 新しいホストでの確かめ

主に iPhone の Safari で行う（スマホ優先）。2 と 3 は PC の Chrome の開発者ツールで見る。Android の Chrome があれば 4 も行う。

| 番号 | 確かめること |
| --- | --- |
| 5-1 | Access を通ると、居酒屋一覧が出る |
| 5-2 | 一覧・詳細の応答のヘッダー（開発者ツールのネットワーク）に `X-Robots-Tag: noindex, nofollow`・`Strict-Transport-Security`・`Content-Security-Policy` が付いている。一覧の HTML の `cf-cache-status` が無いか `DYNAMIC`（`HIT` でない） |
| 5-3 | 一覧・詳細・マイページ・旅程表で、コンソールに CSP の違反（「Refused to …」）が無く、要素（Elements）に Cloudflare が足した `<script>`（`rocket-loader`・`email-decode`・`beacon` など）が無い |
| 5-4 | Google ログイン（リダイレクト）が通り、マイページに自分の旅程表とお気に入りが出る。ログアウトもできる（iPhone の Safari、PC の Chrome、あれば Android の Chrome） |
| 5-5 | 地図・写真の部品・営業時間の部品が出る（ブラウザ用キーのリファラー） |
| 5-6 | 旅程表の「X で共有」のリンクの URL が `https://staging.nishinari-izakaya.net/plans/…` になっている（送らなくてよい） |
| 5-7 | `workers.dev` の staging も今までどおり開け、ログインできる |

### 6. デプロイの後もドメインが残るか

P7 の後は、ふだんのデプロイ（`wrangler deploy`）でカスタムドメインが外れないことが大事なので、ここで確かめる。`wrangler.jsonc` の staging には `routes` が無いので、Wrangler はダッシュボードで付けたものを変えない見込み（Cloudflare の文書「Configuration → Source of truth」）。

1. Actions の「Deploy staging」を main で1回動かす（中身は今と同じ）。
2. 成功したら、Domains & Routes に `staging.nishinari-izakaya.net` が残っていることと、5-1 と 5-4 をもう一度確かめる。
3. 外れていたら、記録して止まる（P7 の付け方を、`wrangler.jsonc` に `custom_domain: true` で書く形に変えるかを Claude と決める）。

### 7. 結果を Claude に伝える

T0・T1・T2 の時刻、1 で控えたこと（Rocket Loader を切ったか、オンだったもの）、2 でどちらの形にしたか、5 と 6 の合否と、失敗したときの画面の文（メールアドレスなどは `***` に置き換える）。

## 戻し方

- Domains & Routes でカスタムドメインを外す（DNS のレコードも一緒に消える）。`workers.dev` の staging はそのまま動く。
- 3 で足した Google 側の設定は、残しても害は無い（staging のプロジェクトとキーのため）。
- リハーサルの後もカスタムドメインを残すかは、結果を見て決める（おすすめは残す。staging の URL を本番に近い形で使える）。

## P7 に持ち帰ること

結果を見て、[../plan.md](../plan.md) の P7 と STATUS.md の T26 に写す。

- 付け方: 本番もダッシュボードで付ければ、トークンにゾーンの Workers Routes Write を足さなくてよい（STATUS.md の Cloudflare の準備の注は「P7 で足す」と書いている。6 の結果で決める）。
- 本番の Firebase のプロジェクト・OAuth のクライアント・Maps のブラウザ用キーにも、3 と同じ3つ（`nishinari-izakaya.net`）を、ドメインを付ける**前に**足す。
- 本番には Access が無いので、ドメインを付けた瞬間に公開になる。最終移行と secret の登録（`GEMINI_API_KEY` を含む）を先に済ませる。
- 証明書の時間（T0〜T2）から、告知を出すまでの待ち時間を決める。apex は旧サイトの HSTS（2年）があるので、証明書が出るまで過去の訪問者は開けない（plan.md の P7 の 3）。
- 1 のゾーンの設定（Rocket Loader などを切ったか）と、一覧の HTML がキャッシュされないこと（5-2）を、本番の公開の後にもう一度確かめる。

## 結果

（リハーサルの後に Claude が書く）

| 項目 | 結果 |
| --- | --- |
| T0 → T1 → T2 | 未 |
| 1（ゾーンの設定） | 未 |
| 2（Access の形） | 未 |
| 5-1〜5-7 | 未 |
| 6（デプロイの後） | 未 |
