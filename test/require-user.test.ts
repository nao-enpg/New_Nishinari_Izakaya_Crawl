// 要ログインの判定のテスト（specs/003-auth-mypage の contracts/http.md の「要ログインの誘導」、research.md R-04・R-10、FR-010〜FR-012）。
// requireUser はログイン中ならユーザーを返し、そうでなければ 302 を投げる。D1 は使わない。
import { RouterContextProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { loginRedirect, requireUser, shouldExplainLogin } from "../app/lib/auth/require-user.server";
import { userContext } from "../app/lib/auth/user-context";

const ORIGIN = "https://example.com";
const USER = { id: 7, name: "合成ユーザー7" };

function contextWith(user: typeof USER | null): RouterContextProvider {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  return context;
}

/** requireUser が投げた応答を取り出す（投げなければ失敗） */
function thrownResponse(fn: () => unknown): Response {
  try {
    fn();
  } catch (thrown) {
    expect(thrown).toBeInstanceOf(Response);
    return thrown as Response;
  }
  throw new Error("応答が投げられるはず");
}

function guest(path: string, method = "GET", returnTo?: string): Response {
  return thrownResponse(() => requireUser(contextWith(null), new Request(`${ORIGIN}${path}`, { method }), returnTo));
}

describe("ログイン中", () => {
  it("ユーザー（番号と名前）を返す", () => {
    expect(requireUser(contextWith(USER), new Request(`${ORIGIN}/profile`))).toEqual(USER);
    expect(requireUser(contextWith(USER), new Request(`${ORIGIN}/profile`, { method: "POST" }), "/profile")).toEqual(USER);
  });
});

describe("未ログインの GET・HEAD（戻り先は要求のパスとクエリ）", () => {
  it("/profile?locale=en は、302 で /login?locale=en&return_to=%2Fprofile%3Flocale%3Den", () => {
    const response = guest("/profile?locale=en");
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/login?locale=en&return_to=%2Fprofile%3Flocale%3Den");
  });

  it("言語が無ければ日本語（言語の指定は locale=ja）。戻り先の ?locale も、要求のとおり", () => {
    expect(guest("/profile").headers.get("Location")).toBe("/login?locale=ja&return_to=%2Fprofile");
    expect(guest("/profile?locale=xx").headers.get("Location")).toBe("/login?locale=ja&return_to=%2Fprofile%3Flocale%3Dxx");
    expect(guest("/profile/edit?locale=ja").headers.get("Location")).toBe("/login?locale=ja&return_to=%2Fprofile%2Fedit%3Flocale%3Dja");
  });

  it("HEAD も GET と同じ", () => {
    expect(guest("/profile?locale=en", "HEAD").headers.get("Location")).toBe("/login?locale=en&return_to=%2Fprofile%3Flocale%3Den");
  });

  it("要求の URL の # から後ろは要求に届かない。ほかのクエリは残す", () => {
    expect(guest("/profile?a=1&locale=en&b=%E3%81%82").headers.get("Location")).toBe(
      `/login?locale=en&return_to=${encodeURIComponent("/profile?a=1&locale=en&b=%E3%81%82")}`,
    );
  });
});

describe("未ログインの状態を変える要求（戻り先は呼ぶ側が渡した画面の URL）", () => {
  it("POST /profile?locale=en に、画面の URL /profile?locale=en を渡すと、GET と同じ行き先", () => {
    const response = guest("/profile?locale=en", "POST", "/profile?locale=en");
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/login?locale=en&return_to=%2Fprofile%3Flocale%3Den");
  });

  it("言語は要求の ?locale=。戻り先は渡された値（要求のパスではない）", () => {
    expect(guest("/profile.data?locale=en", "POST", "/profile?locale=en").headers.get("Location")).toBe(
      "/login?locale=en&return_to=%2Fprofile%3Flocale%3Den",
    );
    expect(guest("/profile", "PATCH", "/profile/edit").headers.get("Location")).toBe("/login?locale=ja&return_to=%2Fprofile%2Fedit");
  });

  it("渡し忘れたときは、return_to を付けない（要求の URL を勝手に使わない）", () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      expect(guest("/profile?locale=en", method).headers.get("Location"), method).toBe("/login?locale=en");
    }
  });
});

describe("画面のデータの URL（.data）でも、戻り先に .data と _routes が入らない", () => {
  it("/profile.data?locale=en は、/profile?locale=en", () => {
    expect(guest("/profile.data?locale=en").headers.get("Location")).toBe("/login?locale=en&return_to=%2Fprofile%3Flocale%3Den");
  });

  it("_routes（React Router が付ける、読む経路の絞り込み）も外す", () => {
    expect(guest("/profile.data?locale=en&_routes=root%2Croutes%2Fprofile").headers.get("Location")).toBe(
      "/login?locale=en&return_to=%2Fprofile%3Flocale%3Den",
    );
    expect(guest("/profile.data?_routes=routes%2Fprofile").headers.get("Location")).toBe("/login?locale=ja&return_to=%2Fprofile");
  });

  it("トップの .data（/_.data）は、/ になる", () => {
    // 要ログインの画面ではないが、パスの外し方は同じ
    expect(guest("/_.data?locale=en").headers.get("Location")).toBe("/login?locale=en&return_to=%2F%3Flocale%3Den");
  });

  it("入れ子のパスの .data も外す", () => {
    expect(guest("/profile/edit.data?locale=en").headers.get("Location")).toBe("/login?locale=en&return_to=%2Fprofile%2Fedit%3Flocale%3Den");
  });

  it("Location は redirect の形（本文なし）で、.data の要求でも Response が投げられる", () => {
    const response = guest("/profile.data?locale=en");
    expect(response.status).toBe(302);
    expect(response.body).toBeNull();
  });
});

describe("戻り先を受け付けないとき（return_to を付けない）", () => {
  it.each([["/login?locale=en"], ["/logout"], ["/auth/session"], ["/__/auth/handler"], ["/__e2e/login"]])(
    "GET %s は、内部の口なので戻り先にしない（/login?locale=… だけ）",
    (path) => {
      expect(guest(path).headers.get("Location")).toBe("/login?locale=" + (path.includes("locale=en") ? "en" : "ja"));
    },
  );

  it.each([["https://evil.example/"], ["//evil.example"], ["/\\evil.example"], ["javascript:alert(1)"], ["%2F%2Fevil.example"], ["/.//evil.example"]])(
    "呼ぶ側が渡した戻り先 %s は受け付けず、return_to を付けない",
    (returnTo) => {
      expect(guest("/profile?locale=en", "POST", returnTo).headers.get("Location")).toBe("/login?locale=en");
    },
  );

  it("渡した戻り先の # から後ろは捨てる", () => {
    expect(guest("/profile", "POST", "/profile?locale=en#top").headers.get("Location")).toBe(
      "/login?locale=ja&return_to=%2Fprofile%3Flocale%3Den",
    );
  });
});

// 「ログインが切れた」の理由（specs/007-error-notices の research.md R-04、contracts/http.md の 1、tasks.md T027）。
// 状態を変える要求（POST・PATCH・PUT・DELETE）でログインしていなかったときだけ、302 に Cookie のフラッシュ alert:session_expired を付ける。
// GET・HEAD（ブックマークからマイページを開いた、など）には付けない（初めからログインしていない人に「切れた」と言わない）
const SESSION_EXPIRED_COOKIE = "flash=alert:session_expired; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=60";

describe("shouldExplainLogin（ログインが切れた理由を出すか）", () => {
  it.each(["POST", "PATCH", "PUT", "DELETE", "post", "delete"])("%s は真", (method) => {
    expect(shouldExplainLogin(method)).toBe(true);
  });

  it.each(["GET", "HEAD", "get", "head"])("%s は偽", (method) => {
    expect(shouldExplainLogin(method)).toBe(false);
  });
});

describe("loginRedirect の Set-Cookie（F7）", () => {
  it.each(["POST", "PATCH", "PUT", "DELETE"])("%s の未ログイン: 302 に flash=alert:session_expired を1つ付ける。戻り先は今のまま", (method) => {
    const response = guest("/profile?locale=en", method, "/profile?locale=en");
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/login?locale=en&return_to=%2Fprofile%3Flocale%3Den");
    expect(response.headers.getSetCookie()).toEqual([SESSION_EXPIRED_COOKIE]);
  });

  it.each(["GET", "HEAD"])("%s の未ログイン: Set-Cookie を付けない", (method) => {
    const response = guest("/profile?locale=en", method);
    expect(response.status).toBe(302);
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it("画面のデータの要求（.data）の POST も同じ（戻り先は呼ぶ側が渡した画面の URL）", () => {
    const response = guest("/favorites.data?izakaya_id=2&locale=ja", "POST", "/izakayas?locale=ja");
    expect(response.headers.get("Location")).toBe("/login?locale=ja&return_to=%2Fizakayas%3Flocale%3Dja");
    expect(response.headers.getSetCookie()).toEqual([SESSION_EXPIRED_COOKIE]);
  });

  it("戻り先を受け付けないとき（return_to なし）も、状態を変える要求なら付ける", () => {
    const response = guest("/profile?locale=ja", "POST", "https://evil.example/");
    expect(response.headers.get("Location")).toBe("/login?locale=ja");
    expect(response.headers.getSetCookie()).toEqual([SESSION_EXPIRED_COOKIE]);
  });

  it("loginRedirect を直接呼んでも同じ（名前の更新で行が無いときの誘導）", () => {
    const post = loginRedirect(new Request(`${ORIGIN}/profile?locale=ja`, { method: "POST" }), "/profile?locale=ja");
    expect(post.headers.getSetCookie()).toEqual([SESSION_EXPIRED_COOKIE]);
    const get = loginRedirect(new Request(`${ORIGIN}/profile?locale=ja`));
    expect(get.headers.getSetCookie()).toEqual([]);
  });
});
