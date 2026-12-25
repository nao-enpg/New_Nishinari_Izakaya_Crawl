// Maps JavaScript API の読み込み口（specs/004-izakaya の contracts/google.md の「読み込み口」、research.md R-07、FR-026）。
// - ページで `<script>` を1回だけ足し、`google.maps.importLibrary` で要るライブラリを読む（Google の推奨の動的なライブラリの読み込み）。
//   読み込みの `Promise` は1つだけ持ち、2回目からは同じ `Promise` を使う。依存は足さない（`@googlemaps/js-api-loader` も `@types/google.maps` も使わない）。
// - 固定する値: 版の経路は `v=weekly`、`language` は表示中の言語、`region=JP`、`loading=async`。
//   Places UI Kit の文書が Place Details Compact を `weekly` で使えると書いていること（読み込みの例が `v: "weekly"`。Place Details の頁に alpha・beta の指定は無い）を、2026-12-07 に文書で確かめた。
// - Place Details Compact は pre-GA（Experimental）。予告なく変わりうる（SLA の外）。表示できないときは、呼ぶ側が代替の画像に替える。
// - 呼ぶのはブラウザだけ。サーバーの描画で呼ばれたら `reject` する。失敗（`<script>` の `error`・`importLibrary` の失敗）も `reject`（呼ぶ側が表示を落とす）。
//   `<script>` の読み込みの失敗は、そのページの間は持ち続けて、やり直さない（以後の呼び出しは `<script>` を足さずに reject）。
// - キーは URL に入るので、エラーの文言にもログにも出さない。
// - 自動で動くブラウザ（検索のクローラーなど。app/lib/google/automated-agent.ts）では `<script>` を足さずに `reject` する（呼ぶ側は代替の画像と、
//   地図の場所を出さない今の扱いになる）。部品は作るごとに課金されるため（Places UI Kit の回数を減らす案 A。2026-12-26 Nao）。
// E2E のビルドでは、このファイルが maps-loader.e2e.ts に替わる。同じ名前の関数を出すこと。
import type { Locale } from "~/i18n";
import { isAutomatedAgent } from "~/lib/google/automated-agent";
import type { GoogleLibraryName } from "~/lib/google/maps-types";

/** 読み込みの設定（ブラウザ用キーと、表示中の言語） */
export interface MapsLoaderOptions {
  browserKey: string;
  locale: Locale;
}

const SCRIPT_BASE = "https://maps.googleapis.com/maps/api/js";
const CALLBACK_NAME = "__nishinariMapsReady";

/** `<script src>` の URL を作る（引数の順は固定。キーは URL エンコードされる） */
export function buildMapsScriptUrl(options: MapsLoaderOptions, callbackName: string): string {
  const params = new URLSearchParams();
  params.set("key", options.browserKey);
  params.set("v", "weekly");
  params.set("language", options.locale);
  params.set("region", "JP");
  params.set("loading", "async");
  params.set("callback", callbackName);
  return `${SCRIPT_BASE}?${params.toString()}`;
}

// ページで1回だけ足す。失敗した Promise も持ち続け、やり直さない（広告ブロックなどで止められたとき、カードごとに `<script>` を足し直さない。以後の呼び出しもすぐに reject）
let scriptLoading: Promise<void> | null = null;

function loadScript(options: MapsLoaderOptions): Promise<void> {
  if (scriptLoading) return scriptLoading;
  const loading = new Promise<void>((resolve, reject) => {
    const global = window as unknown as Record<string, unknown>;
    const script = document.createElement("script");
    global[CALLBACK_NAME] = () => {
      delete global[CALLBACK_NAME];
      resolve();
    };
    script.src = buildMapsScriptUrl(options, CALLBACK_NAME);
    script.async = true;
    script.onerror = () => {
      delete global[CALLBACK_NAME];
      script.remove();
      reject(new Error("Maps JavaScript API の読み込みに失敗した"));
    };
    document.head.appendChild(script);
  });
  scriptLoading = loading;
  return loading;
}

/** 要るライブラリを読み込む。`<script>` は1回だけ。失敗は `reject` */
export async function loadGoogleLibraries(options: MapsLoaderOptions, libraries: GoogleLibraryName[]): Promise<void> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    throw new Error("Maps JavaScript API はブラウザだけで読み込む");
  }
  if (isAutomatedAgent(typeof navigator === "undefined" ? null : navigator)) {
    throw new Error("自動で動くブラウザでは Maps JavaScript API を読み込まない");
  }
  await loadScript(options);
  const maps = window.google?.maps;
  if (!maps) throw new Error("Maps JavaScript API が使える状態にならなかった");
  await Promise.all(libraries.map((library) => maps.importLibrary(library)));
}
