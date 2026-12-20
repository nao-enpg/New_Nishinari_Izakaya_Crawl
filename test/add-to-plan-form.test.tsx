// 旅程表に店を足す、一覧の上の共有のフォームと、カードの「追加」ボタン（app/components/add-to-plan-form.tsx）と、店のカードの差し込み口（izakaya-card.tsx）。
// specs/005-plans の contracts/screens.md の「居酒屋一覧」、tasks.md T029・T030・T070。workerd には DOM が無いので、確かめるのはサーバーの描画だけ（test/izakaya-page.test.tsx に倣う）。
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { AddToPlanButton, AddToPlanForm, DetailAddToPlan, initialPlanId, nextPlanRequired } from "../app/components/add-to-plan-form";
import { IzakayaCard } from "../app/components/izakaya-card";
import { messages } from "../app/i18n";

function render(url: string, node: React.ReactNode): string {
  // F14: 「追加」は fetcher で送るので、データの router の中で描く
  const router = createMemoryRouter([{ path: "*", Component: () => node }], { initialEntries: [url] });
  return renderToStaticMarkup(<RouterProvider router={router} />);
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

// 旅程表を選んでいないときの欄の下の理由（specs/007-error-notices の research.md R-08・S-02 の A、contracts/screens.md の 3、tasks.md T019・T024）。
// workerd には DOM が無いので、押したとき・選んだときの決まりは純粋な関数（nextPlanRequired）で、欄の下の理由・aria-invalid・autofocus はサーバーの描画で確かめる。
// 押したときに送らないこととフォーカスが移ることは E2E（e2e/error-notices.spec.ts）で確かめる
describe("旅程表を選んでいないとき（欄の下の理由）", () => {
  const PLAN_REQUIRED_JA = messages.ja.flash.messages.izakaya_plans_plan_required;
  const PLAN_REQUIRED_EN = messages.en.flash.messages.izakaya_plans_plan_required;

  it("「追加」を押したとき: 旅程表が空なら理由を出す（送らない）。選んでいれば出さない（送る）", () => {
    expect(nextPlanRequired(false, { type: "submit", planId: "" })).toBe(true);
    expect(nextPlanRequired(true, { type: "submit", planId: "" })).toBe(true);
    expect(nextPlanRequired(false, { type: "submit", planId: "9" })).toBe(false);
    expect(nextPlanRequired(true, { type: "submit", planId: "9" })).toBe(false);
  });

  it("欄で選んだとき: 旅程表を選べば理由が消える。空に戻しても、理由が無ければ出さない（押すまで待つ）", () => {
    expect(nextPlanRequired(true, { type: "change", planId: "9" })).toBe(false);
    expect(nextPlanRequired(true, { type: "change", planId: "" })).toBe(true);
    expect(nextPlanRequired(false, { type: "change", planId: "" })).toBe(false);
    expect(nextPlanRequired(false, { type: "change", planId: "4" })).toBe(false);
  });

  it("理由が無いとき: 欄に aria-invalid・aria-describedby・autofocus を付けず、理由も出さない", () => {
    const html = render("/izakayas?locale=ja", <AddToPlanForm formId=":f:" plans={PLANS} />);
    // 属性で確かめる（class の aria-invalid: の形〈欄の枠の色〉は数えない）
    expect(html).not.toContain('aria-invalid="');
    expect(html).not.toContain('aria-describedby="');
    expect(html).not.toContain('autofocus="');
    expect(html).not.toContain(PLAN_REQUIRED_JA);
  });

  it("サーバーから izakaya_plans_plan_required が来たとき: 欄の下に理由（印つき）、欄に aria-invalid と、理由を指す aria-describedby と autofocus", () => {
    const html = render("/izakayas?locale=ja", <AddToPlanForm formId=":f:" plans={PLANS} planRequiredFlashId="flash-1" />);
    const select = /<select[^>]*>/.exec(html)![0];
    expect(select).toContain('aria-invalid="true"');
    expect(select).toContain('autofocus=""');
    const describedBy = /aria-describedby="([^"]*)"/.exec(select)![1]!;
    expect(describedBy.split(" ")).toHaveLength(1);
    // 理由の文は、欄の後（select の後）に、指された id で出る。印（△）は読み上げない
    const after = html.slice(html.indexOf("</select>"));
    const reason = new RegExp(`<p id="${describedBy.replace(/[:]/g, "\\$&")}"[^>]*>(.*?)</p>`).exec(after);
    expect(reason).not.toBeNull();
    expect(reason![1]).toContain(PLAN_REQUIRED_JA);
    expect(reason![1]).toMatch(/<svg\b[^>]*aria-hidden="true"/);
    // 役割（role）は付けない（フォーカスで欄の説明として読む）
    expect(html).not.toContain("role=");
  });

  it("英語の画面は英語の理由", () => {
    const html = render("/izakayas?locale=en", <AddToPlanForm formId=":f:" plans={PLANS} planRequiredFlashId="flash-1" />);
    expect(html).toContain(PLAN_REQUIRED_EN);
    expect(PLAN_REQUIRED_EN).not.toBe(PLAN_REQUIRED_JA);
  });
});

// 居酒屋の詳細の「旅程表に追加」（F15。specs/015-detail-add-to-plan の FR-001・FR-004・FR-005・FR-009・FR-011、research.md R-01・R-05、S-01・S-03 の A）
describe("DetailAddToPlan（居酒屋の詳細の「旅程表に追加」）", () => {
  it("見出し「旅程表に追加」の枠。POST /izakaya_plans?locale=<言語> のフォームに、旅程表を選ぶ欄・店の番号の隠し欄・「追加」が1つずつ", () => {
    const html = render("/izakayas/7?locale=ja", <DetailAddToPlan izakayaId={7} plans={PLANS} />);
    expect(html).toContain("旅程表に追加</h2>");
    expect(html).toContain('method="post"');
    expect(html).toContain('action="/izakaya_plans?locale=ja"');
    expect(html.match(/<select/g)).toHaveLength(1);
    expect(html).toContain('name="izakaya_plan[plan_id]"');
    expect(html).toMatch(/<input[^>]*type="hidden"[^>]*name="izakaya_plan\[izakaya_id\]"[^>]*value="7"|<input[^>]*name="izakaya_plan\[izakaya_id\]"[^>]*type="hidden"[^>]*value="7"/);
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*>追加<\/button>/);
    // 枠は見出しで名前を付ける
    const labelledBy = /<section[^>]*aria-labelledby="([^"]*)"/.exec(html)![1]!;
    expect(html).toContain(`<h2 id="${labelledBy}"`);
  });

  it("旅程表が2つ以上: 最初の項目は値が空の「旅程表を選択」で、それが選ばれている（S-03 の A）", () => {
    const html = render("/izakayas/7?locale=ja", <DetailAddToPlan izakayaId={7} plans={PLANS} />);
    expect(html).toMatch(/<option[^>]*selected[^>]*value=""|<option[^>]*value=""[^>]*selected/);
    const options = [...html.matchAll(/<option([^>]*)>([^<]*)<\/option>/g)].map((m) => m[2]);
    expect(options).toEqual(["旅程表を選択", "合成の旅程表B", "名前なし", "名前なし", "&lt;b&gt;合成&lt;/b&gt;"]);
  });

  it("旅程表が1つだけ: その旅程表を選んだ状態で出す（S-03 の A）", () => {
    const html = render("/izakayas/7?locale=ja", <DetailAddToPlan izakayaId={7} plans={[{ id: 5, name: "合成のひとつ" }]} />);
    expect(html).toMatch(/<option[^>]*selected[^>]*value="5"|<option[^>]*value="5"[^>]*selected/);
    expect(html).not.toMatch(/<option[^>]*selected[^>]*value=""|<option[^>]*value=""[^>]*selected/);
  });

  it("initialPlanId: 1つなら その番号、0・2つ以上なら空", () => {
    expect(initialPlanId([{ id: 5, name: null }])).toBe("5");
    expect(initialPlanId(PLANS)).toBe("");
    expect(initialPlanId([])).toBe("");
  });

  it("サーバーから izakaya_plans_plan_required が来たとき: 欄の下に理由と autofocus（JavaScript が無いときの戻り。FR-011）", () => {
    const html = render("/izakayas/7?locale=ja", <DetailAddToPlan izakayaId={7} plans={PLANS} planRequiredFlashId="flash-1" />);
    const select = /<select[^>]*>/.exec(html)![0];
    expect(select).toContain('aria-invalid="true"');
    expect(select).toContain('autofocus=""');
    expect(html).toContain(messages.ja.flash.messages.izakaya_plans_plan_required);
  });

  it("旅程表が無い: 欄とボタンの代わりに、案内と「旅程表を作成」（/plans/new?locale=<言語>）（FR-005）", () => {
    const html = render("/izakayas/7?locale=ja", <DetailAddToPlan izakayaId={7} plans={[]} />);
    expect(html).toContain("旅程表に追加</h2>");
    expect(html).toContain(messages.ja.izakayas.show.no_plans);
    expect(html).toMatch(/<a[^>]*href="\/plans\/new\?locale=ja"[^>]*>旅程表を作成<\/a>/);
    expect(html).not.toContain("<select");
    expect(html).not.toContain("<form");
  });

  it("英語の画面は英語の文言と locale=en", () => {
    const html = render("/izakayas/7?locale=en", <DetailAddToPlan izakayaId={7} plans={PLANS} />);
    expect(html).toContain(`${messages.en.izakayas.show.add_to_plan}</h2>`);
    expect(html).toContain('action="/izakaya_plans?locale=en"');
    expect(html).toMatch(/>Add<\/button>/);
    const empty = render("/izakayas/7?locale=en", <DetailAddToPlan izakayaId={7} plans={[]} />);
    expect(empty).toContain(messages.en.izakayas.show.no_plans);
    expect(empty).toContain('href="/plans/new?locale=en"');
  });
});
