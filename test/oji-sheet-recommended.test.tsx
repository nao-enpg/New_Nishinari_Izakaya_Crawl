// おぢのおすすめの中身（app/components/oji-sheet.tsx の OjiRecommendedView。specs/010-oji-consult の contracts/http.md の 4、
// contracts/screens.md の 2、data-model.md の 5、FR-009〜FR-011、tasks.md T028）。
// Radix の Sheet は portal なので、状態ごとの部品を直接描く（data-model.md の 5）。workerd には DOM が無いので、確かめるのはサーバーの描画だけ
// （test/add-to-plan-form.test.tsx に倣う）。押したときに送らないこと・シートが閉じて移ることは E2E（e2e/oji-consult.spec.ts の T027）で確かめる。
// 合成データだけを使う（店名・旅程表名は架空のもの）。
// F11（specs/011-oji-variety の data-model.md の 5、tasks.md T029）: おすすめの状態は回の並び（rounds）になった。ここは最初の回だけを描く。
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { OjiRecommendedView, type OjiSheetState } from "../app/components/oji-sheet";
import { messages, type Locale } from "../app/i18n";

type RecommendedState = Extract<OjiSheetState, { kind: "recommended" }>;

const SHOPS = [
  { id: 3, name: "架空酒場いち", reason: "合成の理由その1" },
  { id: 11, name: "<b>架空</b>酒場に", reason: "合成の理由<i>その2</i>" },
];

const STATE: RecommendedState = {
  kind: "recommended",
  consultationId: 12,
  reaction: null,
  rounds: [{ kind: "recommended", intro: "合成の前置きだヨ", izakayas: SHOPS }],
  othersLeft: 2,
  othersLoading: false,
  othersError: null,
  plans: [
    { id: 9, name: "合成の旅程表B" },
    { id: 4, name: null },
    { id: 2, name: "   " },
  ],
};

function render(locale: Locale, state: RecommendedState = STATE): string {
  // F14: 「追加」は fetcher で送るので、データの router の中で描く
  const router = createMemoryRouter([{ path: "*", Component: () => <OjiRecommendedView state={state} t={messages[locale]} /> }], {
    initialEntries: [`/izakayas?locale=${locale}`],
  });
  return renderToStaticMarkup(<RouterProvider router={router} />);
}

const escapeForRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\:]/g, "\\$&");

describe("おすすめの「旅程表に追加」（F5 の口へのふつうのフォーム。FR-011）", () => {
  it("フォームは1つで、POST /izakaya_plans?locale=<言語>。欄は izakaya_plan[plan_id] の select だけ（隠し欄・CSRF の値は無い。AddToPlanForm と同じ同じオリジンのふつうのフォーム）", () => {
    const html = render("ja");
    expect(html.match(/<form/g)).toHaveLength(1);
    const form = /<form([^>]*)>/.exec(html)![1]!;
    expect(form).toContain('method="post"');
    expect(form).toContain('action="/izakaya_plans?locale=ja"');
    expect(html).toContain('name="izakaya_plan[plan_id]"');
    expect(html.match(/<select/g)).toHaveLength(1);
    expect(html).not.toContain('type="hidden"');
    expect(html).not.toContain("<input");
    // 英語の画面は locale=en
    expect(render("en")).toContain('action="/izakaya_plans?locale=en"');
  });

  it("店ごとの「追加」は type=submit で、form 属性がフォームの id を指し、izakaya_plan[izakaya_id] で店の番号を送る。読み上げの名前は「追加 + 店名」（見出しを指す）", () => {
    const html = render("ja");
    const formId = /<form[^>]* id="([^"]*)"/.exec(html)![1]!;
    const buttons = [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/g)].filter((m) => m[1]!.includes('name="izakaya_plan[izakaya_id]"'));
    expect(buttons).toHaveLength(2);
    for (const [index, shop] of SHOPS.entries()) {
      const attrs = buttons[index]![1]!;
      expect(attrs).toContain('type="submit"');
      expect(attrs).toContain(`form="${formId}"`);
      expect(attrs).toContain(`value="${shop.id}"`);
      const labelledBy = /aria-labelledby="([^"]*)"/.exec(attrs)![1]!.split(" ");
      expect(labelledBy).toHaveLength(2);
      // 2つ目は店のカードの見出し（店名）
      expect(html).toMatch(new RegExp(`<h4[^>]* id="${escapeForRegExp(labelledBy[1]!)}"`));
      expect(buttons[index]![2]).toContain(">追加<");
    }
  });

  it("旅程表は渡された順（新しい順）。最初は値が空の「旅程表を選択」。名前の無い旅程表は planDisplayName の「名前なし」", () => {
    const html = render("ja");
    const options = [...html.matchAll(/<option([^>]*)>([^<]*)<\/option>/g)].map((m) => [/value="([^"]*)"/.exec(m[1]!)![1], m[2]]);
    expect(options).toEqual([
      ["", "旅程表を選択"],
      ["9", "合成の旅程表B"],
      ["4", "名前なし"],
      ["2", "名前なし"],
    ]);
    const en = render("en");
    expect(en).toContain(">Select Itinerary<");
    expect(en).toContain(">Untitled<");
    expect(en).toContain(">Add<");
  });

  it("旅程表が無い（plans が空）とき: フォーム・選ぶ欄・「追加」の代わりに、旅程表を作る画面（/plans/new。言語を保つ）への案内", () => {
    for (const locale of ["ja", "en"] as const) {
      const html = render(locale, { ...STATE, plans: [] });
      expect(html).not.toContain("<form");
      expect(html).not.toContain("<select");
      expect(html).not.toContain('name="izakaya_plan[izakaya_id]"');
      const link = /<a[^>]* href="\/plans\/new\?locale=([a-z]+)"[^>]*>(.*?)<\/a>/.exec(html);
      expect(link, locale).not.toBeNull();
      expect(link![1]).toBe(locale);
      expect(link![2]).toContain(messages[locale].plans.index.create_plan);
      expect(html).toContain(messages[locale].oji.sheet.no_plans);
    }
  });
});

describe("おすすめの「詳細を見る」（FR-010）", () => {
  it("店ごとに、その店の詳細（/izakayas/:id）へのリンク。言語を保つ。読み上げの名前は「詳細を見る + 店名」", () => {
    for (const locale of ["ja", "en"] as const) {
      const html = render(locale);
      for (const shop of SHOPS) {
        const link = new RegExp(`<a([^>]*) href="/izakayas/${shop.id}\\?locale=${locale}"([^>]*)>(.*?)</a>`).exec(html);
        expect(link, `${locale} ${shop.id}`).not.toBeNull();
        expect(link![3]).toContain(messages[locale].oji.sheet.show_detail);
        const attrs = `${link![1]} ${link![2]}`;
        const labelledBy = /aria-labelledby="([^"]*)"/.exec(attrs)![1]!.split(" ");
        expect(labelledBy).toHaveLength(2);
        expect(html).toMatch(new RegExp(`<h4[^>]* id="${escapeForRegExp(labelledBy[1]!)}"`));
      }
    }
  });
});

describe("おすすめの中身（FR-009）", () => {
  it("店名と理由は文字としてだけ出す（HTML として読まない）", () => {
    const html = render("ja");
    expect(html).toContain("&lt;b&gt;架空&lt;/b&gt;酒場に");
    expect(html).toContain("合成の理由&lt;i&gt;その2&lt;/i&gt;");
    expect(html).not.toContain("<b>");
    expect(html).not.toContain("<i>");
  });

  it("写真の部品（Places UI Kit）と地図を出さない", () => {
    const html = render("ja");
    expect(html).not.toContain("gmp-");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<iframe");
  });
});
