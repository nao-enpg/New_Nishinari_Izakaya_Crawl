// 確認つきの削除のボタン（app/components/delete-button.tsx。旅程表の削除・店を外す）の送り方（specs/007-error-notices の research.md S-04 の A・R-03、
// data-model.md の 7、tasks.md T032）。動き出した後は、画面の中の確認（Issue #85）の「削除」で fetcher で送り、通信・サーバーの失敗は画面の下の帯に出す。
// 動き出すまでは今どおり押せない（JavaScript が無いまま確認なしに消えないように。差分台帳 C-022）。
// workerd には DOM が無いので、動き出す前の描画と、帯の知らせを決める純粋な関数を確かめる。押したときの動きは E2E（e2e/error-notices.spec.ts・e2e/in-page-actions.spec.ts）
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { DeleteButton, type DeleteButtonProps } from "../app/components/delete-button";
import { noticeForActionResult } from "../app/lib/action-notice";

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
