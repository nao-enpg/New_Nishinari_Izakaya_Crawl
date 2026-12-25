// チェックインする口（F24。specs/024-izakaya-checkins の contracts/http.md の 0・1、research.md R-03・R-04、tasks.md T015）。
// 画面の経路（loader はいつも 404 を投げ、部品は null）。action は POST だけを受ける。
// - 確かめる順: 方法（POST でなければ 404）→ 本文を1回だけ読む（izakaya_id と inline だけ）→ inline=1 が無ければ 400（JavaScript 無しの口は作らない）
//   → 未ログインは 401 の値 → 番号の形が違えば 404 の値 → createCheckin（1つの batch()）。今の時刻はここで1回だけ取る
// - 店の番号は URL に入れず、本文で受ける（Workers Logs に、どの店にいたかを残さない。FR-004）
// - 応答は値だけ（Set-Cookie の flash・303 を使わない）。座標・距離・チェックインの番号・作った日時・ユーザーの番号を入れない（FR-018）
// - ログを書かない。D1 の失敗（例外）は捕まえずに投げる（値は bind で渡すので、エラーの文に番号・日付が入らない。FR-022）
// - 送る前の判定（現在地と 100m）はブラウザだけ（research.md R-01）。サーバーは座標を受け取らない
import { env } from "cloudflare:workers";
import { data } from "react-router";

import type { Route } from "./+types/izakaya-checkins";
import { runServerAction } from "~/lib/action-failure";
import { userContext } from "~/lib/auth/user-context";
import { readCheckinRequest } from "~/lib/checkins-request.server";
import { createCheckin } from "~/lib/checkins.server";
import { parseId } from "~/lib/izakaya-search";

/** 断ったときの状態コード（contracts/http.md の 1） */
const FAILURE_STATUS = { not_found: 404, no_location: 409, limited: 429 } as const;

/** GET・HEAD は、いつも 404 */
export function loader(): never {
  throw new Response(null, { status: 404 });
}

export async function action({ request, context }: Route.ActionArgs) {
  // 受けない方法は 404（ログインの確かめより前。未ログインでも 404）
  if (request.method.toUpperCase() !== "POST") throw new Response(null, { status: 404 });

  const body = await readCheckinRequest(request);
  // JavaScript 無しの送信は受けない（ログインの確かめより前。何も書かず、ログインの画面へも移さない。FR-008）
  if (!body.inline) throw new Response(null, { status: 400 });

  const user = context.get(userContext);
  if (user === null) return data({ ok: false as const, error: "unauthenticated" as const }, { status: 401 });

  const izakayaId = parseId(body.izakayaId);
  if (izakayaId === null) return data({ ok: false as const, error: "not_found" as const }, { status: 404 });

  const result = await createCheckin(env.DB, { userId: user.id, izakayaId, now: new Date() });
  if (result.outcome === "created" || result.outcome === "already") {
    return data({ ok: true as const, status: result.outcome, visits: result.visits });
  }
  return data({ ok: false as const, error: result.outcome }, { status: FAILURE_STATUS[result.outcome] });
}

/** 通信とサーバーの失敗を、投げずに { ok: false, error } の値で返す（specs/007-error-notices の research.md R-03） */
export const clientAction = ({ serverAction }: Route.ClientActionArgs) => runServerAction(serverAction);

/** 画面の経路にするためだけの部品（描かれることは無い） */
export default function IzakayaCheckins() {
  return null;
}
