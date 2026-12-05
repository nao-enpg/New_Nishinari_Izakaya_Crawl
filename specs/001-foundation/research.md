# Research: 基盤と静的ページ（F1）

**Date**: 2026-12-05 | **Plan**: [plan.md](plan.md) | **Spec**: [spec.md](spec.md)

F1 の plan で決めることを、比べた案と理由つきで並べる。

- **S-01〜S-08**（選択）は、ROADMAP の「plan で比べて、関門1で Nao が承認」と、spec の Assumptions が Nao の判断に回したもの。おすすめを付けた。関門1で Nao が承認する。
- **R-01〜R-18**（技術の決定）は、Nao の判断が要らないもの。変えるときは、この表と `docs/architecture.md` を同じ PR で直す。

調べた資料（2026-12-05 時点）:

- Cloudflare: Workers の静的ファイルのヘッダー（`_headers` は Worker が作る応答には効かない）、Worker と静的ファイルの経路（静的ファイルに当たれば Worker は動かない）、Workers Logs（invocation logs は要求のメソッドと URL を記録する。切れる）、Tail Workers の要求の伏せ字（Cookie などを伏せるのは Tail の既定。Workers Logs で伏せるかは資料に無い）、Observability の料金（Free は1日 0.5GB、7日保存）。
- Google: GA4 の SPA の計測（`send_page_view: false` にしても、拡張計測の「ブラウザの履歴イベントに基づくページの変更」がオンだと page_view が自動で送られる。自前で送るときは、その設定をオフにする）。
- 技術検証: `docs/poc/2026-11-14-local-poc.md`（a・d・g・h）、試作のブランチ `poc/local`（`app/i18n/`、`workers/app.ts`）と `poc/ui`（藍の配色、shadcn/ui の設定）。

## Selections for Gate 1（関門1で Nao が承認するもの）

### S-01 フォント: BIZ UDPGothic を続けるか

- **おすすめ**: 続ける。Google Fonts から、太さ 400 と 700 だけを `display=swap` で読み込む。読めないときは端末の日本語フォント（ヒラギノ角ゴ、Noto Sans JP など）で出す。
- **理由**: 現行と同じ見た目（憲法 I）で、試作（poc/ui）でも藍の配色と合っていた。Google Fonts は日本語のフォントを文字の範囲ごとに分けて配るので、その画面に要る分だけを読み込む。
- **読み込み方**（独立レビューの R8 を受けて 2026-12-05 に足した）: `display=swap` が効くのはフォントのファイルだけで、Google Fonts の CSS を `<link rel="stylesheet">` でふつうに読むと、その CSS が届くまでブラウザは最初の描画を待つ（現行もこの読み方）。Google への通信が遅い・返ってこないときに画面全体が出ないのを避けるため（FR-028、憲法 IV）、CSS は描画を止めない読み方にする: `<head>` の小さなスクリプトが `<link rel="stylesheet">` を足し、JavaScript が無いときのために `<noscript>` に同じ `<link>` を置く。文字は先に端末のフォントで出て、届いたら BIZ UDPGothic に替わる（フォントのファイルが遅いときの `display=swap` と同じ見え方）。
- **比べた案**:
  - 端末のフォントだけにする: 通信は減るが、端末ごとに見た目が変わり、現行の見た目から離れる。
  - フォントのファイルを自分で配る: 日本語のフォントは1つの太さで数 MB あり、文字の範囲で分ける作業が要る。得るものに比べて手間が大きい。

### S-02 アイコン: Font Awesome を置き換えるか

- **おすすめ**: shadcn/ui の標準の lucide（`lucide-react`）に置き換える。現行で Font Awesome を使っているのは、お気に入りのハート（F4）だけ。X のロゴと、Google ログインのボタンの画像は、現行の SVG をそのまま使う（各社の決まりで、ロゴは公式の形を使う）。
- **理由**: Font Awesome Kit は、外部のスクリプトを毎回読み込む（Kit の ID が要り、読み込めないとアイコンが消える）。lucide は SVG を画面の HTML に埋め込むので、外部の通信が無く、使ったアイコンの分だけが入る。shadcn/ui の部品も lucide を前提にしている。
- **比べた案**: Font Awesome Kit を続ける（外部のスクリプトが残る。shadcn/ui の部品と2種類のアイコンが混ざる）。
- F1 の画面で使う lucide のアイコンは、フラッシュの種類ごとの印（S-02 とは別に R-08）。

### S-03 計測（Google アナリティクス 4）: どの環境で送り、どう数えるか

- **おすすめ（2つ）**:
  1. **本番だけで送る**。staging と手元とテストでは、計測のスクリプトを読み込まない。
  2. **page_view は自前で送る**。ページを開いたときと、サイト内で移動したときに、このサイトのコードが page_view を1回ずつ送る。合わせて、**P7（公開）の前に Nao が GA の管理画面で1か所の設定をオフにする**（「データストリーム → 拡張計測機能 → ページビュー → 詳細設定 → ブラウザの履歴イベントに基づくページの変更」）。オフにしないと、Google 側でも自動で送られて2回に数えられる。
- **理由**:
  1. staging と手元の操作が本番の数字に混ざらない。測定 ID は秘密ではないが、本番の設定にだけ書く。
  2. 自前で送ると、送る回数（1回の移動で1回）をテストで確かめられる（SC-007）。Google に任せると、送られるのは Google のスクリプトの中なので、テストで確かめられない。また、移動の直後はページの題名がまだ前のページのことがあり、Google 任せだと前の題名で記録されることがある。自前なら、題名が変わった後に送る。
- **比べた案**:
  - page_view を Google に任せる（拡張計測の既定）: GA の設定を変えなくてよいが、回数と題名をテストで確かめられない。
  - staging でも送る: 本番の数字に staging の操作が混ざる。staging 用に別の測定 ID を作る手もあるが、Nao の手間が増える。
- **確かめ方**: 自前の送信は E2E で数える（Google への通信は止めて、送ろうとした記録を数える）。本物の GA に届くことは、P7 の公開の後に Nao が GA のリアルタイムの画面で確かめる（spec の Assumptions）。

### S-04 staging の noindex

- **おすすめ**: staging の Worker が返すすべての応答に `X-Robots-Tag: noindex, nofollow` を付ける。`robots.txt` は、どの環境でも現行どおり全許可にする。
- **理由**: `robots.txt` で拒否すると、検索エンジンはページを読まないので noindex の指示も見えず、外部のリンクから URL だけが検索結果に載ることがある（Google の説明）。noindex のヘッダーなら確実に載らない。`robots.txt` を環境で変えずに済むので、作りも簡単。
- **補足**: 画像などの静的ファイルは Worker を通らないので、このヘッダーが付かない。staging のアクセス制限（Cloudflare Access。STATUS.md の T10）で守る。
- **比べた案**: staging の `robots.txt` で全拒否（上の理由で不確実）、`<meta name="robots">`（HTML にしか付けられない）。

### S-05 言語の指定の細かい規則

- **おすすめ**:
  - 有効なのは小文字の `ja` と `en` だけ。指定が無い・空・大文字（`EN`）・それ以外は、日本語にする（エラーにしない。D-009）。
  - `?locale=` が2つ以上あるときは、**最後の値**を使う（現行の Rails と同じ）。最後の値が無効なら日本語。
  - サイト内のリンクには、**いつも** `?locale=<表示中の言語>` を付ける。日本語のときも `?locale=ja` を付ける（現行の `default_url_options` と同じ）。
  - 言語の切り替え（JP / EN）は、今のページの URL の `locale` だけを置き換え、ほかのクエリを残す（D-008）。
- **理由**: 現行の URL の形と同じにする（憲法 I）。大文字を英語として受けるような推測はしない（このサイトのリンクは小文字しか作らないので、大文字は手で打ったときだけ）。
- **比べた案**: 大文字小文字を区別しない（`EN` を英語にする）。現行では 500 になる入力なので、どちらでも現行より良くなる。規則を単純にするため区別する案をおすすめにした。
- 細かい表は [contracts/locale.md](contracts/locale.md)。

### S-06 apple-touch-icon（ホーム画面に置いたときのアイコン）

- **おすすめ**: OGP 画像（`ogp.png`）の右のジョッキの絵を切り出し、黒の地で 180×180 の PNG にする。favicon は現行の `favicon.ico`（同じジョッキの絵）をそのまま使う。
- **理由**: 現行の favicon と同じ絵で、OGP 画像から十分な大きさで取れる。favicon（16×16）を拡大すると粗くなる。
- **比べた案**: favicon を拡大する（粗い）、サイト名の文字で作る（現行に無いデザインを足すことになる）。
- できたものは PR の撮影と一緒に見せる。

### S-07 Workers Logs に何を記録するか

- **おすすめ**: Cloudflare が自動で残す要求のログ（invocation logs）を**切り**、Worker が要求ごとに1行、許可した項目だけのログを出す。項目は、メソッド、パス（クエリを除く）、表示言語、状態コード、処理時間、Cloudflare の拠点と国（`colo`・`country`）。失敗したときは、エラーの種類とメッセージと場所（スタック）を出す。
- **理由**: invocation logs は、要求の URL（クエリを含む）と要求のヘッダーを記録する。Cookie などを伏せるかどうかは Workers Logs の資料に書かれておらず、F1 でも計測の Cookie（`_ga`）が送られてくる。F3 以降はセッションの Cookie、F4 では検索のクエリが加わる。憲法 III が禁じる値（Cookie・セッション ID・利用者の緯度経度など）を確実に残さないために、自動のログに頼らず、記録する項目をこちらで決める。
- **比べた案**: 自動のログのまま、URL とヘッダーに禁じる値を入れないよう気を付ける（Cookie はブラウザが必ず送るので防げない）。
- **影響**: 要求ごとの CPU 時間は、ログではなく Workers の metrics の画面で見る（P50・P99 など）。Free プランの CPU 10ms の確認（マージの後）はそこで行う。ログの `ms` は壁時計で、Workers は計算の間は時計が進まないため、入出力の無い F1 の画面ではほぼ 0 になる（D1 や外部を待つ F2 以降で意味を持つ）。
- 失敗のログは、React Router の既定（`console.error` でエラーをそのまま出す。404・405 のメッセージには URL のクエリが入る）を使わず、`app/entry.server.tsx` の `handleError` で許可した項目だけを出す（contracts/http.md、data-model.md の `ErrorLog`）。
- 差分台帳 C-015（F4。近い10件の緯度経度をログに残さない）の案の1つ「呼び出しのログを止める」は、invocation logs を切ることで F1 で済む見込み。`console.log` の行の付加情報に要求の URL が付かないことを、マージの後に staging で確かめる（quickstart.md の5）。付くなら、F4 の前に「座標を URL に載せない」案に切り替える。F4 では、Worker が出す1行のログに座標を入れないことも確かめる。

### S-08 トップと問い合わせの背景画像の軽くし方

- **おすすめ**: 現行の `top_small.jpg`（6691×4461、2.9MB）から、幅 1280 と 2560 の2種類を、AVIF と JPEG で作ってリポジトリに入れる（計4ファイル）。画面の幅で選び、AVIF を読めないブラウザには JPEG を出す。カードの背景（640 幅、各 200KB 前後）も AVIF と JPEG にする。変換は1回だけ行い、手順を `public/images/README.md` に書く（ビルドのたびには変換しない）。
- **理由**: 4G の回線でもトップが3秒以内に見える（SC-006）。見た目は同じ写真のまま。ビルドに画像の変換の道具を足すと、依存とビルドの時間が増える。
- **比べた案**: Cloudflare Images で配信のたびに変換する（有料の機能で、設定が増える）、WebP（AVIF より大きい。今のブラウザは AVIF を読める）。
- 目安: 幅 1280 の AVIF で 200KB 以下、2560 で 500KB 以下（実装で確かめ、超えたら画質を下げる）。

## Technical Decisions（Nao の判断が要らないもの）

### R-01 ディレクトリ構成

- **決定**: 雛形（`app/`、`workers/`、`test/`）を続け、`e2e/`（Playwright）と `test/node/`（Node で動くテスト）を足す。画面の部品は `app/components/`（shadcn/ui は `app/components/ui/`）、訳語は `app/i18n/`、日本語だけの本文（規約・プライバシーポリシー）は `app/content/`、サーバーだけのコードは `*.server.ts`。詳しくは [plan.md](plan.md) の Project Structure と `docs/architecture.md`。
- **理由**: React Router のフレームワークモードの標準の置き方と、試作（poc/local・poc/ui）の置き方に合わせる。
- **比べた案**: 機能ごとのディレクトリ（`app/features/<機能>/`）。画面が少ないうちは分けると探しにくい。

### R-02 Worker の入口の順序

- **決定**: Worker の入口で次の順に処理する（実装では、順序を `workers/handler.ts` の `handleRequest` に書き、`workers/app.ts` はそれを呼ぶだけにした。テストで React Router の代わりを渡せるように）。
  1. HTTP の要求は HTTPS へ転送する。GET・HEAD は 301、それ以外は 308（方法と本文を保つ。現行の Rails 7.1 の `force_ssl` と同じ）。手元の `localhost`・`127.0.0.1` は除く。
  2. `/__/auth/*` は Google ログインの中継へ渡す（F3 で作る）。F1 ではこの分岐を作らず、`/__/auth/*` もほかの URL と同じく 3 で 404 になる。中継の応答では、中継先のセキュリティヘッダーを上書きしない（憲法 III。中継先に無いものを足すかは F3 で決める）。
  3. React Router に渡す。
  4. 応答（1 の転送、3 の応答、F3 の 403 を含む）にセキュリティヘッダーを付け（R-03）、要求のログを1行出す（S-07）。
- 入口の関数は `APP_ENV` を引数で受ける。Workers 上の Vitest では `env` が手元の値に固定されるので、テストで local・e2e・staging・production の値を渡して確かめるため。
- React Router の中の失敗は `app/entry.server.tsx` の `handleError` が、入口で捕まえた失敗は入口が、同じ形の失敗のログを出す（S-07）。
- **理由**: ヘッダーを1か所で付ければ、どの画面・API にも付け忘れが無い。中継だけは中継先のヘッダーを変えない（憲法 III、技術検証 d）。HTTPS への転送は、Cloudflare の「Always Use HTTPS」（ドメインの設定。P7 で確かめる）でも行うが、Worker でも行って二重に守る。ただし静的ファイル（画像など）は Worker を通らないので、その HTTP の要求を HTTPS へ移すのは「Always Use HTTPS」だけになる（staging は `workers.dev` の既定で HTTPS に移る。マージの後に quickstart.md の5で確かめる）。
- **比べた案**: React Router の middleware でヘッダーを付ける（React Router を通らない応答（中継など）と分けやすいが、React Router が返す前に失敗した応答に付け漏れる）。

### R-03 セキュリティヘッダー

- **決定**: Worker が返す応答に、`Strict-Transport-Security: max-age=63072000; includeSubDomains`、`X-Frame-Options: SAMEORIGIN`、`X-Content-Type-Options: nosniff`、`Referrer-Policy: strict-origin-when-cross-origin` を付ける（現行の Rails の値）。staging では `X-Robots-Tag: noindex, nofollow` も付ける（S-04）。静的ファイル（画像・CSS・JS）には、`public/_headers` で同じ4つを付ける（`_headers` は Worker が作る応答には効かないので、両方に書く）。
- **理由**: FR-026、憲法 III。HSTS の preload は現行に無いので付けない。
- CSP（Content-Security-Policy）は現行に無く、F1 では付けない。付けるなら差分台帳に足して別に決める（計測の inline のスクリプトに nonce が要る）。

### R-04 i18n（自前の型付き辞書）

- **決定**（技術検証 g を土台にする）:
  - `app/i18n/ja.ts` を正とし、`app/i18n/en.ts` は `satisfies Messages`（ja と同じ形）にする。en にキーが欠けると型チェックで失敗する（FR-011）。
  - キーは現行の訳語のキー（`header.login`、`static_pages.top.description` など）をそのまま使い、台帳と突き合わせやすくする。識別子に使えない文字は `_` に置き換える（`static_pages.contact.e-mail` → `e_mail`）。直書きを訳語にしたもの（D-007）は、使う場所のキーの下に足す（例: `static_pages.contact.email_placeholder`）。同じ文言の訳語が既にあれば、それを使う（例: カードの aria-label「呑みに行く」は `static_pages.top.izakaya`）。
  - 画面では `useT()`（表示中の言語の辞書を返す）で `t.header.login` のように読む。フックを使えない所（`meta` など）では `messages[locale].meta.description` のように読む。キーを文字列で渡さないので、存在しないキーも型で分かる。どちらも道筋を省略せずに書く（未使用の訳語のテストがこの書き方を探す）。種類で引く `flash.types` だけは例外（data-model.md）。
  - 表示言語は、要求の URL だけで決める（`getLocale(url)`）。サーバーでもブラウザでも、エラーページでも、同じ関数で決まる（loader に頼らない）。
  - 文言に値を差し込む必要が出たら（F3 以降）、辞書の値に関数を許す（`Shape<T>` を広げる）。F1 では要らない。
  - 規約・プライバシーポリシーの本文は、日本語だけの本文として `app/content/` に置く（Q-006。辞書には入れない）。英語の画面では、その本文を囲む要素に `lang="ja"` を付ける（読み上げが日本語として読むように）。同じく「Welcome to DEEP OSAKA」には、日本語の画面で `lang="en"` を付ける。
  - 使われていない訳語（FR-013）は移さない。辞書のキーが画面のコードで使われていることをテストで確かめる（未使用のキーがあると失敗する）。
- **理由**: T1 の決定。ライブラリ（i18next など）は版が衝突した（技術検証 g）。
- **比べた案**: キーを文字列で渡す `t("header.login")`（型を付けるには複雑な型が要る）。

### R-05 言語を保つリンク

- **決定**: サイト内のリンクは `LocaleLink`（React Router の `Link` に `?locale=` を足す小さな部品）で作る。言語の切り替えは `withLocale(今の URL, 言語)`。
- **理由**: D-008。リンクごとに付け忘れないよう、部品で強制する（憲法「自前の抽象化の層を足さない」の例外として、D-008 を防ぐのに要る最小の部品）。
- テストで、F1 の画面のすべての内部リンクに表示中の言語が付いていることを確かめる。

### R-06 レイアウトとテーマ

- **決定**:
  - `app/root.tsx` の `Layout` が、`<html lang>`、`<head>`（R-09）、ヘッダー、フラッシュの表示場所、本文を出す。フッターはトップの画面だけが出す（FR-001）。
  - 配色は藍（技術検証 h）。shadcn/ui の CSS 変数に、試作の値をそのまま使う。ダークは OS の設定だけで切り替える（`@custom-variant dark (@media (prefers-color-scheme: dark))`、`color-scheme: light dark`）。サイトでの切り替えのボタンは作らない（現行に無い）。
  - ヘッダーは、現行の透明の地をやめ、背景つき（`bg-background/90` と境界線）にする（D-019 の修正。ライトでも読める）。
  - 写真の上の文字（トップの見出し・説明・カード、問い合わせの枠）は、写真がどんな色でも読めるよう、文字の下に半透明の地を敷く。地の色と濃さは、白と黒の両方の写真を仮定しても 4.5:1 以上になる値にする（R-13 のテストで確かめる）。
  - shadcn/ui の設定は試作（poc/ui）と同じ（style `radix-nova`、`iconLibrary` は lucide、別名は `~/components` など）。部品は使うものだけ入れる: Button、Card、Input、Textarea、Label、Alert。
- **理由**: C-008、D-019、FR-005。

### R-07 環境変数と Workers の設定

- **決定**:
  - `wrangler.jsonc` の `vars`（環境ごと。秘密ではない値）:

    | 変数 | 手元（最上位） | e2e | staging | production |
    | --- | --- | --- | --- | --- |
    | `APP_ENV` | `local` | `e2e` | `staging` | `production` |
    | `GA_MEASUREMENT_ID` | （無し） | `G-E2ETEST000`（偽物。通信は止める） | （無し） | `G-9MPR30BKGN` |

  - E2E 用に `env.e2e` を足す（デプロイしない。`scripts/deploy.sh` は staging と production しか受けない）。偽の測定 ID は、計測のコードを E2E で動かすためだけに使う。
  - `observability.logs.invocation_logs: false`（S-07）を、すべての環境に書く（wrangler の `env` は `observability` を引き継ぐが、約束をテストで確かめやすいよう明示する）。`vars` と `d1_databases` は引き継がないので、`env.e2e` にも書く（D1 は最上位と同じ手元のもの）。
  - 値は `import { env } from "cloudflare:workers"` で読む（試作と同じ）。読むのはサーバーだけのコード（`*.server.ts` と `workers/`）。
  - F1 で秘密情報は使わない。F3 以降の秘密は Workers の secret（手元は `.dev.vars`）に置き、`VITE_` で始まる変数は使わない（憲法 III）。
- **理由**: GA を本番だけにする（S-03）、noindex を staging だけにする（S-04）。設定の約束は、設定ファイルを読むテスト（Node）で確かめる（本番だけに測定 ID があること、すべての環境で invocation logs が切れていること）。

### R-08 フラッシュ

- **決定**:
  - 種類は4つ（`success`・`danger`・`notice`・`alert`。現行の名前）。種類ごとに、色・lucide の印・読み上げの役割を変える（成功と通知は `role="status"`、失敗と警告は `role="alert"`）。色だけに頼らない（印と役割でも見分けられる）。
  - 送り方: 操作の後の応答で、`flash` という Cookie に「種類」と「文言のキー」（辞書の `flash.messages` の下のキー。例 `success:logout`）だけを入れる（文言そのものは入れない）。種類の読み上げの名前は `flash.types` に置き、文言と分ける。次の画面の root の middleware が読み、表示中の言語の文言で出し、同じ応答で Cookie を消す。Cookie は `Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=60`。
  - 知らない種類やキーの Cookie は無視する（自分で書き換えても、決まった文言しか出ない）。署名は付けない（秘密の値が要らず、守るものも無い）。
  - 読む関数は、許すキーの一覧を受け取る（テストで任意のキーを試せるように）。F1 では `flash.messages` が空なので、どの Cookie も無視される。
  - F1 では仕組みと部品のテストだけ。使い始めるのは F3（ログアウト）。
- **理由**: D-020、FR-003、FR-034。文言をキーで渡すので、表示する言語は次の画面の言語になる。

### R-09 `<head>` とメタ情報

- **決定**: 各画面の `meta` を、共通の関数（`buildMeta`）で作る。`<title>` は表示言語のサイト名だけ（1つ）、description、OGP（site_name・title・type・url・image・locale）、X のカード、canonical（`<link rel="canonical">`）。URL は「要求のオリジン＋開いたパスとクエリ」（現行の `request.original_url`）。オリジンは root の loader が要求から返す（環境ごとに違うので、設定に書かない）。favicon と apple-touch-icon は root の `links`。
- **理由**: FR-019〜FR-021、D-021、D-022。React Router の `<Meta>` と `<Links>` は `<head>` の中に出るので、本文に混ざらない。
- テストで、`<title>`・description・canonical・og:url が1つずつで、`<head>` の中にあることを確かめる。

### R-10 計測（GA4）の作り

- **決定**: root の loader が、`GA_MEASUREMENT_ID` があるときだけそれを返す。`Layout` は、それがあり、かつエラーページでないとき（`useRouteError()` が無いとき）だけ `gtag.js` を `async` で読み、`gtag('config', ID, { send_page_view: false })` を出す。`Analytics` 部品は `App`（root の既定の書き出し。エラーページでは描かれない）に置き、場所（パスとクエリ）が変わるたびに1回 `gtag('event', 'page_view', { page_location, page_title })` を送る（最初の表示も含む）。読み込めなくても（広告ブロックなど）、画面は動く（FR-028）。
- **理由**: S-03。
- エラーページ（404・500）では `gtag.js` を読み込まず、送らない（現行の 404・500 は静的なページで、計測を読み込んでいない。現行どおり）。

### R-11 エラーページ

- **決定**: 存在しない URL は、最後に置いた「すべてに当たる」経路（`*`）が 404 を投げ、root の `ErrorBoundary` がサイトの枠で出す。サーバーの失敗は 500 で同じ枠に出す。文言は表示言語で、戻るリンクはトップ（言語を保つ）。本番のビルドでは、失敗の詳細（メッセージ・スタック）を画面に出さない。staging と e2e も同じ本番のビルド（`vite build`）なので同じく出さない。詳細を出すのは手元の開発サーバー（`pnpm dev`）だけ。失敗はログに出す（S-07）。
- 経路は大文字と小文字を区別する（`caseSensitive: true`。React Router の既定は区別しない）。`/Contact` は 404（現行の Rails と同じ）。
- GET・HEAD 以外の要求で、その画面に action が無いとき、React Router は 405 を返す。現行の Rails はルートが無く 404 なので、`app/entry.server.tsx` の `handleRequest` で 405 を 404 にし、`ErrorBoundary` は 404 と同じ文言で出す。
- エラーページの文言は、404（405 を含む）と、それ以外（500 など）の2種類。現行の 422（書き込みの拒否）に当たる 403 は、F3 で CSRF の確認を作るときに足す。
- 失敗のログは `app/entry.server.tsx` の `handleError`（描画の `onError` も同じ関数）で出す（S-07）。
- 500 を E2E で確かめるため、E2E の環境（`APP_ENV=e2e`）でだけ失敗する経路 `/__e2e/server-error` を置く。ほかの環境では 404 を返す。staging と本番で 404 になることをテストで確かめる（憲法 VI）。判定は `APP_ENV` を引数で受ける関数にし、テストで4つの値を渡す。
- **理由**: FR-017、C-013、Q-006。

### R-12 テストの基盤

- **決定**:
  - **Vitest（Workers 上）** `test/`: 言語の規則・リンク・辞書、セキュリティヘッダーと HTTPS の転送、ログの項目、フラッシュ（部品を HTML に描いて、4種類の違いを確かめる）、E2E 用の経路が本番で閉じていること。部品のテストのため `include` に `*.test.tsx` を足す。
  - **Vitest（Node 上）** `test/node/`: 設定ファイル（`wrangler.jsonc`）の約束、配色のコントラストの計算（R-13）。`vitest.scripts.config.ts` の `include` に足し、`pnpm test` で一緒に流す。
  - **Playwright** `e2e/`: E2E 用のビルド（`CLOUDFLARE_ENV=e2e`）を `vite preview`（workerd）で動かし、Chromium で開く。受け入れシナリオごとに1つ以上（FR-032）。ライト／ダーク × 日本語／英語は、Playwright の `colorScheme` と URL で切り替える。外部（Google Fonts・GA・Google フォーム）への通信は止めるか差し替える。
  - **画面の撮影**: `pnpm screenshots`（`playwright test --project=screenshots`）が、Playwright の別の project（`screenshots`。ふだんの `pnpm test:e2e` は `--project=chromium` で流すので含まない）で F1 の画面を撮り、`specs/001-foundation/screenshots/` に JPEG で保存する。スマホ幅（390×844、DPR 2、ページ全体）でトップ・問い合わせ・規約・プライバシー・404・500、PC 幅（1280×800）でトップと問い合わせ。それぞれライト／ダーク × 日本語／英語。保存先は環境変数で変えられる（後の機能でも使う）。
  - **ブラウザ**: CI は `playwright install --with-deps chromium` で `@playwright/test` と同じ版を入れる。この作業環境（クラウドのセッション）では、入っている Chromium の版が違うので、環境変数 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` で場所を指定して使う。動くかを実装で確かめ、CLAUDE.md に書く（FR-031）。
- **理由**: 憲法 VI、FR-031〜FR-035。E2E はビルドしたもので流す（本番と同じく、失敗の詳細を出さないことを確かめられる）。

### R-13 コントラストの自動の検査

- **決定**: 2つを組み合わせる。
  1. **配色の計算**（Node の Vitest）: `app/app.css` の藍の CSS 変数（OKLCH）を読み（OKLCH から sRGB への変換は CSS Color 4 の式をテストの中に書く。依存を足さない）、ライトとダークのそれぞれで、文字と地の組（`foreground` と `background`、`primary-foreground` と `primary`、`muted-foreground` と `background` など、使う組を表にする）のコントラスト比を計算し、4.5:1 以上（大きな文字だけの組は 3:1 以上）を確かめる。写真の上の半透明の地は、写真が真っ白と真っ黒の両方の場合で計算する。
  2. **画面での検査**（E2E）: `@axe-core/playwright` の `color-contrast` の規則で、F1 の各画面をライトとダークで検査し、違反が0件であることを確かめる。
- **理由**: FR-035、SC-003。axe は写真の上の文字を判定できない（「要確認」になる）ので、1 で補う。
- 依存を1つ足す（`@axe-core/playwright`。開発時だけ）。

### R-14 静的ファイル

- **決定**: `public/` に置き、Cloudflare の静的ファイルの配信に任せる（Worker を通らない。CPU を使わない）。`public/images/`（背景・カード・OGP・X のロゴ・Google のボタン）、`public/favicon.ico`、`public/apple-touch-icon.png`、`public/robots.txt`（全許可）、`public/_headers`（R-03）。現行の `eyecatch.gif`・`top.jpg`・`/up` は作らない（FR-018）。画像の作り方の手順書 `public/images/README.md` は、`public/.assetsignore` で配らない。
- **理由**: FR-024、FR-025。

### R-15 Workers Free（CPU 10ms）への収め方

- **決定**: F1 の画面は、D1 にも外部にも問い合わせない。loader は root の1つだけ（オリジン・測定 ID・フラッシュを返す。計算だけ）。辞書と規約の本文はバンドルに入れる（読み込みの処理が無い）。静的ファイルは Worker を通らない。
- **見積もり**: React の SSR の CPU は、このくらいの画面で数 ms（Cloudflare の資料では SSR はふつう 10〜20ms とあるが、F1 は DB も外部の通信も無い）。本当の値は、マージの後に staging の metrics で見る。10ms を超えて 1102 のエラーが出たら、Nao に知らせ、有料プランへ上げるか、画面の作りを軽くするかを決めてもらう（T7。加入の時期は Nao が決める）。
- **比べた案**: 静的なページを事前に描いて静的ファイルにする（prerender）。言語がクエリ（`?locale=`）で決まるので、静的ファイルでは言語を切り替えられない。

### R-16 依存を足す

- **決定**: F1 で足すのは次のとおり。版は実装のときに、公開から1日以上たった版を `^` なしで固定する（CLAUDE.md）。2026-12-05 時点の候補を括弧に書く。
  - `radix-ui`（1.8.1）、`class-variance-authority`（0.7.1）、`cn`（0.5.2）、`lucide-react`（1.87.0）、`tw-animate-css`（1.4.0）、`shadcn`（4.24.1。CSS の読み込みと部品の追加に使う。ビルドのときだけなので devDependencies）: shadcn/ui の部品（試作 poc/ui と同じ組み合わせ）。
  - `@axe-core/playwright`（4.14.1）: R-13。
  - `jsonc-parser`（3.3.1。開発時だけ）: `wrangler.jsonc`（コメントと末尾のカンマがある）を設定のテスト（R-07）で読むため。
- shadcn/ui の部品の追加（`pnpm dlx shadcn add`）は `ui.shadcn.com` に届く環境で行う。届かなければ、試作（poc/ui）の部品を写し、足りない部品は CI か Nao の PC で足す（CLAUDE.md）。

### R-17 スキーマ・認証・CSRF の方針（F2・F3 で確かめる）

- **スキーマ**（F2）: Prisma のスキーマは `prisma/schema.prisma`。現行の番号を引き継ぐ。連鎖削除とトランザクションを使わず、原子性は `env.DB.batch()`。Google の規約で保存してよいのは place_id と自前のデータと30日以内の座標だけ。
- **認証**（F3）: Firebase Authentication の Google ログイン。`/__/auth/*` を同じオリジンで中継する（R-02）。サーバーで ID トークンを `jose` で確かめ（憲法 III の項目すべて）、D1 に自前のセッションを作る。Cookie は `__Host-session`（HttpOnly・Secure・SameSite=Lax）、D1 にはハッシュだけ。期間は F3 で決める（C-009）。
- **CSRF**（憲法 III で F1 の plan が決める）: 状態を変える要求（GET・HEAD 以外）は、Worker の入口で、`Origin` がサイトのオリジンと一致するか、`Origin` が無いときは `Sec-Fetch-Site: same-origin` であることを確かめ、違えば 403 を返す。どちらのヘッダーも無い要求も 403。セッションの Cookie の SameSite=Lax と合わせて二重に守る。セッションを作る口は、さらに JSON だけを受ける（技術検証 d）。F1 には状態を変える要求が無いので、作って確かめるのは F3。
- **理由**: 技術検証 d、憲法 II・III。

### R-18 表示の速さの確かめ方（SC-006）

- **決定**: E2E で、トップを「遅い 4G」相当の回線（下り 1.6Mbps、遅延 150ms。Lighthouse の携帯の既定と同じ）に絞り、ブラウザのキャッシュを使わずに開いて、見出しとカード2枚が見えるまでの時間が3秒以内であることを確かめる（Chromium の通信の模擬を使う）。端末はスマホ幅（390×844）。GA への通信は止める。Google Fonts の CSS には、同じ回線の模擬の上で中身の無い CSS を返し、その取得の時間も含めて測る（S-01 の読み込み方なら描画を待たない）。
- **理由**: SC-006 を数で確かめる。背景の写真が読み終わるのを待たずに文字とカードが出る作り（写真は CSS の背景）なので、写真の重さは見出しの表示を遅らせないが、念のため S-08 で軽くする。
- **限界**: 本当の回線と端末の速さは、マージの後に staging で Nao の携帯で開いて見る（目安の確認。数は取らない）。

## Open Questions

無い（NEEDS CLARIFICATION は残っていない）。S-01〜S-08 は関門1で Nao が承認する。
