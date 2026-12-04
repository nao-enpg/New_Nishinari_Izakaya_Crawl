import { ImageOff, Info, Star } from "lucide-react";

import { Skeleton } from "~/components/ui/skeleton";
import { cn } from "~/lib/utils";
import type { SamplePlace } from "~/poc/izakayas-sample";

/**
 * Places UI Kit の Place Details Compact 要素（縦型）を模したもの。本物の部品ではない。
 *
 * 本物は <gmp-place-details-compact orientation="vertical"> で、写真・店名・評価・種類と価格帯・
 * 営業中かどうか・「Google Maps」の表示を Google が描く。色・フォント・枠は CSS 変数で
 * サイトの配色に合わせられる（下の GMP_THEME。公式の「CSS properties to customize Places UI Kit」）。
 * 星の色と「Google Maps」の表示の色（黒・白・灰の3種類から選ぶ）は変えられない。
 */
export const GMP_THEME = {
  "--gmp-mat-color-surface": "var(--card)",
  "--gmp-mat-color-on-surface": "var(--card-foreground)",
  "--gmp-mat-color-on-surface-variant": "var(--muted-foreground)",
  "--gmp-mat-color-primary": "var(--primary)",
  "--gmp-mat-color-outline-decorative": "transparent",
  "--gmp-mat-font-family": "var(--font-sans)",
  border: "none",
  borderRadius: "0",
} as const;

type Props = {
  place: SamplePlace;
  /** 試作用: Google の部品の範囲に印を付ける */
  marked: boolean;
};

export function PlaceCompactMock({ place, marked }: Props) {
  if (place.state === "loading") {
    return (
      <Frame marked={marked} label="Google の部品（読み込み中）">
        <Skeleton className="aspect-[16/10] w-full rounded-none bg-muted-foreground/15" />
        <div className="space-y-2 px-4 pt-3 pb-4">
          <Skeleton className="h-4 w-2/3 bg-muted-foreground/15" />
          <Skeleton className="h-3 w-1/2 bg-muted-foreground/15" />
          <Skeleton className="h-3 w-3/5 bg-muted-foreground/15" />
        </div>
      </Frame>
    );
  }

  if (place.state === "error") {
    // 部品が表示できないとき（キーの制限、通信の失敗など）は、自前の店名と代替画像を出す（C-003）
    return (
      <Frame marked={marked} label="代替表示（自前）" own>
        <div className="flex aspect-[16/10] w-full flex-col items-center justify-center gap-2 bg-muted text-muted-foreground">
          <ImageOff className="size-8" aria-hidden />
          <span className="text-xs">写真を表示できません</span>
        </div>
        <div className="px-4 pt-3 pb-4">
          <p className="text-base leading-snug font-bold">{place.name}</p>
        </div>
      </Frame>
    );
  }

  const g = place.google;
  return (
    <Frame marked={marked} label="Google の部品（仮）">
      <img
        src={g.photo}
        alt=""
        className="aspect-[16/10] w-full object-cover"
        style={{ objectPosition: g.photoPosition }}
        loading="lazy"
      />
      <div className="space-y-0.5 px-4 pt-3 pb-1">
        <p className="text-base leading-snug font-bold">{g.name}</p>
        <p className="flex items-center gap-1 text-sm text-muted-foreground">
          <span>{g.rating.toFixed(1)}</span>
          <Stars rating={g.rating} />
          <span>({g.ratingCount})</span>
        </p>
        <p className="text-sm text-muted-foreground">
          {g.type} · {g.price}
        </p>
        <p className="text-sm text-muted-foreground">
          <OpenStatus open={g.open} /> · {g.hours}
        </p>
      </div>
      <p className="flex items-center gap-1 px-4 pt-1 pb-3 text-[11px] text-muted-foreground">
        <span className="font-medium tracking-tight">Google Maps</span>
        <Info className="size-3" aria-hidden />
      </p>
    </Frame>
  );
}

function Frame({
  marked,
  label,
  own = false,
  children,
}: {
  marked: boolean;
  label: string;
  own?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "relative bg-card text-card-foreground",
        marked &&
          (own
            ? "outline-2 -outline-offset-2 outline-sky-500/80 outline-dashed"
            : "outline-2 -outline-offset-2 outline-amber-500/80 outline-dashed"),
      )}
    >
      {marked && (
        <span
          className={cn(
            "absolute top-2 left-2 z-10 rounded px-1.5 py-0.5 text-[10px] font-bold",
            own ? "bg-sky-500 text-sky-950" : "bg-amber-400 text-amber-950",
          )}
        >
          {label}
        </span>
      )}
      {children}
    </div>
  );
}

function Stars({ rating }: { rating: number }) {
  const full = Math.round(rating);
  return (
    <span className="flex" aria-hidden>
      {[0, 1, 2, 3, 4].map((i) => (
        <Star
          key={i}
          className={cn(
            "size-3.5",
            i < full ? "fill-[#fbbc04] text-[#fbbc04]" : "fill-muted text-muted",
          )}
        />
      ))}
    </span>
  );
}

function OpenStatus({ open }: { open: SamplePlace["google"]["open"] }) {
  if (open === "open") {
    return <span className="font-medium text-emerald-600 dark:text-emerald-400">営業中</span>;
  }
  if (open === "closing") {
    return <span className="font-medium text-amber-600 dark:text-amber-400">まもなく閉店</span>;
  }
  return <span className="font-medium text-rose-600 dark:text-rose-400">営業時間外</span>;
}
