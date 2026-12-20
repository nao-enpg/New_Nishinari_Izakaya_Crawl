# Review Checklist: 保存・削除で画面を移らない土台（F14）

**Purpose**: F14 の要件（spec）と設計（plan・research）が、迷わず作れて確かめられる書き方になっているかを Nao が判定する。軽めの spec なので、F17 と同じく観点を絞った。
**Created**: 2026-12-20
**Feature**: [spec.md](../spec.md)、[plan.md](../plan.md)、[research.md](../research.md)、[quickstart.md](../quickstart.md)

**Review Ownership**: This checklist is a reviewer-owned requirements-quality review artifact. Mark an item `[x]` only when the reviewer determines the requirements-quality criterion is satisfied.
**Marker Semantics**: `[x]` means the criterion has been reviewed and satisfied for requirements quality. It does not mean implementation work is complete.

**読み方**:

- どの項目も「作ったものが動くか」ではなく、「要件と設計の書き方が十分か」を問う。
- 各項目の下の「根拠」は Claude が書いた、見る場所の案内（判定ではない）。
- 印は Nao が付け、Claude がこのファイルに写す（Claude は自分の判断で付けない）。
- **2026-12-20 の判定**: Nao が「推しどおりでOK」と答えた（関門1の問い「S-01〜S-03 の3つを推しどおりで進めてよいか」への答え）。8項目は新しい判断を含まず、どれも3つの推しと C-036 の書き方を問うものなので、F17 と同じく OK として写した。8項目の一覧そのものを Nao は見ていないので、関門2の PR の本文に載せ、違う判定があれば直す。

## Legacy Parity（現行との対応）

- [x] CHK001 現行と変わるところ（JavaScript があるとき、追加の後に詳細へ移らない。3つの操作の知らせが帯に出る）が C-036 の範囲に収まり、C-024・C-028 との関係がはっきりしているか？ [Consistency, Spec §FR-001・FR-007]
  - 根拠: 差分台帳の C-036、spec の Legacy Coverage。
- [x] CHK002 変えないもの（操作の場所・確認・読み上げの名前・欄の下の理由・JavaScript が無いときの動き・お気に入りと並べ替え）が、要件に書かれているか？ [Completeness, Spec §FR-010〜FR-012]
  - 根拠: spec の FR-010〜FR-012、research.md の R-01・R-02。

## 操作と知らせ

- [x] CHK003 3つの操作それぞれの成功・失敗（通信・サーバー・ログイン切れ・相手が無い）で、帯に何を出すかが1つに決まっているか？ [Clarity, Spec §FR-002・FR-007・FR-008]
  - 根拠: research.md の R-03 のテーブル。
- [x] CHK004 「画面が移らない」が、測れる形（URL・履歴の数・スクロールの位置・件数・おぢのシート）で書かれているか？ [Measurability, Spec §SC-001・SC-002]
  - 根拠: spec の SC-001・SC-002、US1〜US3 の Independent Test。
- [x] CHK005 消えたカードのフォーカスの移り先と、二重に送らない決まりが書かれているか？ [Coverage, Spec §FR-003・FR-005]
  - 根拠: research.md の S-03・R-01・R-05。

## 安全と費用

- [x] CHK006 読む欄が許したものだけで、持ち主の確かめと存在を明かさない応答が今のままであることが書かれているか？ [Security, Spec §FR-008・FR-010]
  - 根拠: research.md の R-02、plan の Constitution Check の III。
- [x] CHK007 足した後に一覧を読み直さないこと（CPU・D1・写真の部品を増やさない）と、その確かめ方が書かれているか？ [Measurability, Spec §FR-004・SC-004]
  - 根拠: research.md の R-04・R-07。

## テスト

- [x] CHK008 テストを実装より前に書くことと、追加の後に詳細へ移る前提の既にある E2E の直し方（JavaScript なしの確かめは残す）が書かれているか？ [Coverage, Spec §FR-013]
  - 根拠: spec の FR-013、research.md の R-06。
