// Workers の secret の型（specs/002-data-migration/research.md R-09）。
//
// secret は wrangler.jsonc に書かないので、`wrangler types` は .dev.vars があるときだけ型を作る（CI には無い）。
// しかも、作るときは「必ずある文字列」になる（2026-12-06 に確かめた）。生成された Env に「無いこともある」を
// 足すと、手元に .dev.vars がある人だけ型が食い違うので、Env とは別の型として宣言し、読む側で確かめる。

/** 座標の定期の更新（workers/location-refresh.ts）が読む secret */
interface PlacesServerKeyEnv {
  /** サーバー用の Places API キー（Places API (New) だけに制限したもの）。無い環境もある（FR-034） */
  PLACES_SERVER_KEY?: string;
}

/**
 * Firebase の API キー（specs/003-auth-mypage の data-model.md の 8、research.md S-03）。Workers の secret
 * - vars の `FIREBASE_PROJECT_ID` と `FIREBASE_AUTH_DOMAIN` は wrangler.jsonc にあり、`wrangler types` が型を作るので、ここでは宣言しない（生成された型とぶつかる）
 * - e2e だけは wrangler.jsonc の vars に合成の値がある。ほかの環境では secret（staging はマージの後、本番は T26 の後に入れる）
 */
interface FirebaseSecretEnv {
  /** Firebase の Web API キー。secret が無い環境（手元で入れていないときなど）もあるので、読む側で確かめる */
  FIREBASE_API_KEY?: string;
}

/**
 * Maps のブラウザ用キー（specs/004-izakaya の data-model.md の 6、research.md S-07）。Workers の secret
 * - vars の `MAPS_MAP_ID` は wrangler.jsonc にあり、`wrangler types` が型を作るので、ここでは宣言しない（生成された型とぶつかる）
 * - e2e だけは wrangler.jsonc の vars に合成の値がある。ほかの環境では secret（staging はマージの後に Nao が入れる）
 * - ブラウザに渡るキーなので、守りはキーの制限（HTTP リファラー・API の種類）。秘密ではあるが `VITE_` の変数には入れない
 */
interface MapsSecretEnv {
  /** Maps JavaScript API と Places UI Kit に使うブラウザ用キー。secret が無い環境（手元で入れていないときなど）もあるので、読む側で確かめる */
  MAPS_BROWSER_KEY?: string;
}

/**
 * Gemini の API キー（specs/010-oji-consult の research.md S-07、contracts/gemini.md の 1）。Workers の secret
 * - モデルの名前の vars `GEMINI_MODEL` は wrangler.jsonc にあり、`wrangler types` が型を作るので、ここでは宣言しない（生成された型とぶつかる）
 * - 手元は .dev.vars、staging と本番はマージの後に Nao が入れる。e2e の vars にも置かない（E2E のビルドは差し替えのモジュールで、キーを見ない）
 * - ブラウザに渡さない。`VITE_` の変数に入れない
 */
interface GeminiSecretEnv {
  /** Gemini API のキー。secret が無い環境（手元で入れていないときなど）もあるので、読む側で確かめる（無ければ「おぢは休み」） */
  GEMINI_API_KEY?: string;
}
