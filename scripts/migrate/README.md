# 移行の下準備（工程計画 P2）

旧 DB（Rails 版、Koyeb の PostgreSQL）のデータを、新しい DB（D1）に移すための道具。
スクリプトは Node でそのまま動く TypeScript（型の注釈を取り除いて実行する機能を使う。ビルドは要らない）。このリポジトリは Node 26.14 以降を指定している（スクリプト自体は 22.18 以降で動く）。

## 流れ

| 段階 | 道具 | 出力 | 状態 |
| --- | --- | --- | --- |
| 1. 旧 DB から書き出す | `scripts/legacy-db/export.ts` | `.migration/legacy-export/*.csv`（**個人データを含む**） | できた |
| 2. 保存済みリストと突き合わせる | `match-takeout.ts` | `.migration/izakaya-match.csv`（Nao が確認する表） | できた |
| 3. 移行データを作る | `build-dataset.ts` | `.migration/dataset.json`（**個人データを含む**）と、件数のレポート | できた |
| 4. 店に place_id を付ける | （これから） | 突き合わせ表に place_id を足す | 技術検証 e（Places API）の後 |
| 5. D1 に取り込む | （これから） | `batch()` による upsert | F2 でスキーマが決まってから |

`.migration/` は git が無視する。個人データを含むファイルは、ここ（またはリポジトリの外）にだけ置き、使い終わったら削除する。
`export.ts` と `build-dataset.ts` は、git で管理される場所には書き出さない（止まる）。

**実行するのは Nao の PC**（2026-12-04 決定。個人データを手元から出さない）。要るのは Git と Node（26.14 以降。このリポジトリの指定）と pnpm だけで、Windows の PowerShell・Mac・Linux のどれでも同じコマンドで動く（psql は要らない）。このリポジトリは public なので、GitHub Actions では書き出さない。

## まとめて実行する（Nao の PC）

### 準備（最初の1回だけ）

**Windows**（PowerShell。スタートメニューから「Windows PowerShell」を開く。「管理者として実行」ではなく普通に開く）

1. Node を入れる。途中で「このアプリがデバイスに変更を加えることを許可しますか」と出たら「はい」。

   ```powershell
   winget install -e --id OpenJS.NodeJS.LTS
   ```

2. PowerShell を閉じて開き直し、`node -v` で v26.14 以降が出ることを確かめる。
3. `npm` と `pnpm` を PowerShell から使えるようにする。Windows の初期設定（Restricted）では、どちらも「スクリプトの実行が無効」で止まる。
   自分のユーザーだけ、PC の中で作られたスクリプトの実行を許す設定にする（ダウンロードしたスクリプトは、署名が無ければ止まったまま）。

   ```powershell
   Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
   ```

4. pnpm を入れる（版は `package.json` の `packageManager` と同じ）。

   ```powershell
   npm install -g pnpm@12.26.0
   ```

5. リポジトリを clone して、依存関係を入れる。

   ```powershell
   cd ~
   git clone https://github.com/nao-enpg/New_Nishinari_Izakaya_Crawl.git
   cd New_Nishinari_Izakaya_Crawl
   pnpm install
   ```

**Mac・Linux**: Node 26.14 以降と pnpm 12.26.0 を入れ、clone して `pnpm install` を実行する。

### 実行

1〜3 は、次の1つのコマンドでまとめて実行できる。

```powershell
cd ~\New_Nishinari_Izakaya_Crawl
git pull
pnpm migrate:local "<テイクアウトの 保存済み\リスト名.csv>"
```

- CSV の場所は、`pnpm migrate:local ` まで打ったあと、エクスプローラーから CSV を PowerShell の画面へドラッグ＆ドロップすると入る。
- 旧 DB の接続文字列（Koyeb の画面にある `postgres://…`）は、実行中に聞かれる。貼り付けて（Ctrl+V か右クリック）Enter。何も表示されないが、受け付けている。画面にも履歴にも残らない。
- 旧 DB には、読み取り専用のトランザクションで接続する（`export.sql`。書き込みの文が入っていれば、接続する前に止まる）。TLS の証明書も確かめる。

終わったら、画面の内容と `.migration/izakaya-match.csv` を Claude に渡す（どちらも個人データを含まない）。
`.migration/legacy-export/` と `.migration/dataset.json` はメールアドレスを含むので、人に渡さない。

### うまくいかないとき

| 画面のメッセージ | すること |
| --- | --- |
| 「このシステムではスクリプトの実行が無効になっている」 | 準備の 3 |
| `node` や `pnpm` が「認識されません」 | PowerShell を開き直す。だめなら準備の 1・4 をやり直す |
| 「先に pnpm install を実行してください」 | リポジトリのフォルダで `pnpm install` |
| `password authentication failed` | 接続文字列のコピー間違い。Koyeb の画面からコピーし直す |
| `self-signed certificate`、`unable to verify` などの証明書のエラー | 接続文字列の末尾に `&sslmode=no-verify`（`?` が無ければ `?sslmode=no-verify`）を付けて貼り直す。暗号化はしたまま、証明書の確認だけを省く（旧 DB の調査で使った psql と同じ） |
| `timeout`、`ECONNREFUSED` など | Koyeb の画面で、DB が動いているか確かめる |

どれにも当たらなければ、画面の内容を Claude に貼る。接続文字列そのものは画面に出ないが、エラーの文にホスト名や DB のユーザー名が入ることがあるので、貼る前にその部分を `***` に置き換える。

## 1. 旧 DB から書き出す

```sh
node scripts/legacy-db/export.ts .migration/legacy-export   # 接続文字列は実行中に聞かれる（環境変数 LEGACY_DATABASE_URL があればそれを使う）
```

- 読み取り専用のトランザクションで、全テーブルを同じ時点のデータとして書き出す（`export.sql`）。
- 書き出さない列: Google 由来の列（formatted_address・lat・lng・photo_reference・image・opening_hours）、パスワードの列（crypted_password・salt）。
- 日時は UTC の ISO 8601、NULL は `\N`。`sequences.csv` には各テーブルのシーケンスの値が入る（新しい番号の振り始めに使う）。

## 2. 保存済みリストと突き合わせる

Google テイクアウトで「保存済み」を選んで書き出すと、リスト1つにつき CSV が1つできる。西成のリストの CSV を指定する。

```sh
node scripts/migrate/match-takeout.ts \
  --legacy .migration/legacy-export \
  --takeout "<テイクアウトの 保存済み/リスト名.csv>" \
  --out .migration/izakaya-match.csv
```

- 照合は、まず URL の CID（店ごとの Google の番号）で、見つからなければ店名（全角・半角、大文字・小文字、空白の違いを無視）で行う。
- 表は BOM 付きの UTF-8 なので、Excel でもそのまま開ける。リストのメモ・コメントは表に出さない。

| 列 | 内容 |
| --- | --- |
| `status` | 下の表のどれか |
| `legacy_id` / `legacy_name` | 旧 DB の店の番号と店名 |
| `saved_index` / `saved_title` | 保存済みリストの何件目かと、そこでの店名 |
| `cid` | 店の CID |
| `name_differs` | 旧 DB とリストで店名が違えば `yes`（どちらの表記にするか Nao が決める） |
| `remarks` | 確認が要る理由 |

| `status` | 意味 | Nao がすること |
| --- | --- | --- |
| `cid` | CID が一致した | `name_differs` が `yes` の店だけ、店名の表記を決める |
| `name` | CID では見つからず、店名が一致した | 同じ店か確かめる |
| `ambiguous` | 店名が一致する候補が複数ある | どれか選ぶ（候補は `remarks` と、`saved_only` の行の `remarks` にある） |
| `legacy_only` | 旧 DB にだけある（リストから外れた店） | 非表示にするか決める（ページの扱いは F4 の clarify） |
| `saved_only` | リストにだけある | 新しい店として載せるか決める（番号は旧番号の続きから振る） |

## 3. 移行データを作る

```sh
node scripts/migrate/build-dataset.ts --legacy .migration/legacy-export --out .migration/dataset.json
```

画面には、件数・直した行・移さなかった行・新しい番号の振り始め・確認が要ることを、番号だけで出す（名前やメールアドレスは出さない）。

変換の決まり（`lib/dataset.ts`。根拠は plan.md の P2、`docs/legacy/data.md`、差分台帳）

- 店・旅程表・ユーザー・お気に入り・旅程表の店の番号と、作成日時を引き継ぐ。
- 新しい番号は、旧番号の最大値とシーケンスの値の大きい方の続きから振る（欠番は再利用しない）。
- `authentications.uid`（Google アカウントの ID）を、ユーザーの `googleSub` にする。1人に複数あれば最初の1件だけを使う。
- 店名とタグ名の前後の空白を除く。空の紹介文は NULL にする。旧 URL は `legacyUrl` として残し、CID を取り出す（どちらも突き合わせにだけ使い、D1 には移さない。C-004、2026-12-05 に決定）。
- タグの表示順は旧番号の順。
- 旅程表の店の並び順は、`row_order` の順に 0, 1, 2… と振り直す。NULL は最後、同じ値と NULL どうしは番号順（現行と同じ）。
- 公開設定の NULL は非公開にする。
- お気に入りと、店とタグの組の重複は1件にまとめる（番号の小さい方を残す）。親の無い行は移さない。
- まだ決まっていないものは値を変えずに移し、警告だけ出す: 旅程表名が空（D-015）、同じ店を同じ旅程表に重ねたもの（D-014）、同じ名前のタグ。

2026-12-04 の旧 DB の調査（`docs/legacy/db-survey.md`）では、重複・孤立・NULL の並び順は 0 件だった。実データでは、直す行・移さない行はほとんど出ない見込み。

## テスト

```sh
pnpm test:scripts                                  # 突き合わせと変換（合成データ。CI でも動く）
TEST_DATABASE_URL='postgres://…/postgres' scripts/legacy-db/test-export.sh   # export.sql と export.ts（手元の PostgreSQL。CI でも動く）
```

- `test/fixtures/legacy-export/` は、合成データ（`scripts/legacy-db/fixture.sql`。実データではない）を `export.sql` で書き出したもの。`export.sql` か `fixture.sql` を変えたら、`UPDATE=1` を付けて `test-export.sh` を実行し、作り直す。
- Takeout の CSV の形式は、Google の「Saved Schema Reference」（Data Portability API）による。実物で列の名前が違えば、`lib/takeout.ts` を直す。
