// 西成おぢの質問と答えに変化を持たせる（specs/011-oji-variety の spec.md の US1、FR-002〜FR-005、data-model.md の 6、
// contracts/http.md の 1・2、tasks.md T024）。
// - 合成データ（pnpm db:reset の後）と、E2E のビルドの差し替え（外に通信しない）だけを使う
//   - 相談の始めに選ぶもの: app/lib/oji/variety.e2e.server.ts の決まった組（題材は oji-topics.md の先頭から3つ。1問目は選択肢5個・
//     おまかせ無し、2問目は3個・おまかせ有り、3問目は4個・おまかせ無し）
//   - Gemini: app/lib/oji/gemini-client.e2e.server.ts（題材を渡されたら、質問の文に題材の名前を入れる。選択肢は渡された数）
// - 相談するテストは、どれもテストごとに新しい人（uniqueGoogleSub）でログインする（e2e/helpers/oji.ts）
// - 題材の名前は app/lib/oji/oji-topics.md の「題材」の列の値（記録に残る名前。文書の先頭の3つが変わったら、ここを合わせる）
import type { Locator } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET } from "../scripts/seed/synthetic.ts";
import { expect, test, type Locale } from "./fixtures";
import {
  chooseOjiAnswer,
  expectOjiQuestion,
  loginAsNewPerson,
  OJI_STUB,
  OJI_TEXTS,
  ojiChoiceButtons,
  ojiQuestionText,
  openOjiSheet,
  readOjiRecommendations,
} from "./helpers/oji";

const nameOf = (id: number): string => SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === id)!.name;

/** E2E の決まった組の3問の題材（oji-topics.md の先頭から3つ） */
const TOPICS = ["エリア", "呑み方", "呑む時間"] as const;

/** 差し替えの Gemini の、題材を入れた質問の文（gemini-client.e2e.server.ts の topicQuestion と同じ） */
const TOPIC_QUESTION: Record<Locale, (topic: string) => string> = {
  ja: (topic) => `${topic}は、どうするカナ？🤔`,
  en: (topic) => `What about ${topic}? 🤔`,
};

/** 辞書のおまかせの文（oji.omakaseChoice。2026-12-17 Nao 承認） */
const OMAKASE: Record<Locale, string> = { ja: "おぢにおまかせ", en: "Up to Oji" };

/** 決まった組の各問の選択肢の数（2問目はおまかせを足した数） */
const CHOICE_COUNTS = [5, 4, 4] as const;

/** 選択肢のボタンの文（画面の並び） */
async function choiceTexts(sheet: Locator): Promise<string[]> {
  return (await ojiChoiceButtons(sheet).allInnerTexts()).map((text) => text.trim());
}

test.describe("相談するたびに、題材に応じた質問と選択肢が出る（US1、FR-002〜FR-005）", () => {
  for (const locale of ["ja", "en"] as const) {
    test(`${locale}: 3問の質問が、相談の始めに選んだ題材の順に出る。選択肢の数は問ごとに決めた数で、おまかせの問は最後がおまかせ`, async ({ page }, testInfo) => {
      await loginAsNewPerson(page, testInfo, locale);
      const sheet = await openOjiSheet(page, locale);

      // 1問目: 1つ目の題材、選択肢5個、おまかせ無し
      expect(await ojiQuestionText(sheet)).toBe(TOPIC_QUESTION[locale](TOPICS[0]));
      await expect(ojiChoiceButtons(sheet)).toHaveCount(CHOICE_COUNTS[0]);
      expect(await choiceTexts(sheet)).not.toContain(OMAKASE[locale]);

      // 2問目: 2つ目の題材、選択肢はおまかせを足して4個、最後がおまかせ
      await chooseOjiAnswer(sheet, OJI_STUB[locale].choices[0][0]!);
      await expectOjiQuestion(sheet, 2);
      expect(await ojiQuestionText(sheet)).toBe(TOPIC_QUESTION[locale](TOPICS[1]));
      await expect(ojiChoiceButtons(sheet)).toHaveCount(CHOICE_COUNTS[1]);
      const second = await choiceTexts(sheet);
      expect(second.at(-1)).toBe(OMAKASE[locale]);
      expect(second.filter((text) => text === OMAKASE[locale])).toHaveLength(1);

      // おまかせを選んでも、相談は続く。3問目: 3つ目の題材、選択肢4個、おまかせ無し
      await chooseOjiAnswer(sheet, OMAKASE[locale]);
      await expectOjiQuestion(sheet, 3);
      expect(await ojiQuestionText(sheet)).toBe(TOPIC_QUESTION[locale](TOPICS[2]));
      await expect(ojiChoiceButtons(sheet)).toHaveCount(CHOICE_COUNTS[2]);
      expect(await choiceTexts(sheet)).not.toContain(OMAKASE[locale]);
      // 前の答え（おまかせ）は上に残る
      await expect(sheet.getByRole("listitem").filter({ hasText: OMAKASE[locale] })).toHaveCount(1);

      await chooseOjiAnswer(sheet, OJI_STUB[locale].choices[2][0]!);
      await expect(sheet.getByRole("heading", { name: OJI_TEXTS[locale].recommended, exact: true })).toBeVisible();
      expect(await readOjiRecommendations(sheet)).toEqual([
        { name: nameOf(1), reason: OJI_STUB[locale].reasons[0] },
        { name: nameOf(2), reason: OJI_STUB[locale].reasons[1] },
      ]);
    });
  }
});
