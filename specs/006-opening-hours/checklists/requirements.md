# Specification Quality Checklist: 営業時間と閉業（F6）

**Purpose**: Validate specification completeness and quality before proceeding to planning
**Created**: 2026-12-12
**Feature**: [spec.md](../spec.md)

## Content Quality

- [x] No implementation details (languages, frameworks, APIs)
- [x] Focused on user value and business needs
- [x] Written for non-technical stakeholders
- [x] All mandatory sections completed

## Requirement Completeness

- [x] No [NEEDS CLARIFICATION] markers remain
- [x] Requirements are testable and unambiguous
- [x] Success criteria are measurable
- [x] Success criteria are technology-agnostic (no implementation details)
- [x] All acceptance scenarios are defined
- [x] Edge cases are identified
- [x] Scope is clearly bounded
- [x] Dependencies and assumptions identified

## Feature Readiness

- [x] All functional requirements have clear acceptance criteria
- [x] User scenarios cover primary flows
- [x] Feature meets measurable outcomes defined in Success Criteria
- [x] No implementation details leak into specification

## Notes

- 2026-12-12 specify の自己点検（1回目で全項目が合格）。
- 「実装の詳細を含まない」について: FR-005・FR-006（F4 の写真の部品と代替の画像、画面に入ったときに作る）、FR-007（保存しない）、FR-008（帰属）、FR-011（費用の見積もり）、FR-013〜FR-015（単体テスト、Google を差し替えた E2E、ビルドの出力の検査）は、差分台帳（A-001・C-003・C-011）と憲法 IV・VI、architecture.md 1・5・11・14 節が spec に求める技術上の要件とテストの要件で、根拠を添えている。憲法「Development Workflow & Quality Gates」と CLAUDE.md の spec-kit の節により、この項目に反するものとしない。Google の部品の名前（Place Details Compact・Place Details）は、Nao が決めたこと（A-001・C-003 の (5)）の前提として Assumptions に書いた。取り方（部品を詳しい版に替えるか、Places API (New) で取って自前で出すか）は書かず、plan に回した。
- 「非エンジニアに向けて書く」について: 利用者に見えるもの（曜日ごとの営業時間、営業中かどうか、閉業、部品に出ない項目、失敗のときの代替の画像）を受け入れシナリオに書き、技術上の要件は FR の「費用」「テスト」の節にまとめた。
- 成功の基準の SC-004（費用）と SC-005（保存0件）は、利用者から見える結果ではなく規約と費用の結果だが、数で確かめられ、道具の名前を含まない。SC-001 は本物の値が要るので、マージの後に staging で確かめる（Assumptions）。
- [NEEDS CLARIFICATION] の印は使っていない。判断の要る項目（閉業をどこで知らせるか、営業時間の情報が無い店の見せ方、月の費用の上限）は、ROADMAP の決まりどおり Assumptions に「clarify で聞く」と書き、FR-003・FR-004 と US1 の3・4には「clarify で決める」とだけ書いた。3項目なので、`/speckit-clarify` は1回で聞ける。
- 「要件が確かめられる」について: FR-003（カードでも知らせるか）と FR-004（情報が無い店の見せ方）は、clarify の答えで中身が決まる。clarify の後の再点検で、答えを FR と受け入れシナリオに書き入れる。
- F4 の spec の FR-008（評価・種類・価格帯を出す）は、flow-forward で直さず、FR-009 で置き換えると書いた（憲法「Development Workflow & Quality Gates」）。差分台帳は v0.18 で C-003 に (5) を足し、A-001 に1週間の営業時間を書き足した。ROADMAP の F6 の行と欄も、範囲（評価・種類・価格帯を出さない）を先に直した。
- 2026-12-12 clarify（1回、3問）の後の再点検: 全項目が引き続き合格。答え（閉業と営業時間の情報が無い店は Google の部品に任せて自前では何もしない、費用の上限は新しく付けない）は `## Clarifications` と、FR-003・FR-004・FR-011・FR-012、US1 の本文と受け入れシナリオ3・4、Edge Cases、Key Entities、対応表、Assumptions に書き入れた。上の「clarify の答えで中身が決まる」と書いた FR-003・FR-004 は、どちらも確かめられる形（自前の表示・文言・問い合わせを足さない）になった。差分台帳は v0.18 の A-001 に書いた。取り方（部品を詳しい版に替えるか、Places API (New) で取るか）は plan に回したまま。
- 2026-12-12 試作（plan の S-02 で P2 を選んだ）の後の再点検: 全項目が引き続き合格。詳細ページの部品に営業中かどうかの子を入れないことに合わせて、US1 の本文と受け入れシナリオ2・6、US2 の Independent Test と4、FR-002、FR-009、Key Entities、Assumptions を直した。FR-002 は「詳細では営業時間の部品が出すものに任せ、自前では足さない」という確かめられる形にした。「写真の場所に」の文（FR-001 など）は、P2 でもそのまま正しい。
