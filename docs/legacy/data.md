# データ（現行 DB）と移行での扱い

現行は Koyeb の PostgreSQL（米国東部）。スキーマは `db/schema.rb`（版 2024-09-26）。実データの件数・重複などは [db-survey.md](db-survey.md)（2026-12-04）。
「Google」の列は Places API 由来のデータ。Google Maps Platform の規約により、**新しい DB には移さない**。

## izakayas（居酒屋）

| 列 | 型 | 現行での使われ方 | 移行 |
| --- | --- | --- | --- |
| id | bigint | URL（`/izakayas/:id`）、並び順 | **そのまま引き継ぐ** |
| name | string | 店名 | 引き継ぐ（旧 DB の値のまま。表記は決め直さず、画面での見せ方は Places UI Kit に任せる。2026-12-06 の F2 の clarify）。空・前後の空白・同じ店名は無い |
| formatted_address | string | 未表示（Google） | 移さない |
| lat / lng | float | 地図、近い10件、行き方リンク（Google） | 移さない。place_id から取り直し、30日ごとに更新 |
| photo_reference | string | 未表示（Google） | 移さない |
| image | string | 写真の URL（Google の写真のリダイレクト先） | 移さない。表示のたびに取得（C-003） |
| opening_hours | string | 未表示（Google） | 移さない |
| description | string | 紹介文（手入力） | 引き継ぐ。185 件のうち 96 件は空 |
| url | text | 「Google Mapで見る」のリンク（手入力） | 引き継ぐかは要確認（C-004）。全件に CID があり、突き合わせ（P2-2）に使う |
| created_at / updated_at | datetime | | 引き継ぐ |
| （新規）place_id | | | 突き合わせで付与 |
| （新規）sort_order / hidden | | | 表示順・非表示 |

## tags / izakaya_tags

- tags: id、name。表示順は ID 順 → 新しい DB では `sort_order` を持ち、旧 ID の順で埋める。
- izakaya_tags: izakaya_id、tag_id（重複を防ぐ制約が無い。移行時に重複を除く）。旧 DB に重複は無い。

## users / authentications

| 列 | 移行 |
| --- | --- |
| users.id | 引き継ぐ |
| users.name | 引き継ぐ |
| users.email | 移さない（C-018。2026-12-06 の F2 の clarify）。新しくログインする人の分も D1 に保存しない |
| users.crypted_password / salt | 移さない（使われていない） |
| authentications.provider / uid | uid を `users.google_sub` として引き継ぐ。全 18 件が `google` で、数字だけの 21 桁（Google アカウントの ID）と確認した。`(provider, uid)` に一意制約は無く、`user_id` は integer で外部キーも無いが、重複と孤立は無い |

**旧 DB の調査の結果**（2026-12-04）: ユーザー 18 人は全員、Google の `authentications` を1件ずつ持つ。パスワードを持つユーザー、`authentications` を持たないユーザー（R35 で作られた可能性のあるユーザー）は 0 人。全員を移し、Google アカウントの ID で紐付ける。

## plans / izakaya_plans / favorites

- plans: id（**URL で共有されているので引き継ぐ**）、user_id、name（NULL あり）、public（NULL を許し、既定値なし → 移行で NULL は false にする）、description、日時。旧 DB では6件のうち2件の名前が空で、公開設定の NULL は無い。
- izakaya_plans: plan_id、izakaya_id、row_order（ranked-model の離れた整数）→ 順番を保って 0, 1, 2… の `position` に振り直す。`row_order` は 2024-09-12 に値を埋めずに追加されたので、それより前の行は NULL の可能性がある（現行は NULL を最後に並べる）。移行では「NULL は最後、その中は id 順」とする。同じ店の重複はそのまま残すか要確認（D-014）。旧 DB には NULL も、同じ値も、同じ店の重複も無い。
- favorites: user_id、izakaya_id（DB に一意制約が無い）→ 重複を1件にまとめ、一意制約を付ける。旧 DB に重複は無い。

## 外部キー

- 現行: favorites → users / izakayas、izakaya_plans → plans / izakayas、izakaya_tags → izakayas / tags、plans → users。
- Rails 側で `dependent: :destroy` を付けているのは、users → favorites / authentications、plans → izakaya_plans、izakayas → favorites。
