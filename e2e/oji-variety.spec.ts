// 西成おぢの質問と答えに変化を持たせる（specs/011-oji-variety の spec.md の US1・US2、FR-002〜FR-005・FR-009〜FR-012、data-model.md の 6、
// contracts/http.md の 1・2・3・4、contracts/screens.md、tasks.md T024・T029a・T036a・T039a）。
// - 合成データ（pnpm db:reset の後）と、E2E のビルドの差し替え（外に通信しない）だけを使う
//   - 相談の始めに選ぶもの: app/lib/oji/variety.e2e.server.ts の決まった組（題材は oji-topics.md の先頭から3つ。1問目は選択肢5個・
//     おまかせ無し、2問目は3個・おまかせ有り、3問目は4個・おまかせ無し）
//   - Gemini: app/lib/oji/gemini-client.e2e.server.ts（題材を渡されたら、質問の文に題材の名前を入れる。選択肢は渡された数。
//     2問目・3問目とおすすめに反応の一言を付け、直前の答えが「反応を崩す」なら反応だけ検査に合わない答えにする〈画面には出ない〉。
//     きまぐれ〈mode: pick〉は、渡された店のうち番号の最も小さい1店と、理由の1つ目。ほかの店も〈mode: others〉は、すすめた店を除いた一覧の
//     うち番号の小さい2店で、3問目の答えが「ほかは無し」なら 0 店〈none〉）
// - 相談するテストは、どれもテストごとに新しい人（uniqueGoogleSub）でログインする（e2e/helpers/oji.ts）
// - 題材の名前は app/lib/oji/oji-topics.md の「題材」の列の値（記録に残る名前。文書の先頭の3つが変わったら、ここを合わせる）
import type { Locator, Page } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET, SYNTHETIC_SEED_EXTRAS } from "../scripts/seed/synthetic.ts";
import { expect, open, test, type Locale } from "./fixtures";
import { createPlan } from "./helpers/error-notices";
import {
  chooseOjiAnswer,
  consultUntilRecommended,
  expectOjiQuestion,
  loginAsNewPerson,
  OJI_STUB,
  OJI_TEXTS,
  ojiChoiceButtons,
  ojiQuestionBox,
  ojiQuestionText,
  ojiReaction,
  ojiSheet,
  openOjiSheet,
  postOji,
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

// ---- US5: おぢのきまぐれ（FR-019・FR-021、contracts/http.md の 3、contracts/screens.md、tasks.md T036a） ----------------------------

/** シートの「おぢのきまぐれ」のボタン */
const pickButton = (sheet: Locator, locale: Locale) => sheet.getByRole("button", { name: OJI_TEXTS[locale].pick, exact: true });

/** F5 の文言（旅程表の選ぶ欄・追加・知らせ。e2e/oji-consult.spec.ts と同じ辞書の訳語） */
const F5_TEXTS: Record<Locale, { selectPlan: string; add: string; added: string }> = {
  ja: { selectPlan: "旅程表を選択", add: "追加", added: "旅程表に追加しました。" },
  en: { selectPlan: "Select Itinerary", add: "Add", added: "Added to the itinerary." },
};

/** 旅程表の詳細の店の見出し（並べた順） */
async function planItemNames(page: Page): Promise<string[]> {
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 1 })).toBeVisible();
  return (await main.getByRole("article").getByRole("heading", { level: 2 }).allTextContents()).map((text) => text.trim());
}

/** 1問目でボタンを押し、きまぐれのおすすめが出るまで待つ（見出しにフォーカスが移る） */
async function pickFromFirstQuestion(sheet: Locator, locale: Locale): Promise<void> {
  await expect(pickButton(sheet, locale)).toBeVisible();
  await pickButton(sheet, locale).click();
  const heading = sheet.getByRole("heading", { name: OJI_TEXTS[locale].recommended, exact: true });
  await expect(heading).toBeVisible();
  await expect(heading).toBeFocused();
}

test.describe("質問を飛ばして、おぢのきまぐれで1軒すすめてもらう（US5、FR-019）", () => {
  for (const locale of ["ja", "en"] as const) {
    test(`${locale}: 1問目の「おぢのきまぐれ」で、質問に答えずに1店が出る（反応の吹き出しは無い）。ボタンは選択肢の欄の外にあり、2問目には出ない`, async ({ page }, testInfo) => {
      await loginAsNewPerson(page, testInfo, locale);
      const sheet = await openOjiSheet(page, locale);
      // ボタンは1つで、選択肢の数（決まった組の1問目は5個）に入らない
      await expect(pickButton(sheet, locale)).toHaveCount(1);
      await expect(ojiChoiceButtons(sheet)).toHaveCount(CHOICE_COUNTS[0]);
      await expect(ojiChoiceButtons(sheet).filter({ hasText: OJI_TEXTS[locale].pick })).toHaveCount(0);

      await pickFromFirstQuestion(sheet, locale);
      await expect(sheet.getByText(OJI_STUB[locale].pickIntro, { exact: true })).toBeVisible();
      await expect(ojiReaction(sheet)).toHaveCount(0);
      expect(await readOjiRecommendations(sheet)).toEqual([{ name: nameOf(1), reason: OJI_STUB[locale].reasons[0] }]);
      // 選択肢とボタンは消える
      await expect(pickButton(sheet, locale)).toHaveCount(0);
      await expect(ojiQuestionBox(sheet)).toHaveCount(0);
    });
  }

  test("2問目・3問目には「おぢのきまぐれ」が無い", async ({ page }, testInfo) => {
    const locale: Locale = "ja";
    await loginAsNewPerson(page, testInfo, locale);
    const sheet = await openOjiSheet(page, locale);
    await chooseOjiAnswer(sheet, OJI_STUB[locale].choices[0][0]!);
    await expectOjiQuestion(sheet, 2);
    await expect(pickButton(sheet, locale)).toHaveCount(0);
    await chooseOjiAnswer(sheet, OJI_STUB[locale].choices[1][0]!);
    await expectOjiQuestion(sheet, 3);
    await expect(pickButton(sheet, locale)).toHaveCount(0);
  });

  test("en: きまぐれの店の「詳細を見る」で、シートが閉じて、その店の詳細（今の言語のまま）へ移る", async ({ page }, testInfo) => {
    const locale: Locale = "en";
    await loginAsNewPerson(page, testInfo, locale);
    const sheet = await openOjiSheet(page, locale);
    await pickFromFirstQuestion(sheet, locale);
    const card = sheet.getByRole("article", { name: nameOf(1), exact: true });
    await card.getByRole("link", { name: `${OJI_TEXTS[locale].showDetail} ${nameOf(1)}`, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/izakayas/1\\?locale=${locale}$`));
    await expect(ojiSheet(page, locale)).toHaveCount(0);
    await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toHaveText(nameOf(1));
  });

  test("ja: きまぐれの店を、シートの欄で選んだ旅程表に追加すると、シートは開いたままで欄の下に F5 の知らせが出て、旅程表にその店がある（F14）", async ({ page }, testInfo) => {
    const locale: Locale = "ja";
    await loginAsNewPerson(page, testInfo, locale);
    const planId = await createPlan(page, locale, "合成のきまぐれの旅程表");
    await open(page, "/izakayas", { locale });
    const sheet = await openOjiSheet(page, locale);
    await pickFromFirstQuestion(sheet, locale);

    await sheet.getByRole("combobox", { name: F5_TEXTS[locale].selectPlan, exact: true }).selectOption({ label: "合成のきまぐれの旅程表" });
    const url = page.url();
    const posted = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname.startsWith("/izakaya_plans"));
    await sheet.getByRole("button", { name: `${F5_TEXTS[locale].add} ${nameOf(1)}`, exact: true }).click();
    await posted;

    // F14（specs/014-in-page-actions の research.md R-08）: 移らず、シートは開いたまま。知らせはシートの中の欄の下
    expect(page.url()).toBe(url);
    await expect(ojiSheet(page, locale)).toHaveCount(1);
    await expect(sheet.getByTestId("inline-action-notice").getByRole("status")).toContainText(F5_TEXTS[locale].added);
    await page.goto(`/plans/${planId}?locale=${locale}`);
    expect(await planItemNames(page)).toEqual([nameOf(1)]);
  });

  test("口: きまぐれの後の二重送信と答えは 409（答えは選択肢に無い番号でも rejected にしない）。未ログインは 401、ほかの人の相談は 404", async ({ page, browser, baseURL }, testInfo) => {
    await loginAsNewPerson(page, testInfo, "ja");
    const start = await postOji(page, "/oji/consultations", { requestId: crypto.randomUUID(), locale: "ja" });
    expect(start.status).toBe(200);
    const consultationId = start.json.consultationId as number;
    const choiceCount = (start.json.choices as string[]).length;

    // ほかの人（別の端末で、別の新しい人としてログイン）からは 404。相談はそのまま使える
    const other = await browser.newContext({ baseURL: baseURL! });
    await other.route(
      (url) => url.hostname !== "localhost" && url.hostname !== "127.0.0.1",
      (route) => route.abort("blockedbyclient"),
    );
    const otherPage = await other.newPage();
    await loginAsNewPerson(otherPage, testInfo, "ja");
    expect(await postOji(otherPage, "/oji/pick", { consultationId })).toEqual({ status: 404, json: { ok: false, error: "not_found" } });
    await other.close();

    const picked = await postOji(page, "/oji/pick", { consultationId });
    expect(picked.status).toBe(200);
    expect(picked.json).toMatchObject({ ok: true, kind: "recommended", reaction: null, othersLeft: 2 });
    expect((picked.json.izakayas as { id: number }[]).map((shop) => shop.id)).toEqual([1]);

    expect(await postOji(page, "/oji/pick", { consultationId })).toEqual({ status: 409, json: { ok: false, error: "conflict" } });
    // 本文の choice は 0〜4 まで（parseAnswerBody）。選択肢が5つのときは 4 も選択肢の中なので、本文が通る中で一番大きい番号を送る
    // （選択肢が4つ以下なら選択肢に無い番号。どちらでも、きまぐれにした相談は 409 で、rejected にしない。書き換えた番号そのものは経路のテストが確かめる）
    expect(await postOji(page, "/oji/answers", { consultationId, turn: 1, choice: Math.min(choiceCount, 4) })).toEqual({
      status: 409,
      json: { ok: false, error: "conflict" },
    });
    expect(await postOji(page, "/oji/answers", { consultationId, turn: 1, choice: 0 })).toEqual({ status: 409, json: { ok: false, error: "conflict" } });

    // 未ログイン（ログインしていない別の端末）は 401
    const anonymous = await browser.newContext({ baseURL: baseURL! });
    await anonymous.route(
      (url) => url.hostname !== "localhost" && url.hostname !== "127.0.0.1",
      (route) => route.abort("blockedbyclient"),
    );
    const anonymousPage = await anonymous.newPage();
    await open(anonymousPage, "/", { locale: "ja" });
    expect(await postOji(anonymousPage, "/oji/pick", { consultationId })).toEqual({ status: 401, json: { ok: false, error: "unauthenticated" } });
    await anonymous.close();
  });
});

// ---- US6: ほかの店も（FR-020・FR-021、S-01、contracts/http.md の 4、contracts/screens.md、tasks.md T039a） ----------------------------

/** 載せている店（番号の小さい順。差し替えの Gemini は、渡された店のうち番号の小さい店を選ぶ） */
const LISTED_IDS = SYNTHETIC_SEED_EXTRAS.filter((e) => !e.hidden && e.placeId !== null)
  .map((e) => e.izakayaId)
  .sort((a, b) => a - b);

/** シートの「ほかの店も」のボタン */
const othersButton = (sheet: Locator, locale: Locale) => sheet.getByRole("button", { name: OJI_TEXTS[locale].others, exact: true });

/** 「ほかの店も」の n 回目の見出し */
const othersHeading = (sheet: Locator, locale: Locale, n: number) => sheet.getByRole("heading", { name: OJI_TEXTS[locale].othersHeading(n), exact: true });

/** 差し替えの Gemini の理由（店の並びの順に reasons を使う） */
const stubShops = (locale: Locale, ids: number[]) => ids.map((id, index) => ({ name: nameOf(id), reason: OJI_STUB[locale].reasons[index]! }));

test.describe("おすすめの後に、ほかの店も見せてもらう（US6、FR-020・FR-021）", () => {
  for (const locale of ["ja", "en"] as const) {
    test(`${locale}: ふつうの相談で2回押すと、前のおすすめを残したまま、すすめた店を除いた店が回の見出しの下に足される。2回でボタンが消える`, async ({ page }, testInfo) => {
      await loginAsNewPerson(page, testInfo, locale);
      const sheet = await consultUntilRecommended(page, locale);
      const first = stubShops(locale, LISTED_IDS.slice(0, 2));
      expect(await readOjiRecommendations(sheet)).toEqual(first);

      // 1回目: 見出しへフォーカスが移り、続きの2店が出る
      await othersButton(sheet, locale).click();
      await expect(othersHeading(sheet, locale, 1)).toBeVisible();
      await expect(othersHeading(sheet, locale, 1)).toBeFocused();
      await expect(sheet.getByText(OJI_STUB[locale].othersIntro, { exact: true })).toHaveCount(1);
      const second = stubShops(locale, LISTED_IDS.slice(2, 4));
      expect(await readOjiRecommendations(sheet)).toEqual([...first, ...second]);

      // 2回目: さらに続きの2店。ボタンは消え、最初のおすすめと1回目は残る
      await othersButton(sheet, locale).click();
      await expect(othersHeading(sheet, locale, 2)).toBeVisible();
      await expect(othersHeading(sheet, locale, 2)).toBeFocused();
      expect(await readOjiRecommendations(sheet)).toEqual([...first, ...second, ...stubShops(locale, LISTED_IDS.slice(4, 6))]);
      await expect(othersButton(sheet, locale)).toHaveCount(0);
      await expect(sheet.getByRole("heading", { name: OJI_TEXTS[locale].recommended, exact: true })).toBeVisible();
      await expect(othersHeading(sheet, locale, 1)).toBeVisible();
      // 「もう一度相談する」は残る
      await expect(sheet.getByRole("button", { name: OJI_TEXTS[locale].retry, exact: true })).toBeVisible();
    });
  }

  test("ja: きまぐれの後の「ほかの店も」は1店ずつ（まだすすめていない店）。2回でボタンが消える", async ({ page }, testInfo) => {
    const locale: Locale = "ja";
    await loginAsNewPerson(page, testInfo, locale);
    const sheet = await openOjiSheet(page, locale);
    await pickFromFirstQuestion(sheet, locale);
    expect(await readOjiRecommendations(sheet)).toEqual([{ name: nameOf(LISTED_IDS[0]!), reason: OJI_STUB[locale].reasons[0] }]);

    await othersButton(sheet, locale).click();
    await expect(othersHeading(sheet, locale, 1)).toBeFocused();
    expect(await readOjiRecommendations(sheet)).toEqual(stubShops(locale, [LISTED_IDS[0]!]).concat(stubShops(locale, [LISTED_IDS[1]!])));

    await othersButton(sheet, locale).click();
    await expect(othersHeading(sheet, locale, 2)).toBeFocused();
    expect((await readOjiRecommendations(sheet)).map((shop) => shop.name)).toEqual(LISTED_IDS.slice(0, 3).map(nameOf));
    await expect(othersButton(sheet, locale)).toHaveCount(0);
  });

  for (const locale of ["ja", "en"] as const) {
    test(`${locale}: 合う店が無い（0 店）なら、おぢの前置きの文だけが出て、前のおすすめは残る。ボタンはまだ出る`, async ({ page }, testInfo) => {
      await loginAsNewPerson(page, testInfo, locale);
      const sheet = await openOjiSheet(page, locale);
      await chooseOjiAnswer(sheet, OJI_STUB[locale].choices[0][0]!);
      await expectOjiQuestion(sheet, 2);
      await chooseOjiAnswer(sheet, OJI_STUB[locale].choices[1][0]!);
      await expectOjiQuestion(sheet, 3);
      await chooseOjiAnswer(sheet, OJI_STUB[locale].noOthers);
      await expect(sheet.getByRole("heading", { name: OJI_TEXTS[locale].recommended, exact: true })).toBeVisible();
      const first = stubShops(locale, LISTED_IDS.slice(0, 2));

      await othersButton(sheet, locale).click();
      const none = sheet.getByText(OJI_STUB[locale].othersIntro, { exact: true });
      await expect(none).toBeVisible();
      await expect(none).toBeFocused();
      await expect(othersHeading(sheet, locale, 1)).toHaveCount(0);
      expect(await readOjiRecommendations(sheet)).toEqual(first);
      await expect(othersButton(sheet, locale)).toBeVisible();
      await expect(sheet.getByText(OJI_TEXTS[locale].othersFailed, { exact: true })).toHaveCount(0);
    });
  }

  test("口: 3回目は 400、使った回の送り直しは 409（othersLeft つき）。未ログインは 401、ほかの人の相談は 404", async ({ page, browser, baseURL }, testInfo) => {
    await loginAsNewPerson(page, testInfo, "ja");
    const start = await postOji(page, "/oji/consultations", { requestId: crypto.randomUUID(), locale: "ja" });
    expect(start.status).toBe(200);
    const consultationId = start.json.consultationId as number;
    expect((await postOji(page, "/oji/pick", { consultationId })).status).toBe(200);

    // ほかの人（別の端末で、別の新しい人としてログイン）からは 404
    const other = await browser.newContext({ baseURL: baseURL! });
    await other.route(
      (url) => url.hostname !== "localhost" && url.hostname !== "127.0.0.1",
      (route) => route.abort("blockedbyclient"),
    );
    const otherPage = await other.newPage();
    await loginAsNewPerson(otherPage, testInfo, "ja");
    expect(await postOji(otherPage, "/oji/others", { consultationId, round: 1 })).toEqual({ status: 404, json: { ok: false, error: "not_found" } });
    await other.close();

    // 前の回を飛ばした回は 409
    expect(await postOji(page, "/oji/others", { consultationId, round: 2 })).toEqual({ status: 409, json: { ok: false, error: "conflict", othersLeft: 2 } });
    const round1 = await postOji(page, "/oji/others", { consultationId, round: 1 });
    expect(round1.status).toBe(200);
    expect(round1.json).toMatchObject({ ok: true, kind: "recommended", round: 1, othersLeft: 1 });
    expect((round1.json.izakayas as { id: number }[]).map((shop) => shop.id)).toEqual([LISTED_IDS[1]]);
    expect(await postOji(page, "/oji/others", { consultationId, round: 1 })).toEqual({ status: 409, json: { ok: false, error: "conflict", othersLeft: 1 } });
    expect((await postOji(page, "/oji/others", { consultationId, round: 2 })).json).toMatchObject({ ok: true, kind: "recommended", round: 2, othersLeft: 0 });
    expect(await postOji(page, "/oji/others", { consultationId, round: 3 })).toEqual({ status: 400, json: { ok: false, error: "invalid" } });
    expect(await postOji(page, "/oji/others", { consultationId, round: 2 })).toEqual({ status: 409, json: { ok: false, error: "conflict", othersLeft: 0 } });

    // 未ログイン（ログインしていない別の端末）は 401
    const anonymous = await browser.newContext({ baseURL: baseURL! });
    await anonymous.route(
      (url) => url.hostname !== "localhost" && url.hostname !== "127.0.0.1",
      (route) => route.abort("blockedbyclient"),
    );
    const anonymousPage = await anonymous.newPage();
    await open(anonymousPage, "/", { locale: "ja" });
    expect(await postOji(anonymousPage, "/oji/others", { consultationId, round: 1 })).toEqual({ status: 401, json: { ok: false, error: "unauthenticated" } });
    await anonymous.close();
  });
});
