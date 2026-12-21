// shadcn/ui の AlertDialog の形（Issue #85。差分台帳 C-022）。今ある radix-ui の AlertDialog を使い、依存を足さない。
// - 画面の真ん中に出す小さな確認（削除の確認だけに使う）。後ろを暗くし（--background の 70%。app/components/ui/sheet.tsx と同じ）、
//   背景を押しても閉じない（Esc と「キャンセル」で閉じる）。開いている間はフォーカスを中に閉じ込め、閉じると開いたボタンに戻す（Radix の決まり）
// - 見た目は docs/design.md（F9）: --card の地、--border の線、角 20px、中の余白 16px、影なし。動き（出る・暗くなる）は付けない
// - ブラウザ標準の確認（window.confirm）は使わない。iPhone の Safari は、画面を移って（history.pushState）戻った後に確認を出さずに false を返すため
import * as React from "react"
import { cn } from "cn"
import { AlertDialog as AlertDialogPrimitive } from "radix-ui"

function AlertDialog({ ...props }: React.ComponentProps<typeof AlertDialogPrimitive.Root>) {
  return <AlertDialogPrimitive.Root data-slot="alert-dialog" {...props} />
}

function AlertDialogContent({ className, children, ...props }: React.ComponentProps<typeof AlertDialogPrimitive.Content>) {
  return (
    <AlertDialogPrimitive.Portal data-slot="alert-dialog-portal">
      <AlertDialogPrimitive.Overlay data-slot="alert-dialog-overlay" className="fixed inset-0 z-50 bg-background/70" />
      <AlertDialogPrimitive.Content
        data-slot="alert-dialog-content"
        className={cn(
          "fixed top-1/2 left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-[20px] border bg-card p-4 text-card-foreground",
          className
        )}
        {...props}
      >
        {children}
      </AlertDialogPrimitive.Content>
    </AlertDialogPrimitive.Portal>
  )
}

function AlertDialogTitle({ className, ...props }: React.ComponentProps<typeof AlertDialogPrimitive.Title>) {
  return <AlertDialogPrimitive.Title data-slot="alert-dialog-title" className={cn("text-lg leading-snug break-words", className)} {...props} />
}

function AlertDialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="alert-dialog-footer" className={cn("flex flex-wrap justify-end gap-2", className)} {...props} />
}

const AlertDialogTrigger = AlertDialogPrimitive.Trigger
const AlertDialogAction = AlertDialogPrimitive.Action
const AlertDialogCancel = AlertDialogPrimitive.Cancel

export { AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogTitle, AlertDialogFooter, AlertDialogAction, AlertDialogCancel }
