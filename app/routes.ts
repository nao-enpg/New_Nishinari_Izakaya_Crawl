// 経路（specs/001-foundation/contracts/routes.md。docs/architecture.md の URL の互換表）。
// 現行の Rails と同じく、パスの大文字と小文字を区別する（/Contact は 404）。
import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("contact", "routes/contact.tsx", { caseSensitive: true }),
  route("terms", "routes/terms.tsx", { caseSensitive: true }),
  route("privacy_policy", "routes/privacy-policy.tsx", { caseSensitive: true }),
] satisfies RouteConfig;
