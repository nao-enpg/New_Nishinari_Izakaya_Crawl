// 確認つきの削除のボタン（app/components/delete-button.tsx。旅程表の削除・店を外す）の送り方（specs/007-error-notices の research.md S-04 の A・R-03、
// data-model.md の 7、tasks.md T032）。動き出した後は、画面の中の確認（Issue #85）の「削除」で fetcher で送り、通信・サーバーの失敗は画面の下の帯に出す。
// 動き出すまでは今どおり押せない（JavaScript が無いまま確認なしに消えないように。差分台帳 C-022）。
// workerd には DOM が無いので、動き出す前の描画と、帯の知らせを決める純粋な関数を確かめる。押したときの動きは E2E（e2e/error-notices.spec.ts・e2e/in-page-actions.spec.ts）
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { DeleteButton, removalFocusTarget, type DeleteButtonProps } from "../app/components/delete-button";
import { en } from "../app/i18n/en";
import { ja } from "../app/i18n/ja";
import { noticeForActionResult, noticeForActionSuccess } from "../app/lib/action-notice";

function render(props: Partial<DeleteButtonProps> = {}): string {
  const all: DeleteButtonProps = {
    action: "/plans/3?locale=ja",
    operation: "plan_destroy",
    confirmMessage: "合成の確認",
    label: "削除",
    labelledBy: ["heading-3"],
    ...props,
  };
  const router = createMemoryRouter([{ path: "*", Component: () => <DeleteButton {...all} /> }], { initialEntries: ["/plans?locale=ja"] });
  return renderToStaticMarkup(<RouterProvider router={router} />);
}

describe("動き出す前の描画", () => {
  it("送り先へのフォーム（HTML では method=post）。ボタン（type=button。押してもフォームは送らない）は動き出すまで押せない。確認は閉じていて描かない（Issue #85。差分台帳 C-022）", () => {
    const html = render({ action: "/izakaya_plans/5?locale=en", operation: "plan_item_destroy" });
    const form = /<form[^>]*>/.exec(html)![0];
    expect(form).toContain('method="post"');
    expect(form).toContain('action="/izakaya_plans/5?locale=en"');
    const button = /<button[^>]*>/.exec(html)![0];
    expect(button).toContain('type="button"');
    expect(button).toMatch(/\sdisabled=""/);
    // 押すと画面の中の確認（ダイアログ）が開くことを伝える。閉じている間は確認を描かない
    expect(button).toContain('aria-haspopup="dialog"');
    expect(html).not.toContain("alertdialog");
    expect(html).not.toContain("合成の確認");
  });

  it("送る本文に inline=1 を足す（画面を移らない送信。specs/014-in-page-actions の research.md R-01）", () => {
    const html = render();
    expect(html).toMatch(/<input[^>]*type="hidden"[^>]*name="inline"[^>]*value="1"/);
  });

  it("読み上げの名前は、ボタンの文字の後ろに labelledBy の要素が続く（今のまま）", () => {
    const html = render();
    const button = /<button[^>]*>/.exec(html)![0];
    const labelledBy = /aria-labelledby="([^"]*)"/.exec(button)![1]!.split(" ");
    expect(labelledBy).toHaveLength(2);
    expect(labelledBy[1]).toBe("heading-3");
  });
});

describe("帯の知らせ（fetcher.data）", () => {
  it.each(["plan_destroy", "plan_item_destroy"] as const)("%s: 通信・サーバーの失敗は、通信・サーバーの文（赤）", (operation) => {
    expect(noticeForActionResult(operation, { ok: false, error: "network" })).toEqual({ type: "danger", key: "action_network_failure" });
    expect(noticeForActionResult(operation, { ok: false, error: "server" })).toEqual({ type: "danger", key: "action_server_failure" });
  });

  it.each(["plan_destroy", "plan_item_destroy"] as const)("%s: 値が無い（成功の 303 で移る）ときは出さない", (operation) => {
    expect(noticeForActionResult(operation, undefined)).toBeNull();
  });
});

// クチコミを消す（F23。specs/023-izakaya-reviews の research.md R-09・R-15、contracts/screens.md の 6、tasks.md T040）:
// 操作 review_destroy を足し、消えた後のフォーカスの先を呼ぶ側が渡せるようにする（節の見出しへ）。今の旅程表の削除の確かめは上のまま通る
describe("クチコミを消す（操作 review_destroy。F23 の T040）", () => {
  it("送り先 /izakaya_reviews/<番号>?locale=<言語> のフォームと inline=1。ボタンは動き出すまで押せない（JavaScript が無いと消せない。C-022）", () => {
    const html = render({ action: "/izakaya_reviews/70?locale=ja", operation: "review_destroy", confirmMessage: "このクチコミを削除しますか？", labelledBy: ["review-70"] });
    const form = /<form[^>]*>/.exec(html)![0];
    expect(form).toContain('method="post"');
    expect(form).toContain('action="/izakaya_reviews/70?locale=ja"');
    expect(html).toMatch(/<input[^>]*type="hidden"[^>]*name="inline"[^>]*value="1"/);
    const button = /<button[^>]*>/.exec(html)![0];
    expect(button).toMatch(/\sdisabled=""/);
    expect(button).toContain('aria-haspopup="dialog"');
    // 確認は閉じていて描かない
    expect(html).not.toContain("このクチコミを削除しますか？");
  });

  it("確認の題は辞書の izakaya_reviews.confirm_delete（ja「このクチコミを削除しますか？」・en「Delete this review?」）。ボタンは「キャンセル」と「削除」（今の plans.confirm_cancel・plans.index.delete）", () => {
    expect(ja.izakaya_reviews.confirm_delete).toBe("このクチコミを削除しますか？");
    expect(en.izakaya_reviews.confirm_delete).toBe("Delete this review?");
    expect(ja.plans.confirm_cancel).toBe("キャンセル");
    expect(ja.plans.index.delete).toBe("削除");
  });

  it("成功は帯に「クチコミを削除しました。」（success）、すでに無いは「このクチコミはすでにありません。」、通信・サーバーの失敗は今の文", () => {
    expect(noticeForActionSuccess("review_destroy", { ok: true })).toEqual({ type: "success", key: "izakaya_reviews_destroy_success" });
    expect(noticeForActionResult("review_destroy", { ok: false, error: "not_found" })).toEqual({ type: "danger", key: "izakaya_reviews_destroy_not_found" });
    expect(noticeForActionResult("review_destroy", { ok: false, error: "network" })).toEqual({ type: "danger", key: "action_network_failure" });
    expect(noticeForActionResult("review_destroy", { ok: false, error: "server" })).toEqual({ type: "danger", key: "action_server_failure" });
  });

  it("消えた後のフォーカスの先: 呼ぶ側が渡せば、その先（節の見出し）。渡さなければ今の focusTargetAfterRemoval（次のカードの見出し）", () => {
    const heading = { id: "reviews" } as unknown as HTMLElement;
    // DOM が無いので、closest だけを持つ偽のボタンで確かめる（カードの外のボタンは、今の決まりでは先が無い）
    const button = { closest: () => null } as unknown as Element;
    expect(removalFocusTarget(button, () => heading)).toBe(heading);
    expect(removalFocusTarget(button, undefined)).toBeNull();
    // 渡した関数が null を返したときは、今の決まりにまかせる
    expect(removalFocusTarget(button, () => null)).toBeNull();
  });
});
