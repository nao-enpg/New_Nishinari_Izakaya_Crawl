// 一覧の地図（specs/004-izakaya の research.md R-05・R-07、contracts/google.md の「地図」、contracts/screens.md の「一覧」、FR-017〜FR-020・FR-027、tasks.md T052）。
// - 初めて開いたとき（open が true になったとき）に、`maps` と `marker` のライブラリを読み込み、地図を1つだけ作る（Dynamic Maps の課金は地図を作るごとに1件）。
//   地図は useRef に持ち、閉じても作り直さない（欄を隠すだけ）。一覧の中の移動でも、この部品が残るかぎり作り直さない。
// - ピンは AdvancedMarkerElement（Map ID が要る）。表示中の結果のうち、有効な座標のある店に1本ずつ立て、title は自前の店名。
//   gmpClickable: true を渡す（押せる・キーボードで選べる）。gmp-click で、その店の詳細へ、表示中の言語のままサイト内の移動をする。結果が変わったら、古いピンの map を null にして外し、立て直す（ピンは課金されない）。
// - 設定（Map ID）が無いときは、地図の場所を出さない（ボタンと一覧はそのまま使える）。読み込みの失敗も地図の場所を出さず、欄を開いているあいだは
//   帯に「地図を読み込めませんでした」（danger・map_load_failure。noticeKeyFor("map_load", …)）を出す（開き直すたびに出す。読み直しのボタンは付けない。
//   specs/007-error-notices の research.md R-02、tasks.md T040）。
// - 地図の権利の表示と Google のロゴは、地図が出すまま（上に何も重ねない。FR-027）。店の座標はログに出さない。
// - F9（specs/009-design-refresh の FR-018、contracts/screens.md の 10、research.md S-03、tasks.md T025）: 地図を作るときに colorScheme: "DARK" を渡し、
//   Map ID に付けたダークのスタイルで出す（core のライブラリは読まない。Map ID・ピン・開く操作・読む回数は今のまま）。
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";

import { useLocale, withLocale } from "~/i18n";
import { noticeKeyFor } from "~/lib/action-notice";
import { useActionNotice } from "~/lib/auth/client-flash";
import { loadGoogleLibraries } from "~/lib/google/maps-loader";
import type { AdvancedMarkerElementConstructor, GoogleMap, LatLngLiteral } from "~/lib/google/maps-types";
import type { MapMarker } from "~/lib/nearby";
import { cn } from "~/lib/utils";

/** 地図の中心（現行どおり。西成の中心あたり）とズーム */
const MAP_CENTER: LatLngLiteral = { lat: 34.6492213, lng: 135.5033723 };
const MAP_ZOOM = 16;

export type IzakayaMapProps = {
  /** 欄を開いているか。初めて true になったときに、地図を作る */
  open: boolean;
  /** Maps の設定。null や Map ID が無いときは、地図の場所を出さない */
  maps: { browserKey: string; mapId: string | null } | null;
  /** ピンにする店（有効な座標のある店だけ。呼ぶ側で `toMapMarkers` に通し、結果が変わらないかぎり同じ配列を渡す） */
  markers: MapMarker[];
};

export function IzakayaMap({ open, maps, markers }: IzakayaMapProps) {
  const locale = useLocale();
  const navigate = useNavigate();
  const { show } = useActionNotice();
  const [everOpened, setEverOpened] = useState(false);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const frameRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<GoogleMap | null>(null);
  const markerClassRef = useRef<AdvancedMarkerElementConstructor | null>(null);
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

  // ピンを立てる。結果が変わったら、古いピンを地図から外して立て直す
  useEffect(() => {
    const map = mapRef.current;
    const PinClass = markerClassRef.current;
    if (status !== "ready" || !map || !PinClass) return;
    const pins = markers.map((marker) => {
      const pin = new PinClass({ map, position: { lat: marker.lat, lng: marker.lng }, title: marker.title, gmpClickable: true });
      pin.addEventListener("gmp-click", () => {
        void navigate(withLocale(`/izakayas/${marker.id}`, locale));
      });
      return pin;
    });
    return () => {
      for (const pin of pins) pin.map = null;
    };
  }, [status, markers, locale, navigate]);

  if (!everOpened || !canShow || status === "failed") return null;

  // 高さは 500px。スマホでは画面の高さの 60% までに抑える。閉じたときは隠すだけ（地図は消さない）
  return <div ref={frameRef} data-testid="map" className={cn("h-[500px] max-h-[60vh] w-full sm:max-h-none overflow-hidden rounded-lg border", !open && "hidden")} />;
}
