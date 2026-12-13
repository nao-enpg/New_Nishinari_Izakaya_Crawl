# 現行仕様台帳との照合（P5）

2026-12-14、main の `5c1703e` で確かめた。台帳は [../legacy/](../legacy/README.md)、差分台帳は [../deviations.md](../deviations.md)（v0.23）。

## やり方

1. 8つの機能の spec の対応表（`### Legacy Coverage`。合わせて 293 行）を1つにまとめ、台帳と差分台帳と機械的に突き合わせた（使い捨てのスクリプト。リポジトリには入れていない）。
2. 対応表の備考で「Fn で」と別の機能に回した行を全部拾い、回した先の機能の対応表に、その項目があるかを確かめた。
3. 現行の URL（routes.md の R01〜R37）ごとに、E2E（`e2e/`）と、要求を流す単体のテスト（`test/`）があるかを確かめた。
4. 画面（screens.md）と動き（behaviors.md）の節ごとに、主な E2E のファイルを挙げた。

文言・遷移・ステータスコードの細かい項目ごとの対応は、各機能の spec の対応表と、その機能の analyze・converge で確かめ済み（関門1・関門2）。ここでは、機能をまたいだ抜けが無いことを見た。

## 結果

| 確かめたこと | 結果 |
| --- | --- |
| routes.md の R01〜R37（30 件）が、どれかの対応表にある | 全部ある |
| screens.md の S00〜S11、behaviors.md の 9 節、i18n.md の 7 節、external.md の 4 節、data.md の 5 節、db-survey.md の節が、どれかの対応表にある | 全部ある |
| 差分台帳の ID（79 件。欠番の D-006 を含む）が、どれかの spec にある | 欠番の D-006 だけが無い（英語の `footer.tag` は現行にあり、立てる理由が無かった。差分台帳の冒頭） |
| 差分台帳の状態 | 承認待ちは 0 件。Q 表（要確認）の 13 行は、決定済みか C 表へ移したもの |
| 別の機能に回した項目（F1→F3・F4・F5、F2→F3・F4・F5、F3→F4・F5、F4→F5）が、回した先の対応表にある | 全部ある（下の「機能をまたいだ項目」） |
| 現行の URL ごとの E2E | R07 だけが無かった（経路の設定のテスト `test/node/routes-config.test.ts` だけ）。この PR で `e2e/errors.spec.ts` の 404 の一覧に `/izakayas/favorites` を足した |

**P5 を終える条件（台帳の全項目が、実装か差分台帳で説明できる）は満たしている。**

## 現行の URL と新しい実装

新しい扱いの正は [../architecture.md](../architecture.md) 4 節。

| ID | URL | 新しい扱い | 機能 | 主な E2E |
| --- | --- | --- | --- | --- |
| R01 | `/` | トップ | F1 | `top`・`head-and-analytics`・`headers`・`performance` |
| R02 | `/contact` | 問い合わせ | F1 | `static-pages`・`locale` |
| R03・R04 | `/terms`・`/privacy_policy` | 本文は日本語だけ（Q-006） | F1 | `static-pages`・`locale` |
| R05 | `/izakayas` | 一覧・検索・タグ・近い10件・段階表示 | F4・F8 | `izakayas`・`izakaya-list-more`・`map`・`nearby` |
| R06 | `/izakayas/:id` | 詳細（番号の形・載せていない店は 404） | F4・F6 | `izakaya-detail`・`opening-hours`・`errors` |
| R07 | `/izakayas/favorites` | 作らない（404。D-X02） | ― | `errors`（**この PR で足した**） |
| R08・R09 | `/favorites`・`/favorites/:id` | お気に入りの登録・解除（本人だけ。D-013） | F4・F7 | `favorites`・`error-notices` |
| R10 | `/plans` | 旅程表の一覧 | F5 | `plans` |
| R11・R12 | `/plans/new`・`POST /plans` | 作成（D-015） | F5・F7 | `plans`・`plan-edit`・`error-notices` |
| R13 | `/plans/:id` | 詳細（非公開は持ち主だけ。D-004） | F5 | `plans`・`plan-share`・`errors` |
| R14〜R16 | 編集・更新・削除 | 持ち主だけ（D-001） | F5・F7 | `plan-edit`・`plans`・`plans-csrf` |
| R17〜R19 | 店の追加・外す・並べ替え | 持ち主だけ（D-002） | F5・F7 | `plan-add`・`plan-reorder`・`plan-journey` |
| R20〜R22 | マイページ・名前の編集 | 要ログイン（D-010） | F3・F7 | `profile`・`auth` |
| R30・R31 | `/oauth/:provider`・`/oauth/callback` | Firebase の Google ログインに置き換え（C-001） | F3 | `auth` |
| R32・R33 | `/logout`・`/login` | ログアウトとログインの画面（C-002） | F3 | `auth` |
| R34〜R36 | `/login`（POST）・`/users`・`/sessions` | 作らない（D-X01） | ― | `auth` |
| R37 | `/up` | 作らない（D-X07） | ― | `errors` |

## 画面と動き

| 台帳の節 | 機能 | 主な E2E |
| --- | --- | --- |
| screens.md S00 共通レイアウト | F1・F3 | `head-and-analytics`・`headers`・`locale`・`contrast`・`auth` |
| S01 トップ | F1 | `top` |
| S02 居酒屋一覧 | F4・F5・F8 | `izakayas`・`izakaya-list-more`・`map`・`nearby`・`plan-add` |
| S03 居酒屋詳細 | F4・F6 | `izakaya-detail`・`opening-hours`・`favorites` |
| S04 旅程表一覧 | F5 | `plans` |
| S05 旅程表の作成・編集 | F5・F7 | `plan-edit`・`plans`・`error-notices` |
| S06 旅程表詳細 | F5 | `plans`・`plan-reorder`・`plan-share` |
| S07 マイページ | F3・F4・F5 | `profile`・`favorites`・`plans` |
| S08 問い合わせ | F1 | `static-pages` |
| S09・S10 規約・プライバシー | F1 | `static-pages` |
| S11 エラーページ | F1・F3 | `errors` |
| behaviors.md「開閉ボタン」 | F4 | `izakayas`・`izakaya-list-more` |
| 「地図」 | F4 | `map` |
| 「現在地から近い10件」 | F4 | `nearby` |
| 「お気に入り」 | F4・F7 | `favorites`・`error-notices` |
| 「旅程表への追加」 | F5・F7 | `plan-add` |
| 「並べ替え」 | F5 | `plan-reorder` |
| 「名前のその場編集」 | F3・F7 | `profile` |
| 「削除の確認」 | F5 | `plan-edit` |
| 「ログイン」 | F3 | `auth` |

i18n.md・external.md・data.md・db-survey.md の項目は、F1・F2・F4・F5 の対応表にある（言語の指定が消える箇所の 1〜5 は F1・F3・F4、直書きの文言は F1・F4・F5、日本語だけのものは F1・F4、データは F2）。データの移行は、staging での取り込みの突き合わせ（[../staging-checks.md](../staging-checks.md) の F2）で、件数と関連が旧 DB と一致している。

## 機能をまたいだ項目

対応表の備考で、別の機能に回したもの。どれも回した先の対応表にある。

| 回した元 | 項目 | 回した先と対応 |
| --- | --- | --- |
| F1 | 旅程表の詳細の og:title・OGP（screens.md S00・S06、external.md「SEO」、i18n.md の meta） | F5 の FR-010 |
| F1 | ログイン済みのヘッダー（S00） | F3 の FR-007 |
| F1 | 406 の空白ページ（S11、D-010） | F3 の FR-010・FR-011・FR-033 |
| F1 | 言語の指定が消える箇所の 2〜4 / 5 | F4 の FR-002・FR-018・FR-022・FR-030 / F3 の FR-004・FR-031 |
| F1 | 画像の alt「izakaya」 | F4 の FR-008・FR-029 |
| F1 | X での旅程表の共有 | F5 の FR-021 |
| F1 | 要ログインの転送先の言語（D-023） | F3 の FR-010 |
| F1 | 店名・タグ・紹介文の言語（Q-006） | F4 の FR-031 |
| F2 | 紹介文が無いときの表示（data.md・db-survey.md） | F4 の FR-009・FR-011 |
| F2 | 同じ店の重ね（D-014） | F5 の FR-012 |
| F2 | 名前の無い旅程表の表示（db-survey.md） | F5 の FR-001・FR-005・FR-006・FR-011（D-015） |
| F2 | 座標の無い店を地図と近い10件から除く（C-007） | F4 の FR-018・FR-021・FR-025 |
| F2 | メールアドレスを受け取らない（C-018） | F3 の FR-003 |
| F2 | 外れた店・place_id の無い店（C-012・C-019） | F4 の FR-001・FR-009・FR-013・FR-016・FR-021 / F5 の FR-002・FR-012・FR-024 |
| F2 | お気に入りを2回押しても1件（D-013） | F4 の FR-013 |
| F3 | マイページのお気に入り一覧 / 旅程表一覧 | F4 の FR-016 / F5 |
| F4 | 一覧のカードの旅程表のプルダウンと「追加」 | F5（C-024 で一覧の上に1つ） |
| F4 | マイページの旅程表の並び順（Q-004） | F5 |

F6〜F8 は、F4・F5・F3 の振る舞いを変えた機能で、変えた分は差分台帳（C-003・A-001・C-025〜C-028）に載っている。
