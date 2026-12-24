// Maps JavaScript API の型のうち、使う所だけの自前の宣言（specs/004-izakaya の research.md R-07・R-20、contracts/google.md）。
// `@types/google.maps` は使わない（使う所が少なく、Google の週ごとの版に型を追わせるより、使う所だけを宣言するほうが軽い）。
// 写真の部品（Places UI Kit の Place Details Compact）は、`places` のライブラリを読み込むとカスタム要素として登録される。
// 要素は `document.createElement` で作るので、ここに値の型は要らない（属性だけを使う）。

/** 読み込むライブラリの名前（`google.maps.importLibrary` に渡す） */
export type GoogleLibraryName = "maps" | "marker" | "places";

/** 緯度経度（Maps の LatLngLiteral） */
export interface LatLngLiteral {
  lat: number;
  lng: number;
}

/** `new Map(要素, 引数)` の引数のうち、使うもの */
export interface MapOptions {
  center: LatLngLiteral;
  zoom: number;
  /** Map ID。AdvancedMarkerElement に要る。無ければ地図の場所を出さない（呼ぶ側で確かめる） */
  mapId?: string;
  /**
   * 地図の配色（`google.maps.ColorScheme` の値。地図を作るときにだけ効く）。F9 から "DARK" を渡し、Map ID に付けたダークのスタイルで出す
   * （specs/009-design-refresh の FR-018、research.md S-03、contracts/screens.md の 10）。
   * 列挙の値は文字列そのものなので、`core` のライブラリを読まずに文字列で渡す
   */
  colorScheme?: MapColorScheme;
}

/** `google.maps.ColorScheme` の値（DARK・LIGHT・FOLLOW_SYSTEM） */
export type MapColorScheme = "DARK" | "LIGHT" | "FOLLOW_SYSTEM";

/** 表示範囲（Maps の LatLngBoundsLiteral。core の LatLngBounds を読まずに渡せる） */
export interface LatLngBoundsLiteral {
  north: number;
  south: number;
  east: number;
  west: number;
}

/**
 * 地図。使うメソッドだけ（改善2。差分台帳 C-047）。近い10件のときに、現在地とピンが全部入るよう寄せ（fitBounds。余白は px）、
 * 近い10件でなくなったら決まりの中心とズームに戻す。どれも地図を作り直さない（地図の読み込みの件数は増えない）
 */
export interface GoogleMap {
  fitBounds(bounds: LatLngBoundsLiteral, padding?: number): void;
  setCenter(center: LatLngLiteral): void;
  setZoom(zoom: number): void;
}

export interface GoogleMapConstructor {
  new (element: HTMLElement, options: MapOptions): GoogleMap;
}

/** `AdvancedMarkerElement` の引数のうち、使うもの */
export interface AdvancedMarkerElementOptions {
  map?: GoogleMap | null;
  position?: LatLngLiteral | null;
  title?: string;
  /** 押せる（`gmp-click` が出る。キーボードでも選べる）。ピンを押せるようにするには true を渡す */
  gmpClickable?: boolean;
  /** ピンの見た目の要素（改善2: 近い10件の番号の丸と、現在地の点）。渡さなければ Google の標準のピン */
  content?: HTMLElement | null;
  /** 重なりの順（現在地の点をピンの上に出す） */
  zIndex?: number | null;
}

/** ピン。`map` を `null` にすると地図から外れる。押すと `gmp-click` が出る */
export interface AdvancedMarkerElement extends HTMLElement {
  map: GoogleMap | null;
  position: LatLngLiteral | null;
  title: string;
}

export interface AdvancedMarkerElementConstructor {
  new (options?: AdvancedMarkerElementOptions): AdvancedMarkerElement;
}

/** `importLibrary("maps")` の結果のうち、使うもの */
export interface MapsLibrary {
  Map: GoogleMapConstructor;
}

/** `importLibrary("marker")` の結果のうち、使うもの */
export interface MarkerLibrary {
  AdvancedMarkerElement: AdvancedMarkerElementConstructor;
}

/** `importLibrary("places")` の結果。使う値は無い（カスタム要素が登録されるだけ） */
export type PlacesLibrary = object;

export interface GoogleLibraryMap {
  maps: MapsLibrary;
  marker: MarkerLibrary;
  places: PlacesLibrary;
}

/** `window.google.maps` のうち、使うもの */
export interface GoogleMapsNamespace {
  importLibrary<K extends GoogleLibraryName>(name: K): Promise<GoogleLibraryMap[K]>;
}

declare global {
  interface Window {
    /** Maps JavaScript API が `<script>` の読み込みの後に置く。読み込む前は無い */
    google?: { maps: GoogleMapsNamespace };
  }
}
