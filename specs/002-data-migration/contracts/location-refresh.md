# Contract: 座標の定期の更新（Cron）と Google の店の情報の呼び出し口

根拠は spec の US3・FR-028〜FR-037、research.md の S-06・R-08〜R-12。

## 動く場所と時刻

| 環境 | Cron | キー（Workers の secret `PLACES_SERVER_KEY`） |
| --- | --- | --- |
| 最上位（手元）・e2e | 置かない（テストと、`pnpm dev` の `/cdn-cgi/local/scheduled` から呼べる） | 手元は `.dev.vars`（無くてよい） |
| staging | `23 * * * *`（毎時 23 分。UTC） | T24 で Nao が入れる（Cloudflare のダッシュボード） |
| production | `23 * * * *` | T26（P7 の前） |

- 型: `PLACES_SERVER_KEY` は `workers/env.d.ts` の `PlacesServerKeyEnv` で `PLACES_SERVER_KEY?: string` と宣言する（生成された `Env` とは別の型。`wrangler types` は secret を `.dev.vars` から読むので CI では現れない。`secrets.required` は使わない。research.md R-09）。

## 1回の処理

`workers/location-refresh.ts` の `refreshLocations({ db, apiKey, now, fetch })`。

1. **消す**: `location_fetched_at` が `now − 30 日` 以前の店の `lat`・`lng`・`location_fetched_at` を NULL にする（キーが無くても行う。FR-029）。
2. キーが無ければ、ここでログを出して終わる（失敗にしない。FR-034）。
3. **選ぶ**: `place_id` があり、（座標が無い、または `location_fetched_at` が `now − 20 日` 以前）で、（`location_checked_at` が無い、または `now − 1 日` 以前）の店を、座標の無い店 → 取得の古い順 → 番号の順に、10 店まで（FR-032）。
4. **問い合わせる**: 店ごとに順に `getPlace(placeId)`（項目 `id,location`）。
5. **書く**: 店ごとに1つの `UPDATE` で書く（FR-033。research.md S-06）。1つの店の文が失敗しても、ほかの店の文は書く。失敗した店はログに番号を出す（`location_checked_at` が書かれないので、次の回にもう一度選ばれる）。

| 結果 | 書くもの |
| --- | --- |
| 成功・同じ ID | `lat`・`lng`・`location_fetched_at = now`・`location_checked_at = now`・`place_id_status = NULL` |
| 成功・別の ID | 上に加えて `place_id = 新しい ID`。ただし、ほかの店の `place_id` か `sheet_place_id` が同じ ID のときは place_id を変えず `place_id_status = 'conflict'`（同じ文の `CASE` で判定。FR-031） |
| `not_found` | `location_checked_at = now`・`place_id_status = 'not_found'`。座標は変えない（30 日で消える） |
| `timeout`・`other`・`invalid`、成功でも座標の無い答え | `location_checked_at = now` だけ（1日後にやり直す。座標と取得日時を片方だけ書かない。FR-005） |
| `quota` | その店とその後の店は書かずに、この回を終える（次の回にやり直す） |
| `denied` | 同上。ログに「キーが拒まれた」 |

- `sheet_place_id` は変えない（テーブルで Nao が選んだ ID。research.md S-05）。
- どの文も「選んだときの place_id のままの店」だけに当たる（`WHERE id = ? AND place_id = ?`）。選んだ後に店の確認のテーブルの取り込みが place_id を選び直していたら、何も書かない（前の店の座標を残さない）。

## ログ（1回に1行。FR-035、architecture.md 8 節）

```json
{"type":"scheduled","job":"location-refresh","keyMissing":false,"cleared":0,"due":10,"fetched":9,"placeIdReplaced":1,"notFound":1,"conflict":0,"failed":0,"writeFailed":0,"stopped":null,"notFoundIds":[123],"conflictIds":[],"failedIds":[],"writeFailedIds":[],"ms":2400}
```

- `stopped` は `null`・`"quota"`・`"denied"`。
- 出さないもの: 座標・店名・place_id・キー・Google の応答の本文。
- Nao は Workers Logs を見なくてよい。place_id の確認で問題のある店は、`place_id_status` に残り、`pnpm migrate:import <対象> --check` で数と番号を見る（FR-031）。

## 呼び出し口（`app/lib/google-places.ts`。R-08）

```ts
type PlacesResult<T> =
  | { ok: true; value: T }
  | { ok: false; kind: "not_found" | "quota" | "denied" | "invalid" | "timeout" | "other"; status?: number };

getPlace(input: { apiKey: string; placeId: string; fetch?: typeof fetch; timeoutMs?: number })
  : Promise<PlacesResult<{ id: string; location: { latitude: number; longitude: number } | null }>>;

searchText(input: {
  apiKey: string; textQuery: string;
  area: { restrict: { low: LatLng; high: LatLng } } | { bias: { low: LatLng; high: LatLng } };   // locationRestriction か locationBias
  fetch?: typeof fetch; timeoutMs?: number;
})
  : Promise<PlacesResult<{ id: string; googleMapsUri: string | null }[]>>;
```

- 送り先は `https://places.googleapis.com/v1/places/{id}`（GET）と `https://places.googleapis.com/v1/places:searchText`（POST）。キーは `X-Goog-Api-Key`、項目は `X-Goog-FieldMask`（`id,location` と `places.id,places.googleMapsUri`）。`languageCode=ja`。
- 時間切れの既定は 5000ms。やり直さない。
- 結果に、キー・応答の本文・URL を入れない。
- 外の部品を読み込まない（Worker と Node の両方で使う）。
- 受け取った `fetch` は変数に取り出してから呼ぶ（`const doFetch = input.fetch ?? fetch`。`input.fetch(…)` の形は workerd で「Illegal invocation」になる）。
- `searchText` の矩形は place_id の付与の道具が渡す（値は `scripts/migrate/lib/places-match.ts`）。矩形の代わりに範囲を寄せる指定（`locationBias`）も渡せるようにする（候補が無いときのもう1回。research.md S-05）。

## テスト（R-13）

workerd の Vitest で、ローカルの D1 と、差し替えた `now`・`fetch` を使い:

- spec の US3 の受け入れシナリオ1〜8。
- 上限（11 店の対象で 10 店だけ）、並び順、1日に2回問い合わせないこと、`quota` で止まること。
- place_id の置き換えとぶつかり（ほかの店の `place_id` とも `sheet_place_id` とも）、`place_id_status` の値、`sheet_place_id` を変えないこと。
- 1つの店の書き込みが失敗しても、ほかの店の結果が残ること。
- キーが無いとき、ログに値が無いこと。

呼び出し口は、送る URL・ヘッダー・項目、状態コードから結果の種類への対応、時間切れ、差し替えた `fetch` を `this` なしで呼ぶことを確かめる。
