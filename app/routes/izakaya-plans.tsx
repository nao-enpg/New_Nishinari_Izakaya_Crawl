// 旅程表に店を足す（`POST /izakaya_plans`。specs/005-plans の contracts/http.md の R17・「店の追加」、research.md R-01・R-03・S-05・S-10、
// data-model.md の 2 `parseAddItem`・3「店の追加」、tasks.md T031）。
// - 画面の経路（loader・action・何も描かない部品）にする。action だけの経路にすると、GET に React Router が 400（JSON）を返し、F1 の 404 のエラーページが出ないため
//   （F4 の app/routes/favorites.tsx と同じ）。loader は、いつも 404 を投げる。部品は null
// - action: 方法の確かめ（POST 以外は 404。ログインの確かめより先）→ requireUser（未ログインは何も足さずに /login へ。戻り先は居酒屋一覧）→
//   本文から izakaya_plan[plan_id]・izakaya_plan[izakaya_id] だけを読む（readAddItemForm。1,024 バイトまで。クエリ・ほかの欄は読まない）→ parseAddItem →
//   addPlanItem（持ち主と載せている店の条件は文の中）。行の持ち主は、ログイン中のユーザーだけ
// - 足せたら 303 で /plans/<旅程表の番号>?locale=<言語> と知らせ（notice・izakaya_plans_create_success）。
//   旅程表を選んでいない（空・欄が無い）ときだけ、同じ 303 /izakayas?locale=<言語> と、欄の下に出す知らせ（alert・izakaya_plans_plan_required。一覧の画面が
//   旅程表を選ぶ欄の下に出す。specs/007-error-notices の contracts/http.md の 4、research.md S-02 の A・R-08）。
//   ほかの足せない（番号の形が合わない・他人の旅程表・無い旅程表・無い店・載せていない店）は、どれも同じ 303 /izakayas?locale=<言語> と知らせ
//   （danger・izakaya_plans_create_failure。F7 で失敗は赤。S-03 の A）。コードの中では validation（本文の形）と not_found（文が0行）を分けて持つ（FR-031）。
//   応答では分けない（存在を明かさない。S-05、FR-004）
// - F14（specs/014-in-page-actions の research.md R-02。差分台帳 C-036）: 本文に inline=1 があるとき（JavaScript があるときの画面を移らない送信）は、移さずに値で返す。
//   足せたら 200 の { ok: true, planId }（Cookie の知らせは付けない。帯は画面が出す）。未ログインは 401 の { ok: false, error: "unauthenticated" }（/login へ移さない）。
//   旅程表を選んでいない・形が合わないは 422 の { ok: false, error: "validation" }、他人の・無い・載せていない店は 404 の { ok: false, error: "not_found" }。
//   inline が無い要求（JavaScript が無いとき）は、上の今までどおりの応答。本文は readAddItemRequest で1回だけ読む（方法の確かめの後、ログインの確かめの前）
// - F15（specs/015-detail-add-to-plan の FR-010、research.md R-04。差分台帳 C-037）: 追加は居酒屋の詳細から送るので、inline の無い要求の失敗と未ログイン
//   （requireUser の戻り先）の道は、本文の izakaya_plan[izakaya_id] が parseId の形に合えばその店の詳細（/izakayas/<番号>?locale=<言語>）、合わなければ居酒屋一覧。
//   店が載せているかは見ない（存在を明かさない）。番号は形を確かめた数だけなので、ほかのサイトへ移す道にはならない
// - clientAction（F14）: 通信とサーバーの失敗を、投げずに { ok: false, error } の値で返す（F7 の runServerAction）
// - D1 の失敗（例外）は、捕まえずに投げる（F1 の 500 のエラーページ）。ログに項目を足さない
import { env } from "cloudflare:workers";
import { data, redirect } from "react-router";

import type { Route } from "./+types/izakaya-plans";
import { getLocale, withLocale } from "~/i18n";
import { runServerAction } from "~/lib/action-failure";
import { requireUser } from "~/lib/auth/require-user.server";
import { parseId } from "~/lib/izakaya-search";
import { userContext } from "~/lib/auth/user-context";
import { serializeFlash } from "~/lib/flash.server";
import { addPlanItem } from "~/lib/plans.server";
import { readAddItemRequest, type AddItemBody } from "~/lib/plans-request.server";
import { parseAddItem, type AddItemReason, type PlanFailure } from "~/lib/plans/rules";

/** GET・HEAD は、いつも 404 */
export function loader(): never {
  throw new Response(null, { status: 404 });
}

type AddOutcome =
  | { ok: true; planId: number }
  | { ok: false; failure: Extract<PlanFailure, "validation">; reason: AddItemReason }
  | { ok: false; failure: Extract<PlanFailure, "not_found"> };

/** 本文の値で足す。失敗の種類（validation・not_found）は、ここで分けて持つ */
async function addFromBody(body: AddItemBody, userId: number): Promise<AddOutcome> {
  const parsed = parseAddItem(body);
  if (!parsed.ok) return { ok: false, failure: parsed.failure, reason: parsed.reason };
  const planId = await addPlanItem(env.DB, userId, parsed.planId, parsed.izakayaId, new Date());
  return planId === null ? { ok: false, failure: "not_found" } : { ok: true, planId };
}

export async function action({ request, context }: Route.ActionArgs) {
  // 受けない方法は 404（ログインの確かめより前。未ログインでも 404）
  if (request.method.toUpperCase() !== "POST") throw new Response(null, { status: 404 });

  const locale = getLocale(new URL(request.url));
  const { body, inline } = await readAddItemRequest(request);
  // JavaScript が無いときの戻り先（F15）: 足そうとした店の詳細か、居酒屋一覧
  const shopId = parseId(body.izakayaId);
  const backPath = withLocale(shopId === null ? "/izakayas" : `/izakayas/${shopId}`, locale);
  // 画面を移らない送信で未ログイン（切れた）: 何も足さずに 401 の値（帯にログインのボタン）
  if (inline && context.get(userContext) === null) return data({ ok: false as const, error: "unauthenticated" as const }, { status: 401 });
  const user = requireUser(context, request, backPath);

  const outcome = await addFromBody(body, user.id);
  if (inline) {
    if (outcome.ok) return data({ ok: true as const, planId: outcome.planId });
    return data({ ok: false as const, error: outcome.failure }, { status: outcome.failure === "validation" ? 422 : 404 });
  }
  if (!outcome.ok) {
    // 旅程表を選んでいないときだけ、欄の下に出す知らせ。ほかの失敗は同じ応答（失敗の種類は応答に出さない。FR-004）
    const flash =
      outcome.failure === "validation" && outcome.reason === "plan_required"
        ? serializeFlash({ type: "alert", key: "izakaya_plans_plan_required" })
        : serializeFlash({ type: "danger", key: "izakaya_plans_create_failure" });
    return redirect(backPath, { status: 303, headers: { "Set-Cookie": flash } });
  }
  return redirect(withLocale(`/plans/${outcome.planId}`, locale), {
    status: 303,
    headers: { "Set-Cookie": serializeFlash({ type: "notice", key: "izakaya_plans_create_success" }) },
  });
}

/** 通信とサーバーの失敗を、投げずに { ok: false, error } の値で返す（F14。specs/007-error-notices の research.md R-03 と同じ） */
export const clientAction = ({ serverAction }: Route.ClientActionArgs) => runServerAction(serverAction);

/** 画面の経路にするためだけの部品（描かれることは無い） */
export default function IzakayaPlans() {
  return null;
}
