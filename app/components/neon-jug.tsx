// 看板のジョッキの絵（specs/022-header-buttons の FR-001、research.md R-01、docs/design.md の 6・9）。
// ホーム画面のアイコン（F21。public/images/README.md）と同じ形を線で描いた小さな SVG。色もアイコンと同じ
// （取っ手と体は橙 #ff6a3d、泡は黄 #ffd23f、中の線はシアン --primary）。橙と黄は情報を持たない絵の色（docs/design.md の 9）。
// 飾りなので読み上げない（aria-hidden）。画像のファイルを読まない（要求を増やさない）
export function NeonJug({ className }: { className?: string }) {
  return (
    <svg
      data-neon-jug=""
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={{ filter: "drop-shadow(0 0 3px #ff6a3d73)" }}
    >
      <path d="M6 8.5h9V20H6z" stroke="#ff6a3d" />
      <path d="M15 10.5h2a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-2" stroke="#ff6a3d" />
      <path d="M5.5 8.5a2.5 2.5 0 0 1 2-3.6 3 3 0 0 1 5 0 2.5 2.5 0 0 1 3 3.6" stroke="#ffd23f" />
      <path d="M9 11.5v5.5M12 11.5v5.5" stroke="var(--primary)" />
    </svg>
  );
}
