// 1行の操作（マイページの「ホーム画面に追加」「ログアウト」。差分台帳 C-046、2026-12-24 Nao が UI 改善案の2を採用）。
// 行は左にアイコン、名前、右に「>」。押せる高さは 52px（docs/design.md の 5 の 44px 以上）。線は行を並べる側（<ul> と <li>）が引く。
// フォーカスの輪は base の層の :focus-visible のまま。指したときは明るい側のシアンの文字
export const LIST_ROW_CLASS =
  "flex min-h-13 w-full items-center gap-3 px-1 text-left text-[15px] text-foreground hover:text-primary-strong";

/** 行の左のアイコン（読み上げない） */
export const LIST_ROW_ICON_CLASS = "size-5 shrink-0";

/** 行の右の「>」（読み上げない） */
export const LIST_ROW_CHEVRON_CLASS = "ml-auto size-4 shrink-0 text-muted-foreground";
