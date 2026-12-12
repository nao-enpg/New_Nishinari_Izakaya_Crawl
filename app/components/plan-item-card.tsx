// 旅程表の店のカード（旅程表の詳細。読むだけの形。specs/005-plans の contracts/screens.md の「共通」「詳細」、research.md S-02・S-09・C-003、tasks.md T021）。
// - `<li>` の中に置く `<article aria-labelledby>`。見出し（h2）は自前の店名。載せている店は店の詳細へのリンク、載せていない店（非表示・place_id なし。FR-024）はリンクにしない
// - 載せていない店は、見出しの下に「今は見られない店」の印（アイコンと文字。色だけに頼らない。見出しの外に置き、ボタンの読み上げの名前には入れない）を出し、
//   写真の場所は place_id が無い（PlacePhoto が部品を作らずに代替の画像を出す。リンクにしない）。「詳細」は出さない
// - 位置の文字（`plans.show.position` の `{n}` を埋めたもの。「n 番目」）は、見た目は隠して置く。「詳細」の読み上げの名前は「ボタンの文字 + 店名 + 位置」
//   （同じ店が2回入っていても、名前が重ならない。D-014）
// - 持ち主の操作（「削除」「上へ」「下へ」。US3）の差し込み口は actions。ボタンの読み上げの名前は「ボタンの文字 + 見出し + 位置の文字」なので、
//   actions は見出しと位置の文字の id を受け取る関数にする（持ち主でなければ渡さない）。英語の画面では、店名を含む要素（リンク。リンクでなければ見出し）に lang="ja"（日本語の画面では付けない）
import { EyeOff } from "lucide-react";
import { useId, type ReactNode } from "react";

import { LocaleLink } from "~/components/locale-link";
import { PlacePhoto } from "~/components/place-photo";
import { Button } from "~/components/ui/button";
import { useLocale, useT } from "~/i18n";
import { fillMessage } from "~/i18n/fill";
import { cn } from "~/lib/utils";

export type PlanItemCardProps = {
  /** 1 から数える、旅程表の中の位置（読み上げの名前に使う） */
  position: number;
  /** 旅程表の店（data-model.md の 4 の items の1件） */
  item: { izakayaId: number; name: string; listed: boolean; placeId: string | null };
  /** Maps の設定。null なら代替の画像 */
  maps: { browserKey: string } | null;
  /** 持ち主の操作の差し込み口（US3。持ち主でなければ渡さない）。ボタンの読み上げの名前に使う、見出しと位置の文字の id を受け取る */
  actions?: (ids: { headingId: string; positionId: string }) => ReactNode;
  /** ドラッグ中か（破線の枠・影・不透明度で見分ける。色だけに頼らない） */
  dragging?: boolean;
  /** 並べ替えできるか（カード全体をつかめる見た目。文字の選択や iOS の長押しのメニューを出さない） */
  draggable?: boolean;
};

export function PlanItemCard({ position, item, maps, actions, dragging = false, draggable = false }: PlanItemCardProps) {
  const t = useT();
  const locale = useLocale();
  const headingId = useId();
  const detailsId = useId();
  const positionId = useId();
  // 店名は、英語の画面でも日本語のまま。その要素に lang="ja"
  const lang = locale === "en" ? "ja" : undefined;
  const detailPath = `/izakayas/${item.izakayaId}`;
  return (
    <article
      aria-labelledby={headingId}
      className={cn(
        "flex h-full flex-col gap-3 rounded-xl border bg-card p-3 text-card-foreground shadow-sm",
        // カード全体をつかむ（S-01）。長押しで文字の選択や iOS のメニューが出ない
        draggable && "cursor-grab touch-manipulation select-none [-webkit-touch-callout:none]",
        // ドラッグ中: 破線の枠・影・不透明度（色だけに頼らない）
        dragging && "cursor-grabbing border-dashed opacity-80 shadow-lg",
      )}
    >
      {/* lang は店名を含む要素に付ける（リンクなら、リンク。リンクでなければ、見出し） */}
      <h2 id={headingId} lang={item.listed ? undefined : lang} className="text-lg leading-snug font-bold break-words">
        {item.listed ? (
          <LocaleLink
            to={detailPath}
            lang={lang}
            className="rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {item.name}
          </LocaleLink>
        ) : (
          item.name
        )}
      </h2>
      {!item.listed && (
        <p className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
          <EyeOff aria-hidden="true" className="size-4 shrink-0" />
          <span>{t.plans.show.unavailable}</span>
        </p>
      )}
      {/* 載せていない店の placeId は null（部品を作らずに代替の画像。リンクにしない）。href は渡さない */}
      <PlacePhoto placeId={item.placeId} maps={maps} />
      <span id={positionId} className="sr-only">
        {fillMessage(t.plans.show.position, { n: position })}
      </span>
      <div className="flex flex-wrap gap-2">
        {item.listed && (
          <Button asChild variant="outline" size="lg" className="h-11 px-4">
            <LocaleLink to={detailPath} aria-labelledby={`${detailsId} ${headingId} ${positionId}`}>
              <span id={detailsId}>{t.plans.show.show}</span>
            </LocaleLink>
          </Button>
        )}
        {actions?.({ headingId, positionId })}
      </div>
    </article>
  );
}
