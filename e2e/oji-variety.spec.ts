// 西成おぢの質問と答えに変化を持たせる（specs/011-oji-variety の spec.md の US1・US2、FR-002〜FR-005・FR-009〜FR-012、data-model.md の 6、
// contracts/http.md の 1・2、contracts/screens.md、tasks.md T024・T029a）。
// - 合成データ（pnpm db:reset の後）と、E2E のビルドの差し替え（外に通信しない）だけを使う
//   - 相談の始めに選ぶもの: app/lib/oji/variety.e2e.server.ts の決まった組（題材は oji-topics.md の先頭から3つ。1問目は選択肢5個・
//     おまかせ無し、2問目は3個・おまかせ有り、3問目は4個・おまかせ無し）
//   - Gemini: app/lib/oji/gemini-client.e2e.server.ts（題材を渡されたら、質問の文に題材の名前を入れる。選択肢は渡された数。
//     2問目・3問目とおすすめに反応の一言を付け、直前の答えが「反応を崩す」なら反応だけ検査に合わない答えにする〈画面には出ない〉）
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
  ojiQuestionBox,
  ojiQuestionText,
  ojiReaction,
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

test.describe("答えるたびに、おぢがひとこと反応する（US2、FR-009〜FR-012、SC-004）", () => {
  for (const locale of ["ja", "en"] as const) {
    test(`${locale}: 2問目・3問目では質問の上（フォーカスを移す囲みの中）に、おすすめでは前置きの上に、反応の吹き出しが出る。1問目には出ない`, async ({ page }, testInfo) => {
      await loginAsNewPerson(page, testInfo, locale);
      const sheet = await openOjiSheet(page, locale);
      const reaction = OJI_STUB[locale].reaction;

      // 1問目: 反応は無い（まだ答えていない）
      await expect(ojiReaction(sheet)).toHaveCount(0);

      // 2問目: 1問目の答えへの反応が、質問の囲みの中に出て、囲みにフォーカスが移る
      await chooseOjiAnswer(sheet, OJI_STUB[locale].choices[0][0]!);
      await expectOjiQuestion(sheet, 2);
      await expect(ojiQuestionBox(sheet).locator("[data-oji-reaction]")).toHaveText(reaction);
      await expect(ojiReaction(sheet)).toHaveCount(1);
      await expect(ojiQuestionBox(sheet)).toBeFocused();

      // 3問目: 2問目の答えへの反応（前の反応は残らず、1つだけ）
      await chooseOjiAnswer(sheet, OJI_STUB[locale].choices[1][0]!);
      await expectOjiQuestion(sheet, 3);
      await expect(ojiQuestionBox(sheet).locator("[data-oji-reaction]")).toHaveText(reaction);
      await expect(ojiReaction(sheet)).toHaveCount(1);
      await expect(ojiQuestionBox(sheet)).toBeFocused();

      // おすすめ: 3問目の答えへの反応が、前置きの上に出る
      await chooseOjiAnswer(sheet, OJI_STUB[locale].choices[2][0]!);
      const heading = sheet.getByRole("heading", { name: OJI_TEXTS[locale].recommended, exact: true });
      await expect(heading).toBeVisible();
      await expect(heading).toBeFocused();
      await expect(ojiReaction(sheet)).toHaveText(reaction);
      const before = await sheet.evaluate((root, intro) => {
        const bubble = root.querySelector("[data-oji-reaction]");
        const paragraphs = [...root.querySelectorAll("p")].filter((p) => p.textContent?.trim() === intro);
        const introNode = paragraphs[0];
        if (bubble === null || introNode === undefined) return null;
        return (bubble.compareDocumentPosition(introNode) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
      }, OJI_STUB[locale].intro);
      expect(before).toBe(true);
      expect(await readOjiRecommendations(sheet)).toEqual([
        { name: nameOf(1), reason: OJI_STUB[locale].reasons[0] },
        { name: nameOf(2), reason: OJI_STUB[locale].reasons[1] },
      ]);
    });

    test(`${locale}: 検査に合わない反応は捨てて吹き出しを出さず、相談はそのまま続く`, async ({ page }, testInfo) => {
      await loginAsNewPerson(page, testInfo, locale);
      const sheet = await openOjiSheet(page, locale);
      // 「反応を崩す」は、2問目・3問目の選択肢の試しの答え（e2e/helpers/oji.ts の OJI_STUB の choices の3つ目）
      const breakReaction = OJI_STUB[locale].choices[1][2]!;
      expect(OJI_STUB[locale].choices[2][2]).toBe(breakReaction);

      await chooseOjiAnswer(sheet, OJI_STUB[locale].choices[0][0]!);
      await expectOjiQuestion(sheet, 2);
      await expect(ojiReaction(sheet)).toHaveCount(1);

      // 2問目の答えへの反応を崩す → 3問目は出るが、吹き出しは無い
      await chooseOjiAnswer(sheet, breakReaction);
      await expectOjiQuestion(sheet, 3);
      await expect(ojiReaction(sheet)).toHaveCount(0);
      expect(await ojiQuestionText(sheet)).toBe(TOPIC_QUESTION[locale](TOPICS[2]));

      // 3問目の答えへの反応を崩す → おすすめは出るが、吹き出しは無い
      await chooseOjiAnswer(sheet, breakReaction);
      await expect(sheet.getByRole("heading", { name: OJI_TEXTS[locale].recommended, exact: true })).toBeVisible();
      await expect(ojiReaction(sheet)).toHaveCount(0);
      await expect(sheet.getByText(OJI_STUB[locale].intro, { exact: true })).toBeVisible();
      expect(await readOjiRecommendations(sheet)).toEqual([
        { name: nameOf(1), reason: OJI_STUB[locale].reasons[0] },
        { name: nameOf(2), reason: OJI_STUB[locale].reasons[1] },
      ]);
      // 崩した反応の文（リンク）は、どこにも出ない
      await expect(sheet.getByText("example.invalid")).toHaveCount(0);
    });
  }
});
