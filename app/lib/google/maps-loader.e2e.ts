// maps-loader.ts の E2E のビルドだけの代わり（specs/004-izakaya の contracts/google.md の「E2E の差し替え」、research.md R-15、tasks.md T009）。
// vite.config.ts が、CLOUDFLARE_ENV が e2e のときだけ、~/lib/google/maps-loader をこのファイルに替える。staging・本番・手元のビルドには入らない。
// - Google に通信しない（`<script>` を足さない）。本物と同じ名前の関数（buildMapsScriptUrl・loadGoogleLibraries）と型を出す。
// - 偽の Map・AdvancedMarkerElement・写真の部品の要素（Compact と詳しい版）を用意し、`window.__e2eGoogle` に記録する（形は contracts/google.md）。`window.google.maps` も置く。
// - 動きは、localStorage の e2e.google の指示に従う（Playwright が page.addInitScript で入れる）。
//     fail        → loadGoogleLibraries が reject（失敗の表示の確かめ）
//     photo-error → 読み込みは通り、偽の写真の要素が gmp-load の代わりに gmp-error を出す
//     読めない・無い・知らない指示 → 通常（成功）
// - 目印の値は、実行時に使う（window.__e2eGoogle.marker に入れる。使わない値は、ビルドで縮めるときに消えうるため）。
//   scripts/check-build-artifacts.ts の同じ値と、文字のまま合わせる（共有のモジュールにしない。scripts/test/check-build-artifacts.test.ts が一致を確かめる）。
// - 写真の要素の place_id は、本物と同じく、子の gmp-place-details-place-request の place 属性から読む。
// - 改善2（差分台帳 C-046）: 偽の Map は fitBounds・setCenter・setZoom を views に記録する。ピンに渡された content（番号の丸・現在地の点）は
//   ボタンの後ろに置き、番号の丸（data-rank）は markerRanks に記録する。押せない（gmpClickable: false）ピン（現在地の点）は markers ではなく
//   staticMarkers に記録する（今までの markers の比べ方を変えないため）
import type { loadGoogleLibraries as RealLoadGoogleLibraries, MapsLoaderOptions } from "./maps-loader";
import type {
  AdvancedMarkerElement,
  AdvancedMarkerElementOptions,
  GoogleLibraryMap,
  GoogleLibraryName,
  GoogleMap,
  GoogleMapsNamespace,
  LatLngBoundsLiteral,
  LatLngLiteral,
  MapOptions,
} from "~/lib/google/maps-types";
import type { PlaceElementTag } from "~/lib/google/place-elements";

// 本物と同じ純粋な関数と型をそのまま出す（相対パスなので alias の対象にならない）
export { buildMapsScriptUrl } from "./maps-loader";
export type { MapsLoaderOptions };

const FAKE_GOOGLE_MAPS_MARKER = "E2E_FAKE_GOOGLE_MAPS";

const INSTRUCTION_KEY = "e2e.google";

/** window.__e2eGoogle の形（contracts/google.md） */
interface E2eGoogleRecord {
  marker: string;
  loads: number;
  libraries: string[];
  maps: number;
  /** colorScheme は F9 から（地図を作るときに渡された値。渡されなければ持たない。specs/009-design-refresh の research.md S-03） */
  mapOptions: { center: LatLngLiteral; zoom: number; mapId: string | null; colorScheme?: string }[];
  markers: { title: string; lat: number; lng: number }[];
  /** 押せないピン（現在地の点。改善2）。今立っているもの */
  staticMarkers: { title: string; lat: number; lng: number }[];
  /** 番号の丸のピンの店名と番号（改善2）。今立っているもの */
  markerRanks: { title: string; rank: number }[];
  /** 地図の表示の変え方（改善2）。呼んだ順 */
  views: ({ kind: "fit"; bounds: LatLngBoundsLiteral; padding: number | null } | { kind: "center"; center: LatLngLiteral } | { kind: "zoom"; zoom: number })[];
  /** 作った UI Kit の部品すべて（Compact と詳しい版。課金の件数）の place_id。作った順 */
  placeElements: string[];
  /** 作った UI Kit の部品の種類と place_id。作った順（F6） */
  placeElementKinds: { tag: PlaceElementTag; placeId: string }[];
  /** loadGoogleLibraries に渡された言語。呼んだ順（F6。言語を切り替えた後に、部品と地図に表示中の言語が渡ることを E2E で確かめる） */
  loadLocales: string[];
}

function createRecord(): E2eGoogleRecord {
  return {
    marker: FAKE_GOOGLE_MAPS_MARKER,
    loads: 0,
    libraries: [],
    maps: 0,
    mapOptions: [],
    markers: [],
    staticMarkers: [],
    markerRanks: [],
    views: [],
    placeElements: [],
    placeElementKinds: [],
    loadLocales: [],
  };
}

// ページごとに作り直す（ページを読み直せば 0 から数える）。サーバーの描画では window が無いので作らない
const record: E2eGoogleRecord = createRecord();
if (typeof window !== "undefined") {
  (window as unknown as { __e2eGoogle: E2eGoogleRecord }).__e2eGoogle = record;
}

/** localStorage の指示。読めない・無いときは null */
function readInstruction(): string | null {
  try {
    return window.localStorage.getItem(INSTRUCTION_KEY);
  } catch {
    return null;
  }
}

// ---- 偽の Map とピン ----------------------------------------------------------------------------

/** 今立っているピン（map が付いていて、position があるもの）を、記録に写す */
const liveMarkers = new Set<FakeMarkerLike>();

interface FakeMarkerLike {
  title: string;
  position: LatLngLiteral | null;
  map: GoogleMap | null;
  /** 押せるか（gmpClickable: false で作ったものだけ false） */
  clickable: boolean;
  /** 番号の丸の番号（content の data-rank。無ければ null） */
  rank: number | null;
}

function syncMarkerRecord(): void {
  const live = [...liveMarkers].filter((marker) => marker.map !== null && marker.position !== null);
  const toRecord = (marker: FakeMarkerLike) => ({ title: marker.title, lat: marker.position!.lat, lng: marker.position!.lng });
  record.markers = live.filter((marker) => marker.clickable).map(toRecord);
  record.staticMarkers = live.filter((marker) => !marker.clickable).map(toRecord);
  record.markerRanks = live.filter((marker) => marker.rank !== null).map((marker) => ({ title: marker.title, rank: marker.rank! }));
}

/** 偽の Map が持つ、ピンを入れる箱 */
const mapBoxes = new WeakMap<object, HTMLElement>();

function createFakeMapClass() {
  return class FakeMap {
    constructor(element: HTMLElement, options: MapOptions) {
      record.maps += 1;
      record.mapOptions.push({
        center: options.center,
        zoom: options.zoom,
        mapId: options.mapId ?? null,
        ...(options.colorScheme === undefined ? {} : { colorScheme: options.colorScheme }),
      });
      const box = document.createElement("div");
      box.dataset.testid = "e2e-map";
      box.style.minHeight = "100%";
      const label = document.createElement("p");
      label.textContent = "E2E 地図";
      box.appendChild(label);
      element.appendChild(box);
      mapBoxes.set(this, box);
    }

    fitBounds(bounds: LatLngBoundsLiteral, padding?: number): void {
      record.views.push({ kind: "fit", bounds, padding: padding ?? null });
    }

    setCenter(center: LatLngLiteral): void {
      record.views.push({ kind: "center", center });
    }

    setZoom(zoom: number): void {
      record.views.push({ kind: "zoom", zoom });
    }
  };
}

function createFakeMarkerClass() {
  class FakeAdvancedMarkerElement extends HTMLElement implements AdvancedMarkerElement {
    #map: GoogleMap | null = null;
    #position: LatLngLiteral | null = null;
    #title = "";
    #button: HTMLButtonElement;
    clickable = true;
    rank: number | null = null;

    constructor(options?: AdvancedMarkerElementOptions) {
      super();
      this.#button = document.createElement("button");
      this.#button.type = "button";
      this.#button.dataset.testid = "e2e-marker";
      this.#button.addEventListener("click", () => {
        this.dispatchEvent(new Event("gmp-click"));
      });
      this.appendChild(this.#button);
      if (options?.title !== undefined) this.#title = options.title;
      this.#button.textContent = this.#title;
      if (options?.position !== undefined) this.#position = options.position;
      // 渡された gmpClickable を、E2E が確かめられるように属性に出す
      if (options?.gmpClickable !== undefined) this.dataset.gmpClickable = String(options.gmpClickable);
      if (options?.gmpClickable === false) {
        this.clickable = false;
        this.#button.disabled = true;
        // 押せるピンを数える E2E（e2e-marker）に入らないよう、印を分ける
        this.#button.dataset.testid = "e2e-static-marker";
      }
      // 見た目の要素（番号の丸・現在地の点）は、ボタンの後ろに置く（ボタンの名前は title のまま）
      if (options?.content) {
        this.appendChild(options.content);
        const rank = options.content.dataset.rank;
        if (rank !== undefined) this.rank = Number(rank);
      }
      if (options?.map !== undefined) this.map = options.map;
    }

    get map(): GoogleMap | null {
      return this.#map;
    }

    set map(value: GoogleMap | null) {
      this.#map = value;
      if (value) {
        const box = mapBoxes.get(value);
        if (box) box.appendChild(this);
        liveMarkers.add(this);
      } else {
        this.remove();
        liveMarkers.delete(this);
      }
      syncMarkerRecord();
    }

    get position(): LatLngLiteral | null {
      return this.#position;
    }

    set position(value: LatLngLiteral | null) {
      this.#position = value;
      syncMarkerRecord();
    }

    // HTMLElement の title（ツールチップの属性）の代わりに、ボタンの名前にする
    override get title(): string {
      return this.#title;
    }

    override set title(value: string) {
      this.#title = value;
      this.#button.textContent = value;
      syncMarkerRecord();
    }
  }
  return FakeAdvancedMarkerElement;
}

// ---- 偽の写真の部品 -----------------------------------------------------------------------------

/** 偽の UI Kit の部品（Compact と詳しい版）の作り方。箱の印だけが違う */
function createFakePlaceElementClass(tag: PlaceElementTag, boxTestId: string) {
  return class FakePlaceElement extends HTMLElement {
    #done = false;
    connectedCallback(): void {
      // 本物と同じ組み立て方（子を足してから入れる）でも、あとから足す形でも読めるように、1回遅らせて子を見る
      queueMicrotask(() => {
        if (this.#done || !this.isConnected) return;
        this.#done = true;
        const placeId = this.querySelector("gmp-place-details-place-request")?.getAttribute("place") ?? "";
        // 作った UI Kit の部品すべて（課金の件数）の place_id を作った順に、種類を別に記録する
        record.placeElements.push(placeId);
        record.placeElementKinds.push({ tag, placeId });
        // 箱の文字: place_id と、部品の直下の子の名前（gmp-place- を除く。place-request は除く）を「・」でつなぐ。子は消さない
        const childNames = [...this.children]
          .map((child) => child.localName)
          .filter((name) => name.startsWith("gmp-place-") && name !== "gmp-place-details-place-request")
          .map((name) => name.slice("gmp-place-".length));
        const box = document.createElement("div");
        box.dataset.testid = boxTestId;
        box.textContent = [placeId, ...childNames].join("・");
        this.appendChild(box);
        const failed = readInstruction() === "photo-error";
        setTimeout(() => {
          this.dispatchEvent(new Event(failed ? "gmp-error" : "gmp-load"));
        }, 0);
      });
    }
  };
}

function defineFakePlaceElements(): void {
  if (customElements.get("gmp-place-details-compact")) return;
  customElements.define("gmp-place-details-compact", createFakePlaceElementClass("gmp-place-details-compact", "e2e-place-photo"));
  if (!customElements.get("gmp-place-details")) {
    customElements.define("gmp-place-details", createFakePlaceElementClass("gmp-place-details", "e2e-place-details"));
  }
  // 子の要素。place 属性を持つだけで、何も描かない（未登録の名前のままでも属性は読めるが、本物に合わせて登録する）
  for (const name of [
    "gmp-place-details-place-request",
    "gmp-place-media",
    "gmp-place-rating",
    "gmp-place-type",
    "gmp-place-price",
    "gmp-place-open-now-status",
    "gmp-place-opening-hours",
    "gmp-place-attribution",
  ]) {
    if (!customElements.get(name)) customElements.define(name, class extends HTMLElement {});
  }
}

// ---- 名前空間と読み込み口 -----------------------------------------------------------------------

let libraryCache: Partial<GoogleLibraryMap> = {};

const namespace: GoogleMapsNamespace = {
  async importLibrary<K extends GoogleLibraryName>(name: K): Promise<GoogleLibraryMap[K]> {
    record.libraries.push(name);
    if (!libraryCache[name]) {
      if (name === "maps") libraryCache.maps = { Map: createFakeMapClass() };
      else if (name === "marker") {
        const FakeMarker = createFakeMarkerClass();
        if (!customElements.get("gmp-advanced-marker")) customElements.define("gmp-advanced-marker", FakeMarker);
        libraryCache.marker = { AdvancedMarkerElement: FakeMarker };
      } else {
        defineFakePlaceElements();
        libraryCache.places = {};
      }
    }
    return libraryCache[name] as GoogleLibraryMap[K];
  },
};

// 本物と同じく、ページで1回だけ「読み込む」。失敗したときは、次の呼び出しでやり直せるようにする
let scriptLoading: Promise<void> | null = null;

function loadScript(): Promise<void> {
  if (scriptLoading) return scriptLoading;
  record.loads += 1;
  const loading = new Promise<void>((resolve, reject) => {
    setTimeout(() => {
      if (readInstruction() === "fail") {
        reject(new Error("Maps JavaScript API の読み込みに失敗した"));
        return;
      }
      window.google = { maps: namespace };
      resolve();
    }, 0);
  });
  scriptLoading = loading;
  loading.catch(() => {
    if (scriptLoading === loading) scriptLoading = null;
  });
  return loading;
}

/** 本物と同じ名前・同じ型。Google に通信せず、偽の名前空間を置いて、要るライブラリを「読み込む」 */
export const loadGoogleLibraries: typeof RealLoadGoogleLibraries = async (options, libraries) => {
  if (typeof window === "undefined" || typeof document === "undefined") {
    throw new Error("Maps JavaScript API はブラウザだけで読み込む");
  }
  record.loadLocales.push(options.locale);
  await loadScript();
  const maps = window.google?.maps;
  if (!maps) throw new Error("Maps JavaScript API が使える状態にならなかった");
  await Promise.all(libraries.map((library) => maps.importLibrary(library)));
};
