// 旅程表の店のカード（旅程表の詳細。読むだけの形。specs/005-plans の contracts/screens.md の「共通」「詳細」、research.md S-02・S-09・C-003、tasks.md T021）。
// - `<li>` の中に置く `<article aria-labelledby>`。見出し（h2）は自前の店名。載せている店は店の詳細へのリンク、載せていない店（非表示・place_id なし。FR-024）はリンクにしない
// - 載せていない店は、見出しの下に「今は見られない店」の印（アイコンと文字。色だけに頼らない。見出しの外に置き、ボタンの読み上げの名前には入れない）を出す。
//   「詳細」は出さない
// - 位置の文字（`plans.show.position` の `{n}` を埋めたもの。「n 番目」）は、見た目は隠して置く。「詳細」の読み上げの名前は「ボタンの文字 + 店名 + 位置」
//   （同じ店が2回入っていても、名前が重ならない。D-014）
// - 持ち主の操作（「削除」「上へ」「下へ」。US3）の差し込み口は actions。ボタンの読み上げの名前は「ボタンの文字 + 見出し + 位置の文字」なので、
//   actions は見出しと位置の文字の id を受け取る関数にする（持ち主でなければ渡さない）。英語の画面では、店名を含む要素（リンク。リンクでなければ見出し）に lang="ja"（日本語の画面では付けない）
// - F9（specs/009-design-refresh の contracts/screens.md の 9、docs/design.md の 2・4・5・7、FR-013・FR-015、tasks.md T032）: 構成・文言・操作は今のまま、class だけ替える。
//   カードは --card の地・--border の線・角 20px・中の余白 16px で、影は付けない。見出しは base の層の書体（font-bold は付けない）。店名のリンクのフォーカスの輪は base の層の2色の輪。
//   ドラッグ中（つかんでいる店）は、シアンの 2px の破線の枠と中の光（--glow）で見分ける（破線の形があるので、色だけに頼らない。spec の US4 の 2）。
// - F17（specs/017-plan-card-plain の FR-001・FR-004、research.md の S-01・R-01。差分台帳 C-035）: 写真の部品（PlacePhoto）と、載せていない店の代替の画像を出さない。
//   カードは、店名の見出し → 載せていない店の印 → ボタンの行（折り返す）だけ。Maps の設定と place_id は受け取らない（旅程表の詳細では Maps を読み込まない）
// - F18（specs/018-card-link の FR-001・FR-004・FR-005、research.md R-03〜R-05。差分台帳 C-039）: 載せている店のカードは、ボタンでない所を押すと、見出しの店名のリンクを押したのと
//   同じ移動（useCardLink）。ドラッグが始まった後の押し・「詳細」「削除」「上へ」「下へ」では移らない。指したときは枠の線のシアン（ドラッグできるカードは cursor-grab のまま、
//   それ以外は指の形のカーソル）。載せていない店のカードは押せない（移る先が無い）
// - 順番の数字（Issue #93。差分台帳 C-041）: 見出しの左に、丸い札で position を出す（シアンの 2px の線、文字はカードの文字の色）。札は aria-hidden で、見出しの外に置く
//   （カードの名前は店名のまま。位置の読み上げは今の「n 番目」の文字）。position は並べ替えの画面の順から作るので、上へ・下へ・ドラッグを落としたとき・
//   保存の失敗で元に戻したとき・外した後の読み直しで、そのまま振り直る（plan-item-list.tsx）
// - F22（specs/022-header-buttons の FR-008、research.md R-04・S-06 の A。差分台帳 C-042）: 「詳細」のボタンを外した（カードを押せば店の詳細へ移る。移動の元は店名のリンクのまま）。
//   「詳細」の読み上げの名前にあった位置（「n 番目」）は、店名のリンクの aria-describedby で伝える。持ち主のボタンの行（actions）は残す
// - 「ここへ行く」（改善点の洗い出しの 5 の (1)。2026-12-24 Nao「1だけ対応」。差分台帳 C-048）: 載せている店（place_id あり）のカードのボタンの行の先頭に、
//   Google マップでその店までの徒歩の経路を開くリンク（planItemWalkingUrl。新しいタブ。target="_blank"・rel="noopener noreferrer"）を出す。持ち主にもほかの人にも出す。
//   読み上げの名前は「ボタンの文字 + 店名 + 位置 + （新しいタブで開きます）」。リンクなので、押してもカードの移動（useCardLink）やドラッグは始まらない。
//   これで C-035 の「店の place_id をブラウザに渡さない」を改め、載せている店の place_id は渡す（写真の部品は今も作らず、Maps も読み込まない）
import { EyeOff, Footprints } from "lucide-react";
import { useId, type ReactNode } from "react";

import { useCardLink } from "~/components/card-link";
import { LocaleLink } from "~/components/locale-link";
import { Button } from "~/components/ui/button";
import { useLocale, useT } from "~/i18n";
import { fillMessage } from "~/i18n/fill";
import { planItemWalkingUrl } from "~/lib/plans/rules";
import { cn } from "~/lib/utils";

export type PlanItemCardProps = {
  /** 1 から数える、旅程表の中の位置（読み上げの名前と、番号の札に使う） */
  position: number;
  /** 旅程表の店（data-model.md の 4 の items の1件）。placeId は載せている店だけ（載せていない店は null。「ここへ行く」を出さない） */
  item: { izakayaId: number; name: string; listed: boolean; placeId: string | null };
  /** 持ち主の操作の差し込み口（US3。持ち主でなければ渡さない）。ボタンの読み上げの名前に使う、見出しと位置の文字の id を受け取る */
  actions?: (ids: { headingId: string; positionId: string }) => ReactNode;
  /** ドラッグ中か（シアンの破線の枠と中の光で見分ける。破線の形で、色だけに頼らない） */
  dragging?: boolean;
  /** 並べ替えできるか（カード全体をつかめる見た目。文字の選択や iOS の長押しのメニューを出さない） */
  draggable?: boolean;
};

export function PlanItemCard({ position, item, actions, dragging = false, draggable = false }: PlanItemCardProps) {
  const t = useT();
  const locale = useLocale();
  const headingId = useId();
  const positionId = useId();
  const goHereId = useId();
  const newTabId = useId();
  // 店名は、英語の画面でも日本語のまま。その要素に lang="ja"
  const lang = locale === "en" ? "ja" : undefined;
  const detailPath = `/izakayas/${item.izakayaId}`;
  const { linkRef, cardProps } = useCardLink({ enabled: item.listed, dragging });
  const walkingUrl = item.listed && item.placeId !== null ? planItemWalkingUrl({ name: item.name, placeId: item.placeId }) : null;
  return (
    <article
      aria-labelledby={headingId}
      {...cardProps}
      className={cn(
        "flex h-full flex-col gap-3 rounded-[20px] border bg-card p-4 text-card-foreground",
        // 押せるカード（F18）: 指したら枠の線をシアン。ドラッグできないカードは指の形のカーソル（ドラッグできるカードは下の cursor-grab）
        item.listed && "hover:border-primary",
        item.listed && !draggable && "cursor-pointer",
        // カード全体をつかむ（S-01）。長押しで文字の選択や iOS のメニューが出ない
        draggable && "cursor-grab touch-manipulation select-none [-webkit-touch-callout:none]",
        // ドラッグ中: シアンの 2px の破線の枠と中の光（--glow）。破線の形で、色だけに頼らない（docs/design.md の 5 の並べ替え）
        dragging && "cursor-grabbing border-2 border-dashed border-primary shadow-(--glow)",
      )}
    >
      <div className="flex items-start gap-3">
        {/* 順番の数字の札（Issue #93。差分台帳 C-041）。読み上げない（位置は「n 番目」の文字で、ボタンの読み上げの名前に入っている） */}
        <span
          data-slot="plan-item-number"
          aria-hidden="true"
          className="flex size-7 shrink-0 items-center justify-center rounded-full border-2 border-primary text-sm font-bold tabular-nums"
        >
          {position}
        </span>
        {/* lang は店名を含む要素に付ける（リンクなら、リンク。リンクでなければ、見出し） */}
        <h2 id={headingId} lang={item.listed ? undefined : lang} className="min-w-0 text-lg leading-snug break-words">
          {item.listed ? (
            <LocaleLink
              ref={linkRef}
              to={detailPath}
              lang={lang}
              aria-describedby={positionId}
              className="rounded-sm underline-offset-4 hover:underline"
            >
              {item.name}
            </LocaleLink>
          ) : (
            item.name
          )}
        </h2>
      </div>
      {!item.listed && (
        <p className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
          <EyeOff aria-hidden="true" className="size-4 shrink-0" />
          <span>{t.plans.show.unavailable}</span>
        </p>
      )}
      <span id={positionId} className="sr-only">
        {fillMessage(t.plans.show.position, { n: position })}
      </span>
      {/* mt-auto: パソコンの幅（2〜3 列）で、店名の行の数が違っても、隣り合うカードのボタンの行の高さをそろえる（F17）。「ここへ行く」も持ち主のボタンも無ければ出さない */}
      {(walkingUrl !== null || actions !== undefined) && (
        <div className="mt-auto flex flex-wrap gap-2">
          {walkingUrl !== null && (
            <Button asChild variant="outline" size="lg" className="size-11 px-0">
              <a href={walkingUrl} target="_blank" rel="noopener noreferrer" aria-labelledby={`${goHereId} ${headingId} ${positionId} ${newTabId}`}>
                <Footprints aria-hidden="true" className="size-5" />
                <span id={goHereId} className="sr-only">{t.plans.show.go_here}</span>
                <span id={newTabId} className="sr-only">
                  {t.plans.show.opens_new_tab}
                </span>
              </a>
            </Button>
          )}
          {actions?.({ headingId, positionId })}
        </div>
      )}
    </article>
  );
}
