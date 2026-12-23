// 問い合わせ・利用規約・プライバシーポリシー（specs/001-foundation/spec.md の US2 シナリオ1〜5・US1 シナリオ7、
// FR-015・FR-016、docs/legacy/screens.md S08〜S10、D-026、C-010、Q-003・Q-006）。
// 問い合わせの送信先・方法・項目の名前は docs/legacy/source/static_pages/contact.html.erb と同じ。
// 送信は Google に届けず、送ろうとした要求を捕まえて確かめる。
import type { Page } from "@playwright/test";

import { expect, open, test, type Locale } from "./fixtures";
import { waitForHydration } from "./helpers/login";

const FORM_ACTION =
  "https://docs.google.com/forms/u/0/d/e/1FAIpQLSd8a11-VnHmqE0l8xtahEgiXjxIQtHs3B3UoiC3n4ogBLdUmQ/formResponse";
const EMAIL_FIELD = "entry.1932653243";
const MESSAGE_FIELD = "entry.1841024108";

const CONTACT_TEXTS: Record<Locale, { heading: string; email: string; message: string; submit: string; emailBlank: string; messageBlank: string }> = {
  ja: {
    heading: "お問い合わせ",
    email: "メールアドレス",
    message: "お問い合わせ内容",
    submit: "送信",
    // 欄の下の理由（F7 の field_errors.contact_*。JavaScript があるときだけ）
    emailBlank: "メールアドレスを入力してください",
    messageBlank: "お問い合わせ内容を入力してください",
  },
  en: {
    heading: "Contact form",
    email: "E-mail address",
    message: "Content of inquiry",
    submit: "Send",
    emailBlank: "Please enter your email address",
    messageBlank: "Please enter your inquiry",
  },
};

/** 送信先への POST を捕まえて、Google には送らずに中身を返す */
async function captureSubmission(page: Page) {
  const submitted = new Promise<{ url: string; method: string; body: URLSearchParams }>((resolve) => {
    void page.route(`${FORM_ACTION}**`, async (route) => {
      const request = route.request();
      resolve({ url: request.url(), method: request.method(), body: new URLSearchParams(request.postData() ?? "") });
      await route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>sent</title>" });
    });
  });
  return submitted;
}

test.describe("問い合わせ（/contact）", () => {
  for (const locale of ["ja", "en"] as const) {
    test(`見出し・項目名・ボタン（${locale}）`, async ({ page }) => {
      const t = CONTACT_TEXTS[locale];
      const response = await open(page, "/contact", { locale });
      expect(response?.status()).toBe(200);
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(t.heading);

      // 項目名と入力欄が結び付いている（D-026）
      const email = page.getByLabel(t.email, { exact: true });
      const message = page.getByLabel(t.message, { exact: true });
      await expect(email).toHaveAttribute("name", EMAIL_FIELD);
      await expect(email).toHaveAttribute("type", "text"); // 現行の text_field_tag と同じ
      await expect(email).toHaveAttribute("placeholder", "example@mail.co.jp");
      await expect(email).toHaveAttribute("autocomplete", "email"); // ブラウザの自動入力（D-027）
      await expect(email).toHaveAttribute("required", "");
      await expect(message).toHaveAttribute("name", MESSAGE_FIELD);
      await expect(message).toHaveAttribute("required", "");
      await expect(page.getByRole("button", { name: t.submit, exact: true })).toBeVisible();

      // 項目名を押すと、その入力欄に移る
      await page.getByText(t.email, { exact: true }).click();
      await expect(email).toBeFocused();
      await page.getByText(t.message, { exact: true }).click();
      await expect(message).toBeFocused();

      // フォームの送信先と方法（言語の指定は送信先に付けない）
      const form = page.locator("form");
      await expect(form).toHaveCount(1);
      await expect(form).toHaveAttribute("action", FORM_ACTION);
      await expect(form).toHaveAttribute("method", "post");

      // フッターは無い（F9 から、どの画面にも出さない。FR-021、C-031）
      await expect(page.getByRole("contentinfo")).toHaveCount(0);
    });
  }

  for (const javaScriptEnabled of [true, false]) {
    test.describe(`JavaScript ${javaScriptEnabled ? "あり" : "なし"}`, () => {
      test.use({ javaScriptEnabled });

      test("2つの欄を入れて送ると、現行と同じ送信先と項目に送られる", async ({ page }) => {
        const submitted = captureSubmission(page);
        await open(page, "/contact", { locale: "en" });
        await page.getByLabel("E-mail address", { exact: true }).fill("someone@example.com");
        await page.getByLabel("Content of inquiry", { exact: true }).fill("テストの問い合わせ");
        await page.getByRole("button", { name: "Send", exact: true }).click();

        const { url, method, body } = await submitted;
        expect(url).toBe(FORM_ACTION);
        expect(method).toBe("POST");
        expect([...body.keys()].sort()).toEqual([EMAIL_FIELD, MESSAGE_FIELD].sort());
        expect(body.get(EMAIL_FIELD)).toBe("someone@example.com");
        expect(body.get(MESSAGE_FIELD)).toBe("テストの問い合わせ");
      });
    });
  }

  test("JavaScript があるとき: どちらかの欄が空（前後の空白だけを含む）だと送られず、空の欄の下に理由が出てフォーカスが移る（ブラウザ標準の確かめは使わない。F7 の R-07）", async ({ page }) => {
    let sent = false;
    await page.route(`${FORM_ACTION}**`, async (route) => {
      sent = true;
      await route.abort();
    });
    await open(page, "/contact");
    await waitForHydration(page);
    const t = CONTACT_TEXTS.ja;
    const email = page.getByLabel(t.email, { exact: true });
    const message = page.getByLabel(t.message, { exact: true });
    const submit = page.getByRole("button", { name: t.submit, exact: true });
    await expect(page.locator("form")).toHaveAttribute("novalidate", "");

    /** 欄の下の理由（aria-describedby が指す要素の文）。理由が無ければ null */
    async function reasonOf(field: typeof email): Promise<string | null> {
      if ((await field.getAttribute("aria-invalid")) !== "true") return null;
      const id = ((await field.getAttribute("aria-describedby")) ?? "").split(" ")[0]!;
      return (await page.locator(`[id="${id}"]`).textContent())?.trim() ?? "";
    }

    // 両方空: 両方の欄の下に理由、フォーカスはメール（上の欄）
    await submit.click();
    await expect(email).toHaveAttribute("aria-invalid", "true");
    expect(await reasonOf(email)).toBe(t.emailBlank);
    expect(await reasonOf(message)).toBe(t.messageBlank);
    await expect(email).toBeFocused();

    // メールだけ入れ、メッセージは空白だけ: メッセージだけに理由、フォーカスはメッセージ
    await email.fill("someone@example.com");
    await message.fill("  \n ");
    await submit.click();
    await expect(email).not.toHaveAttribute("aria-invalid", "true");
    await expect(message).toHaveAttribute("aria-invalid", "true");
    expect(await reasonOf(message)).toBe(t.messageBlank);
    await expect(message).toBeFocused();
    await expect(page.getByText(t.emailBlank)).toHaveCount(0);
    // フォームの上・帯の知らせは無い
    await expect(page.getByRole("alert")).toHaveCount(0);

    await expect(page).toHaveURL(/\/contact$/);
    expect(sent).toBe(false);
  });

  test("JavaScript が無いとき: どちらかの欄が空だと、ブラウザ標準の確かめで送られない（欄の下の理由は出ない）", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
    let sent = false;
    await context.route(
      (url) => url.hostname !== "localhost" && url.hostname !== "127.0.0.1",
      async (route) => {
        if (route.request().url().startsWith(FORM_ACTION)) sent = true;
        await route.abort("blockedbyclient");
      },
    );
    const page = await context.newPage();
    try {
      await page.goto("/contact");
      await expect(page.locator("form")).not.toHaveAttribute("novalidate", /.*/);
      const email = page.getByLabel("メールアドレス", { exact: true });
      const message = page.getByLabel("お問い合わせ内容", { exact: true });

      await page.getByRole("button", { name: "送信", exact: true }).click();
      expect(await email.evaluate((element: HTMLInputElement) => element.validity.valueMissing)).toBe(true);

      await email.fill("someone@example.com");
      await page.getByRole("button", { name: "送信", exact: true }).click();
      expect(await message.evaluate((element: HTMLTextAreaElement) => element.validity.valueMissing)).toBe(true);

      await expect(page).toHaveURL(/\/contact$/);
      expect(sent).toBe(false);
      await expect(page.getByText(CONTACT_TEXTS.ja.emailBlank)).toHaveCount(0);
      await expect(page.getByText(CONTACT_TEXTS.ja.messageBlank)).toHaveCount(0);
    } finally {
      await context.close();
    }
  });
});

const DOCUMENTS = [
  {
    name: "利用規約",
    path: "/terms",
    heading: "利用規約",
    // 現行の本文の最初と最後の条と、C-010 の追記（Google マップ・Firebase・Cloudflare）と、A-008 の追記（F23 のクチコミ）
    sections: ["第1条（適用）", "第10条（一般条項）", "第11条（外部サービス）", "第13条（クチコミ）"],
    mentions: ["Google マップ", "Firebase Authentication", "Cloudflare"],
  },
  {
    name: "プライバシーポリシー",
    path: "/privacy_policy",
    heading: "プライバシーポリシー",
    sections: ["お客様から取得する情報", "アクセス解析ツール", "外部サービスの利用", "クチコミ", "お問い合わせ"],
    mentions: ["Google マップ", "Firebase Authentication", "Cloudflare"],
  },
] as const;

for (const document of DOCUMENTS) {
  test.describe(`${document.name}（${document.path}）`, () => {
    for (const locale of ["ja", "en"] as const) {
      test(`本文は日本語で、lang="ja" の要素で囲まれ、C-010 の追記がある（${locale} の画面）`, async ({ page }) => {
        const response = await open(page, document.path, { locale });
        expect(response?.status()).toBe(200);
        // 枠（ヘッダーなど）は表示中の言語、本文は日本語（Q-006）
        await expect(page.locator("html")).toHaveAttribute("lang", locale);
        const body = page.locator('main [lang="ja"]').first();
        await expect(body).toBeVisible();
        await expect(body.getByRole("heading", { level: 1 })).toHaveText(document.heading);
        for (const section of document.sections) {
          await expect(body.getByRole("heading", { level: 2, name: section, exact: true })).toBeVisible();
        }
        for (const mention of document.mentions) {
          await expect(body.getByText(mention).first()).toBeVisible();
        }
        await expect(page.getByRole("contentinfo")).toHaveCount(0);
      });
    }
  });
}
