# P3 整合性レビュー: spec-kit の運用が成り立つか

- 対象: コミット 43b9317（ブランチ `claude/busy-turing-qetrqu`）
- 前提: Nao が P3 の PR の9項目と P1 のレビュー（T1）に、すべておすすめどおりに返事をした。つまり、差分台帳の承認待ちは承認、flow-forward と `docs/architecture.md`、テンプレートは訳さない、analyze は CRITICAL・HIGH なし、F2 の扱いはおすすめどおり、F6 の費用の上限は clarify、4つの変更を承認、PR で見るのは3つ、Ratified に承認日。
- 方法
  - F1 を specify → clarify → plan → checklist → tasks → analyze → implement → converge の順に、机の上で回した。各段で、spec-kit 1.4.7 の次の3つの動きを、憲法・ROADMAP・plan.md 第2〜3章・CLAUDE.md と照らした。
    - スキルの本文（`.claude/skills/speckit-*/SKILL.md`）
    - テンプレート（`.specify/templates/`）
    - スクリプト（`.specify/scripts/bash/`）
  - F2〜F6 だけに起きること（マイグレーション、T12・T14 の待ち、画面の無い機能）を、ROADMAP の各機能と STATUS.md の T 番号で確かめた。
  - 憲法の MUST／MUST NOT（55文）と SHOULD／SHOULD NOT（9文）を1文ずつ、plan の Constitution Check・analyze・converge のどこでどう判定されるかに当てた。
  - 前のレビュー（constitution-review の R-01〜R-30、roadmap-review の M-01〜M-24）と、その「5. 対応」を読んだ。対応が済んだものは繰り返さず、対応が足りないところと、対応でできた食い違いだけを挙げた。
  - 使ったのは読むためのコマンドだけ。スクリプトとスキルは実行していない。GitHub の仕様など、ファイルで確かめられないことには「推測」と書いた。

## 1. 指摘の一覧

| ID | 判定 | 重要度 | 該当箇所 | 要点 |
| --- | --- | --- | --- | --- |
| KB-01 | 漏れ | 高 | 憲法 162-166・199-200、ROADMAP:52・64・91・117 | plan で選んだもの（ライブラリ・方式など）を Nao が承認する場が、implement の前に無い |
| KB-02 | 要判断 | 高 | 憲法 52-54、CLAUDE.md:71、ROADMAP:78 | マイグレーションの SQL を作業環境で作れない。F2・F3・F5 の実装とテストが、そのたびに Nao か CI の作業を待って止まる |
| KB-03 | 誤り | 高 | 憲法 163、plan.md:147 | 関門1の「MEDIUM 以下」が、決定4（MEDIUM だけ）と食い違う |
| KB-04 | 誤り | 高 | plan.md:254 ほか | 9項目の決定の書き込みが漏れている。plan.md:254 はメールアドレスを「F3 の clarify」のままにしていて、決定5と食い違う |
| KB-05 | 漏れ | 中 | ROADMAP:52・66・79・92 ほか | 「マージの後」の項目が specify に渡されて spec に入る。その結果、converge が Converged にならない |
| KB-06 | 漏れ | 中 | 憲法 153-155 | 「関門を違反として扱わない」の除外に、plan の Constitution Check が入っていない |
| KB-07 | 漏れ | 中 | 憲法 4-6・199-200 | 理由を書いた SHOULD からの外れを、analyze が CRITICAL にしうる |
| KB-08 | 誤り | 中 | 憲法 35-37・169、CLAUDE.md:46 | specify の自己点検（「実装の詳細を含まない」）が、憲法の求める技術の要件とぶつかる。そのため implement が毎回止まる |
| KB-09 | 漏れ | 中 | ROADMAP「clarify で聞く」、憲法 178-179、plan.md:143-144 | ROADMAP で聞くと決めた問いを、specify が推測で決めるか、記録に残らない形で聞いてしまう |
| KB-10 | 漏れ | 中 | 憲法 30-34・183-187 | ROADMAP・差分台帳・architecture.md に照らす決まりなのに、spec-kit のスキルはこの3つを読まない |
| KB-11 | 要判断 | 中 | 憲法 165-166、plan.md:145・149 | 関門1で Nao が付ける `[x]` が、量・中身とも非エンジニア向けでない。決定8との関係も書かれていない |
| KB-12 | 漏れ | 中 | CLAUDE.md:45、plan.md:116 | 新しいセッションで「今の機能」を戻す手順（export）が、この作業環境では効かない |
| KB-13 | 要判断 | 中 | 憲法 157、CLAUDE.md:41-46 | 番号付きのブランチは要らない（両立する）。ただし、複数のセッションにまたがる機能を1つのブランチで通す手順が無い |
| KB-14 | 漏れ | 中 | ROADMAP:62・139、ci.yml:30-37 | 決定8の「主な画面の撮影」と E2E を、どこで動かして PR に載せるかが無い |
| KB-15 | 漏れ | 低 | 憲法 119-121、tasks-template.md:48-73 | Foundational の段にテストの枠が無い。基盤の多い F1・F2 で analyze が CRITICAL を出す |
| KB-16 | 要修正 | 低 | 憲法 96-97・55 | 機能の成果物に書けない MUST（キーの制限）と、P7 までは意味の無い SHOULD（本番の複製） |
| KB-17 | 要修正 | 低 | plan.md:251 | F1 の plan の範囲が ROADMAP:62 と食い違う（M-21 の対応が plan.md に及んでいない） |
| KB-18 | 漏れ | 低 | ROADMAP:35・45・47 | T12・T14 を待つと流れ全体が止まる。T12 は Nao のスマホが要る |
| KB-19 | 要修正 | 低 | 憲法 158-159 | 「範囲が変わったら spec を直す」が flow-forward とぶつかる読み方ができる。ROADMAP の列を直す時期も無い |
| KB-20 | 要判断 | 低 | 憲法 171 | 関門2の Converged は、LOW の磨き込みが残っても止まる |
| KB-21 | 正しい | ― | 憲法 160-174、plan.md:141-155、CLAUDE.md:43-46 | P4 のサイクルの順番と関門は、3つの文書で一致する |
| KB-22 | 正しい | ― | 憲法 180-182 | 「本文は日本語、見出しと記号は英語」は、スキルが探す見出しと記号に合う |
| KB-23 | 正しい | ― | 憲法 119-121 | テストのタスクは作られる（spec がテストを求めるため） |
| KB-24 | 正しい | ― | 憲法 167-169、CLAUDE.md:45 | 印の分担・feature.json・analyze の循環は解けている |
| KB-25 | 正しい | ― | 憲法の全体 | 長さと読みやすさは許容範囲 |

## 2. 指摘の詳細

### KB-01 漏れ・高: plan で選んだものを Nao が承認する場が、implement の前に無い

- **該当箇所**
  - 憲法 162-166（関門1）、199-200（SHOULD からの外れは「機能の PR で Nao の承認」）、98-99（無料枠を超えるなら Nao の判断）
  - ROADMAP:52・64・91・104・117（「plan で比べて、Nao が PR で承認」）、ROADMAP:65（「実装の中で文案を出し、Nao が承認」）
  - plan.md:146-149・311
- **根拠**
  - 関門1の条件は、analyze・サブエージェント・チェックリストの `[x]` の3つだけ（憲法 162-166）。implement が止まるのも、チェックリストの未チェックだけ（speckit-implement SKILL.md:63-95）。
  - チェックリストには、ライブラリや方式を項目として載せられない。checklist は「実装の詳細（フレームワーク、API）」を項目にすることを禁じている（speckit-checklist SKILL.md:249-255）。
  - spec-kit に同梱の流れ（`.specify/workflows/speckit/workflow.yml:46-61`）は、spec の後と plan の後に、人の承認（gate）を置いている。
  - 関門1は「見送る理由を PR の本文に書いた」を求める（憲法 163）。implement の前に PR がある前提だが、PR を開く時期はどこにも書かれていない。
- **指摘**: 多言語化のライブラリ（F1）、ログインの方式（F3）、ドラッグ＆ドロップのライブラリ（F5）を、Nao の承認の前に実装することになる。Nao が最後の PR で断ると、機能を作り直すことになる。逆に、Claude がどこで承認を待つかが分からず、止まるおそれもある。
- **修正案**
  - 憲法 162 行目の前に1項目を足し、関門1の条件を4つにする。
    > - 関門1の前に、機能の PR を下書き（draft）で開く。本文には、analyze の結果と、plan で選んだもの（ライブラリ・方式、Complexity Tracking に書いた SHOULD からの外れ、無料枠を超える費用の見込み）を載せる。
    > - 関門1（設計。implement の前）: 次の4つがそろうまで、implement を始めない。
    >   - （足す）PR の本文に載せた plan の選定を、Nao が承認した。
  - 関門2（憲法 170-174）に足す。
    > - 実装の中で出した文案（規約の追記など）を、Nao が承認した。
  - 「機能の PR で Nao の承認を得る」（憲法 199-200）を「関門1で Nao の承認を得る」に直す。
  - 「Nao が PR で承認」（ROADMAP:52、plan.md:311）を「Nao が関門1で（下書きの PR で）承認」に直す。plan.md:146-149 にも同じ手順を書く。

### KB-02 要判断・高: マイグレーションの SQL を作業環境で作れず、F2 の実装とテストが止まる

- **該当箇所**
  - 憲法 52-54（SQL は `prisma migrate diff` で作る。MUST）
  - CLAUDE.md:71
  - ROADMAP:78（SQL を作る場所は F2 の plan で決める）
  - ROADMAP:16・76（F3 のセッションの表と F5 の制約にも、マイグレーションが要る）
- **根拠**
  - この作業環境からは `binaries.prisma.sh` に届かない。そのため migrate diff は、CI か手元の PC で実行することになっている（CLAUDE.md:71、docs/poc/2026-11-14-local-poc.md:40）。
  - Vitest は、`migrations/` の SQL を当ててから D1 のテストを動かす（vitest.config.ts:5・11、test/apply-migrations.ts:4）。SQL が無いと、D1 に触るテストを1つも流せない。
  - Nao の PC での作業は、Nao がコマンドを実行して画面を貼る形で進める（STATUS.md:157）。
  - CI で SQL を作る場合の注意（推測。GitHub の仕様を記憶から書いた。未確認）
    - Actions の画面から手動で実行できるワークフローは、既定のブランチ（main）にあるものだけ。F2 のブランチに新しいワークフローのファイルを足しても、マージするまで画面から動かせない。
    - 一方、main にある ci.yml（手動実行がある。ci.yml:7-9）にジョブを足す形なら、F2 のブランチを選んで動かせる。
- **指摘**
  - F2 の implement は、最初の土台（スキーマとマイグレーション）でつまずく。スキーマを直すたびに、Nao か CI に SQL を作ってもらう往復が要る。
  - その往復の間は、テストを先に書く流れ（憲法 VI）も回せない。同じことが F3・F5 でも起きる。
  - ROADMAP は「F2 の plan で決める」としているが、どの案を選んでも往復は残る。CI の案には上の落とし穴もある。
- **修正案**: F2 の specify の前に Nao が決める。確かめは F1 の間に行う。
  - 案A（おすすめ）
    - クラウドの environment「new_nishinari_izakaya_crawl」に `binaries.prisma.sh` を足す。
    - F1 の間に、作業環境で `pnpm exec prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script` が空でない SQL を出すかを確かめる。
    - 出れば、CLAUDE.md:71 の「migrate diff は CI か手元の PC で実行する」を、「作業環境でも実行できる（`PRISMA_SCHEMA_ENGINE_BINARY` は付けない）」に直す。
  - 案B: main の ci.yml に、手動実行のときだけ動く「migrate diff」のジョブを足し、SQL を成果物（artifact）で返す。新しいワークフローのファイルにはしない。
  - どちらの案でも、次の2つは直す。
    - ROADMAP:78: 「マイグレーションの SQL を作る場所は、F2 の specify の前に決める（STATUS.md に T 番号を足す）」に直す。
    - plan.md 第2章の「3. 実装」に足す。
      > 作業環境の外でする作業（Nao の PC、CI の実行）は、タスクの説明の頭に「（Nao）」「（CI）」と書く。implement はそこで止め、頼むことを書いて Nao に渡す。

### KB-03 誤り・高: 関門1の「MEDIUM 以下」が決定4と食い違う

- **該当箇所**: 憲法 163、plan.md:147
- **根拠**
  - 決定4は「CRITICAL と HIGH が無いこと。MEDIUM は直すか、見送る理由を PR に書く」。緩める理由は「analyze は言い回しの LOW まで出すため」（pr-body.md:34）。
  - analyze の LOW は、言い回しの改善（speckit-analyze SKILL.md:180）。
- **指摘**: 「MEDIUM 以下」だと、LOW にも見送る理由を書くことになる。決定で緩めた意味が半分なくなる。
- **修正案**: 憲法 163 と plan.md:147 を次のように直す。
  > analyze を繰り返し、CRITICAL と HIGH が無い。MEDIUM は直したか、見送る理由を PR の本文に書いた（LOW は任意）。

### KB-04 誤り・高: 9項目の決定の書き込みが漏れている（plan.md:254 は決定5と食い違う）

- **該当箇所**: plan.md:254「メールアドレスをいつまで持つかは F3 の clarify で決める」と、下の表の箇所
- **根拠**
  - 決定5と ROADMAP:74 は「F2 の clarify で聞く」。
  - plan.md:254 は「スキーマの方針（F2 の材料）」の節（plan.md:252）にある。F2 の specify の材料として読まれうる。
- **指摘**
  - F2 の clarify で聞くべき問いが、F3 に回るおそれがある。
  - ほかの箇所も、「案」「Nao が決める」のまま残っている。
- **修正案**: マージの前に決定を書き込むとき、次をまとめて直す。

  | 箇所 | 直し方 |
  | --- | --- |
  | plan.md:254 | 「メールアドレスを D1 に入れるか、いつまで持つかは、F2 の clarify で決める（P3 で決定）」 |
  | plan.md:316 | 「F2 の clarify（P3 の PR で決定、日付）」 |
  | plan.md:7、ROADMAP:127 | 「P3 の PR で Nao が承認する」を「承認した（日付）」に |
  | ROADMAP:73 | 「（Nao の判断。おすすめは次のとおり）」を「（P3 の PR で決定）」に |
  | STATUS.md:140・142 | 決定済みに書き換える。Issue #3 に決定を書いて閉じる |
  | 憲法 174、plan.md:154 | 決定8を書く: 「Nao は、PR の説明、CI の結果、主な画面の撮影（ライト／ダーク、日本語／英語）を見て承認する」 |
  | 憲法 203 | Ratified に承認日を入れる。変更をした日が今日になるので、Last Amended も同じ日にする（speckit-constitution SKILL.md:102）。版は 1.0.0 のまま |

### KB-05 漏れ・中: 「マージの後」の項目が spec に入り、converge が Converged にならない

- **該当箇所**
  - ROADMAP:52（各機能の詳細は「specify に渡す材料」）
  - ROADMAP:66・79・92・105・118・125（「終わったときに見せられるもの」の（マージの後））
  - 憲法 175-177
- **根拠**
  - converge は、spec の SC と受け入れシナリオを、コードで満たすべきものとして数える。外すのは、公開後の数字（KPI）だけ（speckit-converge SKILL.md:115-121、143-145）。
  - 指摘が1件でも残ると、Converged にならない（同 208-238）。
  - analyze も、「SC が求める作業がタスクに無い」を拾う（speckit-analyze SKILL.md:159）。
- **指摘**
  - R-01 の対応で、マージの後の確認は憲法から外した。しかし ROADMAP は、マージの後の項目も specify の材料として渡す。
  - そのため、「staging で Google ログインができる」などが spec の SC に戻りうる。そうなると converge は「足りない」と言い続け、implement では片付かない。
- **修正案**
  - ROADMAP:52 の段落の最後に足す。
    > 「終わったときに見せられるもの」のうち（マージの後）の項目は、spec の要件・SC・受け入れシナリオ・tasks に入れない。spec の Assumptions に「マージの後に staging で確かめる（憲法の手順）」とだけ書く（analyze と converge は Assumptions を読まない）。
  - plan.md:143（specify）にも、同じ趣旨を1行足す。

### KB-06 漏れ・中: plan の Constitution Check が、手順の節を「関門」として拾いうる

- **該当箇所**: 憲法 153-155、201
- **根拠**
  - plan のテンプレートの Constitution Check は「[Gates determined based on constitution file]」。違反に理由が無ければ、plan はエラーにする（plan-template.md:39-43、speckit-plan SKILL.md:67-68・164）。
  - 憲法の節の名は「Quality Gates」で、中身にも「関門1」「関門2」とある。plan を作る時点では、チェックリストも analyze もまだ無い。
  - 除外の文（憲法 153-155）が挙げているのは、analyze と converge だけ。
  - 例外の「`Input` の ID」は、converge では確かめられない。converge は spec の冒頭の部分を読まず、spec も直せない（speckit-converge SKILL.md:79-86・115-121）。
- **指摘**: plan が Constitution Check に「関門1: 未達」と書いて、エラーで止まるおそれがある。止まらなくても、Complexity Tracking に意味の無い理由を書くことになる。
- **修正案**: 憲法 153-155 を次の文にする。
  > この節の関門と手順は、Nao と Claude が PR で確かめる。plan の Constitution Check、`/speckit-analyze`、`/speckit-converge` は、この節を spec・plan・tasks・コードの違反としても、満たしていない関門としても扱わない。Constitution Check で照らすのは、Core Principles（I〜VI）と Technology & Platform Constraints である。例外は、spec.md の `Input` に `ROADMAP.md` の ID を書くこと（**MUST**。analyze で確かめる）だけ。

### KB-07 漏れ・中: 理由を書いた SHOULD からの外れを、analyze が CRITICAL にしうる

- **該当箇所**: 憲法 4-6、199-200
- **根拠**
  - analyze は「憲法との食い違いは自動で CRITICAL」と書き（speckit-analyze SKILL.md:67・277）、MUST と SHOULD の両方の文を抜き出す（同 128）。
  - CRITICAL の基準は MUST の違反（同 177）。SHOULD からの外れをどの重さにするかは、決めていない。
  - 一方、憲法は、SHOULD から外れるときは Complexity Tracking に理由を書けばよい、とする（憲法 4-6・199-200、plan-template.md:106-112）。
- **指摘**: 手続きどおりに理由を書いた外れ（例: D1 のテストでモックを使う（VI の SHOULD）、自前の層を足す（SHOULD NOT））が CRITICAL になると、関門1を越えるには憲法を改めるしかなくなる。
- **修正案**: 憲法 6 行目の後に1文を足す。
  > plan の Complexity Tracking に理由を書いた SHOULD からの外れは、analyze と converge で違反として扱わない（承認は、関門1で Nao が確かめる）。理由の無い外れは MEDIUM とする。

### KB-08 誤り・中: specify の自己点検が、憲法の求める技術の要件とぶつかる

- **該当箇所**: 憲法 35-37（技術上の要件とその根拠）、119（テストを求める文）、169（requirements.md）、CLAUDE.md:46
- **根拠**
  - specify は `checklists/requirements.md` に次のような項目を作る（speckit-specify SKILL.md:160-163・170・181）。
    - 実装の詳細（言語・フレームワーク・API）を含まない
    - SC は技術によらない
    - 技術者でない人に向けて書く
  - どれかが通らないと、specify は spec を最大3回書き直す（同 196-200、286-288）。
  - F2 の範囲はほぼ技術（スキーマ、マイグレーション、Places API (New) の呼び出し口。ROADMAP:16）。F1 にも、セキュリティヘッダーや GA がある。
  - implement は、requirements.md も含めて、全チェックリストの未チェックを数える。残っていれば止まり、「続けるか」を聞く（speckit-implement SKILL.md:63-91）。
- **指摘**
  - specify が、技術の要件と根拠（憲法 I が求めるもの）を削りにかかる。
  - 削らなければ、その項目が `[ ]` のまま残る。implement が毎回止まり、非エンジニアの Nao に「続けますか」と聞くことになる。
  - 関門1は requirements.md を条件にしていないので、この問いへの答え方も決まっていない。
- **修正案**: 憲法 169 の文の後に足す。CLAUDE.md:46 にも同じ要約を書く。
  > 憲法が spec に書くことを求めるもの（技術上の要件とその根拠、テストを求める文、台帳との対応表）は、requirements.md の「実装の詳細を含まない」などの項目に反するものとしない。specify はそのことを requirements.md の Notes に書いたうえで、項目を判定する。

### KB-09 漏れ・中: ROADMAP の「clarify で聞く」を、確実に聞いて記録する手順が無い

- **該当箇所**: ROADMAP:52・63・77・90・103・116・123、憲法 178-179、plan.md:143-144
- **根拠**
  - specify の動き
    - 分からない点は、もっともらしく推測して Assumptions に書く。[NEEDS CLARIFICATION] で残すのは、本当に要る3つまで（speckit-specify SKILL.md:125-131）。
    - その3つは、specify の中で Nao に聞き、答えを本文に埋め込む。`## Clarifications` には残らない（同 202-235）。
  - clarify の動き
    - 聞く問いは自分で選ぶ（最大5問）。答えがすでにあるものは聞かない（speckit-clarify SKILL.md:128-141）。
    - どの問いを優先するかの手がかりは、引数だけ（同 242）。
  - 差分台帳の側
    - Q 表には「状態」の列が無い（deviations.md:55）。そのため、憲法 179 の「差分台帳（状態と出典）にも反映する」を、Q の項目でどう書くかが決まっていない。
    - plan.md:144 にも、台帳への反映が書かれていない。
- **指摘**
  - ROADMAP で「Nao に聞く」と決めた問い（Q-003 など）が、specify の推測で決まってしまうおそれがある。または specify の中で聞かれて、記録に残らない。
  - F4 は8件ある。2回目の clarify で残りが聞かれる保証も無い。
- **修正案**: plan.md 第2章の「1. 設計」を次のように直す。
  > - `/speckit-specify`: （今の文に足す）その機能の「clarify で聞く」の項目は推測で決めず、spec の Assumptions に「clarify で聞く」と書く。specify では質問しない。
  > - `/speckit-clarify`: その機能の「clarify で聞く」の一覧を引数で渡す（5問を超える分は2回目に回す）。答えは `## Clarifications` と差分台帳に書く。Q 表の項目は、現行どおりにするなら「決めること」の欄に「決定: 現行どおり（Fn の clarify、日付）」と書く。現行と違う振る舞いにするなら、同じ ID のまま C 表か D 表に移し、状態を「承認（Fn の clarify、日付）」にする。

### KB-10 漏れ・中: ROADMAP・差分台帳・architecture.md に照らす決まりを、スキルが読まない

- **該当箇所**
  - 憲法 30-34: 引いた差分の状態が承認であること。ROADMAP にある台帳の項目を、どれも対応表に載せること。
  - 憲法 183-187: architecture.md を正とすること。
- **根拠**
  - analyze が読むのは、spec・plan・tasks・data-model・憲法だけ。spec からも、概要・FR・SC・ユーザーストーリー・Edge Cases しか読まない（speckit-analyze SKILL.md:73-117）。
  - plan が読むのは、spec と憲法だけ（speckit-plan SKILL.md:63）。
  - converge は、spec・plan・tasks を「唯一の意図」として扱う（speckit-converge SKILL.md:65-67）。
  - ROADMAP.md・docs/deviations.md・docs/architecture.md は、どのスキルも読まない。
- **指摘**
  1. 「ROADMAP にある台帳の項目が、どれも対応表にあるか」と「引いた差分が承認か」は、analyze では確かめられない。対応表をテンプレートに無い節に置くと、analyze はその表自体を読まない。
  2. F2 以降の plan は architecture.md（F1 で作る全体の設計）を読まない。そのため、architecture.md と食い違う設計を、誰も気づかないまま出しうる。flow-forward で F1 の plan は凍るので、ほかに気づく場所も無い。
  3. 憲法 186 の「移し」は、F1 の plan.md から中身を抜く意味にも読める。そう読むと、F1 の converge が照らす意図を失う。
- **修正案**
  - 憲法 34 の「その対応表を spec に置く」を、「その対応表を spec の `## Requirements` の下に `### Legacy Coverage（台帳との対応表）` として置く」に直す。
  - 憲法 186 の「移し」を「写し」に直し、その後に1行を足す。
    > F2 以降の plan は、`docs/architecture.md` を読んで合わせる。変えるときは、同じ PR で architecture.md を直す。
  - plan.md:147-148 に足す。
    > analyze には、引数で「ROADMAP.md のこの機能の台帳の項目、docs/deviations.md、docs/architecture.md も読み、対応表の抜け・承認されていない差分・architecture.md との食い違いを報告する」と渡す。設計レビューのサブエージェントも、同じ3点を確かめる。

### KB-11 要判断・中: 関門1で Nao が付ける `[x]` が、量・中身とも非エンジニア向けでない

- **該当箇所**: 憲法 165-166、plan.md:145・149、決定8（pr-body.md:38）
- **根拠**
  - checklist は、1回の実行で1つのファイルを作る（speckit-checklist SKILL.md:146-155）。
  - plan.md:145 の観点は4つ。1ファイル40項目が目安（同 245）なので、1機能で100項目を超えうる。
  - 項目は「〜は定められているか」という、要件の書き方への問い（同 157-163）。[Gap] は「書かれていない」を指す（同 197-198）。
  - checklist は、実行のたびに最大3〜5問、Nao に質問する（同 97-127）。
- **指摘**
  - 非エンジニアの Nao が、要件の書き方の問いを1つずつ判定するのは重い。6機能で数百項目になる。
  - [Gap] の項目を誰が直すか、直した後に analyze をやり直すかが書かれていない。
  - 決定8は「PR で見るのは3つ」とする。しかし実際には、関門1のチェックリストと、KB-01 の plan の選定も、Nao が見るものになる。その関係が書かれていない。
- **修正案**: 量と形は Nao が決める。
  - plan.md:145 を次に直す。
    > `/speckit-checklist` は1回だけ流し、4つの観点を引数でまとめて渡す（ファイルは `review.md`、20項目前後、読み手は Nao、Claude からの質問はしない）。
  - plan.md:149 に足す。
    > Claude は各項目の下に、根拠（spec の FR 番号など）か、直した内容を1行で書く。`[x]` は付けない（チェックリストのテンプレートの Notes に「Add comments or findings inline」とあり、checklist-template.md:43 で認められている）。[Gap] と [Ambiguity] は、spec を直し、analyze をやり直してから Nao に渡す。
  - 決定8の記録（KB-04）に足す。
    > 関門1では、Nao は review.md と plan の選定を見る。

### KB-12 漏れ・中: 新しいセッションで「今の機能」を戻す手順が、この作業環境では効かない

- **該当箇所**: CLAUDE.md:45、plan.md:116
- **根拠**
  - feature.json は git が無視する（.specify/.gitignore:4-6）。新しいクラウドのセッションは clone からやり直すので、feature.json は無い。
  - スクリプトは、SPECIFY_FEATURE_DIRECTORY があればそれを使い、feature.json にも書き残す。ただし、clarify が使う `--paths-only` のときは書き残さない（common.sh:191-217、check-prerequisites.sh:100-105、speckit-clarify SKILL.md:67）。
  - Claude Code の Bash では、環境変数は次の呼び出しに残らない（Bash ツールの説明）。`export` を別の呼び出しで実行しても、スキルがスクリプトを呼ぶときには消えている。
- **指摘**: 続きのセッションを clarify から始めると、「Feature directory not found」で止まる（common.sh:215-217）。
- **修正案**: CLAUDE.md:45 を次の文にする。plan.md:116 も合わせる。
  > 今どの機能を扱っているかは `.specify/feature.json`（git 管理外。新しいセッションには無い）で決まる。セッションをまたいだら、作業の前に `.specify/feature.json` を `{"feature_directory":"specs/<機能のディレクトリ>"}` の1行で作る。`export SPECIFY_FEATURE_DIRECTORY=…` は、Claude の Bash では次の呼び出しに残らないので使わない。

### KB-13 要判断・中: 複数のセッションにまたがる機能を、1つのブランチで通す手順が無い

- **該当箇所**: 憲法 157（1つの機能が1つのブランチ）、CLAUDE.md:41-46
- **根拠**
  - 両立する点（正しい）
    - git の拡張（`.specify/extensions.yml`）が無いので、specify はブランチを作らない。spec のディレクトリ名とブランチ名は別でよい（speckit-specify SKILL.md:77-81、111-114、282）。
    - スクリプトもブランチ名を見ない（common.sh:79-88・220-227）。
    - したがって、番号付きのブランチは要らず、`claude/...` のままでよい。
  - 機能のサイクルは、Nao の返事（clarify、関門1、CI、PR）を何度も待つ。複数のセッションにまたがる見込みが高い。
  - クラウドのセッションは、作業ブランチが決まった状態で始まる（P3 は `claude/busy-turing-qetrqu`。STATUS.md:71）。clone は main だけを追う（STATUS.md:151）。
  - spec の `Feature Branch`（spec-template.md:3）と plan の `Branch` は、実際のブランチ名ではなく、機能のディレクトリ名で埋まる（setup-plan.sh:85、common.sh:224-227）。
- **指摘**: 続きのセッションに別の `claude/...` が与えられたとき、前のブランチで続けるのかが決まっていない。続けられないと、1つの機能が2つのブランチ・2つの PR に分かれる（推測: セッションは決められたブランチにしか push できない場合がある。未確認）。
- **修正案**: CLAUDE.md の spec-kit の節に足す。運用は Nao が決める。
  > 機能のブランチは、その機能の specify を始めたセッションのブランチに決め、ROADMAP の「spec」列にディレクトリと並べて書く（例: `specs/001-foundation`（`claude/xxxx`））。続きのセッションは、Nao がそのブランチを選んで始める。別のブランチで始まったら、作業の前に Nao に知らせる。spec の `Feature Branch` と plan の `Branch` には、そのブランチ名を書く。

### KB-14 漏れ・中: 決定8の「主な画面の撮影」と E2E を、どこで動かして PR に載せるかが無い

- **該当箇所**: 決定8（pr-body.md:38）、ROADMAP:62・139、CLAUDE.md:63・69-75、ci.yml:30-37
- **根拠**
  - 今の CI は、型チェック・禁止パターン・Vitest・ビルドだけで、Playwright を動かさない（ci.yml:30-37）。
  - 作業環境の状況
    - このコンテナには、Playwright のブラウザが入っていない（`~/.cache/ms-playwright` が無い）。`/usr/bin/google-chrome` はある。
    - CLAUDE.md の「この作業環境での注意」に、E2E の流し方が書かれていない。一方で CLAUDE.md:63 は、「push の前に同じ検査を手元で流す」とする。
  - `gh` から PR の本文に画像を上げる手段は無い（推測）。
- **指摘**
  - 撮影は、決定8で Nao が承認に使うものなのに、作り方と置き場所が決まっていない。
  - CI に E2E を足すのは F1 の仕事だが、ROADMAP:139 の「CI の設計しなおしは機能に入らない」と紛らわしい。
- **修正案**: ROADMAP:62 の「テストの基盤（Playwright を含む）」の後に足す。
  > CI（ci.yml）に E2E を足し、主な画面をライト／ダーク・日本語／英語で撮って、Actions の成果物に残す（T19 の設計しなおしとは別）。PR の本文には、その CI の実行へのリンクを書く。画面の無い機能（F2）は撮影しない。作業環境で E2E を流す方法（ブラウザを取得するか、`/usr/bin/google-chrome` を使うか）は F1 で確かめ、CLAUDE.md の「この作業環境での注意」に書く。

### KB-15 漏れ・低: Foundational の段にテストの枠が無い

- **該当箇所**: 憲法 119-121、tasks-template.md:48-73
- **根拠**
  - tasks のテンプレートは、テストをユーザーストーリーの段にだけ置く。Setup と Foundational の段には置かない（tasks-template.md:48-73、speckit-tasks SKILL.md:86・210-217）。
  - 憲法 VI は、ドメインロジックのテストを、その実装より前に置くことを MUST とする（憲法 119-121）。
- **指摘**
  - F1（言語の決め方、D-009 など）と F2（取り込みの変換、upsert）は、ドメインロジックの多くが Foundational に入る。
  - するとテストのタスクが実装より後ろになるか、作られない。analyze が CRITICAL を出し、tasks を作り直す手戻りになる。
- **修正案**: plan.md 第2章の tasks の手順（145 行目）に足す。
  > `/speckit-tasks` には、「Setup と Foundational のドメインロジックにも、テストのタスクを実装のタスクの前に置く（憲法 VI）」と渡す。

### KB-16 要修正・低: 機能の成果物に書けない MUST と、P7 までは意味の無い SHOULD

- **該当箇所**: 憲法 96-97、55
- **指摘**
  - 憲法 96-97「ブラウザ用の API キーは、HTTP リファラーと API の種類で **MUST** 制限する」
    - これは Google Cloud の画面での Nao の設定（STATUS.md:105 の T11）。spec・plan・tasks・コードのどれにも書けず、converge には確かめようがない。
    - converge が「足りない」として、implement では片付かないタスクを足すおそれがある（speckit-converge SKILL.md:143-145）。
  - 憲法 55「本番に当てる前に、本番の複製で適用を **SHOULD** 試す」
    - 本番の D1 は P7 まで空（ROADMAP:137、plan.md:280）。
    - このままだと、F2・F3・F5 のたびに、Complexity Tracking に外れる理由を書くことになる。
- **修正案**
  - 憲法 96-97 を次に直す。
    > Places API は新版（Places API (New)）を **MUST** 使う。ブラウザ用の API キーは、HTTP リファラーと API の種類で制限してあることを前提にする（設定は Nao。STATUS.md の T11）。
  - 憲法 55 を次に直す。
    > 公開（P7）の後は、本番に当てる前に、本番の複製で適用を **SHOULD** 試す。

### KB-17 要修正・低: F1 の plan の範囲が、plan.md:251 と ROADMAP:62 で食い違う

- **該当箇所**: plan.md:251
- **指摘**
  - plan.md:251 の書き方
    - F1 の plan に、スキーマの方針・認証・CSRF・CI/CD を入れている。
    - そのうえで「F1 を実装して確かめてから固める」とする。
  - ROADMAP:62 の書き方
    - スキーマ・認証・CSRF は方針だけを書き、F2・F3 で確かめる。
    - CI/CD は T19 で扱う。
  - 憲法 185-186 の列挙にも、CI/CD は無い。
  - このままだと、F1 の specify と plan の材料が2つに割れる。M-21 の対応が、plan.md に及んでいない。
- **修正案**: plan.md:251 を ROADMAP:62 と同じ文にするか、「中身は ROADMAP.md の F1 を正とする」と書いて列挙を消す。

### KB-18 漏れ・低: T12・T14 を待つと、1つずつ進める流れ全体が止まる

- **該当箇所**: ROADMAP:35・45・47
- **根拠**
  - 次の機能の specify は、前の機能のマージの後に始める（憲法 157-158）。
  - plan の前に、F3 は T12、F5 は T14 が要る（ROADMAP:45・47）。
  - ROADMAP:35 が「F1 の間に進める」として挙げるのは、T4、T7〜T11 だけ。
  - T12 は iPhone の Safari と Android の Chrome での確認で（STATUS.md:106）、Nao のスマホが要る。それなのに、STATUS.md では「誰: Claude」になっている（STATUS.md:90）。
- **修正案**
  - ROADMAP:35 を次に直す。
    > Nao の作業（T4、T7〜T11 など）は、F1 を作っている間に進める。T12・T14 は、F2 を作っている間に進める（実機は Nao のスマホ。手順は Claude が用意する）。
  - STATUS.md の T12・T14 の「誰」を「Claude と Nao」にする。

### KB-19 要修正・低: 範囲の変更と flow-forward の境目、ROADMAP の列を直す時期

- **該当箇所**: 憲法 158-159・183-184、ROADMAP:6-7・11-20
- **指摘**
  - 「範囲が変わるときは、先に ROADMAP.md を直してから spec を直す」は、マージ済みの spec を直すことも含むように読める。flow-forward（あとから書き換えない）とぶつかる。
  - ROADMAP の「状態」列と「spec」列を、いつ誰が直すかも書かれていない。
- **修正案**
  - 憲法 158-159 を次に直す。
    > 範囲が変わるときは、先に `ROADMAP.md` を直してから、作っている途中の機能の spec を直す（マージ済みの機能の spec は直さない）。
  - plan.md 第2章の「1. 設計」に足す。
    > specify の後に、ROADMAP の「状態」を作業中にし、「spec」列にディレクトリを書く。マージの PR で「完了」にする。

### KB-20 要判断・低: 関門2の Converged は、LOW の磨き込みが残っても止まる

- **該当箇所**: 憲法 171、plan.md:152
- **根拠**
  - converge は、LOW（小さな不足、磨き込み、害の少ない頼まれていない追加）が1件でもあれば、タスクを足し、Converged にしない（speckit-converge SKILL.md:186-188・208-238）。
  - 決定4で analyze の基準は緩めたが、converge は「Converged まで」のまま（憲法 171、plan.md:152）。
- **指摘**: implement と converge の往復が、LOW のために長引くおそれがある。
- **修正案**: Nao が決める。緩めるなら、憲法 171 を次に直す。
  > converge が Converged になった。または、残りが LOW だけになり、その一覧と見送る理由を PR の本文に書いた。

### KB-21 正しい: P4 のサイクルの順番と関門は、3つの文書で一致する

- 憲法 160-174、plan.md:141-155、CLAUDE.md:43-46 は、次の点で同じことを言っている。
  - 手順の順番（specify → … → converge）
  - 関門1・関門2の条件
  - チェックリストの印の分担
- 違うのは、KB-03（MEDIUM 以下）と KB-09（plan.md:144 に台帳への反映が無い）だけ。
- plan.md:150 の「テストを先に書く」は、憲法 VI（ドメインロジックのテストだけ）より広いが、矛盾はしない。

### KB-22 正しい: 「本文は日本語、見出しと記号は英語」は、スキルの動きに合う

- スキルが探す見出しと記号は、英語のまま残る。
  - `## Clarifications`・`### Session`（speckit-clarify SKILL.md:188-190）
  - `## Phase N: Convergence`（speckit-converge SKILL.md:216）
  - `FR-`・`SC-`（speckit-analyze SKILL.md:123）
  - `- [ ] T001 [P] [US1]`（speckit-tasks SKILL.md:153-168）
  - `CHK001`（speckit-checklist SKILL.md:152）
- 決定3（Issue #3）のとおりに運用できる。

### KB-23 正しい: テストのタスクは作られる

- tasks は、spec がテストを求めたときだけ、テストのタスクを作る（speckit-tasks SKILL.md:147、tasks-template.md:12）。
- 憲法 VI（119-121）が、spec にテストを求める文を書かせる。したがって、テストのタスクは作られる。
- ユーザーストーリーの中の順番（テスト → 実装）も、テンプレートと合う（tasks-template.md:182）。
- 抜けるのは、Foundational の段だけ（KB-15）。

### KB-24 正しい: 印の分担・feature.json・analyze の循環は解けている

- `[x]` の分担（R-04 の対応）は、次の2つと一致する。
  - implement が、requirements.md と `/speckit-checklist` の結果を分けて扱う書き方（speckit-implement SKILL.md:64-66）
  - チェックリストのテンプレート（checklist-template.md:8-9・41-42）
- feature.json は .specify/.gitignore:6 で git に無視されている。CLAUDE.md:45 の「git 管理外」は正しい。
- R-01・R-05 の対応で、analyze と converge が「関門が未達」や「staging で未確認」を CRITICAL にする循環は解けている。残りは、plan の Constitution Check（KB-06）と、ROADMAP 経由で spec に戻る項目（KB-05）。

### KB-25 正しい: 憲法の長さと読みやすさは許容範囲

- 大きさ: 203 行・約 18KB。MUST／MUST NOT が 55、SHOULD／SHOULD NOT が 9。
- 原則は6つで、調査メモの「4〜6」（research:63）に収まる。
- 用語の説明（11-21 行）があり、Nao にも読める。
- 毎回全文が読まれても、運用の妨げにはならない。
- 短くするなら（任意）: 手順の節（151-187 行）は analyze と converge の対象外なので、細部を plan.md 第2章に寄せられる。KB-01・KB-06・KB-07 の文を足すと長くなるので、足すときに合わせて削るとよい。

## 3. 総評と、最優先の3つ

- **総評**
  - spec-kit 1.4.7 の動きとの大きな衝突（ブランチ、見出し、`[x]` の分担、analyze の循環）は、前の2回のレビューの対応で解けている。F1 は、このままでも机の上では最後まで回る。
  - 残る問題は3つの種類に分かれる。
    1. 人の承認と、作業環境の外の作業（Nao の承認、マイグレーションの SQL、CI、撮影）を、サイクルのどこに置くか。
    2. スキルが読まないファイル（ROADMAP・差分台帳・architecture.md）に頼る確認。
    3. 9項目の決定の書き込み。
- **最優先の3つ**
  1. **KB-01（と KB-11）**: 関門1に「下書きの PR で、Nao が plan の選定を承認する」を足す。あわせて、チェックリストを Nao が判定できる量と形にする。これで、どの機能でも、実装の後の手戻りを防げる。
  2. **KB-02**: マイグレーションの SQL をどこで作るかを、F2 の前に決める。おすすめは、作業環境に `binaries.prisma.sh` を足して確かめること。決めないと、F2・F3・F5 の実装とテストが往復で止まる。
  3. **KB-03・KB-04**: 決定の書き込みを、マージの前に済ませる（「MEDIUM 以下」を「MEDIUM」に、plan.md:254、決定8の記録、承認日）。どれも1行の直し。
- **次に直すとよいもの**
  - KB-05: マージの後の項目を spec に入れない。
  - KB-06: plan の Constitution Check を、関門の除外に入れる。
  - KB-12: 新しいセッションでは、feature.json を作り直す。
