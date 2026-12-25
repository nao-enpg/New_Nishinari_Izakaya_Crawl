// フラッシュ（specs/001-foundation/research.md R-08、contracts/http.md の Cookie、data-model.md の Flash、FR-003・FR-034）。
// Cookie には「種類:文言のキー」だけを入れる。知らない種類・キー・壊れた値は「なし」にする。
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";

import { FlashArea } from "../app/components/flash-area";
import { FlashMessage } from "../app/components/flash-message";
import { FIELD_FLASH_KEYS } from "../app/lib/flash";
import { clearFlashCookie, consumeFlash, FLASH_MESSAGE_KEYS, FLASH_TYPES, readFlash, serializeFlash } from "../app/lib/flash.server";

// テストでは任意のキーを許す（F1 の辞書の flash.messages は空）
const KEYS = ["logout", "login"] as const;

describe("Cookie の読み書き（data-model.md の Flash.type・Flash.key）", () => {
  it("種類は success・danger・notice・alert の4つ", () => {
    expect(FLASH_TYPES).toEqual(["success", "danger", "notice", "alert"]);
  });

  it("書く: 種類:キー と、決まった属性", () => {
    expect(serializeFlash({ type: "success", key: "logout" })).toBe(
      "flash=success:logout; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=60",
    );
  });

  it("消す: Max-Age=0", () => {
    expect(clearFlashCookie()).toBe("flash=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0");
  });

  it.each(FLASH_TYPES)("読む: %s:logout", (type) => {
    expect(readFlash(`flash=${type}:logout`, KEYS)).toEqual({ type, key: "logout" });
  });

  it("ほかの Cookie と並んでいても読む", () => {
    expect(readFlash("_ga=GA1.1.1; flash=danger:login; theme=x", KEYS)).toEqual({ type: "danger", key: "login" });
  });

  it.each([
    [null],
    [""],
    ["other=1"],
    ["flash="],
    ["flash=success"],
    ["flash=success:"],
    ["flash=:logout"],
    ["flash=info:logout"],
    ["flash=SUCCESS:logout"],
    ["flash=success:unknown"],
    ["flash=success:logout:extra"],
    ["flash=success:__proto__"],
    ["flash=success:toString"],
    ["flash=%E3%81%82"],
    ["flash=success:%ZZ"],
  ])("知らない値・壊れた値は「なし」: %s", (cookie) => {
    expect(readFlash(cookie, KEYS)).toBeNull();
  });

  it("許すキーの一覧が空なら、どの値も「なし」（F1 の辞書の flash.messages は空）", () => {
    expect(readFlash("flash=success:logout", [])).toBeNull();
  });
});

describe("読んだ応答で Cookie を消す（consumeFlash）", () => {
  it("正しい値: 読んで、消す", () => {
    const request = new Request("https://example.com/", { headers: { cookie: "flash=notice:logout" } });
    expect(consumeFlash(request, KEYS)).toEqual({ flash: { type: "notice", key: "logout" }, setCookie: clearFlashCookie() });
  });

  it("壊れた値: 出さないが、消す", () => {
    const request = new Request("https://example.com/", { headers: { cookie: "flash=bad" } });
    expect(consumeFlash(request, KEYS)).toEqual({ flash: null, setCookie: clearFlashCookie() });
  });

  it("Cookie が無いときは、何もしない", () => {
    expect(consumeFlash(new Request("https://example.com/"), KEYS)).toEqual({ flash: null, setCookie: null });
  });
});

function renderFlash(type: (typeof FLASH_TYPES)[number], locale = "ja") {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[`/?locale=${locale}`]}>
      <FlashMessage type={type} message="テストの文言" />
    </MemoryRouter>,
  );
}

function rootTag(html: string): string {
  return html.match(/^<[^>]+>/)?.[0] ?? "";
}

describe("表示（FR-003・FR-034。色だけに頼らない）", () => {
  it.each([
    ["success", "status"],
    ["notice", "status"],
    ["danger", "alert"],
    ["alert", "alert"],
  ] as const)("%s の読み上げの役割は %s", (type, role) => {
    expect(rootTag(renderFlash(type))).toContain(`role="${role}"`);
  });

  it("種類ごとに、印（アイコン）と色が違う", () => {
    const icons = new Set<string>();
    const colors = new Set<string>();
    for (const type of FLASH_TYPES) {
      const html = renderFlash(type);
      const icon = html.match(/<svg\b[^>]*class="([^"]*)"/)?.[1] ?? "";
      expect(icon, type).toMatch(/\blucide-[a-z-]+/);
      icons.add(icon.match(/\blucide-(?!react)[a-z-]+/g)!.join(" "));
      colors.add(rootTag(html).match(/class="([^"]*)"/)?.[1] ?? "");
    }
    expect(icons.size).toBe(4);
    expect(colors.size).toBe(4);
  });

  it("印は読み上げない（aria-hidden）", () => {
    expect(renderFlash("success")).toMatch(/<svg\b[^>]*aria-hidden="true"/);
  });

  it("文言と、表示言語の種類の名前（flash.types）を出す", () => {
    const ja = renderFlash("danger", "ja");
    const en = renderFlash("danger", "en");
    expect(ja).toContain("テストの文言");
    expect(ja).not.toBe(en);
  });
});

// 欄の下に出す Cookie のフラッシュ（specs/007-error-notices の research.md S-02 の A・R-08、contracts/http.md の 4、contracts/screens.md の 1、tasks.md T018・T024）
describe("欄の下に出すフラッシュ（FIELD_FLASH_KEYS）", () => {
  it("izakaya_plans_plan_required は、欄の下に出すキー。本番の許すキーにあり、Cookie から読める", () => {
    expect(FIELD_FLASH_KEYS).toEqual(["izakaya_plans_plan_required"]);
    expect(FLASH_MESSAGE_KEYS).toContain("izakaya_plans_plan_required");
    expect(readFlash("flash=alert:izakaya_plans_plan_required", FLASH_MESSAGE_KEYS)).toEqual({ type: "alert", key: "izakaya_plans_plan_required" });
  });

  function renderArea(serverFlash: Parameters<typeof FlashArea>[0]["serverFlash"], locale = "ja"): string {
    return renderToStaticMarkup(
      <MemoryRouter initialEntries={[`/?locale=${locale}`]}>
        <FlashArea serverFlash={serverFlash} />
      </MemoryRouter>,
    );
  }

  it("ヘッダーの下の知らせ（FlashArea）は、欄の下に出すキーを出さない", () => {
    expect(renderArea({ type: "alert", key: "izakaya_plans_plan_required", id: "x" })).toBe("");
  });

  it("ほかのキーは今どおり出す（知らせが無ければ何も出さない）", () => {
    const html = renderArea({ type: "danger", key: "izakaya_plans_create_failure", id: "x" });
    expect(html).toContain('role="alert"');
    expect(html).toContain("追加に失敗しました。");
    expect(renderArea(null)).toBe("");
  });

  // 閉じるボタン（2026-12-25 Nao。差分台帳 C-055）。押したとき・5 秒・移動で消えることは E2E（e2e/auth.spec.ts）
  it("閉じるボタン（「閉じる」）は、画面が動き出す前は場所だけ取って見せない。role は文の要素にだけ付く", () => {
    const html = renderArea({ type: "success", key: "oauth_login_success", id: "x" });
    expect(html).toContain('aria-label="閉じる"');
    expect(html).toMatch(/<button[^>]*class="[^"]*\binvisible\b[^"]*"[^>]*aria-label="閉じる"|<button[^>]*aria-label="閉じる"[^>]*class="[^"]*\binvisible\b/);
    expect(html).toMatch(/<p role="status"[^>]*>.*Googleアカウントでログインしました.*<\/p>/);
    expect(renderArea({ type: "success", key: "oauth_login_success", id: "x" }, "en")).toContain('aria-label="Close"');
  });
});
