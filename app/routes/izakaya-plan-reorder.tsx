// 旅程表の店の並べ替え（`PATCH /izakaya_plans/:id/reorder`。specs/005-plans の contracts/http.md の R19・「並べ替え」、research.md R-01・R-03・R-05・R-06・S-06、
// data-model.md の 3「並べ替え」、tasks.md T040）。
// - 画面の経路（loader・action・clientAction・何も描かない部品）にする。loader は、いつも 404 を投げる。部品は null
// - action: 方法の確かめ（PATCH 以外は 404。ログインの確かめより先）→ ログイン中か（requireUser を使わず userContext を直接見る。画面の中の要求なので、
//   ログインの画面へは移さず、401 の JSON）→ :id（動かした店の行。`^[1-9][0-9]{0,8}$` だけ。ほかは 404 の JSON）→ 本文（JSON。65,536 バイトまで。readReorderJson）→
//   parseReorderBody（形が合わなければ 400 の JSON）→ reorderPlanItems（持ち主と組の確かめは文の中）。読むのは本文の order だけ（クエリ・ほかの項目は読まない）
// - 応答は `data()` で返す（投げない）。200 { ok: true }・400 invalid・401 unauthenticated・404 not_found・409 conflict・500 server
// - D1 の失敗（例外）は捕まえて、F3 の `type: "error"` の1行（buildDetaillessErrorLog。D1 のエラーの文・旅程表名・並べ替えの本文を出さない）を出し、500 の JSON を返す
// - clientAction: serverAction() を包む。投げた失敗（React Router のエラーの応答で状態 500 以上）は { ok: false, error: "server" }、通信の失敗などほかの例外は
//   { ok: false, error: "network" } にして返す（useFetcher は、投げた失敗を呼んだ経路の ErrorBoundary に出し、詳細の画面がエラーページに替わるため。R-05）
import { env } from "cloudflare:workers";
import { data, isRouteErrorResponse } from "react-router";

import type { Route } from "./+types/izakaya-plan-reorder";
import { userContext } from "~/lib/auth/user-context";
import { parseId } from "~/lib/izakaya-search";
import { reorderPlanItems } from "~/lib/plans.server";
import { readReorderJson } from "~/lib/plans-request.server";
import { parseReorderBody, type PlanFailure } from "~/lib/plans/rules";
import { buildDetaillessErrorLog, formatErrorLog } from "../../workers/request-log";

/** 並べ替えの応答（画面の fetcher.data の形。data-model.md の 6） */
export type ReorderActionResult = { ok: true } | { ok: false; error: PlanFailure };

/** GET・HEAD は、いつも 404 */
export function loader(): never {
  throw new Response(null, { status: 404 });
}

const failure = (error: PlanFailure, status: number) => data<ReorderActionResult>({ ok: false, error }, { status });

export async function action({ request, context, params }: Route.ActionArgs) {
  // 受けない方法は 404（ログインの確かめより前。未ログインでも 404）
  if (request.method.toUpperCase() !== "PATCH") throw new Response(null, { status: 404 });

  const user = context.get(userContext);
  if (user === null) return failure("unauthenticated", 401);

  const movedId = parseId(params.id);
  if (movedId === null) return failure("not_found", 404);

  const parsed = parseReorderBody(await readReorderJson(request), movedId);
  if (!parsed.ok) return failure("invalid", 400);

  let result;
  try {
    result = await reorderPlanItems(env.DB, user.id, movedId, parsed.order, new Date());
  } catch (error) {
    // D1 のエラーの文は値を含みうるので出さない。名前だけの1行（旅程表名・並べ替えの本文・クエリを出さない）
    console.error(formatErrorLog(buildDetaillessErrorLog(request, error)));
    return failure("server", 500);
  }
  if (result === "ok") return data<ReorderActionResult>({ ok: true });
  return result === "conflict" ? failure("conflict", 409) : failure("not_found", 404);
}

/**
 * ブラウザの中で action を包む。サーバーの失敗（状態 500 以上の React Router のエラーの応答）と、通信の失敗などほかの例外を、
 * 投げずに { ok: false, error } にして返す（画面のエラーの境界に行かないように）
 */
export async function clientAction({ serverAction }: Route.ClientActionArgs): Promise<ReorderActionResult> {
  try {
    return (await serverAction()) as ReorderActionResult;
  } catch (error) {
    if (isRouteErrorResponse(error) && error.status >= 500) return { ok: false, error: "server" };
    return { ok: false, error: "network" };
  }
}

/** 画面の経路にするためだけの部品（描かれることは無い） */
export default function IzakayaPlanReorder() {
  return null;
}
