// 問い合わせ（app/routes/contact.tsx）の、画面が動き出す前（サーバーの描画・JavaScript が無いとき）の確かめ
// （specs/007-error-notices の research.md R-07、contracts/screens.md の 3、tasks.md T025）。
// JavaScript が無いときは required のまま（ブラウザ標準の確かめ）で、noValidate・欄の下の理由・aria-invalid は無い。
// 動き出した後の noValidate と、空の欄を送ったときの欄の下の理由・フォーカスは E2E（e2e/error-notices.spec.ts）で確かめる
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { messages } from "../app/i18n";
import Contact from "../app/routes/contact";

function render(url: string): string {
  const router = createMemoryRouter([{ path: "*", Component: Contact }], { initialEntries: [url] });
  return renderToStaticMarkup(<RouterProvider router={router} />);
}

describe("問い合わせ（動き出す前）", () => {
  it.each(["ja", "en"] as const)("%s: フォームに novalidate が無く、2つの欄は required。aria-invalid と理由は無い", (locale) => {
    const html = render(`/contact?locale=${locale}`);
    expect(/<form[^>]*>/.exec(html)![0]).not.toContain("novalidate");
    const email = /<input[^>]*name="entry\.1932653243"[^>]*>/.exec(html)![0];
    const message = /<textarea[^>]*name="entry\.1841024108"[^>]*>/.exec(html)![0];
    for (const tag of [email, message]) {
      expect(tag).toContain('required=""');
      expect(tag).not.toContain('aria-invalid="');
      expect(tag).toMatch(/\bscroll-mt-/);
    }
    expect(html).not.toContain(messages[locale].field_errors.contact_email_blank);
    expect(html).not.toContain(messages[locale].field_errors.contact_message_blank);
  });
});
