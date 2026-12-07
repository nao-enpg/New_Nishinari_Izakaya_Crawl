// Maps の設定を読む関数（specs/004-izakaya の contracts/google.md の「設定」、data-model.md の 6、research.md S-07）。
// `MAPS_BROWSER_KEY`（Workers の secret。workers/env.d.ts の MapsSecretEnv）があるときだけ設定を返す。
// `MAPS_MAP_ID`（wrangler.jsonc の vars）は無い・空でもよい（`mapId: null`。地図の場所だけを出さない）。
// 読むのはこの1か所だけ。一覧・詳細・マイページの loader だけが、この結果をブラウザに渡す（root の loader には入れない）。
// 値をログに出さない。生成された Env では型が決まった文字列になるので、`string | undefined` にそろえた形で受ける（Env をそのまま渡せる）。

/** 設定を読む元の環境変数（Env と MapsSecretEnv の一部） */
export interface MapsEnv {
  MAPS_BROWSER_KEY?: string;
  MAPS_MAP_ID?: string;
}

/** ブラウザに渡す Maps の設定 */
export interface MapsConfig {
  /** Maps JavaScript API と Places UI Kit に使うブラウザ用キー（ページに入ってブラウザに渡る。守りはキーの制限） */
  browserKey: string;
  /** 地図の Map ID。無いときは `null`（地図の場所を出さない） */
  mapId: string | null;
}

function present(value: string | undefined): value is string {
  return typeof value === "string" && value.trim() !== "";
}

/** キーがあれば設定、無ければ（空の文字列・空白だけも）`null`（写真の部品と地図の場所が表示を落とす） */
export function readMapsConfig(env: MapsEnv): MapsConfig | null {
  const { MAPS_BROWSER_KEY: browserKey, MAPS_MAP_ID: mapId } = env;
  if (!present(browserKey)) return null;
  return { browserKey, mapId: present(mapId) ? mapId : null };
}
