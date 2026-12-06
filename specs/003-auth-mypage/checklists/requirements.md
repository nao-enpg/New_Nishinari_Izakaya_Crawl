# Specification Quality Checklist: 認証とマイページ（F3）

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
- 「実装の詳細を含まない」について: FR-019〜FR-021（ID トークンの確かめの項目、JSON だけ・5分以内、セッション ID のハッシュと `__Host-session` の Cookie の属性）、FR-024（Origin と Sec-Fetch-Site による 403）、FR-025（`/__/auth/*` の中継の決まり）、FR-026（ログに出さない値）、FR-028〜FR-029（テスト用ログインと、ビルドに無いことの検査）、FR-032（Vitest と workerd 上のローカルの D1、Playwright の E2E）は、憲法 III・VI と architecture.md 7 節・13 節が spec に求める技術上の要件とテストの要件で、根拠を添えている。憲法「Development Workflow & Quality Gates」と CLAUDE.md の spec-kit の節により、この項目に反するものとしない。方式とライブラリの選び方（ログインの方式、セッションのテーブルの形、公開鍵の持ち方、アプリ内ブラウザの判定、期限切れの削除の時刻、テスト用ログインの作り）は書かず、plan に回した。
- 「非エンジニアに向けて書く」について: 利用者の操作と見えるもの（ボタン・文言・知らせ・移る先）を受け入れシナリオに書き、技術上の要件は FR の「セッションとログインの証明」の節にまとめた。
- 成功の基準の SC-002（ログインの証明）・SC-006（ビルド）は、利用者から見える結果ではなく安全の結果だが、数で確かめられ、道具の名前を含まない。
- [NEEDS CLARIFICATION] の印は使っていない。判断の要る4項目（C-009 のセッションの期間、Q-005 のログインの後の移る先、C-002 の `/login` と旧 URL `/oauth/*` の扱い、名前の長さの上限）は、ROADMAP の決まりどおり Assumptions に「clarify で聞く」と書いた。`/speckit-clarify` で1回（5問まで）で聞く。
- 名前の長さの上限は、ROADMAP の F3 の「clarify で聞く」に無いが、現行に上限が無く、付けるなら現行との違い（差分台帳に足す）になるので、推測で決めずに clarify で聞く。
- D-029 は差分台帳の「機能」列が F1 / F3 で、「F3 で決め直す」と書いてあるが、ROADMAP の F3 の「差分台帳」の欄に無かった。ROADMAP の F3 の欄に足し（ROADMAP が台帳の割り当ての正）、対応表に入れた。
- 2026-12-06 clarify の後の再点検: 4問の答え（C-009 のセッションの期間、Q-005 のログインの後の移る先、C-002 の `/login` と旧 URL、C-020 の名前の長さの上限）を反映し、FR-033・FR-034 を足した。全項目が合格のまま（変わった項目は無い）。「clarify で聞く」は残っていない。失敗の知らせに理由を出すことは、Nao の希望で Issue #17 に挙げた（F3 は現行の文言を引き継ぐ）。
