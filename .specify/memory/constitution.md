# 西成泥酔旅行 TS版（nishinari-next） Constitution

現行の Rails 版「西成泥酔旅行」を、React Router v8 + Cloudflare Workers + D1 で作り直す。この憲法は、
各機能の spec・plan・tasks・実装を判定する原則を定める。規範の強さは **MUST**（必ず）、
**MUST NOT**（してはならない）、**SHOULD** / **SHOULD NOT**（原則そうする／しない。外れるときは理由を
plan の Complexity Tracking に書く）で表す。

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
  spec に置く。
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
  適用する。生成した SQL に親テーブルの `DROP TABLE` があれば、子の行が消えない形に手で **MUST** 直す。
  本番に当てる前に、本番の複製で適用を **SHOULD** 試す。
- データの取り込みは upsert で **MUST** 行う。全件を消して入れ直しては **MUST NOT**。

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
  `jose` はこれを確かめない）。セッション ID は D1 にハッシュだけを保存し、Cookie には HttpOnly・Secure・
  SameSite=Lax を **MUST** 付ける。
- 次のヘッダーを **MUST** 付ける（現行と同じ。external.md「ホスティングとセキュリティヘッダー」）:
  HSTS（2年・サブドメイン込み）、X-Frame-Options: SAMEORIGIN、X-Content-Type-Options: nosniff、
  Referrer-Policy: strict-origin-when-cross-origin。
- サーバーだけが使う秘密情報（Cloudflare のトークン、旧 DB の接続情報、サーバー用の API キーなど）は、
  GitHub の environment の secret か Workers の secret（手元では、git が無視する `.dev.vars` など）に置く。
  `VITE_` で始まる変数とリポジトリに入れては **MUST NOT**。ブラウザ用の Maps API キーと Firebase の
  Web 設定は秘密ではなく、リファラーと API の種類の制限で守る（IV）。
- アプリが出すログと Workers Logs に、メールアドレス・Google アカウントの ID・利用者の緯度経度を
  出しては **MUST NOT**（緯度経度の受け渡しの方式は、C-015 のとおり F4 で決める）。
- 旧 DB から書き出したファイル（メールアドレスなどを含む）は、git が無視する `.migration/` の下にだけ
  置き、使い終わったら消す。コミットしても、行の値をログに出しても **MUST NOT**。

理由: 現行には他人の旅程表を操作できるバグと、他人のメールアドレスを推測できる検索のバグがあった
（D-001、D-002、D-024）。リポジトリは public で、旧 DB には実在する利用者のデータがある。

### IV. Google Maps Platform Terms & External APIs（Google の規約と外部 API）

- 無期限に保存してよいのは、place_id と自前のデータだけで **MUST** ある。座標は 30 日以内に **MUST**
  更新し、期限切れの座標は使っては **MUST NOT**（C-007）。
- 写真・住所・営業時間は、保存もキャッシュもしては **MUST NOT**。表示のたびに Google から取得する。
- Places の情報や写真を出す画面には、Google のロゴと写真の撮影者を規約どおりに **MUST** 出す（C-011）。
- Places API は新版（Places API (New)）を **MUST** 使う。ブラウザ用の API キーは、HTTP リファラーと
  API の種類で **MUST** 制限する。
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
  Cloudflare Workers（有料プラン）、D1（`--location apac`）、Prisma 7.10（`prisma-client` ジェネレータ、
  `@prisma/adapter-d1`）、Tailwind CSS v4 と shadcn/ui、Firebase Authentication（Google ログインだけ）と
  `jose` によるサーバー側の検証と D1 の自前セッション、Vitest と `@cloudflare/vitest-plugin`、Playwright。
  これらを別のものに替えるときは、この憲法を **MUST** 改める。ライブラリを足すときは、plan に理由を
  **SHOULD** 書く。フレームワークにある機能（loader・action・`useFetcher`、shadcn/ui の部品）で足りる
  ものに、自前の抽象化の層を **SHOULD NOT** 足す。
- Firebase は、Maps 用とは別のプロジェクトで、無料の Spark プランのまま使う。Identity Platform への
  アップグレードが要る機能を使っては **MUST NOT**。
- 依存の版は `package.json` で `^` を付けずに **MUST** 固定する。版の正は `package.json` だけで、
  plan.md と CLAUDE.md の版は目安。
- Workers の制約（CPU 時間、静的ファイルは1ファイル 25MiB まで、Worker のバンドルの大きさ）を超えない
  ことを、plan で **SHOULD** 見積もる。

## Development Workflow & Quality Gates

この節の関門と手順は、Nao と Claude が PR で確かめる。`/speckit-analyze` と `/speckit-converge` は、
この節を spec・plan・tasks・コードの違反として扱わない。例外は、spec.md の `Input` に `ROADMAP.md` の
ID を書くこと（**MUST**）だけ。

- `ROADMAP.md` の1行が、1つの spec-kit の機能・1つのブランチ・1つの PR になる。前の機能がマージされて
  から、次の機能の specify を始める（並行して作らない）。範囲が変わるときは、先に `ROADMAP.md` を直して
  から spec を直す。
- 各機能は、specify → clarify → plan → checklist → tasks → analyze → implement → converge の順に進める
  （手順の詳細は `docs/plan.md` 第2章）。implement はフェーズごとに区切る。
- 関門1（設計。implement の前）: 次の3つがそろうまで、implement を始めない。
  - analyze を繰り返し、CRITICAL と HIGH が無い。MEDIUM 以下は直したか、見送る理由を PR の本文に書いた。
  - 設計に関わっていないサブエージェントのレビューを反映した。
  - Nao が `/speckit-checklist` のチェックリストの全項目に `[x]` を付けた（当てはまらない項目は、理由を
    書いて `[x]` にする）。
- チェックリストの印: `/speckit-checklist` で作ったチェックリスト（`checklists/` の下の、
  `requirements.md` 以外のもの）の `[x]` は Nao だけが付け、Claude は付けない。
  `checklists/requirements.md`（spec の書き方の自己点検）は、specify と clarify が更新してよい。
- 関門2（実装。マージの前）: 次の3つがそろうまで、マージしない。
  - converge が Converged になった。
  - CI（Actions の画面から手動で実行）で、型チェック・禁止パターンの検査・テスト（E2E を含む）・
    ビルドが通った。
  - 独立したサブエージェントがコードをレビューし、Nao が PR を承認した。
- 実機と本物の API での確認（技術検証 d・e・f など）と、staging での Workers の制約の実測（CPU 時間など）
  は、マージの後に staging で行い、結果を記録する。P5 の統合検証でまとめて確かめる。機能の関門には
  含めない。
- clarify で Nao の判断が要る質問には、おすすめを添える。答えは spec の `## Clarifications` に反映する。
  現行との違いに関わる答えは、差分台帳（状態と出典）にも反映する。
- 成果物（spec・plan・tasks・checklist など）の本文は日本語で書く。テンプレートの見出しと決まった記号
  （`## Clarifications`、`FR-001`、`US1`、`[P]` など）は英語のまま残す（spec-kit のスキルが見出しで節を
  探すため）。
- 作り終えた機能の `specs/<機能>/` は、マージした時点の記録として残し、あとから書き換えない
  （flow-forward）。リリース後の変更は、新しい機能として spec を作り、元の機能を参照する。
  - F1 の plan のうち、システム全体の設計（URL の互換表、スキーマの方針、認証と CSRF、i18n、
    環境変数、テストの基盤）は `docs/architecture.md` に移し、そこを正として直し続ける。
  - 長く正として保つのは、台帳・`docs/architecture.md`・テスト・`ROADMAP.md` である。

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
  plan の Complexity Tracking に理由を書き、機能の PR で Nao の承認を得る。
- 守られているかは、plan の Constitution Check、analyze、converge、PR のレビューで確かめる。

**Version**: 1.0.0 | **Ratified**: TODO(RATIFICATION_DATE): Nao が承認した日を入れる | **Last Amended**: 2026-12-04
