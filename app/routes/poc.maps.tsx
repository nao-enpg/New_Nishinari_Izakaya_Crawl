import { env } from "cloudflare:workers";
import { useRef, useState } from "react";
import type { Route } from "./+types/poc.maps";

/**
 * PoC e（T13）: Places UI Kit の Place Details Compact 要素の実機確認。
 * - ブラウザ用の Maps キーは Worker の secret（MAPS_BROWSER_KEY）から読み、サーバーが HTML に入れる。リポジトリには書かない
 * - Maps JavaScript API は、公式のインライン・ブートストラップ・ローダーで読み込む
 * - 確かめること: キーの API の制限（Maps JavaScript API・Places UI Kit の2つだけ）で部品が動くか、
 *   見た目（日本語、ライト／ダーク）、写真と撮影者の表示、読み込みの回数
 */

export async function loader() {
  const key = (env as unknown as { MAPS_BROWSER_KEY?: string }).MAPS_BROWSER_KEY ?? null;
  return { key };
}

export function headers() {
  return { "cache-control": "no-store" };
}

// 公式のドキュメントの例の place_id（Google の例）。店の place_id は、入力欄に貼って試す
const SAMPLE_PLACE_ID = "ChIJC8HakaIRkFQRiOgkgdHmqkk";

type Log = { at: string; text: string };

function bootstrap(key: string) {
  // 公式のインライン・ブートストラップ・ローダー（https://developers.google.com/maps/documentation/javascript/places-ui-kit/get-started）
  // eslint-disable-next-line
  ((g: Record<string, string>) => {
    let h: Promise<unknown> | undefined;
    const c = "google";
    const l = "importLibrary";
    const q = "__ib__";
    const w = window as unknown as Record<string, any>;
    const b = (w[c] ||= {});
    const d = (b.maps ||= {});
    const r = new Set<string>();
    const e = new URLSearchParams();
    const u = () =>
      (h ||= new Promise<void>((f, n) => {
        const a = document.createElement("script");
        e.set("libraries", [...r] + "");
        for (const k in g) e.set(k.replace(/[A-Z]/g, (t) => "_" + t[0].toLowerCase()), g[k]);
        e.set("callback", c + ".maps." + q);
        a.src = "https://maps.googleapis.com/maps/api/js?" + e;
        d[q] = f;
        a.onerror = () => n(new Error("The Google Maps JavaScript API could not load."));
        document.head.appendChild(a);
      }));
    d[l] ? console.warn("Google Maps only loads once.") : (d[l] = (f: string, ...n: unknown[]) => r.add(f) && u().then(() => d[l](f, ...n)));
  })({ key, v: "weekly" });
}

export default function PocMaps({ loaderData }: Route.ComponentProps) {
  const { key } = loaderData;
  const [logs, setLogs] = useState<Log[]>([]);
  const [placeId, setPlaceId] = useState(SAMPLE_PLACE_ID);
  const host = useRef<HTMLDivElement>(null);
  const booted = useRef(false);
  const log = (text: string) => setLogs((l) => [...l, { at: new Date().toISOString().slice(11, 23), text }]);

  async function show() {
    if (!key) return;
    try {
      if (!booted.current) {
        bootstrap(key);
        booted.current = true;
        log("Maps JavaScript API を読み込む");
      }
      await (window as unknown as { google: { maps: { importLibrary: (n: string) => Promise<unknown> } } }).google.maps.importLibrary("places");
      log("places ライブラリを読み込んだ");

      const el = document.createElement("gmp-place-details-compact");
      el.setAttribute("orientation", "vertical");
      el.setAttribute("truncation-preferred", "");
      el.style.width = "280px";
      const req = document.createElement("gmp-place-details-place-request");
      req.setAttribute("place", placeId.trim());
      el.appendChild(req);
      for (const tag of [
        "gmp-place-media",
        "gmp-place-name",
        "gmp-place-rating",
        "gmp-place-type",
        "gmp-place-price",
        "gmp-place-open-now-status",
        "gmp-place-attribution",
      ]) {
        el.appendChild(document.createElement(tag));
      }
      el.addEventListener("gmp-load", () => log("部品の表示: gmp-load"));
      el.addEventListener("gmp-error", () => log("部品の表示: gmp-error（コンソールのエラーを見る）"));
      host.current?.replaceChildren(el);
      log(`部品を作った（place_id の長さ ${placeId.trim().length}）`);
    } catch (e) {
      log(`エラー: ${String(e)}`);
    }
  }

  return (
    <main className="mx-auto max-w-xl p-4 space-y-4">
      <h1 className="text-xl font-bold">PoC e: Places UI Kit</h1>
      {!key ? (
        <p>Worker の secret「MAPS_BROWSER_KEY」がありません。</p>
      ) : (
        <>
          <label className="block text-sm">
            place_id
            <input
              className="mt-1 w-full rounded border px-2 py-1 font-mono text-xs"
              value={placeId}
              onChange={(e) => setPlaceId(e.target.value)}
            />
          </label>
          <button className="rounded border px-3 py-2" onClick={show}>
            部品を表示する
          </button>
          <div ref={host} />
          <ol className="text-xs font-mono space-y-1">
            {logs.map((l, i) => (
              <li key={i}>
                {l.at} {l.text}
              </li>
            ))}
          </ol>
        </>
      )}
    </main>
  );
}
