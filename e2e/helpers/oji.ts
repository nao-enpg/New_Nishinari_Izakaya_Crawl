// 西成おぢに相談の E2E の共通の部品（specs/010-oji-consult の tasks.md T021、contracts/screens.md、data-model.md の 6）。
// - 相談するテストは、どれも uniqueGoogleSub の新しい人でログインする（1人1日 20 回に当たらないように。合成の旧ユーザーを使わない）
// - Gemini は E2E のビルドの差し替え（app/lib/oji/gemini-client.e2e.server.ts）が決まった答えを返す。ここに同じ文を写す（変わったら、ここを合わせる）
// - 決まった文言（oji.*）は辞書の案（app/i18n/ja.ts・en.ts。関門2で Nao が承認する）。変わったら、ここを合わせる
import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";

import { open, type Locale } from "../fixtures";
import { loginViaNav, setE2eLogin, uniqueGoogleSub, waitForHydration } from "./login";

/** 決まった文言（辞書の oji.* の案） */
export const OJI_TEXTS: Record<
  Locale,
  {
    button: string;
    title: string;
    close: string;
    thinking: string;
    recommended: string;
    failed: string;
    /** おすすめの店ごとの「詳細を見る」（US2） */
    showDetail: string;
    /** 旅程表が無い人への案内の文と、旅程表を作る画面へのリンク（F5 の plans.index.create_plan。US2） */
    noPlans: string;
    createPlan: string;
    /** おすすめの後の「もう一度相談する」（US3。FR-013） */
    retry: string;
  }
> = {
  ja: {
    button: "西成おぢに相談",
    title: "西成おぢに相談",
    close: "閉じる",
    thinking: "おぢが考え中…",
    recommended: "おぢのおすすめ",
    failed: "おぢがうまく答えられませんでした。閉じてから、もう一度相談してください。",
    showDetail: "詳細を見る",
    noPlans: "旅程表を作ると、おすすめの店を旅程表に追加できます。",
    createPlan: "旅程表を作成",
    retry: "もう一度相談する",
  },
  en: {
    button: "Ask Nishinari Oji",
    title: "Ask Nishinari Oji",
    close: "Close",
    thinking: "Oji is thinking…",
    recommended: "Oji's picks",
    failed: "Oji couldn't answer. Close this and try again.",
    showDetail: "See details",
    noPlans: "Create an itinerary to add these picks to it.",
    createPlan: "Create Itinerary",
    retry: "Ask again",
  },
};

/** E2E の差し替えの Gemini の決まった答え（gemini-client.e2e.server.ts の TEXT と同じ） */
export const OJI_STUB: Record<
  Locale,
  {
    greeting: string;
    questions: [string, string, string];
    choices: [string[], string[], string[]];
    intro: string;
    reasons: [string, string];
  }
> = {
  ja: {
    greeting: "やあ、おぢだヨ😎🍺 さっき、どて焼き、食べてきたトコ😋",
    questions: ["何人で、呑むのカナ⁉️😃", "お腹は、どれくらい、空いてるカナ？🍢💦", "お店の、雰囲気は、どうするカナ？🤔"],
    choices: [["ひとり", "2〜3人", "失敗する", "遅れる", "形が崩れる"], ["がっつり食べたい", "つまみ程度", "呑むだけ"], ["静かなお店", "にぎやかなお店"]],
    intro: "それなら、この2軒が、いいと思うヨ😎👍",
    reasons: ["立ち呑みで、サクッと、いけるヨ😃", "つまみが、うまいんダ🍺🍺"],
  },
  en: {
    greeting: "Hey, it's Oji 😎🍺 Just had some doteyaki lol",
    questions: ["How many of you are drinking? 😃", "How hungry are you? 🍢", "What kind of vibe do you want? 🤔"],
    choices: [["Just me", "Two or three", "Fail", "Delay", "Break the format"], ["Very hungry", "Just snacks", "Only drinks"], ["Quiet", "Lively"]],
    intro: "Then these two should be good 😎👍",
    reasons: ["Quick standing bar, easy to drop in 😃", "The snacks are great 🍺"],
  },
};

/** 新しい人（uniqueGoogleSub）としてログインし、path を開いて動き出すのを待つ */
export async function loginAsNewPerson(page: Page, testInfo: TestInfo, locale: Locale = "ja", path = "/"): Promise<void> {
  await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: "合成のおぢの相談者" });
  await open(page, "/", { locale });
  await loginViaNav(page, locale);
  if (path !== "/") await open(page, path, { locale });
  await waitForHydration(page);
}

/** おぢのボタン（名前 oji.button.label） */
export function ojiButton(page: Page, locale: Locale = "ja"): Locator {
  return page.getByRole("button", { name: OJI_TEXTS[locale].button, exact: true });
}

/** 相談のシート（dialog） */
export function ojiSheet(page: Page, locale: Locale = "ja"): Locator {
  return page.getByRole("dialog", { name: OJI_TEXTS[locale].title, exact: true });
}

/** ボタンを押してシートを開き、1問目が出るまで待つ */
export async function openOjiSheet(page: Page, locale: Locale = "ja"): Promise<Locator> {
  await waitForHydration(page);
  await ojiButton(page, locale).click();
  const sheet = ojiSheet(page, locale);
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText(OJI_STUB[locale].questions[0], { exact: true })).toBeVisible();
  return sheet;
}

/** シートの中の選択肢を押す */
export async function chooseOjiAnswer(sheet: Locator, text: string): Promise<void> {
  await sheet.getByRole("button", { name: text, exact: true }).click();
}

/** おすすめの店（店名の見出しと理由の組）を読む。店ごとの欄は名前が店名の article */
export async function readOjiRecommendations(sheet: Locator): Promise<{ name: string; reason: string }[]> {
  const cards = sheet.getByRole("article");
  const count = await cards.count();
  const result: { name: string; reason: string }[] = [];
  for (let i = 0; i < count; i += 1) {
    const card = cards.nth(i);
    const name = (await card.getByRole("heading").innerText()).trim();
    const reason = (await card.locator("[data-oji-reason]").innerText()).trim();
    result.push({ name, reason });
  }
  return result;
}

/** シートを開き、3問に（それぞれ最初の選べる答えで）答えて、おすすめが出るまで進める（US2 から。1問目の「失敗する」などは選ばない） */
export async function consultUntilRecommended(page: Page, locale: Locale = "ja"): Promise<Locator> {
  const sheet = await openOjiSheet(page, locale);
  const choices = OJI_STUB[locale].choices;
  await chooseOjiAnswer(sheet, choices[0][0]!);
  await expect(sheet.getByText(OJI_STUB[locale].questions[1], { exact: true })).toBeVisible();
  await chooseOjiAnswer(sheet, choices[1][0]!);
  await expect(sheet.getByText(OJI_STUB[locale].questions[2], { exact: true })).toBeVisible();
  await chooseOjiAnswer(sheet, choices[2][0]!);
  await expect(sheet.getByRole("heading", { name: OJI_TEXTS[locale].recommended, exact: true })).toBeVisible();
  return sheet;
}

/** シートの閉じ方（US3 の場面 1。閉じるボタン・Esc・背景） */
export type OjiCloseWay = "button" | "escape" | "backdrop";

/** シートを閉じ、シートが消えるまで待つ */
export async function closeOjiSheet(page: Page, sheet: Locator, way: OjiCloseWay, locale: Locale = "ja"): Promise<void> {
  switch (way) {
    case "button":
      await sheet.getByRole("button", { name: OJI_TEXTS[locale].close, exact: true }).click();
      break;
    case "escape":
      await page.keyboard.press("Escape");
      break;
    case "backdrop":
      // シートは下から出て、画面の上の端は背景（暗くした覆い）
      await page.mouse.click(8, 8);
      break;
  }
  await expect(sheet).toHaveCount(0);
}

/** 始める口（POST /oji/consultations）へ出た要求の requestId を、出た順に集める（US3。開くたびに新しい requestId） */
export function recordOjiStartRequests(page: Page): () => string[] {
  const ids: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "POST" || new URL(request.url()).pathname !== "/oji/consultations") return;
    const body: unknown = request.postDataJSON();
    ids.push(typeof body === "object" && body !== null && "requestId" in body && typeof body.requestId === "string" ? body.requestId : "");
  });
  return () => [...ids];
}
