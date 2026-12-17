# Data Model: 西成おぢの質問と答えに変化を持たせる（F11）

**Spec**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Date**: 2026-12-17

F10 の data-model（`specs/010-oji-consult/data-model.md`）の決まりをそのまま守る: `$transaction` を使わない（1つの文か `env.DB.batch`）、連鎖削除を使わない、持ち主の確かめは書く文の条件の中、マイグレーションは `prisma migrate diff` で作る（ただし 0004 は、diff がテーブルの作り直しを出したため、`ADD COLUMN` の5つを手で書き、`check-migrations.ts` で schema.prisma との一致を確かめた。tasks.md T010 の記録）、要求の中では `env.DB` の文を使う。

## 1. 足す列（prisma/schema.prisma。マイグレーション `migrations/0004_oji_variety.sql`。足すだけ）

```prisma
model OjiConsultation {
  // …F10 の列はそのまま…
  /// normal（ふつうの相談）か pick（おぢのきまぐれ）。きまぐれの口が 1 問目の後に pick に変える（3.3）
  kind         String  @default("normal")
  /// 相談の始めに選んだ値の名前（2 の形の JSON）。F10 の相談の行は NULL
  varietyJson  String? @map("variety_json")
  /// 「ほかの店も」を使った回数（0〜2）。回の持ち分の文に使う（3.4）
  othersCount  Int     @default(0) @map("others_count")
}

model OjiConsultationTurn {
  // …F10 の列はそのまま…
  /// その問の答えへのおぢの反応の一言（検査を通ったものだけ。捨てたとき・まだ答えていないとき・F10 の行は NULL）
  reaction     String?
}

model OjiRecommendation {
  // …F10 の列はそのまま…
  /// 何回目のおすすめか（0: 最初のおすすめ・きまぐれ、1・2: 「ほかの店も」）
  round        Int     @default(0)
}
```

- 足す SQL は `ALTER TABLE … ADD COLUMN` の5つ（既定値つき、または NULL 可）。F10 の行はそのまま読める（`kind = 'normal'`・`others_count = 0`・`round = 0`・NULL）。
- `oji_recommendations` の一意の索引 `(consultation_id, position)` はそのまま。`position` は相談の中で通しの番号にする（最初が 0〜2、「ほかの店も」の店はその続き）。
- 索引は足さない（research.md R-08）。
- `kind` と `round` の値は、アプリの型（`"normal" | "pick"`、`0 | 1 | 2`）と書く文の条件で守る（D1 の CHECK は付けない。F10 の `status` と同じ）。

## 2. `variety_json` の形（`app/lib/oji/variety.ts`）

```ts
type OjiVariety = {
  /** 3問の題材の名前（oji-topics.md の「題材」の列の値。重ならない） */
  topics: [string, string, string];
  /** 各問で Gemini に作らせる選択肢の数（おまかせを除く。2〜5。おまかせの問は、足した後も 5 個までになるよう 2〜4） */
  choiceCounts: [number, number, number];
  /** 各問におまかせの選択肢を足すか */
  omakase: [boolean, boolean, boolean];
  /** 口調のつまみの名前と選んだ値（oji-voice.md の「1. つまみ」の名前と値。揺らすつまみだけ） */
  knobs: Record<string, string>;
  /** 近況のお題（oji-voice.md の「6. 近況のお題」の項目） */
  greetingTopic: string;
  /** 相談を始めたときの時の情報（言葉だけ。日付と時刻は入れない） */
  time: { day: "平日" | "土曜" | "日曜祝日"; band: "朝" | "昼" | "夕方" | "夜" | "深夜"; season: "春" | "夏" | "秋" | "冬" };
};
```

- `time` は、相談を始めたときの値を記録として残すもの（題材の重みに使った値）。各要求の Gemini への要求には、その要求を受けた時の日本時間で計算し直した時の情報を入れる（spec の Edge Cases「その要求を受けた時の日本時間で決める」）。
- 読むときは zod で形を確かめる。形が合わない（文書から題材を消した後の古い相談など）ときは、その相談の要求をつまみ・題材なしで作る（F10 の要求と同じ形）。
- おまかせを選んだかどうかは、`variety_json` でなく、記録した答えの文が辞書のおまかせの文（相談の言語）と同じかで決める（`variety_json` が読めなくても、おまかせを本当の答えとして Gemini に渡さないため。独立したレビューの L7）。

## 3. 文（`app/lib/oji/consultations.server.ts`）

### 3.1 相談を始める（F10 の 3.1 を変える）

- `startConsultation` の `INSERT … SELECT` に `variety_json` を足す（回数の確かめの文はそのまま）。選んだ値は、行を作る前に経路の関数が `planVariety` で作る（前回の1問目の題材を除くため、先に 3.2 を読む）。
- 二重送信（同じ `requestId`）の応答は F10 のまま。記録の `variety_json` は1回目のもの。

### 3.2 前回の相談の質問を読む（新しい。FR-006。research.md R-08）

- 始める口が、回数の文より前に、同じ人の最新の「1問目のある」相談の質問の文（1〜3問目）と `variety_json` を1つの文で読む（今の相談の行はまだ無いので、今の相談は入らない。同じ `requestId` の二重送信のときは、読んだ値を使わない）。
- 返すもの: `{ questions: string[]; firstTopic: string | null }`。無ければ `{ questions: [], firstTopic: null }`。

### 3.3 きまぐれを始める（新しい。FR-019。research.md R-10）

```sql
UPDATE oji_consultations SET kind = 'pick', updated_at = ?3
WHERE id = ?1 AND user_id = ?2 AND status = 'in_progress' AND kind = 'normal'
  AND EXISTS (SELECT 1 FROM oji_consultation_turns WHERE consultation_id = ?1 AND turn_no = 1 AND answer_index IS NULL)
  AND NOT EXISTS (SELECT 1 FROM oji_consultation_turns WHERE consultation_id = ?1 AND turn_no = 2)
```

- 変わった行が1なら持ち分。0 なら、相談を読み直して 404（無い・ほかの人）か 409（二重送信・答え始めた・終わった）。
- 記録は F10 の `recordRecommendations`（`round = 0`）。1問目の答えは空のまま。
- 1問目に答えた後（`recordAnswer` の文）は、`kind = 'normal'` の相談だけに書けるよう、条件に `kind = 'normal'` を足す（きまぐれと答えが同時に届いたとき、どちらか一方だけが通る）。
- `readConsultationTurns` は相談の `kind` も返す。答える口は、`kind = 'pick'` なら答えの照らし合わせより前に 409 を返す（書き換えた答えで、進行中のきまぐれの相談を `rejected` にしないため）。`endConsultation` の文の条件にも `kind = 'normal'` を足す。独立したレビューの M5（2026-12-17）。
- きまぐれの持ち分を取った後に Worker が止まると、その相談は `kind = 'pick'`・`in_progress` のまま残る。数えた1回は戻らないが、ほかの相談には影響しないので、そのままにする（F10 の途中で止まった相談と同じ扱い）。

### 3.4 ほかの店もの回を持ち分にする（新しい。FR-020。research.md R-11）

```sql
UPDATE oji_consultations SET others_count = others_count + 1, updated_at = ?4
WHERE id = ?1 AND user_id = ?2 AND status = 'recommended' AND others_count = ?3 - 1
```

- `?3` は本文の `round`（1・2）。変わった行が1なら持ち分。0 なら 404 か 409。
- この前に、相談・やりとり・すすめた店を1回の `batch` で読む（`readOthersSources`: 相談の `user_id`・`status`・`kind`・`locale`・`variety_json`・`others_count`、やりとり、すすめた店の番号、載せている店とタグ。旅程表は読まない。応答に使わないため）。
- 確かめの順: 読んだ相談が無い・ほかの人 → 404、`status` が `recommended` でない・`others_count` が `round - 1` でない → 409、残りの店が 0 → 200 `exhausted`（回を使わない）、それから上の文で持ち分を取る（独立したレビューの M4）。
- 1回目の Gemini を待っている間に2回目が届くと（別のタブ・ブラウザの時間切れの後の送り直し）、2回目も持ち分を取れる。2回目が読んだ「すすめた店」には1回目の店がまだ無いので、同じ店を選ぶことがある。これは 3.5 の書き方で守る（同じ店は記録せず、応答にも出さない）。

### 3.5 ほかの店もを記録する（新しい）

- `batch()` の1回で、店ごとに1つの文ですすめた店の行を足し、相談の Gemini の回数とトークンを足す。
  - 店の行: `INSERT INTO oji_recommendations (consultation_id, izakaya_id, round, position, reason, …) SELECT ?1, ?2, ?3, (SELECT COALESCE(MAX(position), -1) + 1 FROM oji_recommendations WHERE consultation_id = ?1), ?4, … WHERE EXISTS (SELECT 1 FROM oji_consultations WHERE id = ?1 AND user_id = ?5 AND status = 'recommended') AND NOT EXISTS (SELECT 1 FROM oji_recommendations WHERE consultation_id = ?1 AND izakaya_id = ?2) RETURNING izakaya_id, position`。`position` は文の中で決めるので、2つの回が重なっても一意の索引に当たらない。同じ店は2度記録しない。
  - 回数とトークン: 条件は `id = ?` と `user_id = ?` だけ（`others_count` を条件にしない。重なった回の分も必ず残す）。
- 応答の店は、`RETURNING` で返った（本当に記録した）店だけ。記録した店が 0 なら `none` として返す（Gemini が店を返したのに、重なった回がすべて先に記録していたとき）。
- `none`（0 店）のときは、行を足さずに回数とトークンだけを足す。
- 失敗（Gemini の失敗・時間切れ・休み・検査に合わない）のときも、回数とトークンだけを足す。状態は `recommended` のまま（F10 の `settleConsultation` は使わない）。
- 2つの回が重なる場合の結合テストを書く（独立したレビューの H1。2026-12-17）。

### 3.6 次の質問を記録する（F10 の `recordTurn` を変える）

- 答えた問の行の `reaction` を書く `UPDATE` を、同じ `batch()` に足す（検査を通ったときだけ。捨てたら書かない）。文: `UPDATE oji_consultation_turns SET reaction = ?3 WHERE consultation_id = ?1 AND turn_no = ?2 AND EXISTS (SELECT 1 FROM oji_consultations WHERE id = ?1 AND user_id = ?4 AND status = 'in_progress')`。

### 3.7 おすすめを記録する（F10 の `recordRecommendations` を変える）

- 3問目の行の `reaction` を書く `UPDATE`（3.6 と同じ文で `turn_no = 3`）を、同じ `batch()` の、状態を変える文より前に足す（状態がまだ `in_progress` の間に書くため）。
- `round` を引数に足す（最初とおまかせは 0）。

## 4. 時の情報（`app/lib/oji/time-of-day.ts`。純粋な関数）

- `timeOfDayJst(now: Date): OjiVariety["time"]`。日本時間で、曜日（祝日は `isJapaneseHoliday` で決める）・時間帯・季節を返す（research.md R-04）。
- `isJapaneseHoliday(date: { y: number; m: number; d: number }): boolean`: 日付の決まった祝日、第n月曜の祝日、春分の日・秋分の日（計算式。1980〜2099 年で正しい式）、振替休日（祝日が日曜なら、次の祝日でない日）、国民の休日（前後が祝日の平日）。2026〜2028 年の祝日の一覧（内閣府の公表の値）でテストする。

## 5. 画面の状態（`app/components/oji-sheet.tsx`。保存しない）

F10 の `OjiSheetState` を次のように変える。

```ts
type OjiSheetState =
  | { kind: "closed" }
  | { kind: "login_required" }
  | { kind: "loading"; step: "start" | "answer" | "pick"; phrase: string }
  | {
      kind: "question";
      consultationId: number;
      turn: 1 | 2 | 3;
      greeting: string | null;
      /** 直前の答えへのおぢの反応（1問目と、捨てたときは null） */
      reaction: string | null;
      question: string;
      choices: string[];
      history: { question: string; answer: string }[];
    }
  | {
      kind: "recommended";
      consultationId: number;
      /** 3問目の答えへの反応（きまぐれと、捨てたときは null） */
      reaction: string | null;
      /** 最初のおすすめと「ほかの店も」の結果を、出た順に */
      rounds: OjiRecommendRound[];
      plans: { id: number; name: string | null }[];
      /** 「ほかの店も」をあと何回押せるか（0〜2） */
      othersLeft: number;
      /** 「ほかの店も」を送っている間 */
      othersLoading: boolean;
      /** 「ほかの店も」の失敗（前のおすすめは残す） */
      othersError: ErrorReason | null;
    }
  | { kind: "error"; reason: ErrorReason; retryAt?: string };

type OjiRecommendRound =
  | { kind: "recommended"; intro: string; izakayas: { id: number; name: string; reason: string }[] }
  | { kind: "none"; intro: string }
  | { kind: "exhausted" };
```

- `phrase` は `loading` に入るときに、辞書の `oji.sheet.thinkingPhrases` から選ぶ（research.md R-14）。
- 「ほかの店も」を送っている間と、2回使った後は、そのボタンを出さないか押せなくする。「ほかの店も」の待つ間の一言は、ボタンの下に `role="status"` で出す。

## 6. 合成データ（テスト）

- 店は今の合成データ（載せている店 25 店）のまま。
- E2E のビルドでは、相談の始めに選ぶもの（`planVariety`）も差し替える（`variety.e2e.server.ts`。本物の乱数を使わない）。決まった組: 1問目は選択肢5個・おまかせ無し、2問目は3個・おまかせ有り、3問目は4個・おまかせ無し。題材・つまみ・お題は固定の名前。F10 の E2E が当てにしている1問目の試しの答え（「失敗する」「遅れる」「形が崩れる」）が乱数で消えないようにする（独立したレビューの H2）。本番と staging のビルドに差し替えが入らないことは、F10 と同じビルドの検査で確かめる。
- E2E の差し替えの Gemini（`gemini-client.e2e.server.ts`）は、要求の `choiceCount` の数の選択肢を返し、試しの答えを先頭に置く。足すもの: `next` と `recommend` の答えに反応の一言、`mode: "pick"` に、要求で渡された店のうち番号の最も小さい店（すすめた店を除いた後の一覧から選ぶので、きまぐれの後の「ほかの店も」でも新しい店になる）、`mode: "others"` に「まだすすめていない店のうち番号の小さい2店」。直前の答えが「反応を崩す」なら、反応だけ検査に合わない答え（URL を含む）を返す。3問目の選択肢は「反応を崩す」「ほかは無し」（英語 "No others"）を先頭に置き、3問目の答えが「ほかは無し」なら `others` は 0 店（`none`）を返す（回の番号は材料に無いため、答えを目印にする。2026-12-17）。
- 単体テストの乱数は種から決まる列（research.md R-02）。時刻は固定の `Date`（平日の朝・土曜の昼・祝日・深夜・季節の境目）。
