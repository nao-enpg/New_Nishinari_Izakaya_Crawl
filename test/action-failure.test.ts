// 失敗の分け方（app/lib/action-failure.ts。specs/007-error-notices の data-model.md の 1、research.md R-02・R-03〈T003 で確かめた形〉、tasks.md T004）。
// clientAction の serverAction() が投げる値を、投げ直す（rethrow）・通信の失敗（network）・サーバーの失敗（server）に分ける。
import { redirect, UNSAFE_ErrorResponseImpl } from "react-router";
import { describe, expect, it } from "vitest";

import { classifyThrown, isFailedActionResult, runServerAction } from "../app/lib/action-failure";

/** React Router のエラーの応答（single fetch がブラウザで投げる ErrorResponseImpl。isRouteErrorResponse が真） */
const errorResponse = (status: number) => new UNSAFE_ErrorResponseImpl(status, "Error", null);

describe("classifyThrown（R-03）", () => {
  describe("投げ直す（rethrow）", () => {
    it.each([302, 303])("redirect() が作る %s の Response（Location あり。T003: ブラウザの unwrapSingleFetchResult が投げる形）", (status) => {
      const thrown = redirect("/login?locale=ja", status);
      expect(thrown).toBeInstanceOf(Response);
      expect(thrown.headers.get("Location")).toBe("/login?locale=ja");
      expect(classifyThrown(thrown)).toEqual({ kind: "rethrow" });
    });

    it.each([301, 307, 308])("ほかのリダイレクトの Response（%s）", (status) => {
      expect(classifyThrown(new Response(null, { status, headers: { Location: "/" } }))).toEqual({ kind: "rethrow" });
    });

    it.each([400, 403, 404, 409, 499])("エラーの応答で %s（isRouteErrorResponse が真）", (status) => {
      expect(classifyThrown(errorResponse(status))).toEqual({ kind: "rethrow" });
    });

    it("404 の Response をそのまま投げた", () => {
      expect(classifyThrown(new Response(null, { status: 404 }))).toEqual({ kind: "rethrow" });
    });

    it("画面の移動で取り消された（DOMException の AbortError）", () => {
      expect(classifyThrown(new DOMException("The operation was aborted.", "AbortError"))).toEqual({ kind: "rethrow" });
    });
  });

  describe("サーバーの失敗（server）", () => {
    it.each([500, 502, 503])("エラーの応答で %s", (status) => {
      expect(classifyThrown(errorResponse(status))).toEqual({ kind: "failure", failure: "server" });
    });

    it("500 の Response をそのまま投げた", () => {
      expect(classifyThrown(new Response(null, { status: 500 }))).toEqual({ kind: "failure", failure: "server" });
    });

    it("本番で中身を消した Error（new Error(\"Unexpected Server Error\")。T003）", () => {
      expect(classifyThrown(new Error("Unexpected Server Error"))).toEqual({ kind: "failure", failure: "server" });
    });

    it("turbo-stream の応答を読めない Error で、cause が TypeError でない（壊れた応答）", () => {
      const thrown = new Error("Unable to decode turbo-stream response", { cause: new SyntaxError("Unexpected token") });
      expect(classifyThrown(thrown)).toEqual({ kind: "failure", failure: "server" });
    });

    it("turbo-stream の応答を読めない Error で、cause が無い", () => {
      expect(classifyThrown(new Error("Unable to decode turbo-stream response"))).toEqual({ kind: "failure", failure: "server" });
    });

    it.each([["文字列", "x"], ["null", null], ["undefined", undefined], ["オブジェクト", { message: "x" }]])("Error でない値（%s）", (_, thrown) => {
      expect(classifyThrown(thrown)).toEqual({ kind: "failure", failure: "server" });
    });
  });

  describe("通信の失敗（network）", () => {
    it("fetch が届かない（new TypeError(\"Failed to fetch\")）", () => {
      expect(classifyThrown(new TypeError("Failed to fetch"))).toEqual({ kind: "failure", failure: "network" });
    });

    it("応答の途中で通信が切れて本文を読めない（cause が TypeError の Error。T003）", () => {
      const thrown = new Error("Unable to decode turbo-stream response", { cause: new TypeError("network error") });
      expect(classifyThrown(thrown)).toEqual({ kind: "failure", failure: "network" });
    });
  });
});

describe("runServerAction（R-03）", () => {
  it("serverAction() の値をそのまま返す（成功・401・404・409・422 の data() の値）", async () => {
    for (const value of [
      { ok: true },
      { ok: false, error: "unauthenticated" },
      { ok: false, error: "conflict" },
      { error: "invalid_name", reason: "blank", name: "" },
      { favoriteId: 3 },
    ]) {
      expect(await runServerAction(async () => value)).toBe(value);
    }
  });

  it("通信の失敗は { ok: false, error: \"network\" } にして返す（投げない）", async () => {
    expect(
      await runServerAction(async () => {
        throw new TypeError("Failed to fetch");
      }),
    ).toEqual({ ok: false, error: "network" });
  });

  it("サーバーの失敗は { ok: false, error: \"server\" } にして返す（投げない）", async () => {
    expect(
      await runServerAction(async () => {
        throw errorResponse(500);
      }),
    ).toEqual({ ok: false, error: "server" });
    expect(
      await runServerAction(async () => {
        throw new Error("Unexpected Server Error");
      }),
    ).toEqual({ ok: false, error: "server" });
  });

  it("リダイレクト・404・取り消しは、同じ値を投げ直す", async () => {
    for (const thrown of [redirect("/login", 302), errorResponse(404), new DOMException("aborted", "AbortError")]) {
      await expect(
        runServerAction(async () => {
          throw thrown;
        }),
      ).rejects.toBe(thrown);
    }
  });
});

describe("isFailedActionResult（R-03。真なら読み直さない）", () => {
  it.each([
    ["clientAction の通信の失敗", { ok: false, error: "network" }],
    ["clientAction のサーバーの失敗", { ok: false, error: "server" }],
    ["並べ替えの 401", { ok: false, error: "unauthenticated" }],
    ["お気に入りの 401", { favoriteId: null, error: "unauthenticated" }],
    ["名前の 401", { error: "unauthenticated" }],
  ])("%s は真", (_, value) => {
    expect(isFailedActionResult(value)).toBe(true);
  });

  it.each([
    ["undefined", undefined],
    ["null", null],
    ["成功（名前・並べ替え）", { ok: true }],
    ["成功（お気に入り）", { favoriteId: 3 }],
    ["お気に入りの見つからない", { favoriteId: null, notFound: true }],
    ["名前の 422", { error: "invalid_name", reason: "blank", name: "" }],
    ["旅程表の 422", { failure: "validation", values: { name: "", isPublic: false, description: "" }, reasons: ["blank"] }],
    ["並べ替えの 409", { ok: false, error: "conflict" }],
    ["並べ替えの 404", { ok: false, error: "not_found" }],
    ["文字列", "network"],
  ])("%s は偽", (_, value) => {
    expect(isFailedActionResult(value)).toBe(false);
  });
});
