// お気に入りから旅程表に店を足す（`POST /plans/:id/favorites`。改善点の洗い出しの 10。2026-12-24 Nao「対応」。差分台帳 A-011）。
// - 画面の経路（loader・action・何も描かない部品）にする。action だけの経路にすると、GET に React Router が 400（JSON）を返し、F1 の 404 のエラーページが出ないため
//   （app/routes/izakaya-plans.tsx と同じ）。loader は、いつも 404 を投げる。部品は null
// - action: 方法の確かめ（POST 以外は 404。ログインの確かめより先）→ 本文から izakaya_ids（すべての値）と inline だけを読む（readAddFavoritesRequest。4,096 バイトまで）→
//   requireUser（未ログインは何も足さない）→ `:id`（parseId）→ parseAddFavorites → addPlanItems（持ち主と載せている店の条件は文の中。1文）。
//   行の持ち主はログイン中のユーザーだけ。本文の値で持ち主を指させない
// - 画面を移らない送信（inline=1。旅程表の詳細の「お気に入りから追加」のシートは、動き出した後にしか開かないので、いつもこちら）:
//   足せたら 200 の { ok: true, planId, added }（Cookie の知らせは付けない。帯は画面が出す）。未ログインは 401 の { ok: false, error: "unauthenticated" }。
//   店を選んでいない・形が合わない・多すぎるは 422 の { ok: false, error: "validation" }。旅程表の番号の形が合わない・他人の・無い旅程表・足せる店が1つも無いは
//   404 の { ok: false, error: "not_found" }（区別しない。存在を明かさない）
// - inline の無い要求（ふつうのフォームの送信。今の画面からは送らないが、口としては受ける）: 足せたら 303 /plans/<番号>?locale=<言語> と知らせ（notice・plans_add_favorites_success）。
//   足せなければ 303 で同じ旅程表の詳細（番号の形が合わなければ旅程表一覧）と知らせ（danger・izakaya_plans_create_failure。種類は分けない）。
//   未ログインは /login へ（戻り先は旅程表の詳細）
// - clientAction: 通信とサーバーの失敗を、投げずに { ok: false, error } の値で返す（F7 の runServerAction）
// - D1 の失敗（例外）は、捕まえずに投げる（F1 の 500 のエラーページ）。ログに項目を足さない
import { env } from "cloudflare:workers";
import { data, redirect } from "react-router";

import type { Route } from "./+types/plan-favorites";
import { getLocale, withLocale } from "~/i18n";
import { runServerAction } from "~/lib/action-failure";
import { requireUser } from "~/lib/auth/require-user.server";
import { userContext } from "~/lib/auth/user-context";
import { serializeFlash } from "~/lib/flash.server";
import { parseId } from "~/lib/izakaya-search";
import { addPlanItems } from "~/lib/plans.server";
import { readAddFavoritesRequest } from "~/lib/plans-request.server";
import { parseAddFavorites } from "~/lib/plans/rules";

/** GET・HEAD は、いつも 404 */
export function loader(): never {
  throw new Response(null, { status: 404 });
}

type AddOutcome = { ok: true; planId: number; added: number } | { ok: false; failure: "validation" | "not_found" };

async function addFromBody(planId: number | null, values: readonly string[], userId: number): Promise<AddOutcome> {
  const parsed = parseAddFavorites(values);
  if (!parsed.ok) return { ok: false, failure: "validation" };
  if (planId === null) return { ok: false, failure: "not_found" };
  const added = await addPlanItems(env.DB, userId, planId, parsed.izakayaIds, new Date());
  return added === 0 ? { ok: false, failure: "not_found" } : { ok: true, planId, added };
}

export async function action({ request, params, context }: Route.ActionArgs) {
  // 受けない方法は 404（ログインの確かめより前。未ログインでも 404）
  if (request.method.toUpperCase() !== "POST") throw new Response(null, { status: 404 });

  const locale = getLocale(new URL(request.url));
  const { izakayaIds, inline } = await readAddFavoritesRequest(request);
  const planId = parseId(params.id);
  // 戻り先（ふつうの送信）: 旅程表の詳細。番号の形が合わなければ旅程表一覧（番号は形を確かめた数だけなので、ほかのサイトへ移す道にはならない）
  const backPath = withLocale(planId === null ? "/plans" : `/plans/${planId}`, locale);
  if (inline && context.get(userContext) === null) return data({ ok: false as const, error: "unauthenticated" as const }, { status: 401 });
  const user = requireUser(context, request, backPath);

  const outcome = await addFromBody(planId, izakayaIds, user.id);
  if (inline) {
    if (outcome.ok) return data({ ok: true as const, planId: outcome.planId, added: outcome.added });
    return data({ ok: false as const, error: outcome.failure }, { status: outcome.failure === "validation" ? 422 : 404 });
  }
  const flash = outcome.ok
    ? serializeFlash({ type: "notice", key: "plans_add_favorites_success" })
    : serializeFlash({ type: "danger", key: "izakaya_plans_create_failure" });
  return redirect(backPath, { status: 303, headers: { "Set-Cookie": flash } });
}

/** 通信とサーバーの失敗を、投げずに { ok: false, error } の値で返す（F7 の runServerAction） */
export const clientAction = ({ serverAction }: Route.ClientActionArgs) => runServerAction(serverAction);

/** 画面の経路にするためだけの部品（描かれることは無い） */
export default function PlanFavorites() {
  return null;
}
