// 相談は一時的なやりとり（specs/010-oji-consult の spec.md の US3、FR-012・FR-013、data-model.md の 5、contracts/screens.md の 2、tasks.md T031）。
// - 閉じると requestId を捨て、届いた応答も捨てる。開くたびと「もう一度相談する」で新しい requestId（beginOjiSession・discardOjiSession）
// - 画面の移動（pathname と search の変化。言語の切り替えは ?locale= の変化）で閉じる。# だけの変化では閉じない（ojiLocationKey）
// - おすすめの後の「もう一度相談する」は、ふつうのボタン（type=button）。送っている間は押せない（OjiRecommendedView の retryDisabled）
// workerd には DOM が無いので、フックそのものは動かせない。決まりを純粋な関数と、状態ごとの部品のサーバーの描画で確かめる
// （test/oji-sheet-recommended.test.tsx に倣う）。閉じる・開き直す・移る・二重押しを画面で確かめるのは E2E（e2e/oji-consult.spec.ts の T030）。
// 合成データだけを使う（requestId・店名・理由は架空のもの）。
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";

import {
  beginOjiSession,
  discardOjiSession,
  OJI_SESSION_CLOSED,
  ojiLocationKey,
  OjiRecommendedView,
  type OjiSheetState,
} from "../app/components/oji-sheet";
import { messages, type Locale } from "../app/i18n";

/** 合成の requestId を順に返す（本物の crypto.randomUUID の代わり） */
function syntheticIds(): () => string {
  let n = 0;
  return () => {
    n += 1;
    return `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  };
}

describe("相談の区切り（requestId と、届いた応答を捨てるための番号。FR-012・FR-013、data-model.md の 5）", () => {
  it("閉じている間は requestId が無い", () => {
    expect(OJI_SESSION_CLOSED.requestId).toBeNull();
  });

  it("開くたびに新しい requestId を作り、番号を進める", () => {
    const newId = syntheticIds();
    const first = beginOjiSession(OJI_SESSION_CLOSED, newId);
    expect(first.requestId).toBe("00000000-0000-4000-8000-000000000001");
    expect(first.generation).toBe(OJI_SESSION_CLOSED.generation + 1);
    // 「もう一度相談する」も、開くのと同じく新しい requestId（同じ値を使い回さない）
    const retried = beginOjiSession(first, newId);
    expect(retried.requestId).toBe("00000000-0000-4000-8000-000000000002");
    expect(retried.requestId).not.toBe(first.requestId);
    expect(retried.generation).toBe(first.generation + 1);
  });

  it("閉じると requestId を捨て、番号を進める（閉じる前に送った要求の応答は、番号が合わないので捨てる）", () => {
    const newId = syntheticIds();
    const opened = beginOjiSession(OJI_SESSION_CLOSED, newId);
    const closed = discardOjiSession(opened);
    expect(closed.requestId).toBeNull();
    expect(closed.generation).not.toBe(opened.generation);
    // 開き直すと、前と違う requestId で、閉じる前の番号とも違う
    const reopened = beginOjiSession(closed, newId);
    expect(reopened.requestId).not.toBeNull();
    expect(reopened.requestId).not.toBe(opened.requestId);
    expect(reopened.generation).not.toBe(opened.generation);
  });

  it("前の区切りを変えない（新しい値を返す）", () => {
    const opened = beginOjiSession(OJI_SESSION_CLOSED, syntheticIds());
    const snapshot = { ...opened };
    discardOjiSession(opened);
    beginOjiSession(opened, syntheticIds());
    expect(opened).toEqual(snapshot);
    expect(OJI_SESSION_CLOSED).toEqual({ generation: 0, requestId: null });
  });

  it("requestId を渡さなければ crypto.randomUUID() で作る（UUID の形）", () => {
    const session = beginOjiSession(OJI_SESSION_CLOSED);
    expect(session.requestId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe("画面の移動で閉じる（pathname と search。FR-012）", () => {
  it("パスが変わると、違う値になる", () => {
    expect(ojiLocationKey({ pathname: "/izakayas", search: "?locale=ja" })).not.toBe(ojiLocationKey({ pathname: "/plans", search: "?locale=ja" }));
    // 一覧の並びの種の書き込み（F13）は移動としない
    expect(ojiLocationKey({ pathname: "/izakayas", search: "?locale=ja&random=777" })).toBe(ojiLocationKey({ pathname: "/izakayas", search: "?locale=ja" }));
  });

  it("言語の切り替え（?locale= の変化）と、ほかのクエリの変化でも、違う値になる", () => {
    expect(ojiLocationKey({ pathname: "/", search: "?locale=ja" })).not.toBe(ojiLocationKey({ pathname: "/", search: "?locale=en" }));
    expect(ojiLocationKey({ pathname: "/izakayas", search: "?tag=1&locale=ja" })).not.toBe(
      ojiLocationKey({ pathname: "/izakayas", search: "?tag=2&locale=ja" }),
    );
  });

  it("パスとクエリが同じなら同じ値（# だけの変化では閉じない）", () => {
    expect(ojiLocationKey({ pathname: "/terms", search: "?locale=ja", hash: "#top" })).toBe(
      ojiLocationKey({ pathname: "/terms", search: "?locale=ja", hash: "#sec" }),
    );
  });

  it("パスとクエリの境目を取り違えない", () => {
    expect(ojiLocationKey({ pathname: "/a", search: "?b" })).not.toBe(ojiLocationKey({ pathname: "/a?b", search: "" }));
  });
});

type RecommendedState = Extract<OjiSheetState, { kind: "recommended" }>;

const STATE: RecommendedState = {
  kind: "recommended",
  consultationId: 12,
  reaction: null,
  rounds: [{ kind: "recommended", intro: "合成の前置きだヨ", izakayas: [{ id: 3, name: "架空酒場いち", reason: "合成の理由その1" }] }],
  plans: [],
  othersLeft: 2,
  othersLoading: false,
  othersError: null,
};

function render(locale: Locale, props: { retryDisabled?: boolean } = {}): string {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[`/izakayas?locale=${locale}`]}>
      <OjiRecommendedView state={STATE} t={messages[locale]} onRetry={() => {}} {...props} />
    </MemoryRouter>,
  );
}

/** 「もう一度相談する」のボタン（名前で探す） */
function retryButton(html: string, locale: Locale): RegExpExecArray | null {
  const label = messages[locale].oji.sheet.retry;
  return new RegExp(`<button([^>]*)>${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</button>`).exec(html);
}

describe("おすすめの後の「もう一度相談する」（FR-013、contracts/screens.md の 2）", () => {
  it("日本語は「もう一度相談する」、英語は辞書の訳語。type=button（フォームを送らない）で、押せる", () => {
    expect(messages.ja.oji.sheet.retry).toBe("もう一度相談する");
    for (const locale of ["ja", "en"] as const) {
      const button = retryButton(render(locale), locale);
      expect(button, locale).not.toBeNull();
      expect(button![1]).toContain('type="button"');
      expect(button![1]).not.toMatch(/\sdisabled(=""|\s|$)/);
      // 旅程表に追加するフォームに結ばない
      expect(button![1]).not.toContain("form=");
    }
  });

  it("送っている間（retryDisabled）は押せない", () => {
    const button = retryButton(render("ja", { retryDisabled: true }), "ja");
    expect(button).not.toBeNull();
    // class の disabled: の書き方と取り違えないように、属性として探す
    expect(button![1]).toMatch(/\sdisabled(=""|\s|$)/);
  });
});
