import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  // 技術検証 h（画面試作）。本線には入れない
  route("poc/izakayas", "routes/poc.izakayas.tsx"),
] satisfies RouteConfig;
