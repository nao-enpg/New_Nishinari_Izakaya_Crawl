// クチコミの節と書くフォーム（app/components/review-section.tsx・review-item.tsx・review-form.tsx）のサーバーの描画（specs/023-izakaya-reviews の
// contracts/screens.md の 4・5・7・8、research.md R-05〜R-08・R-10・S-01 の B・S-02 の A・S-04 の A、tasks.md T024・T031）。
// workerd には DOM が無いので、確かめるのはサーバーの描画（動き出す前）と、状態を引数で渡した部品の描画だけ。
// - 節: 見出しと件数、<ol> の中の <article> に名前（匿名は「匿名」）・<time>・本文（改行を保ち、文字のまま）。0 件の文。
//   サーバーの描画は 50 件までを全部描き、6 件目より後と capped の文に「JavaScript があるときだけ隠す」class。「もっと見る」は動き出してから
// - ログインしていない人には「ログインするとクチコミを書けます」とログインへのリンク（戻り先は同じ店の詳細）。ログイン中は「書く」（動き出す前は disabled）
// - 書くフォーム（シートの中身。Radix はサーバーの描画で中身を出さないので、部品を直に描く）: 欄・残りの文字数・名前の出し方・説明・隠し欄・知らせ・「投稿する」
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { ReviewForm, type ReviewFormProps } from "../app/components/review-form";
import { ReviewList, ReviewSection, SCRIPTING_HIDDEN_CLASS, type ReviewSectionProps } from "../app/components/review-section";
import type { ReviewItem, ReviewListData } from "../app/lib/reviews/rules";

function render(url: string, node: React.ReactNode): string {
  // 書くは fetcher で送るので、データの router の中で描く
  const router = createMemoryRouter([{ path: "*", Component: () => node }], { initialEntries: [url] });
  return renderToStaticMarkup(<RouterProvider router={router} />);
}

const NAMED: ReviewItem = { author: { anonymous: false, name: "合成の名前の人" }, date: "2026-12-22", body: "合成のクチコミです。" };
const ANON: ReviewItem = { author: { anonymous: true }, date: "2026-01-05", body: "合成の匿名のクチコミです。" };
const MINE: ReviewItem = { author: { anonymous: true }, date: "2026-12-21", body: "合成の自分のクチコミです。", mine: { id: 70 } };

/** n 件の合成のクチコミ（本文に番号） */
function many(n: number): ReviewItem[] {
  return Array.from({ length: n }, (_, i) => ({ author: { anonymous: true }, date: "2026-12-01", body: `合成のクチコミ ${i + 1} 件目` }));
}

function section(overrides: Partial<ReviewSectionProps> = {}): ReviewSectionProps {
  const reviews: ReviewListData = { total: 3, items: [NAMED, ANON, MINE], capped: false };
  return { izakayaId: 7, reviews, viewer: null, ...overrides };
}

/** <li> の開きタグと中身を、出てくる順に */
function listItems(html: string): { open: string; inner: string }[] {
  const found: { open: string; inner: string }[] = [];
  const re = /<li(\s[^>]*)?>([\s\S]*?)<\/li>/g;
  for (let m = re.exec(html); m !== null; m = re.exec(html)) found.push({ open: `<li${m[1] ?? ""}>`, inner: m[2]! });
  return found;
}

describe("クチコミの節（US3。T024）", () => {
  it("見出し「クチコミ」と件数「3件」（en は Reviews と 3）。一覧は <ol> の中の <article>", () => {
    const ja = render("/izakayas/7?locale=ja", <ReviewSection {...section()} />);
    expect(ja).toMatch(/<h2 [^>]*id="reviews"[^>]*>クチコミ <span class="[^"]*text-muted-foreground[^"]*">3件<\/span><\/h2>/);
    expect(ja).toMatch(/<ol[\s>]/);
    expect(ja.match(/<article/g)).toHaveLength(3);
    const en = render("/izakayas/7?locale=en", <ReviewSection {...section()} />);
    expect(en).toMatch(/<h2 [^>]*id="reviews"[^>]*>Reviews <span class="[^"]*">3<\/span><\/h2>/);
  });

  it("名前で出したものは名前、匿名は「匿名」（en は Anonymous）。日付は <time dateTime>（ja・en の形）", () => {
    const ja = render("/izakayas/7?locale=ja", <ReviewSection {...section()} />);
    expect(ja).toContain("合成の名前の人");
    expect(ja).toContain(">匿名<");
    expect(ja).toMatch(/<time [^>]*dateTime="2026-12-22"[^>]*>2026年12月22日<\/time>/);
    expect(ja).toMatch(/<time [^>]*dateTime="2026-01-05"[^>]*>2026年1月5日<\/time>/);
    const en = render("/izakayas/7?locale=en", <ReviewSection {...section()} />);
    expect(en).toContain(">Anonymous<");
    expect(en).toMatch(/<time [^>]*dateTime="2026-12-22"[^>]*>Dec 22, 2026<\/time>/);
  });

  it("並びは渡された順（新しい順）のまま", () => {
    const html = render("/izakayas/7?locale=ja", <ReviewSection {...section()} />);
    expect(html.indexOf(NAMED.body)).toBeLessThan(html.indexOf(ANON.body));
    expect(html.indexOf(ANON.body)).toBeLessThan(html.indexOf(MINE.body));
  });

  it("本文は改行を保つ表示（white-space: pre-line）で、<b> や URL のような文字は文字のまま（要素やリンクにならない）", () => {
    const body = "一行目\n<b>太字</b> https://example.com/x & \"引用\"";
    const html = render("/izakayas/7?locale=ja", <ReviewSection {...section({ reviews: { total: 1, items: [{ ...NAMED, body }], capped: false } })} />);
    expect(html).toMatch(/<p [^>]*class="[^"]*whitespace-pre-line[^"]*"[^>]*>一行目\n&lt;b&gt;太字&lt;\/b&gt; https:\/\/example.com\/x &amp; (&quot;|")引用(&quot;|")<\/p>/);
    expect(html).not.toContain("<b>太字");
    expect(html).not.toContain('href="https://example.com/x"');
  });

  it("名前の HTML のような文字も文字のまま。本文と名前に lang が付かない（英語の画面でも）", () => {
    const item: ReviewItem = { author: { anonymous: false, name: "<i>合成</i>" }, date: "2026-12-22", body: "合成の本文" };
    for (const locale of ["ja", "en"]) {
      const html = render(`/izakayas/7?locale=${locale}`, <ReviewSection {...section({ reviews: { total: 1, items: [item], capped: false } })} />);
      expect(html).toContain("&lt;i&gt;合成&lt;/i&gt;");
      const article = /<article[\s\S]*?<\/article>/.exec(html)![0];
      expect(article).not.toContain("lang=");
    }
  });

  it("0 件は「まだクチコミはありません」（en は No reviews yet）で、一覧を出さない", () => {
    const empty = { total: 0, items: [], capped: false };
    const ja = render("/izakayas/7?locale=ja", <ReviewSection {...section({ reviews: empty })} />);
    expect(ja).toContain("まだクチコミはありません");
    expect(ja).not.toMatch(/<ol[\s>]/);
    expect(render("/izakayas/7?locale=en", <ReviewSection {...section({ reviews: empty })} />)).toContain("No reviews yet");
  });

  it("サーバーの描画は 50 件まで全部描き、6 件目より後の <li> にだけ「JavaScript があるときだけ隠す」class（最初の 5 件には付かない）", () => {
    const items = many(50);
    const html = render("/izakayas/7?locale=ja", <ReviewSection {...section({ reviews: { total: 50, items, capped: false } })} />);
    const lis = listItems(html);
    expect(lis).toHaveLength(50);
    lis.forEach((li, i) => {
      if (i < 5) expect(li.open, `${i + 1} 件目`).not.toContain(SCRIPTING_HIDDEN_CLASS);
      else expect(li.open, `${i + 1} 件目`).toContain(SCRIPTING_HIDDEN_CLASS);
    });
  });

  it("サーバーの描画には「もっと見る」が無い（動き出してから出す）", () => {
    const html = render("/izakayas/7?locale=ja", <ReviewSection {...section({ reviews: { total: 30, items: many(30), capped: false } })} />);
    expect(html).not.toContain("もっと見る");
    expect(html).not.toMatch(/<button[^>]*>[^<]*もっと見る/);
  });

  it("capped のとき「新しい50件を表示しています」がサーバーの描画にあり、隠す class が付いている（JavaScript が無いときは見える）", () => {
    const html = render("/izakayas/7?locale=ja", <ReviewSection {...section({ reviews: { total: 60, items: many(50), capped: true } })} />);
    expect(html).toMatch(new RegExp(`<p [^>]*class="[^"]*${SCRIPTING_HIDDEN_CLASS}[^"]*"[^>]*>新しい50件を表示しています</p>`));
    expect(render("/izakayas/7?locale=en", <ReviewSection {...section({ reviews: { total: 60, items: many(50), capped: true } })} />)).toContain(
      "Showing the newest 50",
    );
    // capped でなければ出さない
    expect(render("/izakayas/7?locale=ja", <ReviewSection {...section({ reviews: { total: 50, items: many(50), capped: false } })} />)).not.toContain(
      "新しい50件を表示しています",
    );
  });

  it("ほかの人のクチコミには「自分」の印も「…」も無い", () => {
    const html = render("/izakayas/7?locale=ja", <ReviewSection {...section({ reviews: { total: 2, items: [NAMED, ANON], capped: false } })} />);
    expect(html).not.toContain("自分");
    expect(html).not.toContain("<details");
  });
});

describe("動き出した後の件数の絞り方（ReviewList に状態の件数を渡す。S-02 の A。U4）", () => {
  it("状態の件数だけを描き、隠す class を付けない。残りがあれば「もっと見る」", () => {
    const html = render("/izakayas/7?locale=ja", <ReviewList items={many(30)} capped={false} shown={5} onMore={() => {}} />);
    const lis = listItems(html);
    expect(lis).toHaveLength(5);
    for (const li of lis) expect(li.open).not.toContain(SCRIPTING_HIDDEN_CLASS);
    expect(html).toMatch(/<button[^>]*type="button"[^>]*>もっと見る<\/button>/);
    expect(render("/izakayas/7?locale=en", <ReviewList items={many(30)} capped={false} shown={5} onMore={() => {}} />)).toContain(">Show more<");
  });

  it("足した後の <article> はフォーカスを受けられる（tabIndex=-1）", () => {
    const html = render("/izakayas/7?locale=ja", <ReviewList items={many(30)} capped={false} shown={15} onMore={() => {}} />);
    expect(listItems(html)).toHaveLength(15);
    expect(html).toMatch(/<article [^>]*tabindex="-1"/);
  });

  it("全部を出し終えたら「もっと見る」は無い。capped の文は、全部を出し終えたときだけ（隠す class なし）", () => {
    const notYet = render("/izakayas/7?locale=ja", <ReviewList items={many(50)} capped shown={45} onMore={() => {}} />);
    expect(notYet).toContain("もっと見る");
    expect(notYet).not.toContain("新しい50件を表示しています");
    const done = render("/izakayas/7?locale=ja", <ReviewList items={many(50)} capped shown={50} onMore={() => {}} />);
    expect(done).not.toContain("もっと見る");
    expect(done).toMatch(/<p [^>]*>新しい50件を表示しています<\/p>/);
    expect(/<p [^>]*class="([^"]*)"[^>]*>新しい50件を表示しています/.exec(done)![1]).not.toContain(SCRIPTING_HIDDEN_CLASS);
  });

  it("件数が5件以下なら「もっと見る」は無い", () => {
    expect(render("/izakayas/7?locale=ja", <ReviewList items={many(5)} capped={false} shown={5} onMore={() => {}} />)).not.toContain("もっと見る");
    expect(render("/izakayas/7?locale=ja", <ReviewList items={many(3)} capped={false} shown={3} onMore={() => {}} />)).not.toContain("もっと見る");
  });
});

describe("ログインの案内と「書く」（US3・US4。T024・T031。S-01 の B）", () => {
  // 他人のクチコミだけ（自分のクチコミの「削除」のフォームとボタン〈US5〉は、下の「自分のクチコミ」で確かめる）
  const othersOnly: ReviewListData = { total: 2, items: [NAMED, ANON], capped: false };

  it.each(["ja", "en"] as const)("%s: ログインしていないときは案内と、同じ店の詳細へ戻るログインへのリンク（return_to は符号化した形）", (locale) => {
    const html = render(`/izakayas/7?locale=${locale}`, <ReviewSection {...section({ reviews: othersOnly })} />);
    expect(html).toContain(locale === "ja" ? "ログインするとクチコミを書けます" : "Log in to write a review");
    const href = `/login?locale=${locale}&amp;return_to=${encodeURIComponent(`/izakayas/7?locale=${locale}`)}`;
    expect(html).toMatch(new RegExp(`<a [^>]*href="${href.replace(/[?]/g, "\\?")}"[^>]*>${locale === "ja" ? "ログイン" : "Log in"}</a>`));
    expect(html).not.toContain("書く");
    expect(html).not.toContain("<button");
  });

  it("ログイン中は見出しの行に「書く」。サーバーの描画では disabled の type=button（#review-write へのリンクは無い）。ログインの案内は無い", () => {
    const html = render("/izakayas/7?locale=ja", <ReviewSection {...section({ viewer: { name: "合成の今の名前" } })} />);
    expect(html).toMatch(/<button [^>]*type="button"[^>]*disabled=""[^>]*>書く<\/button>/);
    expect(html).not.toContain("#review-write");
    expect(html).not.toContain("ログインするとクチコミを書けます");
    expect(render("/izakayas/7?locale=en", <ReviewSection {...section({ viewer: { name: "x" } })} />)).toMatch(/<button [^>]*disabled=""[^>]*>Write<\/button>/);
  });

  it("ログイン中でも、節に書くフォームの枠（id=review-write・form・textarea）が無い（S-01 の B）", () => {
    const html = render("/izakayas/7?locale=ja", <ReviewSection {...section({ viewer: { name: "合成の今の名前" }, reviews: othersOnly })} />);
    expect(html).not.toContain("review-write");
    expect(html).not.toContain("<form");
    expect(html).not.toContain("<textarea");
  });
});

describe("書くフォーム（シートの中身。T031）", () => {
  function props(overrides: Partial<ReviewFormProps> = {}): ReviewFormProps {
    return {
      formId: ":r:",
      izakayaId: 7,
      viewerName: "合成の<今の>名前",
      action: "/izakaya_reviews?locale=ja",
      draft: { body: "", display: "anonymous", requestId: "00000000-0000-4000-8000-000000000abc" },
      fieldReason: null,
      inlineNotice: { notice: null, id: 0 },
      busy: false,
      bodyRef: { current: null },
      onSubmit: () => {},
      onBodyChange: () => {},
      onDisplayChange: () => {},
      ...overrides,
    };
  }

  it("POST /izakaya_reviews?locale=<言語> のフォームに、<label>「クチコミ」と <textarea name=izakaya_review[body] rows=5>（maxLength 無し）", () => {
    const html = render("/izakayas/7?locale=ja", <ReviewForm {...props()} />);
    expect(html).toContain('method="post"');
    expect(html).toContain('action="/izakaya_reviews?locale=ja"');
    const textarea = /<textarea ([^>]*)>/.exec(html)![1]!;
    expect(textarea).toContain('name="izakaya_review[body]"');
    expect(textarea).toContain('rows="5"');
    expect(textarea).not.toMatch(/maxlength/i);
    const id = /id="([^"]+)"/.exec(textarea)![1]!;
    expect(html).toContain(`<label for="${id}"`);
    expect(html).toMatch(new RegExp(`<label for="${id.replace(/[:]/g, "\\:")}"[^>]*>クチコミ</label>`));
  });

  it("残りの文字数の場所に、動き出す前の説明「必須・200文字まで」。欄の aria-describedby が指す", () => {
    const html = render("/izakayas/7?locale=ja", <ReviewForm {...props()} />);
    const textarea = /<textarea ([^>]*)>/.exec(html)![1]!;
    const describedBy = /aria-describedby="([^"]+)"/.exec(textarea)![1]!;
    expect(html).toContain(`<p id="${describedBy}" class="text-sm text-muted-foreground">必須・200文字まで</p>`);
  });

  it("名前の出し方: <fieldset> と <legend>「名前の出し方」、2つのラジオ（named は今の名前つき・lang なし、anonymous）。空の書きかけでは anonymous が選ばれている", () => {
    const html = render("/izakayas/7?locale=ja", <ReviewForm {...props()} />);
    const fieldset = /<fieldset([^>]*)>([\s\S]*?)<\/fieldset>/.exec(html)!;
    expect(fieldset[2]).toMatch(/<legend[^>]*>名前の出し方<\/legend>/);
    const radios = [...fieldset[2]!.matchAll(/<input ([^>]*type="radio"[^>]*)>/g)].map((m) => m[1]!);
    expect(radios).toHaveLength(2);
    for (const r of radios) expect(r).toContain('name="izakaya_review[display]"');
    const named = radios.find((r) => r.includes('value="named"'))!;
    const anonymous = radios.find((r) => r.includes('value="anonymous"'))!;
    expect(named).not.toContain("checked");
    expect(anonymous).toContain('checked=""');
    expect(fieldset[2]).toContain("ユーザー名で出す（合成の&lt;今の&gt;名前）");
    expect(fieldset[2]).toContain("匿名で出す");
    expect(fieldset[2]).not.toContain("lang=");
  });

  it("名前の出し方を named で渡すと、そちらが選ばれている。本文も書きかけのまま出す（部品は状態を持たない。U2）", () => {
    const html = render(
      "/izakayas/7?locale=ja",
      <ReviewForm {...props({ draft: { body: "合成の書きかけ", display: "named", requestId: "00000000-0000-4000-8000-000000000abd" } })} />,
    );
    const radios = [...html.matchAll(/<input ([^>]*type="radio"[^>]*)>/g)].map((m) => m[1]!);
    expect(radios.find((r) => r.includes('value="named"'))).toContain('checked=""');
    expect(radios.find((r) => r.includes('value="anonymous"'))).not.toContain("checked");
    expect(html).toMatch(/<textarea [^>]*>合成の書きかけ<\/textarea>/);
    expect(html).toMatch(/<input [^>]*name="izakaya_review\[request_id\]"[^>]*value="00000000-0000-4000-8000-000000000abd"/);
  });

  it("匿名の説明（運営に分かる一文は 2026-12-24 Nao の判断で外した）と、そのすぐ下の名前の案内「名前はマイページで変えられます。…」（どちらも fieldset の aria-describedby。D2・セキュリティレビューの低2）", () => {
    const html = render("/izakayas/7?locale=ja", <ReviewForm {...props()} />);
    const fieldsetOpen = /<fieldset([^>]*)>/.exec(html)![1]!;
    const ids = /aria-describedby="([^"]+)"/.exec(fieldsetOpen)![1]!.split(" ");
    expect(ids).toHaveLength(2);
    const note = new RegExp(`<p id="${ids[0]!.replace(/[:]/g, "\\:")}"[^>]*>匿名で出すと、ほかの人には名前もアカウントも分かりません。</p>`);
    const kept = new RegExp(`<p id="${ids[1]!.replace(/[:]/g, "\\:")}"[^>]*>名前はマイページで変えられます。投稿したクチコミの名前は、投稿したときのまま残ります。</p>`);
    expect(html).toMatch(note);
    expect(html).toMatch(kept);
    expect(html.search(note)).toBeLessThan(html.search(kept));
  });

  it("隠し欄 izakaya_review[izakaya_id]（店の番号）と izakaya_review[request_id]、「投稿する」（type=submit）", () => {
    const html = render("/izakayas/7?locale=ja", <ReviewForm {...props()} />);
    expect(html).toMatch(/<input [^>]*type="hidden"[^>]*name="izakaya_review\[izakaya_id\]"[^>]*value="7"/);
    expect(html).toMatch(/<input [^>]*type="hidden"[^>]*name="izakaya_review\[request_id\]"[^>]*value="00000000-0000-4000-8000-000000000abc"/);
    expect(html).toMatch(/<button [^>]*type="submit"[^>]*>投稿する<\/button>/);
    expect(html).not.toContain('aria-disabled="');
    expect(render("/izakayas/7?locale=en", <ReviewForm {...props()} />)).toMatch(/<button [^>]*type="submit"[^>]*>Post<\/button>/);
  });

  it("送っている間は「投稿する」を aria-disabled", () => {
    expect(render("/izakayas/7?locale=ja", <ReviewForm {...props({ busy: true })} />)).toMatch(/<button [^>]*aria-disabled="true"[^>]*>投稿する<\/button>/);
  });

  it.each([
    ["blank", "クチコミを入力してください。"],
    ["too_long", "200文字以内で入力してください。"],
  ] as const)("欄の下の理由（%s）: 理由・aria-invalid・aria-describedby（理由 → 残りの文字数の順）", (reason, message) => {
    const html = render("/izakayas/7?locale=ja", <ReviewForm {...props({ fieldReason: reason })} />);
    const textarea = /<textarea ([^>]*)>/.exec(html)![1]!;
    expect(textarea).toContain('aria-invalid="true"');
    const [errorId, counterId] = /aria-describedby="([^"]+)"/.exec(textarea)![1]!.split(" ");
    expect(html).toMatch(new RegExp(`<p id="${errorId!.replace(/[:]/g, "\\:")}"[^>]*>[\\s\\S]*?<span>${message}</span></p>`));
    expect(html).toContain(`<p id="${counterId}"`);
  });

  it("理由が無いときは aria-invalid を付けない", () => {
    const textarea = /<textarea ([^>]*)>/.exec(render("/izakayas/7?locale=ja", <ReviewForm {...props()} />))![1]!;
    expect(textarea).not.toContain('aria-invalid="');
  });

  it("失敗の値を渡すと「投稿する」の上に帯と同じ見た目の知らせ（S-04 の A）。ログイン切れはログインのボタン付き", () => {
    const limited = render(
      "/izakayas/7?locale=ja",
      <ReviewForm {...props({ inlineNotice: { notice: { type: "danger", key: "izakaya_reviews_limited" }, id: 1 } })} />,
    );
    expect(limited).toContain('data-testid="inline-action-notice"');
    expect(limited).toContain("今日はもう書けません（1日10件まで）。明日またどうぞ。");
    expect(limited.indexOf("inline-action-notice")).toBeLessThan(limited.indexOf(">投稿する<"));
    const expired = render(
      "/izakayas/7?locale=ja",
      <ReviewForm {...props({ inlineNotice: { notice: { type: "alert", key: "session_expired", login: true }, id: 2 } })} />,
    );
    expect(expired).toContain("ログインが切れました。もう一度ログインしてください。");
    expect(expired).toMatch(/<a [^>]*href="\/login\?locale=ja&amp;return_to=[^"]*"[^>]*>ログイン<\/a>/);
  });
});

// 自分のクチコミの印と「…」（US5。contracts/screens.md の 6、research.md R-06・R-15、tasks.md T042）
describe("自分のクチコミの「自分」と「…」（US5。T042）", () => {
  const MINE_NAMED: ReviewItem = { author: { anonymous: false, name: "合成の自分の名前" }, date: "2026-12-20", body: "合成の自分の名前のクチコミ", mine: { id: 71 } };

  /** その本文のクチコミの <article> の中身 */
  function articleOf(html: string, body: string): string {
    const articles = html.match(/<article[\s\S]*?<\/article>/g) ?? [];
    const found = articles.find((a) => a.includes(body));
    expect(found, body).toBeDefined();
    return found!;
  }

  it("クチコミのカードは外を切る（重ねた飾りの文字が隣のクチコミに重ならない。セキュリティレビューの低1）", () => {
    const html = render("/izakayas/7?locale=ja", <ReviewSection {...section()} />);
    for (const body of [MINE.body, NAMED.body, ANON.body]) {
      expect(/<article[^>]*>/.exec(articleOf(html, body))![0]).toMatch(/class="[^"]*\boverflow-clip\b[^"]*"/);
    }
  });

  it("mine のあるクチコミだけ、名前の後ろに「自分」（en は You）の印", () => {
    const ja = render("/izakayas/7?locale=ja", <ReviewSection {...section()} />);
    const mine = articleOf(ja, MINE.body);
    expect(mine).toMatch(/>匿名<\/span><span class="[^"]*bg-secondary[^"]*text-secondary-foreground[^"]*">自分<\/span>/);
    expect(articleOf(ja, NAMED.body)).not.toContain("自分");
    expect(articleOf(ja, ANON.body)).not.toContain("自分");
    const en = render("/izakayas/7?locale=en", <ReviewSection {...section()} />);
    expect(articleOf(en, MINE.body)).toMatch(/>Anonymous<\/span><span [^>]*>You<\/span>/);
  });

  it("mine のあるクチコミだけ <details> と 44×44 の <summary>（見えない文字「{日付}の自分のクチコミの操作」、iOS の三角を消す）", () => {
    const ja = render("/izakayas/7?locale=ja", <ReviewSection {...section()} />);
    const mine = articleOf(ja, MINE.body);
    expect(mine).toContain("<details");
    const summary = /<summary[^>]*>[\s\S]*?<\/summary>/.exec(mine)![0];
    expect(summary).toMatch(/class="[^"]*size-11[^"]*"/);
    expect(summary).toMatch(/class="[^"]*rounded-full[^"]*"/);
    expect(summary).toContain("[&amp;::-webkit-details-marker]:hidden");
    expect(summary).toMatch(/<span id="[^"]+" class="sr-only">2026年12月21日の自分のクチコミの操作<\/span>/);
    expect(summary).toMatch(/<svg[^>]*aria-hidden="true"/);
    const en = articleOf(render("/izakayas/7?locale=en", <ReviewSection {...section()} />), MINE.body);
    expect(en).toMatch(/<span id="[^"]+" class="sr-only">Actions for your review on Dec 21, 2026<\/span>/);
    expect(articleOf(ja, NAMED.body)).not.toContain("<details");
    expect(articleOf(ja, ANON.body)).not.toContain("<summary");
  });

  it("「…」の中に「削除」（送り先 /izakaya_reviews/<番号>?locale=<言語>、inline=1、動き出すまで押せない）。本文の後ろに置く（浮かせない）", () => {
    const ja = articleOf(render("/izakayas/7?locale=ja", <ReviewSection {...section()} />), MINE.body);
    const details = /<details[\s\S]*<\/details>/.exec(ja)![0];
    const form = /<form[^>]*>/.exec(details)![0];
    expect(form).toContain('action="/izakaya_reviews/70?locale=ja"');
    expect(details).toMatch(/<input[^>]*type="hidden"[^>]*name="inline"[^>]*value="1"/);
    const deleteButton = /<button[^>]*>[\s\S]*?<\/button>/.exec(details)![0];
    expect(deleteButton).toMatch(/\sdisabled=""/);
    expect(deleteButton).toContain(">削除<");
    // 読み上げの名前は「削除」＋「{日付}の自分のクチコミの操作」（ほかの日の自分のクチコミの「削除」と区別する）
    const labelId = /<span id="([^"]+)" class="sr-only">2026年12月21日の自分のクチコミの操作<\/span>/.exec(ja)![1];
    const labelledby = /aria-labelledby="([^"]+)"/.exec(deleteButton)![1].split(" ");
    expect(labelledby).toHaveLength(2);
    expect(labelledby[1]).toBe(labelId);
    // 「削除」の行は本文の後ろ
    expect(ja.indexOf(MINE.body)).toBeLessThan(ja.indexOf("<form"));
    const en = articleOf(render("/izakayas/7?locale=en", <ReviewSection {...section()} />), MINE.body);
    expect(/<form[^>]*>/.exec(en)![0]).toContain('action="/izakaya_reviews/70?locale=en"');
    expect(en).toContain(">Delete<");
  });

  it("名前で出した自分のクチコミも同じ（名前・「自分」・「…」・送り先）", () => {
    const html = render("/izakayas/7?locale=ja", <ReviewSection {...section({ reviews: { total: 1, items: [MINE_NAMED], capped: false } })} />);
    const mine = articleOf(html, MINE_NAMED.body);
    expect(mine).toMatch(/>合成の自分の名前<\/span><span [^>]*>自分<\/span>/);
    expect(mine).toContain("2026年12月20日の自分のクチコミの操作");
    expect(/<form[^>]*>/.exec(mine)![0]).toContain('action="/izakaya_reviews/71?locale=ja"');
  });

  it("mine の無いクチコミ（他人のもの・ログインしていない人）には、印も「…」も削除のフォームも無い", () => {
    const html = render("/izakayas/7?locale=ja", <ReviewSection {...section({ reviews: { total: 2, items: [NAMED, ANON], capped: false } })} />);
    expect(html).not.toContain("自分");
    expect(html).not.toContain("<details");
    expect(html).not.toContain("/izakaya_reviews/");
  });
});
