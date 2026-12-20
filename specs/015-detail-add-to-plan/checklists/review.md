# Review Checklist: 旅程表への追加を居酒屋の詳細へ移す（F15）

**Purpose**: F15 の要件（spec）と設計（plan・research）が、迷わず作れて確かめられる書き方になっているかを Nao が判定する。軽めの spec なので、F14・F17 と同じく観点を絞った。
**Created**: 2026-12-20
**Feature**: [spec.md](../spec.md)、[plan.md](../plan.md)、[research.md](../research.md)、[quickstart.md](../quickstart.md)

**Review Ownership**: This checklist is a reviewer-owned requirements-quality review artifact. Mark an item `[x]` only when the reviewer determines the requirements-quality criterion is satisfied.
**Marker Semantics**: `[x]` means the criterion has been reviewed and satisfied for requirements quality. It does not mean implementation work is complete.

**読み方**:

- どの項目も「作ったものが動くか」ではなく、「要件と設計の書き方が十分か」を問う。
- 各項目の下の「根拠」は Claude が書いた、見る場所の案内（判定ではない）。
- 印は Nao が付け、Claude がこのファイルに写す（Claude は自分の判断で付けない）。
- **2026-12-20 の判定**: Nao が「66の2はなにも出さない　あとは両方おけ」と答えた（関門1の問い「S-01〜S-03 を推しどおりで進めてよいか」への答え。S-02 だけ B）。8項目は新しい判断を含まず、S-01〜S-03 と C-037 の書き方を問うものなので、F14・F17 と同じく OK として写した。8項目の一覧そのものを Nao は見ていないので、関門2の PR の本文に載せ、違う判定があれば直す。

## Legacy Parity（現行との対応）

- [x] CHK001 現行と変わるところ（追加を一覧から詳細へ移す。JavaScript が無いときの戻り先）が C-037 の範囲に収まり、C-024・C-036 との関係がはっきりしているか？ [Consistency, Spec §FR-001・FR-008・FR-010]
  - 根拠: spec の Legacy Coverage。
- [x] CHK002 変えないもの（足す先の確かめ・読む欄・おぢのシート・F14 の帯）が、要件に書かれているか？ [Completeness, Spec §FR-012]
  - 根拠: spec の FR-012、research.md の R-01・R-03。

## 画面と操作

- [x] CHK003 ログイン中で旅程表あり・旅程表0件・未ログインの3つで、詳細に何を出すかが1つに決まっているか？ [Clarity, Spec §FR-001・FR-005・FR-006]
  - 根拠: research.md の S-02・R-05。
- [x] CHK004 置き場所と欄の最初の値が、選べる案と推しで書かれているか？ [Clarity, Spec §FR-001]
  - 根拠: research.md の S-01・S-03。
- [x] CHK005 JavaScript が無いときの失敗とログインの戻り先が、存在を明かさない形で決まっているか？ [Security, Spec §FR-010]
  - 根拠: research.md の R-04。

## 安全と費用

- [x] CHK006 詳細の loader が返す値が自分の旅程表の番号と名前だけで、未ログインでは読まないことが書かれているか？ [Security, Spec §FR-007]
  - 根拠: research.md の R-02、plan の Constitution Check の III。
- [x] CHK007 一覧と詳細の D1 の文の数と、足した後に詳細を読み直さないこと（写真の部品を作り直さない）が、確かめ方と一緒に書かれているか？ [Measurability, Spec §FR-003・SC-001・SC-002]
  - 根拠: research.md の R-02・R-08。

## テスト

- [x] CHK008 テストを実装より前に書くことと、一覧から足していた既にある E2E の直し方が書かれているか？ [Coverage, Spec §FR-013]
  - 根拠: spec の FR-013、research.md の R-07。
