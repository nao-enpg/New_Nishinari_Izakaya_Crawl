// CSP の nonce を、サーバーの描画の中で自前のインラインのスクリプトに渡す（差分台帳 A-003、docs/architecture.md 7 節）。
// - app/entry.server.tsx が要求ごとに nonce を作り、NonceProvider で包む。React Router の部品（Links・Scripts・ScrollRestoration・
//   エラー境界）には <ServerRouter nonce> が自動で付けるので、ここを使うのは root.tsx のフォントのスクリプトと gtag のスクリプトだけ
// - ブラウザでは Provider が無いので undefined。ブラウザは nonce の属性を読ませない（空にする）ので、水和で値がずれる。
//   使う側は <script> に suppressHydrationWarning を付ける（React Router の部品と同じ）
import { createContext, useContext, type ReactNode } from "react";

const NonceContext = createContext<string | undefined>(undefined);

export function NonceProvider({ nonce, children }: { nonce: string; children: ReactNode }) {
  return <NonceContext.Provider value={nonce}>{children}</NonceContext.Provider>;
}

/** サーバーの描画では要求の nonce、ブラウザでは undefined */
export function useNonce(): string | undefined {
  return useContext(NonceContext);
}
