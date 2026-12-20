# Review Checklist: 旅程表の詳細の店のカードを写真なしにする（F17）

**Purpose**: F17 の要件（spec）と設計（plan・research）が、迷わず作れて確かめられる書き方になっているかを Nao が判定する。軽めの spec なので、F13 と同じく観点を絞った。
**Created**: 2026-12-20
**Feature**: [spec.md](../spec.md)、[plan.md](../plan.md)、[research.md](../research.md)、[quickstart.md](../quickstart.md)

**Review Ownership**: This checklist is a reviewer-owned requirements-quality review artifact. Mark an item `[x]` only when the reviewer determines the requirements-quality criterion is satisfied.
**Marker Semantics**: `[x]` means the criterion has been reviewed and satisfied for requirements quality. It does not mean implementation work is complete.

**読み方**:

- どの項目も「作ったものが動くか」ではなく、「要件と設計の書き方が十分か」を問う。
- 各項目の下の「根拠」は Claude が書いた、見る場所の案内（判定ではない）。
- 印は Nao が付け、Claude がこのファイルに写す（Claude は自分の判断で付けない）。
- **2026-12-20 の判定**: Nao が「推しどおりでOK」と答えた（関門1の問い「カードの形・持ち主とほかの人・place_id の3点を推しどおりで進めてよいか」への答え）。8項目は新しい判断を含まず、どれも3点の推しの書き方を問うものなので、OK として写した。8項目の一覧そのものを Nao は見ていないので、関門2の PR の本文に載せ、違う判定があれば直す。

## Legacy Parity（現行との対応）

- [x] CHK001 現行と変わるところ（旅程表の詳細の店のカードに写真を出さない）が、C-035 の範囲に収まり、C-003 の (4) との関係（旅程表のカードの写真は今のまま）がはっきりしているか？ [Consistency, Spec §FR-001・FR-002]
  - 根拠: 差分台帳 v0.36 の C-035 と C-003 の (4)、spec の Legacy Coverage。
- [x] CHK002 変えないもの（店名のリンク、「詳細」と読み上げの名前、載せていない店の印、並べ替え・削除、見た目、列の数）が、要件か Edge Cases に書かれているか？ [Completeness, Spec §FR-003〜FR-005, Edge Cases]
  - 根拠: spec の FR-003〜FR-005、research.md の R-01・R-02。

## 見た目と操作

- [x] CHK003 カードの中の置き方（店名 → 印 → ボタンの行）と、英語の画面でボタンが折り返すことが、決まっているか？ [Clarity, Spec §FR-001・FR-004]
  - 根拠: research.md の S-01、plan の「Nao に知らせること」。
- [x] CHK004 「スマホで今より多くの店が1画面に入る」が、測れる形（幅・高さ・枚数。日本語と英語で別の枚数）で書かれているか？ [Measurability, Spec §SC-002]
  - 根拠: spec の SC-002、research.md の R-04。

## Google の規約と費用・安全

- [x] CHK005 旅程表の詳細で部品を作らず Maps も読み込まないことと、その確かめ方（偽の Google の記録で0件）が書かれているか？ [Measurability, Spec §FR-002・SC-001]
  - 根拠: research.md の R-03・R-04・R-06。
- [x] CHK006 ブラウザに渡す値から Maps の設定と place_id を外すことと、その確かめ方が書かれているか？ [Security, Spec §FR-002・SC-004]
  - 根拠: research.md の S-02・R-03・R-04（loader の単体テスト `test/plans-route.test.ts` が主な確かめ）。

## テスト

- [x] CHK007 テストを実装より前に書くことと、既にある E2E（詳細の写真の確かめ、写真の部品の付け直しの回数）の直し方が書かれているか？ 一覧とマイページの写真の確かめを変えないことも。 [Coverage, Spec §FR-006]
  - 根拠: spec の FR-006、research.md の R-04。
- [x] CHK008 後で同じカードを触る F14（#65）・F18（#71）との境目（F17 はカードの形だけ）が書かれているか？ [Scope, Spec §Assumptions]
  - 根拠: spec の Assumptions、ROADMAP の F17 の行。
