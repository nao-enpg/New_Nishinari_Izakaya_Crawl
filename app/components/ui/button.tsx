import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"

// 見た目（docs/design.md の 4・5、specs/009-design-refresh の research.md R-06・R-07、specs/022-header-buttons の research.md R-03）:
// - 角は丸い（rounded-full。F22 の S-02 の A）。押せる大きさは 44×44px 以上（default・lg・icon・icon-lg）
// - 副（outline）と削除（destructive）は、枠の線でなく暗い塗り（--button-surface）。文字は普通の太さ（F22。Nao の文字の太さの比べの1）
// - フォーカスの輪は app/app.css の base の層の :focus-visible（シアンの 2px の輪と地の色の 2px の隙間、弱い光）。ここでは outline を消さない
// - 光（box-shadow）はフォーカスのときだけ。ボタンそのものには付けない
// - 動かす性質は輪に関わらないものだけ（transition-all にしない）。輪（outline・box-shadow）は app/app.css の :focus-visible で、出た瞬間からシアンにする（all だと Tab の直後の輪が currentColor から動き始め、測った時点でシアンになっていない）
const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-full border border-transparent bg-clip-padding text-sm font-normal whitespace-nowrap transition-[color,background-color,border-color,opacity,translate,transform] select-none active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        // 主なボタン: シアンの地に暗い文字（地の上で 10.2:1）。指したときは明るい側のシアン
        default: "bg-primary text-primary-foreground hover:bg-primary-strong",
        // 副のボタン: 暗い塗り（--button-surface）に明るい文字（11.1:1）。枠の線は付けない（文字で見分けられる。アイコンだけのボタンはアイコンの色で 3:1。WCAG 1.4.11）。
        // 文字の色を自分で持つ（親の色を継ぐと、写真の上の半透明の枠の中で読めなくなる。D-019 と同じ種類）。指したときは文字の色を 6% 足して明るく
        outline:
          "bg-button-surface text-foreground hover:bg-[color-mix(in_oklch,var(--button-surface),var(--foreground)_6%)] hover:text-foreground aria-expanded:bg-[color-mix(in_oklch,var(--button-surface),var(--foreground)_6%)] aria-expanded:text-foreground",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-input-surface hover:text-foreground aria-expanded:bg-input-surface aria-expanded:text-foreground",
        // 危険なボタン: 副のボタンと同じ暗い塗りに、失敗の色の文字（5.5:1）。指したときは失敗の色を 10% 足す
        destructive:
          "bg-button-surface text-destructive hover:bg-[color-mix(in_oklch,var(--button-surface),var(--destructive)_10%)] hover:text-destructive",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-11 gap-1.5 px-4 has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
        xs: "h-6 gap-1 px-2 text-xs has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 px-2.5 text-[0.8rem] has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-11 gap-1.5 px-4 has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
        icon: "size-11",
        "icon-xs":
          "size-6 [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-7",
        "icon-lg": "size-11",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
