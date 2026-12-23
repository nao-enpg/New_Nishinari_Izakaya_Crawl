// トップ（specs/001-foundation/spec.md の US1 シナリオ1・2・6、FR-002・FR-004・FR-014、contracts/locale.md）。
// 文言は台帳（docs/legacy/source/locales/views.*.yml、docs/legacy/screens.md S00・S01）から起こした。
// F9 からフッターは無い（2026-12-15 Nao が関門2で決めた。FR-021、C-031）。お問い合わせ・利用規約・プライバシーポリシーへのリンクは
// ログインの画面とマイページの一番下へ移した（e2e/legal-links.spec.ts）。X の共有と © は、どの画面にも出さない。
// F9（specs/009-design-refresh の FR-009・FR-010、contracts/screens.md の 1〜3、tasks.md T019）から、ヘッダーはサイト名と言語の切り替えだけで、
// ログインはナビの「ログイン」（/login へのふつうのリンク）。Google のロゴ（飾り。D-028）は /login のボタンにだけ出る（e2e/auth.spec.ts で確かめる）。
// トップは、上にネオンの写真（今の写真。スマホで画面の高さの 65% 程度）、その下側に見出しと説明、その下に入口の2枚。
// 入口の2枚は、今までのビール（呑みに行く）と乾杯（呑み計画を立てる）の写真のカード（2026-12-15 Nao が関門2で決めた。tasks.md T049）。
import type { Page } from "@playwright/test";

import { expect, open, test, type Locale } from "./fixtures";
import { expectNoShareOrCopyright, LEGAL_LINK_TEXTS } from "./helpers/legal-links";
import { mainNav, NAV_TEXTS } from "./helpers/login";

interface TopTexts {
  siteName: string;
  login: string;
  description: string;
  izakaya: string;
  izakayaDescription: string;
  plan: string;
  planDescription: string;
}

const TEXTS: Record<Locale, TopTexts> = {
  ja: {
    siteName: "西成泥酔旅行",
    login: "Googleログイン",
    // 「最高の居酒屋情報を提供します」の前で改行（C-044）。getByText は改行も空白1つにそろえて比べる
    description: "大阪西成で飲み歩きするあなたに\n最高の居酒屋情報を提供します",
    izakaya: "呑みに行く",
    izakayaDescription: "行きたい居酒屋を検索できます",
    plan: "呑み計画を立てる",
    planDescription: "最高の飲み歩き計画を作れます",
  },
  en: {
    siteName: "Nishinari Izakaya Crawl",
    login: "Google Login",
    description: "Providing the best izakaya information for you to izakaya crawl in Osaka Nishinari",
    izakaya: "Go Drinking",
    izakayaDescription: "You can search for the izakaya you want to go to",
    plan: "Make a Drinking Plan",
    planDescription: "You can create the best izakaya crawl plan",
  },
};

/** 今までのフッターにあった文言（©サイト名と、X の共有の本文のタグ）。F9 からどこにも出さない（FR-021） */
const FORMER_FOOTER_TEXTS: Record<Locale, { copyright: string; tag: string }> = {
  ja: { copyright: "©西成泥酔旅行", tag: "#西成泥酔旅行" },
  en: { copyright: "©Nishinari Izakaya Crawl", tag: "#Nishinari_Izakaya_Crawl" },
};

/** 画面の中の写真の出どころ（CSS の背景の画像と、<img> の src・srcset）を、改行でつないで返す */
async function photoSources(page: Page): Promise<string> {
  return page.evaluate(() =>
    [
      ...[...document.querySelectorAll<HTMLElement>("body *")].map((element) => getComputedStyle(element).backgroundImage).filter((value) => value !== "none"),
      ...[...document.querySelectorAll<HTMLImageElement | HTMLSourceElement>("img, source")].flatMap((element) => [
        element.getAttribute("src") ?? "",
        element.getAttribute("srcset") ?? "",
        element instanceof HTMLImageElement ? element.currentSrc : "",
      ]),
    ]
      .filter((value) => value !== "")
      .join("\n"),
  );
}

async function expectTop(page: Page, locale: Locale) {
  const t = TEXTS[locale];
  await expect(page.locator("html")).toHaveAttribute("lang", locale);

  // ヘッダー（FR-002。F9 から、サイト名と言語の切り替えだけ。FR-009）
  const header = page.getByRole("banner");
  await expect(header.getByRole("link", { name: t.siteName, exact: true })).toHaveAttribute("href", `/?locale=${locale}`);
  await expect(header.getByRole("link", { name: "JP", exact: true })).toBeVisible();
  await expect(header.getByRole("link", { name: "EN", exact: true })).toBeVisible();
  // ヘッダーの中に、Google のログインのリンク（ロゴつき）は無い
  await expect(header.getByRole("link", { name: t.login, exact: true })).toHaveCount(0);
  // ログインはナビの「ログイン」で、/login へのふつうのリンク（言語を保つ。contracts/screens.md の 2・7）。
  // 戻り先は今の画面のパスとクエリ（app/lib/nav-items.ts。data-model.md の 2）。言語の指定の無い `/` で開くと `/` になる
  const login = mainNav(page, locale).getByRole("link", { name: NAV_TEXTS[locale].login, exact: true });
  await expect(login).toBeVisible();
  const href = new URL((await login.getAttribute("href"))!, "http://e2e.invalid");
  expect(href.pathname).toBe("/login");
  expect(href.searchParams.get("locale")).toBe(locale);
  const place = new URL(page.url());
  expect(href.searchParams.get("return_to")).toBe(place.pathname + place.search);

  // 見出し（Q-007: どちらの言語でも英語。日本語の画面では、その部分の言語を英語と示す）
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText("Welcome to DEEP OSAKA");
  if (locale === "ja") await expect(heading).toHaveAttribute("lang", "en");

  // 説明とカード2枚（FR-014）。カードのリンクの名前は aria-label（izakaya・plan の訳語）
  const main = page.getByRole("main");
  await expect(main.getByText(t.description, { exact: true })).toBeVisible();
  // 写真はカードの CSS の背景（写真が届く前に文字が出る。F1 の SC-006・R-18）。呑みに行くはビール、呑み計画を立てるは乾杯（T049）
  const cards = [
    { name: t.izakaya, description: t.izakayaDescription, href: `/izakayas?locale=${locale}`, photo: /\/images\/beer\.(avif|jpg)/ },
    { name: t.plan, description: t.planDescription, href: `/plans?locale=${locale}`, photo: /\/images\/cheers\.(avif|jpg)/ },
  ];
  for (const card of cards) {
    const link = main.getByRole("link", { name: card.name, exact: true });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", card.href);
    await expect(link.getByRole("heading", { level: 2 })).toHaveText(card.name);
    await expect(link).toContainText(card.description);
    // 説明は aria-describedby で読み上げる（今のまま。contracts/screens.md の 3）
    await expect(link).toHaveAccessibleDescription(card.description);
    // カードの写真（カードか、その中の要素の CSS の背景）。T049
    const cardBackgrounds = await link.evaluate((el) =>
      [el, ...el.querySelectorAll<HTMLElement>("*")]
        .map((element) => getComputedStyle(element).backgroundImage)
        .filter((value) => value !== "none")
        .join("\n"),
    );
    expect(cardBackgrounds).toMatch(card.photo);
    // 写真の上の名前と説明は、半透明の暗い地（--photo-scrim）の上に載せる（写真が白でも黒でも読める。比は test/node/contrast.test.ts）。
    // 名前から上へたどって最初に地の色を持つ要素（カードの中）が --photo-scrim の地で、説明もその中にある
    const scrim = await link.evaluate((el) => {
      const heading = el.querySelector("h2");
      const probe = document.createElement("span");
      document.body.append(probe);
      probe.style.backgroundColor = "var(--photo-scrim)";
      const scrimColor = getComputedStyle(probe).backgroundColor;
      probe.remove();
      let panel: Element | null = heading?.parentElement ?? null;
      while (panel && panel !== el && getComputedStyle(panel).backgroundColor === "rgba(0, 0, 0, 0)") panel = panel.parentElement;
      const description = document.getElementById(el.getAttribute("aria-describedby") ?? "");
      return {
        panelColor: panel && panel !== el ? getComputedStyle(panel).backgroundColor : null,
        scrimColor,
        describedInPanel: Boolean(panel && panel !== el && description && panel.contains(description)),
      };
    });
    expect(scrim.panelColor, `名前の地が --photo-scrim でない: ${JSON.stringify(scrim)}`).toBe(scrim.scrimColor);
    expect(scrim.describedInPanel, "説明が名前と同じ半透明の地の上に無い").toBe(true);
    // カードに光と影は付けない（docs/design.md の 2・4。フォーカスしていないとき）
    expect(await link.evaluate((el) => getComputedStyle(el).boxShadow)).toBe("none");
  }

  // フッターは無い（FR-021、C-031）。X の共有のリンク・X のロゴ・©（コピーライト）も無い
  await expectNoShareOrCopyright(page);
  for (const text of Object.values(FORMER_FOOTER_TEXTS[locale])) await expect(page.getByText(text)).toHaveCount(0);
  // お問い合わせ・利用規約・プライバシーポリシーへのリンクは、トップには無い（ログインの画面とマイページの一番下だけ。e2e/legal-links.spec.ts）
  const legal = LEGAL_LINK_TEXTS[locale];
  for (const name of [legal.contact, legal.terms, legal.privacy]) {
    await expect(page.getByRole("link", { name, exact: true })).toHaveCount(0);
  }
}

test.describe("トップ（/）", () => {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`言語の指定が無いと日本語（${colorScheme}）`, async ({ page }) => {
      const response = await open(page, "/", { colorScheme });
      expect(response?.status()).toBe(200);
      await expectTop(page, "ja");
    });

    test(`?locale=en で英語（${colorScheme}）`, async ({ page }) => {
      const response = await open(page, "/", { locale: "en", colorScheme });
      expect(response?.status()).toBe(200);
      await expectTop(page, "en");
    });
  }

  for (const colorScheme of ["light", "dark"] as const) {
    test(`キーボードでカードに移ると、写真の上でも見える2色の輪が出る（${colorScheme}）`, async ({ page }) => {
      await open(page, "/", { colorScheme });
      const card = page.getByRole("main").getByRole("link", { name: TEXTS.ja.izakaya, exact: true });
      // Tab でカードまで進む（ヘッダーのサイト名・言語、ナビの後）
      for (let i = 0; i < 15 && !(await card.evaluate((el) => el === document.activeElement)); i++) {
        await page.keyboard.press("Tab");
      }
      await expect(card).toBeFocused();
      // 入口のカードは写真のカード（T049）。フォーカスの輪は、シアン（--ring）の 2px の輪（outline）と、カードとの間の 2px の隙間を
      // 地の色（--background）に塗った box-shadow の2色（research.md R-07、docs/design.md の 5。WCAG の技法 C40）。
      // 隙間が地の色に固まるので、輪はカードの写真の明るさに左右されない。3:1 の確かめは e2e/contrast.spec.ts
      const ring = await card.evaluate((el) => {
        const style = getComputedStyle(el);
        // 比べる色を、同じ変数を使った要素から読む（ブラウザの色の表し方に合わせるため）
        const probe = document.createElement("span");
        document.body.append(probe);
        probe.style.color = "var(--ring)";
        const ringColor = getComputedStyle(probe).color;
        probe.style.color = "var(--background)";
        const gapColor = getComputedStyle(probe).color;
        probe.remove();
        return {
          style: style.outlineStyle,
          width: style.outlineWidth,
          offset: style.outlineOffset,
          color: style.outlineColor,
          shadow: style.boxShadow,
          ringColor,
          gapColor,
        };
      });
      expect(ring.style, JSON.stringify(ring)).toBe("solid");
      expect(ring.width, JSON.stringify(ring)).toBe("2px");
      expect(ring.offset, JSON.stringify(ring)).toBe("2px");
      expect(ring.color, JSON.stringify(ring)).toBe(ring.ringColor);
      // 隙間（outline-offset の 2px）を地の色で塗る広がり 2px の box-shadow
      expect(ring.shadow, JSON.stringify(ring)).toContain(`${ring.gapColor} 0px 0px 0px 2px`);
    });
  }

  test("?locale=ja で日本語", async ({ page }) => {
    await open(page, "/", { locale: "ja" });
    await expectTop(page, "ja");
  });

  test("背景は写真（AVIF と JPEG、幅 1280 と 2560 から選ぶ）", async ({ page }) => {
    await open(page, "/");
    // 写真は CSS の背景か <img>（<picture>）のどちらで出してもよい（F9。今のネオンの写真。contracts/screens.md の 3）
    const backgrounds = await photoSources(page);
    expect(backgrounds).toMatch(/\/images\/top-(1280|2560)\.(avif|jpg)/);
    // 入口のカードは、今までのビールと乾杯の写真（T049。contracts/screens.md の 3）
    expect(backgrounds).toMatch(/\/images\/beer\.(avif|jpg)/);
    expect(backgrounds).toMatch(/\/images\/cheers\.(avif|jpg)/);
  });
});

// 写真の高さ（F9。FR-010、contracts/screens.md の 3: スマホで画面の高さの 65% 程度。55〜75% を許す）
test.describe("トップの写真（スマホの幅 390×844）", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  for (const locale of ["ja", "en"] as const) {
    test(`${locale}: ネオンの写真（top-*）の高さが、画面の高さの 55〜75%`, async ({ page }) => {
      await open(page, "/", { locale, colorScheme: "dark" });
      // 今のネオンの写真（/images/top-*）を出している要素（CSS の背景か <img>）のうち、いちばん高いもの
      const ratio = await page.evaluate(() => {
        const elements = [...document.querySelectorAll<HTMLElement>("body *")].filter((element) => {
          if (/\/images\/top-/.test(getComputedStyle(element).backgroundImage)) return true;
          return element instanceof HTMLImageElement && /\/images\/top-/.test(element.currentSrc || element.getAttribute("src") || "");
        });
        const heights = elements.map((element) => element.getBoundingClientRect().height);
        return heights.length === 0 ? null : Math.max(...heights) / window.innerHeight;
      });
      expect(ratio, "ネオンの写真の要素が無い").not.toBeNull();
      expect(ratio!).toBeGreaterThanOrEqual(0.55);
      expect(ratio!).toBeLessThanOrEqual(0.75);
    });
  }
});

// トップの説明は、日本語は「最高の居酒屋情報を提供します」の前で改行して、ちょうど2行（C-044。2026-12-23 Nao）。
// iPhone の幅（SE の 320 から Pro Max の 430）で、どちらの行もさらに折り返さないことを確かめる。英語は改行を入れない（上の expectTop で1文のまま出ることを確かめる）
test.describe("トップの説明の行（スマホの幅）", () => {
  for (const width of [320, 375, 390, 430]) {
    test(`ja: 幅 ${width} で2行、2行目は「最高の居酒屋情報を提供します」`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await open(page, "/", { colorScheme: "dark" });
      const description = page.getByRole("main").getByText(TEXTS.ja.description, { exact: true });
      await expect(description).toBeVisible();
      const lines = await description.evaluate((element) => {
        // 文字ごとの位置から、行ごとの文字を集める（改行の文字は飛ばす）
        const text = element.firstChild!;
        const rows = new Map<number, string>();
        for (let i = 0; i < (text.textContent ?? "").length; i++) {
          const char = text.textContent![i]!;
          if (char === "\n") continue;
          const range = document.createRange();
          range.setStart(text, i);
          range.setEnd(text, i + 1);
          const top = Math.round(range.getBoundingClientRect().top);
          rows.set(top, (rows.get(top) ?? "") + char);
        }
        return [...rows.entries()].sort(([a], [b]) => a - b).map(([, row]) => row);
      });
      expect(lines).toEqual(["大阪西成で飲み歩きするあなたに", "最高の居酒屋情報を提供します"]);
    });
  }
});
