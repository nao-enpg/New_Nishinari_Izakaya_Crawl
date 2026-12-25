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
  | "limited" // 1日の上限に達した（クチコミを書く・チェックインの 429。F23 の specs/023-izakaya-reviews の data-model.md の 5）
  | "no_location" // 店の座標が無い・期限切れ（チェックインの 409。F24 の specs/024-izakaya-checkins の contracts/http.md の 1）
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

/**
 * 画面を移らない削除（店を外す・旅程表の削除）の「すでに無い」の値（404 の { ok: false, error: "not_found" }）か（F14。specs/014-in-page-actions の
 * research.md R-04）。真なら、送った画面の loader を読み直す（ほかの画面で消えたものを画面から外す）。React Router は、4xx の action の後は既定で読み直さないため
 */
export function isGoneActionResult(actionResult: unknown): boolean {
  if (actionResult === null || typeof actionResult !== "object") return false;
  const { ok, error } = actionResult as { ok?: unknown; error?: unknown };
  return ok === false && error === "not_found";
}

const LOCAL_BASE = "http://same-page.invalid";

/**
 * 投げられた転送（Response の 300〜399）の行き先が今の画面（パスとクエリ）と同じなら、`X-Remix-Replace` を付けた同じ転送を返す。ほかの値は同じ値のまま。
 * 画面を移る送信を fetcher で送る（S-04）と、React Router は fetcher の転送を履歴に足す（push）が、今までの `<Form>` の送信は、同じ画面への転送を
 * 置き換え（replace）にしていた。旅程表一覧の削除（→ 旅程表一覧）と詳細の店を外す（→ 同じ詳細）で、履歴の数を今と同じにするために使う（tasks.md T033）
 */
export function replaceRedirectToSamePage(thrown: unknown, currentPath: string): unknown {
  if (!(thrown instanceof Response) || thrown.status < 300 || thrown.status > 399) return thrown;
  const location = thrown.headers.get("Location");
  if (location === null) return thrown;
  const target = new URL(location, LOCAL_BASE + currentPath);
  if (target.origin !== LOCAL_BASE || target.pathname + target.search !== currentPath) return thrown;
  const headers = new Headers(thrown.headers);
  headers.set("X-Remix-Replace", "true");
  return new Response(null, { status: thrown.status, headers });
}

/**
 * runServerAction と同じ。ただし、今の画面への転送は置き換え（X-Remix-Replace）にして投げ直す（replaceRedirectToSamePage）。
 * 旅程表の更新・削除（app/routes/plan.tsx）と店を外す（app/routes/izakaya-plan.tsx）の clientAction が使う
 */
export function runServerActionOnSamePage<T>(serverAction: () => Promise<T>): Promise<T | ClientActionFailure> {
  return runServerAction(async () => {
    try {
      return await serverAction();
    } catch (error) {
      if (typeof window === "undefined") throw error;
      throw replaceRedirectToSamePage(error, window.location.pathname + window.location.search);
    }
  });
}
