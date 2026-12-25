// ログインの画面の紹介のスライドと、ログインへの入口（specs/009-design-refresh の FR-019・FR-020、contracts/screens.md の 6・7、
// data-model.md の 3・4、research.md S-04・R-04、tasks.md の「ログインへの入口の洗い出し」と T026）。
// - 未ログインで /login を開くと、紹介（role=region、aria-roledescription は辞書の login_intro.carousel、5枚、各枚は role=group で
//   aria-roledescription は login_intro.slide、ラベルは login_intro.slide_n〈「1 / 5」など〉）と、その下の Google のログインのボタン。
//   F24（specs/024-izakaya-checkins の contracts/screens.md の 5、research.md R-12、tasks.md T027）: 4枚目にチェックインを足し、マイページは5枚目
//   スマホの幅で、スライドとボタンが最初の画面に入る
// - 次へ・前へのボタンと、横の並び（tabindex="0" と名前を持つ）にフォーカスがあるときの左右の矢印のキー（ブラウザのスクロール）で枚が替わる。
//   端では押せない（aria-disabled）。勝手には送らない（5秒待っても1枚目）。絵の SVG は読み上げに出ない。axe の違反が 0
// - 動きを減らす設定で scroll-behavior が滑らかにならない。JavaScript を止めると4枚が縦に積まれ、前後のボタンが無い
// - ナビの「ログイン」と「旅程表を作成(Googleログイン)」は、Google のログインを始めずに /login?locale=…&return_to=… へ移る
//   （戻り先は tasks.md の洗い出しのテーブルのとおり: ナビは今の画面、「旅程表を作成」は /plans/new?locale=<言語>）。
//   そこで偽の Google でログインすると、元の画面（旅程表は作成の画面）に戻る
// - ログイン中に /login を開いたときは今の振る舞いのまま（画面を出さずに return_to へ移る。紹介は出ない）
// - 英語で紹介の文言が英語になる。絵の中の店名は架空のもの（合成データの店名も使わない）
// - 拡大 200%（CSS の幅 195px）で、横のスクロールが出ず、次へのボタンが画面と紹介の中、G の印がログインのボタンの中にある（tasks.md T048）
// 紹介の文言（login_intro.*）は辞書にまだ無いので、data-model.md の 3 のテーブルの案を、ここに文字で書く（文言は関門2で Nao が承認する案。変わったら、ここを合わせる）。
import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET } from "../scripts/seed/synthetic.ts";
import { expect, open, test, type Locale } from "./fixtures";
import { ERROR_NOTICE_TEXTS } from "./helpers/error-notices";
import { E2E_LIST_SEED, waitForSeedWritten } from "./helpers/list-seed";
import {
  loginPageButton,
  loginViaNav,
  mainNav,
  NAV_TEXTS,
  navLoginLink,
  navMypageLink,
  setE2eLogin,
  uniqueGoogleSub,
  waitForHydration,
} from "./helpers/login";

const MOBILE = { width: 390, height: 844 } as const;
const LOCALES: readonly Locale[] = ["ja", "en"];

/** 紹介の文言（data-model.md の 3 の `login_intro.*` の案）と、旅程表一覧の「旅程表を作成(Googleログイン)」（plans.index.create_plan_login） */
const INTRO_TEXTS: Record<
  Locale,
  {
    /** login_intro.label */
    label: string;
    /** login_intro.carousel */
    carousel: string;
    /** login_intro.slide */
    slide: string;
    /** login_intro.slide_n */
    slideN: (n: number, total: number) => string;
    /** login_intro.prev */
    prev: string;
    /** login_intro.next */
    next: string;
    /** 5枚の見出し（login_intro.favorites・plans・oji・checkin・mypage の title。この順。3枚目は Issue #74 で「公開して X で共有」から替えた。4枚目は F24） */
    titles: readonly [string, string, string, string, string];
    createPlanLogin: string;
  }
> = {
  ja: {
    label: "ログインするとできること",
    carousel: "スライドショー",
    slide: "スライド",
    slideN: (n, total) => `${n} / ${total}`,
    prev: "前へ",
    next: "次へ",
    titles: ["気になる店をお気に入りに", "呑み歩きの旅程表を作って並べる", "西成おぢに相談", "お店でチェックイン", "マイページでまとめて見る"],
    createPlanLogin: "旅程表を作成(Googleログイン)",
  },
  en: {
    label: "What you can do after logging in",
    carousel: "carousel",
    slide: "slide",
    slideN: (n, total) => `${n} of ${total}`,
    prev: "Previous",
    next: "Next",
    titles: ["Save shops you like", "Build and order a crawl plan", "Ask Nishinari Oji", "Check in at the bar", "See your favorites on My page"],
    createPlanLogin: "Create Itinerary (Google Login)",
  },
};

const SLIDE_COUNT = 5;
/** 4枚目（F24）の絵の文字（izakaya_checkins.button と visits_detail。数と日付は絵のための決まった値） */
const CHECKIN_ILLUSTRATION: Record<Locale, { button: string; visits: string }> = {
  ja: { button: "チェックイン", visits: "来店 3回・最終来店 12月24日" },
  en: { button: "Check in", visits: "3 visits · last visit Dec 24" },
};
/** 旅程表の「Xに投稿」のボタンの文字（もとの plans.show.x_share。差分台帳 C-049 で共有のボタンに替えた）。紹介には出さない（Issue #74） */
const X_SHARE: Record<Locale, string> = { ja: "Xに投稿", en: "Post on X" };
/** マイページのお気に入りの見出し（profiles.show.favorite_izakaya）。5枚目の絵に出る（F24 で4枚目から5枚目へ） */
const MYPAGE_FAVORITES: Record<Locale, string> = { ja: "お気に入り居酒屋", en: "Favorite Izakayas" };
/** 4枚目に出さない旅程表の言葉（Issue #69 で外したマイページの「作成した旅程表」の見出しと、絵の中の旅程表の名前〈login_intro.illustration.plan_name〉） */
const MYPAGE_NO_PLANS: Record<Locale, readonly string[]> = {
  ja: ["作成した旅程表", "旅程表", "西成はしご酒"],
  en: ["Created Itineraries", "itinerar", "Nishinari Bar Hop"],
};
/** 合成の名前（ログインする新しい人） */
const SYNTHETIC_USER_NAME = "合成の紹介の確かめ";
/** 日本語の文字（ひらがな・カタカナ・漢字・半角カナ） */
const JAPANESE = /[぀-ヿ㐀-鿿ｦ-ﾟ]/;

// ---- 部品 -------------------------------------------------------------------------------------

/** 紹介（role=region、名前は login_intro.label） */
function intro(page: Page, locale: Locale): Locator {
  return page.getByRole("region", { name: INTRO_TEXTS[locale].label, exact: true });
}
/** 各枚（role=group で、種別の名前が login_intro.slide のもの。横の並びも role=group だが種別の名前を持たない） */
function slides(page: Page, locale: Locale): Locator {
  return intro(page, locale).locator(`[role="group"][aria-roledescription="${INTRO_TEXTS[locale].slide}"]`);
}
/** 横の並び（スクロールする欄。tabindex="0"） */
function scroller(page: Page, locale: Locale): Locator {
  return intro(page, locale).locator('[tabindex="0"]');
}
function prevButton(page: Page, locale: Locale): Locator {
  return intro(page, locale).getByRole("button", { name: INTRO_TEXTS[locale].prev, exact: true });
}
function nextButton(page: Page, locale: Locale): Locator {
  return intro(page, locale).getByRole("button", { name: INTRO_TEXTS[locale].next, exact: true });
}

/** 今の画面のパスとクエリ */
function placeOf(page: Page): string {
  const url = new URL(page.url());
  return url.pathname + url.search;
}

/** 横の並びの中で、いちばん広く見えている枚の番号（0 から） */
async function currentSlide(page: Page, locale: Locale): Promise<number> {
  return scroller(page, locale).evaluate((element) => {
    const area = element.getBoundingClientRect();
    const groups = [...element.closest("section, [role='region']")!.querySelectorAll<HTMLElement>('[role="group"][aria-roledescription]')];
    let best = -1;
    let bestWidth = -1;
    groups.forEach((group, index) => {
      const rect = group.getBoundingClientRect();
      const width = Math.max(0, Math.min(rect.right, area.right) - Math.max(rect.left, area.left));
      if (width > bestWidth) {
        best = index;
        bestWidth = width;
      }
    });
    return best;
  });
}

/** 今いる枚が index になるのを待つ */
async function expectSlide(page: Page, locale: Locale, index: number): Promise<void> {
  await expect.poll(() => currentSlide(page, locale), { message: `${index + 1} 枚目` }).toBe(index);
}

/**
 * 横の並びのスクロールが止まり、今の枚の位置に落ち着くのを待つ（今の枚の offsetLeft と並びの scrollLeft の差が 1px 以内で、
 * 2回の描画のあいだ scrollLeft が動かない）。滑らかなスクロールの途中で次のキーを押すと、scroll-snap-stop: always のため
 * ブラウザが同じ枚に戻すことがあるので、キーを続けて押す前に呼ぶ
 */
async function waitForSnapSettled(page: Page, locale: Locale): Promise<void> {
  const list = scroller(page, locale);
  await expect
    .poll(
      () =>
        list.evaluate(
          (element) =>
            new Promise<boolean>((resolve) => {
              const before = element.scrollLeft;
              requestAnimationFrame(() =>
                requestAnimationFrame(() => {
                  const after = element.scrollLeft;
                  const area = element.getBoundingClientRect();
                  const groups = [...element.querySelectorAll<HTMLElement>('[role="group"][aria-roledescription]')];
                  let current: HTMLElement | null = null;
                  let bestWidth = -1;
                  for (const group of groups) {
                    const rect = group.getBoundingClientRect();
                    const width = Math.max(0, Math.min(rect.right, area.right) - Math.max(rect.left, area.left));
                    if (width > bestWidth) {
                      current = group;
                      bestWidth = width;
                    }
                  }
                  resolve(current !== null && before === after && Math.abs(current.offsetLeft - after) <= 1);
                }),
              );
            }),
        ),
      { message: "横の並びのスクロールが今の枚の位置で止まる" },
    )
    .toBe(true);
}

/** 未ログインで /login を開き、動き出すのを待つ */
async function openLogin(page: Page, locale: Locale, query = ""): Promise<void> {
  await page.goto(`/login?locale=${locale}${query}`);
  await waitForHydration(page);
}

// ---- 紹介の中身 -------------------------------------------------------------------------------

for (const locale of LOCALES) {
  test.describe(`${locale}: /login の紹介`, () => {
    test.use({ viewport: MOBILE });

    test("紹介（carousel・5枚・各枚のラベル）と、その下の Google のログインのボタン。スマホの幅で、スライドとボタンが最初の画面に入る", async ({ page }) => {
      const t = INTRO_TEXTS[locale];
      await openLogin(page, locale);
      const region = intro(page, locale);
      await expect(region).toBeVisible();
      await expect(region).toHaveAttribute("aria-roledescription", t.carousel);
      await expect(slides(page, locale)).toHaveCount(SLIDE_COUNT);
      for (let i = 0; i < SLIDE_COUNT; i += 1) {
        const slide = slides(page, locale).nth(i);
        await expect(slide).toHaveAttribute("aria-roledescription", t.slide);
        await expect(slide).toHaveAttribute("aria-label", t.slideN(i + 1, SLIDE_COUNT));
        await expect(slide).toContainText(t.titles[i]!);
      }

      // ボタンはスライドの外で、その下
      const button = loginPageButton(page, locale);
      await expect(button).toBeVisible();
      await expect(region.getByRole("button", { name: NAV_TEXTS[locale].loginButton, exact: true })).toHaveCount(0);
      const regionBox = (await region.boundingBox())!;
      const buttonBox = (await button.boundingBox())!;
      expect(buttonBox.y).toBeGreaterThanOrEqual(regionBox.y + regionBox.height - 1);

      // スクロールしなくても、1枚目とボタンが最初の画面（ナビの上）に入る
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      const nav = mainNav(page, locale);
      await expect(nav).toBeVisible();
      const navTop = (await nav.boundingBox())!.y;
      const firstBox = (await slides(page, locale).first().boundingBox())!;
      expect(firstBox.y).toBeGreaterThanOrEqual(0);
      expect(firstBox.y + firstBox.height).toBeLessThanOrEqual(navTop + 0.5);
      expect(buttonBox.y).toBeGreaterThanOrEqual(0);
      expect(buttonBox.y + buttonBox.height).toBeLessThanOrEqual(navTop + 0.5);
    });

    test("次へ・前へのボタンで枚が替わり、端では押せない（aria-disabled）", async ({ page }) => {
      await openLogin(page, locale);
      const prev = prevButton(page, locale);
      const next = nextButton(page, locale);
      await expectSlide(page, locale, 0);
      await expect(prev).toHaveAttribute("aria-disabled", "true");
      await expect(next).not.toHaveAttribute("aria-disabled", "true");

      // 1枚目で「前へ」を押しても動かない
      await prev.click({ force: true });
      await expectSlide(page, locale, 0);

      for (let i = 1; i < SLIDE_COUNT; i += 1) {
        await next.click();
        await expectSlide(page, locale, i);
        await expect(prev).not.toHaveAttribute("aria-disabled", "true");
      }
      await expect(next).toHaveAttribute("aria-disabled", "true");
      // 最後の枚で「次へ」を押しても動かない
      await next.click({ force: true });
      await expectSlide(page, locale, SLIDE_COUNT - 1);

      await prev.click();
      await expectSlide(page, locale, SLIDE_COUNT - 2);
      await expect(next).not.toHaveAttribute("aria-disabled", "true");
    });

    test("横の並びは tabindex=\"0\" と名前を持ち、フォーカスがあるときの左右の矢印のキーで枚が替わる", async ({ page }) => {
      await openLogin(page, locale);
      const list = scroller(page, locale);
      await expect(list).toHaveCount(1);
      await expect(list).toHaveAccessibleName(/\S/);
      await list.focus();
      await expect(list).toBeFocused();
      await page.keyboard.press("ArrowRight");
      await expectSlide(page, locale, 1);
      await waitForSnapSettled(page, locale);
      await page.keyboard.press("ArrowRight");
      await expectSlide(page, locale, 2);
      await waitForSnapSettled(page, locale);
      await page.keyboard.press("ArrowLeft");
      await expectSlide(page, locale, 1);
    });

    test("勝手には送らない（5秒待っても1枚目）", async ({ page }) => {
      await openLogin(page, locale);
      await expectSlide(page, locale, 0);
      await page.waitForTimeout(5_500);
      await expectSlide(page, locale, 0);
    });

    test("種別の名前は辞書の文言で、絵の SVG は読み上げに出ない。axe の違反が 0", async ({ page }) => {
      const t = INTRO_TEXTS[locale];
      await openLogin(page, locale);
      await expect(intro(page, locale)).toHaveAttribute("aria-roledescription", t.carousel);
      const svgs = intro(page, locale).locator("svg");
      expect(await svgs.count()).toBeGreaterThanOrEqual(SLIDE_COUNT);
      const exposed = await svgs.evaluateAll((elements) =>
        elements.filter((element) => element.closest('[aria-hidden="true"]') === null).map((element) => element.outerHTML.slice(0, 80)),
      );
      expect(exposed).toEqual([]);
      // 絵は読み上げの名前のある画像として出ない
      await expect(intro(page, locale).getByRole("img")).toHaveCount(0);

      const results = await new AxeBuilder({ page }).include(`[aria-roledescription="${t.carousel}"]`).analyze();
      const summary = results.violations.flatMap((violation) =>
        violation.nodes.map((node) => `${violation.id} ${node.target.join(" ")}: ${node.failureSummary ?? ""}`),
      );
      expect(summary).toEqual([]);
    });

    test("文言はその言語で、絵の中の店名は架空のもの（合成データの店名も、Google の写真も使わない）", async ({ page }) => {
      await openLogin(page, locale);
      const region = intro(page, locale);
      const text = (await region.evaluate((element) => element.textContent ?? "")).replace(/\s+/g, " ");
      for (const title of INTRO_TEXTS[locale].titles) expect(text).toContain(title);
      // 英語の画面では、絵の中の文字も含めて日本語が無い（憲法 V、research.md S-04）
      if (locale === "en") expect(text).not.toMatch(JAPANESE);
      // 絵の中の文字に、データの店名（合成データ）が入っていない。写真の部品も無い
      const illustration = await region.locator("svg").evaluateAll((elements) => elements.map((element) => element.textContent ?? "").join("\n"));
      for (const shop of SYNTHETIC_SEED_DATASET.izakayas) expect(illustration, shop.name).not.toContain(shop.name);
      await expect(region.getByTestId("place-photo")).toHaveCount(0);
    });

    test("3枚目は西成おぢの紹介で、絵におぢの画像（ボタンとシートと同じ /images/oji.png）が読み込まれる。X の共有の紹介は無い", async ({ page }) => {
      const ojiImage = page.waitForResponse((response) => new URL(response.url()).pathname === "/images/oji.png");
      await openLogin(page, locale);
      const third = slides(page, locale).nth(2);
      await expect(third).toContainText(INTRO_TEXTS[locale].titles[2]);
      const images = third.locator("svg image");
      await expect(images).toHaveCount(1);
      await expect(images).toHaveAttribute("href", "/images/oji.png");
      expect((await ojiImage).status()).toBe(200);
      // 4枚のどれにも、旅程表の「Xに投稿」のボタンの文字が無い（F9 の3枚目の絵にあったもの。旅程表の機能は残る）
      const text = (await intro(page, locale).evaluate((element) => element.textContent ?? "")).replace(/\s+/g, " ");
      expect(text).not.toContain(X_SHARE[locale]);
    });

    test("4枚目はチェックインの紹介で、絵にボタンの文字「チェックイン」と来店回数の文がある（F24）", async ({ page }) => {
      await openLogin(page, locale);
      const fourth = slides(page, locale).nth(3);
      await expect(fourth).toContainText(INTRO_TEXTS[locale].titles[3]);
      await expect(fourth).toContainText(CHECKIN_ILLUSTRATION[locale].button);
      await expect(fourth).toContainText(CHECKIN_ILLUSTRATION[locale].visits);
    });

    test("5枚目（マイページ）は、お気に入りだけを紹介し、旅程表の欄が無い（Issue #69 でマイページから旅程表を外したのに合わせる）", async ({ page }) => {
      await openLogin(page, locale);
      const fourth = slides(page, locale).nth(4);
      await expect(fourth).toContainText(INTRO_TEXTS[locale].titles[4]);
      await expect(fourth).toContainText(MYPAGE_FAVORITES[locale]);
      const text = (await fourth.evaluate((element) => element.textContent ?? "")).replace(/\s+/g, " ");
      for (const word of MYPAGE_NO_PLANS[locale]) expect(text).not.toContain(word);
    });
  });
}

test.describe("動きを減らす設定（reducedMotion: reduce）", () => {
  test.use({ viewport: MOBILE, reducedMotion: "reduce" });

  test("scroll-behavior が滑らかにならず、「次へ」で途中の位置を通らずに次の枚へ移る", async ({ page }) => {
    await openLogin(page, "ja");
    const list = scroller(page, "ja");
    const behaviors = await list.evaluate((element) => {
      const values: string[] = [getComputedStyle(document.documentElement).scrollBehavior];
      for (let node: Element | null = element; node !== null; node = node.parentElement) values.push(getComputedStyle(node).scrollBehavior);
      return values;
    });
    expect(behaviors.filter((value) => value === "smooth")).toEqual([]);

    // 押す前から、画面の描画ごとに scrollLeft を記録する（滑らかに動くと、途中の値が入る）
    const FRAMES = 120;
    await list.evaluate((element, frames) => {
      const samples: number[] = [];
      (window as unknown as { __e2eScrollSamples?: number[] }).__e2eScrollSamples = samples;
      const tick = () => {
        samples.push(element.scrollLeft);
        if (samples.length < frames) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, FRAMES);
    await nextButton(page, "ja").click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __e2eScrollSamples: number[] }).__e2eScrollSamples.length)).toBe(FRAMES);
    const samples = await page.evaluate(() => (window as unknown as { __e2eScrollSamples: number[] }).__e2eScrollSamples);
    expect(new Set(samples.map((value) => Math.round(value))).size).toBeLessThanOrEqual(2);
    await expectSlide(page, "ja", 1);
  });
});

// spec の Edge Cases（文字を大きくする設定〈拡大 200%〉。tasks.md T048）: 幅 390px のスマホでブラウザの拡大を 200% にしたときと同じ CSS の幅（195px）で開く。
// 紹介の前後のボタンの行と Google のログインのボタンが枠からはみ出さず、横のスクロールが出ない
const ZOOM200 = { width: 195, height: 422 } as const;

/** 矩形 inner が、左右の向きで outer の中にある（四捨五入の誤差 0.5px まで許す） */
function expectInsideHorizontally(inner: { x: number; width: number }, outer: { x: number; width: number }, message: string): void {
  expect(inner.x, `${message}（左の端）`).toBeGreaterThanOrEqual(outer.x - 0.5);
  expect(inner.x + inner.width, `${message}（右の端）`).toBeLessThanOrEqual(outer.x + outer.width + 0.5);
}

for (const locale of LOCALES) {
  test.describe(`${locale}: 拡大 200%（CSS の幅 195px）の /login`, () => {
    test.use({ viewport: ZOOM200 });

    test("横のスクロールが出ず、次へのボタンは画面と紹介の中にあり、G の印はログインのボタンの中にある", async ({ page }) => {
      await openLogin(page, locale);
      await expect(intro(page, locale)).toBeVisible();

      // ページに横のスクロールが無い
      const widths = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      expect(widths.scroll, "scrollWidth が clientWidth 以下").toBeLessThanOrEqual(widths.client);

      // 次へのボタンは、画面の幅の中と、紹介（region）の矩形の中にある。前へのボタンも紹介の中
      const next = nextButton(page, locale);
      await expect(next).toBeVisible();
      const nextBox = (await next.boundingBox())!;
      expectInsideHorizontally(nextBox, { x: 0, width: ZOOM200.width }, "次へのボタンが画面の中");
      const regionBox = (await intro(page, locale).boundingBox())!;
      expectInsideHorizontally(nextBox, regionBox, "次へのボタンが紹介の中");
      expectInsideHorizontally((await prevButton(page, locale).boundingBox())!, regionBox, "前へのボタンが紹介の中");

      // Google のログインのボタンの G の印（飾りの img。alt は空）は、ボタンの矩形の中にある。ボタンも画面の中
      const button = loginPageButton(page, locale);
      await expect(button).toBeEnabled();
      const buttonBox = (await button.boundingBox())!;
      const logo = button.locator("img");
      await expect(logo).toHaveCount(1);
      expectInsideHorizontally((await logo.boundingBox())!, buttonBox, "G の印がボタンの中");
      expectInsideHorizontally(buttonBox, { x: 0, width: ZOOM200.width }, "ログインのボタンが画面の中");
    });
  });
}

test("JavaScript を止めると、5枚が縦に積まれ、前後のボタンが無い", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL: baseURL!, javaScriptEnabled: false, viewport: MOBILE });
  try {
    const page = await context.newPage();
    await page.goto("/login?locale=ja");
    await expect(page.locator("html[data-hydrated]")).toHaveCount(0);
    await expect(intro(page, "ja")).toBeVisible();
    await expect(slides(page, "ja")).toHaveCount(SLIDE_COUNT);
    const boxes: { x: number; y: number; width: number; height: number }[] = [];
    for (let i = 0; i < SLIDE_COUNT; i += 1) boxes.push((await slides(page, "ja").nth(i).boundingBox())!);
    for (let i = 1; i < SLIDE_COUNT; i += 1) {
      // 前の枚の下に、同じ左の位置で積まれる
      expect(boxes[i]!.y).toBeGreaterThanOrEqual(boxes[i - 1]!.y + boxes[i - 1]!.height - 1);
      expect(Math.abs(boxes[i]!.x - boxes[0]!.x)).toBeLessThanOrEqual(1);
    }
    await expect(prevButton(page, "ja")).toHaveCount(0);
    await expect(nextButton(page, "ja")).toHaveCount(0);
  } finally {
    await context.close();
  }
});

// ---- ログインへの入口（tasks.md の洗い出しのテーブル、contracts/screens.md の 7） ---------------------------

for (const locale of LOCALES) {
  test.describe(`${locale}: ログインへの入口は /login を経る`, () => {
    test.use({ viewport: MOBILE });

    test("ナビの「ログイン」は、Google のログインを始めずに /login（戻り先は今の画面）へ移り、紹介が出る。ログインすると元の画面に戻る", async ({ page }, testInfo) => {
      await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: SYNTHETIC_USER_NAME });
      await open(page, "/izakayas", { locale });
      await waitForHydration(page);
      // 一覧は、動き出した後に URL へ種が書き込まれる（F13）。戻り先はその URL
      await waitForSeedWritten(page);
      const before = placeOf(page);
      expect(before).toBe(`/izakayas?locale=${locale}&random=${E2E_LIST_SEED}`);
      await navLoginLink(page, locale).click();
      await expect(page).toHaveURL(
        (url) => url.pathname === "/login" && url.searchParams.get("locale") === locale && url.searchParams.get("return_to") === before,
      );
      // その場でログインを始めていない（ログインの途中の印が無い）
      expect(await page.evaluate(() => window.sessionStorage.getItem("login.pending"))).toBeNull();
      await waitForHydration(page);
      await expect(intro(page, locale)).toBeVisible();
      await loginPageButton(page, locale).click();
      await expect(navMypageLink(page, locale)).toBeVisible();
      expect(placeOf(page)).toBe(before);
    });

    test("「旅程表を作成(Googleログイン)」は、Google のログインを始めずに /login（戻り先は作成の画面）へ移り、紹介が出る。ログインすると作成の画面に移る", async ({ page }, testInfo) => {
      const t = INTRO_TEXTS[locale];
      await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: SYNTHETIC_USER_NAME });
      await open(page, "/plans", { locale });
      await waitForHydration(page);
      const create = page.getByRole("main").getByRole("link", { name: t.createPlanLogin, exact: true });
      const returnTo = `/plans/new?locale=${locale}`;
      const href = new URL((await create.getAttribute("href"))!, "http://e2e.invalid");
      expect(href.pathname).toBe("/login");
      expect(href.searchParams.get("locale")).toBe(locale);
      expect(href.searchParams.get("return_to")).toBe(returnTo);
      await create.click();
      await expect(page).toHaveURL(
        (url) => url.pathname === "/login" && url.searchParams.get("locale") === locale && url.searchParams.get("return_to") === returnTo,
      );
      expect(await page.evaluate(() => window.sessionStorage.getItem("login.pending"))).toBeNull();
      await waitForHydration(page);
      await expect(intro(page, locale)).toBeVisible();
      await loginPageButton(page, locale).click();
      await expect(navMypageLink(page, locale)).toBeVisible();
      expect(placeOf(page)).toBe(returnTo);
      await expect(page.getByRole("main").getByLabel(ERROR_NOTICE_TEXTS[locale].planName, { exact: true })).toBeVisible();
    });
  });
}

test.describe("ログイン中に /login を開いたとき（今の振る舞いのまま）", () => {
  test("画面を出さずに return_to へ移り、紹介は出ない", async ({ page }, testInfo) => {
    await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: SYNTHETIC_USER_NAME });
    await open(page, "/", { locale: "ja" });
    await loginViaNav(page, "ja");
    const returnTo = "/contact?locale=ja";
    await page.goto(`/login?locale=ja&return_to=${encodeURIComponent(returnTo)}`);
    await expect(page).toHaveURL((url) => url.pathname + url.search === returnTo);
    await expect(intro(page, "ja")).toHaveCount(0);
    await expect(navMypageLink(page, "ja")).toBeVisible();
  });

  test("return_to が無ければ、その言語のトップへ移り、紹介は出ない", async ({ page }, testInfo) => {
    await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: SYNTHETIC_USER_NAME });
    await open(page, "/contact", { locale: "en" });
    await loginViaNav(page, "en");
    await page.goto("/login?locale=en");
    await expect(page).toHaveURL((url) => url.pathname + url.search === "/?locale=en");
    await expect(intro(page, "en")).toHaveCount(0);
  });
});
