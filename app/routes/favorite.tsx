// お気に入りの解除（`DELETE /favorites/:id`。JavaScript が無いときのフォームの送信は `POST /favorites/:id`。specs/004-izakaya の contracts/http.md の R09・「解除」、
// research.md R-09、tasks.md T043）。
// - 画面の経路（loader・action・何も描かない部品）にする理由は app/routes/favorites.tsx と同じ。loader は、いつも 404 を投げる。部品は null
// - action: 方法の確かめ（POST・DELETE 以外は 404。ログインの確かめより先）→ 本文（1,024 バイトまで。読むのは inline だけ）→ ログインの確かめ
//   （未ログインは何も変えずに、inline=1 は 401 の { favoriteId: null, error: "unauthenticated" }、inline なしは /login へ。戻り先は一覧。
//   specs/007-error-notices の contracts/http.md の 2）→ :id（`^[1-9][0-9]{0,8}$` だけ。ほかは 404）→ 解除（app/lib/favorites.server.ts）。
//   消すのはログイン中のユーザーの行だけ（他人の番号では何も消えず、見つからないのと同じ応答）
// - 応答: inline=1 は、消したとき 200 の { favoriteId: null }、見つからないとき 404 の { favoriteId: null, notFound: true }（投げずに data() で返す）。
//   inline なしは 303 で /izakayas?locale=<言語>。見つからないときは、Cookie のフラッシュ（danger・favorites_not_found。F7 の S-03）を付ける
import { env } from "cloudflare:workers";
import { data, redirect } from "react-router";

import type { Route } from "./+types/favorite";
import { getLocale, withLocale } from "~/i18n";
import { requireUser } from "~/lib/auth/require-user.server";
import { userContext } from "~/lib/auth/user-context";
import { removeFavorite } from "~/lib/favorites.server";
import { readInline } from "~/lib/favorites-request.server";
import { serializeFlash } from "~/lib/flash.server";
import { parseId } from "~/lib/izakaya-search";
import { runServerAction } from "~/lib/action-failure";

const ACCEPTED_METHODS = ["POST", "DELETE"];

/** GET・HEAD は、いつも 404 */
export function loader(): never {
  throw new Response(null, { status: 404 });
}

export async function action({ request, context, params }: Route.ActionArgs) {
  // 受けない方法は 404（ログインの確かめより前。未ログインでも 404）
  if (!ACCEPTED_METHODS.includes(request.method.toUpperCase())) throw new Response(null, { status: 404 });

  const listPath = withLocale("/izakayas", getLocale(new URL(request.url)));
  const inline = await readInline(request);
  if (inline && context.get(userContext) === null) return data({ favoriteId: null, error: "unauthenticated" as const }, { status: 401 });
  const user = requireUser(context, request, listPath);

  const favoriteId = parseId(params.id);
  if (favoriteId === null) throw new Response(null, { status: 404 });

  const removed = await removeFavorite(env.DB, user.id, favoriteId);

  if (removed !== null) {
    if (inline) return data({ favoriteId: null });
    return redirect(listPath, 303);
  }
  // 行が無い・他人の行（何も消していない）
  if (inline) return data({ favoriteId: null, notFound: true as const }, { status: 404 });
  return redirect(listPath, { status: 303, headers: { "Set-Cookie": serializeFlash({ type: "danger", key: "favorites_not_found" }) } });
}

/** 通信とサーバーの失敗を、投げずに { ok: false, error } の値で返す（specs/007-error-notices の research.md R-03） */
export const clientAction = ({ serverAction }: Route.ClientActionArgs) => runServerAction(serverAction);

/** 画面の経路にするためだけの部品（描かれることは無い） */
export default function Favorite() {
  return null;
}
