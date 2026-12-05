// 経路（specs/001-foundation/contracts/routes.md。docs/architecture.md の URL の互換表）。
// 現行の Rails と同じく、パスの大文字と小文字を区別する（/Contact は 404）。
// 最後の `*` が、ほかに当たらない URL を 404 にする（research.md R-11）。
import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("contact", "routes/contact.tsx", { caseSensitive: true }),
  route("terms", "routes/terms.tsx", { caseSensitive: true }),
  route("privacy_policy", "routes/privacy-policy.tsx", { caseSensitive: true }),
  route("__e2e/server-error", "routes/e2e-server-error.tsx", { caseSensitive: true }),
  // PoC（T12・T13）。このブランチ（poc/staging）は main に入れない
  route("poc/auth", "routes/poc.auth.tsx", { caseSensitive: true }),
  route("poc/auth/verify", "routes/poc.auth.verify.ts", { caseSensitive: true }),
  route("poc/maps", "routes/poc.maps.tsx", { caseSensitive: true }),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
