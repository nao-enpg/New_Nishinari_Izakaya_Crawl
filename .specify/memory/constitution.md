# 西成泥酔旅行 TS版（nishinari-next） Constitution

現行の Rails 版「西成泥酔旅行」を、React Router v8 + Cloudflare Workers + D1 で作り直す。この憲法は、
各機能の spec・plan・tasks・実装を判定する原則を定める。規範の強さは **MUST**（必ず）、
**MUST NOT**（してはならない）、**SHOULD** / **SHOULD NOT**（原則そうする／しない。外れるときは理由を
plan の Complexity Tracking に書く）で表す。Complexity Tracking に理由を書いた SHOULD からの外れは、
analyze と converge で違反として扱わない（承認は、関門1で Nao が確かめる）。

- 「台帳」は、現行仕様台帳 [docs/legacy/](../../docs/legacy/README.md) と差分台帳
  [docs/deviations.md](../../docs/deviations.md) を指す。「技術検証」は
  [docs/poc/2026-11-14-local-poc.md](../../docs/poc/2026-11-14-local-poc.md) の a〜h を指す。
- 用語
  - ドメインロジック: 画面や DB から切り離して確かめられる判断の処理（検索の条件、所有者の確認、
    並べ替えの位置の計算、移行データの変換など）。
  - E2E テスト: ブラウザを動かし、画面の操作から結果までを確かめるテスト（Playwright）。
  - upsert: 行があれば更新し、無ければ追加すること。
  - CSRF: ほかのサイトから、利用者が意図しない書き込みを送らせる攻撃。
  - SKU: Google Maps Platform の課金の単位。
  - Constitution Check・Complexity Tracking: 各機能の plan.md の欄。前者は憲法に合っているかの確認、
    後者は SHOULD から外れる理由を書く欄。
  - Converged: `/speckit-converge` が、spec・plan・tasks とコードの食い違いがもう無いと判定した状態。
  - サブエージェント: 別の文脈で動かす Claude。作った本人の思い込みを持ち込まずにレビューさせる。

## Core Principles

### I. Legacy Parity（現行との同等性と差分台帳）

- 利用者から見える振る舞い（機能・画面の構成・文言・URL・応答）は、現行仕様台帳のとおりに **MUST**
  作る。見た目は変わってよい（C-008）。
- 店・タグ・旅程表・ユーザーの番号は、現行の番号を **MUST** 引き継ぐ。URL に出る番号も変えない。
- 現行仕様台帳と違う振る舞いは、差分台帳に項目が **MUST** あり、その状態が「承認」か「承認済み」で
  **MUST** ある。承認待ち・要確認の項目は、その機能の clarify で Nao が決めてから plan を **MUST** 作る。
- spec は、`ROADMAP.md` でその機能の範囲にある現行仕様台帳の項目（routes.md の R 番号、screens.md の
  S 番号、behaviors.md の節など）を、どれも要件か差分台帳の ID に **MUST** 対応させ、その対応表を
  spec の `## Requirements` の下に `### Legacy Coverage（台帳との対応表）` として置く。対象の項目と
  指し方は `ROADMAP.md` の決まりに従う。
- 利用者から見える振る舞いの要件は、根拠にした現行仕様台帳の節か差分台帳の ID を **MUST** 示す。
  技術上の要件（スキーマ、移行の道具など）は、根拠（plan.md の章、技術検証、CLAUDE.md）を **SHOULD**
  示す。
- 差分台帳の X 表にあるものは、移植しては **MUST NOT**（そのコードと画面を作らない。その列のデータを
  移さない）。C 表・A 表の決定に基づいて、同じ名前の列や URL を新しく作るのはよい。
- この憲法で差分台帳の ID を引いている規則は、その項目が承認されていることを前提にする。項目が
  却下されたら、この憲法を改める。

理由: 利用者にとって同じサービスとして使えることが最優先で、違いは Nao が1件ずつ承認して決める
（plan.md 第0章「忠実度」）。台帳に無い違いは不具合として扱う。

### II. Data Integrity on D1（D1 でのデータの完全性）

- Prisma の `$transaction`（対話型・配列形式とも）を使っては **MUST NOT**。原子性が要る処理
  （並べ替え、削除、取り込み、親子の同時作成）は、`env.DB.batch([...])` か1本の SQL で **MUST** 書く。
  原子性をネストした書き込みに頼っては **MUST NOT**。
- `onDelete: Cascade` を使っては **MUST NOT**。子の行から親の行の順に、`batch()` で **MUST** 消す。
- D1 のマイグレーションは、`prisma migrate diff` で作った SQL（最初は `--from-empty`、以後は直前の
  スキーマから今のスキーマへ）を `migrations/` に置き、`wrangler d1 migrations apply` で **MUST**
  適用する。生成した SQL に親テーブルの `DROP TABLE` があれば、子の行と参照が変わらない形に手で直し、
  それをローカルの D1 のテストで **MUST** 確かめてから適用する（外部キーの参照の動作と、表の作り直しの
  手順は F2 の plan で決める）。
- マイグレーションは、1つ前の版のコードでも動く形（表や列の追加など）に **SHOULD** する
  （`scripts/deploy.sh` はコードより先にマイグレーションを当てる）。公開（P7）の後は、本番に当てる前に、
  本番の複製で適用を **SHOULD** 試す。
- データの取り込みは upsert で **MUST** 行い、同じ入力で何度流しても同じ結果になるようにする。行を
  決めるキーは、旧 DB の行は旧番号、新しく載せる店は place_id とする。1回の書き込みは原子的に行い
  （`batch()` か1本の SQL など。やり方は F2 の plan で決める）、途中で止まったら同じ取り込みを流し直して
  揃える。全件を消して入れ直しては **MUST NOT**。

理由: D1 アダプターでは Prisma のトランザクションとネストした書き込みに原子性が無く、外部キーの強制を
止められないため、テーブルの作り直しで子の行が消える（技術検証 c、plan.md 第1章）。

### III. Security & Privacy（セキュリティと個人情報）

- 利用者の要求でユーザーのデータ（旅程表、旅程表の店、お気に入り、プロフィール、セッション）を変える・
  消す操作では、その持ち主がログイン中のユーザーであることを **MUST** 確かめる。本人でないときの応答は
  差分台帳に従う（例: D-001 の 404）。新しく作る行の持ち主は、要求の値ではなく、ログイン中のユーザーに
  **MUST** する。定期ジョブと移行の取り込みは、利用者の要求ではないので対象外。
- 検索などの要求のパラメータは、許可したものだけを **MUST** 読む（D-024）。店名検索は、前後の空白を
  除き、LIKE のワイルドカード（`%` と `_`）を **MUST** エスケープする。
- 状態を変えるすべての要求に、CSRF 対策を **MUST** 入れる。方式は F1 の plan で決める
  （技術検証 d の Origin・Sec-Fetch-Site の確認を土台にする）。
- Firebase の ID トークンは、alg（RS256 だけ）・kid・aud・iss・exp・iat・sub・auth_time と
  `sign_in_provider`（google.com）を **MUST** すべて確かめ、未来の iat・auth_time を拒む（技術検証 d。
  `jose` はこれを確かめない）。セッション ID は D1 にハッシュだけを保存し、Cookie は `__Host-` で始まる名前にして、
  HttpOnly・Secure・SameSite=Lax を **MUST** 付ける。セッションを作る口は、JSON の要求だけを受け、
  ログインから5分以内（auth_time）の ID トークンだけを **MUST** 受け付ける（技術検証 d）。
- `/__/auth/*`（Google ログインの中継）は、中継先を設定の authDomain に固定し、リダイレクトをたどらず、
  `Cache-Control: no-store` を付け、GET と HEAD だけを通し、自サイトの Cookie と認証ヘッダーを中継先に
  渡さず、中継先の Set-Cookie をブラウザに渡さないことを **MUST** 守る（技術検証 d）。
- アプリが返す応答に、次のヘッダーを **MUST** 付ける（現行と同じ。external.md「ホスティングと
  セキュリティヘッダー」）: HSTS（2年・サブドメイン込み）、X-Frame-Options: SAMEORIGIN、
  X-Content-Type-Options: nosniff、Referrer-Policy: strict-origin-when-cross-origin。ただし `/__/auth/*` の
  中継の応答では、中継先のセキュリティヘッダーを上書きしない（技術検証 d）。中継先に Referrer-Policy が
  無いときは、strict-origin-when-cross-origin の代わりに `no-referrer` を付けてよい（中継の URL のクエリに
  Google の認可の値が入り、戻った画面の referrer に残らないように。F3 の research.md R-18）。
- サーバーだけが使う秘密情報（Cloudflare のトークン、旧 DB の接続情報、サーバー用の API キーなど）は、
  GitHub の environment の secret か Workers の secret（手元では、git が無視する `.dev.vars` など）に置く。
  `VITE_` で始まる変数とリポジトリに入れては **MUST NOT**。ブラウザ用の Maps API キーと Firebase の
  Web 設定は秘密ではなく、リファラーと API の種類の制限で守る（IV）。
- アプリが出すログと Workers Logs に、メールアドレス・Google アカウントの ID・利用者の緯度経度・
  セッション ID・Cookie・ID トークンを出しては **MUST NOT**（緯度経度の受け渡しの方式は、C-015 のとおり
  F4 で決める）。
- 旧 DB と staging・本番の D1 から書き出したファイルと、それから作ったファイル（移行データなど。
  メールアドレスや Google アカウントの ID を含む）は、git が無視する `.migration/` の下かリポジトリの外に
  だけ置き、使い終わったら消す。コミットしても、行の値をログに出しても **MUST NOT**。
- PR・Issue・リポジトリの記録（画面の撮影を含む）に、移行データと staging・本番の実データの値（名前、
  メールアドレス、旅程表名など）を載せては **MUST NOT**。画面の撮影は合成データで行い、実データでの確認は
  件数と合否だけを書く。

理由: 現行には他人の旅程表を操作できるバグと、他人のメールアドレスを推測できる検索のバグがあった
（D-001、D-002、D-024）。リポジトリは public で、旧 DB には実在する利用者のデータがある。

### IV. Google Maps Platform Terms & External APIs（Google の規約と外部 API）

- 無期限に保存してよいのは、place_id と自前のデータ（Nao が決めて入力した店名・紹介文・タグなど）
  だけで **MUST** ある。それ以外の Places API の応答の値（店名・住所など）を保存しては **MUST NOT**。
- 座標は、取得から 30 日を過ぎる前に **MUST** 取り直す。取り直せずに 30 日を過ぎた座標は、使わずに
  **MUST** 消す（C-007）。
- 写真・住所・営業時間は、保存もキャッシュもしては **MUST NOT**。表示のたびに Google から取得する。
- Places の情報や写真を出す画面には、Google のロゴと写真の撮影者を規約どおりに **MUST** 出す（C-011）。
- Places API は新版（Places API (New)）を **MUST** 使う。ブラウザ用の API キーは、HTTP リファラーと
  API の種類で制限してあることを前提にする（設定は Nao。STATUS.md の T11）。
- Google の有料の SKU の呼び出しを新しく足す・増やす機能は、plan に月の件数と費用の見積もり
  （月 500 PV の前提）を **SHOULD** 書く。無料枠を超える見込みなら、Nao の判断を得る。
- 外部 API（Google、Firebase）が失敗したり上限に達したりしても、その部分の表示を落とすだけにし、
  ページ全体を止めては **MUST NOT**。

理由: Google Maps Platform の規約が保存とキャッシュを禁じ、表示の義務を定めている。費用は月 500 PV
の見込みで、ほぼ Workers の $5 に収めている（`docs/poc/2026-11-14-cost-estimate.md`）。

### V. Bilingual ja/en（日本語と英語）

- 画面の文言は、日本語と英語の訳語として **MUST** 持つ。コードに直書きしては **MUST NOT**（D-007）。
- 言語は要求ごとに決め（D-023）、内部のリンクで言語の指定を **MUST** 保つ（D-008）。未知の言語の指定は、
  エラーにせず日本語で **MUST** 表示する（D-009）。`<html>` の `lang` に表示中の言語を **MUST** 付ける
  （C-016）。
- 店名・タグ・紹介文、規約・プライバシーポリシー、エラーページの英語版をどうするかは、
  差分台帳 Q-006 の決定に従う。

理由: 現行は日本語と英語に対応しており、訳の抜け・直書き・言語の指定が消えるバグがあった。

### VI. Test Coverage（テスト）

- 各機能の spec は、この原則のテストを求めることを **MUST** 書く（`/speckit-tasks` がテストのタスクを
  作るように）。tasks.md では、ドメインロジックのテストのタスクを、その実装のタスクより前に **MUST**
  置く。
- D1 に触る処理は、`@cloudflare/vitest-plugin` で workerd（Workers の実行環境）上のローカルの D1 に
  対して **SHOULD** テストする（Prisma や D1 をモックにしない）。`batch()` で原子性を持たせた処理は、
  途中の失敗で巻き戻ることを **MUST** テストする。
- III で持ち主を確かめる操作ごとに、他人と未ログインでは操作できないことを **MUST** テストする。
- 画面か HTTP の応答で確かめられるユーザーストーリーは、主な受け入れシナリオごとに Playwright の E2E
  テストを1つ以上 **MUST** 書き、現行仕様台帳から起こした期待（文言・URL・番号）を確かめる。画面の無い
  もの（移行の道具、定期ジョブ、API の呼び出し口）は、Vitest の結合テストで **MUST** 確かめる。
- E2E では Google と Firebase への通信を差し替えてよい。差し替え（テスト用の鍵、テスト用のログインなど）
  はテストの実行時だけ有効にし、staging と本番のビルドで使えては **MUST NOT**。使えないことを **MUST**
  テストする。

理由: 原子性・権限・現行との同等性は、壊れても画面からは気づきにくい（plan.md 第5章のリスク）。

## Technology & Platform Constraints

- 構成: React Router v8（フレームワークモード、SSR）・React 19・Vite と `@cloudflare/vite-plugin`、
  Cloudflare Workers（有料プランへの加入の時期は Nao が決め、それまでは Free。Free の上限に当たりそうな機能は、plan でそれを Nao に知らせる。`docs/STATUS.md` の T7）、D1（`--location apac`）、Prisma 7.10（`prisma-client` ジェネレータ、
  `@prisma/adapter-d1`）、Tailwind CSS v4 と shadcn/ui、Firebase Authentication（Google ログインだけ）と
  `jose` によるサーバー側の検証と D1 の自前セッション、Vitest と `@cloudflare/vitest-plugin`、Playwright。
  これらを別のものに替えるときは、この憲法を **MUST** 改める。ライブラリを足すときは、plan に理由を
  **SHOULD** 書く。フレームワークにある機能（loader・action・`useFetcher`、shadcn/ui の部品）で足りる
  ものに、自前の抽象化の層を **SHOULD NOT** 足す。
- Firebase は、Maps 用とは別のプロジェクトで、無料の Spark プランのまま使う。Identity Platform への
  アップグレードが要る機能を使っては **MUST NOT**。
- 直接の依存の版は、`package.json` で `^` を付けずに **MUST** 固定する。版の正は `package.json` で、
  依存の依存を置き換えるときだけ、`pnpm-workspace.yaml` の `overrides` に理由と外す条件を書く。
  plan.md と CLAUDE.md の版は目安。
- システム全体の設計の正は `docs/architecture.md`（F1 で作る）。F2 以降の plan はこれを読んで **SHOULD**
  合わせ、変えるときは同じ PR で `docs/architecture.md` を直す。
- Workers の制約（CPU 時間、静的ファイルは1ファイル 25MiB まで、Worker のバンドルの大きさ）を超えない
  ことを、plan で **SHOULD** 見積もる。

## Development Workflow & Quality Gates

この節の関門と手順は、Nao と Claude が PR で確かめる。plan の Constitution Check、`/speckit-analyze`、
`/speckit-converge` は、この節を spec・plan・tasks・コードの違反としても、満たしていない関門としても
扱わない（Constitution Check で照らすのは、Core Principles と Technology & Platform Constraints）。
例外は、spec.md の `Input` に `ROADMAP.md` の ID を書くこと（**MUST**）だけ。

- `ROADMAP.md` の1行が、1つの spec-kit の機能・1つのブランチ・1つの PR になる。前の機能がマージされて
  から、次の機能の specify を始める（並行して作らない）。範囲が変わるときは、先に `ROADMAP.md` を直して
  から、作っている途中の機能の spec を直す。マージ済みの機能の spec は直さない（flow-forward。下記）。
- 各機能は、specify → clarify → plan → checklist → tasks → analyze → implement → converge の順に進める
  （手順の詳細は `docs/plan.md` 第2章）。implement はフェーズごとに区切る。
- 関門1の前に、機能の PR を下書き（draft）で開く。本文には、analyze の結果と、plan で選んだもの
  （ライブラリ・方式、Complexity Tracking に書いた SHOULD からの外れ、無料枠を超える費用の見込み）と、
  チェックリストの項目を載せる。
- 関門1（設計。implement の前）: 次の4つがそろうまで、implement を始めない。
  - analyze を繰り返し、CRITICAL と HIGH が無い。MEDIUM は直したか、見送る理由を PR の本文に書いた
    （LOW は任意）。
  - 設計に関わっていないサブエージェントのレビューを反映した。
  - Nao が、PR の本文に載せた plan の選定を承認した。
  - Nao が、チェックリストの全項目に印を付けた（当てはまらない項目は、理由を書いて印を付ける）。
- チェックリストの印: `/speckit-checklist` で作ったチェックリスト（`checklists/` の下の、
  `requirements.md` 以外のもの）の項目を判定するのは Nao だけ。Nao は下書きの PR の本文で印を付け、
  Claude はその印だけをファイルの `[x]` に写す（Claude が自分の判断で付けない）。
  `checklists/requirements.md`（spec の書き方の自己点検）は、specify と clarify が更新してよい。この憲法が
  spec に求めるもの（技術上の要件とその根拠、テストを求める文、台帳との対応表）は、requirements.md の
  「実装の詳細を含まない」などの項目に反するものとしない。
- 関門2（実装。マージの前）: 次の4つがそろうまで、マージしない。
  - converge が Converged になった。または、残りが LOW だけで、その一覧と見送る理由を PR の本文に書いた。
  - CI で、型チェック・禁止パターンの検査・テスト（E2E を含む）・ビルドが通った。
  - 実装の中で出した文案（規約の追記など）を、Nao が承認した。
  - 独立したサブエージェントがコードをレビューし、Nao が PR を承認した。Nao が見るのは、PR の説明、
    CI の結果、主な画面の撮影（スマホとパソコンの幅 × 日本語と英語。合成データで撮る）。
- 実機と本物の API での確認（技術検証 d・e・f など）と、staging での Workers の制約の実測（CPU 時間など）
  は、マージの後に staging で行い、結果を `docs/staging-checks.md` に書く。P5 の統合検証でまとめて
  確かめる。機能の関門には含めない。そこで不具合が見つかったら、spec を作らない小さな修正の PR で直し、
  元の機能の ID を PR に書く。
- clarify で Nao の判断が要る質問には、おすすめを添える。答えは spec の `## Clarifications` に反映する。
  現行との違いに関わる答えは、差分台帳（状態と出典）にも反映する。
- 成果物（spec・plan・tasks・checklist など）の本文は日本語で書く。テンプレートの見出しと決まった記号
  （`## Clarifications`、`FR-001`、`US1`、`[P]` など）は英語のまま残す（spec-kit のスキルが見出しで節を
  探すため）。
- 作り終えた機能の `specs/<機能>/` は、マージした時点の記録として残し、あとから書き換えない
  （flow-forward）。マージの後の変更のうち、新しい振る舞いや範囲の変更（P5・P6 で見つかったものと、
  リリース後の改修を含む）は、`ROADMAP.md` に新しい行（F7 以降）を足して spec を作り、元の機能を参照する。
  - F1 の plan のうち、システム全体の設計（範囲は `ROADMAP.md` の F1 の欄）は `docs/architecture.md` に
    写し、そこを正として直し続ける。
  - 長く正として保つのは、台帳・`docs/architecture.md`・テスト・`ROADMAP.md`・`docs/staging-checks.md`
    である。

## Governance

- 機能の設計と実装では、この憲法がほかの取り決めより優先する。作業の手順・コマンド・環境の注意は
  `CLAUDE.md` に書き、その「必ず守ること」はこの憲法の要約とする。食い違ったら、この憲法を正として、
  PR で `CLAUDE.md` を直す。
- 改定は PR で行い、理由と、作成済みの spec への影響を書く。Nao の承認で確定する。
  - 版は semver（3つの数字の版）で付ける。原則の削除や意味の変更は1つ目、原則や節の追加・大きな拡張は
    2つ目、言い回しの修正は3つ目の数字を上げる。
  - spec-kit が作る Sync Impact Report（改定の影響のまとめ）は PR の本文に載せ、このファイルからは
    コミットの前に消す。
- MUST から外れる必要が出たときは、実装で外れずに、先にこの憲法を改める。SHOULD から外れるときは、
  plan の Complexity Tracking に理由を書き、関門1で Nao の承認を得る。
- 守られているかは、plan の Constitution Check、analyze、converge、PR のレビューで確かめる。

**Version**: 1.1.0 | **Ratified**: 2026-12-05 | **Last Amended**: 2026-12-15
