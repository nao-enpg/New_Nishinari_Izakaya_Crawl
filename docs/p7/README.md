# P7 本番公開の記録

工程の決まりは [../plan.md](../plan.md) 第3章の「P7 本番公開」。手順は [launch.md](launch.md)、キーが漏れたときの手順は [key-leak.md](key-leak.md)。

**P7 を終える条件**（plan.md 第2章）: スモークテスト OK。

**2026-12-26 02:16 に公開した。** スモークテストは全部合格（下の「結果」）。残りは下の「公開の後に残っていること」。

## やること

| 番号 | やること | 誰 | 状態 |
| --- | --- | --- | --- |
| A-1 | Google 側の本番の準備（Firebase のプロジェクト、OAuth、Maps のキーと Map ID、Gemini のキー、GA の設定） | Nao | 済み（2026-12-26。下の「A-1 の進み具合」） |
| A-2 | `wrangler.jsonc` の production に Firebase の設定と Map ID を足す PR | Claude（値は Nao） | 済み（2026-12-25） |
| A-3 | キーが漏れたときの手順を確かめる | Nao | 未 |
| A-4 | 回数の制限とセキュリティの設定を確かめる | Nao | 済み（2026-12-26。下の「A-4 の結果」） |
| B | 1日目: 本番の Worker を出し、secret を入れ、本番の D1 に取り込む（公開しない） | Nao・Claude | 済み（2026-12-26） |
| C | 2日目: 座標がそろったのを見て、ドメインを付け、スモークテスト | Nao → Claude | 済み（2026-12-26。日は分けずに続けて行った。C-4 の `www` のレコードだけ未） |

### A-1 の進み具合（2026-12-26）

| 番号 | 状態 |
| --- | --- |
| A-1-1 本番用の Firebase のプロジェクト | 済み（`nishinari-prod`。Google ログインだけが有効で、Identity Platform にはアップグレードしていない） |
| A-1-2 承認済みドメイン | 済み（`nishinari-izakaya.net` を足した） |
| A-1-3 OAuth のリダイレクト URI と JavaScript 生成元 | 済み（Nao が画面で設定した） |
| A-1-4 Firebase の API キーの制限 | 済み（ウェブサイトは `https://nishinari-izakaya.net/*` だけ、API は staging のキーと同じ） |
| A-1-5 同意画面を「本番」にする | 済み（Nao が画面で設定した） |
| A-1-6 Maps のキー | 済み（`nishinari-prod-browser` と `nishinari-prod-server`。API の制限は staging のキーと同じ） |
| A-1-7 Map ID | 済み |
| A-1-8 Gemini のキー | 済み（`nishinari-prod-gemini`。Maps のプロジェクトに作り、API の制限は Gemini だけ） |
| A-1-9 GA の設定 | 済み（Nao が画面で設定した。公開されている gtag.js にも、ページの変更の設定が出ていない） |

A-1-2・A-1-4・A-1-6 は、Nao の了承のもとで Claude Code が Nao の PC から gcloud などで設定し、読み返して確かめた。キーの値はどこにも出していない。

### A-4 の結果（2026-12-26）

| 番号 | 結果 |
| --- | --- |
| A-4-1 レート制限のルール | 付けた（Requests は `20` のまま）。staging でわざと連打すると `429` で止まり、待つと戻った |
| A-4-2-1 staging の Preview URLs | 合格（オンだが、試した2つとも Access のログインに移った） |
| A-4-2-2 WAF の管理ルール | 合格（オン） |
| A-4-2-3 Browser Integrity Check | 合格（オン） |
| A-4-2-4 Security Insights | 9件。下のテーブルのとおり |

Security Insights の見出しと対応:

| 見出し | 対応 |
| --- | --- |
| Users without MFA | Cloudflare のアカウントに2段階認証を付けた |
| Domains supporting older TLS version | 最低の TLS の版を 1.2 に上げた。`www` と `staging` で 1.0 と 1.1 が断られるのを外から確かめた |
| Domain without email is not protected from spoofing | 後でよい。メールを使わないドメインなので、SPF（`v=spf1 -all`）・DMARC（`p=reject`）・空の DKIM の TXT を足すのがおすすめ |
| Domains without HSTS（apex と `www`） | 何もしない。新しいサイトが `includeSubDomains` 付きで付ける（`workers/security-headers.ts`）。Cloudflare 側ではオンにしない（二重になる） |
| Bot Fight Mode not enabled | 入れない。WAF のルールで除外を作れず、ふだんの利用を止めるおそれがある。公開の後に見直す |
| Review unwanted AI crawlers with AI Labyrinth | 入れない（ページにリンクが足される） |
| No Turnstile enabled | 入れない（書き込みにはログインが要る） |
| Security.txt not configured | 任意。公開の後に考える |

## 決めたこと

- 2026-12-20: 移行は旧 DB（Koyeb）を使わず、staging に入れたのと同じ手元のファイルで取り込む（Nao。[../p6/migration-rehearsal.md](../p6/migration-rehearsal.md)）。
- 2026-12-20: ドメインはダッシュボード（Worker の Domains タブ）で付け、API トークンの権限は広げない（P6-3 の結果）。
- 2026-12-26: 1日目と2日目を分けず、座標がそろう前に公開した（Nao）。座標の無い店が地図と「近い10件」に出ないのは数十分だけで、その間に見る人はほとんどいないため。
- 2026-12-26: WAF の国の制限に、確認済みのロボット（検索エンジン、SNS のプレビュー）を通す例外を足した（Nao。差分台帳 C-017）。
- 2026-12-26: Places UI Kit の Query Requests per day を、公開の直後だけ 645 から 2,000 に上げた（Nao。1週間後に件数を見て見直す）。

## 結果

### B 本番の準備（2026-12-26）

| 番号 | 結果 |
| --- | --- |
| B-1・B-3 デプロイ用のトークン | Workers Admin に上げ、デプロイの後に Editor に戻した |
| B-2 デプロイ | 成功（main の `e0cf54e`、run 51813182573）。CI は全部合格。マイグレーション `0001`〜`0008` が当たり、参照の壊れなし |
| B-4 secret | 4つ入れた |
| B-5 取り込み | 失敗の練習は期待どおり（件数は当てる前と同じ）。取り込みは「すべて一致」。店 226・非表示 26・place_id の未定 24・タグ 31・ユーザー 18・旅程表 6・お気に入り 26。参照の違反 0、問題のある店 0、DB の印 `migration` |
| B-6 座標 | 取り込みの直後は、座標の無い店が 202。毎時の Cron では約 21 時間かかるので、画面で毎分の Cron（`* * * * *`）を一時的に足して早めた。数分後に 182 に減ったのを確かめた |

### C 公開（2026-12-26）

| 番号 | 結果 |
| --- | --- |
| C-1 付ける前の確かめ | 合格（国の制限・レート制限は有効、Cache Rules は無し、Page Rules は `www` の 301 だけ） |
| C-2 ドメイン | T0 は 02:16。02:16:41 に、外から新しいサイトが 200 を返すのを確かめた（1分以内） |
| C-3 スモークテスト | 全部合格（実機とパソコンは Nao、応答のヘッダー・キャッシュ・`www` の転送・旧 URL は Claude が外から） |
| C-4 `www` のレコード | 未 |

公開のときに見つけて直したもの: **Always Use HTTPS がオフ**で、画像などの静的なファイルが `http://` のまま開けた（ページはアプリが転送する）。オンにして、301 で移るのを確かめた。

### 公開の後に残っていること

- 座標の無い店が 0 になったら、毎分の Cron を消す（`23 * * * *` は残す）。
- C-4（`www` のレコードを、旧サイトを指さない形に替える）。
- A-3（キーが漏れたときの手順を Nao が読んで確かめる）。
- D1 の取り込み用のトークンを消す（期限は 2027-01-02）。`.migration/` の片付けは [launch.md](launch.md) の E。
- 1週間後: Places UI Kit の件数と上限、レート制限の Events、Gemini と Workers・D1 の使用量を見る。
