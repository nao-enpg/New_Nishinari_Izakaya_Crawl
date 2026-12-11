// 旅程表に店を足すフォームと、店のカードの差し込み口（app/components/add-to-plan-form.tsx・izakaya-card.tsx。specs/005-plans の contracts/screens.md の「居酒屋一覧」、
// tasks.md T029・T030）。workerd には DOM が無いので、確かめるのはサーバーの描画だけ（test/izakaya-page.test.tsx に倣う）。
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";

import { AddToPlanForm } from "../app/components/add-to-plan-form";
import { IzakayaCard } from "../app/components/izakaya-card";

function render(url: string, node: React.ReactNode): string {
  return renderToStaticMarkup(<MemoryRouter initialEntries={[url]}>{node}</MemoryRouter>);
}

const PLANS = [
  { id: 9, name: "合成の旅程表B" },
  { id: 4, name: null },
  { id: 2, name: "   " },
  { id: 1, name: "<b>合成</b>" },
];

describe("IzakayaCard の差し込み口（action）", () => {
  const base = { id: 1, name: "架空酒場", placeId: "synthetic-place-0001", tags: [], maps: null };

  it("ReactNode はそのまま出す（ハートの使い方は変えない）", () => {
    const html = render("/izakayas?locale=ja", <IzakayaCard {...base} action={<button>合成のハート</button>} />);
    expect(html).toContain("<button>合成のハート</button>");
  });

  it("関数なら、見出しの id を渡して呼ぶ（見出しの id と一致する）", () => {
    let received = "";
    const html = render(
      "/izakayas?locale=ja",
      <IzakayaCard
        {...base}
        action={(headingId) => {
          received = headingId;
          return <span data-heading={headingId}>差し込み</span>;
        }}
      />,
    );
    expect(received).not.toBe("");
    expect(html).toContain(`<h2 id="${received}"`);
    expect(html).toContain(`aria-labelledby="${received}"`);
    expect(html).toContain("差し込み");
  });

  it("action が無ければ何も足さない", () => {
    expect(render("/izakayas?locale=ja", <IzakayaCard {...base} />)).not.toContain("<form");
  });
});

describe("AddToPlanForm", () => {
  it("POST /izakaya_plans?locale=<言語>。隠し欄に店の番号。最初の項目は値が空の「旅程表を選択」、続けて渡された順。名前の無いものは「名前なし」", () => {
    const html = render("/izakayas?locale=ja", <AddToPlanForm izakayaId={7} headingId=":h:" plans={PLANS} />);
    expect(html).toContain('method="post"');
    expect(html).toContain('action="/izakaya_plans?locale=ja"');
    expect(html).toContain('<input type="hidden" name="izakaya_plan[izakaya_id]" value="7"/>');
    expect(html).toContain('name="izakaya_plan[plan_id]"');
    // 最初の項目は、初めから選ばれている（selected。属性の並びは React 任せ）
    const options = [...html.matchAll(/<option([^>]*)>([^<]*)<\/option>/g)].map((m) => [/value="([^"]*)"/.exec(m[1]!)![1], m[2]]);
    expect(html).toMatch(/<option[^>]*selected[^>]*value=""|<option[^>]*value=""[^>]*selected/);
    expect(options).toEqual([
      ["", "旅程表を選択"],
      ["9", "合成の旅程表B"],
      ["4", "名前なし"],
      ["2", "名前なし"],
      ["1", "&lt;b&gt;合成&lt;/b&gt;"],
    ]);
    expect(html).toContain('type="submit"');
    expect(html).toContain(">追加<");
  });

  it("英語の画面は英語の訳語と locale=en。読み上げの名前は、隠した要素と見出しを指す（option は指さない）", () => {
    const html = render("/izakayas?locale=en", <AddToPlanForm izakayaId={7} headingId=":h:" plans={PLANS} />);
    expect(html).toContain('action="/izakaya_plans?locale=en"');
    expect(html).toContain(">Select Itinerary<");
    expect(html).toContain(">Add<");
    expect(html).toContain(">Untitled<");
    const labelledBy = [...html.matchAll(/aria-labelledby="([^"]*)"/g)].map((m) => m[1]!.split(" "));
    expect(labelledBy).toHaveLength(2);
    for (const ids of labelledBy) {
      expect(ids).toHaveLength(2);
      expect(ids[1]).toBe(":h:");
    }
    // 1つ目（プルダウン）が指す要素は、見た目は隠した「Select Itinerary」
    expect(html).toMatch(new RegExp(`<span id="${labelledBy[0]![0]!.replace(/[:]/g, "\\$&")}" class="sr-only">Select Itinerary</span>`));
    expect(html).not.toContain("<option id=");
  });
});
