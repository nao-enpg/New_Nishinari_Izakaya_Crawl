// フラッシュの表示（specs/001-foundation/research.md R-08、FR-003・FR-034）。
// 種類ごとに、色・印（lucide）・読み上げの役割を変え、色だけに頼らない。種類の名前は読み上げにだけ出す。
// 閉じるボタン（onClose。ヘッダーの下の知らせ〈flash-area.tsx〉だけが渡す。差分台帳 C-055）: 画面の下の帯と同じ形（右に 44×44 px の ×、
// 読み上げは「閉じる」）。role は文の要素にだけ付け、ボタンは読み上げの場所の外に置く（帯と同じ）。closeVisible が false の間（画面が動き出す前）は、
// 場所だけ取って見せない（invisible。押せず、読み上げにも出ない。動き出したときに高さが変わらないように）
import { CircleCheck, CircleX, Info, TriangleAlert, X, type LucideIcon } from "lucide-react";
import type { Ref } from "react";

import { Button } from "~/components/ui/button";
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

export function FlashMessage({
  type,
  message,
  onClose,
  closeLabel,
  closeVisible = true,
  closeRef,
}: {
  type: FlashType;
  message: string;
  onClose?: () => void;
  closeLabel?: string;
  closeVisible?: boolean;
  closeRef?: Ref<HTMLButtonElement>;
}) {
  const t = useT();
  const { role, Icon, className } = FLASH_STYLES[type];
  if (onClose !== undefined) {
    return (
      <div className={cn("flex items-center gap-2 rounded-lg border py-1 pr-1 pl-4 text-sm", className)}>
        <p role={role} className="flex flex-1 items-start gap-2 py-2">
          <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>
            <span className="sr-only">{t.flash.types[type]}: </span>
            {message}
          </span>
        </p>
        <Button
          ref={closeRef}
          type="button"
          variant="ghost"
          size="icon"
          aria-label={closeLabel}
          className={cn("size-11 shrink-0 text-current hover:bg-current/10 hover:text-current", !closeVisible && "invisible")}
          onClick={onClose}
        >
          <X aria-hidden="true" className="size-5" />
        </Button>
      </div>
    );
  }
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
