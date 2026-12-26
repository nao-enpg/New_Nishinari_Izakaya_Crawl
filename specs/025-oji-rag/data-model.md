# Data Model: 西成おぢの RAG 化と「自由に聞く」（F25）

spec: [spec.md](spec.md)、research: [research.md](research.md)

## 1. テーブル（`prisma/schema.prisma` に足す）

```prisma
/// 検索用のベクトル（F25。specs/025-oji-rag の data-model.md の 1）。店ごと・クチコミごとに1行。research.md R-05・S-04
model OjiEmbedding {
  id          Int            @id @default(autoincrement())
  /// shop（店名・紹介・タグから）か review（店名・クチコミの本文から）
  kind        String
  /// どの店の行か（review のときは、そのクチコミの店）
  izakayaId   Int            @map("izakaya_id")
  /// review のときだけ、どのクチコミか（一意。クチコミを消す batch() で先に消す）
  reviewId    Int?           @unique @map("review_id")
  /// 元の文とモデル名と次元から作った SHA-256（16進）。変わったら作り直す
  sourceHash  String         @map("source_hash")
  /// 8 ビットに縮めた 768 個の値（-127〜127）の base64
  vector      String
  /// 縮めたときの倍率（元の値 = 縮めた値 × scale）
  scale       Float
  createdAt   DateTime       @map("created_at")
  izakaya     Izakaya        @relation(fields: [izakayaId], references: [id], onDelete: NoAction, onUpdate: NoAction)
  review      IzakayaReview? @relation(fields: [reviewId], references: [id], onDelete: NoAction, onUpdate: NoAction)

  @@index([izakayaId], map: "oji_embeddings_izakaya_id_idx")
  @@map("oji_embeddings")
}

/// 検索用のベクトルの版（1行だけ。id = 1）。ベクトルを足す・変える・消すたびに version を1つ上げ、Worker のメモリの値を読み直す印にする（R-06）
model OjiEmbeddingState {
  id        Int      @id
  version   Int      @default(0)
  updatedAt DateTime @map("updated_at")

  @@map("oji_embedding_state")
}

/// 自由に聞くの往復（F25。data-model の 1）。利用者の文とおぢの文は相談の間だけ持ち、終わったら NULL にする（FR-024。R-02）
model OjiFreeTurn {
  id             Int             @id @default(autoincrement())
  consultationId Int             @map("consultation_id")
  /// 何往復目か（1〜3）
  turnNo         Int             @map("turn_no")
  /// 利用者が書いた質問（整えた後。相談が終わったら NULL）
  question       String?
  /// おぢの答えの文（Google マップの2回目を使ったときはその文。相談が終わったら NULL）
  reply          String?
  /// Google マップの2回目を使って答えたか
  mapsUsed       Boolean         @default(false) @map("maps_used")
  createdAt      DateTime        @map("created_at")
  consultation   OjiConsultation @relation(fields: [consultationId], references: [id], onDelete: NoAction, onUpdate: NoAction)

  @@unique([consultationId, turnNo], map: "oji_free_turns_consultation_id_turn_no_key")
  @@map("oji_free_turns")
}
```

- `Izakaya`・`IzakayaReview`・`OjiConsultation` に対の関係を足す。参照はどれも `ON DELETE NO ACTION`（連鎖削除を使わない。憲法 II）。
- `oji_embeddings` の行は D1 にある自前のデータ（店名・紹介・タグ・クチコミ）から作ったもので、Google の値は入らない（憲法 IV）。
- 出典（Google マップの `uri`・`title`）は保存しない（FR-019）。

## 2. `oji_consultations` に足す列

| 列 | 型 | 既定 | 中身 |
| --- | --- | --- | --- |
| `maps_calls` | INTEGER NOT NULL | 0 | Google マップの2回目を呼んだ数（S-03 の1日の上限の数え上げと費用の確かめ） |
| `embed_calls` | INTEGER NOT NULL | 0 | 質問の埋め込みを呼んだ数（費用の確かめ） |
| `texts_cleared_at` | DATETIME | NULL | 自由に聞くの文を消した日時（R-02）。NULL なら消していない |

- `kind` に `free` を足す（今は `normal`・`pick`）。`status` に `finished`（自由に聞くの3往復目を答えた）を足す。
- `gemini_calls`・`input_tokens`・`output_tokens` は、自由に聞くでは1回目と2回目の分を足す。
- 3問の相談の行には `maps_calls = 0` のまま（FR-018）。

## 3. 状態の移り方（自由に聞く）

| いま | できごと | 次 |
| --- | --- | --- |
| （無い） | 1回目の送信で、回数の内・休みでない | `in_progress`（1往復目を答える。失敗したら `failed`） |
| （無い） | 1回目の送信で、上限 | `limited`（今と同じ。数えない行） |
| `in_progress` | 2・3回目の送信 | 3回目を答えたら `finished` と文を消す。2回目なら `in_progress` のまま |
| `in_progress` | 2・3回目の Gemini の失敗 | `in_progress` のまま（もう一度送れる。往復の番号は進めない） |
| どれでも | 同じ人が新しい相談を始めた・最後の往復から1時間（定期処理） | 状態はそのまま、`texts_cleared_at` を入れて文を消す |

- 1回目の Gemini が失敗したときは、今の3問の1問目の失敗と同じく `failed`（回数は戻さない。今の決まり）。

## 4. 主な文

- **1日の Google マップの数**: `SELECT COALESCE(SUM(maps_calls), 0) FROM oji_consultations WHERE day_jst = ?1`（S-03 の 150 と比べる。2回目を呼ぶ前に1回読む）。
- **文を消す（新しい相談のとき）**: `UPDATE oji_free_turns SET question = NULL, reply = NULL WHERE consultation_id IN (SELECT id FROM oji_consultations WHERE user_id = ?1 AND kind = 'free' AND texts_cleared_at IS NULL)` → `UPDATE oji_recommendations SET reason = '' WHERE consultation_id IN (同じ)` → `UPDATE oji_consultations SET texts_cleared_at = ?2 WHERE user_id = ?1 AND kind = 'free' AND texts_cleared_at IS NULL`。新しい相談の行を作る文と同じ `batch()` に入れる（最後の文で条件の行が変わるので、この順）。
- **文を消す（定期処理）**: 同じ3文の条件を `updated_at < ?（1時間前）` にしたもの。
- **クチコミを消す（本人）**: `DELETE FROM oji_embeddings WHERE review_id = ?1 AND EXISTS (SELECT 1 FROM izakaya_reviews WHERE id = ?1 AND user_id = ?2)` → 版を上げる文（消す行が無くても上げてよい。読み直しが1回増えるだけ） → 今の `DELETE FROM izakaya_reviews WHERE id = ?1 AND user_id = ?2 RETURNING id`。1回の `batch()`（途中で失敗すれば全部戻る。テストで確かめる）。
- **版を上げる**: `UPDATE oji_embedding_state SET version = version + 1, updated_at = ?1 WHERE id = 1`。マイグレーションで `id = 1` の行を作る。

## 5. 型（ドメインロジック）

- `FreeQuestion`: 整えた質問の文（1〜200 書記素）。整える関数は文字列か `invalid` を返す。
- `EmbeddingRow`: `{ kind: "shop" | "review"; izakayaId: number; reviewId: number | null; values: Int8Array; scale: number }`。
- `RankedShop`: `{ izakayaId: number; score: number; reviewIds: number[] }`（クチコミは近い順に3件まで）。
- `OjiPromptInput` の店の型に `reviews?: string[]`（本文だけ）を足し、`description` を空のとき持たない形にする。ユーザーの値（名前・ユーザーの番号・日付）を持つ欄は足さない。
- 自由に聞くの要求の材料 `OjiFreePromptInput`: `{ locale; question: string; history: { question: string; reply: string }[]; izakayas: …; time; knobs }`。ユーザー・セッション・要求の型と値は読み込まない（今の R-04 の決まり）。
