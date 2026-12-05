// すべてに当たる経路（`*`。app/routes.ts の最後）。ほかの経路に当たらない URL を 404 にし、root の ErrorBoundary が
// サイトの枠のエラーページを出す（FR-017、research.md R-11）。
export function loader() {
  throw new Response(null, { status: 404 });
}

export default function NotFound() {
  return null;
}
