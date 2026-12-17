# Data Model: 西成おぢに相談（F10）

**Spec**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Date**: 2026-12-16

決まり（憲法 II、architecture.md の 14 節）: `$transaction` を使わない（1つの文か `env.DB.batch`）。連鎖削除を使わない（`ON DELETE NO ACTION`）。持ち主の確かめは書く文の条件の中。マイグレーションは `prisma migrate diff` で作る（`migrations/0003_oji_consult.sql`）。要求の中では Prisma のクライアントを使わず、`env.DB` の文を使う。

## 1. テーブル（prisma/schema.prisma に足す）

```prisma
/// おぢへの相談（F10。specs/010-oji-consult の data-model.md）。1相談1行。数える行でもある（S-03）
model OjiConsultation {
  id          Int      @id @default(autoincrement())
  /// 誰の相談か（セッションから。Gemini には渡さない。FR-017b）
  userId      Int      @map("user_id")
  /// シートが相談ごとに1回作る UUID（二重送信の確かめ。data-model の 5）
  requestId   String   @map("request_id")
  /// ja か en
  locale      String
  /// in_progress・recommended・limited・rejected・failed（2 の状態の移り方）
  status      String
  /// 回数に数えるか（1: 数える。上限で断った行は 0。上限で断った行は1人1日1行まで。3.1）
  counted     Boolean
  /// 日本時間の日付 YYYY-MM-DD（回数の「1日」）
  dayJst      String   @map("day_jst")
  /// Gemini を呼んだ回数（1問目・2問目・3問目・おすすめで、多くて4。FR-017）
  geminiCalls Int      @default(0) @map("gemini_calls")
  /// Gemini が数えた入力と出力のトークンの合計（費用の確かめ。S-08）
  inputTokens  Int     @default(0) @map("input_tokens")
  outputTokens Int     @default(0) @map("output_tokens")
  createdAt   DateTime @map("created_at")
  updatedAt   DateTime @map("updated_at")
  user        User     @relation(fields: [userId], references: [id], onDelete: NoAction, onUpdate: NoAction)
  turns       OjiConsultationTurn[]
  recommendations OjiRecommendation[]

  @@unique([userId, requestId], map: "oji_consultations_user_id_request_id_key")
  @@index([userId, dayJst], map: "oji_consultations_user_id_day_jst_idx")
  @@index([dayJst], map: "oji_consultations_day_jst_idx")
  @@map("oji_consultations")
}

/// 相談の中の質問と答えの1組（FR-017a の照らし合わせに使う）
model OjiConsultationTurn {
  id             Int       @id @default(autoincrement())
  consultationId Int       @map("consultation_id")
  /// 何問目か（1〜3）
  turnNo         Int       @map("turn_no")
  /// 1問目だけ: おぢのあいさつ
  greeting       String?
  /// おぢが作った質問
  question       String
  /// サーバーが出した選択肢（Gemini が作り、検査を通ったもの）。JSON の文字列の配列（2〜5個）
  choicesJson    String    @map("choices_json")
  /// 利用者が選んだ選択肢の番号（0 から）。答える前は null
  answerIndex    Int?      @map("answer_index")
  createdAt      DateTime  @map("created_at")
  answeredAt     DateTime? @map("answered_at")
  consultation   OjiConsultation @relation(fields: [consultationId], references: [id], onDelete: NoAction, onUpdate: NoAction)

  @@unique([consultationId, turnNo], map: "oji_consultation_turns_consultation_id_turn_no_key")
  @@map("oji_consultation_turns")
}

/// 相談ですすめた店（1〜3店）
model OjiRecommendation {
  id             Int      @id @default(autoincrement())
  consultationId Int      @map("consultation_id")
  izakayaId      Int      @map("izakaya_id")
  /// 出した順（0 から）
  position       Int
  /// おぢの一言の理由
  reason         String
  createdAt      DateTime @map("created_at")
  consultation   OjiConsultation @relation(fields: [consultationId], references: [id], onDelete: NoAction, onUpdate: NoAction)
  izakaya        Izakaya  @relation(fields: [izakayaId], references: [id], onDelete: NoAction, onUpdate: NoAction)

  @@unique([consultationId, position], map: "oji_recommendations_consultation_id_position_key")
  @@index([izakayaId], map: "oji_recommendations_izakaya_id_idx")
  @@map("oji_recommendations")
}
```

- `User` に `ojiConsultations OjiConsultation[]`、`Izakaya` に `ojiRecommendations OjiRecommendation[]` を足す（Prisma の対の関係。列は増えない）。
- 入れないもの（FR-022）: メール・Google の ID・緯度経度・IP・セッション ID・Cookie。答えは選択肢の番号と、サーバーが出した選択肢の文だけ（利用者が自由に書いた文は無い）。
- 大きさの見込み: 1日最大 500 相談 × 3 やりとり。1年で約 55 万行（D1 の Free の 5 GB に十分収まる。行は数百バイト）。

## 2. 相談の状態の移り方

```text
（始める）
  ├─ 載せている店が0件 ──→ 行を作らない（503 no_izakayas。Gemini を呼ばない。数えない）
  ├─ 上限 ──────────────→ limited（counted = 0。Gemini を呼ばない）
  └─ 上限の中 ──→ in_progress（counted = 1）
                    ├─ Gemini の失敗・時間切れ・検査に合わない ─→ failed
                    ├─ 選択肢の数以上の答え ───────────────→ rejected（Gemini を呼ばない）
                    ├─ 1・2問目の答え → 次の質問 ─────────────→ in_progress のまま（やりとりを1行足す）
                    └─ 3問目の答え → おすすめ ────────────────→ recommended（すすめた店を足す）
```

- 形の違う本文（`invalid`）は相談の状態を変えない（どの相談か分からないことがあるため）。
- `in_progress` 以外の相談には、答えを受けない（409）。シートを閉じた相談は `in_progress` のまま残る。
- 質問はいつも3問（2026-12-16 Nao）。何問目の次に何をするかは問の番号だけで決まり、Gemini に決めさせない（R-02）。
- `geminiCalls` が 4 に達した相談で、さらに呼ぶ必要が出たら（本来は起きない）、失敗にする（T020 で確かめる）。

## 3. 文（`app/lib/oji/consultations.server.ts`）

### 3.1 始める（回数の確かめと作成。S-03）

```sql
INSERT INTO oji_consultations
  (user_id, request_id, locale, status, counted, day_jst, gemini_calls, input_tokens, output_tokens, created_at, updated_at)
SELECT ?1, ?2, ?3,
  CASE WHEN ok THEN 'in_progress' ELSE 'limited' END,
  CASE WHEN ok THEN 1 ELSE 0 END,
  ?4, 0, 0, 0, ?5, ?5
FROM (
  SELECT
    (SELECT COUNT(*) FROM oji_consultations WHERE user_id = ?1 AND day_jst = ?4 AND counted = 1) < 20
    AND (SELECT COUNT(*) FROM oji_consultations WHERE day_jst = ?4 AND counted = 1) < 500 AS ok
)
WHERE NOT EXISTS (SELECT 1 FROM oji_consultations WHERE user_id = ?1 AND request_id = ?2)
  AND (ok OR NOT EXISTS (SELECT 1 FROM oji_consultations WHERE user_id = ?1 AND day_jst = ?4 AND status = 'limited'))
ON CONFLICT (user_id, request_id) DO NOTHING
RETURNING id, status;
```

- この文の前に、載せている店が1つでもあるか（3.7 と同じ条件の `SELECT 1 … LIMIT 1`）を読む。0件なら、この文を流さず 503 `no_izakayas`（spec の Edge Cases。contracts/http.md の 1）。
- 上限の 20 と 500 は定数（`app/lib/oji/limits.ts`）からバインドする（上の文では見やすさのため数字で書いた）。
- `WHERE` の1つ目（同じ `requestId` の行が無い）で、二重送信のときに行を作ろうとしない（`ON CONFLICT` だけだと、AUTOINCREMENT の番号が進むことがある。`ON CONFLICT` は同時に届いた2つのための守りとして残す）。
- `WHERE` の2つ目で、上限で断った行（`limited`）は1人1日1行までにする（上限に当たってから何度押しても行が増えない。列と索引は増やさずにできる）。
- 行が返らなければ、`SELECT id, status FROM oji_consultations WHERE user_id = ?1 AND request_id = ?2` で今の行を読む。有れば二重送信として、その状態を返す（数え直さない。contracts/http.md の 2）。無ければ、その日の `limited` の行がすでにあったので 429。
- `limited` なら Gemini を呼ばずに 429 を返す。`scope` は、その人のその日の数を読み直して、20 以上なら `user`、でなければ `site`。

### 3.2 1問目を記録する

Gemini の答えが検査を通ったら、`env.DB.batch` で次の2つ:

1. `INSERT INTO oji_consultation_turns (consultation_id, turn_no, greeting, question, choices_json, created_at) SELECT ?1, 1, ?2, ?3, ?4, ?5 WHERE EXISTS (SELECT 1 FROM oji_consultations WHERE id = ?1 AND user_id = ?6 AND status = 'in_progress')`
2. `UPDATE oji_consultations SET gemini_calls = gemini_calls + 1, input_tokens = input_tokens + ?, output_tokens = output_tokens + ?, updated_at = ? WHERE id = ? AND user_id = ?`

### 3.3 答えを記録する（FR-017a）

相談の番号は本文の `consultationId`（URL に載せない。contracts/http.md の 3）。

1. 読む: その人の相談（状態を問わない）のやりとりと、相談の状態。

   ```sql
   SELECT t.turn_no, t.question, t.choices_json, t.answer_index, c.locale, c.gemini_calls, c.status
   FROM oji_consultation_turns t JOIN oji_consultations c ON c.id = t.consultation_id
   WHERE c.id = ?1 AND c.user_id = ?2
   ORDER BY t.turn_no;
   ```

   行が無い（その人の相談でない・無い）→ 404。相談が `in_progress` でない（終わった・断った・失敗した）→ 409。最後の行の `turn_no` が本文の `turn` と違う、または答え済み → 409。`choice` が選択肢の数以上 → 3.6 で `rejected` にして 400。

2. 書く（二重送信は2回目の変わった行が 0）:

   ```sql
   UPDATE oji_consultation_turns SET answer_index = ?1, answered_at = ?2
   WHERE consultation_id = ?3 AND turn_no = ?4 AND answer_index IS NULL
     AND EXISTS (SELECT 1 FROM oji_consultations WHERE id = ?3 AND user_id = ?5 AND status = 'in_progress');
   ```

   変わった行が 0 → 409（Gemini を呼ばない）。

### 3.4 次の質問を記録する

3.2 と同じ（`turn_no` は次の番号、`greeting` は null）。

### 3.5 おすすめを記録する

3問目の答えを記録した後、Gemini を呼ぶ前に、店の一覧（3.7）とその人の旅程表（F5 の `ownPlanOptionsStatement`）を1回の `env.DB.batch` で読む。旅程表は応答の `plans` にする。


`env.DB.batch` で、すすめた店を1〜3行 `INSERT … SELECT … WHERE EXISTS (その人の進行中の相談)` と、`UPDATE oji_consultations SET status = 'recommended', gemini_calls = …, … WHERE id = ? AND user_id = ? AND status = 'in_progress'`。店の番号は、検査（R-06）で載っている店に絞ったものだけ。

### 3.6 失敗・断りを記録する

`UPDATE oji_consultations SET status = ?1, gemini_calls = gemini_calls + ?2, input_tokens = …, output_tokens = …, updated_at = ?3 WHERE id = ?4 AND user_id = ?5 AND status = 'in_progress'`（`?1` は `failed` か `rejected`）。

2026-12-17（レビューの M1）から、この文を使うのは `rejected` だけ。`failed` は 3.6a の文で終える（ほかの要求が先に終えていても、使った分を残すため）。

### 3.6a 記録の失敗の後始末（`settleConsultation`）

Gemini を呼んだ後（費用がかかった後）に記録が書けなかったとき（やりとり・すすめた店の記録が 0 行〈ほかの要求が相談を終えた〉、D1 が投げた）と、失敗で終えるとき:

```sql
UPDATE oji_consultations SET status = CASE WHEN status = 'in_progress' THEN 'failed' ELSE status END,
  gemini_calls = gemini_calls + ?1, input_tokens = input_tokens + ?2, output_tokens = output_tokens + ?3, updated_at = ?4
WHERE id = ?5 AND user_id = ?6;
```

- 進行中なら `failed` にし（D1 が投げた後も、後の答えが 409 で止まらない）、終わった相談は状態を変えずに回数とトークンだけを足す。
- 経路は、記録の失敗の後のこの文をできるだけ行い（失敗しても応答の状態の番号は変えない。失敗の名前だけの1行を足す）、相談の行を作る前・答えを記録する前の失敗では呼ばない。
- おすすめのときに載せている店が 0 件なら、Gemini を呼ばずにこの文で `failed` にする（費用をかけない）。

### 3.7 おすすめに渡す店（R-09）

一覧と同じ条件（place_id が付き、非表示でない）の店の番号・店名・紹介文・タグの名前（言語の列）を読む。紹介文は 80 字に切ってから渡す（切るのはアプリで。D1 の文は今の一覧の文と同じ形を使う）。

### 3.8 `batch` の原子性のテスト

- 3.2・3.4・3.5 の `batch` は、途中の文が失敗したら全部が無かったことになる（D1 の `batch` の決まり）。D1 の結合テストで、2つ目の文をわざと失敗させ（例: 制約に反する値）、1つ目のやりとりの行やすすめた店の行が残らないことを確かめる。

## 4. 日本時間の日付（`app/lib/oji/day-jst.ts`）

- `dayJst(now: Date): string` は UTC に 9 時間足した日付の `YYYY-MM-DD`。
- `nextDayStartJst(now: Date): Date` は次の日本時間 0 時（UTC の前日 15 時）。上限の知らせで使う。
- 時計は経路の関数が `new Date()` を1回だけ取り、文と日付に渡す（テストで時刻を固定できるように）。

## 5. 画面の状態（`app/components/oji-sheet.tsx`。保存しない）

```ts
type OjiSheetState =
  | { kind: "closed" }
  | { kind: "login_required" }
  | { kind: "loading"; step: "start" | "answer" }
  | { kind: "question"; consultationId: number; turn: 1 | 2 | 3; greeting: string | null; question: string; choices: string[]; history: { question: string; answer: string }[] }
  | { kind: "recommended"; intro: string; izakayas: { id: number; name: string; reason: string }[]; plans: { id: number; name: string }[] }
  | { kind: "error"; reason: "limited_user" | "limited_site" | "resting" | "no_izakayas" | "timeout" | "failed" | "network"; retryAt?: string };
```

- `requestId` は、シートを開いたときと「もう一度相談する」を押したときに `crypto.randomUUID()` で1回作り、`useRef` に持つ（同じ相談の始め直しの送信では同じ値を使う）。
- 送っている間（`loading`）は、選択肢と「もう一度相談する」を押せなくする。
- 状態ごとの中身は、`oji-sheet.tsx` から export する部品に分ける（Radix の Sheet は portal なので、サーバーの描画の部品のテストでは中身が出ないため）: `OjiQuestionView`・`OjiRecommendedView`・`OjiErrorView`・`OjiLoginRequiredView`。部品のテストはこれらを直接描く。
- 閉じる・画面を移る・言語を切り替えると `closed` に戻す（FR-012）。

## 6. 合成データ（テスト）

- 店は今の合成データ（載せている店 25 店。F8）のまま。足さない。
- E2E の差し替えの Gemini（`gemini-client.e2e.server.ts`）は、決まったあいさつ・質問・選択肢と、載せている店のうち番号の小さい2店をすすめる答えを返す。1問目の選択肢に「失敗する」「遅れる」「形が崩れる」を含め、直前の答えがそれなら、それぞれ 502・時間切れ・検査に合わない答えになるようにして、E2E で知らせを確かめる（差し替えが見るのは `OjiPromptInput` の答えの文だけ）。
- 回数の上限の E2E は、上限の確かめだけに使う E2E 用のユーザーを1人足し、そのユーザーで始める口を 20 回呼んでから始める（ほかの E2E のユーザーと分け、順や並べて流すことで結果が変わらないようにする。入れ方は tasks の T032: 合成の新しい人でログインし、画面の中の `fetch` で別の `requestId` を 20 回送る。差し替えの Gemini なので外に通信しない）。サイト全体の 500 回の上限は、D1 の結合テストだけで確かめる。
