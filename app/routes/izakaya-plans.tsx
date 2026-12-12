// 旅程表に店を足す（`POST /izakaya_plans`。specs/005-plans の contracts/http.md の R17・「店の追加」、research.md R-01・R-03・S-05・S-10、
// data-model.md の 2 `parseAddItem`・3「店の追加」、tasks.md T031）。
// - 画面の経路（loader・action・何も描かない部品）にする。action だけの経路にすると、GET に React Router が 400（JSON）を返し、F1 の 404 のエラーページが出ないため
//   （F4 の app/routes/favorites.tsx と同じ）。loader は、いつも 404 を投げる。部品は null
// - action: 方法の確かめ（POST 以外は 404。ログインの確かめより先）→ requireUser（未ログインは何も足さずに /login へ。戻り先は居酒屋一覧）→
//   本文から izakaya_plan[plan_id]・izakaya_plan[izakaya_id] だけを読む（readAddItemForm。1,024 バイトまで。クエリ・ほかの欄は読まない）→ parseAddItem →
//   addPlanItem（持ち主と載せている店の条件は文の中）。行の持ち主は、ログイン中のユーザーだけ
// - 足せたら 303 で /plans/<旅程表の番号>?locale=<言語> と知らせ（notice・izakaya_plans_create_success）。足せない（選んでいない・番号の形が合わない・他人の旅程表・無い旅程表・
//   無い店・載せていない店）は、どれも同じ 303 /izakayas?locale=<言語> と知らせ（alert・izakaya_plans_create_failure）。コードの中では validation（本文の形）と
//   not_found（文が0行）を分けて持つ（FR-031）。応答では分けない（存在を明かさない。S-05）
// - D1 の失敗（例外）は、捕まえずに投げる（F1 の 500 のエラーページ）。ログに項目を足さない
import { env } from "cloudflare:workers";
import { redirect } from "react-router";

import type { Route } from "./+types/izakaya-plans";
import { getLocale, withLocale } from "~/i18n";
import { requireUser } from "~/lib/auth/require-user.server";
import { serializeFlash } from "~/lib/flash.server";
import { addPlanItem } from "~/lib/plans.server";
import { readAddItemForm } from "~/lib/plans-request.server";
import { parseAddItem, type PlanFailure } from "~/lib/plans/rules";

/** GET・HEAD は、いつも 404 */
export function loader(): never {
  throw new Response(null, { status: 404 });
}

type AddOutcome = { ok: true; planId: number } | { ok: false; failure: Extract<PlanFailure, "validation" | "not_found"> };

/** 本文を読み、足す。失敗の種類（validation・not_found）は、ここで分けて持つ */
async function addFromRequest(request: Request, userId: number): Promise<AddOutcome> {
  const parsed = parseAddItem(await readAddItemForm(request));
  if (!parsed.ok) return { ok: false, failure: parsed.failure };
  const planId = await addPlanItem(env.DB, userId, parsed.planId, parsed.izakayaId, new Date());
  return planId === null ? { ok: false, failure: "not_found" } : { ok: true, planId };
}

export async function action({ request, context }: Route.ActionArgs) {
  // 受けない方法は 404（ログインの確かめより前。未ログインでも 404）
  if (request.method.toUpperCase() !== "POST") throw new Response(null, { status: 404 });

  const locale = getLocale(new URL(request.url));
  const listPath = withLocale("/izakayas", locale);
  const user = requireUser(context, request, listPath);

  const outcome = await addFromRequest(request, user.id);
  if (!outcome.ok) {
    // どの失敗も同じ応答（失敗の種類は応答に出さない）
    return redirect(listPath, { status: 303, headers: { "Set-Cookie": serializeFlash({ type: "alert", key: "izakaya_plans_create_failure" }) } });
  }
  return redirect(withLocale(`/plans/${outcome.planId}`, locale), {
    status: 303,
    headers: { "Set-Cookie": serializeFlash({ type: "notice", key: "izakaya_plans_create_success" }) },
  });
}

/** 画面の経路にするためだけの部品（描かれることは無い） */
export default function IzakayaPlans() {
  return null;
}
