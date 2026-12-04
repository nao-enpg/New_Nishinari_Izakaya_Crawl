// 技術検証 h: 居酒屋一覧（S02）を shadcn/ui で組んだ画面試作。データは架空で、DB も Google も呼ばない。
// 画面の構成と文言は現行（docs/legacy/screens.md の S02、views.ja.yml）に合わせ、見た目だけを変えている。
//
// ボタンの文言の「|」は改行してよい位置（表示はされない）。
//
// URL のパラメータで見た目を切り替えられる（画面右下の「試作の切り替え」からも変えられる）
//   palette=genkou|chochin|ai  配色（現行寄り / 赤提灯 / 藍）
//   mode=light|dark            ライト / ダーク
//   login=0|1                  ログインしていない / している
//   marks=0|1                  Google の部品の範囲に印を付けるか
//   open=name,tags,map         最初から開いておく欄
//   tags=安い,朝から            最初から選んでおくタグ
//   panel=open / controls=0    切り替えの欄を開いておく / 隠す（撮影用）
import {
  ChevronDown,
  Heart,
  LocateFixed,
  LogOut,
  Map as MapIcon,
  MapPin,
  Search,
  SlidersHorizontal,
  Tags,
  User,
  X,
  type LucideIcon,
} from "lucide-react";
import { Fragment, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";

import { PlaceCompactMock } from "~/components/poc/place-compact-mock";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { cn } from "~/lib/utils";
import {
  SAMPLE_PLACES,
  SAMPLE_PLANS,
  SAMPLE_TAGS,
  type SamplePlace,
} from "~/poc/izakayas-sample";
import type { Route } from "./+types/poc.izakayas";

const PALETTES = [
  { id: "genkou", label: "現行寄り" },
  { id: "chochin", label: "赤提灯" },
  { id: "ai", label: "藍" },
] as const;
const MODES = [
  { id: "light", label: "ライト" },
  { id: "dark", label: "ダーク" },
] as const;
const LOGIN = [
  { id: "0", label: "していない" },
  { id: "1", label: "している" },
] as const;
const MARKS = [
  { id: "1", label: "付ける" },
  { id: "0", label: "付けない" },
] as const;

type Option<T extends string> = { readonly id: T; readonly label: string };

function pick<T extends string>(value: string | null, options: readonly Option<T>[], fallback: T): T {
  return options.find((o) => o.id === value)?.id ?? fallback;
}

export function meta({}: Route.MetaArgs) {
  return [{ title: "居酒屋一覧（試作）| 西成泥酔旅行" }, { name: "robots", content: "noindex" }];
}

export default function PocIzakayas() {
  const [params, setParams] = useSearchParams();
  const palette = pick(params.get("palette"), PALETTES, "chochin");
  const mode = pick(params.get("mode"), MODES, "dark");
  const loggedIn = pick(params.get("login"), LOGIN, "1") === "1";
  const marked = pick(params.get("marks"), MARKS, "1") === "1";
  const initiallyOpen = new Set((params.get("open") ?? "").split(","));

  const [openName, setOpenName] = useState(initiallyOpen.has("name"));
  const [openTags, setOpenTags] = useState(initiallyOpen.has("tags"));
  const [openMap, setOpenMap] = useState(initiallyOpen.has("map"));
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>(() =>
    (params.get("tags") ?? "")
      .split(",")
      .filter((t) => (SAMPLE_TAGS as readonly string[]).includes(t)),
  );
  const [favorites, setFavorites] = useState<ReadonlySet<number>>(() => new Set([2, 4]));

  // Select の一覧などはポータルで <body> の直下に出るので、<html> にも配色とモードを付ける
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", mode === "dark");
    root.dataset.palette = palette;
    root.style.colorScheme = mode;
    return () => {
      root.classList.remove("dark");
      delete root.dataset.palette;
      root.style.colorScheme = "";
    };
  }, [palette, mode]);

  const setParam = (key: string, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set(key, value);
        return next;
      },
      { replace: true, preventScrollReset: true },
    );

  const places = useMemo(() => {
    const q = appliedQuery.trim().toLowerCase();
    return SAMPLE_PLACES.filter(
      (p) =>
        (q === "" || p.name.toLowerCase().includes(q)) &&
        selectedTags.every((t) => p.tags.includes(t)),
    );
  }, [appliedQuery, selectedTags]);

  const toggleTag = (tag: string) =>
    setSelectedTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));

  const toggleFavorite = (id: number) =>
    setFavorites((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <div
      data-palette={palette}
      className={cn(mode === "dark" && "dark", "min-h-svh bg-background text-foreground")}
      style={{ colorScheme: mode }}
    >
      <SiteHeader loggedIn={loggedIn} />

      <main className="mx-auto max-w-6xl px-4 pt-6 pb-28">
        <h1 className="text-2xl font-bold tracking-wide">居酒屋一覧</h1>

        <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <ToolbarButton
            icon={Search}
            expanded={openName}
            label={openName ? "店名検索を|隠す" : "店名で|検索する"}
            onClick={() => setOpenName((v) => !v)}
          />
          <ToolbarButton
            icon={Tags}
            expanded={openTags}
            label={openTags ? "タグで検索を|隠す" : "タグで|検索する"}
            onClick={() => setOpenTags((v) => !v)}
          />
          <ToolbarButton
            icon={MapIcon}
            expanded={openMap}
            label={openMap ? "Googleマップを|隠す" : "Googleマップを|表示"}
            onClick={() => setOpenMap((v) => !v)}
          />
          <ToolbarButton icon={LocateFixed} label="現在地から|近い10件を|表示" onClick={() => {}} />
        </div>

        {openName && (
          <form
            role="search"
            className="mt-3 flex animate-in flex-wrap gap-2 fade-in slide-in-from-top-1"
            onSubmit={(e) => {
              e.preventDefault();
              setAppliedQuery(query);
            }}
          >
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="店名"
              placeholder="店名"
              className="h-9 min-w-0 flex-1 sm:max-w-sm"
            />
            <Button type="submit" size="lg">
              検索
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="lg"
              onClick={() => {
                setQuery("");
                setAppliedQuery("");
              }}
            >
              検索解除
            </Button>
          </form>
        )}

        {openTags && (
          <div
            className="mt-3 flex animate-in flex-wrap gap-2 fade-in slide-in-from-top-1"
            role="group"
            aria-label="タグ"
          >
            {SAMPLE_TAGS.map((tag) => {
              const selected = selectedTags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleTag(tag)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    selected
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-secondary text-secondary-foreground hover:bg-accent",
                  )}
                >
                  {tag}
                </button>
              );
            })}
          </div>
        )}

        {selectedTags.length > 0 && (
          <div className="mt-3">
            <Button variant="ghost" size="sm" onClick={() => setSelectedTags([])}>
              <X />
              絞り込み解除
            </Button>
          </div>
        )}

        {openMap && <MapPlaceholder />}

        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {places.map((place) => (
            <IzakayaCard
              key={place.id}
              place={place}
              marked={marked}
              loggedIn={loggedIn}
              selectedTags={selectedTags}
              favorite={favorites.has(place.id)}
              onToggleFavorite={() => toggleFavorite(place.id)}
            />
          ))}
        </div>
        {places.length === 0 && (
          <p className="mt-12 text-center text-sm text-muted-foreground">条件に合う居酒屋はありません</p>
        )}
      </main>

      {params.get("controls") !== "0" && (
        <PrototypeControls
          initiallyOpen={params.get("panel") === "open"}
          palette={palette}
          mode={mode}
          login={loggedIn ? "1" : "0"}
          marks={marked ? "1" : "0"}
          onChange={setParam}
        />
      )}
    </div>
  );
}

function SiteHeader({ loggedIn }: { loggedIn: boolean }) {
  const [locale, setLocale] = useState<"ja" | "en">("ja");
  return (
    <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4">
        <Link to="/poc/izakayas" className="text-lg font-bold tracking-wider whitespace-nowrap">
          西成泥酔旅行
        </Link>
        <nav className="ml-auto flex items-center gap-1.5" aria-label="メニュー">
          <div className="flex rounded-lg border p-0.5 text-xs" role="group" aria-label="言語">
            {(["ja", "en"] as const).map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={locale === l}
                onClick={() => setLocale(l)}
                className={cn(
                  "rounded-md px-2 py-1 font-medium",
                  locale === l
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {l === "ja" ? "JP" : "EN"}
              </button>
            ))}
          </div>
          {loggedIn ? (
            <>
              <Button variant="ghost" size="sm" aria-label="マイページ">
                <User />
                <span className="hidden sm:inline">マイページ</span>
              </Button>
              <Button variant="ghost" size="sm" aria-label="ログアウト">
                <LogOut />
                <span className="hidden sm:inline">ログアウト</span>
              </Button>
            </>
          ) : (
            <Button variant="outline" size="sm">
              <GoogleG />
              Googleログイン
            </Button>
          )}
        </nav>
      </div>
    </header>
  );
}

function ToolbarButton({
  icon: Icon,
  label,
  expanded,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  expanded?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      variant="outline"
      size="lg"
      aria-expanded={expanded}
      onClick={onClick}
      className="h-auto min-h-10 justify-start py-2 text-left whitespace-normal [word-break:keep-all]"
    >
      <Icon />
      {/* 日本語は文節の切れ目（|）でだけ改行する。keep-all と <wbr> は iPhone の Safari でも効く */}
      <span>
        {label.split("|").map((part, i) => (
          <Fragment key={part}>
            {i > 0 && <wbr />}
            {part}
          </Fragment>
        ))}
      </span>
    </Button>
  );
}

function IzakayaCard({
  place,
  marked,
  loggedIn,
  selectedTags,
  favorite,
  onToggleFavorite,
}: {
  place: SamplePlace;
  marked: boolean;
  loggedIn: boolean;
  selectedTags: string[];
  favorite: boolean;
  onToggleFavorite: () => void;
}) {
  return (
    <Card className="gap-0 py-0">
      {/* 部品の部分を詳細ページへのリンクにする（現行は写真と店名がリンク） */}
      <a
        href={`#izakaya-${place.id}`}
        aria-label={`${place.name}の詳細`}
        className="block outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <PlaceCompactMock place={place} marked={marked} />
      </a>
      <div className="flex flex-1 flex-col gap-3 border-t px-4 pt-3 pb-4">
        <ul className="flex flex-wrap gap-1.5" aria-label="タグ">
          {place.tags.map((t) => (
            <li key={t}>
              <Badge variant={selectedTags.includes(t) ? "default" : "secondary"}>{t}</Badge>
            </li>
          ))}
        </ul>
        {loggedIn && (
          <div className="mt-auto flex items-center gap-2">
            <Select>
              <SelectTrigger className="min-w-0 flex-1" aria-label="旅程表を選択">
                <SelectValue placeholder="旅程表を選択" />
              </SelectTrigger>
              <SelectContent>
                {SAMPLE_PLANS.map((p) => (
                  <SelectItem key={p} value={p}>
                    {p}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button>追加</Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="お気に入り"
              aria-pressed={favorite}
              onClick={onToggleFavorite}
            >
              <Heart
                className={cn("size-5", favorite ? "fill-heart text-heart" : "text-muted-foreground")}
              />
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}

const PINS: readonly (readonly [number, number])[] = [
  [22, 30],
  [38, 55],
  [47, 42],
  [55, 63],
  [63, 35],
  [71, 58],
  [80, 46],
];

function MapPlaceholder() {
  return (
    <div
      className="relative mt-3 h-[500px] animate-in overflow-hidden rounded-xl border bg-muted fade-in"
      role="img"
      aria-label="Googleマップ（試作では読み込まない）"
    >
      <div
        className="absolute inset-0 opacity-70"
        style={{
          backgroundImage:
            "linear-gradient(var(--border) 1px, transparent 1px), linear-gradient(90deg, var(--border) 1px, transparent 1px)",
          backgroundSize: "40px 40px",
        }}
      />
      {PINS.map(([x, y]) => (
        <MapPin
          key={`${x}-${y}`}
          className="absolute size-8 -translate-x-1/2 -translate-y-full fill-primary text-primary-foreground drop-shadow"
          style={{ left: `${x}%`, top: `${y}%` }}
          aria-hidden
        />
      ))}
      <p className="absolute bottom-3 left-3 rounded-md bg-background/90 px-2 py-1 text-xs text-muted-foreground">
        Googleマップ（試作では地図を読み込まない）
      </p>
    </div>
  );
}

function PrototypeControls({
  initiallyOpen,
  palette,
  mode,
  login,
  marks,
  onChange,
}: {
  initiallyOpen: boolean;
  palette: (typeof PALETTES)[number]["id"];
  mode: (typeof MODES)[number]["id"];
  login: (typeof LOGIN)[number]["id"];
  marks: (typeof MARKS)[number]["id"];
  onChange: (key: string, value: string) => void;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <aside
      className="fixed right-3 bottom-3 z-50 w-[min(18rem,calc(100vw-1.5rem))] rounded-xl border bg-popover/95 text-popover-foreground shadow-lg backdrop-blur"
      aria-label="試作の切り替え"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-3 py-2 text-sm font-bold"
      >
        <span className="flex items-center gap-1.5">
          <SlidersHorizontal className="size-4" />
          試作の切り替え
        </span>
        <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="space-y-2.5 px-3 pb-3">
          <Segmented label="配色" value={palette} options={PALETTES} onChange={(v) => onChange("palette", v)} />
          <Segmented label="モード" value={mode} options={MODES} onChange={(v) => onChange("mode", v)} />
          <Segmented label="ログイン" value={login} options={LOGIN} onChange={(v) => onChange("login", v)} />
          <Segmented label="Google の部品の印" value={marks} options={MARKS} onChange={(v) => onChange("marks", v)} />
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            店名・評価・営業時間は架空、写真は現行サイトの画像の仮置きです。Google の部品は本物ではなく、見た目を模したものです。
          </p>
        </div>
      )}
    </aside>
  );
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
}) {
  return (
    <div>
      <p className="mb-1 text-xs text-muted-foreground">{label}</p>
      <div className="grid auto-cols-fr grid-flow-col gap-1 rounded-lg bg-muted p-1" role="group" aria-label={label}>
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={value === o.id}
            onClick={() => onChange(o.id)}
            className={cn(
              "rounded-md px-2 py-1 text-xs font-medium",
              value === o.id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function GoogleG() {
  return (
    <svg viewBox="10 10 20 20" className="size-4" aria-hidden>
      <path
        d="M29.6 20.2273C29.6 19.5182 29.5364 18.8364 29.4182 18.1818H20V22.05H25.3818C25.15 23.3 24.4455 24.3591 23.3864 25.0682V27.5773H26.6182C28.5091 25.8364 29.6 23.2727 29.6 20.2273Z"
        fill="#4285F4"
      />
      <path
        d="M20 30C22.7 30 24.9636 29.1045 26.6181 27.5773L23.3863 25.0682C22.4909 25.6682 21.3454 26.0227 20 26.0227C17.3954 26.0227 15.1909 24.2636 14.4045 21.9H11.0636V24.4909C12.7091 27.7591 16.0909 30 20 30Z"
        fill="#34A853"
      />
      <path
        d="M14.4045 21.9C14.2045 21.3 14.0909 20.6591 14.0909 20C14.0909 19.3409 14.2045 18.7 14.4045 18.1V15.5091H11.0636C10.3864 16.8591 10 18.3864 10 20C10 21.6136 10.3864 23.1409 11.0636 24.4909L14.4045 21.9Z"
        fill="#FBBC04"
      />
      <path
        d="M20 13.9773C21.4681 13.9773 22.7863 14.4818 23.8227 15.4727L26.6909 12.6045C24.9591 10.9909 22.6954 10 20 10C16.0909 10 12.7091 12.2409 11.0636 15.5091L14.4045 18.1C15.1909 15.7364 17.3954 13.9773 20 13.9773Z"
        fill="#E94235"
      />
    </svg>
  );
}
