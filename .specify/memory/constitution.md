# 西成泥酔旅行 TS版（nishinari-next） Constitution

現行の Rails 版「西成泥酔旅行」を、React Router v8 + Cloudflare Workers + D1 で作り直す。この憲法は、
各機能の spec・plan・tasks・実装を判定する原則を定める。規範の強さは **MUST**（必ず）、
**MUST NOT**（してはならない）、**SHOULD** / **SHOULD NOT**（原則そうする／しない。外れるときは理由を
plan の Complexity Tracking に書く）で表す。
ここでの「台帳」は、現行仕様台帳 `docs/legacy/` と差分台帳 `docs/deviations.md` を指す。

## Core Principles

### I. Legacy Parity（現行との同等性と差分台帳）

- 機能・画面の構成・文言・URL は、現行仕様台帳のとおりに **MUST** 作る。見た目は変わってよい
  （C-008）。
- 店・旅程表・ユーザーの番号は、現行の番号を **MUST** 引き継ぐ。URL に出る番号も変えない。
- 現行仕様台帳と違う振る舞いは、差分台帳に項目が **MUST** あり、その状態が「承認」か「承認済み」で
  **MUST** ある。承認待ち・要確認の項目は、その機能の clarify で Nao が決めてから plan に進む。
- spec の要件のうち現行にあるものは、根拠にした現行仕様台帳の節を **MUST** 示す。現行に無いもの
  （追加改修）は、差分台帳の ID を **MUST** 示す。
- 差分台帳の X 表（移植しないもの）にあるコード・画面・列は、移植しては **MUST NOT**。

理由: 利用者にとって同じサービスとして使えることが最優先で、違いは Nao が1件ずつ承認して決める
（plan.md 第0章「忠実度」）。台帳に無い違いは不具合として扱う。

### II. Data Integrity on D1（D1 でのデータの完全性）

- Prisma の `$transaction`（対話型・配列形式とも）を使っては **MUST NOT**。原子性が要る処理
  （並べ替え、削除、取り込み、親子の同時作成）は、`env.DB.batch([...])` か1本の SQL で **MUST** 書く。
  原子性をネストした書き込みに頼っては **MUST NOT**。
- `onDelete: Cascade` を使っては **MUST NOT**。子の行から親の行の順に、`batch()` で **MUST** 消す。
- D1 のマイグレーションは、`prisma migrate diff`（直前のスキーマ → 今のスキーマ）で作った SQL を
  `migrations/` に置き、`wrangler d1 migrations apply` で **MUST** 適用する。生成した SQL に親テーブルの
  `DROP TABLE` があれば、子の行が消えない形に手で **MUST** 直す。
- データの取り込みは upsert で **MUST** 行う。全件を消して入れ直しては **MUST NOT**。

理由: D1 アダプターでは Prisma のトランザクションとネストした書き込みに原子性が無く、外部キーの強制を
止められないため、テーブルの作り直しで子の行が消える（技術検証 c、plan.md 第1章）。

### III. Security & Privacy（セキュリティと個人情報）

- 書き込みを伴うすべての操作で、対象の所有者がログイン中のユーザーであることを **MUST** 確かめる。
  本人でないときの応答は差分台帳に従う（例: D-001 の 404）。
- 検索などの要求のパラメータは、許可したものだけを **MUST** 読む（D-024）。店名検索は、前後の空白を
  除き、LIKE のワイルドカード（`%` と `_`）を **MUST** エスケープする。
- 状態を変えるすべての要求に、CSRF 対策を **MUST** 入れる。方式は F1 の plan で決める
  （技術検証 d の Origin・Sec-Fetch-Site の確認を土台にする）。
- Firebase の ID トークンは、alg・kid・aud・iss・exp・iat・sub・auth_time を **MUST** すべて確かめる。
  セッション ID は D1 にハッシュだけを保存し、Cookie には HttpOnly と Secure を **MUST** 付ける。
- Rails が既定で付けていたセキュリティヘッダー（HSTS は2年・サブドメイン込み）と同等のものを
  **MUST** 付ける。
- 秘密情報は GitHub か Cloudflare の Secrets で管理し、`VITE_` で始まる変数やリポジトリに入れては
  **MUST NOT**。
- 旧 DB から書き出した個人データ（メールアドレスなど）は、git が無視する `.migration/` の下にだけ置き、
  コミットしてもログに出しても **MUST NOT**。近い10件・地図のための緯度経度も、ログに残しては
  **MUST NOT**（C-015）。

理由: 現行には他人の旅程表を操作できるバグと、他人のメールアドレスを推測できる検索のバグがあった
（D-001、D-002、D-024）。リポジトリは public で、旧 DB には実在する利用者のデータがある。

### IV. Google Maps Platform Terms & External APIs（Google の規約と外部 API）

- 無期限に保存してよいのは、place_id と自前のデータだけで **MUST** ある。座標は 30 日以内に **MUST**
  更新し、期限切れの座標は使っては **MUST NOT**（C-007）。
- 写真・住所・営業時間は、保存もキャッシュもしては **MUST NOT**。表示のたびに Google から取得する。
- Places の情報や写真を出す画面には、Google のロゴと写真の撮影者を規約どおりに **MUST** 出す（C-011）。
- Places API は新版（Places API (New)）を **MUST** 使う。ブラウザ用の API キーは、HTTP リファラーと
  API の種類で **MUST** 制限する。
- 新たに有料の SKU を呼ぶ機能、または呼ぶ回数が増える機能は、plan で月の呼び出し回数と費用を見積もり、
  費用の試算（`docs/poc/2026-11-14-cost-estimate.md`）を **MUST** 更新する。
- 外部 API（Google、Firebase）が失敗したり上限に達したりしても、その部分の表示を落とすだけにし、
  ページ全体を止めては **MUST NOT**。

理由: Google Maps Platform の規約が保存とキャッシュを禁じ、表示の義務を定めている。費用は月 500 PV
の見込みでほぼ Workers の $5 に収めている（費用の試算 v0.2）。

### V. Bilingual ja/en（日本語と英語）

- 画面の文言は、日本語と英語の訳語として **MUST** 持つ。コードに直書きしては **MUST NOT**（D-007）。
- 言語は要求ごとに決め（D-023）、内部のリンクで言語の指定を **MUST** 保つ（D-008）。未知の言語の指定は、
  エラーにせず日本語で **MUST** 表示する（D-009）。`<html>` の `lang` に表示中の言語を **MUST** 付ける
  （C-016）。
- 店名・タグ・紹介文、規約・プライバシーポリシー、エラーページの英語版をどうするかは、
  差分台帳 Q-006 の決定に従う。

理由: 現行は日本語と英語に対応しており、訳の抜け・直書き・言語の指定が消えるバグがあった。

### VI. Test Coverage（テスト）

- ドメインロジック（検索の条件、所有者の確認、並べ替え、トークンの検証、移行データの変換など）は、
  実装の前に単体テストを書き、失敗することを **MUST** 確かめてから実装する。
- D1 に触る処理は、`@cloudflare/vitest-plugin` で workerd 上のローカルの D1 に対して **SHOULD**
  テストする（Prisma や D1 をモックにしない）。`batch()` で原子性を持たせた処理は、途中の失敗で
  巻き戻ることを **MUST** テストする。
- 書き込みを伴う操作ごとに、他人のユーザーでは操作できないことを **MUST** テストする。
- 各ユーザーストーリーの主な受け入れシナリオに、Playwright の E2E テストを **MUST** 1つ以上書く。
  現行仕様台帳から起こした期待（文言・URL・番号）を確かめる。Google と Firebase への通信は E2E では
  差し替えてよい。実機と本物の API での確認（技術検証 d・e・f など）は staging で行い、記録を残す。

理由: 原子性・権限・現行との同等性は、壊れても画面からは気づきにくい（plan.md 第5章のリスク）。

## Technology & Platform Constraints

- 構成: React Router v8（フレームワークモード、SSR）・React 19・Vite と `@cloudflare/vite-plugin`、
  Cloudflare Workers（有料プラン）、D1（`--location apac`）、Prisma 7.10（`prisma-client` ジェネレータ、
  `@prisma/adapter-d1`）、Tailwind CSS v4 と shadcn/ui、Firebase Authentication（Google ログインだけ）と
  `jose` によるサーバー側の検証と D1 の自前セッション、Vitest と `@cloudflare/vitest-plugin`、Playwright。
  構成要素を替えるときは、この憲法を **MUST** 改める。
- 依存の版は `package.json` で `^` を付けずに **MUST** 固定する。版の一覧は `package.json` と
  `docs/plan.md` が正で、この憲法には書かない。
- 新しい実行時の依存を足すときは、plan で理由を **MUST** 示す。フレームワークにある機能（loader・action・
  `useFetcher`、shadcn/ui の部品）で足りるものに、自前の抽象化の層を **SHOULD NOT** 足す。
- Workers の制約（CPU 時間、1ファイル 25MiB の静的ファイル）の中で動くことを、staging で **MUST**
  確かめる。

## Development Workflow & Quality Gates

- `ROADMAP.md` の1行（F1〜F6）を、1つの spec-kit の機能・1つのブランチ・1つの PR として作る。
  依存する機能がマージされてから **MUST** 始める。spec.md の `Input` に、ROADMAP の ID を **MUST** 書く。
  範囲が変わるときは、先に ROADMAP を直してから spec を直す。
- 各機能は、specify → clarify → plan → checklist → tasks → analyze → implement → converge の順に
  **MUST** 進める（手順の詳細は `docs/plan.md` 第2章）。
  - 関門1（設計）: analyze を繰り返し、CRITICAL と HIGH が無く、MEDIUM 以下は直したか見送る理由を
    書いた。設計に関わっていないサブエージェントのレビューを
    反映した。Nao がチェックリストに `[x]` を付けた。この3つがそろうまで、implement を始めては
    **MUST NOT**。
  - チェックリストの `[x]` は Nao だけが付ける。実装側が付けては **MUST NOT**。
  - implement はフェーズごとに区切り、テストを先に書く。
  - 関門2（実装）: converge が Converged になった。型チェック・禁止パターンの検査・テスト・ビルドが
    通った。独立したサブエージェントと Nao がコードをレビューした。この3つがそろうまで、マージしては
    **MUST NOT**。
- clarify で Nao の判断が要る質問には、おすすめを添える。答えは spec の `## Clarifications` と差分台帳に
  **MUST** 反映する。
- 成果物（spec・plan・tasks・checklist など）の本文は日本語で書く。テンプレートの見出しと決まった記号
  （`## Clarifications`、`FR-001`、`US1`、`[P]` など）は英語のまま **MUST** 残す（spec-kit のスキルが
  見出しで節を探すため）。
- 作り終えた機能の `specs/<機能>/` は、マージした時点の記録として残し、あとから書き換えない
  （flow-forward）。リリース後の変更は、新しい機能として spec を作り、元の機能を参照する。長く正として
  保つのは、現行仕様台帳・差分台帳・テスト・`ROADMAP.md` である。
- push の前に、CI と同じ検査を手元で **MUST** 流す。本番へのデプロイは main からだけ **MUST** 行う。

## Governance

- 機能の設計と実装では、この憲法がほかの取り決めより優先する。作業の手順やコマンドなどの実務は
  `CLAUDE.md` に書く。両者が食い違ったら、PR でどちらかを直す。
- 改定は PR で行い、理由と、作成済みの spec への影響を書く。Nao の承認で確定する。
  - 版は semver で付ける。原則の削除や意味の変更は MAJOR、原則や節の追加・大きな拡張は MINOR、
    言い回しの修正は PATCH。
  - Sync Impact Report は PR の本文に載せ、このファイルからはコミットの前に消す。
- MUST から外れる必要が出たときは、実装で外れずに、先にこの憲法を改める。SHOULD から外れるときは、
  plan の Complexity Tracking に理由を書き、機能の PR で Nao の承認を得る。
- 守られているかは、plan の Constitution Check、analyze、converge、PR のレビューで確かめる。
  各機能を始めるときに、この憲法が実情に合っているかを **SHOULD** 見直す。

**Version**: 1.0.0 | **Ratified**: 2026-12-04 | **Last Amended**: 2026-12-04
