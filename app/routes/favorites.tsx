// お気に入りの登録（`POST /favorites?izakaya_id=<番号>`。specs/004-izakaya の contracts/http.md の R08・「登録」、research.md R-09、tasks.md T043）。
// - 画面の経路（loader・action・何も描かない部品）にする。action だけの経路（リソースの経路）にすると、GET に React Router が 400（JSON）を返し、
//   F1 の 404 のエラーページが出ないため（research.md R-09）。loader は、いつも 404 を投げる（app/routes/e2e-login.ts と同じ形）。部品は null
// - action: 方法の確かめ（POST 以外は 404。ログインの確かめより先）→ requireUser（未ログインは何も変えずに /login へ。戻り先は一覧）→ izakaya_id（クエリ。
//   `^[1-9][0-9]{0,8}$` だけ。ほかは 404）→ 本文（1,024 バイトまで。読むのは inline だけ）→ 登録（app/lib/favorites.server.ts）
//   行の持ち主は、ログイン中のユーザーだけ（本文やクエリの user_id などは読まない）
// - 応答: inline=1（JavaScript があるとき）は 200 の { favoriteId }。存在しない店・載せていない店は 404 の { favoriteId: null }（投げずに data() で返す）。
//   inline なしは 303 で /izakayas?locale=<言語>。存在しない店・載せていない店は 404 を投げる（F1 の 404 のエラーページ）
import { env } from "cloudflare:workers";
import { data, redirect } from "react-router";

import type { Route } from "./+types/favorites";
import { getLocale, withLocale } from "~/i18n";
import { requireUser } from "~/lib/auth/require-user.server";
import { addFavorite } from "~/lib/favorites.server";
import { readInline } from "~/lib/favorites-request.server";
import { parseId } from "~/lib/izakaya-search";

/** GET・HEAD は、いつも 404 */
export function loader(): never {
  throw new Response(null, { status: 404 });
}

export async function action({ request, context }: Route.ActionArgs) {
  // 受けない方法は 404（ログインの確かめより前。未ログインでも 404）
  if (request.method.toUpperCase() !== "POST") throw new Response(null, { status: 404 });

  const url = new URL(request.url);
  const listPath = withLocale("/izakayas", getLocale(url));
  const user = requireUser(context, request, listPath);

  const izakayaId = parseId(url.searchParams.get("izakaya_id"));
  if (izakayaId === null) throw new Response(null, { status: 404 });

  const inline = await readInline(request);
  const favoriteId = await addFavorite(env.DB, user.id, izakayaId, new Date());

  if (favoriteId === null) {
    // 存在しない店・載せていない店（行は作っていない）
    if (inline) return data({ favoriteId: null }, { status: 404 });
    throw new Response(null, { status: 404 });
  }
  if (inline) return data({ favoriteId });
  return redirect(listPath, 303);
}

/** 画面の経路にするためだけの部品（描かれることは無い） */
export default function Favorites() {
  return null;
}
