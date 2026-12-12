// 旅程表に店を足す、一覧の上の共有のフォームと、カードの「追加」ボタン（app/components/add-to-plan-form.tsx）と、店のカードの差し込み口（izakaya-card.tsx）。
// specs/005-plans の contracts/screens.md の「居酒屋一覧」、tasks.md T029・T030・T070。workerd には DOM が無いので、確かめるのはサーバーの描画だけ（test/izakaya-page.test.tsx に倣う）。
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";

import { AddToPlanButton, AddToPlanForm } from "../app/components/add-to-plan-form";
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

describe("AddToPlanForm（一覧の上の共有のフォーム）", () => {
  it("POST /izakaya_plans?locale=<言語>。id が付く。最初の項目は値が空の「旅程表を選択」、続けて渡された順。名前の無いものは「名前なし」。ほかの入力の欄・required は無い", () => {
    const html = render("/izakayas?locale=ja", <AddToPlanForm formId=":f:" plans={PLANS} />);
    expect(html).toContain('id=":f:"');
    expect(html).toContain('method="post"');
    expect(html).toContain('action="/izakaya_plans?locale=ja"');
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
    // フォームの中の入力の欄は select だけ（店の番号の隠し欄・ボタンは無い）
    expect(html).not.toContain('type="hidden"');
    expect(html).not.toContain("<button");
    expect(html).not.toContain("<input");
    expect(html.match(/<select/g)).toHaveLength(1);
    expect(html).not.toContain("required");
  });

  it("読み上げの名前は、見た目は隠した label「旅程表を選択」（htmlFor が select の id）", () => {
    const html = render("/izakayas?locale=ja", <AddToPlanForm formId=":f:" plans={PLANS} />);
    const label = /<label for="([^"]*)" class="[^"]*sr-only[^"]*">旅程表を選択<\/label>/.exec(html);
    expect(label).not.toBeNull();
    expect(html).toMatch(new RegExp(`<select[^>]* id="${label![1]!.replace(/[:]/g, "\\$&")}"`));
    expect(html).not.toContain("aria-labelledby");
  });

  it("英語の画面は英語の訳語と locale=en", () => {
    const html = render("/izakayas?locale=en", <AddToPlanForm formId=":f:" plans={PLANS} />);
    expect(html).toContain('action="/izakaya_plans?locale=en"');
    expect(html).toContain(">Select Itinerary<");
    expect(html).toContain(">Untitled<");
  });
});

describe("AddToPlanButton（カードの「追加」）", () => {
  it("type=submit。form が共有のフォームの id、name・value で店の番号を送る。読み上げの名前は自分の文字とカードの見出しを指す", () => {
    const html = render("/izakayas?locale=ja", <AddToPlanButton formId=":f:" izakayaId={7} headingId=":h:" />);
    expect(html).toContain('type="submit"');
    expect(html).toContain('form=":f:"');
    expect(html).toContain('name="izakaya_plan[izakaya_id]"');
    expect(html).toContain('value="7"');
    expect(html).not.toContain("<form");
    expect(html).toContain(">追加<");
    const labelledBy = /aria-labelledby="([^"]*)"/.exec(html)![1]!.split(" ");
    expect(labelledBy).toHaveLength(2);
    expect(labelledBy[1]).toBe(":h:");
    expect(html).toMatch(new RegExp(`<span id="${labelledBy[0]!.replace(/[:]/g, "\\$&")}">追加</span>`));
  });

  it("英語の画面は「Add」", () => {
    const html = render("/izakayas?locale=en", <AddToPlanButton formId=":f:" izakayaId={7} headingId=":h:" />);
    expect(html).toContain(">Add<");
    expect(html).toContain('form=":f:"');
  });
});
