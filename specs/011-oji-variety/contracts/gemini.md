# Contract: Gemini への要求と答え（F11 で変えるところ）

**Spec**: [../spec.md](../spec.md) | **Plan**: [../plan.md](../plan.md) | 元の約束: `specs/010-oji-consult/contracts/gemini.md`（ここに書かないところはそのまま） | 確かめた日: 2026-12-17（research.md R-01）

## 1. 呼び方

- 変えない（`fetch` で REST の `generateContent`、ヘッダー2つ、打ち切り 8 秒、1つの要求で1回）。
- `generationConfig` を変える:
  - `thinkingConfig.thinkingLevel`: `"minimal"` → `"low"`（全部の呼び出し。FR-007）。
  - `maxOutputTokens`: 質問（`first`・`next`）512 → 2,048、おすすめ（`recommend`）768 → 3,072（考えた分を含むため。research.md S-06）。
- `finishReason` が `STOP` でない答え（`MAX_TOKENS` など）は、F10 のとおり失敗。

## 2. 要求の材料（`OjiPromptInput`。ユーザーの値を持てない型のまま）

```ts
type OjiPromptInput = {
  locale: "ja" | "en";
  step: "first" | "next" | "recommend";
  questionNo?: 1 | 2 | 3;
  turns: { question: string; choices: string[]; answer: string; omakase: boolean }[]; // omakase: おまかせを選んだ答え
  izakayas?: { id: number; name: string; description: string; tags: string[] }[];   // recommend のときだけ。並びは混ぜたもの（R-07）

  // ここから F11 で足すもの（どれもサーバーが選んだ名前と文で、ユーザーの値を含まない）
  /** recommend の種類。normal: 3問の後、pick: きまぐれ（1店）、others: ほかの店も（0〜3店） */
  mode?: "normal" | "pick" | "others";
  /** 時の情報（その要求を受けた時の日本時間） */
  time: { day: "平日" | "土曜" | "日曜祝日"; band: "朝" | "昼" | "夕方" | "夜" | "深夜"; season: "春" | "夏" | "秋" | "冬" };
  /** 口調のつまみ（名前と値） */
  knobs: Record<string, string>;
  /** first と next のとき: この問の題材の名前と、関わるタグの名前 */
  topic?: { name: string; tags: string[] };
  /** first と next のとき: Gemini に作らせる選択肢の数（おまかせを除く） */
  choiceCount?: number;
  /** first のとき: 近況のお題 */
  greetingTopic?: string;
  /** first のとき: 同じ人の前回の相談で聞いた質問の文（0〜3） */
  previousQuestions?: string[];
  /** next と recommend（mode が normal）のとき: 直前の答えへの反応の一言を作らせる */
  wantReaction?: boolean;
};
```

- `variety_json` を読めなかった相談（F10 の相談）では、`knobs` は空、`topic`・`choiceCount`・`greetingTopic` は無しで、F10 と同じ要求になる。
- テストで確かめること（F10 の R-04 に足す）: `buildGeminiRequest` の出力に、口調の見本の質問（「何人で、呑むのカナ」「お腹は、どれくらい」）が入らない（SC-002）。前回の質問は資料の欄の中だけに入る。ユーザーの番号・相談の番号・日付・時刻が入らない。

## 3. 要求の文の組み立て（`app/lib/oji/prompt.server.ts`）

システムの指示（どの段でも同じ）は F10 のまま、次を足す・変える。

- 口調の章は `oji-voice.md` の 1〜6 章（6 は「近況のお題」の一覧。見本の章 5 からは質問と選択肢の見本を外す。FR-001）。
- 決まりに足す: 「選択肢は、この回の題材に沿って作る。題材の関わるタグに合う言葉を使ってよい」「直前の答えへの反応は、60 字まで、答えを否定しない・からかわない・お酒を無理にすすめない」「紹介文が無い店も、タグで判断してよい。紹介文が無いことだけで選びにくくしない」「この相談の口調のつまみは、この回にしてほしいことに書く値に従う」。

資料の欄（印で囲む。中の値は F10 の `escapeData` を通す）に足す:

```text
<<<資料>>>
前回の相談で聞いたこと（今回は違うことから聞く）:        ← first で previousQuestions があるときだけ
- <前回の質問の文>
これまでのやりとり:
1問目の質問: …
1問目の選択肢: …／…
1問目の答え: おぢにおまかせ（この題材は条件にしない）   ← omakase のとき
…
店の一覧（番号｜店名｜紹介｜タグ）:                      ← recommend のときだけ。並びは混ぜたもの
- 番号 12｜店名 …｜紹介 （紹介文なし。タグで判断してよい）｜タグ …
<<<資料ここまで>>>
```

この回にしてほしいこと（資料の欄の後）に足す:

- 時の情報: 「今は 平日・朝・冬（日本時間）。時の情報に合う聞き方にしてよい」。
- つまみ: 「この相談の口調: 絵文字の量=少し、照れ隠しの一言=なし、一人称=ボク」。
- `first`: 「近況のお題: <お題>」「1問目の題材: <題材>（関わるタグ: …）」「選択肢は <n> 個」。
- `next`: 「<n>問目の題材: <題材>（関わるタグ: …）」「選択肢は <n> 個」「直前の答えへの反応の一言（reaction）も書く」。
- `recommend`（`normal`）: F10 の文に「3問目の答えへの反応の一言（reaction）も書く」「おまかせの答えは条件にしない」。
- `recommend`（`pick`）: 「質問をせずに、時の情報に合いそうな店を、店の一覧から1店だけ、おぢのおまかせで選ぶ。前置きと理由を書く」。
- `recommend`（`others`）: 「すでにすすめた店は一覧から除いてある。3問の答えに合う店を0〜3店選ぶ。合う店が無ければ picks を空にし、前置きでそう伝える」（きまぐれの相談では `pick` の文で1店）。

## 4. 答えの形（スキーマと検査）

- `first`: F10 のまま（`greeting`・`question`・`choices`）。`choices` の `minItems`・`maxItems` を、その問の `choiceCount` にする。
- `next`: F10 の形に `reaction`（文字列、`required`）を足す。`choices` は `first` と同じ。
- `recommend`（`normal`）: F10 の形に `reaction`（文字列、`required`）を足す。
- `recommend`（`pick`）: F10 の形で `picks` の `minItems`・`maxItems` を 1。
- `recommend`（`others`）: F10 の形で `picks` の `minItems` を 0、`maxItems` を 3（きまぐれの相談の `others` は `pick` の形）。

アプリの検査（zod。`app/lib/oji/output.server.ts`）に足す:

| 項目 | 決まり |
| --- | --- |
| 選択肢の数 | 決まりは1つ: スキーマで `choiceCount` ちょうどを求め（上の `minItems`・`maxItems`）、アプリの検査は Gemini の分が 2〜5 個なら通す（スキーマを外れて数が違っても、相談を止めない。ずれた数は記録に残る）。おまかせの問は `choiceCount` が 2〜4 なので、サーバーが1つ足した合計は 3〜5 個。Gemini の分が5個で返り合計が6個になるときは、Gemini の選択肢の後ろを切って合計5個にする |
| おまかせの文 | Gemini の選択肢に、辞書のおまかせの文と同じものがあれば、答え全体を失敗にする（重なり。research.md R-06） |
| 反応 | 1〜60 字、F10 の禁じたものを含まない。合わない・無い・文字列でないときは `null` にして、ほかの項目の検査を続ける（FR-010） |
| おすすめの店（`others`） | 0〜3 店。除いた店・載っていない店の番号は捨てる。Gemini が 0 店を返したら `none`、店を返したのに全部捨てたら失敗 |
| おすすめの店（`pick`） | 1 店。載っていない店なら失敗 |

- 検査は `strictObject` のまま。`reaction` は形の検査で `unknown` として受け、別に確かめる。

## 5. 差し替え（E2E のビルドだけ）

- 目印と別名は F10 のまま。差し替えの答えを data-model.md の 6 のとおり足す。差し替えが見るのは `OjiPromptInput` の `step`・`mode`・`questionNo`・答えの文・`izakayas` の番号だけ。
