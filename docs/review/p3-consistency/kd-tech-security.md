# P3 整合性レビュー: 技術・セキュリティ・データの整合

- 対象: コミット 43b9317（ブランチ `claude/busy-turing-qetrqu`）
- 前提: T1（P1 のレビュー）と PR #5 の9項目に、すべておすすめどおりに返事をした（flow-forward と `docs/architecture.md`、テンプレートは訳さない、analyze は CRITICAL と HIGH で止める、F2 のおすすめ、F6 の費用の上限は F6 の clarify、v0.5 の表からの4つの変更、PR で見るもの、Ratified に承認日）。
- 方法
  - 憲法（`.specify/memory/constitution.md`。以下「憲法:行」）の II・III・IV・VI と「Technology & Platform Constraints」の文を1つずつ、実物と照らした。照らしたのは `package.json`、`pnpm-workspace.yaml`、`wrangler.jsonc`、`prisma/schema.prisma`、`migrations/`（空）、`scripts/check-*.sh`・`check-prisma-versions.mjs`、`.github/workflows/*`、`scripts/deploy.sh`、`vitest.config.ts`・`test/`、`.gitignore`、`workers/app.ts`・`app/`。
  - 照らした文書: 技術検証（`docs/poc/2026-11-14-local-poc.md`）、費用の試算（`docs/poc/2026-11-14-cost-estimate.md`）、移行の道具（`scripts/migrate/README.md`・`lib/*`）、旧 DB の書き出し（`scripts/legacy-db/*`）、台帳（`data.md`・`db-survey.md`・`external.md`・`deviations.md`）、`docs/plan.md`（P0〜P2・P8・第4章・第5章）、`ROADMAP.md`、`docs/STATUS.md`、PR の本文。
  - 前のレビュー（`constitution-review.md` の R-01〜R-30、`roadmap-review.md` の M-01〜M-24）と、その「5. 対応」を読んだ。済んだものは繰り返さず、対応が足りないものだけを挙げた。
  - 重要度は、analyze と converge が憲法の MUST 違反を CRITICAL にすることを前提に付けた（`.claude/skills/speckit-analyze/SKILL.md:67`、`:177`、`speckit-converge/SKILL.md:182`）。
  - 制約
    - ブランチ `poc/local` は、この clone に無い（`git rev-parse --verify poc/local origin/poc/local` が失敗した）。fetch は禁止の git 操作にあたるので、試作のコードは読んでいない。試作の結論は、local-poc.md の記述で照らした。
    - Web は見ていない。Google・Cloudflare・SQLite・Prisma の仕様のうち記憶に頼った部分は「推測」と書いた。

## 1. 指摘の一覧

| ID | 判定 | 重要度 | 該当箇所 | 要点 |
| --- | --- | --- | --- | --- |
| KD-01 | 誤り | 高 | 憲法:51-55、check-migrations.sh:5、ROADMAP.md:76 | 親テーブルの作り直しが要るマイグレーションを、今の規則と検査では当てられない。「D-015 は F5 で制約を足す」と両立しない |
| KD-02 | 誤り | 中 | 憲法:75-77 | セキュリティヘッダーの MUST が、`/__/auth/*` の中継の「上書きしない」（技術検証 d）と食い違う |
| KD-03 | 漏れ | 中 | 憲法:69-74 | 技術検証 d の安全上の決まり（`__Host-`、ログインから5分、中継の制約）が憲法に無い |
| KD-04 | 漏れ | 中 | 憲法:82-83 | ログに出さないものに、セッション ID・Cookie・ID トークンが無い |
| KD-05 | 誤り | 中 | 憲法:92-93、ROADMAP.md:72、cost-estimate.md:94 | 期限切れの座標を「使わない」だけで「消す」が無い。「月1回」の更新は30日を超えうる |
| KD-06 | 漏れ | 中 | C-003、ROADMAP F4、plan.md:175・328 | 費用の試算の前提（部品の遅延読み込み）がどこにも無い。plan.md のリスク表と P0 が古い方式のまま |
| KD-07 | 要判断 | 中 | 憲法:92-93、dataset.ts:34-35 | 「自前のデータ」の境界（CID、店名）が決まっていない |
| KD-08 | 要修正 | 中 | 憲法:48-50・56、STATUS.md:93・109 | 取り込みの規則が、決まった実行の仕方（Nao の PC から）と量に合わない。upsert のキーも無い |
| KD-09 | 漏れ | 中 | 憲法:84-85・55 | 個人データのファイルの規則が、旧 DB の書き出しだけを対象にしている |
| KD-10 | 要修正 | 中 | 憲法:129-131・172-173、ci.yml:30-37、ROADMAP.md:62・89 | E2E と「テスト用ログインが staging・本番で使えない」検査を、CI に足す持ち主が無い |
| KD-11 | 要修正 | 低 | plan.md:254・334、data.md:18・34、db-survey.md:52 | メールアドレスを「F3 の clarify」で決めるという記述が残る（M-05 の対応の残り） |
| KD-12 | 漏れ | 低 | 憲法:52-55、deploy.sh:9 | マイグレーションの後方互換の約束が、スクリプトのコメントにしか無い |
| KD-13 | 要修正 | 低 | check-forbidden.sh:7、.gitignore:2 | 禁止の検査と .gitignore の範囲が、憲法より狭い |
| KD-14 | 要修正 | 低 | 憲法:146-147、pnpm-workspace.yaml:12-14 | 「版の正は package.json だけ」と overrides |
| KD-15 | 要修正 | 低 | scripts/migrate/README.md:86、legacy-db/export.ts:29 | 書き出しのエラーをそのまま Claude に貼る手順で、接続情報の一部が渡りうる |
| KD-16 | 正しい | ― | 憲法:69-74・144-145 | ID トークンの確認・セッションの保存・CSRF の土台は、技術検証 d と一致 |
| KD-17 | 正しい | ― | scripts/migrate/lib/dataset.ts ほか | 移行の道具は、番号の引き継ぎ・F2 のおすすめ・Google 由来の列・ログの規則に合う |
| KD-18 | 正しい | ― | package.json、schema.prisma ほか | 今のリポジトリは II・III・技術の制約にすでに反してはいない。技術の記述も package.json と一致 |
| KD-19 | 正しい | ― | vitest.config.ts、test/ | workerd 上の D1 での試験と、`batch()` の巻き戻りの試験は、今の基盤で成り立つ |

## 2. 指摘の詳細

### KD-01 誤り・高: 親テーブルの作り直しが要るマイグレーションを、今の規則と検査では当てられない

- **該当箇所**: 憲法 II の2つ目・3つ目（憲法:51-55）、`scripts/check-migrations.sh:5`、ROADMAP.md:76、`prisma/schema.prisma`（参照の動作はまだ無い）
- **根拠**
  - 決定（ROADMAP.md:76）: D-014・D-015 は F2 では制約を付けず、「F5 で決めたら、F5 のマイグレーションで制約を足す」。D-015 は旅程表名を必須にするか（deviations.md:58）。
  - SQLite（D1）では、今ある列に NOT NULL を後から付けられない。表を作り直す（新しい表を作り、行を移し、古い表を `DROP TABLE` する）しかなく、Prisma の migrate diff もこの形の SQL を出す（SQLite の仕様。この環境では migrate diff を流せないので、生成物では確かめていない）。
  - plans は izakaya_plans の親（data.md:48）。check-migrations.sh:5 は、親か子かによらず `DROP TABLE` があれば失敗させる。憲法:53-54 は「子の行が消えない形に手で直す」とするが、作り直し以外の書き方は無い。
  - D1 では外部キーの強制を止められず、`DROP TABLE` は子への参照の動作を起こす。CASCADE では子の行が消えた（local-poc.md:22）。
  - 推測（SQLite の文書の動き。D1 では未確認）
    - Prisma の既定は、必須の関係が `ON DELETE RESTRICT`、任意の関係が `SET NULL`。
    - RESTRICT はすぐに働き、遅らせられないので、作り直しが失敗する。SET NULL は子の参照を消す。
    - `NO ACTION` にして `PRAGMA defer_foreign_keys = on` の中で作り直せば、子の行と参照を残したまま作り直せる見込み。
  - 参照の動作は F2 の最初のマイグレーションで決まる。後から変えるには子の表の作り直しが要り、それも check-migrations.sh で止まる。
- **指摘**
  - F5 で D-015 を「必須」に決めると、F5 の NOT NULL のマイグレーションは、次のどれかになる。
    - CI の検査で止まる。
    - D1 で失敗する。
    - 子の行や参照を消す。
  - 憲法の「手で直す」では直す方法が無く、決定（F5 で制約を足す）と両立しない。
  - 親の表（izakayas・users・plans・tags）の列の型や NULL の可否を後から変えるときも、同じく止まる。
  - F2 の最初のマイグレーションより前に決めないと、戻せない。
- **修正案**
  - 憲法 II の2つ目（:51）の後に足す。
    > - リレーションの参照の動作は、`onDelete`・`onUpdate` とも `NoAction` を **MUST** 明示する（Prisma の既定の Restrict と SetNull、および Cascade は、表の作り直しを止めるか、子の行や参照を変える）。
  - 憲法 II の3つ目の2文目（:53-54）を次にする。
    > 生成した SQL に `DROP TABLE` があれば、`PRAGMA defer_foreign_keys = on` の中で作り直す形にし、子の行とその参照が変わらないことをローカルの D1 のテストで **MUST** 確かめてから適用する。
  - check-migrations.sh: `DROP TABLE` を含むファイルは、`PRAGMA defer_foreign_keys` と、確かめたことを示す注記（例: `-- d1-rebuild-checked: plans`）があるときだけ通す。
  - ROADMAP.md:76 の後に足す。
    > NOT NULL のように表の作り直しが要る制約は、F2 で決めた参照の動作で作り直せることを、F2 で確かめておく。確かめられなければ、F5 ではアプリの入力の検証だけで必須にする。
  - F2 の plan で、NoAction と `defer_foreign_keys` での作り直しをローカルの D1 で確かめる（技術検証 c の続き）。

### KD-02 誤り・中: セキュリティヘッダーの MUST が、中継の「上書きしない」と食い違う

- **該当箇所**: 憲法 III の5つ目（:75-77）
- **根拠**
  - plan.md:217「`/__/auth/*` の中継: … セキュリティヘッダーを上書きしない」。
  - local-poc.md:33「中継先のセキュリティヘッダーはそのまま。… React Router より前（Worker の入口）で返す」。
  - 憲法は、応答の範囲を限らずに「次のヘッダーを **MUST** 付ける」とする。
  - 今の Worker（`workers/app.ts:8-12`）はヘッダーを付けていない（F1 で作る。ROADMAP.md:15）。
- **指摘**
  - 文字どおりなら、中継の応答にも4つのヘッダーを付けることになり、試作の結論に反する。
  - F1 がヘッダーを React Router の中で付けると、中継の応答には付かない。F3 の analyze が CRITICAL を出す。
  - Worker の入口ですべての応答に付けると、中継先のヘッダーを上書きする。
- **修正案**
  - 憲法 III の5つ目を次にする。
    > - アプリが返す応答に、次のヘッダーを **MUST** 付ける（現行と同じ。external.md「ホスティングとセキュリティヘッダー」）: HSTS（2年・サブドメイン込み）、X-Frame-Options: SAMEORIGIN、X-Content-Type-Options: nosniff、Referrer-Policy: strict-origin-when-cross-origin。ただし `/__/auth/*` の中継の応答では、中継先のセキュリティヘッダーを上書きしない（技術検証 d）。中継の応答に HSTS を足すかは、F3 の plan で決める。
  - F1 の plan で「ヘッダーは Worker の入口で付け、中継だけを除く」と決め、`docs/architecture.md` に書く。

### KD-03 漏れ・中: 技術検証 d の安全上の決まりの一部が、憲法に無い

- **該当箇所**: 憲法 III の3つ目・4つ目（:69-74）
- **根拠**
  - local-poc.md:32 には次の決まりがある。
    - Cookie の名前は `__Host-session`。
    - セッションを作る口は、Origin の一致・Sec-Fetch-Site・JSON のみ・ログインから5分以内を確かめる。
  - local-poc.md:33 には、中継の決まりがある。
    - 中継先を authDomain に固定する。
    - リダイレクトはたどらず、ブラウザに返す。
    - `no-store` を付ける。
    - 中継先の Set-Cookie も、自サイトの Cookie と認証ヘッダーも渡さない。
    - 通すのは GET と HEAD だけ。
  - plan.md:217・219 も同じ。
  - 憲法:69-74 にあるのは、次だけ。
    - CSRF 対策は「Origin・Sec-Fetch-Site を土台にする」。
    - Cookie は HttpOnly・Secure・SameSite=Lax。
- **指摘**
  - `__Host-` が無いと、同じドメインの別のホスト（P6 で付ける staging のサブドメイン。plan.md:269）から Cookie を上書きされうる（一般論で、推測を含む）。
  - 「ログインから5分」は、盗まれた ID トークン（有効期限は1時間）から長いセッションを作られるのを防ぐ。
  - 中継は、利用者のブラウザの要求を Google に渡す口。決まりを外すと、Cookie が漏れたり、誰でも使える中継になったりする。
  - どれも、F3 の plan が違う形を選んでも analyze は気づけない。
- **修正案**: 憲法 III の4つ目の後に足す。
  > - セッションの Cookie の名前には `__Host-` を **MUST** 付ける。セッションを作る口は、JSON の要求だけを受け、ログインから5分以内（auth_time）の ID トークンだけを **MUST** 受け付ける（技術検証 d）。
  > - `/__/auth/*` の中継は、次をすべて **MUST** 守る（技術検証 d）: 中継先を設定の authDomain に固定する。リダイレクトをたどらない。`Cache-Control: no-store` を付ける。自サイトの Cookie と認証ヘッダーを中継先に渡さない。中継先の Set-Cookie をブラウザに渡さない。GET と HEAD だけを通す。

### KD-04 漏れ・中: ログに出さないものに、セッション ID・Cookie・ID トークンが無い

- **該当箇所**: 憲法 III の8つ目（:82-83）
- **根拠**
  - 憲法:82-83 で禁じているのは、メールアドレス・Google アカウントの ID・利用者の緯度経度だけ。
  - `wrangler.jsonc:17-19` で Workers Logs が有効。C-015（deviations.md:100）は「Workers Logs は要求の URL を記録する」とする。
  - 中継は `/__/auth/*` の要求を通す（local-poc.md:33）。
  - Firebase の ID トークンの中身には、メールアドレスと Google アカウントの ID が入る（Firebase の一般的な仕様。台帳には書かれていない）。
- **指摘**
  - セッション ID や Cookie がログに残ると、ログを読める人がなりすませる。
  - ID トークンを（検証に失敗したときなどに）ログに出すと、中身のメールアドレスと Google の ID を出したことになる。規則からは読み取りにくい。
  - 中継の URL（Google から戻るときの値）が Workers Logs に残るかは、確かめていない（推測）。Workers Logs がヘッダーまで記録するかも、確かめていない。
- **修正案**
  - 憲法 III の8つ目を次にする。
    > - アプリが出すログと Workers Logs に、メールアドレス・Google アカウントの ID・利用者の緯度経度と、セッション ID・Cookie・ID トークン（中身を含む）を出しては **MUST NOT**（緯度経度の受け渡しの方式は、C-015 のとおり F4 で決める）。
  - ROADMAP.md:62（F1 の plan で作るもの）に「Workers Logs が記録する項目（URL・ヘッダー）を確かめる」を足す。
  - F3（ROADMAP.md:89）に「`/__/auth/*` の要求の URL を、ログに残してよいかを決める」を足す。

### KD-05 誤り・中: 期限切れの座標を「使わない」だけで、「消す」が無い

- **該当箇所**: 憲法 IV の1つ目（:92-93）、ROADMAP.md:72、cost-estimate.md:94、CLAUDE.md:34
- **根拠**
  - 憲法:92-93 は「30 日以内に更新し、期限切れの座標は使っては **MUST NOT**」。
  - 「期限切れを消す」と決めている文書がある。
    - ROADMAP.md:71「C-007（座標を取り、30日で更新し、期限切れを消す）」。
    - plan.md:293「期限切れの座標は自動で消す」。
  - Google の規約は、座標を30日を超えて持つことを認めず、過ぎたら消すことを求める（記憶による推測。この作業では規約の本文を見ていない）。
  - 更新の間隔の書き方は、文書ごとに違う。
    - 費用の試算: 「店 200件 × 月1回」（cost-estimate.md:94）。
    - ROADMAP.md:72: 「30日ごとの更新」。
    - 技術検証の Cron: 毎日（local-poc.md:56 の `0 3 * * *`）。
- **指摘**
  - F2 の plan が「期限切れは画面で使わないだけで、行には残す」を選んでも、analyze は違反にしない。規約と ROADMAP の決定（消す）を守れない。
  - 「月1回」をそのまま Cron（毎月1日など）にすると、31日の月は間隔が30日を超え、座標が1日ほど期限切れになる。
- **修正案**
  - 憲法 IV の1つ目の2文目を次にする。
    > 座標は、取得から 30 日を過ぎる前に **MUST** 取り直す。取り直せずに 30 日を過ぎた座標は、使わずに **MUST** 消す（C-007）。
  - ROADMAP.md:72 の「座標の30日ごとの更新」を「座標の更新（毎日動かし、取得から決めた日数（例: 25日）を過ぎた店を取り直す）」にする。
  - cost-estimate.md:94 の「月1回」を「店ごとに月1回（全体で月 200件程度）」にする。
  - CLAUDE.md:34 に「30日を過ぎたら消す」を足す。

### KD-06 漏れ・中: 費用の試算の前提（部品の遅延読み込み）がどこにも無い

- **該当箇所**: C-003（deviations.md:89）、ROADMAP F4（:18、:96-105）、憲法 IV、plan.md:175・328
- **根拠**
  - 費用の試算の前提
    - 一覧は「12枚…スクロールした分だけ読み込むと仮定」（cost-estimate.md:72）。
    - 「遅延読み込みが無いと、一覧1回で全店（100〜200枚）」（:78）。
    - UI Kit は「要素1回の読み込みごとに1件」（:45）。
    - これらから「月 約3,400件」「写真の費用は $0」「日次上限は設けない」とした（:11-13、STATUS.md:46）。
  - 遅延読み込みは、C-003 にも ROADMAP の F4 にも憲法 IV にも無い。
  - plan.md:99 の「写真はカードごとに遅延読み込みする」は、当初の Place Photos 方式の検討の中にある（plan.md:95）。
  - plan.md には、古い方式の記述が残っている。
    - 第5章のリスク表（plan.md:328）: 「取得口の悪用 … レート制限、日次上限 …」のまま。
    - P0（plan.md:175）: 「API ごとの日次クォータ上限を設定する」のまま。
    - どちらも、STATUS.md:46「写真の日次上限（Google のクォータ）は設けない」と食い違う。
- **指摘**
  - 店は185件で、一覧は全店を1ページに出す。
  - 部品を一度に読み込むと、月 500 PV × 一覧 40% × 185件 ≒ 3.7万件になる。無料枠（1万件）を超え、月 $28 前後になる（推測。画面の外の部品も読み込まれると仮定）。
  - これで「日次上限を設けない」の前提が崩れる。それでも F4 の plan に求められるのは、SHOULD の見積もり（憲法:98-99）だけなので、遅延読み込みを落としても analyze は気づかない。
- **修正案**
  - 差分台帳 C-003 の「新しい実装」に「カードの部品は、画面に入ったときに初めて読み込む（費用の試算の前提）」を足す（ROADMAP の F4・F5 は C-003 を引いている）。
  - plan.md:328 の行を、次にする。
    > Places UI Kit の読み込みが試算（月 約3,400件）を超える | 中 | 部品の遅延読み込み、ブラウザ用キーのリファラーと API の制限、予算アラート（任意）。確認済みのボットを WAF で通すとき（P7 の前）は、件数を見直す
  - plan.md:175 を「予算アラートを設定する（任意）。日次クォータは設けない（2026-11-14 の決定）」にする。

### KD-07 要判断・中: 「自前のデータ」の境界（CID と店名）が決まっていない

- **該当箇所**: 憲法 IV の1つ目（:92-93）、`scripts/migrate/lib/dataset.ts:34-35`
- **根拠**
  - 憲法:92「無期限に保存してよいのは、place_id と自前のデータだけ」。
  - CID について
    - 移行データの店は `cid` を持つ（dataset.ts:34-35「place_id の照合に使う」）。
    - C-004 は、おすすめどおり「手入力の URL は残さない」と決まった（p1-review.md:43）。
    - C-012（最新の保存済みリストから外れた店を出さない）を公開後も見直すには、保存済みリストと D1 の店を結ぶ番号が要る。保存済みリストで手元にあるのは、URL の中の CID だけ（google-maps-url.ts:33）。
  - 店名について
    - 旧 DB とリストで店名が違えば、Nao が選ぶ（scripts/migrate/README.md:118）。
    - リストにだけある店は、リストの店名で載せる（README.md:127）。
    - T16 の Text Search は、Google の店名や住所も返しうる（cost-estimate.md:44）。
- **指摘**
  - F2 の plan が CID の列を D1 に作ると、analyze は IV の MUST 違反（CRITICAL）と読むおそれがある。CID は place_id ではない、Google の番号だから。
  - 逆に CID を持たないなら、C-012 を見直すたびに Places API で引き直すことになる。
  - 店名も、Places API の応答の値をそのまま保存すると IV に反する。しかし、どこまでが「自前」かが書かれていない。
- **修正案**（Nao の判断）
  - 憲法 IV の1つ目の後に足す。
    > - 自前のデータには、Nao が決めて入力した値（店名・紹介文・タグ）を含む。Places API の応答の値（店名・住所など）を、そのまま D1 に保存しては **MUST NOT**。
  - CID の扱いは、F2 の clarify で次のどちらかに決める。おすすめは A。
    - A: CID は D1 に入れない。突き合わせ（`.migration/` の表）にだけ使い、D1 には place_id を入れる。
    - B: 旧 DB の手入力の URL から取り出した、自前のデータとして D1 に持つ。そのときは IV に「旧 DB の手入力の値から取り出した CID を含む」と書く。

### KD-08 要修正・中: 取り込みの規則が、決まった実行の仕方と量に合わない。upsert のキーも無い

- **該当箇所**: 憲法 II の1つ目・4つ目（:48-50、:56）
- **根拠**
  - 憲法の規則
    - 憲法:48-50: 取り込みなど原子性が要る処理は、`env.DB.batch([...])` か1本の SQL で **MUST** 書く。
    - 憲法:56: 取り込みは upsert で **MUST** 行う。
  - 決まった実行の仕方と量
    - 移行データは Nao の PC にだけある。D1 への取り込みも、Nao の PC から staging の D1 に書く（scripts/migrate/README.md:19、STATUS.md:93 の T23、:109「やり方は F2 の plan で決める」）。
    - db-survey.md:101 は「数回の `batch()` で収まる」と見込む。全体では原子的でない。
    - リストにだけある店には、旧番号の続きから番号を振る（README.md:127）。
  - PC から書く方法
    - `env.DB` は Worker の中の束縛なので、PC からは `wrangler d1 execute --file` か Cloudflare の API になる。
    - 推測: wrangler の「リモートの束縛」を使えば、PC の Node から `batch()` を呼べる見込み。
- **指摘**
  1. PC から `wrangler d1 execute --file` で流す形を F2 の plan が選ぶと、`batch()` でも1本の SQL でもないので CRITICAL になる（この方法の原子性は確かめていない）。
  2. 「数回の `batch()`」だと、途中で止まったときに一部だけが入った状態が残る。憲法は「やり直して揃える」ことを求めていない。
  3. 新しい店の番号を取り込みのたびに振ると、リハーサルと最終移行（P7）の間で突き合わせ表が変わったときに、同じ番号に別の店が upsert で上書きされうる（推測）。旧番号を引き継ぐ表と違い、新しい店には行を決めるキーが無い。
  4. 取り込みの道具は Node で動くので、`@cloudflare/vitest-plugin`（workerd）での試験（憲法:122-124 の SHOULD）から外れる。
- **修正案**
  - 憲法 II の4つ目を次にする。
    > - データの取り込みは upsert で **MUST** 行い、同じ入力で何度流しても同じ結果になるようにする。行を決めるキーは、旧 DB の行は旧番号、新しく載せる店は place_id とし、新しい番号は place_id がまだ D1 に無いときだけ振る。1回の書き込みは `batch()` か1本の SQL で原子的に行い、途中で止まったら同じ取り込みを流し直して揃える。全件を消して入れ直しては **MUST NOT**。
  - ROADMAP.md:78（F2 の「plan で決める」）に足す。
    > 取り込みの実行の仕方（PC からリモートの D1 の束縛で `batch()` を使うか、ほかの方法か）と、その原子性の確かめ方。Node で試験するなら、Complexity Tracking に理由を書く。
  - F2 で、生成した SQL の主キーに `AUTOINCREMENT` が付くことをテストで確かめる。消した番号を再利用しないため（dataset.ts:5、db-survey.md:99）。

### KD-09 漏れ・中: 個人データのファイルの規則が、旧 DB の書き出しだけを対象にしている

- **該当箇所**: 憲法 III の9つ目（:84-85）、II の3つ目（:55）
- **根拠**
  - 憲法:55 は「本番の複製で適用を **SHOULD** 試す」。
  - ほかにも、D1 の中身を扱う手順がある。
    - P6: 本番と同じ手順で D1 へ取り込む（plan.md:268）。
    - P7: 戻し方に D1 の Time Travel を使う（plan.md:287）。
  - 移行データ `dataset.json` はメールアドレスを含む（scripts/migrate/README.md:12、:73）。
  - 書き出し先の規則が、道具と憲法で違う。
    - 道具の README: 「`.migration/` またはリポジトリの外」に置く（README.md:16）。
    - `output-path.ts:13-36`: git が無視する場所なら、どこでも通す。
- **指摘**
  - 本番や staging の D1 を書き出したファイル（本番の複製を作るときなど）は、Google アカウントの ID を含む。F2 で入れると決めればメールアドレスも含む。それなのに「`.migration/` にだけ置く・使い終わったら消す」の対象にならない。憲法自身の SHOULD（本番の複製）が、規則の外の個人データのファイルを生む。
  - 「`.migration/` の下にだけ」は、道具と README の「リポジトリの外でもよい」と食い違う。この部分には MUST の印も無いので、規範かどうかも曖昧。
- **修正案**: 憲法 III の9つ目を次にする。
  > - 旧 DB と、staging・本番の D1 から書き出したファイル、およびそれから作ったファイル（移行データなど。メールアドレスや Google アカウントの ID を含む）は、git が無視する `.migration/` の下かリポジトリの外にだけ置き、使い終わったら消す。コミットしても、行の値をログに出しても **MUST NOT**。

### KD-10 要修正・中: E2E と環境ごとのビルドの検査を、CI に足す持ち主が無い

- **該当箇所**: 憲法:129-131・172-173、`.github/workflows/ci.yml:30-37`、ROADMAP.md:62・89・139
- **根拠**
  - 憲法の求め
    - 関門2: 「CI で…テスト（E2E を含む）…が通った」（憲法:172-173）。
    - 憲法:129-131: テスト用ログインなどが「staging と本番のビルドで使えないことを **MUST** テストする」。
  - 今の CI と道具
    - CI（ci.yml:30-37）が流すのは `pnpm test`（Vitest だけ）と `pnpm build`（最上位の、ローカル用の設定）だけ。Playwright も、`CLOUDFLARE_ENV=staging`・`production` でのビルドも無い。
    - staging・本番のビルドは deploy.sh:44 で作られ、検査なしでそのまま当てられる。
    - `@playwright/test` は入っているが、設定のファイルは無い（package.json:34）。
    - この作業環境では Playwright のブラウザを取れない。使えるのは `/usr/bin/google-chrome` だけ（constitution-review.md:17・76）。
  - ROADMAP の割り当て
    - F1 の plan に「テストの基盤（Playwright を含む）」を入れている。
    - 一方で「CI/CD の作り直しは T19」とする（ROADMAP.md:62・139）。
- **指摘**
  - F1 が「CI は T19 の仕事」と読むと、E2E が CI で流れず、関門2を越えられない。
  - F3 の「使えないことのテスト」は、staging・本番の設定で作った成果物を調べないと確かめられない（最上位の設定で動く Vitest や E2E では確かめられない）。今の CI と deploy.sh には、それを調べる場所が無い。
- **修正案**
  - ROADMAP.md:62 の最後の文を次にする。
    > CI/CD の設計しなおしは T19（Issue #4）で扱う。ただし、関門2のために機能が要る CI の段（F1 の E2E（Chromium）、F3 のビルドの検査）は、その機能で `ci.yml` に足す。
  - ROADMAP.md:89 の括弧の中を、次にする。
    > staging と本番で使えないことの確かめ方: `CLOUDFLARE_ENV=staging`・`production` で作ったビルドに、テスト用ログインの口と鍵が無いことを確かめる段を、`ci.yml` か `scripts/deploy.sh` のビルドの直後に足す。憲法 VI
  - F1 の plan で、次を決める。
    - E2E のブラウザ: CI と手元は Chromium。この作業環境では `/usr/bin/google-chrome`。
    - E2E のファイルの置き場: Vitest が拾わない場所（例: `e2e/`。vitest.config.ts:15 は `test/**/*.test.ts` を拾う）。
  - 推測: `__Host-` 付きで Secure の Cookie は、http://localhost でも Chromium なら使えるが、WebKit では使えないおそれがある。

### KD-11 要修正・低: メールアドレスを「F3 の clarify」で決めるという記述が残る

- **該当箇所**: plan.md:254・334、data.md:18・34、db-survey.md:52
- **根拠**
  - 決定は「F2 の clarify」（ROADMAP.md:74、plan.md:316、STATUS.md:140）。
  - roadmap-review.md:542 は「plan.md 第4章も合わせた」とする。しかし、次は「F3」のまま。
    - plan.md:254（P3 のスキーマの方針）
    - data.md:34「要確認（F3）」
    - db-survey.md:52「引き続き F3 の clarify で決める」
  - F2 の台帳の項目には data.md と db-survey.md が入る（ROADMAP.md:70）。そのため、F2 の spec の対応表が「F3」と書いた台帳を引くことになる。
  - ほかの食い違い
    - data.md:18 の url は「引き継ぐかは要確認（C-004）」のまま。T1 の返事で「残さない」と決まった。
    - plan.md:334 は旧ユーザーの紐付けを「E2E テストで保証する」とする。ROADMAP.md:92 は「結合テストで確かめる」。
- **修正案**
  - plan.md:254 →「メールアドレスを D1 に入れるか、いつまで持つかは、F2 の clarify で決める（ROADMAP F2）」
  - data.md:34 →「…要確認（F2 の clarify。ROADMAP F2）」
  - db-survey.md:52 →「…F2 の clarify で決める（P3 で前倒し）」
  - data.md:18 → T1 の返事を差分台帳に反映するときに、「D1 には移さない（C-004）。CID は突き合わせにだけ使う」にする（KD-07 で A を選んだ場合）。
  - plan.md:334 →「…結合テストで保証する（ROADMAP F3）」

### KD-12 漏れ・低: マイグレーションの後方互換の約束が、スクリプトのコメントにしか無い

- **該当箇所**: 憲法 II の3つ目（:52-55）
- **根拠**
  - deploy.sh:9「D1 のマイグレーションを適用する（後方互換のものだけを置く約束。コードより先に当てる）」。
  - 手順の順番は、deploy.sh:44（ビルド）→ :47（マイグレーション）→ :50（Worker のデプロイ）。
- **指摘**
  - 列の削除や名前の変更を含むマイグレーションを当てると、新しいコードを出すまでの間、動いている古いコードが壊れる。デプロイが失敗したときも同じ。
  - この約束はスクリプトのコメントにしか無く、analyze も機能の PR のレビューも拾えない。
- **修正案**: 憲法 II の3つ目の後に足す。
  > - マイグレーションは、1つ前の版のコードでも動く形（表や列の追加など）に **SHOULD** する。列や表を消す・名前を変えるときは、それを使わないコードを先に出し、次の PR で消す（`scripts/deploy.sh` はマイグレーションをコードより先に当てる）。

### KD-13 要修正・低: 禁止の検査と .gitignore の範囲が、憲法より狭い

- **該当箇所**: `scripts/check-forbidden.sh:7`、`.gitignore:2`
- **根拠**
  - check-forbidden.sh:7 が見るのは `app` と `workers` だけ。取り込みの道具は `scripts/` に置く（scripts/migrate/README.md:14 の5段階目）。
  - 正規表現 `\$transaction\s*\(` は、型を付けた `$transaction<…>(` を見逃す。
  - .gitignore:2 が無視するのは `.env` だけで、Vite が読む `.env.local`・`.env.production` などを無視しない。憲法:78-81 は、手元の秘密を git が無視するファイルに置くとする。
- **修正案**
  - check-forbidden.sh:7 を `grep -rn --include='*.ts' --include='*.tsx' --include='*.mjs' -E '\$transaction\s*[<(]' app workers scripts test` にする（`app/generated/` の除外は残す）。
  - .gitignore の `.env` の次の行に `.env.*` を足す（後ろの `!.env.example` は効いたまま）。

### KD-14 要修正・低: 「版の正は package.json だけ」と overrides

- **該当箇所**: 憲法:146-147、`pnpm-workspace.yaml:12-14`
- **根拠**: pnpm-workspace.yaml:12-14 は、ws と effect の版を置き換えている。外す時期は STATUS.md:78-79（T5・T6）にある。
- **指摘**: 依存の依存の版は、pnpm-workspace.yaml でも決めている。文字どおりに読むと、overrides が「版の正」の外になる。
- **修正案**: 憲法の Technology の3つ目を次にする。
  > - 直接の依存の版は、`package.json` で `^` を付けずに **MUST** 固定する。版の正は `package.json` で、依存の依存を置き換えるときだけ、`pnpm-workspace.yaml` の `overrides` に理由と外す条件を書く。plan.md と CLAUDE.md の版は目安。

### KD-15 要修正・低: 書き出しのエラーをそのまま Claude に貼る手順

- **該当箇所**: `scripts/migrate/README.md:86`、`scripts/legacy-db/export.ts:29`
- **根拠**
  - export.ts:29 は、接続の失敗の文言（`error.message`）をそのまま出す。
  - PostgreSQL の認証の失敗の文言には DB のユーザー名が、名前の解決の失敗の文言にはホスト名が入る（一般的な動き。推測を含む）。
  - README.md:86 は「画面の内容をそのまま Claude に貼る（接続文字列は画面に出ないので、貼ってよい）」とする。
  - Actions 側は、同じ理由でホスト名などを伏せている（legacy-db-survey.yml:13-14・36-52）。
  - 憲法:78-81 は、旧 DB の接続情報を秘密情報とする。
- **指摘**: この手順は P7 の最終移行でもう一度使う。そのときに、接続情報の一部がチャットに渡りうる。
- **修正案**: 次のどちらかにする。
  - README.md:86 を「画面の内容を貼る前に、ホスト名とユーザー名に当たる部分を `***` に置き換える」にする。
  - export.ts の失敗の表示で、接続文字列のホスト名・ユーザー名・DB 名を伏せる。

### KD-16 正しい: ID トークンの確認・セッションの保存・CSRF の土台は、技術検証 d と一致

- 憲法:69-74 と local-poc.md:29・32 で、次が一致する。
  - トークンで確かめる項目: alg（RS256 のみ）・kid・aud・iss・exp・iat・sub・auth_time・`sign_in_provider`。
  - 未来の iat・auth_time を拒む。
  - D1 にはセッション ID のハッシュだけを保存する。
  - Cookie は HttpOnly・Secure・SameSite=Lax。
  - CSRF 対策は、Origin と Sec-Fetch-Site を土台にする。
- Firebase を Spark プランのまま使うこと（憲法:144-145）も、plan.md:30 と一致する。
- 足りないもの（`__Host-`、5分、中継）は KD-03 に書いた。

### KD-17 正しい: 移行の道具は、番号の引き継ぎ・F2 のおすすめ・Google の規約・ログの規則に合う

- **番号（憲法:29）**
  - 店・タグ・旅程表・ユーザーの旧番号を引き継ぐ（dataset.ts:109・120・134・167-175）。お気に入りと旅程表の店も引き継ぐ（:202-209・:227）。
  - 新しい番号は、旧番号の最大値とシーケンスの値の大きい方の続きから振る（:230-232）。
- **F2 のおすすめ**
  - 旅程表名が空のもの（D-015）と、同じ店を同じ旅程表に重ねたもの（D-014）は、値を変えずに移し、警告だけを出す（:166、:196-198）。
  - メールアドレスは移行データに入る（:22）。D1 に入れるかは、取り込みの側で決められる。
- **Google の規約（IV）**: Google 由来の列は書き出さない（export.sql:6-7、README.md:95）。
- **個人データ（III）**
  - レポートに出すのは番号と件数だけで、名前・メールアドレス・Google の ID は出さない（dataset.ts:13・262-290）。
  - 個人データの出力先は、git が無視する場所に限る（output-path.ts、build-dataset.ts:22）。
  - 旧 DB には、読み取り専用のトランザクションで接続する（export.sql:11）。

### KD-18 正しい: 今のリポジトリは、II・III・技術の制約にすでに反してはいない

- **II（D1 でのデータの完全性）**
  - `$transaction`・`onDelete`・`DROP TABLE` は無い。`migrations/` は空。
  - `schema.prisma` は `prisma-client` で、`runtime = "cloudflare"`（schema.prisma:1-5）。
- **版と技術の記述**
  - 依存の版は、すべて `^` なしで固定している（package.json:21-49）。
  - 憲法:137-140 の構成の記述は、package.json と食い違わない（React Router 8.5.3、React 19.3.1、Vite 8.4.1、`@cloudflare/vite-plugin` 1.72.0、Prisma 7.10.1 と adapter-d1、Tailwind 4.3.5、jose 6.2.19、Vitest 5.1.2 と `@cloudflare/vitest-plugin` 1.10.2、Playwright 1.65.2）。
  - firebase と shadcn/ui はまだ入っていない（F1・F3 で足す）。
  - Prisma の3つの版の一致は、CI で確かめている（check-prisma-versions.mjs、ci.yml:31）。
- **III（秘密情報）**
  - `VITE_` の変数は無い。
  - Cloudflare のトークンは、environment の secret に置いている（deploy-staging.yml:39-42、deploy-production.yml:51-54）。
  - 旧 DB の接続文字列は、environment `legacy-db` の secret に置いている（legacy-db-survey.yml:5-9）。
  - `wrangler.jsonc` の最上位は、ローカル専用の名前（:13）。
- **雛形について**: 雛形はセキュリティヘッダーを付けず（workers/app.ts:8-12）、`<html lang="ja">` で固定している（app/root.tsx:28）。どちらも F1 の範囲（ROADMAP.md:15）なので、F1 の spec と tasks で作れば足りる。

### KD-19 正しい: workerd 上の D1 での試験は、今の基盤で成り立つ

- vitest.config.ts は `cloudflareTest` に `wrangler.jsonc` を渡し、マイグレーションを当ててから試験する（vitest.config.ts:1-16、test/apply-migrations.ts）。
- 技術検証では、Prisma の WASM の読み込みも、`batch()` の巻き戻りの試験もできた（local-poc.md:17・41）。
- 持ち主の確認の試験（憲法:125）も、D1 にセッションを作れば Vitest で書ける。
- 試験ごとに表を空にする必要がある（local-poc.md:42）。これは F1 の plan の、試験の基盤に入れる。

## 3. 総評と、最優先の3つ

**総評**

- 技術の記述・版・秘密情報の置き場・移行の道具の番号と個人データの扱いは、実物と合っている。今のリポジトリが、すでに憲法に反しているところは無い。
- ただし、次の3つが、実物や決定と合っていない。どれも F1〜F3 の analyze か関門で引っかかる。
  - **D1 の外部キーの性質**: 表の作り直し（KD-01）と、取り込みの実行の仕方（KD-08）。
  - **技術検証 d の細部**: 中継のヘッダー（KD-02）と、中継・Cookie の決まり（KD-03）。
  - **CI の持ち主**: E2E と、staging・本番のビルドの検査（KD-10）。
- Google の規約のまわりでは、次の3つが規約か費用の前提より弱いか、書かれていない。
  - 座標の削除（KD-05）
  - 遅延読み込み（KD-06）
  - 自前のデータの境界（KD-07）

**最優先の3つ**

1. **KD-01**: 参照の動作（NoAction）と、親テーブルの作り直しの手順を、F2 の最初のマイグレーションの前に憲法と check-migrations.sh に入れる。後からは直せず、「D-015 は F5 で制約を足す」とも両立しないため。
2. **KD-10**: E2E（F1）と、staging・本番のビルドの検査（F3）を、その機能で CI に足すと ROADMAP に書く。T19 と取り合うと、F1 から関門2を越えられないため。
3. **KD-08**: 取り込みの規則を、決まった実行の仕方（Nao の PC から）と冪等性・キーに合わせて書き直す。F2 の plan が自然に選ぶ方法が、そのままだと CRITICAL になるため。
