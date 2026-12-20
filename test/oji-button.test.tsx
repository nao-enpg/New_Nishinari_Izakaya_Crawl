// おぢのボタンの下の空きと、閉じた後のフォーカス（app/components/oji-button.tsx。specs/010-oji-consult の contracts/screens.md の 1、
// WCAG 2.4.11。レビューの M3・L7）。
// - ボタンを出している間だけ、<html> に --oji-button-space（直径 72px と下の余白 1rem）を書く。出さなくなったら・外れたら消す
//   （app/app.css の <body> の下の余白と scroll-padding-bottom、帯の scroll-padding-bottom がこの分を足す）
// - 画面の移動で閉じたときは、Radix の onCloseAutoFocus を止める（フォーカスをボタンへ戻さない）。ほかの閉じ方では止めない
// - ボタンを出すのは居酒屋一覧（/izakayas）だけ（Issue #67。#53 の Nao の要望）。ほかの画面では出さず、下の空きも書かない
// workerd には DOM が無いので、フックは最小の偽の DOM（test/helpers/fake-dom.ts）で描いて確かめる。OjiButton そのもの（Radix の Sheet と
// root の loader を使う）を描くのと、/login で出ないことは E2E（e2e/oji-consult.spec.ts）。
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { handleOjiCloseAutoFocus, isOjiButtonPage, OJI_BUTTON_SPACE, useOjiButtonSpace } from "../app/components/oji-button";
import { installFakeDom, mount, type FakeDocument } from "./helpers/fake-dom";

function Probe({ shown }: { shown: boolean }) {
  useOjiButtonSpace(shown);
  return null;
}

describe("ボタンを出す画面（isOjiButtonPage。Issue #67）", () => {
  it("居酒屋一覧（/izakayas）では出す（末尾の / が付いても同じ画面）", () => {
    expect(isOjiButtonPage("/izakayas")).toBe(true);
    expect(isOjiButtonPage("/izakayas/")).toBe(true);
  });

  it.each([
    "/",
    "/izakayas/1",
    "/izakayas/1/",
    "/plans",
    "/plans/3",
    "/izakaya_plans",
    "/favorites",
    "/profile",
    "/profile/edit",
    "/contact",
    "/terms",
    "/privacy_policy",
    "/login",
    "/Izakayas",
    "/izakayasx",
    "/no-such-page",
  ])("%s では出さない", (pathname) => {
    expect(isOjiButtonPage(pathname)).toBe(false);
  });
});

describe("ボタンの分の下の空き（useOjiButtonSpace）", () => {
  let document: FakeDocument;

  beforeEach(() => {
    ({ document } = installFakeDom());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const space = () => document.documentElement.style.getPropertyValue("--oji-button-space");

  it("空きの値は、ボタンの直径 72px と下の余白 1rem", () => {
    expect(OJI_BUTTON_SPACE).toBe("calc(72px + 1rem)");
  });

  it("出している間だけ <html> に書き、出さなくなったら消す", async () => {
    const view = await mount(document, <Probe shown />);
    expect(space()).toBe("calc(72px + 1rem)");
    await view.rerender(<Probe shown={false} />);
    expect(space()).toBe("");
    await view.rerender(<Probe shown />);
    expect(space()).toBe("calc(72px + 1rem)");
  });

  it("出していない（ハイドレーションの前・居酒屋一覧でない画面）ときは書かない", async () => {
    await mount(document, <Probe shown={false} />);
    expect(space()).toBe("");
  });

  it("外れたら消す", async () => {
    const view = await mount(document, <Probe shown />);
    await view.unmount();
    expect(space()).toBe("");
  });
});

describe("閉じた後のフォーカス（handleOjiCloseAutoFocus）", () => {
  it("画面の移動で閉じたときは、ボタンへ戻さない（preventDefault）。印は1回で下ろす", () => {
    const closedByNavigation = { current: true };
    const event = { preventDefault: vi.fn() };
    handleOjiCloseAutoFocus(closedByNavigation, event);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(closedByNavigation.current).toBe(false);
    // 次に閉じたとき（閉じるボタン・Esc・背景）は、ボタンへ戻す
    const next = { preventDefault: vi.fn() };
    handleOjiCloseAutoFocus(closedByNavigation, next);
    expect(next.preventDefault).not.toHaveBeenCalled();
  });

  it("閉じるボタン・Esc・背景で閉じたときは止めない（Radix がボタンへ戻す）", () => {
    const event = { preventDefault: vi.fn() };
    handleOjiCloseAutoFocus({ current: false }, event);
    expect(event.preventDefault).not.toHaveBeenCalled();
  });
});
