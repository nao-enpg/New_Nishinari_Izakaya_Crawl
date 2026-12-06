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
