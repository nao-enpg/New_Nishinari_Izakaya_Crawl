# Contract: 写真の部品（F6）

F4 の [specs/004-izakaya/contracts/google.md](../../004-izakaya/contracts/google.md) の続き。変えるところだけを書く（読み込み口・地図・位置情報・設定は F4 のまま）。research.md の R-01・R-04・R-05・R-07。Google の値は保存もキャッシュもしない（FR-007）。

詳細ページは、試作の P2（A1）に決まった（2026-12-12 Nao。plan の S-02）。写真の場所の部品を詳しい版（`gmp-place-details`）に替え、その中に曜日ごとの営業時間を出す。営業時間だけの部品を別に足すこと（A2）はしない。

## 写真の部品（`app/components/place-photo.tsx`）

- 入力は今のまま（`placeId`・`href`・`maps`）に、組の名前（`variant: "card" | "detail"`。省けば `card`）を足す。部品の種類と子の要素は `app/lib/google/place-elements.ts` の組から作る（data-model.md の 1）。
- 部品は `gmp-place-details-compact` と `gmp-place-details` だけを使う。Advanced 版（`gmp-advanced-place-details` など。Pro の SKU）は使わない。読み込み口は今の `v=weekly` のまま（research.md の R-01）。
- **カード**（`card`。居酒屋一覧・マイページのお気に入り・旅程表一覧・旅程表の詳細・マイページの旅程表）:

```html
<gmp-place-details-compact orientation="vertical">
  <gmp-place-details-place-request place="<place_id>"></gmp-place-details-place-request>
  <gmp-place-media></gmp-place-media>
  <gmp-place-open-now-status></gmp-place-open-now-status>
  <gmp-place-attribution></gmp-place-attribution>
</gmp-place-details-compact>
```

- **詳細**（`detail`。居酒屋の詳細。`app/routes/izakaya.tsx` が `variant="detail"` を渡す）:

```html
<gmp-place-details>
  <gmp-place-details-place-request place="<place_id>"></gmp-place-details-place-request>
  <gmp-place-media></gmp-place-media>
  <gmp-place-opening-hours></gmp-place-opening-hours>
  <gmp-place-attribution></gmp-place-attribution>
</gmp-place-details>
```

- F4 の `gmp-place-rating`・`gmp-place-type`・`gmp-place-price` を外す（C-003 の (5)）。詳細には `gmp-place-open-now-status` を入れない（P2。今が営業中かどうかは、営業時間の部品が出すものに任せる）。
- 次のことは、どちらの組も F4 のまま: `gmp-place-name` を入れない・`lightbox-preferred` を付けない・`<a>` で囲まない・上に何も重ねない・枠が画面に入ったときに1回だけ作る・`key={placeId}` で作り直す・効果の依存に `locale` を入れる・サーバーの描画は最小 180px の空の枠（キーと `gmp-` で始まる要素を出さない）・代替の画像に替える条件（設定が無い、`placeId` が null、読み込みの `reject`、要素の `gmp-error`）。
- 代替の画像に替わるときは、枠ごと作り直し、失敗した部品の要素を写真の場所に残さない（枠と代替の画像の `key` を分ける。F6 の実装で、リンクにしない代替の画像〈居酒屋の詳細と、F5 の旅程表のカード〉では、F4・F5 から、`gmp-error` の後も部品の要素が代替の画像の中に残っていたのを見つけて直した。FR-005）。
- 詳細で部品が表示できないときは、写真と営業時間が一緒に代替の画像になる（FR-005 の「写真の部品ごと表示できないとき」。知らせは出さない）。
- 幅は今の詳細の列（最大 672px）のまま（試作で Nao がこの幅で見て選んだ。research.md の R-06）。

## E2E の差し替え（`app/lib/google/maps-loader.e2e.ts`。R-05）

- 偽の要素の名前に `gmp-place-details` と `gmp-place-opening-hours` を足す。偽の `gmp-place-details` は、偽の Compact と同じく、place_id を書いた箱（`data-testid="e2e-place-details"`）を子の後ろに足し、`gmp-load` を出す。子の要素は消さない（E2E が部品の直下の子の名前を読む）。
- 偽の箱の文字は、Compact も詳しい版も、place_id と、部品の直下の子の名前（`gmp-place-` を除いた名前。`gmp-place-details-place-request` は除く）を「・」でつないだものにする（撮影で子の組が見えるように。今の E2E は箱の文字を読んでいない）。
- `window.__e2eGoogle.placeElements` は、**作った UI Kit の部品すべて（Compact と詳しい版。課金の件数）の place_id を、作った順に並べたもの**と決める。一覧などの画面は Compact しか作らず、詳細も部品は1つのままなので、F4・F5 の E2E の数の意味は変わらない。部品の種類の記録を足す:

```ts
{
  // …F4 の項目はそのまま
  placeElementKinds: { tag: "gmp-place-details-compact" | "gmp-place-details"; placeId: string }[]; // 作った順
  loadLocales: string[]; // loadGoogleLibraries に渡された言語（呼んだ順。コードのレビューの L3 で足した）
}
```

- `localStorage` の `e2e.google` の指示は今のまま。`photo-error` では、偽の Compact も偽の詳しい版も `gmp-error` を出す。`fail`（読み込みの `reject`）では、どの画面も代替の画像になる。
- 直す既存の E2E: `e2e/izakaya-detail.spec.ts` の「写真の部品は、画面に入ると作られ…」で、`gmp-place-details-compact` が1つ → `gmp-place-details` が1つで `gmp-place-details-compact` が0。
- E2E で確かめる子の要素: どの画面でも `gmp-place-details-compact > gmp-place-opening-hours` が0（Compact に置けない子を入れていない）。
- E2E の撮影の道具 `e2e/helpers/f4-screens.ts` の `settlePhotos` は、写真の枠（`data-testid="place-photo"`）の中の偽の箱（`e2e-place-photo` か `e2e-place-details`）を数える形に直す。
- Google の3つのホストへの要求が0件であること、目印の値と staging・本番のビルドに入らないことの検査（`scripts/check-build-artifacts.ts`）は、今のまま。

## 試作（`poc/staging` の `/poc/hours`。本線に入れない。R-06。済み）

- `?ids=<店の番号>,…` の店ごとに、staging の D1 から、載せている店だけ（`getIzakayaDetail`）の place_id を読み、P1〜P4 を並べた。`noindex` を付け、place_id をログに出さない。
- 2026-12-12 に Nao が見て、P2 を選んだ。試作の画面の撮影は、コミットにも PR にも載せない。ページは `poc/staging` に残し、本線に入れない。
