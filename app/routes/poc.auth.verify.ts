import { env } from "cloudflare:workers";
import type { Route } from "./+types/poc.auth.verify";
import { authEnabled, keys } from "../lib/auth/config.server";
import { IdTokenError, verifyIdToken } from "../lib/auth/verify-id-token.server";

/**
 * PoC（T12）: ID トークンを検証して、結果の「形」だけを返す。D1 もセッションも使わない。
 * メールアドレス・uid・Google アカウントの ID・トークンは、返さず、ログにも出さない（CLAUDE.md）。
 */
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

export async function action({ request }: Route.ActionArgs) {
  if (!authEnabled(env)) return json(404, { error: "disabled" });
  if (request.headers.get("origin") !== env.SITE_ORIGIN) return json(403, { error: "origin_mismatch" });
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return json(415, { error: "json_required" });
  }
  const text = await request.text();
  if (text.length > 8192) return json(413, { error: "too_large" });
  let idToken: unknown;
  try {
    idToken = (JSON.parse(text) as { idToken?: unknown }).idToken;
  } catch {
    return json(400, { error: "bad_json" });
  }
  if (typeof idToken !== "string" || idToken.length === 0) return json(400, { error: "id_token_required" });

  try {
    const t = await verifyIdToken(idToken, { projectId: env.FIREBASE_PROJECT_ID, keys });
    return json(200, {
      ok: true,
      hasGoogleSub: t.googleSub.length > 0,
      googleSubLength: t.googleSub.length,
      hasEmail: t.email !== null,
      emailVerified: t.emailVerified,
      authAgeSeconds: Math.max(0, Math.floor(Date.now() / 1000) - t.authTime),
    });
  } catch (e) {
    if (e instanceof IdTokenError) return json(401, { ok: false, error: e.code });
    throw e;
  }
}
