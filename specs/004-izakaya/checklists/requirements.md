# Specification Quality Checklist: 居酒屋（F4）

**Purpose**: Validate specification completeness and quality before proceeding to planning
**Created**: 2026-12-07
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

- 2026-12-07 specify の自己点検（1回目で全項目が合格）。
- 「実装の詳細を含まない」について: FR-008（Places UI Kit の部品と遅延の読み込み）、FR-017・FR-018（Maps JavaScript API、Map ID と AdvancedMarker）、FR-023（座標を URL・ログ・計測・D1 に出さない）、FR-025〜FR-028（Google の値を保存しない、ブラウザ用キーの置き場、帰属の表示、計測の URL）、FR-032・FR-033（workerd 上のローカルの D1、Playwright の E2E、差し替えがビルドに無いことの検査）は、差分台帳（C-003・C-006・C-011・C-015）と憲法 III・IV・VI、architecture.md 7〜11 節が spec に求める技術上の要件とテストの要件で、根拠を添えている。憲法「Development Workflow & Quality Gates」と CLAUDE.md の spec-kit の節により、この項目に反するものとしない。方式の選び方（座標の受け渡し、部品と地図の読み込み方、E2E の差し替えの作り、要求の中で Prisma を使うか、応答の形）は書かず、plan に回した。
- 「非エンジニアに向けて書く」について: 利用者の操作と見えるもの（ボタン・文言・知らせ・移る先）を受け入れシナリオに書き、技術上の要件は FR の「Google の部品・地図と規約」の節とテストの節にまとめた。
- 成功の基準の SC-005（座標）・SC-011（ビルド）は、利用者から見える結果ではなく安全の結果だが、数で確かめられ、道具の名前を含まない。
- [NEEDS CLARIFICATION] の印は使っていない。判断の要る項目（Q-001、Q-002、Q-006、Q-008、Q-004、C-012・C-019 の詳細ページとマイページのお気に入りでの扱い、店名の見せ方、位置情報の許可を拒否したときの表示）は、ROADMAP の決まりどおり Assumptions に「clarify で聞く」と書き、FR には「clarify の決定に従う」とだけ書いた。`/speckit-clarify` を2回に分けて聞く（5問まで × 2）。Issue #17（T29）を F4 で扱うかも、2回目で聞く。
- 「要件が確かめられる」について: FR-005・FR-006・FR-016（並び順）・FR-021（条件の扱い）・FR-024・FR-031 は、clarify の答えで中身が決まる。clarify の後の再点検で、答えを FR と受け入れシナリオに書き入れる。
- 2026-12-07 clarify の1回目（5問）の後の再点検: 5問の答え（Q-001 の組み合わせ、Q-002 の開いた欄、Q-008 の近い10件と条件、Q-006 の日本語のまま、Q-004 のお気に入りの並び順）を FR-002・FR-004〜FR-006・FR-016・FR-017・FR-021・FR-031・SC-008・SC-009 と受け入れシナリオに書き入れた。全項目が合格のまま（変わった項目は無い）。残りの「clarify で聞く」（C-012・C-019 の詳細ページとお気に入りでの扱い、店名の見せ方、位置情報の拒否、Issue #17）は2回目で聞く。Q-008 の答えから出た「近い10件の後に条件を変えたときの扱い」は、plan で比べて関門1で承認する項目にした。
- 2026-12-07 clarify の2回目（4問）の後の再点検: 4問の答え（C-012・C-019 の載せない店は詳細ページ〈404〉とマイページのお気に入りにも出さないこと、見出しなどには自前の店名を使うこと、位置情報が取れないときの画面の中の知らせ〈D-030〉、Issue #17 は ROADMAP の F7 で扱うこと）を FR-001・FR-009・FR-010・FR-013・FR-014・FR-016・FR-018・FR-024・FR-029・FR-031 と受け入れシナリオ・Edge Cases・対応表に書き入れた。「clarify で聞く」の項目は残っていない。全項目が合格のまま（変わった項目は無い）。plan で決める項目（座標の受け渡し、部品の中の店名を消せるか、近い10件の後に条件を変えたときの扱いなど）は Assumptions にある。
