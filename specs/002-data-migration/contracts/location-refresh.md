# Contract: 座標の定期の更新（Cron）と Google の店の情報の呼び出し口

根拠は spec の US3・FR-028〜FR-037、research.md の S-06・R-08〜R-12。

## 動く場所と時刻

| 環境 | Cron | キー（Workers の secret `PLACES_SERVER_KEY`） |
| --- | --- | --- |
| 最上位（手元）・e2e | 置かない（テストと `/cdn-cgi/handler/scheduled` から呼べる） | 手元は `.dev.vars`（無くてよい） |
| staging | `23 * * * *`（毎時 23 分。UTC） | T24 で Nao が入れる |
| production | `23 * * * *` | T26（P7 の前） |

## 1回の処理

`workers/location-refresh.ts` の `refreshLocations({ db, apiKey, now, fetch })`。

1. **消す**: `location_fetched_at` が `now − 30 日` 以前の店の `lat`・`lng`・`location_fetched_at` を NULL にする（キーが無くても行う。FR-029）。
2. キーが無ければ、ここでログを出して終わる（失敗にしない。FR-034）。
3. **選ぶ**: `place_id` があり、（座標が無い、または `location_fetched_at` が `now − 20 日` 以前）で、（`location_checked_at` が無い、または `now − 1 日` 以前）の店を、座標の無い店 → 取得の古い順 → 番号の順に、10 店まで（FR-032）。
4. **問い合わせる**: 店ごとに順に `getPlace(placeId)`（項目 `id,location`）。
5. **書く**: 結果ごとの文を1つの `batch()` で書く（FR-033）。

| 結果 | 書くもの |
| --- | --- |
| 成功・同じ ID | `lat`・`lng`・`location_fetched_at = now`・`location_checked_at = now` |
| 成功・別の ID | 上に加えて `place_id = 新しい ID`。ただし、ほかの店が同じ ID を持つときは place_id を変えず、店の番号をログに出す（FR-031） |
| `not_found` | `location_checked_at = now` だけ。店の番号をログに出す |
| `timeout`・`other`・`invalid` | `location_checked_at = now` だけ（1日後にやり直す） |
| `quota` | その店とその後の店は書かずに、この回を終える（次の回にやり直す） |
| `denied` | 同上。ログに「キーが拒まれた」 |

## ログ（1回に1行。FR-035、architecture.md 8 節）

```json
{"type":"scheduled","job":"location-refresh","keyMissing":false,"cleared":0,"due":10,"fetched":9,"placeIdReplaced":1,"notFound":1,"failed":0,"stopped":null,"notFoundIds":[123],"conflictIds":[],"ms":2400}
```

- `stopped` は `null`・`"quota"`・`"denied"`。
- 出さないもの: 座標・店名・place_id・キー・Google の応答の本文。

## 呼び出し口（`app/lib/google-places.ts`。R-08）

```ts
type PlacesResult<T> =
  | { ok: true; value: T }
  | { ok: false; kind: "not_found" | "quota" | "denied" | "invalid" | "timeout" | "other"; status?: number };

getPlace(input: { apiKey: string; placeId: string; fetch?: typeof fetch; timeoutMs?: number })
  : Promise<PlacesResult<{ id: string; location: { latitude: number; longitude: number } | null }>>;

searchText(input: { apiKey: string; textQuery: string; rectangle: { low: LatLng; high: LatLng }; fetch?: typeof fetch; timeoutMs?: number })
  : Promise<PlacesResult<{ id: string; googleMapsUri: string | null }[]>>;
```

- 送り先は `https://places.googleapis.com/v1/places/{id}`（GET）と `https://places.googleapis.com/v1/places:searchText`（POST）。キーは `X-Goog-Api-Key`、項目は `X-Goog-FieldMask`（`id,location` と `places.id,places.googleMapsUri`）。`languageCode=ja`。
- 時間切れの既定は 5000ms。やり直さない。
- 結果に、キー・応答の本文・URL を入れない。
- 外の部品を読み込まない（Worker と Node の両方で使う）。

## テスト（R-13）

workerd の Vitest で、ローカルの D1 と、差し替えた `now`・`fetch` を使い、spec の US3 の受け入れシナリオ1〜8、上限（11 店の対象で 10 店だけ）、並び順、1日に2回問い合わせないこと、`quota` で止まること、place_id の置き換えとぶつかり、キーが無いとき、ログに値が無いこと。呼び出し口は、送る URL・ヘッダー・項目、状態コードから結果の種類への対応、時間切れを確かめる。
