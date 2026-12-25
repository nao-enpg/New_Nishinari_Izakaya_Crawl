// 居酒屋一覧の上の操作（F20。specs/020-izakaya-list-toolbar の spec の FR-001〜FR-010、research.md S-01〜S-04・R-01〜R-04。モックの案A）。
// 上から、店名の検索の欄（いつも開いている）、ボタンの列（「タグ」「近くの10件」「地図」。S-01 でタグを先頭に）、件数と今の条件の行。
// - 店名の検索: 今と同じ GET のフォーム（q[name_cont]・選んだタグ・種・言語）。key を今の語にして、語が変わったら入力欄を作り直す（条件を外すと空になる）
// - 「タグ」: 今と同じ <details>（open は React で指定しない。JavaScript が無くても開閉でき、一覧の中の移動で開いたまま。Q-002）。
//   <details> は summary と中身を離して置けないので、開いたときだけ列の幅いっぱいにする（open:basis-full。先頭なので押したボタンは動かない。R-02）。
//   選んだ数は、見た目の丸い数（aria-hidden）と、読み上げだけの「{n}つ選択中」
// - 「近くの10件」「地図」: 押したときの関数と状態は一覧の部品（izakayas.tsx）が持つ。動き出すまで押せない（今のまま）。
//   「地図」は aria-expanded、開いている間と近い10件を出している間は、選んだタグと同じシアンの枠と弱い光（S-04。docs/design.md の 2）
// - 件数と条件の行（R-03）: 件数（近い10件のときは「現在地から近い10件」。role="status" にしない）、条件ごとの外すリンク（読み上げ「{name}を外す」）、
//   条件が2つ以上のときだけ「すべて解除」。リンクは今の izakayasHref・toggleTag で作り、種（loader の種）と言語を残し、shown を付けない（FR-006）。
//   この行の中に <div> を入れない（test/izakayas-page.test.tsx が行の終わりを </div> で探す）
import { Check, ChevronDown, MapPin, Map as MapIcon, Tag, X } from "lucide-react";
import { Form, Link } from "react-router";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { useLocale, useT } from "~/i18n";
import { fillMessage } from "~/i18n/fill";
import { izakayasHref, toggleTag, type IzakayaQuery } from "~/lib/izakaya-search";
import { groupTagsByCategory, OTHER_TAG_CATEGORY } from "~/lib/tag-categories";
import { cn } from "~/lib/utils";

type ToolbarTag = { id: number; name: string; category: string | null };

export type IzakayaListToolbarProps = {
  /** 今の条件（loader の query） */
  query: IzakayaQuery;
  /** 全タグ（表示順）。category は見出し（NULL は「その他」。C-054） */
  tags: ToolbarTag[];
  /** loader の並びの種（F13） */
  seed: number;
  /** 条件に合う店の数 */
  total: number;
  /** 近い10件を出しているか */
  nearby: boolean;
  /** 現在地を取っている間か */
  locating: boolean;
  /** 地図を開いているか */
  mapOpen: boolean;
  /** 画面が動き出したか（それまで「近くの10件」「地図」は押せない） */
  hydrated: boolean;
  onNearby: () => void;
  onToggleMap: () => void;
};

/** 丸いボタンの形（モックの案A）。選んだ・開いているときはシアンの枠と弱い光。地は副のボタンと同じ暗い塗り（F22 の S-04 の A） */
// 375px 未満は左右の余白を 12px に詰め、360px の幅で3つのボタンを1行に収める（2026-12-24。320px は2段のまま。F20 の案A は変えない）
const chip = "rounded-full max-[374px]:px-3";
const chipActive = "border-primary text-primary-strong shadow-(--glow-soft)";

export function IzakayaListToolbar({ query, tags, seed, total, nearby, locating, mapOpen, hydrated, onNearby, onToggleMap }: IzakayaListToolbarProps) {
  const t = useT();
  const locale = useLocale();
  const orderedTagIds = tags.map((tag) => tag.id);
  const tagNameLang = locale === "en" ? "ja" : undefined;
  // 今の条件（店名 → 選んだタグを表示順）と、それぞれを外した一覧へのリンク
  const selectedTags = tags.filter((tag) => query.tagIds.includes(tag.id));
  const conditions: { key: string; name: string; href: string; lang?: string }[] = [
    ...(query.name === "" ? [] : [{ key: "name", name: query.name, href: izakayasHref({ name: "", tagIds: query.tagIds }, locale, seed) }]),
    ...selectedTags.map((tag) => ({
      key: `tag-${tag.id}`,
      name: tag.name,
      href: izakayasHref({ name: query.name, tagIds: toggleTag(query.tagIds, tag.id, orderedTagIds) }, locale, seed),
      lang: tagNameLang,
    })),
  ];
  const selectedCount = query.tagIds.length;

  // タグを見出しごとにまとめる（C-054）。どのタグにも見出しが無いとき（見出しが「その他」だけ）は、見出しを出さずに1つの並び
  const groups = groupTagsByCategory(tags);
  const grouped = groups.some((group) => group.key !== OTHER_TAG_CATEGORY);
  const renderTag = (tag: ToolbarTag) => {
    const selected = query.tagIds.includes(tag.id);
    const next = toggleTag(query.tagIds, tag.id, orderedTagIds);
    return (
      <li key={tag.id}>
        <Link
          to={izakayasHref({ name: query.name, tagIds: next }, locale, seed)}
          aria-current={selected ? "true" : undefined}
          lang={tagNameLang}
          className={cn(
            "inline-flex min-h-9 items-center gap-1 rounded-full border bg-secondary px-3 py-1 text-sm underline-offset-4 hover:underline",
            selected ? "border-primary text-primary-strong shadow-(--glow-soft)" : "border-border text-secondary-foreground",
          )}
        >
          {/* 色だけでなく、印のアイコンで選んでいることを示す（枠の色と弱い光は添えるだけ） */}
          {selected && <Check aria-hidden="true" className="size-4" />}
          {tag.name}
        </Link>
      </li>
    );
  };

  return (
    <div className="space-y-3">
      {/* key を今の語にして、語が変わったら作り直す（条件を外すと入力欄が空になる） */}
      <Form method="get" action="/izakayas" key={query.name} data-testid="name-search" className="flex max-w-xl items-center gap-2">
        <Input
          name="q[name_cont]"
          defaultValue={query.name}
          aria-label={t.izakayas.index.name_label}
          placeholder={t.izakayas.index.name_label}
          autoComplete="off"
          enterKeyHint="search"
          className="min-w-0 flex-1"
        />
        {query.tagIds.map((id) => (
          <input key={id} type="hidden" name="q[tags_id_all][]" value={id} />
        ))}
        {/* 種を引き継ぐ（F13） */}
        <input type="hidden" name="random" value={seed} />
        <input type="hidden" name="locale" value={locale} />
        <Button type="submit" size="lg">
          {t.izakayas.index.search}
        </Button>
      </Form>

      <div className="flex flex-wrap items-start gap-2 max-[374px]:gap-1.5">
        <details data-testid="tag-search" className="group open:basis-full">
          <summary
            className={cn(
              "inline-flex h-11 cursor-pointer list-none items-center gap-1.5 border border-transparent bg-button-surface px-4 text-sm select-none hover:bg-[color-mix(in_oklch,var(--button-surface),var(--foreground)_6%)] [&::-webkit-details-marker]:hidden",
              chip,
              selectedCount > 0 && chipActive,
            )}
          >
            <Tag aria-hidden="true" className="size-4" />
            {t.izakayas.index.tags}
            {selectedCount > 0 && (
              <>
                <span aria-hidden="true" className="inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-bold text-primary-foreground">
                  {selectedCount}
                </span>
                <span className="sr-only">{fillMessage(t.izakayas.index.tags_selected, { n: selectedCount })}</span>
              </>
            )}
            <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open:rotate-180" />
          </summary>
          <div className="mt-2 rounded-[20px] border bg-card p-4">
            {grouped ? (
              <div className="space-y-3">
                {groups.map((group) => (
                  // 見出しは role="group" と aria-labelledby で、タグの列の名前として読み上げる（ページの見出しの階層には入れない）
                  <div key={group.key} role="group" aria-labelledby={`tag-category-${group.key}`}>
                    <p id={`tag-category-${group.key}`} className="mb-1.5 text-xs font-bold text-muted-foreground">
                      {t.izakayas.index.tag_categories[group.key]}
                    </p>
                    <ul className="flex flex-wrap gap-2">{group.tags.map(renderTag)}</ul>
                  </div>
                ))}
              </div>
            ) : (
              <ul className="flex flex-wrap gap-2">{tags.map(renderTag)}</ul>
            )}
          </div>
        </details>
        <Button
          type="button"
          variant="outline"
          size="lg"
          data-testid="nearby-button"
          disabled={!hydrated}
          aria-busy={locating ? "true" : undefined}
          aria-pressed={nearby}
          onClick={onNearby}
          className={cn(chip, nearby && chipActive)}
        >
          <MapPin aria-hidden="true" />
          {t.izakayas.index.nearby}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="lg"
          data-testid="map-button"
          disabled={!hydrated}
          aria-expanded={mapOpen}
          onClick={onToggleMap}
          className={cn(chip, mapOpen && chipActive)}
        >
          <MapIcon aria-hidden="true" />
          {t.izakayas.index.map}
        </Button>
      </div>

      <div data-testid="izakaya-conditions" className="flex flex-wrap items-center gap-2">
        <p data-testid="izakaya-count" className="me-1 text-sm font-bold">
          {nearby ? t.izakayas.index.nearby_count : fillMessage(t.izakayas.index.result_count, { n: total })}
        </p>
        {conditions.map((condition) => (
          <Link
            key={condition.key}
            to={condition.href}
            aria-label={fillMessage(t.izakayas.index.remove_condition, { name: condition.name })}
            className="inline-flex min-h-11 max-w-full items-center gap-1 rounded-full border border-primary bg-secondary px-3 text-sm text-primary-strong hover:bg-muted"
          >
            <span lang={condition.lang} className="truncate">
              {condition.name}
            </span>
            <X aria-hidden="true" className="size-4 shrink-0" />
          </Link>
        ))}
        {conditions.length >= 2 && (
          <Link
            to={izakayasHref({ name: "", tagIds: [] }, locale, seed)}
            className="inline-flex min-h-11 items-center px-2 text-sm text-primary underline underline-offset-4"
          >
            {t.izakayas.index.clear_all}
          </Link>
        )}
      </div>
    </div>
  );
}
