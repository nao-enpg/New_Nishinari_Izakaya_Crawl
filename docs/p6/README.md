# P6 ステージング・受け入れ・公開リハーサルの記録

2026-12-14 に始めた（main の `cd07702`。F1〜F8 と CSP がそろい、P5 が終わった時点）。工程の決まりは [../plan.md](../plan.md) 第3章の「P6 ステージング・受け入れ・公開リハーサル」。

**P6 を終える条件**（plan.md 第2章）: Nao の受け入れ OK。

## やること

| 番号 | やること | 誰 | 状態 | 記録 |
| --- | --- | --- | --- | --- |
| P6-1 | 受け入れテスト（スマホの実機で、利用者として一通り使う） | Nao（手順は Claude） | **合格（2026-12-14）**。Nao の受け入れ OK | [acceptance.md](acceptance.md) |
| P6-2 | 移行のリハーサル（旧 DB から取り出し、本番と同じ手順で D1 に取り込み、件数・関連・並び順を自動で確かめる） | Nao（PC）→ Claude | **合格（2026-12-20）**。旧 DB にはつながず、手元の移行データと店の確認のテーブルで、取り込み2回とも「すべて一致」。手元の D1 の片付けだけ残り | [migration-rehearsal.md](migration-rehearsal.md) |
| P6-3 | 公開のリハーサル（staging にサブドメインをカスタムドメインで付け、証明書の発行にかかる時間と、`/__/auth` の中継でのログインを確かめる） | Nao（Cloudflare）→ Claude | **合格（2026-12-20）**。`staging.nishinari-izakaya.net` をダッシュボードで付け、3分でスマホから開けた。ログイン・地図・CSP・デプロイの後もドメインが残ることを確かめた。Firebase の API キーのウェブサイトの制限にもホストを足す必要があると分かった | [publish-rehearsal.md](publish-rehearsal.md) |

- staging に移行データを入れること（plan.md の P6 の最初の箇条）は、F2 の T17 で済んでいる（2026-12-06。[../staging-checks.md](../staging-checks.md) の F2）。
- noindex と Cloudflare Access は P0・F1 で済んでいる。受け入れテストの中でも確かめる（acceptance.md の Z）。
- 未定の 30 店の place_id（[../STATUS.md](../STATUS.md)）は、一覧・地図・近い10件に出ないまま（C-019）受け入れテストを行ってよい。本番（P7）の前までに決める。→ 2026-12-20 に Nao が「済」と伝えた（F12 の取り込みの後は未定が 24 店だった）。

## P7 に回すもの

公開のリハーサルで分かったことと本番の準備（T26）は、P7 の手順書 [../p7/launch.md](../p7/launch.md) に入れた（2026-12-20）。確認済みのボットの例外は公開の後に見直す（同じ手順書の E）。Issue #39 は保留のまま。

- 公開のリハーサルで分かったこと（[publish-rehearsal.md](publish-rehearsal.md) の「P7 に持ち帰ること」）: 本番の Firebase の API キーを含む4か所に先にドメインを足す、apex の旧サイトの CNAME を消してからすぐにカスタムドメインを付ける、ダッシュボードで付ける（トークンの権限は足さない）。

- 本番の準備（STATUS.md の T26）、`www` を使うか、WAF の確認済みのボットの例外、Issue #39（依存の脆弱性の検査。保留）。
- CSP の確認の 7（GA）と Cloudflare の本番の設定（[../staging-checks.md](../staging-checks.md) の「CSP と Permissions-Policy」）。
