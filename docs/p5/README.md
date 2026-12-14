# P5 統合検証の記録

2026-12-14 に始めた（main の `5c1703e`。F1〜F8 がそろった時点）。工程の決まりは [../plan.md](../plan.md) 第3章の「P5 統合検証」、関門は憲法の「Development Workflow & Quality Gates」。

**P5 を終える条件**（plan.md 第2章）: 台帳の全項目が、実装か差分台帳で説明できること。

## 結果のまとめ

| 観点 | 結果 | 記録 |
| --- | --- | --- |
| 現行仕様台帳との照合 | **条件を満たした**。台帳の全項目が、どれかの機能の spec の対応表（`### Legacy Coverage`）で、要件か差分台帳の ID に対応している。差分台帳は全部承認済みで、要確認（Q 表）も全部決まっている。E2E が無かった現行の URL は R07 だけで、この PR で足した | [ledger-coverage.md](ledger-coverage.md) |
| セキュリティ | 直すべき問題は見つからなかった。持ち主の確認・CSRF・XSS・セキュリティヘッダー・秘密情報を、コードとテストで確かめた。依存の既知の脆弱性は 0 件 | [security.md](security.md) |
| 性能と費用 | 画面の CPU 時間は、F4・F5・F8 の staging での実測で全部合格（無料プランのまま）。Google の件数は F5・F6・F8 で合格。定期の処理（Cron）の CPU とログも合格（2026-12-14 に Nao が見た） | [performance-cost.md](performance-cost.md) |
| マージの後に回した確認 | F1〜F8 の記録が [../staging-checks.md](../staging-checks.md) にそろい、未は無い。見た目の目視も Nao が OK とした（2026-12-14） | [post-merge-checks.md](post-merge-checks.md) |

## 残っていること

### Nao に見てもらったこと（2026-12-14 に全部済んだ）

| 番号 | 見たこと | 結果 |
| --- | --- | --- |
| P5-N1 | staging の Workers Logs で、定期の処理（`job: "location-refresh"`）の行（[../staging-checks.md](../staging-checks.md) の F2 の 5） | 合格。失敗は 0。取り直しの対象も 0 で、座標の取得は済んでいる |
| P5-N2 | 定期の処理（Cron）の CPU 時間が 10ms に収まるか（F2 の 6） | 合格（平均で上限の内） |
| P5-N3 | Google Cloud の Places UI Kit の件数（F6 の 5。`specs/006-opening-hours/tasks.md` の T024・T025） | 合格。staging では確認の分の数回だけ。見積もりどおりかは本番の件数で見る（P8） |
| P5-N4 | 見た目の目視の確認（plan.md の P5「見た目は Nao が staging で目視確認する」） | OK |

### 決めてほしいこと（任意。P7 の前まで）

2026-12-14 の追記: CSP は付けると決め（差分台帳 A-003、PR #40）、staging での確認に合格した（[../staging-checks.md](../staging-checks.md)）。`pnpm audit` などの依存の検査は Issue #39 で調べ、Nao の判断で保留にしている。

- CSP（Content-Security-Policy）と `Permissions-Policy` を付けるか。今は付けていない（現行に無く、`docs/architecture.md` 7 節で「付けるなら差分台帳に足して決める」とした）。Google の地図・写真の部品と Firebase の読み込み先が多く、付けるなら staging で確かめながら足す作業になる。[security.md](security.md) の「付けていないもの」。
- 依存の脆弱性の検査（`pnpm audit`）を CI に足すか。今は CI に無く、P5 では npm の公式の照会（lockfile の全 807 版）で 0 件を確かめた。

### P6・P7 に回すもの（P5 の範囲外）

- 旧ユーザーのデータを入れた staging での受け入れテストと、移行・公開のリハーサル（P6）。
- 本番の準備（STATUS.md の T26。本番用の Firebase・Maps のキー、キーが漏れたときの手順、GA の設定）と、WAF の確認済みのボットの例外の見直し（P7 の前）。
- 未定の 30 店の place_id（STATUS.md。本番〈P7〉の前まで）。
