// F6 の試作（specs/006-opening-hours の research.md R-06、contracts/google.md の「試作」、quickstart.md の 0）。poc/staging だけ。main に入れない。
// 詳細ページの営業時間の出し方 P1〜P4 を、本物の Places UI Kit で並べて見比べる（S-02 を決めるため）。
// - `?ids=<店の番号>,…`（4件まで）の店ごとに、載せている店だけ（getIzakayaDetail）の place_id を読む。place_id はコミットにもログにも出さない。
// - `?v=P1,P3` で、出す形を絞れる（省けば4つとも）。`?locale=en` で英語（アプリの決まりのまま）。
// - 部品は、枠が画面に入ったときに1回だけ作る（課金は部品1つごとに1件。無料枠の中）。
// - 検索エンジンに載せない（X-Robots-Tag: noindex）。
// - 各部品の下に、出た事件（gmp-load・gmp-error）と、描いた後の高さを出す（営業時間の情報が無い店で、中身の無い枠が出るかを見るため）。
import { env } from "cloudflare:workers";
import { useEffect, useRef, useState } from "react";

import type { Route } from "./+types/poc-hours";
import { useLocale } from "~/i18n";
import { getMapsConfig } from "~/lib/env.server";
import { loadGoogleLibraries } from "~/lib/google/maps-loader";
import { getIzakayaDetail } from "~/lib/izakaya-list.server";
import { parseId } from "~/lib/izakaya-search";

const MAX_SHOPS = 4;
const VARIANTS = ["P1", "P2", "P3", "P4"] as const;
type Variant = (typeof VARIANTS)[number];

type ElementSpec = { tag: "gmp-place-details-compact" | "gmp-place-details"; children: string[] };

/** 形ごとの部品（上から順に置く） */
const SPECS: Record<Variant, { title: string; note: string; elements: ElementSpec[] }> = {
  P1: {
    title: "P1（A1）詳しい版1つ: 写真・営業中かどうか・曜日ごとの営業時間・帰属",
    note: "写真の場所を詳しい版に替える",
    elements: [
      {
        tag: "gmp-place-details",
        children: ["gmp-place-media", "gmp-place-open-now-status", "gmp-place-opening-hours", "gmp-place-attribution"],
      },
    ],
  },
  P2: {
    title: "P2（A1）詳しい版1つ: 写真・曜日ごとの営業時間・帰属",
    note: "P1 から営業中かどうかを外す",
    elements: [{ tag: "gmp-place-details", children: ["gmp-place-media", "gmp-place-opening-hours", "gmp-place-attribution"] }],
  },
  P3: {
    title: "P3（A2）Compact（写真・営業中かどうか・帰属）＋ 下に詳しい版（曜日ごとの営業時間・帰属）",
    note: "写真は今のカードと同じ。部品は2つ",
    elements: [
      { tag: "gmp-place-details-compact", children: ["gmp-place-media", "gmp-place-open-now-status", "gmp-place-attribution"] },
      { tag: "gmp-place-details", children: ["gmp-place-opening-hours", "gmp-place-attribution"] },
    ],
  },
  P4: {
    title: "P4（A2）Compact（写真・帰属）＋ 下に詳しい版（営業中かどうか・曜日ごとの営業時間・帰属）",
    note: "営業中かどうかを営業時間の部品に寄せる。部品は2つ",
    elements: [
      { tag: "gmp-place-details-compact", children: ["gmp-place-media", "gmp-place-attribution"] },
      { tag: "gmp-place-details", children: ["gmp-place-open-now-status", "gmp-place-opening-hours", "gmp-place-attribution"] },
    ],
  },
};

export function headers() {
  return { "X-Robots-Tag": "noindex" };
}

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const ids = (url.searchParams.get("ids") ?? "")
    .split(",")
    .map((value) => parseId(value.trim()))
    .filter((id): id is number => id !== null)
    .slice(0, MAX_SHOPS);
  const wanted = (url.searchParams.get("v") ?? "")
    .split(",")
    .map((value) => value.trim().toUpperCase())
    .filter((value): value is Variant => (VARIANTS as readonly string[]).includes(value));

  const shops: { id: number; name: string; placeId: string }[] = [];
  for (const id of ids) {
    // 載せている店だけ（非表示・place_id なしは null）
    const shop = await getIzakayaDetail(env.DB, id);
    if (shop !== null) shops.push({ id, name: shop.name, placeId: shop.placeId });
  }
  const maps = getMapsConfig();
  return {
    shops,
    missing: ids.filter((id) => !shops.some((shop) => shop.id === id)),
    variants: wanted.length > 0 ? wanted : [...VARIANTS],
    browserKey: maps?.browserKey ?? null,
  };
}

export default function PocHours({ loaderData }: Route.ComponentProps) {
  const { shops, missing, variants, browserKey } = loaderData;
  return (
    <main className="mx-auto w-full max-w-2xl space-y-8 px-4 py-6">
      <header className="space-y-2">
        <h1 className="text-xl font-bold">F6 の試作: 営業時間の出し方（P1〜P4）</h1>
        <p className="text-sm text-muted-foreground">
          poc/staging だけの試作。部品の幅は詳細ページの列（最大 672px）と同じ。各部品の下の小さい字は、部品が出した事件と、描いた後の高さ。
        </p>
        {browserKey === null && <p className="font-bold text-destructive">ブラウザ用のキーの設定が無いので、部品を作れない。</p>}
        {shops.length === 0 && <p className="font-bold">?ids=店の番号,店の番号 を付けて開く（4件まで。載せている店だけ）。</p>}
        {missing.length > 0 && <p className="text-sm">載せていない（または無い）番号: {missing.join(", ")}</p>}
      </header>
      {browserKey !== null &&
        shops.map((shop) => (
          <section key={shop.id} className="space-y-6 border-t-4 border-primary pt-4">
            <h2 lang="ja" className="text-lg font-bold">
              #{shop.id} {shop.name}
            </h2>
            {variants.map((variant) => (
              <div key={variant} className="space-y-2">
                <h3 className="font-bold">{SPECS[variant].title}</h3>
                <p className="text-xs text-muted-foreground">{SPECS[variant].note}</p>
                {SPECS[variant].elements.map((spec, index) => (
                  <PocElement key={`${shop.placeId}-${variant}-${index}`} placeId={shop.placeId} browserKey={browserKey} spec={spec} />
                ))}
              </div>
            ))}
          </section>
        ))}
    </main>
  );
}

function PocElement({ placeId, browserKey, spec }: { placeId: string; browserKey: string; spec: ElementSpec }) {
  const locale = useLocale();
  const frameRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState("画面に入るのを待つ");

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    let cancelled = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (cancelled || !entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        setStatus("読み込み中");
        loadGoogleLibraries({ browserKey, locale }, ["places"]).then(
          () => {
            if (cancelled) return;
            const root = document.createElement(spec.tag);
            if (spec.tag === "gmp-place-details-compact") root.setAttribute("orientation", "vertical");
            const request = document.createElement("gmp-place-details-place-request");
            request.setAttribute("place", placeId);
            root.appendChild(request);
            for (const tag of spec.children) root.appendChild(document.createElement(tag));
            const report = (event: string) => {
              if (cancelled) return;
              setStatus(`${event}（高さ ${Math.round(root.getBoundingClientRect().height)}px）`);
              // 描き終わるまで少しかかることがあるので、もう一度測る
              setTimeout(() => {
                if (!cancelled) setStatus(`${event}（2秒後の高さ ${Math.round(root.getBoundingClientRect().height)}px）`);
              }, 2000);
            };
            root.addEventListener("gmp-load", () => report("gmp-load"));
            root.addEventListener("gmp-error", () => report("gmp-error"));
            frame.replaceChildren(root);
            setStatus("作った（事件を待つ）");
          },
          () => {
            if (!cancelled) setStatus("読み込みの失敗");
          },
        );
      },
      { rootMargin: "200px" },
    );
    observer.observe(frame);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [browserKey, locale, placeId, spec]);

  return (
    <div>
      <div ref={frameRef} className="w-full" />
      <p className="text-xs text-muted-foreground">
        {spec.tag}: {status}
      </p>
    </div>
  );
}
