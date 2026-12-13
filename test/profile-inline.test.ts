// マイページの名前のその場の編集の、欄の下の理由とフォーカスの合図（app/lib/profile-inline.ts。specs/007-error-notices の contracts/screens.md の 3・5、
// FR-009、T056 のレビューで直した）。
// - 送り始めたら、前の理由を消す（今の値が通るかはまだ分からない）
// - 422 の結果: 理由を出し、欄へフォーカスを移す合図を替える（同じ理由が続いても替える）
// - 422 でない結果（通信・サーバーの失敗、ログインが切れた、成功）: 理由を消し、合図は替えない（帯の知らせはフォーカスを動かさない。FR-009）
// - 編集を閉じたら、理由を消す
// workerd には DOM が無いので、合図が替わったときに欄へ focus() することは E2E（e2e/error-notices.spec.ts）で確かめる
import { describe, expect, it } from "vitest";

import { INITIAL_INLINE_NAME_STATE, inlineNameReducer, type InlineNameState } from "../app/lib/profile-inline";

const TOO_LONG = { error: "invalid_name", reason: "too_long", name: "合成の長い名前" };
const BLANK = { error: "invalid_name", reason: "blank", name: "" };

function after422(): InlineNameState {
  return inlineNameReducer(INITIAL_INLINE_NAME_STATE, { type: "result", result: TOO_LONG });
}

describe("inlineNameReducer", () => {
  it("初めは理由が無い", () => {
    expect(INITIAL_INLINE_NAME_STATE).toEqual({ reason: null, focusToken: 0 });
  });

  it("422 の結果: 理由を出し、フォーカスの合図を替える", () => {
    const state = after422();
    expect(state.reason).toBe("too_long");
    expect(state.focusToken).not.toBe(INITIAL_INLINE_NAME_STATE.focusToken);
  });

  it("422 が続いたら（同じ理由でも）、合図を替える（欄へ移り直す）", () => {
    const first = after422();
    const second = inlineNameReducer(inlineNameReducer(first, { type: "submit" }), { type: "result", result: { ...TOO_LONG } });
    expect(second.reason).toBe("too_long");
    expect(second.focusToken).not.toBe(first.focusToken);
    const third = inlineNameReducer(inlineNameReducer(second, { type: "submit" }), { type: "result", result: BLANK });
    expect(third.reason).toBe("blank");
    expect(third.focusToken).not.toBe(second.focusToken);
  });

  it("送り始めたら、前の理由を消す。合図は替えない", () => {
    const state = after422();
    expect(inlineNameReducer(state, { type: "submit" })).toEqual({ reason: null, focusToken: state.focusToken });
  });

  it.each([
    { ok: false, error: "network" },
    { ok: false, error: "server" },
    { error: "unauthenticated" },
    { ok: true },
  ] as const)("422 の後に 422 でない結果 %j: 理由を消し、合図は替えない（フォーカスを動かさない）", (result) => {
    const state = after422();
    expect(inlineNameReducer(state, { type: "result", result })).toEqual({ reason: null, focusToken: state.focusToken });
    // 送り始め → 結果の順でも同じ
    const submitted = inlineNameReducer(state, { type: "submit" });
    expect(inlineNameReducer(submitted, { type: "result", result })).toEqual({ reason: null, focusToken: state.focusToken });
  });

  it("422 の形でない値（理由が知らないもの）は 422 として扱わない", () => {
    const state = inlineNameReducer(INITIAL_INLINE_NAME_STATE, { type: "result", result: { error: "invalid_name", reason: "unknown", name: "" } });
    expect(state).toEqual(INITIAL_INLINE_NAME_STATE);
  });

  it("編集を閉じたら、理由を消す", () => {
    expect(inlineNameReducer(after422(), { type: "close" }).reason).toBeNull();
    expect(inlineNameReducer(INITIAL_INLINE_NAME_STATE, { type: "close" })).toBe(INITIAL_INLINE_NAME_STATE);
  });
});
