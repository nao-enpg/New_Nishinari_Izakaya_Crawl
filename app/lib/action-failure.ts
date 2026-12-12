// 失敗の種類と、clientAction で失敗を受け止める決まり（specs/007-error-notices の data-model.md の 1・7、research.md R-02・R-03〈T003 で確かめた形〉）。
// 純粋な関数だけ。サーバーとブラウザの両方で読み込むので、.server のモジュールを値として読み込まない。
// - classifyThrown: serverAction() が投げた値を、投げ直す（リダイレクト・400〜499・取り消し）／通信の失敗／サーバーの失敗に分ける
// - runServerAction: 返した値はそのまま、投げた失敗は { ok: false, error } の1つの形にして返す（画面がエラーページに替わらないように）
// - isFailedActionResult: 送った後の読み直しを止めるか（shouldRevalidate が使う）
import { isRouteErrorResponse } from "react-router";

export type ActionFailure =
  | "validation" // 入力の検証（欄ごとの理由は field-errors.ts）
  | "unauthenticated" // ログインしていない（切れた）
  | "not_found" // 無い・他人の・載せていない（区別しない。FR-004）
  | "conflict" // ほかの画面で変わっていた（並べ替えの 409）
  | "invalid" // 本文の形が合わない（並べ替えの 400。ふつうは起きない）
  | "network" // 通信の失敗（clientAction が受け止めた TypeError）
  | "server"; // サーバーの失敗（500 以上のエラーの応答と、中身を消した Error）

/** clientAction（runServerAction）が作る失敗。どの経路もこの1つの形（data-model.md の 7） */
export type ClientActionFailure = { ok: false; error: "network" | "server" };

export type ThrownClassification = { kind: "rethrow" } | { kind: "failure"; failure: "network" | "server" };

const RETHROW: ThrownClassification = { kind: "rethrow" };
const NETWORK: ThrownClassification = { kind: "failure", failure: "network" };
const SERVER: ThrownClassification = { kind: "failure", failure: "server" };

/** 状態コードで分ける: 300〜499 は投げ直す（リダイレクト・404 のエラーページは React Router に任せる）、500 以上はサーバーの失敗 */
function byStatus(status: number): ThrownClassification {
  return status >= 500 ? SERVER : RETHROW;
}

/**
 * serverAction() が投げた値を分ける（R-03）。
 * - Response（redirect() が作るリダイレクト、そのまま投げた応答）・React Router のエラーの応答（ErrorResponseImpl）: 状態コードで分ける
 * - DOMException の AbortError（画面の移動で取り消された）: 投げ直す
 * - TypeError（fetch が届かない）と、cause が TypeError の Error（応答の途中で通信が切れて turbo-stream を読めない）: 通信の失敗
 * - ほかの Error（本番で中身を消した "Unexpected Server Error"、壊れた応答）と、Error でない値: サーバーの失敗
 */
export function classifyThrown(error: unknown): ThrownClassification {
  if (error instanceof Response) return byStatus(error.status);
  if (isRouteErrorResponse(error)) return byStatus(error.status);
  if (error instanceof DOMException && error.name === "AbortError") return RETHROW;
  if (error instanceof TypeError) return NETWORK;
  if (error instanceof Error && error.cause instanceof TypeError) return NETWORK;
  return SERVER;
}

/** serverAction() を包む。返した値はそのまま、投げた失敗は { ok: false, error } にして返し、投げ直すものは同じ値を投げ直す */
export async function runServerAction<T>(serverAction: () => Promise<T>): Promise<T | ClientActionFailure> {
  try {
    return await serverAction();
  } catch (error) {
    const classified = classifyThrown(error);
    if (classified.kind === "rethrow") throw error;
    return { ok: false, error: classified.failure };
  }
}

const READ_AGAIN_STOPPERS: ReadonlySet<unknown> = new Set(["network", "server", "unauthenticated"]);

/**
 * 送った結果が、通信・サーバー・ログインの失敗の値か（R-03）。真なら、送った経路と root は loader を読み直さない
 * （電波が無いと読み直しも失敗し、エラーページになるため）。成功・422・409・404 の値と undefined は偽
 */
export function isFailedActionResult(actionResult: unknown): boolean {
  if (actionResult === null || typeof actionResult !== "object") return false;
  return READ_AGAIN_STOPPERS.has((actionResult as { error?: unknown }).error);
}
