# Contract: 写真の部品と営業時間の部品（F6）

F4 の [specs/004-izakaya/contracts/google.md](../../004-izakaya/contracts/google.md) の続き。変えるところだけを書く（読み込み口・地図・位置情報・設定は F4 のまま）。research.md の R-01・R-04・R-05・R-07。Google の値は保存もキャッシュもしない（FR-007）。

## 写真の部品（`app/components/place-photo.tsx`）

- 入力は今のまま（`placeId`・`href`・`maps`）に、組の名前（`variant: "card" | "detail"`。省けば `card`）を足す。子の要素は `app/lib/google/place-elements.ts` の組から作る（data-model.md の 1）。
- **カード**（居酒屋一覧・マイページのお気に入り・旅程表一覧・旅程表の詳細・マイページの旅程表）:

```html
<gmp-place-details-compact orientation="vertical">
  <gmp-place-details-place-request place="<place_id>"></gmp-place-details-place-request>
  <gmp-place-media></gmp-place-media>
  <gmp-place-open-now-status></gmp-place-open-now-status>
  <gmp-place-attribution></gmp-place-attribution>
</gmp-place-details-compact>
```

- F4 の `gmp-place-rating`・`gmp-place-type`・`gmp-place-price` を外す（C-003 の (5)）。`gmp-place-name` を入れない・`lightbox-preferred` を付けない・`<a>` で囲まない・上に何も重ねない・画面に入ったときに作る・代替の画像に替える条件（設定が無い、読み込みの `reject`、要素の `gmp-error`）は、F4 のまま。
- **詳細**は、S-02 の決定（試作の後）で、次のどちらかに決める。

### A2（見る前のおすすめ）: 写真は Compact、その下に営業時間の部品

- 写真: カードと同じ要素（P4 を選んだら `gmp-place-open-now-status` を外す）。
- 営業時間の部品（`app/components/place-opening-hours.tsx`）: 写真の下（S-03）の枠が画面に入ったら、`places` を読み込み、次の要素を作って入れる（1つの枠に1回だけ）。

```html
<gmp-place-details>
  <gmp-place-details-place-request place="<place_id>"></gmp-place-details-place-request>
  <gmp-place-opening-hours></gmp-place-opening-hours>
  <!-- P4 なら <gmp-place-open-now-status></gmp-place-open-now-status> も -->
</gmp-place-details>
```

- 設定が無い・`placeId` が無いときは、枠を作らない。読み込みの `reject` と要素の `gmp-error` では、枠を空にして出さない（代替の画像も知らせも出さない。FR-005）。サーバーの描画では、空の枠だけ（高さは試作の結果で決める。読み込んだ後に下の要素が大きく動かないように）。
- 幅の上限（推奨は 250〜400px）は、試作の結果で決める。

### A1: 写真の場所を詳しい版に替える

```html
<gmp-place-details>
  <gmp-place-details-place-request place="<place_id>"></gmp-place-details-place-request>
  <gmp-place-media></gmp-place-media>
  <gmp-place-open-now-status></gmp-place-open-now-status>  <!-- P2 なら外す -->
  <gmp-place-opening-hours></gmp-place-opening-hours>
  <gmp-place-attribution></gmp-place-attribution>
</gmp-place-details>
```

- 代替の画像に替える条件はカードと同じ。

## E2E の差し替え（`app/lib/google/maps-loader.e2e.ts`。R-05）

- 偽の要素の名前に `gmp-place-details` と `gmp-place-opening-hours` を足す。偽の `gmp-place-details` は、偽の Compact と同じく、place_id を書いた箱（`data-testid="e2e-place-details"`）を子の後ろに足し、`gmp-load` を出す。子の要素は消さない（E2E が部品の直下の子の名前を読む）。
- `window.__e2eGoogle` に、作った部品の種類の記録を足す（`placeElements` の意味は変えない。スクロールの前の数と、並べ替えで作り直さないことの確かめが使っている）:

```ts
{
  // …F4 の項目はそのまま
  placeElementKinds: { tag: "gmp-place-details-compact" | "gmp-place-details"; placeId: string }[]; // 作った順
}
```

- `localStorage` の `e2e.google` の指示に `hours-error` を足す（A2 のとき）: 読み込みは通り、偽の `gmp-place-details` だけが `gmp-error` を出す（Compact は `gmp-load`）。`photo-error` は今のまま（偽の Compact も偽の詳しい版も `gmp-error`）。
- Google の3つのホストへの要求が0件であること、目印の値と staging・本番のビルドに入らないことの検査（`scripts/check-build-artifacts.ts`）は、今のまま。

## 試作（`poc/staging` の `/poc/hours`。本線に入れない。R-06）

- `?ids=<店の番号>,…` の店ごとに、staging の D1 から place_id を読み、P1〜P4 を並べる。`?locale=en` で英語。ブラウザ用のキーは今の `MAPS_BROWSER_KEY`。
- 試作の結果（どれを選んだか、見えたもの）は、research.md の R-06 と plan の S-02 に書く（実データの値は書かない）。
