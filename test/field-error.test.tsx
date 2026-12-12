// 欄の下の理由（app/components/field-error.tsx。specs/007-error-notices の research.md R-06、contracts/screens.md の 3、tasks.md T009）。
// workerd には DOM が無いので、サーバーの描画で確かめる。
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FieldError } from "../app/components/field-error";

describe("FieldError", () => {
  const html = renderToStaticMarkup(<FieldError id="name-error" message="合成の理由の文" />);

  it("id を持つ（欄の aria-describedby が指す）", () => {
    expect(html).toMatch(/^<p\b[^>]*\bid="name-error"/);
  });

  it("印（△。読み上げない）と文。色だけに頼らない", () => {
    expect(html).toMatch(/<svg\b[^>]*aria-hidden="true"/);
    expect(html).toMatch(/\blucide-triangle-alert\b/);
    expect(html).toContain("合成の理由の文");
  });

  it("誤りの色（text-destructive）", () => {
    expect(html).toMatch(/^<p\b[^>]*class="[^"]*\btext-destructive\b/);
  });

  it("役割は付けない（送った後のフォーカスと aria-describedby で伝える）", () => {
    expect(html).not.toContain("role=");
  });
});
