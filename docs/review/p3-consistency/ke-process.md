# P3 整合性レビュー: 工程と外部の準備

- 対象: コミット 43b9317（ブランチ `claude/busy-turing-qetrqu`）
- 前提: T1 と PR #5 の9項目がすべておすすめどおりに決まり、承認日を入れて PR #5 をマージした後の状態として読む
- 方法
  - plan.md 第2章・第3章（P0〜P8）、STATUS.md の T1〜T24、ROADMAP.md の「進める順番」「外部の準備」を突き合わせた。T 番号どうしの前提を、矢印でつないで循環と抜けを調べた。
  - CLAUDE.md「デプロイ」「この作業環境での注意」を、`.github/workflows/*.yml`・`scripts/deploy.sh`・`scripts/check-migrations.sh`・`package.json`・`wrangler.jsonc` に当てた。
  - 試作のブランチ `poc/local` と `poc/ui` の中身（`migrations/`・ワークフロー・`wrangler.jsonc`・`package.json`）を `gh api` の GET で読んだ。Actions の実行の履歴も GET で読んだ。
  - 憲法の関門と手順（constitution.md:151-187）を、各機能の「マージの後に staging で確かめる」と、関門2（CI に E2E を含む）に当てた。
  - レビュー記録2つの「5. 対応」と、PR の本文（9項目）を読んだ。そのうえで、シナリオの後にも残る食い違いだけを挙げた。
  - 何も実行していない（テスト・ビルド・git の操作なし）。

## 1. 指摘の一覧

| ID | 判定 | 重要度 | 該当箇所 | 要点 |
| --- | --- | --- | --- | --- |
| KE-01 | 誤り | 高 | STATUS.md:91-92、106、108、ROADMAP.md:45、47 | F3・F5 の plan の前提の T12・T14 は、`poc/local` を staging に出す前提になっている。だが、このブランチはデプロイの決まりと両立しない。しかも実機を触るのは Nao |
| KE-02 | 漏れ | 高 | ci.yml:30-37、package.json:5-20、ROADMAP.md:62、STATUS.md:128 | CI に E2E が無い。F1 で足すのか T19 なのかが読めない。T19 と読むと、F1 は関門2を満たせない |
| KE-03 | 誤り | 高 | STATUS.md:10-13、56、69-71、127、138-144、ROADMAP.md:73、127、plan.md:7、254、316 ほか | マージの後も「承認待ち」「案」が残り、再開の入口が誤る。plan.md:254 はメールアドレスを F3 で決めるとしていて、決定5と矛盾する |
| KE-04 | 誤り | 中 | STATUS.md:93-94、109、113-119、ROADMAP.md:44 | P2 の残り（T15〜T17）と T23・T24 の「誰」と「前提」が ROADMAP と食い違う。テイクアウトが作れないと P2 が終わらない |
| KE-05 | 要修正 | 中 | ROADMAP.md:79、plan.md:129、231、244、STATUS.md:11 | T15 で店が増減すると、「件数が旧 DB の調査と一致」で完了を判定できない。変更4が plan.md の工程表に入っていない |
| KE-06 | 漏れ | 中 | plan.md:153-156、263、constitution.md:170-177、183-184、ROADMAP.md:11 | 次の4つが決まっていない。flow-forward と両立する記録の置き場も無い。①CI を誰が動かすか ②マージの後に誰が staging に出すか ③確認の結果をどこに書くか ④失敗したらどうするか |
| KE-07 | 漏れ | 中 | STATUS.md:89、105、plan.md:172-181 | T11 の手順に、T12 のリダイレクト方式に要る設定が無い。前提も「―」で誤り。plan.md P0 と中身が食い違う（日次クォータ） |
| KE-08 | 漏れ | 中 | STATUS.md:91、107、110、CLAUDE.md:72 | T13（Places API）を、どこで、どのキーで、誰の目で行うかが無い |
| KE-09 | 要判断 | 中 | ROADMAP.md:76、check-migrations.sh:5-7、data.md:42、48 | 「D-015 を F5 のマイグレーションで制約にする」には親の表の作り直しが要り、今の検査で止まる |
| KE-10 | 要判断 | 低 | ROADMAP.md:78、CLAUDE.md:71、ci.yml:31-37 | マイグレーションの SQL を作る場所は、F3・F5 にも効く。schema と SQL の食い違いを CI で検査していない |
| KE-11 | 要修正 | 低 | ROADMAP.md:43、64 | F1 のマージの後に staging で GA4 を確かめる、としている。一方で「staging は GA に送らない」案もあり、両立しない |
| KE-12 | 漏れ | 低 | STATUS.md:78、86、103、plan.md:190 | T8・T5 のような機能でない変更を、F1 の作業中にどう main に入れるかが無い |
| KE-13 | 要判断 | 低 | STATUS.md:129、Issue #2 | T20（新リポジトリへの引っ越し）の時期が工程のどこか分からない。引っ越すと T9 などをやり直す |
| KE-14 | 漏れ | 低 | STATUS.md:93-94、ROADMAP.md:137、plan.md:181、277 | P7 の最終移行に要る本番用の準備に、T 番号が無い |
| KE-15 | 要修正 | 低 | plan.md:307、310、343-348、scripts/migrate/README.md:126、p1-review.md:49、STATUS.md:81-94 | Nao の作業と決める時期が複数の文書に散らばり、古い記述が残っている |
| KE-16 | 漏れ | 低 | pr-body.md:38、constitution.md:174 | 決定8の「主な画面の撮影」を、誰がどう作ってどこに置くかが無い |
| KE-17 | 正しい | ― | ROADMAP.md:30-48、ci.yml:7-9、deploy-*.yml、deploy.sh:28-47 | 機能の順番と T の前提に循環が無い。デプロイの決まりと「マージの後に staging で確かめる」は両立する |

件数: 高 3・中 6・低 7（ほかに「正しい」1）

## 2. 指摘の詳細

### KE-01 誤り・高: T12・T14 を staging で行う道が無い

- **該当箇所**: STATUS.md:91-92（T12・T14 の行）、106（T12 の手順）、108（T14 の手順）、ROADMAP.md:45、47
- **根拠**
  - F3 の plan は T12 を、F5 の plan は T14 を待つ（ROADMAP.md:45、47）。T12 は「`/poc/auth`（ブランチ `poc/local`）で」行う（STATUS.md:106）。
  - `poc/local` には `migrations/0001_init.sql` と `0002_sessions.sql` がある（`gh api …/contents/migrations?ref=poc/local`）。マイグレーションを含むブランチは、main に入れてから staging に出す決まりがある（CLAUDE.md:64、deploy-staging.yml:4-6）。一方で、試作のブランチは本線に入れない（STATUS.md:148）。この2つは両立しない。
  - 試作のマイグレーションが staging の D1 に当たると、元に戻せない（deploy-staging.yml:5）。F2 の最初のマイグレーション（`--from-empty`。constitution.md:52-53）と表がぶつかる。wrangler は適用済みのマイグレーションをファイル名で覚えるので、名前が重なると F2 の SQL が飛ばされるおそれもある（推測）。
  - `poc/local` のワークフローは古い `ci.yml` だけで、`deploy-staging.yml` が無い。GitHub は、選んだブランチにあるワークフローの定義を使う。なので、Actions の「Deploy staging」で `poc/local` は出せない見込み（GitHub の仕様による。この repo では試していない）。
  - `poc/local` の `wrangler.jsonc` は、最上位の name が `nishinari-next` で、本番と同じ名前になっている（CLAUDE.md:67 に反する）。Node 22・pnpm 10.28・wrangler 4.162.0 のままでもある。
  - 「誰」の欄は Claude になっている。だが T12 は iPhone の Safari と Android の Chrome で、T14 は実機のタッチ操作で行う（STATUS.md:106、108）。Claude は実機を触れない。PC での作業も、Nao が実行して画面を貼る形になっている（STATUS.md:157）。
  - T14 には「staging での CPU 時間（SSR＋Prisma）」も入っている。これには D1 の表とデータが要る。F5 の plan に要るのは、ドラッグ＆ドロップのライブラリの選定だけ（ROADMAP.md:117）。staging での実測は、憲法ではマージの後に行うもの（constitution.md:175-177）。
- **指摘**: T12・T14 は F3・F5 の plan の前提なのに、試作を staging に出す手順が無い。今のデプロイの決まりとも両立しない。このままだと F3 の plan で止まる。実機を触るのは Nao なのに、表では Claude の作業に見える。
- **修正案**
  - STATUS.md:106 を次に替える。
    > **T12**: Claude が main から `poc/staging` ブランチを切る。そこに、`/poc/auth`（D1 を使わない形。セッションは作らず、ID トークンの検証の結果を画面に出すだけ）と、ドラッグ＆ドロップの試作のページだけを移す。`migrations/` は足さない。`poc/local` は staging に出さない。Nao が Actions の「Deploy staging」でこのブランチを出す。そのあと iPhone の Safari と Android の Chrome で、リダイレクト方式とポップアップ方式を試す。確かめる点は Claude が書き、Nao が結果の画面を貼る。
  - STATUS.md:91-92 の「誰」を、T12・T14 とも「Nao（実機）→ Claude（手順と判定）」にする。
  - T14 を2つに分ける。
    - **T14**（ドラッグ＆ドロップの実機確認）: F5 の plan の前。`poc/staging` で行う。
    - **T25**（staging での CPU 時間の実測。SSR＋Prisma）: F4 のマージの後。
    - ROADMAP.md:47 の F5 の「マージの後」の欄も、これに合わせる。
  - ROADMAP.md:45 の F3 の「plan の前に要る」に、次を足す。
    > 試作は `poc/staging`（マイグレーションを含めない）で staging に出す

### KE-02 漏れ・高: CI に E2E が無い。足す時点が T19 とぶつかる

- **該当箇所**: .github/workflows/ci.yml:30-37、package.json:5-20、34、ROADMAP.md:62、STATUS.md:128、constitution.md:172-173
- **根拠**
  - CI の検査（ci.yml:30-37）は、次の順に動くだけ。
    - install
    - Prisma の版の確認
    - prisma generate
    - マイグレーションの検査
    - 禁止パターンの検査
    - 型チェック
    - `pnpm test`
    - ビルド
  - `pnpm test` は、Vitest を2回動かすだけ（package.json:12）。
  - `@playwright/test` は入っている（package.json:34）。だが、Playwright の設定ファイル、E2E のスクリプト、CI でブラウザを用意する手順が無い。
  - 関門2は「CI で…テスト（E2E を含む）…が通った」こと（constitution.md:172-173）。
  - ROADMAP.md:62 は、F1 で「テストの基盤（Playwright を含む）」を作るとする。同じ文で「CI/CD の作り直しは T19（Issue #4）で扱う」ともする。T19 は「中身は未定」で、Nao の指示を待っている（STATUS.md:128）。
  - `ci.yml` はデプロイのワークフローからも呼ばれる（deploy-staging.yml:17-18、deploy-production.yml:28-30）。
  - Claude は push の前に、CI と同じ検査を手元で流す決まりがある（CLAUDE.md:63）。作業環境には `/opt/pw-browsers/chromium-1243` がある。ただ、`@playwright/test` 1.65.2 と版が合うかは確かめていない（推測）。
- **指摘**
  - CI に E2E を足すのが F1 の作業か T19 かが読めない。T19 と読むと、F1 は関門2を満たせずマージできない。T19 は指示待ちなので、そこで止まる。
  - E2E を足すと、デプロイのたびに E2E も走る。それでよいかも書いていない。
- **修正案**
  - ROADMAP.md:62 の最後の文を、次に替える。
    > CI で E2E を動かす手順（ブラウザの用意、`pnpm test:e2e`、失敗したときの画面の保存）は、関門2のために F1 で `ci.yml` に足す（デプロイの前の検査でも E2E が走る）。それ以外の CI/CD の作り直しは T19（Issue #4）で扱う。
  - STATUS.md:128 の T19 のメモに、次を足す。
    > E2E を CI で動かすのは F1 で行う（T19 を待たない）
  - F1 の plan で確かめることに、次を足す（ROADMAP.md:62）。
    > 作業環境で E2E を流せるか（入っているブラウザの版が `@playwright/test` と合うか）

### KE-03 誤り・高: マージの後も「承認待ち」「案」が残り、再開の入口が誤る

- **該当箇所**: 下の表のとおり
- **根拠**
  - PR の本文には「返事をもとに Claude が直し、承認日を入れてからマージします」とある（pr-body.md:11）。p1-review.md:7 には「返事をもらったら、Claude が差分台帳の『状態』を書き換え、P1 を完了にする」とある。
  - ところが、直す箇所の一覧はどこにも無い。43b9317 のままでは、STATUS.md が P3 を「承認待ち」と示す（STATUS.md:12）。すると、次のセッションは T18 を待って止まる。
  - plan.md:254 は「メールアドレスをいつまで持つかは F3 の clarify で決める」としている。これは plan.md:316 と ROADMAP.md:74（F2 の clarify）と食い違い、決定5とも矛盾する。
  - STATUS.md:10 は P1 の残りに T12〜T14 を挙げる。一方、STATUS.md:69 は「T1 で P1 が完了」とし、p1-review.md:81 は「P1 の完了は待たない」とする。
- **指摘**: シナリオの後の状態を示せていない箇所が、5つの文書に散らばっている。とくに plan.md:254 は、決定の前から食い違っている。
- **修正案**: マージの前に、次を直す（日付は Nao の承認日）。

  | 場所 | 今 | 直した後 |
  | --- | --- | --- |
  | STATUS.md:10 | 「Nao のレビュー（T1）と、アカウントや実機が要る検証（T12〜T14）が残り」 | 「完了（T1）。T12〜T14 は P1 の完了を待たず、F3・F5 の plan の前に行う」 |
  | STATUS.md:12 | 「Nao の PR での承認待ち」 | 「完了（PR #5 をマージ。9項目はおすすめどおり）」 |
  | STATUS.md:13 | 「P4（F1〜F6）は P3 の PR のマージと T1 の後」 | 「P4: F1 の specify は、Nao の『F1 を始めて』の指示を待つ」 |
  | STATUS.md:56 | 「P4 の F1 は、P3 の PR のマージの後に、改めて指示を受けてから始める」 | そのまま残す。その下に、PR #5 の9項目の決定を1行ずつ足す |
  | STATUS.md:69 | T1 の行 | 「終わったこと」に移す |
  | STATUS.md:71 | T3「P3 の PR のマージの後に `claude/busy-turing-qetrqu`」 | 「`claude/busy-turing-qetrqu` も今消せる」 |
  | STATUS.md:127 | T18「P3 の PR を見て、承認する。そのあと P4 を指示する」 | 「T18（Nao）: F1 を始める指示を出す。前提の T1 は済み」 |
  | STATUS.md:138 | 「多言語化のライブラリ（F1 の plan。T1 で決まっていなければ）」 | 消す（T1 で自前の型付き辞書に決まった。p1-review.md:78） |
  | STATUS.md:140 | 「F2 の clarify に前倒しする案。P3 の PR で Nao が決める」 | 「F2 の clarify で決める（決定済み）」 |
  | STATUS.md:142 | 日本語化（#3）の案 | 「決まったこと」に移し、Issue #3 に決定を書いて閉じる |
  | STATUS.md:144 | 「流れ」 | 下の文案 |
  | ROADMAP.md:73 | 「（Nao の判断。おすすめは次のとおり）」 | 「（Nao が決定）」 |
  | ROADMAP.md:127 | 「（P3 の PR で Nao が承認する）」 | 「（Nao が承認）」 |
  | plan.md:7 | 「P3 の PR で Nao が承認する」 | 「Nao が承認」 |
  | plan.md:254 | 「メールアドレスをいつまで持つかは F3 の clarify で決める」 | 「メールアドレスを D1 に入れるか、いつまで持つかは F2 の clarify で決める」 |
  | plan.md:316 | 「F2 の clarify（F3 から前倒しする案。ROADMAP.md、Nao の判断）」 | 「F2 の clarify」 |
  | constitution.md:203 | `TODO(RATIFICATION_DATE)` | 承認日 |
  | deviations.md の状態の列（:90、:98 ほか承認待ちの31件と A-002） | 承認待ち・要確認 | 承認（出典は p1-review と日付） |
  | scripts/migrate/README.md:142 | 「C-004 は未決」 | 「C-004 で、手入力の URL は D1 に残さないと決まった。`legacyUrl` は照合だけに使い、取り込まない」 |

  STATUS.md:144 の「流れ」の文案:
  > **流れ**: P1 と P3 は完了。次は、Nao の「F1 を始めて」の指示（T18）。F1 を作っている間に、Nao は T2〜T4 と T7〜T11 を進める。F3 の plan までに T12、F5 の plan までに T14 が要る（ROADMAP「外部の準備」）。指示があるまで、Claude が動けるのは T5（12/6 以降）だけ。

### KE-04 誤り・中: P2 の残り（T15〜T17）と T23・T24 の「誰」と「前提」が ROADMAP と食い違う

- **該当箇所**: STATUS.md:93-94、109、113-119、ROADMAP.md:44、scripts/migrate/README.md:13-14
- **根拠**
  - T17（D1 への取り込み）
    - STATUS.md:119 では、誰が「Claude」、前提が「F2 でテーブルの形が決まること」になっている。
    - だが、移行データは Nao の PC にだけあり（STATUS.md:39、README.md:19）、Remote Control も使えない（STATUS.md:157）。なので、取り込みは Nao の PC から行う（T23 はそのための準備。STATUS.md:93）。
    - staging の D1 に表ができるのは、F2 をマージしたあと、main で Deploy staging を実行したとき（CLAUDE.md:64、deploy.sh:46-47）。
  - T16（place_id の付与）
    - ROADMAP.md:44 は「T15→T16→T17」と順に並べる。一方、STATUS.md:118 は T16 を「テイクアウトが無くても進められる」とし、前提を T13 だけにしている。
    - T15 は T4 を待つが、テイクアウトの CSV は作れていない（STATUS.md:72）。
  - T24 は、サーバー用のキーを「座標の定期更新と place_id の付与で使う」とする（STATUS.md:94）。
    - place_id を Workers で付けるなら、店が D1 に入った後（T17 の後）にしか付けられない。これは ROADMAP の T16→T17 と逆になる。
    - README.md:13 は「突き合わせ表に place_id を足す」としていて、D1 の外で付ける形になっている。
    - どちらで付けるかも、どのキーをどこで使うかも決まっていない。
  - T23 は「やり方は F2 の plan で決める」（STATUS.md:109）。なのに、表の前提は T7・T8 だけ（STATUS.md:93）。
- **指摘**: 誰が、いつ、何を待つかが、一意に読めない。ROADMAP の矢印どおりだと、テイクアウトが作れないかぎり T16・T17 が進まず、P2 が終わらない。
- **修正案**
  - STATUS.md:113-119 の表を、次に替える。

    | 番号 | 誰 | タスク | 前提 |
    | --- | --- | --- | --- |
    | T15 | Nao → Claude | 保存済みリストとの突き合わせ（旧サイトの停止後に増えた店・外した店を拾う） | T4 |
    | T16 | Claude（道具）→ Nao（PC での実行が要るとき） | 店に place_id を付ける。付ける場所（突き合わせの表か、取り込んだ後に Workers で付けるか）と、使うキーは F2 の plan で決める | T13、F2 の plan |
    | T17 | Nao（PC で実行）→ Claude（件数を確かめる） | staging の D1 に取り込む（道具は F2 で作る） | F2 のマージ、そのあと main で Deploy staging、T23。T15・T16 が済んでいなくても取り込んでよい。済んだ結果は、あとから upsert で反映する |

  - STATUS.md:93 の T23 の前提を「T7・T8、F2 の plan（やり方が決まること）」にする。
  - ROADMAP.md:44 の「T15→T16→T17」を、次に替える。
    > T17（F2 のマージの後。T15〈T4 の後〉と T16〈T13 の後〉の結果は、済んだ時点で upsert で反映する）

### KE-05 要修正・中: P2 の完了条件が、T15 で店が増減すると決まらない

- **該当箇所**: ROADMAP.md:79、132、plan.md:129、231、244、STATUS.md:11
- **根拠**
  - ROADMAP.md:79 では、P2 の完了条件を「件数が旧 DB の調査と一致する」としている。
  - だが、T15 は「旧サイトの停止後に増えた店・外した店を拾う」もの（STATUS.md:117）。リストにだけある店は、新しい番号で足す（README.md:127）。
  - plan.md:244 は、「件数・関連・並び順」が一致することを求めている。
  - plan.md:129 は P2 を「（P1 と並行）」とし、次へ進む条件を「staging への移行リハーサル」のままにしている。
  - STATUS.md:11 にも、「P2 の完了は F2 のマージの後」（変更4。ROADMAP.md:132）が書いていない。
- **指摘**
  - T15 で店を足すと、件数は旧 DB の調査（店 185）と合わなくなり、完了を判定できない。
  - 承認された変更4が、plan.md の工程表にも STATUS にも入っていない。
- **修正案**
  - ROADMAP.md:79 の「（マージの後）」を、次に替える。
    > （マージの後）staging の D1 に移行データが入り、件数・関連・並び順が、移行データを作ったときのレポート（`build-dataset.ts` の出力。旧 DB の調査と一致済み）と一致する。T15 で足した店・外した店の分だけは、差があってよい（P2 の完了条件）。
  - plan.md:129 の P2 の行を、次に替える。
    - 工程の名前: 「データ移行の準備（P1 と並行。残りは P4 の F2 で行う）」
    - 次へ進む条件: 「F2 のマージの後、staging の D1 で件数・関連・並び順が一致する」
  - STATUS.md:11 の最後に、次を足す。
    > P2 の完了は、F2 のマージの後（決定済み）

### KE-06 漏れ・中: マージの後の確認を、誰が動かし、どこに記録し、失敗したらどうするかが無い

- **該当箇所**: plan.md:153-156、263、constitution.md:170-177、183-184、ROADMAP.md:11、39、CLAUDE.md:63
- **根拠**
  - CI を誰が動かすか
    - 関門2の CI は、手動で動かす（constitution.md:172）。誰が動かすかは書いていない（CLAUDE.md:63「必要なときに Actions の画面から」）。
    - Actions の履歴では、CI の手動の実行の起動者は `nao-enpg` になっている（`gh api …/actions/runs`）。ただ、Claude が Nao の権限で起こしたものかは区別できない。
  - マージの後に誰が staging に出すか
    - マージの後の確認には、main で「Deploy staging」を実行する必要がある。これも手動（CLAUDE.md:63）だが、誰の作業か書いていない。
    - staging は Cloudflare Access で閉じる（STATUS.md:88）。作業環境の通信の制限もある（CLAUDE.md:72）。なので、Claude は staging を直接は見られない見込み（推測）。
  - 確認の結果をどこに書くか
    - 憲法は「結果を記録する」とし（constitution.md:176）、P5 で「記録がそろっているか」を見る（plan.md:263）。
    - だが、置き場所が無い。`specs/<機能>/` はマージの時点で固定し、書き換えない（constitution.md:183-184）。マージの後の結果は、そこには書けない。
  - 失敗したらどうするか
    - 憲法は「リリース後の変更は新しい機能として spec を作る」とする（constitution.md:184）が、staging での不具合はリリースの前。
    - その間に次の機能の specify が始まっている（constitution.md:157-158）。
  - ROADMAP の状態の「完了」（ROADMAP.md:11）が、マージ済みのことか、マージの後の確認まで済んだことかが分からない。
- **指摘**: 各機能の最後の一歩が、誰の作業か、どこに書くかが無い。とくに、flow-forward と両立する記録の置き場所が決まっていない。
- **修正案**（要判断を含む）
  - plan.md:153 の後に、次を足す。
    > CI は、Claude が gh からそのブランチで手動の実行を起こせるか確かめる。起こせなければ、Claude の頼みで Nao が Actions の画面で「CI」を実行する。Claude は、CI を流したコミットと結果を PR の説明に書く。
  - plan.md:156 を、次に替える。
    > 6. **マージの後**: Nao が Actions で「Deploy staging」を main で実行する。Claude が確かめる点を出し、Nao が実機で確かめて画面を貼る。Claude が結果を `docs/staging-checks.md`（機能ごとの節。flow-forward の対象外）に書く。不具合が出たら、次の機能のブランチに混ぜず、修正だけの小さな PR を出す。spec は作らず、PR に元の機能の ID を書く。P5 では、このファイルで記録がそろっているかを見る。
  - ROADMAP.md:11 を、次に替える。
    > **状態**: 未着手 · 作業中 · 完了（マージ済み。マージの後の確認の結果は `docs/staging-checks.md`）
  - constitution.md:187 の「長く正として保つもの」に、`docs/staging-checks.md` を足すかどうかは Nao が決める（憲法の改定は v1.0.1 で済む）。

### KE-07 漏れ・中: T11 に T12 に要る設定が無く、plan.md P0 と中身が食い違う

- **該当箇所**: STATUS.md:89、105、46、plan.md:172-181
- **根拠**
  - T12 では、リダイレクト方式を staging で試す（STATUS.md:106）。
    - plan.md:180 は、Firebase 側の OAuth クライアントに `https://<各ドメイン>/__/auth/handler` を、リダイレクト URI として登録するとしている。
    - だが、T11 の手順（STATUS.md:105）にこれが無い。
  - T11 の手順には「承認済みドメインに staging のホスト名を足す」とある。staging のホスト名（workers.dev のサブドメイン）は T7 で分かる（STATUS.md:102）。なのに、T11 の前提は「―」になっている（STATUS.md:89）。
  - plan.md:175 は「予算アラートと、API ごとの日次クォータ上限を設定する」としている。これは次の2つと食い違う。
    - 2026-11-14 の決定「写真の日次上限は設けない」（STATUS.md:46）
    - T11 の「予算アラートは任意」（STATUS.md:105）
  - plan.md の P0 には、次の Nao の作業もある。どちらも T に無い。
    - Identity Platform にアップグレードされていないことの確認（plan.md:177）
    - 同意画面の設定と、公開ステータス（plan.md:181）
- **指摘**
  - T11 のとおりに準備しても、T12 のリダイレクト方式は、リダイレクト URI の不一致で動かない見込み（推測。Firebase の手順として plan.md:180 にある）。
  - Nao の準備が、plan.md の P0 と STATUS の2か所にあり、中身が違う。
- **修正案**
  - STATUS.md:89 の T11 の前提を、次にする。
    > T7（staging のホスト名が分かること）
  - STATUS.md:105 の T11 の手順に、次を足す。
    > Firebase 側の OAuth クライアント（Google Cloud の「認証情報」）の承認済みリダイレクト URI に、`https://<staging のホスト名>/__/auth/handler` を足す。Identity Platform にアップグレードされていないことを確かめる。同意画面のアプリ名を入れる（公開ステータスを「本番」にするのは P7 の前）。
  - plan.md:162-184 の P0 の Nao の作業は、次の1行に替える。あわせて、plan.md:175 の「API ごとの日次クォータ上限」を消す（2026-11-14 の決定）。
    > 手順は STATUS.md の T7〜T11 を正とする

### KE-08 漏れ・中: T13（Places API）を、どこで、どのキーで、誰の目で行うかが無い

- **該当箇所**: STATUS.md:91、107、110、CLAUDE.md:72
- **根拠**
  - T13 は、誰が「Claude」、前提が「T11」になっている。
  - Text Search はサーバー用のキーで呼ぶ。キーはチャットに貼らない（STATUS.md:110）。作業環境の届く先（CLAUDE.md:72）に、Places API のホストは無い。
  - UI Kit の部品は、HTTP リファラーで制限したブラウザ用のキーで動く（STATUS.md:105）。
    - 手元か staging のどちらかのホスト名でしか動かない（推測）。
    - 「本物の見た目も確かめる」（STATUS.md:107）は、人が見る作業になる。
  - T13 は、次の前提になっている。
    - T16
    - F2・F4・F5・F6 のマージの後の確認（ROADMAP.md:44-48）
- **指摘**: 実行の場所、キーの渡し方、前提（T10 が要るか）が決まっていない。T13 の後に続く作業が多いので、ここで詰まると広く止まる。
- **修正案**: STATUS.md:107 の T13 の手順に、次を足す。前提は「T11（Text Search）、T10 と KE-01 の `poc/staging`（UI Kit の見た目）」にする。
  > Text Search と CID の照合は、Claude の作業環境から呼ぶ。キーは、Claude が環境の秘密情報の登録を頼み、Nao がフォームに入れる（チャットに貼らない）。あわせて、届く先に Places API のホストを足すことを Nao が承認する。UI Kit の見た目は、`poc/staging` に試作のページを載せて staging に出し、Nao がスマホで見て画面を貼る。

### KE-09 要判断・中: 「D-015 を F5 のマイグレーションで制約にする」は、今の検査で止まる

- **該当箇所**: ROADMAP.md:76、scripts/check-migrations.sh:5-7、docs/legacy/data.md:42、48、deviations.md:58、CLAUDE.md:22-23
- **根拠**
  - plans は izakaya_plans の親（data.md:48）。plans.name には NULL がある（data.md:42）。
  - SQLite（D1）では、既存の列に後から NOT NULL を付けられない。表を作り直すことになる（新しい表を作り、移し、元の表を DROP する。SQLite の ALTER TABLE の仕様）。`prisma migrate diff` も、作り直しの SQL を出す。
  - `check-migrations.sh` は、DROP TABLE を一律に失敗させる（:5-7）。
  - D1 では外部キーの強制を止められない（CLAUDE.md:23）。
  - D-014（同じ店の重ねての追加を禁止する）は、一意の索引を足すだけで済む。表の作り直しは要らない。
- **指摘**: 決定5のうち「D-015 を F5 のマイグレーションで制約として足す」は、F5 で DROP TABLE の検査に当たって止まる。通すには、検査に例外を作るか、手で難しい SQL を書くことになる。
- **修正案**: ROADMAP.md:76 を、次に替える（決定の趣旨は変えず、やり方だけを書く）。
  > D-014・D-015: F2 では制約を付けず、値を変えずに移す。F5 で決めたら、D-014 は一意の索引を F5 のマイグレーションで足す。D-015（名前を必須にする）は、表の作り直しが要るので DB の制約にはせず、アプリの入力の検証で持つ。

### KE-10 要判断・低: マイグレーションの SQL を作る場所は、F3・F5 にも効く

- **該当箇所**: ROADMAP.md:78、CLAUDE.md:71、ci.yml:31-37
- **根拠**
  - 作る場所（CI のワークフローか Nao の PC）は、F2 の plan で決めることになっている（ROADMAP.md:78）。
  - だが、F3（セッションの表）と F5（D-014 の索引など）でもマイグレーションを作る。Nao の PC にすると、Nao が機能のたびに prisma のコマンドを実行することになる。
  - CI には、schema.prisma と `migrations/` の食い違いの検査が無い（ci.yml:31-37）。作業環境で schema だけを直して SQL を作り忘れても、CI では気づけない（CLAUDE.md:71 の空のマイグレーションと同じ種類の事故）。
- **修正案**: ROADMAP.md:78 の該当部分を、次に替える。
  > マイグレーションの SQL を作る場所（おすすめ: CI のワークフローで作って Claude がブランチに取り込み、Nao の PC にはしない。F3・F5 も同じやり方を使う）。あわせて、CI に「schema.prisma と migrations/ の食い違い」の検査を足す（F2 で足す。T19 を待たない）。

### KE-11 要修正・低: staging で GA4 を確かめる前提と、「staging は GA に送らない」案が両立しない

- **該当箇所**: ROADMAP.md:43、64
- **根拠**
  - F1 の「マージの後の確認に要る」には、次がある（ROADMAP.md:43）。
    > GA4 の数字を確かめるなら、Nao が GA4 のプロパティを見られること
  - 一方で、F1 の plan では「staging と手元では GA に送らない」ことを比べる（ROADMAP.md:64）。
  - GA4 のプロパティを見られることには、T 番号が無い（T22 は任意の別件）。
- **修正案**: ROADMAP.md:43 の F1 の「マージの後」を、次に替える。
  > T10（staging）。GA4 への送信は、staging で送らないと決めた場合は P7 のスモークテストで確かめる（その前に、Nao が GA4 のプロパティを見られること）。

### KE-12 漏れ・低: T8・T5 のような、機能でない変更を main に入れる道が無い

- **該当箇所**: STATUS.md:78、86、103、plan.md:190、constitution.md:157-159
- **根拠**
  - T8 は `wrangler.jsonc` を直すもので、コードの変更になる。
  - T10 は、main の Hello World を staging に出す（plan.md:190）。
  - F1 の作業中に T8 が来たとき、F1 のブランチに混ぜるのか、別の PR にするのかが書いていない。憲法は機能以外の PR を禁じていないが、どちらとも書いていない（constitution.md:157）。
  - T5（依存の更新）も同じ。
- **修正案**: STATUS.md:103 の T8 の手順に、次を足す（T5 にも同じ1文を足す）。
  > Claude は機能のブランチに混ぜず、main への小さな PR にする。Nao がマージしてから、T10 で main を出す。

### KE-13 要判断・低: T20（新リポジトリへの引っ越し）の時期が工程のどこか分からない

- **該当箇所**: STATUS.md:129、59、Issue #2 の本文
- **根拠**
  - 引っ越すと、次をやり直すことになる。
    - GitHub の environment と secret（T9、`legacy-db`）
    - Actions の履歴
    - Claude との連携
    - 文書が引いている Issue の番号（#3・#4。STATUS.md:127-128、ROADMAP.md:62、139）
  - STATUS.md:129 の時期は「準備完了の段階で」とあるだけで、工程（P5〜P7）のどこかが分からない。
  - Issue #2 の前提「ローカルで移植確認」は、STATUS.md:59 の「PC への引っ越しはしない」と、どう合うのかが分からない。
- **修正案**: STATUS.md:129 の T20 のメモを、次に替える。
  > 時期は P5 の後・P6 の前（おすすめ）。引っ越すと、T9 と environment `legacy-db` をやり直し、文書の Issue の番号を直す。前提の「動作確認」は、staging での確認で代える。

### KE-14 漏れ・低: P7 の最終移行に要る本番用の準備に、T 番号が無い

- **該当箇所**: STATUS.md:93-94、ROADMAP.md:137、plan.md:181、277
- **根拠**
  - T23・T24 は staging の分だけ。
  - 本番の D1 への最後の移行は P7 で行う（ROADMAP.md:137）。そのためには、次が要る。
    - Nao の PC から本番の D1 に書く権限
    - 本番の Workers の secret（サーバー用のキー）
    - 同意画面の公開ステータスを「本番」にすること（plan.md:181）
  - plan.md:277 にあるのは GitHub の environment の secret だけ。
- **修正案**: STATUS.md の「Nao さんの指示待ち・将来」に、次を足す。
  > T26（Nao、P7 の前）: 本番用の準備。PC から本番の D1 に書く権限（T23 と同じやり方）、本番の Workers の secret（T24 と同じ）、Firebase の同意画面の公開ステータスを「本番」にする。

### KE-15 要修正・低: Nao の作業と決める時期が散らばり、古い記述が残っている

- **該当箇所と根拠**
  - plan.md:343-348「6. 次の一手」は、2026-11-13 のまま（「新リポジトリの名前を決めて作成する」など）。plan.md:307 の「新リポジトリの名前」も、済んでいるのに未決のまま。
  - plan.md:310 は、ログインの方式を「P1 の技術検証の後」に決めるとしている。ROADMAP.md:91 と STATUS.md:137 は「F3 の plan（T12 の後）」としている。
  - C-012 の「外れた店のページの扱い」を決める時期が、3つの文書で違う。
    - scripts/migrate/README.md:126: 「P2 の未決事項」
    - p1-review.md:49: 「P2 の突き合わせの後で決める」
    - ROADMAP.md:103: 「F4 の clarify」
  - Nao の作業の「いつまでに」が ROADMAP.md:41-48 にしか無く、STATUS の T の表（STATUS.md:81-94）を見ても締め切りが分からない。「plan の前に要る」という言い方は、Nao にはいつのことか読みにくい。
- **修正案**
  - plan.md:343-348 は、次に替える。plan.md:307 は「決定（P0）: nao-enpg/New_Nishinari_Izakaya_Crawl」にする。
    > 次の一手は STATUS.md を正とする
  - plan.md:310 の時期を、次にする。
    > F3 の plan（実機での確認 T12 の後）
  - README.md:126 の「（ページの扱いは P2 の未決事項）」を、次にする。
    > （ページの扱いは F4 の clarify）
  - STATUS.md の「外部サービスの準備」の表に、「いつまでに」の列を足す。例:
    - T12: F3 の設計（plan）を始めるまで
    - T14: F5 の設計を始めるまで
    - T23・T24: F2 のマージの後の確認まで
  - ROADMAP.md:41 の表の見出し「plan の前に要る」を、次にする。
    > 設計（plan）を始めるまでに要る

### KE-16 漏れ・低: 決定8の「主な画面の撮影」の作り方と置き場所が無い

- **該当箇所**: pr-body.md:38（決定8）、constitution.md:174
- **根拠**
  - 撮影は、Claude が各機能の PR にそろえて載せることになっている（pr-body.md:38）。
  - だが、GitHub の API には、PR の説明に画像を上げる口が無い（画面からの貼り付けだけ）。
  - staging は Access で閉じていて、作業環境からは撮れない見込み（推測）。
  - 手元のビルドで撮ると、Google の部品は差し替えた姿になる（constitution.md:129）。
- **修正案**: plan.md:154 の後に、次を足す。
  > 撮影: Claude が Playwright で手元のビルド（合成データ。Google と Firebase は差し替え）を撮る。ライト／ダーク × 日本語／英語で撮り、`specs/<機能>/screenshots/` にコミットして、PR の説明から貼る。本物の地図と写真は、マージの後の確認で Nao が撮る。

### KE-17 正しい: 機能の順番と T の前提に循環が無い。デプロイの決まりと「マージの後に staging」は両立する

- **順番と依存**: F1→F2→F3→F4→F5→F6 の順。依存（ROADMAP.md:15-20）、1つずつ進める決まり（ROADMAP.md:30-32、constitution.md:157-158、plan.md:155）は一致する。
- **T の前提に循環が無い**
  - 前提のつながりは次のとおり。
    - T7→T8・T9→T10→T12（T11 も）・T14・T24（T11 も）
    - T4→T15
    - T11→T13→T16
    - T7・T8→T23
  - どれも、機能の後の作業に戻ってこない。
  - 「plan の前に要る」のは、F3 の T12 と F5 の T14 だけ。STATUS の前提（T12: T10・T11、T14: T10）とも合う（ROADMAP.md:45、47、STATUS.md:91-92）。
  - T1 を F1 の specify の前に置くこと（ROADMAP.md:34、43）も、STATUS.md:69 と合う。
- **マージの前に外部の準備が要らない**: ROADMAP.md:39 は、憲法 VI の差し替え（constitution.md:129-131）と合う。どの機能も、マージの前に staging を要しない。
- **デプロイの決まりとの整合**
  - 本番は main からだけ出せる。これは deploy-production.yml:21-26 と deploy.sh:28-39 の両方で止めている。
  - CI は手動で動かすか、デプロイから呼ばれるだけ（ci.yml:7-9、deploy-staging.yml:17-21）。デプロイの前には必ず CI を通る。
  - マイグレーションは、main に入れてから staging に出す（CLAUDE.md:64）。これは「マージの後に staging で確かめる」（constitution.md:175-177）と両立する。F2・F3（・F5）の表の追加も、マージの後に main を出せば staging に当たる。
- **P2 の残りを F2 で行うこと**（変更4）は、F2 の「含むもの」（ROADMAP.md:72）と「マージの後」（ROADMAP.md:79）に入っている。直すのは、完了条件の書き方と STATUS・plan.md だけ（KE-04・KE-05）。

## 3. 総評と、最優先の3つ

**総評**

工程の骨組みはよい。機能の順番、「マージの前は差し替えで足りる、本物はマージの後に staging」という分け方、手動の CI とデプロイの決まりは、互いに矛盾しない。

ただ、骨組みの外側で、実際に手を動かす段の道が3つ欠けている。

- F3・F5 の設計の前提になっている実機の確認（T12・T14）を、staging に出す道が無い。
- 関門2が求める E2E を、CI で動かす時点が決まっていない。
- 9項目の決定の後の状態が、入口の STATUS に反映される段取りが無い。

ほかに、次の3つも直したい。

- P2 の残りの「誰」と「前提」
- 完了条件
- マージの後の確認の記録の置き場所

Nao の作業は、STATUS・ROADMAP・plan.md の3か所に分かれている。STATUS を正とし、「いつまでに」の列を足すと読みやすい。

**最優先の3つ**

1. **KE-01**: T12・T14 の試作は、`poc/local` ではなく、main から切った、マイグレーションを含まないブランチ（`poc/staging`）で staging に出す。実機は Nao の作業と明記する。CPU 時間の実測は、マージの後に回す。直さないと F3 の plan で止まる。
2. **KE-02**: CI に E2E を足すのは F1 の作業だと ROADMAP に書く（T19 を待たない）。直さないと F1 が関門2を満たせない。
3. **KE-03**: マージの前に、STATUS・ROADMAP・plan.md・憲法・差分台帳の「承認待ち」「案」を、表のとおりに直す。とくに plan.md:254（メールアドレスは F3）と、STATUS の T18 と「流れ」。
