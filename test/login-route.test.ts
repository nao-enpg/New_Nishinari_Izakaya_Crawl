// /login と旧 URL /oauth/google の loader のテスト（specs/003-auth-mypage の contracts/http.md の「経路の一覧」、research.md R-11・R-12、FR-004・FR-033、tasks.md T055）。
// loader を直接呼ぶ（D1 は使わない）。ログイン中かどうかは、root の middleware が入れる userContext で決まる。
import { RouterContextProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { loader as loginLoader } from "../app/routes/login";
import { loader as oauthGoogleLoader } from "../app/routes/oauth-google";
import { userContext } from "../app/lib/auth/user-context";

const ORIGIN = "https://example.com";
const USER = { id: 7, name: "合成ユーザー7" };

function contextWith(user: typeof USER | null): RouterContextProvider {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  return context;
}

function runLogin(path: string, user: typeof USER | null): unknown {
  const args = { request: new Request(`${ORIGIN}${path}`), context: contextWith(user), params: {} };
  return (loginLoader as (args: unknown) => unknown)(args);
}

/** 投げられた応答（redirect）を取り出す。投げなければ失敗 */
function thrownResponse(path: string, user: typeof USER | null): Response {
  try {
    runLogin(path, user);
  } catch (thrown) {
    expect(thrown).toBeInstanceOf(Response);
    return thrown as Response;
  }
  throw new Error("応答が投げられるはず");
}

function oauthGoogle(path: string): Response {
  const args = { request: new Request(`${ORIGIN}${path}`), context: contextWith(null), params: {} };
  try {
    (oauthGoogleLoader as (args: unknown) => unknown)(args);
  } catch (thrown) {
    expect(thrown).toBeInstanceOf(Response);
    return thrown as Response;
  }
  throw new Error("応答が投げられるはず");
}

describe("/login: 未ログインは画面を出す（戻り先を確かめた値を返す）", () => {
  it("正しい return_to は、そのまま返す", () => {
    expect(runLogin("/login?locale=en&return_to=%2Fcontact%3Flocale%3Den", null)).toEqual({ returnTo: "/contact?locale=en" });
  });

  it("外のサイト・不正な return_to は、その言語のトップにする", () => {
    for (const bad of ["https://evil.example/", "//evil.example", "%2F%2Fevil.example", "%2Flogin", "%2Fprofile.data"]) {
      expect(runLogin(`/login?locale=en&return_to=${bad}`, null), bad).toEqual({ returnTo: "/?locale=en" });
    }
  });

  it("return_to が無いときは、その言語のトップ。言語が無ければ日本語", () => {
    expect(runLogin("/login?locale=en", null)).toEqual({ returnTo: "/?locale=en" });
    expect(runLogin("/login", null)).toEqual({ returnTo: "/?locale=ja" });
    expect(runLogin("/login?locale=xx", null)).toEqual({ returnTo: "/?locale=ja" });
  });
});

describe("/login: ログイン済みは画面を出さずに 302 で移す", () => {
  it("正しい return_to へ移す", () => {
    const response = thrownResponse("/login?locale=ja&return_to=%2Fcontact%3Flocale%3Dja", USER);
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/contact?locale=ja");
  });

  it("外のサイト・.data・return_to 無しは、その言語のトップへ", () => {
    for (const path of [
      "/login?locale=en&return_to=https%3A%2F%2Fevil.example%2F",
      "/login?locale=en&return_to=%2Fprofile.data%3Flocale%3Den",
      "/login?locale=en",
    ]) {
      const response = thrownResponse(path, USER);
      expect(response.status, path).toBe(302);
      expect(response.headers.get("Location"), path).toBe("/?locale=en");
    }
  });

  it("言語が無ければ、日本語のトップへ", () => {
    expect(thrownResponse("/login", USER).headers.get("Location")).toBe("/?locale=ja");
  });
});

describe("/oauth/google（旧 URL）: /login へ 302", () => {
  it("言語だけを引き継ぎ、ほかのクエリは捨てる", () => {
    const response = oauthGoogle("/oauth/google?locale=en&foo=1");
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/login?locale=en");
  });

  it("言語が無い・不正なときは ja", () => {
    expect(oauthGoogle("/oauth/google").headers.get("Location")).toBe("/login?locale=ja");
    expect(oauthGoogle("/oauth/google?locale=xx&return_to=%2Fcontact").headers.get("Location")).toBe("/login?locale=ja");
  });
});
