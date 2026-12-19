# Review Checklist: 居酒屋一覧のランダムな並び（F13）

**Purpose**: F13 の要件（spec）と設計（plan・research）が、迷わず作れて確かめられる書き方になっているかを Nao が判定する。軽めの spec なので、F8 の観点を絞った。
**Created**: 2026-12-19
**Feature**: [spec.md](../spec.md)、[plan.md](../plan.md)、[research.md](../research.md)、[quickstart.md](../quickstart.md)

**Review Ownership**: This checklist is a reviewer-owned requirements-quality review artifact. Mark an item `[x]` only when the reviewer determines the requirements-quality criterion is satisfied.
**Marker Semantics**: `[x]` means the criterion has been reviewed and satisfied for requirements quality. It does not mean implementation work is complete.

**読み方**:

- どの項目も「作ったものが動くか」ではなく、「要件と設計の書き方が十分か」を問う。
- 各項目の下の「根拠」は Claude が書いた、見る場所の案内（判定ではない）。
- 印は Nao が付け、Claude がこのファイルに写す（Claude は自分の判断で付けない）。
- **2026-12-19 の判定**: Nao がチャットで「全部おすすめどおり」と答え、12 項目すべてを OK とした（下書きの PR は開いていないので、Claude がこのファイルに写した）。

## Legacy Parity（現行との対応）

- [x] CHK001 現行と変わるところ（並びを混ぜる、`random`、canonical から除く）が、すべて承認済みの C-032 の範囲に収まっているか？ [Consistency, Spec §FR-001〜FR-009]
  - 根拠: 差分台帳 v0.33 の C-032、spec の Legacy Coverage。
- [x] CHK002 変えないもの（店の選び方、地図のピン、近い10件、F8 の段階表示、一覧の外の画面の並び、おぢの相談）が、要件か Edge Cases に書かれているか？ [Completeness, Spec §FR-007, Edge Cases]
  - 根拠: spec の FR-007・Edge Cases、research.md の R-06。

## URL と移り方の確かさ

- [x] CHK003 `random` の読み方（最後の値、形に合わない値、無いとき）が、どの値でも結果まで決まっているか？ [Clarity, Spec §FR-002, Edge Cases]
  - 根拠: research.md の R-02。
- [x] CHK004 種を残す操作（次の10件・言語の切り替え・検索・タグ・解除・戻る・読み直し）と、新しい種になる操作（一覧の外から開く）が、操作ごとに決まっているか？ JavaScript が無いときも含めて。 [Coverage, Spec §FR-003〜FR-006, Clarifications]
  - 根拠: research.md の R-03・R-04。
- [x] CHK005 種を URL に書き込むときに、履歴を増やさず、サーバーに要求せず、page_view を送らないことが書かれているか？ [Clarity, Spec §FR-002・FR-009]
  - 根拠: research.md の R-03・R-05。
- [x] CHK006 段階表示で「重なり0件・抜け0件」をどう確かめるかが、測れる形で書かれているか？ [Measurability, Spec §SC-003]
  - 根拠: spec の US2 と SC-003、research.md の R-07。

## 並びの公平さ

- [x] CHK007 混ぜ方に偏りが無いこと（先頭に出やすい店を作らない）と、その確かめ方が書かれているか？ [Measurability, Spec §FR-001・FR-010]
  - 根拠: research.md の R-01・R-07。
- [x] CHK008 同じ種でも店の組が変わると並びが変わることが、前提として書かれているか？（S-02 の選び方を含む） [Assumption, Spec §Edge Cases]
  - 根拠: spec の Edge Cases、research.md の S-02。

## 安全とプライバシー・Workers Free

- [x] CHK009 `random` を許可したパラメータとして形を決めて読み、種がログ・計測・canonical に余計に残らないことが書かれているか？ [Security, Spec §FR-002・FR-008・FR-009]
  - 根拠: plan の Constitution Check の III、research.md の R-02・R-05。
- [x] CHK010 E2E だけの決まった種が、e2e 以外（手元・staging・本番）で使われないことと、その確かめ方が書かれているか？ [Security, research.md §S-01]
  - 根拠: research.md の S-01。
- [x] CHK011 一覧の CPU と D1 の文の数が増えないこと、確かめはマージの後に staging で行うことが書かれているか？ [Assumption, Spec §Assumptions]
  - 根拠: research.md の R-08、quickstart の 3。

## テスト

- [x] CHK012 テストを実装より前に書くことと、既にある E2E（番号の順に頼るもの）の直し方が書かれているか？ [Coverage, Spec §FR-010]
  - 根拠: spec の FR-010、research.md の S-01・R-07。
