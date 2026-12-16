import * as React from "react"
import { cn } from "cn"

// 見た目（docs/design.md の 1・4・5）: --input-surface の地、--input の枠（3:1）、角 12px（rounded-lg）、ボタンと同じ高さ 44px。
// フォーカスの輪は app/app.css の base の層の :focus-visible（シアンの 2px の輪と地の色の 2px の隙間、弱い光。research.md R-07）。
// 欄の誤り（aria-invalid）は枠を失敗の色にする（欄の下の理由は FieldError が印と文で出す）
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-11 w-full min-w-0 rounded-lg border border-input bg-input-surface px-3 py-1 text-base text-foreground transition-colors file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive md:text-sm",
        className
      )}
      {...props}
    />
  )
}

export { Input }
