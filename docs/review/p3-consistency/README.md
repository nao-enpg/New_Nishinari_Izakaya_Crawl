# P3 の整合性レビュー（5つの観点、2026-12-05）

P3 の PR（憲法 v1.0.0 と ROADMAP）について、別々のサブエージェント5つに、読むだけのレビューを頼んだ。

- **対象**: コミット `43b9317`。各記録の「ファイル:行」は、このコミットでの行番号。
- **前提**: PR の「決めてほしいこと」9項目と、P1 のレビュー（T1）を、Nao がすべておすすめどおりに決めた後の状態。
- **頼んだ人**: Nao。

| 観点 | 記録 | 件数（高・中・低） |
| --- | --- | --- |
| KA 決定事項との整合 | [ka-decisions.md](ka-decisions.md) | 3・9・7 |
| KB spec-kit の運用が成り立つか | [kb-speckit-flow.md](kb-speckit-flow.md) | 4・10・6 |
| KC 台帳の網羅と割り当て | [kc-ledger-coverage.md](kc-ledger-coverage.md) | 1・8・7 |
| KD 技術・セキュリティ・データの整合 | [kd-tech-security.md](kd-tech-security.md) | 1・9・5 |
| KE 工程と外部の準備 | [ke-process.md](ke-process.md) | 3・6・7 |

全部で 86 件（高 12・中 42・低 32）。ほかに「正しい」と確かめたものが 12 件ある。複数の観点が同じことを挙げたものは、高のうちでは次の8つにまとまる。

1. CI に E2E が無い。関門2で F1 がマージできない（KA-03・KB-14・KD-10・KE-02）
2. この作業環境でマイグレーションの SQL を作れない（KB-02・KE-10）
3. 親の表の作り直しが今の検査で止まる。「D-015 は F5 で制約を足す」が実行できない（KD-01・KE-09）
4. T12・T14 の実機の確認を staging に出す道が無い（KE-01・KB-18）
5. plan で選んだものを、実装の前に Nao が承認する場が無い（KB-01・KB-11・KA-06）
6. 決定が文書に入っていない、または食い違う（KB-03・KB-04・KC-01・KD-11・KA-05・KA-10・KE-03）
7. flow-forward と「範囲が変わったら spec を直す」が食い違う（KA-01・KB-19）
8. `docs/architecture.md` を読む決まりが無い。スキルは ROADMAP・台帳・architecture.md を読まない（KA-02・KB-10・KB-09）

レビュアーへの補足: KD のレビュアーは、試作のブランチ `poc/local` のコードを読めなかった（作業場所に無く、取得を禁じた）。試作の結論は `docs/poc/2026-11-14-local-poc.md` で照らした。

## 対応（作成者、2026-12-05）

主な指摘は、根拠のファイルを開いて確かめてから直した（CI の手順、`check-migrations.sh`、`poc/local` のマイグレーション、Q-005、メールアドレスの記述、spec-kit のスキルの checklist と requirements.md の動き、中継のヘッダー）。

- **採用**: 指摘のとおりか、ほぼ修正案のとおりに直した。
- **Nao の判断**: PR の本文の「決めてほしいこと」に、おすすめ付きで足した。文書には、おすすめを案として書いた。
- **マージの前**: Nao の返事の後、承認日を入れるときに直す（「案」「承認待ち」を「決定」に、など）。

### Nao の返事と、マージの前の反映（2026-12-05）

Nao の返事は「全部おすすめどおり」（PR の「決めてほしいこと」1〜16 と、P1 のレビュー T1）。次を反映した。

- 憲法の `Ratified` と `Last Amended` を 2026-12-05 にした（KA-17）。
- 文書の「案」「P3 の PR で決める」を「決定」に直し、STATUS.md の「決まったこと」に行を足した（KA-19、KE-03、KB-04）。
- T1 の返事を、差分台帳 v0.5（承認待ち 31 件と A-002 を承認、C-004 などの「要確認」の括弧）、plan.md 第4章、`scripts/migrate/README.md` に反映した。ROADMAP の「T1 で決まっていなければ」の条件を消した（KC-04、KC-05）。
- Issue #3 に、決まった扱いと理由を書いて閉じた（KA-11）。

### KA 決定事項との整合

| ID | 対応 |
| --- | --- |
| KA-01 | 採用。憲法と ROADMAP の冒頭を「作っている途中の機能の spec を直す。マージ済みの機能の spec は直さない」にした。マージの後の変更は、不具合なら spec を作らない小さな修正の PR、新しい振る舞いや範囲の変更なら ROADMAP の新しい行（F7 以降）に分けた |
| KA-02 | 採用。憲法の Technology に「F2 以降の plan は architecture.md に合わせる（SHOULD）」を足した。CLAUDE.md の冒頭、README、plan.md の P3 にも書いた。関門2には足していない（Technology の規則で足りるため） |
| KA-03 | 採用。ROADMAP の F1 に「F1 で CI に足すもの」（E2E）を置いた。憲法の関門2から「手動で実行」を外し、CLAUDE.md に「機能の PR では Claude が gh で CI を起こす」を足した |
| KA-04 | 採用。p1-review の C-012 のおすすめを「ページの扱いは F4 の clarify」に直し、`scripts/migrate/README.md` も合わせた |
| KA-05 | 採用。「MEDIUM は直すか理由を書く。LOW は任意」にした（憲法・plan.md） |
| KA-06 | 採用。決定8（Nao が PR で見るもの）を、憲法の関門2と plan.md 第2章に書いた。印の付け方は Nao の判断（PR の 13） |
| KA-07 | 採用。憲法 III に「PR・Issue・記録に実データの値を載せない」を足した。記録の置き場として `docs/staging-checks.md` を作った |
| KA-08 | 採用。F6 の clarify のおすすめを「部品で出すなら上限は付けない」にした。PR の 6 のおすすめも見直した |
| KA-09 | 採用。差分台帳の冒頭に、clarify で決めた Q 表の項目の書き方を足した |
| KA-10 | 採用。plan.md の P3 の 3 と 4 を ROADMAP と決定5に合わせた |
| KA-11 | 採用。PR の 3 に「speckit-ja は入れない」とその理由を書いた。Issue #3 は、決まったらマージの前に閉じる |
| KA-12 | 採用。p1-review の「返事をもらったら」に、直すものの一覧を書いた |
| KA-13 | 採用。plan.md 第4章の頭に「機能の中で決めることの正は ROADMAP」を書き、古い行を直した |
| KA-14 | 採用。plan.md の P0 とリスク表から、日次上限と写真の取得口の古い記述を消した |
| KA-15 | 採用。ROADMAP の F2 と F5 の clarify から、決定済みの聞き直しを外した |
| KA-16 | 一部採用。ROADMAP の「機能に入らないもの」に T20（引っ越し）を足した。時期は Nao が決める（STATUS の T20 に案） |
| KA-17 | マージの前。承認日を入れるとき、Last Amended も同じ日にする |
| KA-18 | 採用。CLAUDE.md のログの範囲に Workers Logs を足した |
| KA-19 | マージの前。PR の本文の「マージの前に Claude がやること」に書いた |
| KA-20 | ― |

### KB spec-kit の運用が成り立つか

| ID | 対応 |
| --- | --- |
| KB-01 | 採用。関門1の前に下書きの PR を開き、Nao が plan の選定を承認することを関門1に足した。関門2に「文案の承認」を足した。Governance、ROADMAP、plan.md の言い回しも「関門1で Nao が承認」にした |
| KB-02 | Nao の判断（PR の 10、STATUS の T27） |
| KB-03 | 採用（KA-05 と同じ） |
| KB-04 | 一部採用。plan.md:254 などの食い違いは直した。決定の書き込みはマージの前（KA-19） |
| KB-05 | 採用。ROADMAP の「各機能の詳細」の冒頭と plan.md の specify に、（マージの後）の項目は Assumptions に書くと足した |
| KB-06 | 採用。憲法の手順の節の頭に、Constitution Check も含めた |
| KB-07 | 採用。憲法の冒頭に、理由を書いた SHOULD からの外れの扱いを足した |
| KB-08 | 採用。憲法の手順の節と CLAUDE.md に、requirements.md の項目との関係を書いた |
| KB-09 | 採用。ROADMAP の「各機能の詳細」の冒頭、plan.md の specify と clarify、差分台帳の冒頭 |
| KB-10 | 採用。憲法 I に `### Legacy Coverage` の置き場、plan.md に analyze に渡す引数を書いた |
| KB-11 | Nao の判断（PR の 13）。plan.md に案（1ファイル・20項目前後・根拠を1行）を書いた |
| KB-12 | 採用。CLAUDE.md と plan.md を「`.specify/feature.json` を作り直す」にした |
| KB-13 | Nao の判断（PR の 16）。CLAUDE.md に案を書いた |
| KB-14 | 採用。撮影は、Claude が手元で合成データの画面を撮り、`specs/<機能>/screenshots/` に入れて PR から貼る形にした（Nao が PR の画面でそのまま見られるように。CI の成果物にはしない） |
| KB-15 | 採用。plan.md の tasks に足した |
| KB-16 | 採用 |
| KB-17 | 採用（KA-10 と同じ） |
| KB-18 | 採用。ROADMAP の「進める順番」と STATUS の T12・T14 の「誰」 |
| KB-19 | 採用（KA-01 と同じ）。ROADMAP の「状態」の列を直す時期も書いた |
| KB-20 | Nao の判断。PR の 4 に含めた（converge も、残りが LOW だけで理由を書けばよい） |
| KB-21〜25 | ― |

### KC 台帳の網羅と割り当て

| ID | 対応 |
| --- | --- |
| KC-01 | 採用。data.md、db-survey.md、plan.md、ROADMAP の F2・F3 |
| KC-02 | 採用。Q-005 を F3 の「差分台帳」の欄に足した。PR の本文の「0件」も直した |
| KC-03 | 採用。ROADMAP の冒頭に、対象の欄と参照の区別、対応表の書き方を書いた |
| KC-04 | 採用。F2 の差分台帳に C-004 を足し、差分台帳の機能列を F2 / F4 にした。本文の「要確認」は T1 の返事の後に直す |
| KC-05 | 採用。ROADMAP の「進める順番」に、T1 で決まったかの判断のしかたを書いた。「T1 で決まっていなければ」の条件は、T1 の後に消す |
| KC-06 | 採用（案1。KA-04 と同じ） |
| KC-07 | 採用 |
| KC-08 | 採用 |
| KC-09 | 採用 |
| KC-10 | 採用 |
| KC-11 | 採用。D-019 の機能列と、ROADMAP の「進める順番」 |
| KC-12 | 採用。C-011 の機能列も F4 / F5 / F6 にした |
| KC-13 | 採用 |
| KC-14 | 採用 |
| KC-15 | 採用（3つとも） |
| KC-16 | 採用（案 A。ROADMAP の「対応表の書き方」） |
| KC-17 | ― |

### KD 技術・セキュリティ・データの整合

| ID | 対応 |
| --- | --- |
| KD-01 | 一部採用、残りは Nao の判断（PR の 11）。憲法 II を「作り直しはローカルの D1 のテストで確かめてから。参照の動作と手順は F2 の plan で決める」にした。`NoAction` を MUST にすることと `check-migrations.sh` の変更は、F2 の plan で試してから決める（まだ試していない基準を憲法に入れないため） |
| KD-02 | 採用 |
| KD-03 | 採用 |
| KD-04 | 採用。ROADMAP の F1（Workers Logs の項目）と F3（`/__/auth/*` の URL）にも足した |
| KD-05 | 採用（憲法 IV、ROADMAP の F2、CLAUDE.md、plan.md）。費用の試算は日付の付いた記録なので直していない |
| KD-06 | 採用。C-003 に遅延読み込みを足し、plan.md のリスク表と P0 を直した |
| KD-07 | Nao の判断（PR の 12。案 A）。憲法 IV に自前のデータの範囲を書いた |
| KD-08 | 採用。憲法 II の取り込みの規則と、ROADMAP の F2 の plan（実行の仕方、原子性、`AUTOINCREMENT` のテスト） |
| KD-09 | 採用 |
| KD-10 | 採用。ROADMAP の F1・F3 と STATUS の T19 |
| KD-11 | 採用 |
| KD-12 | 採用（SHOULD） |
| KD-13 | 採用。`scripts/check-forbidden.sh` の範囲を広げ、`.gitignore` に `.env.*` を足した |
| KD-14 | 採用 |
| KD-15 | 採用。`scripts/migrate/README.md` の手順を「貼る前にホスト名とユーザー名を伏せる」にした（コードは直していない） |
| KD-16〜19 | ― |

### KE 工程と外部の準備

| ID | 対応 |
| --- | --- |
| KE-01 | 採用、ブランチの作り方は Nao の判断（PR の 14）。STATUS の T12・T14 を直し、CPU 時間の実測を T25 に分けた。ROADMAP の外部の準備も合わせた |
| KE-02 | 採用（KA-03 と同じ）。STATUS の T19 にも書いた |
| KE-03 | マージの前（KA-19 と同じ） |
| KE-04 | 採用。STATUS の T15〜T17・T23 と、ROADMAP の F2 |
| KE-05 | 採用。ROADMAP の F2、plan.md の P2、STATUS |
| KE-06 | 採用。plan.md 第2章の 4・6、`docs/staging-checks.md`、ROADMAP の「状態」。staging-checks を「長く正として保つもの」に入れるかは、PR の 15 で確かめる |
| KE-07 | 採用。STATUS の T11、plan.md の P0 |
| KE-08 | 採用。STATUS の T13 |
| KE-09 | Nao の判断（PR の 11。KD-01 と同じ） |
| KE-10 | Nao の判断（PR の 10）。CI の食い違いの検査は、ROADMAP の F2 の plan に入れた |
| KE-11 | 採用 |
| KE-12 | 採用（STATUS） |
| KE-13 | 一部採用（STATUS の T20 に案。時期は Nao） |
| KE-14 | 採用（T26） |
| KE-15 | 一部採用。plan.md 第4章・第6章と migrate の README を直した。STATUS の「いつまでに」の列は、ROADMAP の外部の準備の表と重なるので足さず、T12・T14・T27 の行に太字で書いた |
| KE-16 | 採用（plan.md 第2章の 4。KB-14 と同じ形） |
| KE-17 | ― |
