# P7 本番公開の記録

工程の決まりは [../plan.md](../plan.md) 第3章の「P7 本番公開」。手順は [launch.md](launch.md)、キーが漏れたときの手順は [key-leak.md](key-leak.md)。

**P7 を終える条件**（plan.md 第2章）: スモークテスト OK。

**公開の日は Nao が決める。** 日が決まるまで、本番へのデプロイ・本番の D1 への取り込み・DNS とドメインの変更・secret の登録はしない。

## やること

| 番号 | やること | 誰 | 状態 |
| --- | --- | --- | --- |
| A-1 | Google 側の本番の準備（Firebase のプロジェクト、OAuth、Maps のキーと Map ID、Gemini のキー、GA の設定） | Nao | 未 |
| A-2 | `wrangler.jsonc` の production に Firebase の設定と Map ID を足す PR | Claude（値は Nao） | 未 |
| A-3 | キーが漏れたときの手順を確かめる | Nao | 未 |
| B | 1日目: 本番の Worker を出し、secret を入れ、本番の D1 に取り込む（公開しない） | Nao | 未 |
| C | 2日目: 座標がそろったのを見て、ドメインを付け、スモークテスト | Nao → Claude | 未 |

## 決めたこと

- 2026-12-20: 移行は旧 DB（Koyeb）を使わず、staging に入れたのと同じ手元のファイルで取り込む（Nao。[../p6/migration-rehearsal.md](../p6/migration-rehearsal.md)）。
- 2026-12-20: ドメインはダッシュボード（Worker の Domains タブ）で付け、API トークンの権限は広げない（P6-3 の結果）。

## 結果

（公開の後に書く）
