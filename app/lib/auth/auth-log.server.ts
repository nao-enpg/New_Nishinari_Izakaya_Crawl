// ログインとログアウトのログの行（specs/003-auth-mypage の contracts/logs-and-jobs.md の `type: "auth"`、research.md R-19、FR-003・FR-026）。
// 出すのは決まった項目だけ（event・reason・newUser・via・hadSession）。番号（ユーザー・セッション）・名前・Google アカウントの ID・
// メールアドレス・セッション ID・トークンは、引数に余計な項目があっても出さない（項目を1つずつ写す）。
import type { IdTokenErrorCode } from "./verify-id-token.server";

/** ログインの経路。firebase は本物の Google ログイン、e2e はテスト用ログイン（E2E のビルドだけ） */
export type AuthVia = "firebase" | "e2e";

/** ログインに失敗した理由のコード（確かめの失敗のコードと、新しい人で名前が無いとき） */
export type LoginFailureReason = IdTokenErrorCode | "no_name";

export type AuthLogInput =
  | { event: "login"; newUser: boolean; via: AuthVia }
  | { event: "login_failed"; reason: LoginFailureReason; via: AuthVia }
  | { event: "logout"; hadSession: boolean };

export type AuthLog = { type: "auth" } & AuthLogInput;

/** 行を作る。入力から決まった項目だけを、決まった順で写す */
export function buildAuthLog(input: AuthLogInput): AuthLog {
  switch (input.event) {
    case "login":
      return { type: "auth", event: "login", newUser: input.newUser, via: input.via };
    case "login_failed":
      return { type: "auth", event: "login_failed", reason: input.reason, via: input.via };
    case "logout":
      return { type: "auth", event: "logout", hadSession: input.hadSession };
  }
}

export function formatAuthLog(log: AuthLog): string {
  return JSON.stringify(log);
}
