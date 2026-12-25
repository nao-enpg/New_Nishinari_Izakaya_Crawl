// ブラウザ側の知らせ（画面の下の帯）の状態（specs/007-error-notices の data-model.md の 6、research.md R-01、contracts/screens.md の 2、tasks.md T013）。
// F3 の ClientFlashProvider（specs/003-auth-mypage の research.md R-16）を作り替えた。表示は app/components/action-notice-bar.tsx。
// 画面を移らずに出す知らせ（ログインの失敗・その場の編集・ハート・並べ替え・現在地・地図など）を持つ。Cookie のフラッシュ（移った先でヘッダーの下に出す）とは別。
// - 渡せるのは種類（FlashType）と、辞書の flash.messages のキー（FlashKey）と、ログインのリンクを出すか（login）と、行き先のリンク（link。F14）だけ。文言は呼ぶ側が持たない
// - 1つだけ: 新しい show は前の知らせを置き換える。show のたびに番号を増やす（表示する側が key に使い、同じ文の知らせも出し直して読み上げ直す）
// - show のときにフォーカスのあった要素を覚える（閉じるボタンで閉じたときのフォーカスの戻り先）
// - 次にサイトの中で移動したら（useLocation().key が変わったら）消す。最初の描画では消さない。時間では消えない
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef } from "react";
import { useLocation } from "react-router";

import type { NoticeSpec } from "~/lib/action-notice";

export interface ActionNoticeState {
  /** 今の知らせ（無ければ null） */
  notice: NoticeSpec | null;
  /** 知らせの番号。show のたびに増える（clear しても戻さない） */
  id: number;
  /** show のときにフォーカスのあった要素（閉じた後の戻り先。無ければ null） */
  returnFocusTo: HTMLElement | null;
}

export type ActionNoticeAction = { type: "show"; notice: NoticeSpec; returnFocusTo: HTMLElement | null } | { type: "clear" };

export const INITIAL_ACTION_NOTICE_STATE: ActionNoticeState = { notice: null, id: 0, returnFocusTo: null };

/** 状態の移り変わり（純粋）。show は置き換えて番号を増やす。clear は消す（出ていなければ同じ状態を返す） */
export function actionNoticeReducer(state: ActionNoticeState, action: ActionNoticeAction): ActionNoticeState {
  if (action.type === "show") {
    const { type, key, login, link, values } = action.notice;
    const notice: NoticeSpec = { type, key };
    if (login === true) notice.login = true;
    // 行き先のリンク（F14。specs/014-in-page-actions の research.md R-03）
    if (link !== undefined) notice.link = { to: link.to, label: link.label };
    // 文に埋める値（F24 の遠いときの距離。specs/024-izakaya-checkins の research.md R-10）
    if (values !== undefined) notice.values = { ...values };
    return { notice, id: state.id + 1, returnFocusTo: action.returnFocusTo };
  }
  if (state.notice === null && state.returnFocusTo === null) return state;
  return { ...state, notice: null, returnFocusTo: null };
}

export interface ActionNoticeValue extends ActionNoticeState {
  show(notice: NoticeSpec): void;
  clear(): void;
}

export const ActionNoticeContext = createContext<ActionNoticeValue>({
  ...INITIAL_ACTION_NOTICE_STATE,
  show: () => {},
  clear: () => {},
});

/** 今フォーカスのある要素（body と、無いときは null） */
function focusedElement(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const active = document.activeElement;
  return active instanceof HTMLElement && active !== document.body ? active : null;
}

export function ActionNoticeProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(actionNoticeReducer, INITIAL_ACTION_NOTICE_STATE);
  const show = useCallback((notice: NoticeSpec) => {
    dispatch({ type: "show", notice, returnFocusTo: focusedElement() });
  }, []);
  const clear = useCallback(() => dispatch({ type: "clear" }), []);

  // 移動したら消す。最初の描画の key は覚えるだけ（開発の StrictMode の2回目の実行でも、同じ key なら何もしない）
  const { key: locationKey } = useLocation();
  const lastKey = useRef(locationKey);
  useEffect(() => {
    if (lastKey.current === locationKey) return;
    lastKey.current = locationKey;
    clear();
  }, [locationKey, clear]);

  const value = useMemo<ActionNoticeValue>(() => ({ ...state, show, clear }), [state, show, clear]);
  return <ActionNoticeContext.Provider value={value}>{children}</ActionNoticeContext.Provider>;
}

export function useActionNotice(): ActionNoticeValue {
  return useContext(ActionNoticeContext);
}

/**
 * 閉じるボタンで閉じた後のフォーカス（R-01）。帯を出した操作の要素が画面に残っていればそこへ、無ければ本文の見出しへ（findHeading）。
 * どちらも無ければ何もしない
 */
export function focusAfterClose(returnFocusTo: HTMLElement | null, findHeading: () => HTMLElement | null): void {
  if (returnFocusTo !== null && returnFocusTo.isConnected) {
    returnFocusTo.focus();
    return;
  }
  findHeading()?.focus();
}
