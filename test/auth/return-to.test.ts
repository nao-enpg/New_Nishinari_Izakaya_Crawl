// 戻り先の確かめ（app/lib/auth/return-to.ts。specs/003-auth-mypage の contracts/session.md の「戻り先の確かめ」、research.md R-10）。
// 受け付けたら正規化した後のパスとクエリ、受け付けなければ null。トップは /?locale=<言語>。
import { describe, expect, it } from "vitest";

import { RETURN_TO_MAX_LENGTH, resolveReturnTo, sanitizeReturnTo, topPath } from "../../app/lib/auth/return-to";

const ORIGIN = "https://nishinari.example";

describe("sanitizeReturnTo: 通すもの", () => {
  it.each([
    ["/profile?locale=en", "/profile?locale=en"],
    ["/izakayas/3?locale=ja#map", "/izakayas/3?locale=ja"],
    ["/", "/"],
    ["/profile", "/profile"],
    ["/a/../profile?locale=en", "/profile?locale=en"],
    ["/profile?x=%2F%2Fevil.example", "/profile?x=%2F%2Fevil.example"],
  ])("%s", (input, expected) => {
    expect(sanitizeReturnTo(input, ORIGIN)).toBe(expected);
  });

  it("# から後ろを捨てる（クエリだけ・# だけ）", () => {
    expect(sanitizeReturnTo("/profile#a", ORIGIN)).toBe("/profile");
    expect(sanitizeReturnTo("/profile?locale=en#a", ORIGIN)).toBe("/profile?locale=en");
  });
});

describe("sanitizeReturnTo: トップにする（null）", () => {
  it.each([
    ["無い（null）", null],
    ["無い（undefined）", undefined],
    ["空", ""],
    ["空白だけ", "  "],
    ["外のサイト", "https://evil.example/"],
    ["プロトコル相対", "//evil.example"],
    ["/ の後に \\", "/\\evil.example"],
    ["javascript:", "javascript:alert(1)"],
    ["エンコードした //（デコードした後の値で確かめる）", "%2F%2Fevil.example"],
    ["先頭の / だけエンコードしない //", "/%2Fevil.example"],
    ["エンコードした \\", "/%5Cevil.example"],
    ["制御文字（改行）", "/profile\nx"],
    ["エンコードした制御文字", "/profile%0Ax"],
    ["タブ（URL の解釈で消える文字）", "/\t/evil.example"],
    ["\\ を含む", "/profile\\x"],
    ["壊れたエンコード", "/profile%E0%A4%A"],
    ["相対パス", "profile"],
  ])("%s", (_name, input) => {
    expect(sanitizeReturnTo(input, ORIGIN)).toBeNull();
  });
});

describe("sanitizeReturnTo: 内部の口", () => {
  it.each([
    "/login",
    "/login?return_to=%2Fprofile",
    "/login/extra",
    "/logout",
    "/auth/session",
    "/auth/",
    "/__/auth/handler",
    "/__e2e/login",
    "/a/../login",
    "/%6Cogin",
  ])("%s", (input) => {
    expect(sanitizeReturnTo(input, ORIGIN)).toBeNull();
  });
});

describe("sanitizeReturnTo: .data で終わるパス", () => {
  it.each(["/profile.data?locale=en", "/profile.data", "/izakayas/3.data?x=1", "/_root.data"])("%s", (input) => {
    expect(sanitizeReturnTo(input, ORIGIN)).toBeNull();
  });

  it(".data がクエリの中にあるだけなら通す", () => {
    expect(sanitizeReturnTo("/profile?x=a.data", ORIGIN)).toBe("/profile?x=a.data");
  });
});

describe("sanitizeReturnTo: ドット区間で // になる値（正規化の後で外のサイトへ移るため）", () => {
  it.each(["/.//evil.example", "/..//evil.example", "/%2e//evil.example", "/a/..//evil.example"])("%s", (input) => {
    expect(sanitizeReturnTo(input, ORIGIN)).toBeNull();
    // 前提の確認: 正規化すると // で始まる
    expect(new URL(input, ORIGIN).pathname.startsWith("//")).toBe(true);
  });
});

describe("sanitizeReturnTo: 長さの境目", () => {
  it("2,048 文字は通る", () => {
    const value = "/" + "a".repeat(RETURN_TO_MAX_LENGTH - 1);
    expect(value.length).toBe(2048);
    expect(sanitizeReturnTo(value, ORIGIN)).toBe(value);
  });

  it("2,049 文字は拒む", () => {
    const value = "/" + "a".repeat(RETURN_TO_MAX_LENGTH);
    expect(value.length).toBe(2049);
    expect(sanitizeReturnTo(value, ORIGIN)).toBeNull();
  });

  it("上限は 2,048", () => {
    expect(RETURN_TO_MAX_LENGTH).toBe(2048);
  });
});

describe("sanitizeReturnTo: 返す値の当て直し", () => {
  it("返す値は / で始まり、// と /\\ で始まらない", () => {
    const inputs = ["/profile", "/a/../b", "/%2e/x", "/./x?y=1", "/x/%2e%2e/y"];
    for (const input of inputs) {
      const result = sanitizeReturnTo(input, ORIGIN);
      expect(result).not.toBeNull();
      expect(result!.startsWith("/")).toBe(true);
      expect(result!.startsWith("//")).toBe(false);
      expect(result!.startsWith("/\\")).toBe(false);
    }
  });

  it("サイトのオリジンは結果に入らない（パスとクエリだけ）", () => {
    expect(sanitizeReturnTo("/profile?locale=en", "http://localhost:5173")).toBe("/profile?locale=en");
  });
});

describe("topPath と resolveReturnTo", () => {
  it("トップは /?locale=<言語>", () => {
    expect(topPath("ja")).toBe("/?locale=ja");
    expect(topPath("en")).toBe("/?locale=en");
  });

  it("受け付けなければ、その言語のトップを返す", () => {
    expect(resolveReturnTo("https://evil.example/", ORIGIN, "en")).toBe("/?locale=en");
    expect(resolveReturnTo(null, ORIGIN, "ja")).toBe("/?locale=ja");
    expect(resolveReturnTo("/profile.data?locale=en", ORIGIN, "ja")).toBe("/?locale=ja");
  });

  it("受け付けたら正規化した値を返す", () => {
    expect(resolveReturnTo("/profile?locale=en#x", ORIGIN, "ja")).toBe("/profile?locale=en");
  });
});
