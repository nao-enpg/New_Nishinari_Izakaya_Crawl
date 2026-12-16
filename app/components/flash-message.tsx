// フラッシュの表示（specs/001-foundation/research.md R-08、FR-003・FR-034）。
// 種類ごとに、色・印（lucide）・読み上げの役割を変え、色だけに頼らない。種類の名前は読み上げにだけ出す。
import { CircleCheck, CircleX, Info, TriangleAlert, type LucideIcon } from "lucide-react";

import type { FlashType } from "~/lib/flash";
import { cn } from "~/lib/utils";
import { useT } from "~/i18n";

/**
 * 種類ごとの読み上げの役割・印・色（画面の下の帯〈action-notice-bar.tsx〉も同じものを使う）。
 * 色は暗い地の4種類（F9。docs/design.md の 1。種類ごとの暗い地〈--flash-*〉に明るい文字、枠は文字の色の 30%）。比は test/node/contrast.test.ts
 */
export const FLASH_STYLES: Record<FlashType, { role: "status" | "alert"; Icon: LucideIcon; className: string }> = {
  success: { role: "status", Icon: CircleCheck, className: "border-flash-success-foreground/30 bg-flash-success text-flash-success-foreground" },
  danger: { role: "alert", Icon: CircleX, className: "border-flash-danger-foreground/30 bg-flash-danger text-flash-danger-foreground" },
  notice: { role: "status", Icon: Info, className: "border-flash-notice-foreground/30 bg-flash-notice text-flash-notice-foreground" },
  alert: { role: "alert", Icon: TriangleAlert, className: "border-flash-alert-foreground/30 bg-flash-alert text-flash-alert-foreground" },
};

export function FlashMessage({ type, message }: { type: FlashType; message: string }) {
  const t = useT();
  const { role, Icon, className } = FLASH_STYLES[type];
  return (
    <div role={role} className={cn("flex items-start gap-2 rounded-lg border px-4 py-3 text-sm", className)}>
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <p>
        <span className="sr-only">{t.flash.types[type]}: </span>
        {message}
      </p>
    </div>
  );
}
