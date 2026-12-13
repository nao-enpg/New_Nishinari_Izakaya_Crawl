// 旅程表の店を外す（`DELETE /izakaya_plans/:id`。specs/005-plans の contracts/http.md の R18・「店を外す」、research.md R-01・R-03・S-03・S-05、tasks.md T040）。
// - 画面の経路（loader・action・何も描かない部品）にする。action だけの経路にすると、GET に React Router が 400（JSON）を返し、F1 の 404 のエラーページが出ないため
//   （F4 の app/routes/favorite.tsx と同じ）。loader は、いつも 404 を投げる。部品は null
// - action: 方法の確かめ（DELETE 以外は 404。ログインの確かめより先。POST も受けない。JavaScript の無いフォームの POST で、確認なしに外れないように）→
//   requireUser（未ログインは何も外さずに /login へ。戻り先は旅程表一覧。行の旅程表は未ログインでは分からないため）→ :id（`^[1-9][0-9]{0,8}$` だけ。ほかは 404）→
//   removePlanItem（持ち主の条件は文の中）。本文は読まない（React Router のフォームが付ける値は無視する）
// - 外せたら 303 で /plans/<旅程表の番号>?locale=<言語> と知らせ（notice・izakaya_plans_destroy_success）。他人の旅程表の行・無い行は 404 を投げる（存在を明かさない。S-05）
// - D1 の失敗（例外）は、捕まえずに投げる（F1 の 500 のエラーページ）。ログに項目を足さない
import { env } from "cloudflare:workers";
import { redirect } from "react-router";

import type { Route } from "./+types/izakaya-plan";
import { getLocale, withLocale } from "~/i18n";
import { requireUser } from "~/lib/auth/require-user.server";
import { serializeFlash } from "~/lib/flash.server";
import { parseId } from "~/lib/izakaya-search";
import { removePlanItem } from "~/lib/plans.server";
import { runServerActionOnSamePage } from "~/lib/action-failure";

/** GET・HEAD は、いつも 404 */
export function loader(): never {
  throw new Response(null, { status: 404 });
}

export async function action({ request, context, params }: Route.ActionArgs) {
  // 受けない方法は 404（ログインの確かめより前。未ログインでも 404）
  if (request.method.toUpperCase() !== "DELETE") throw new Response(null, { status: 404 });

  const locale = getLocale(new URL(request.url));
  const user = requireUser(context, request, withLocale("/plans", locale));

  const itemId = parseId(params.id);
  if (itemId === null) throw new Response(null, { status: 404 });

  const planId = await removePlanItem(env.DB, user.id, itemId);
  if (planId === null) throw new Response(null, { status: 404 });

  return redirect(withLocale(`/plans/${planId}`, locale), {
    status: 303,
    headers: { "Set-Cookie": serializeFlash({ type: "notice", key: "izakaya_plans_destroy_success" }) },
  });
}

/**
 * 通信とサーバーの失敗を、投げずに { ok: false, error } の値で返す（specs/007-error-notices の research.md R-03）。
 * 成功の転送（同じ詳細）は、今の <Form> と同じく履歴を置き換える（runServerActionOnSamePage）
 */
export const clientAction = ({ serverAction }: Route.ClientActionArgs) => runServerActionOnSamePage(serverAction);

/** 画面の経路にするためだけの部品（描かれることは無い） */
export default function IzakayaPlan() {
  return null;
}
