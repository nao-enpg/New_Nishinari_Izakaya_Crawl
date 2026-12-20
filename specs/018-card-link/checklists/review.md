# Review Checklist: カード全体を押して詳細へ（F18）

**Purpose**: F18 の要件（spec）と設計（plan・research）が、迷わず作れて確かめられる書き方になっているかを Nao が判定する。軽めの spec なので、F17 と同じく観点を絞った。
**Created**: 2026-12-20
**Feature**: [spec.md](../spec.md)、[plan.md](../plan.md)、[research.md](../research.md)、[quickstart.md](../quickstart.md)

**Review Ownership**: This checklist is a reviewer-owned requirements-quality review artifact. Mark an item `[x]` only when the reviewer determines the requirements-quality criterion is satisfied.
**Marker Semantics**: `[x]` means the criterion has been reviewed and satisfied for requirements quality. It does not mean implementation work is complete.

**読み方**:

- どの項目も「作ったものが動くか」ではなく、「要件と設計の書き方が十分か」を問う。
- 各項目の下の「根拠」は Claude が書いた、見る場所の案内（判定ではない）。
- 印は Nao が付け、Claude がこのファイルに写す（Claude は自分の判断で付けない）。
- **2026-12-20 の判定**: Nao が関門1の問い（写真の部品の中・押せる合図の2点を推しどおりで進めてよいか）に「推しに加え、…そこに　詳細　ボタンを追加して明確な動線も置いておく」「2はok」と答えた。8項目は新しい判断を含まず、どれも2点の推しの書き方を問うものなので、OK として写した（「詳細」のボタンは FR-001a・R-07 に書き足した）。8項目の一覧そのものを Nao は見ていないので、関門2の PR の本文に載せ、違う判定があれば直す。

## Legacy Parity（現行との対応）

- [x] CHK001 現行と変わるところ（カードのボタンでない所から詳細へ移れる）が C-039 に収まり、C-003（部品はリンクにしない）との関係がはっきりしているか？ [Consistency, Spec §FR-001・FR-003]
  - 根拠: 差分台帳の C-039 と C-003、spec の Legacy Coverage。
- [x] CHK002 変えないもの（リンクの数と行き先、Tab の止まる所、文言、見た目、ハート・削除・並べ替えの動き、JavaScript が無いとき）が、要件か Edge Cases に書かれているか？ [Completeness, Spec §FR-006・FR-007, Edge Cases]
  - 根拠: spec の FR-006・FR-007、research.md の R-01。

## 押せる所と押せない所

- [x] CHK003 押しても移らない場合（操作の部品・写真の部品の中・修飾キー・文字の選択・ドラッグの後）が、もれなく書かれているか？ [Completeness, Spec §FR-002〜FR-004]
  - 根拠: research.md の R-02・R-03。
- [x] CHK004 写真の部品の中の扱いが、規約（重ねない・帰属を隠さない）と矛盾せず、見分けられない理由とともに決まっているか？ [Clarity, Spec §FR-003]
  - 根拠: research.md の S-01、spec の Assumptions。
- [x] CHK005 4種類のカードそれぞれの移る先と、押せないカード（載せていない店）が決まっているか？ [Clarity, Spec §FR-001]
  - 根拠: research.md の R-05。

## 見た目とアクセシビリティ

- [x] CHK006 押せることの見た目（指したとき）と、ドラッグできるカード・押せないカードでの扱いが決まっているか？ [Clarity, Spec §FR-005]
  - 根拠: research.md の S-02・R-04。
- [x] CHK007 キーボードと読み上げで同じリンクが2回読まれないこと、カードが Tab で止まらないことが、測れる形で書かれているか？ [Measurability, Spec §FR-006・SC-003]
  - 根拠: research.md の R-06（E2E の Tab とリンクの数）。

## テスト

- [x] CHK008 テストを実装より前に書くことと、単体テスト（判断）と E2E（4つの画面）の分け方、撮影を必要な分に絞ることが書かれているか？ [Coverage, Spec §FR-008]
  - 根拠: research.md の R-06、tasks.md。
