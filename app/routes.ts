import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  // PoC（T12）。このブランチは main に入れない
  route("poc/auth", "routes/poc.auth.tsx"),
  route("poc/auth/verify", "routes/poc.auth.verify.ts"),
  route("poc/maps", "routes/poc.maps.tsx"),
] satisfies RouteConfig;
