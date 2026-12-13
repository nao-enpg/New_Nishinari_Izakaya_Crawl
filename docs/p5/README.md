# P5 統合検証の記録

2026-12-14 に始めた（main の `5c1703e`。F1〜F8 がそろった時点）。工程の決まりは [../plan.md](../plan.md) 第3章の「P5 統合検証」、関門は憲法の「Development Workflow & Quality Gates」。

**P5 を終える条件**（plan.md 第2章）: 台帳の全項目が、実装か差分台帳で説明できること。

## 結果のまとめ

| 観点 | 結果 | 記録 |
| --- | --- | --- |
| 現行仕様台帳との照合 | **条件を満たした**。台帳の全項目が、どれかの機能の spec の対応表（`### Legacy Coverage`）で、要件か差分台帳の ID に対応している。差分台帳は全部承認済みで、要確認（Q 表）も全部決まっている。E2E が無かった現行の URL は R07 だけで、この PR で足した | [ledger-coverage.md](ledger-coverage.md) |
| セキュリティ | 直すべき問題は見つからなかった。持ち主の確認・CSRF・XSS・セキュリティヘッダー・秘密情報を、コードとテストで確かめた。依存の既知の脆弱性は 0 件 | [security.md](security.md) |
| 性能と費用 | 画面の CPU 時間は、F4・F5・F8 の staging での実測で全部合格（無料プランのまま）。Google の件数は F5・F8 で合格。**未の実測が3つ**（定期の処理の2つと、F6 の Places UI Kit の件数） | [performance-cost.md](performance-cost.md) |
| マージの後に回した確認 | F1〜F8 の記録が [../staging-checks.md](../staging-checks.md) にそろっている。未は上の3つだけ | [post-merge-checks.md](post-merge-checks.md) |

## 残っていること

### Nao にしてほしいこと

| 番号 | すること | 急ぎ |
| --- | --- | --- |
| P5-N1 | staging の Workers Logs で、定期の処理（`job: "location-refresh"`）の行の `fetched` が増え、`failed`・`writeFailed`・`stopped` が無いことを見る（[../staging-checks.md](../staging-checks.md) の F2 の 5） | P6 の前 |
| P5-N2 | 同じく、定期の処理（Cron）の CPU 時間が 10ms に収まるかを Workers の metrics で見る（F2 の 6） | P6 の前 |
| P5-N3 | Google Cloud で、Places UI Kit の件数が見積もり（月 500 PV で約 3,425 件。無料枠は 10,000 件）から大きく外れないかを見る（F6 の 5。`specs/006-opening-hours/tasks.md` の T024・T025） | 数日分か月末 |
| P5-N4 | 見た目の目視の確認（plan.md の P5「見た目は Nao が staging で目視確認する」）。各機能のマージの後に、画面ごとに見てもらった分で足りるか、P6 の受け入れテストでまとめて見るかを決める | P6 の前 |

結果を受け取ったら、Claude が [../staging-checks.md](../staging-checks.md) と [post-merge-checks.md](post-merge-checks.md) に書く。

### 決めてほしいこと（任意。P7 の前まで）

- CSP（Content-Security-Policy）と `Permissions-Policy` を付けるか。今は付けていない（現行に無く、`docs/architecture.md` 7 節で「付けるなら差分台帳に足して決める」とした）。Google の地図・写真の部品と Firebase の読み込み先が多く、付けるなら staging で確かめながら足す作業になる。[security.md](security.md) の「付けていないもの」。
- 依存の脆弱性の検査（`pnpm audit`）を CI に足すか。今は CI に無く、P5 では npm の公式の照会（lockfile の全 807 版）で 0 件を確かめた。

### P6・P7 に回すもの（P5 の範囲外）

- 旧ユーザーのデータを入れた staging での受け入れテストと、移行・公開のリハーサル（P6）。
- 本番の準備（STATUS.md の T26。本番用の Firebase・Maps のキー、キーが漏れたときの手順、GA の設定）と、WAF の確認済みのボットの例外の見直し（P7 の前）。
- 未定の 30 店の place_id（STATUS.md。本番〈P7〉の前まで）。
