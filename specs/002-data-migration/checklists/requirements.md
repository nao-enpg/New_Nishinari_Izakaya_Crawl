# Specification Quality Checklist: データ層と移行（F2）

**Purpose**: Validate specification completeness and quality before proceeding to planning
**Created**: 2026-12-06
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

- 2026-12-06 specify の自己点検（1回目で全項目が合格）。
- 「実装の詳細を含まない」について: FR-012（DB の参照と連鎖削除の禁止）、FR-014〜FR-016（マイグレーションと CI の検査）、FR-017〜FR-018（upsert と原子的な書き込み）、FR-036〜FR-037（Places API (New) の呼び出し口と secret）、FR-043〜FR-048（Vitest と workerd 上のローカルの D1 による結合テスト）は、憲法 II・III・IV・VI が spec に求める技術上の要件とテストの要件で、根拠を添えている。憲法「Development Workflow & Quality Gates」と CLAUDE.md の spec-kit の節により、この項目に反するものとしない。どの道具・ライブラリで作るか（取り込みの実行の仕方、合成データの作り方、検査の作りなど）は書かず、plan に回した。
- 「非エンジニアに向けて書く」について: F2 には利用者の画面が無いので、読み手は Nao（移行と運用をする人）とし、操作と結果（テーブル・件数・合否）で書いた。
- [NEEDS CLARIFICATION] の印は使っていない。判断の要る5項目（メールアドレス、place_id・座標が無い店、C-012 の非表示の印の決め方、旧サイトの停止後に増えた店、店名の表記）は、ROADMAP の決まりどおり Assumptions に「clarify で聞く」と書いた。`/speckit-clarify` で1回（5問）で聞く。
- place_id の候補が旧 URL の店と同じかを自動で確かめる方法は、Google の文書に書かれていない（候補の Google マップの URL の形）。spec では「確かめられる候補」とだけ書き、方法は T13 と plan に回した（Assumptions）。
- 2026-12-06 clarify の後の再点検: 5問の答え（C-018・C-019・C-012 の印の付け方・新しい店の足し方・店名）を反映した。全項目が合格のまま（変わった項目は無い）。「clarify で聞く」は残っていない。
