// ログイン中のユーザーの context（specs/003-auth-mypage の data-model.md の 6、research.md R-04）。
// root の middleware（app/lib/auth/session-middleware.server.ts）が入れ、requireUser・マイページの loader と action・root の loader が読む。
// 名前はマイページだけが使う（ヘッダーには出さない）。メールアドレス・Google アカウントの ID・セッション ID は入れない。
import { createContext } from "react-router";

export type SessionUser = { id: number; name: string };

/** ログイン中なら { id, name }、そうでなければ null（middleware が入れる前の既定も null） */
export const userContext = createContext<SessionUser | null>(null);
