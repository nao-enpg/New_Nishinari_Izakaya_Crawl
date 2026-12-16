// アプリ内ブラウザの案内（specs/003-auth-mypage の contracts/screens.md の「アプリ内ブラウザの案内」、research.md R-13、tasks.md T068）。
// /login の「Googleログイン」を押したときに、アプリ内ブラウザなら、ログインを始めずにボタンのすぐ下へ出す（login-flow.client.ts の start が判定する）。
// - 読み上げ: いつも role="status" の空の要素を置いておき、案内を出すときにその中へ文を入れる（後から足した role="status" は、読み上げられないことがあるため）
// - 見た目は F1 のフラッシュの notice の色に合わせる（flash-message.tsx）
// - F9（specs/009-design-refresh の tasks.md T031）から、ヘッダーのボタンが無くなったので、置き場所は /login のボタンのすぐ下だけ（placement: header の分岐を消した）
import { Info } from "lucide-react";

import { cn } from "~/lib/utils";
import { useT } from "~/i18n";

export function InAppBrowserNotice({ show }: { show: boolean }) {
  const t = useT();
  return (
    <div role="status" className="w-full text-left">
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
