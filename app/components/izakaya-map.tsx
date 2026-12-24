// 一覧の地図（specs/004-izakaya の research.md R-05・R-07、contracts/google.md の「地図」、contracts/screens.md の「一覧」、FR-017〜FR-020・FR-027、tasks.md T052）。
// - 初めて開いたとき（open が true になったとき）に、`maps` と `marker` のライブラリを読み込み、地図を1つだけ作る（Dynamic Maps の課金は地図を作るごとに1件）。
//   地図は useRef に持ち、閉じても作り直さない（欄を隠すだけ）。一覧の中の移動でも、この部品が残るかぎり作り直さない。
// - ピンは AdvancedMarkerElement（Map ID が要る）。表示中の結果のうち、有効な座標のある店に1本ずつ立て、title は自前の店名。
//   gmpClickable: true を渡す（押せる・キーボードで選べる）。gmp-click で札を出す（改善2 から。前は、その店の詳細へすぐ移った）。結果が変わったら、古いピンの map を null にして外し、立て直す（ピンは課金されない）。
// - 設定（Map ID）が無いときは、地図の場所を出さない（ボタンと一覧はそのまま使える）。読み込みの失敗も地図の場所を出さず、欄を開いているあいだは
//   帯に「地図を読み込めませんでした」（danger・map_load_failure。noticeKeyFor("map_load", …)）を出す（開き直すたびに出す。読み直しのボタンは付けない。
//   specs/007-error-notices の research.md R-02、tasks.md T040）。
// - 地図の権利の表示と Google のロゴは、地図が出すまま（上に何も重ねない。FR-027）。店の座標はログに出さない。
// - F9（specs/009-design-refresh の FR-018、contracts/screens.md の 10、research.md S-03、tasks.md T025）: 地図を作るときに colorScheme: "DARK" を渡し、
//   Map ID に付けたダークのスタイルで出す（core のライブラリは読まない。Map ID・ピン・開く操作・読む回数は今のまま）。
// - 改善2（差分台帳 C-046。2026-12-24 Nao）:
//   - 近い10件のとき（userPosition がある）は、現在地の点（押せない・ピンの上）を出し、現在地とピンが全部入るよう寄せる（fitBounds。欄を開いているときだけ。
//     隠れた地図では大きさが 0 なので、開いたときに寄せ直す）。近い10件でなくなったら決まりの中心とズームに戻す。地図は作り直さない（読み込みの件数は増えない）
//   - 近い10件のときは、ピンを近い順の番号（ranks。カードの番号と同じ）の丸にする。ほかは Google の標準のピン
//   - ピンを押しても、すぐには移らない。地図のすぐ下に小さな札（店名・近い10件なら歩く距離・「詳細」「経路（徒歩）」・閉じる）を出し、札の見出しへフォーカスを移す。
//     「詳細」はサイトの中の移動（表示中の言語のまま）、「経路（徒歩）」は Google マップの行き方を新しいタブで開く（izakayaLinks の directions に、
//     無ければ travelmode=walking を足す）。Esc・閉じるで札を閉じる。ピンが変わって（結果が変わって）選んだ店が無くなったら、選んだことも忘れる
//   - 現在地の座標はブラウザの中だけで使う（サーバーに送らない。ログに出さない）
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { LocaleLink } from "~/components/locale-link";
import { Button } from "~/components/ui/button";
import { useLocale, useT } from "~/i18n";
import { noticeKeyFor } from "~/lib/action-notice";
import { useActionNotice } from "~/lib/auth/client-flash";
import { izakayaLinks } from "~/lib/izakaya-links";
import { loadGoogleLibraries } from "~/lib/google/maps-loader";
import type { AdvancedMarkerElement, AdvancedMarkerElementConstructor, GoogleMap, LatLngBoundsLiteral, LatLngLiteral } from "~/lib/google/maps-types";
import type { LatLng, MapMarker } from "~/lib/nearby";
import { cn } from "~/lib/utils";
import { distanceTextsOf, walkingDistanceLabel } from "~/lib/walking-distance";

/** 地図の中心（現行どおり。西成の中心あたり）とズーム */
const MAP_CENTER: LatLngLiteral = { lat: 34.6492213, lng: 135.5033723 };
const MAP_ZOOM = 16;
/** 寄せるときの余白（px。番号の丸と札が縁で切れないように） */
const FIT_PADDING = 48;

export type IzakayaMapProps = {
  /** 欄を開いているか。初めて true になったときに、地図を作る */
  open: boolean;
  /** Maps の設定。null や Map ID が無いときは、地図の場所を出さない */
  maps: { browserKey: string; mapId: string | null } | null;
  /** ピンにする店（有効な座標のある店だけ。呼ぶ側で `toMapMarkers` に通し、結果が変わらないかぎり同じ配列を渡す） */
  markers: MapMarker[];
  /** 近い10件のときの現在地（ほかは null）。現在地の点を出し、寄せる */
  userPosition?: LatLng | null;
  /** 近い10件のときの、店の番号 → 近い順の番号（ほかは null）。ピンを番号の丸にする */
  ranks?: ReadonlyMap<number, number> | null;
  /** 店の番号 → place_id（札の「経路（徒歩）」の URL に使う。無い店は経路を出さない） */
  placeIds?: ReadonlyMap<number, string>;
};

/** 行き方の URL を徒歩にする（すでに travelmode があれば、そのまま） */
export function walkingDirectionsUrl(url: string): string {
  return /[?&]travelmode=/.test(url) ? url : `${url}&travelmode=walking`;
}

/** 現在地とピンの座標が全部入る範囲 */
export function boundsOf(points: LatLngLiteral[]): LatLngBoundsLiteral | null {
  if (points.length === 0) return null;
  let north = points[0]!.lat;
  let south = north;
  let east = points[0]!.lng;
  let west = east;
  for (const point of points) {
    north = Math.max(north, point.lat);
    south = Math.min(south, point.lat);
    east = Math.max(east, point.lng);
    west = Math.min(west, point.lng);
  }
  return { north, south, east, west };
}

/** 番号の丸（近い10件のピン）。数字は見た目のためで、読み上げの名前は title（店名） */
function rankElement(rank: number): HTMLElement {
  const element = document.createElement("div");
  element.className =
    "grid size-7 place-items-center rounded-full border-2 border-white bg-primary text-sm font-bold text-primary-foreground shadow-md";
  element.textContent = String(rank);
  element.dataset.rank = String(rank);
  return element;
}

/** 現在地の点 */
function hereElement(): HTMLElement {
  const element = document.createElement("div");
  element.className = "size-4 rounded-full border-2 border-white bg-sky-500 shadow-[0_0_0_6px_rgb(14_165_233/0.3)]";
  element.dataset.here = "";
  return element;
}

export function IzakayaMap({ open, maps, markers, userPosition = null, ranks = null, placeIds }: IzakayaMapProps) {
  const locale = useLocale();
  const t = useT();
  const { show } = useActionNotice();
  const [everOpened, setEverOpened] = useState(false);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  // 札を出している店の番号（null なら出さない）
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<GoogleMap | null>(null);
  const markerClassRef = useRef<AdvancedMarkerElementConstructor | null>(null);
  // 札を開いたピン（閉じたときにフォーカスを戻す）と、札の見出し（開いたときにフォーカスを移す）
  const pinsRef = useRef(new Map<number, AdvancedMarkerElement>());
  const cardHeadingRef = useRef<HTMLHeadingElement>(null);
  // 寄せたことがあるか（近い10件でなくなったときに、決まりの中心とズームへ戻すため）
  const fittedRef = useRef(false);
  // 読み込みを始めたか（1回だけ。Strict Mode の効果の二重の実行でも、2回目を始めない）
  const startedRef = useRef(false);
  const mountedRef = useRef(false);

  // 初めて開いたときに、地図の場所を作り始める（以降は開閉に関わらず残す）
  if (open && !everOpened) setEverOpened(true);

  const browserKey = maps?.browserKey ?? null;
  const mapId = maps?.mapId ?? null;
  const canShow = browserKey !== null && mapId !== null;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // 地図を1回だけ作る
  useEffect(() => {
    if (!everOpened || !canShow || startedRef.current) return;
    startedRef.current = true;
    (async () => {
      try {
        await loadGoogleLibraries({ browserKey, locale }, ["maps", "marker"]);
        const googleMaps = window.google?.maps;
        if (!googleMaps) throw new Error("Maps JavaScript API が使える状態にならなかった");
        const [{ Map }, { AdvancedMarkerElement }] = await Promise.all([googleMaps.importLibrary("maps"), googleMaps.importLibrary("marker")]);
        const frame = frameRef.current;
        if (!mountedRef.current || !frame) return;
        // 暗い配色（F9 の FR-018、contracts/screens.md の 10）。Map ID に付けたダークのスタイルで出す。core は読まない（research.md S-03）
        mapRef.current = new Map(frame, { center: MAP_CENTER, zoom: MAP_ZOOM, mapId, colorScheme: "DARK" });
        markerClassRef.current = AdvancedMarkerElement;
        setStatus("ready");
      } catch {
        // 失敗（読み込み・ライブラリ・地図の作成）は、地図の場所を出さない。エラーの内容（キーを含みうる）はログに出さない
        if (mountedRef.current) setStatus("failed");
      }
    })();
  }, [everOpened, canShow, browserKey, mapId, locale]);

  // 読み込みに失敗していて欄を開いているときは、帯に知らせる（通信かサーバーかは分けられないので、どちらも同じ文）
  useEffect(() => {
    if (!open || status !== "failed") return;
    const notice = noticeKeyFor("map_load", "network");
    if (notice !== null) show(notice);
  }, [open, status, show]);

  // ピンを立てる。結果が変わったら、古いピンを地図から外して立て直す。押すと札を出す（すぐには移らない。改善2）
  useEffect(() => {
    const map = mapRef.current;
    const PinClass = markerClassRef.current;
    if (status !== "ready" || !map || !PinClass) return;
    const pins = pinsRef.current;
    pins.clear();
    for (const marker of markers) {
      const rank = ranks?.get(marker.id);
      const pin = new PinClass({
        map,
        position: { lat: marker.lat, lng: marker.lng },
        title: marker.title,
        gmpClickable: true,
        ...(rank === undefined ? {} : { content: rankElement(rank) }),
      });
      pin.addEventListener("gmp-click", () => setSelectedId(marker.id));
      pins.set(marker.id, pin);
    }
    return () => {
      for (const pin of pins.values()) pin.map = null;
      pins.clear();
    };
  }, [status, markers, ranks]);

  // 現在地の点（近い10件のときだけ。押せない。ピンの上に重ねる）
  const hereTitle = t.distance.map_here;
  useEffect(() => {
    const map = mapRef.current;
    const PinClass = markerClassRef.current;
    if (status !== "ready" || !map || !PinClass || userPosition === null) return;
    const here = new PinClass({ map, position: userPosition, title: hereTitle, gmpClickable: false, content: hereElement(), zIndex: 1000 });
    return () => {
      here.map = null;
    };
  }, [status, userPosition, hereTitle]);

  // 寄せる（近い10件で、欄を開いているとき）。近い10件でなくなったら、決まりの中心とズームへ戻す
  useEffect(() => {
    const map = mapRef.current;
    if (status !== "ready" || !map || !open) return;
    if (userPosition === null) {
      if (fittedRef.current) {
        fittedRef.current = false;
        map.setCenter(MAP_CENTER);
        map.setZoom(MAP_ZOOM);
      }
      return;
    }
    const bounds = boundsOf([userPosition, ...markers.map((marker) => ({ lat: marker.lat, lng: marker.lng }))]);
    if (bounds === null) return;
    map.fitBounds(bounds, FIT_PADDING);
    fittedRef.current = true;
  }, [status, open, userPosition, markers]);

  // 札を開いたら、札の見出しへフォーカスを移す（キーボードでピンを選んだ人にも、札が出たことが伝わる）
  const selected = selectedId === null ? null : (markers.find((marker) => marker.id === selectedId) ?? null);
  // 選んでいた店が結果から消えたら（絞り込み・近い10件の出し入れ）、選んだことも忘れる。条件を戻したときに札が勝手に開き、
  // フォーカスが飛ぶのを防ぐ（レビューの指摘 2）。描画の途中で state を直す（React の「前の値に合わせて state を変える」の形）
  if (selectedId !== null && selected === null) setSelectedId(null);
  useEffect(() => {
    if (selected !== null) cardHeadingRef.current?.focus();
  }, [selected?.id]);

  function closeCard() {
    const pin = selectedId === null ? undefined : pinsRef.current.get(selectedId);
    setSelectedId(null);
    pin?.focus();
  }

  if (!everOpened || !canShow || status === "failed") return null;

  const placeId = selected === null ? undefined : placeIds?.get(selected.id);
  const distance = selected === null ? null : walkingDistanceLabel(userPosition, { lat: selected.lat, lng: selected.lng }, distanceTextsOf(t));
  const lang = locale === "en" ? "ja" : undefined;
  const headingId = selected === null ? undefined : `map-card-${selected.id}`;

  // 高さは 500px。スマホでは画面の高さの 60% までに抑える。閉じたときは隠すだけ（地図は消さない）。
  // 札は地図の下に置く（地図の上に重ねると、権利の表示・Google のロゴ・地図の操作を隠すため。FR-027）
  return (
    <div className={cn("flex flex-col gap-2", !open && "hidden")}>
      <div ref={frameRef} data-testid="map" className="h-[500px] max-h-[60vh] w-full sm:max-h-none overflow-hidden rounded-lg border" />
      {selected !== null && (
        <section
          data-testid="map-card"
          aria-labelledby={headingId}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              closeCard();
            }
          }}
          className="flex flex-col gap-2 rounded-[20px] border bg-card p-4 text-card-foreground"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 flex-col gap-0.5">
              <h3 ref={cardHeadingRef} id={headingId} tabIndex={-1} lang={lang} className="rounded-sm text-base leading-snug break-words">
                {selected.title}
              </h3>
              {distance !== null && <p className="text-sm text-primary">{distance}</p>}
            </div>
            {/* 押せる大きさはほかのボタンと同じ 44px（WCAG 2.5.8 より大きく。レビューの指摘 1） */}
            <Button type="button" variant="ghost" size="icon" onClick={closeCard} aria-label={t.distance.map_close}>
              <X aria-hidden="true" />
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="default" size="default">
              <LocaleLink to={`/izakayas/${selected.id}`} aria-labelledby={`${headingId}-details ${headingId}`}>
                <span id={`${headingId}-details`}>{t.distance.map_details}</span>
              </LocaleLink>
            </Button>
            {placeId !== undefined && (
              <Button asChild variant="outline" size="default">
                <a
                  href={walkingDirectionsUrl(izakayaLinks({ name: selected.title, placeId }).directions)}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-labelledby={`${headingId}-route ${headingId}`}
                >
                  <span id={`${headingId}-route`}>{t.distance.map_route}</span>
                </a>
              </Button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
