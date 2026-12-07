// アプリ内ブラウザの案内（specs/003-auth-mypage の contracts/screens.md の「アプリ内ブラウザの案内」、research.md R-13、tasks.md T068）。
// 「Googleログイン」を押したときに、アプリ内ブラウザなら、ログインを始めずにボタンの近くへ出す（login-flow.client.ts の start が判定する）。
// - 読み上げ: いつも role="status" の空の要素を置いておき、案内を出すときにその中へ文を入れる（後から足した role="status" は、読み上げられないことがあるため）
// - 見た目は F1 のフラッシュの notice の色に合わせる（flash-message.tsx）
// - placement: header はヘッダーのボタンの右下（ヘッダーの外へはみ出す。ボタンを包む relative の要素が要る）、inline は /login のボタンのすぐ下
import { Info } from "lucide-react";

import { cn } from "~/lib/utils";
import { useT } from "~/i18n";

export type InAppBrowserNoticePlacement = "header" | "inline";

const REGION_CLASS: Record<InAppBrowserNoticePlacement, string> = {
  header: "absolute top-full right-0 z-50 mt-2 w-64 max-w-[calc(100vw-1.5rem)] text-left",
  inline: "w-full text-left",
};

export function InAppBrowserNotice({ show, placement }: { show: boolean; placement: InAppBrowserNoticePlacement }) {
  const t = useT();
  return (
    <div role="status" className={REGION_CLASS[placement]}>
      {show ? (
        <div
          className={cn(
            "flex items-start gap-2 rounded-lg border px-3 py-2 text-sm shadow-md",
            "border-flash-notice-foreground/30 bg-flash-notice text-flash-notice-foreground",
          )}
        >
          <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <p>{t.in_app_browser.message}</p>
        </div>
      ) : null}
    </div>
  );
}
