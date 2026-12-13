// マイページの名前のその場の編集（app/routes/profile.tsx）の、欄の下の理由とフォーカスの合図（specs/007-error-notices の contracts/screens.md の 3・5、FR-009）。
// 純粋な関数だけ（サーバーとブラウザの両方で読み込む）。T056 のレビューで直した決まり:
// - 送り始めたら、前の理由を消す（今の値が通るかはまだ分からない）
// - 422 の結果: 理由を出し、欄へフォーカスを移す合図（focusToken）を替える（同じ理由が続いても替える）
// - 422 でない結果（通信・サーバーの失敗、ログインが切れた、成功）: 理由を消し、合図は替えない
//   （帯の知らせはフォーカスを動かさない。FR-009。前の 422 の理由を欄の下に残さない）
// - 編集を閉じたら、理由を消す
// 旅程表の作成・編集のフォーム（app/components/plan-form.tsx の planFormReasons）と同じ決まり
export type ProfileNameReason = "blank" | "too_long";

export type InlineNameState = {
  /** 欄の下に出す理由（422 の reason） */
  reason: ProfileNameReason | null;
  /** 欄へフォーカスを移す合図（替わるたびに、理由があれば欄へ移る） */
  focusToken: number;
};

export type InlineNameEvent = { type: "submit" } | { type: "result"; result: unknown } | { type: "close" };

export const INITIAL_INLINE_NAME_STATE: InlineNameState = { reason: null, focusToken: 0 };

/** 名前の更新の 422 の値（{ error: "invalid_name", reason, name }。contracts/http.md の 3）なら、その理由 */
function invalidNameReason(result: unknown): ProfileNameReason | null {
  if (result === null || typeof result !== "object" || !("error" in result) || result.error !== "invalid_name" || !("reason" in result)) return null;
  return result.reason === "blank" || result.reason === "too_long" ? result.reason : null;
}

export function inlineNameReducer(state: InlineNameState, event: InlineNameEvent): InlineNameState {
  switch (event.type) {
    case "submit":
    case "close":
      return state.reason === null ? state : { ...state, reason: null };
    case "result": {
      const reason = invalidNameReason(event.result);
      if (reason === null) return state.reason === null ? state : { ...state, reason: null };
      return { reason, focusToken: state.focusToken + 1 };
    }
  }
}
