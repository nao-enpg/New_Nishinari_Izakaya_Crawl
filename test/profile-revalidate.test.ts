// マイページの名前のその場の編集（POST /profile、inline=1）の後に、マイページと root の loader を読み直す条件のテスト
// （app/routes/profile.tsx と app/root.tsx の shouldRevalidate。specs/007-error-notices の research.md R-03、data-model.md の 1・7、tasks.md T031）。
// 送った結果が通信・サーバー・ログインの失敗の値なら読み直さない（電波が無いと読み直しも失敗し、画面がエラーページに替わるため）。
// 成功（{ ok: true }。新しい名前を出すために読み直す）・422 の値・送信なしは、defaultShouldRevalidate のまま
import type { ShouldRevalidateFunctionArgs } from "react-router";
import { describe, expect, it } from "vitest";

import { shouldRevalidate as rootShouldRevalidate } from "../app/root";
import { shouldRevalidate as profileShouldRevalidate } from "../app/routes/profile";

const ORIGIN = "https://example.com";

function args(actionResult: unknown, defaultShouldRevalidate: boolean, submitted = true): ShouldRevalidateFunctionArgs {
  return {
    currentUrl: new URL("/profile?locale=ja", ORIGIN),
    nextUrl: new URL("/profile?locale=ja", ORIGIN),
    currentParams: {},
    nextParams: {},
    ...(submitted ? { formAction: "/profile?locale=ja", formMethod: "POST" } : {}),
    actionResult,
    defaultShouldRevalidate,
  } as ShouldRevalidateFunctionArgs;
}

describe.each([
  ["マイページ（profile.tsx）", profileShouldRevalidate],
  ["root", rootShouldRevalidate],
] as const)("%s の shouldRevalidate", (_name, shouldRevalidate) => {
  it.each([{ ok: false, error: "network" }, { ok: false, error: "server" }, { error: "unauthenticated" }] as const)(
    "actionResult が %j のときは、defaultShouldRevalidate が真でも false",
    (actionResult) => {
      expect(shouldRevalidate(args(actionResult, true))).toBe(false);
      expect(shouldRevalidate(args(actionResult, false))).toBe(false);
    },
  );

  it.each([{ ok: true }, { error: "invalid_name", reason: "blank", name: "" }, undefined] as const)(
    "actionResult が %j のときは、defaultShouldRevalidate のまま",
    (actionResult) => {
      expect(shouldRevalidate(args(actionResult, true))).toBe(true);
      expect(shouldRevalidate(args(actionResult, false))).toBe(false);
    },
  );

  it("送信なし（移動）は、defaultShouldRevalidate のまま", () => {
    expect(shouldRevalidate(args(undefined, true, false))).toBe(true);
    expect(shouldRevalidate(args(undefined, false, false))).toBe(false);
  });
});
