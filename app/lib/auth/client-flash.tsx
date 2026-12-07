// ブラウザ側のフラッシュ（specs/003-auth-mypage の research.md R-16、contracts/screens.md の「フラッシュ」、tasks.md T038）。
// 画面を移らずに出す知らせ（ログインの失敗、その場の編集の失敗）を持つ。Cookie のフラッシュ（移った先で出す）とは別。
// - 渡せるのは種類（FlashType）と、辞書の flash.messages のキー（FlashKey）だけ。文言は呼ぶ側が持たない
// - show のたびに番号（1つずつ増える数）を変える。表示する側が key に使い、同じ文の知らせも出し直して読み上げ直す
// - 次にサイトの中で移動したら（useLocation().key が変わったら）消す。最初の描画では消さない
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router";

import type { FlashKey, FlashType } from "~/lib/flash.server";

export interface ClientFlashValue {
  type: FlashType;
  key: FlashKey;
}

export interface ClientFlashState {
  /** 今の知らせ（無ければ null） */
  flash: ClientFlashValue | null;
  /** 知らせの番号。show のたびに増える（flash が null のときは 0 以上の最後の値） */
  id: number;
  show(flash: ClientFlashValue): void;
  clear(): void;
}

const ClientFlashContext = createContext<ClientFlashState>({
  flash: null,
  id: 0,
  show: () => {},
  clear: () => {},
});

export function ClientFlashProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{ flash: ClientFlashValue | null; id: number }>({ flash: null, id: 0 });
  const show = useCallback((flash: ClientFlashValue) => {
    setState((current) => ({ flash: { type: flash.type, key: flash.key }, id: current.id + 1 }));
  }, []);
  const clear = useCallback(() => {
    setState((current) => (current.flash === null ? current : { ...current, flash: null }));
  }, []);

  // 移動したら消す。最初の描画の key は覚えるだけ（開発の StrictMode の2回目の実行でも、同じ key なら何もしない）
  const { key: locationKey } = useLocation();
  const lastKey = useRef(locationKey);
  useEffect(() => {
    if (lastKey.current === locationKey) return;
    lastKey.current = locationKey;
    clear();
  }, [locationKey, clear]);

  const value = useMemo<ClientFlashState>(
    () => ({ flash: state.flash, id: state.id, show, clear }),
    [state.flash, state.id, show, clear],
  );
  return <ClientFlashContext.Provider value={value}>{children}</ClientFlashContext.Provider>;
}

export function useClientFlash(): ClientFlashState {
  return useContext(ClientFlashContext);
}
