# Specification Quality Checklist: 旅程表（F5）

**Purpose**: Validate specification completeness and quality before proceeding to planning
**Created**: 2026-12-08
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

- 2026-12-08 specify の自己点検（1回目で全項目が合格）。
- 「実装の詳細を含まない」について: FR-002・FR-007（F4 の写真の部品と代替の画像、部品の上に文字を重ねない）、FR-017・FR-020（原子的な並べ替えと削除、F2 の `deletePlan`）、FR-028〜FR-030（持ち主の確認、子の文にも持ち主の条件、許可した項目だけを読む、ログの項目を足さない）、FR-031（失敗の種類をコードの中で区別して持つ）、FR-032（workerd 上のローカルの D1、`batch()` の巻き戻り、Playwright の E2E、ビルドの出力の検査）は、差分台帳（C-003・C-011・D-001・D-002）と憲法 II・III・IV・VI、architecture.md 8・11・14 節、ROADMAP の F5「F7 への備え」が spec に求める技術上の要件とテストの要件で、根拠を添えている。憲法「Development Workflow & Quality Gates」と CLAUDE.md の spec-kit の節により、この項目に反するものとしない。方式の選び方（ドラッグ＆ドロップのライブラリ、削除の確認の出し方、並べ替えの要求の形、要求の中で Prisma を使うか、テーブルや列を足すか）は書かず、plan に回した。
- 「非エンジニアに向けて書く」について: 利用者の操作と見えるもの（ボタン・文言・知らせ・移る先）を受け入れシナリオに書き、技術上の要件は FR の「安全」「F7 への備え」「テスト」の節にまとめた。
- 成功の基準の SC-001（他人の行が変わらない）・SC-004（店が消えたり重なったりしない）・SC-005（途中の失敗）・SC-006（持ち主）は、利用者から見える結果ではなく安全と完全性の結果だが、数で確かめられ、道具の名前を含まない。
- [NEEDS CLARIFICATION] の印は使っていない。判断の要る項目（D-014、D-015、D-016、Q-004、Q-010、C-012・C-019 の旅程表の中の扱い、ドラッグできない人のための並べ替えの手段）は、ROADMAP の決まりどおり Assumptions に「clarify で聞く」と書き、FR には「clarify の決定に従う」とだけ書いた。7項目あるので、`/speckit-clarify` を2回に分けて聞く。
- 「要件が確かめられる」について: FR-001・FR-011・FR-023（並び順）、FR-002（カードの写真の店）、FR-005（検証）、FR-008（説明の文言）、FR-012（重ね）、FR-018（ドラッグできない人の手段）、FR-024（載せていない店）は、clarify の答えで中身が決まる。clarify の後の再点検で、答えを FR と受け入れシナリオに書き入れる。
- plan で決める項目（ライブラリ、ログインの後の戻り先、削除の確認の出し方と JavaScript が無いときの扱い、番号の読み方〈C-021 にそろえる〉、本人以外の応答、並べ替えの要求の形、非公開の知らせの種類、カードの作り）は Assumptions にある。
- 2026-12-08 clarify（2回、計7問）の後の再点検: 全項目が引き続き合格。答えは `## Clarifications` と、FR-001・FR-002・FR-005・FR-006・FR-008・FR-011・FR-012・FR-015〜FR-018・FR-024・FR-025・FR-032、US1 の 5、US2 の 6、US3 の 1〜3・7・8、Edge Cases、対応表、SC-003、Assumptions に書き入れた。上の「clarify の答えで中身が決まる」と書いた FR は、どれも確かめられる形になった。新しい違い D-032（「上へ」「下へ」のボタン）と、C 表に移した D-015・D-016・Q-010、F5 の分を足した C-012・C-019・Q-004・D-014 は、差分台帳 v0.15 に書いた。plan に回したもの（取っ手の形にするか、「上へ」「下へ」の見た目、ライブラリのキーボードでのドラッグを残すか）は Assumptions の「plan で比べて、関門1で Nao が承認」に足した。
