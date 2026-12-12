# Data Model: 営業時間と閉業（F6）

F6 は D1 のテーブル・列・マイグレーションを変えない。サーバーの値（loader の戻り値）も変えない。ブラウザの保存も使わない。ここに書くのは、画面ごとに写真の部品へ入れる子の要素の組（コードの中の決まり）と、扱う Google の値。

詳細ページの形は、試作の P2（A1。写真の場所を詳しい版に替え、営業中かどうかの子を入れない）に決まった（2026-12-12 Nao。plan の S-02、research.md の R-06）。

## 1. 画面ごとの子の要素の組（`app/lib/google/place-elements.ts`。R-04）

```ts
// 子の要素の名前（本物の Places UI Kit の要素の名前のまま）
type PlaceChildTag =
  | "gmp-place-media"
  | "gmp-place-open-now-status"
  | "gmp-place-opening-hours"
  | "gmp-place-attribution";

// 部品の種類
type PlaceElementTag = "gmp-place-details-compact" | "gmp-place-details";

type PlaceElementSpec = {
  tag: PlaceElementTag;
  /** Compact のときだけ "vertical"（今のまま） */
  orientation?: "vertical";
  children: readonly PlaceChildTag[];
};

// 組の名前（写真の部品の variant）
type PlaceVariant = "card" | "detail";

// 部品の種類ごとに置ける子（F6 で使う子だけ。Compact に gmp-place-opening-hours は無い）
const PLACE_CHILDREN_ALLOWED: Record<PlaceElementTag, readonly PlaceChildTag[]>;

// 組の名前から部品の作りを返す（下のテーブル）
function placeElementSpec(variant: PlaceVariant): PlaceElementSpec;
```

| 組の名前 | 使う画面 | 部品 | 子の要素（この順） |
| --- | --- | --- | --- |
| `card` | 居酒屋一覧・マイページのお気に入り・旅程表一覧・旅程表の詳細・マイページの旅程表 | `gmp-place-details-compact`（`orientation="vertical"`） | `gmp-place-media`・`gmp-place-open-now-status`・`gmp-place-attribution` |
| `detail` | 居酒屋の詳細 | `gmp-place-details`（`orientation` を付けない） | `gmp-place-media`・`gmp-place-opening-hours`・`gmp-place-attribution` |

- どの組の子にも、`gmp-place-details-place-request`（`place` に place_id）を先頭に置く（今のまま。place_id は子の `place` 属性にだけ入れる）。並び順は部品が決める（R-01）。
- 入れてはならない子: `gmp-place-name`（F4 の S-03）、`gmp-place-rating`・`gmp-place-type`・`gmp-place-price`（C-003 の (5)）、住所・電話・ウェブサイト・口コミ・概要などのほかの子。`detail` には `gmp-place-open-now-status` も入れない（P2）。`gmp-place-media` に `lightbox-preferred` を付けない（F4 の S-04）。
- どの組にも `gmp-place-attribution` を入れる（入れなくても帰属は出るが、組をそろえる。research.md の R-01）。
- 部品の種類ごとに置ける子: `gmp-place-opening-hours` は `gmp-place-details` にだけ置ける（Compact は置けない子を黙って無視する）。単体テストで、どの組の子も、その部品の種類に置けるものだけであることを確かめる。

## 2. Google の値（保存しない）

| 値 | 出すところ | 取り方 |
| --- | --- | --- |
| 曜日ごとの営業時間 | 居酒屋の詳細 | 部品（`gmp-place-opening-hours`）がブラウザの中で取って出す |
| 今が営業中かどうかと、次に閉まる・開く時刻 | 詳細以外の5つの画面のカード。詳細では、営業時間の部品が出すものに任せる | カードは部品（`gmp-place-open-now-status`）。今のまま |
| 営業の状態（臨時休業・閉店） | 部品が出すなら出す | 自前では取らない・出さない（FR-003） |

- どの値も、D1・サーバー・ブラウザの保存（キャッシュを含む）に置かない（FR-007）。サーバーは値を知らない。
- 店を指す鍵は place_id だけ（今のまま。載せている店だけをブラウザに渡す）。
