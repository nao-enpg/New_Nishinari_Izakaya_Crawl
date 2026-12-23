// 失敗の分け方（app/lib/action-failure.ts。specs/007-error-notices の data-model.md の 1、research.md R-02・R-03〈T003 で確かめた形〉、tasks.md T004）。
// clientAction の serverAction() が投げる値を、投げ直す（rethrow）・通信の失敗（network）・サーバーの失敗（server）に分ける。
import { redirect, UNSAFE_ErrorResponseImpl } from "react-router";
import { describe, expect, it } from "vitest";

import { classifyThrown, isFailedActionResult, replaceRedirectToSamePage, runServerAction } from "../app/lib/action-failure";
import * as favoriteRoute from "../app/routes/favorite";
import * as favoritesRoute from "../app/routes/favorites";
import * as izakayaPlanRoute from "../app/routes/izakaya-plan";
import * as izakayaReviewsRoute from "../app/routes/izakaya-reviews";
import * as planRoute from "../app/routes/plan";
import * as plansRoute from "../app/routes/plans";
import * as profileRoute from "../app/routes/profile";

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
    // クチコミを書く口（F23）の上限・食い違い・検証は、読み直しを止めない（4xx の既定のまま）
    ["クチコミの 429", { ok: false, error: "limited" }],
    ["クチコミの 409", { ok: false, error: "conflict" }],
    ["クチコミの 422", { ok: false, error: "validation", reasons: ["blank"] }],
    ["文字列", "network"],
  ])("%s は偽", (_, value) => {
    expect(isFailedActionResult(value)).toBe(false);
  });
});

// 経路の clientAction（specs/007-error-notices の research.md R-03、tasks.md T036）。
// お気に入り（登録・解除）・名前・旅程表の作成・更新と削除・店を外すは、clientAction で serverAction() を runServerAction に包む
// （通信・サーバーの失敗で画面がエラーページに替わらないように）。返した値はそのまま、リダイレクトと 404 は投げ直す
describe("経路の clientAction（T036）", () => {
  type ClientAction = (args: { serverAction: () => Promise<unknown> }) => Promise<unknown>;
  const routes = [
    ["favorites（登録）", favoritesRoute],
    ["favorite（解除）", favoriteRoute],
    ["profile（名前）", profileRoute],
    ["plans（作成）", plansRoute],
    ["plan（更新・削除）", planRoute],
    ["izakaya-plan（店を外す）", izakayaPlanRoute],
    ["izakaya-reviews（クチコミを書く。F23）", izakayaReviewsRoute],
  ] as const;

  describe.each(routes)("%s", (_name, route) => {
    const clientAction = (route as unknown as { clientAction?: ClientAction }).clientAction;

    it("clientAction がある", () => {
      expect(typeof clientAction).toBe("function");
    });

    it("返した値はそのまま。通信の失敗は network、サーバーの失敗は server（投げない）", async () => {
      const value = { ok: true };
      expect(await clientAction!({ serverAction: async () => value })).toBe(value);
      expect(await clientAction!({ serverAction: async () => Promise.reject(new TypeError("Failed to fetch")) })).toEqual({ ok: false, error: "network" });
      expect(await clientAction!({ serverAction: async () => Promise.reject(errorResponse(500)) })).toEqual({ ok: false, error: "server" });
      expect(await clientAction!({ serverAction: async () => Promise.reject(new Error("Unexpected Server Error")) })).toEqual({ ok: false, error: "server" });
    });

    it("404 のエラーの応答は投げ直す（404 のエラーページは今のまま）", async () => {
      const notFound = errorResponse(404);
      await expect(clientAction!({ serverAction: async () => Promise.reject(notFound) })).rejects.toBe(notFound);
    });
  });
});

// 削除・店を外すの成功の後の移動の履歴（tasks.md T033 の「履歴の数が今と同じ」）。
// 今の <Form> の送信は、移り先が今の画面（パスとクエリ）と同じなら履歴を置き換える（React Router の決まり）。fetcher の移動は置き換えないので、
// 同じ画面への転送のときだけ、X-Remix-Replace を付けた転送にして投げ直す。ほかの値は同じ値のまま
describe("replaceRedirectToSamePage", () => {
  it("転送先が今の画面（パスとクエリ）と同じなら、X-Remix-Replace を付けた同じ転送（状態コードと Location はそのまま）", () => {
    const thrown = redirect("/plans?locale=ja", { status: 303, headers: { "X-Remix-Revalidate": "yes" } });
    const replaced = replaceRedirectToSamePage(thrown, "/plans?locale=ja");
    expect(replaced).toBeInstanceOf(Response);
    expect(replaced).not.toBe(thrown);
    const response = replaced as Response;
    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe("/plans?locale=ja");
    expect(response.headers.get("X-Remix-Replace")).not.toBeNull();
    expect(response.headers.get("X-Remix-Revalidate")).toBe("yes");
  });

  it("転送先が違う画面なら、同じ値（作成・更新の後の詳細へ。今どおり履歴を足す）", () => {
    const thrown = redirect("/plans/3?locale=ja", 303);
    expect(replaceRedirectToSamePage(thrown, "/plans/3/edit?locale=ja")).toBe(thrown);
    // クエリが違えば違う画面（今の React Router の決まりと同じ）
    const other = redirect("/plans?locale=ja", 303);
    expect(replaceRedirectToSamePage(other, "/plans")).toBe(other);
  });

  it("転送でない値は同じ値（エラーの応答・Error・リダイレクトでない Response）", () => {
    const notFound = errorResponse(404);
    expect(replaceRedirectToSamePage(notFound, "/plans?locale=ja")).toBe(notFound);
    const error = new TypeError("Failed to fetch");
    expect(replaceRedirectToSamePage(error, "/plans?locale=ja")).toBe(error);
    const ok = new Response(null, { status: 200 });
    expect(replaceRedirectToSamePage(ok, "/plans?locale=ja")).toBe(ok);
  });
});
