// 経路（specs/001-foundation/contracts/routes.md。docs/architecture.md の URL の互換表）。
// 現行の Rails と同じく、パスの大文字と小文字を区別する（/Contact は 404）。
// 最後の `*` が、ほかに当たらない URL を 404 にする（research.md R-11）。
import { type RouteConfig, type RouteConfigEntry, index, route } from "@react-router/dev/routes";

// ビルドの時に Node で読む（Workers のコードの型には process が無いので、読む値だけを宣言する）
declare const process: { env: Record<string, string | undefined> };

// テスト用ログインの経路は、E2E のビルド（CLOUDFLARE_ENV=e2e）だけに足す（specs/003-auth-mypage の contracts/test-login.md、research.md R-21）。
// ビルドの時に読むだけで、出力には入らない。staging・本番・手元のビルドには経路そのものが無い（scripts/check-build-artifacts.ts が毎回確かめる）。
const e2eRoutes: RouteConfigEntry[] =
  process.env.CLOUDFLARE_ENV === "e2e" ? [route("__e2e/login", "routes/e2e-login.ts", { caseSensitive: true })] : [];

export default [
  index("routes/home.tsx"),
  route("contact", "routes/contact.tsx", { caseSensitive: true }),
  route("terms", "routes/terms.tsx", { caseSensitive: true }),
  route("privacy_policy", "routes/privacy-policy.tsx", { caseSensitive: true }),
  route("izakayas", "routes/izakayas.tsx", { caseSensitive: true }),
  route("izakayas/:id", "routes/izakaya.tsx", { caseSensitive: true }),
  route("favorites", "routes/favorites.tsx", { caseSensitive: true }),
  route("favorites/:id", "routes/favorite.tsx", { caseSensitive: true }),
  route("login", "routes/login.tsx", { caseSensitive: true }),
  route("profile", "routes/profile.tsx", { caseSensitive: true }),
  route("profile/edit", "routes/profile-edit.tsx", { caseSensitive: true }),
  route("oauth/google", "routes/oauth-google.tsx", { caseSensitive: true }),
  route("__e2e/server-error", "routes/e2e-server-error.tsx", { caseSensitive: true }),
  ...e2eRoutes,
  // T14 の試作。poc/staging だけ。main に入れない（ドラッグ＆ドロップのライブラリを実機で比べる。合成データだけ）
  route("poc/dnd", "routes/poc-dnd.tsx", { caseSensitive: true }),
  route("poc/dnd/dndkit", "routes/poc-dnd-dndkit.tsx", { caseSensitive: true }),
  route("poc/dnd/sortable", "routes/poc-dnd-sortable.tsx", { caseSensitive: true }),
  route("poc/dnd/pragmatic", "routes/poc-dnd-pragmatic.tsx", { caseSensitive: true }),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
