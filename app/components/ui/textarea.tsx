import * as React from "react"
import { cn } from "cn"

// 見た目は Input と同じ（docs/design.md の 1・4・5）: --input-surface の地、--input の枠、角 12px。
// フォーカスの輪は app/app.css の base の層の :focus-visible（research.md R-07）
function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex field-sizing-content min-h-16 w-full rounded-lg border border-input bg-input-surface px-3 py-2 text-base text-foreground transition-colors placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive md:text-sm",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
