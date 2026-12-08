// セッションの決まり（app/lib/auth/session-rules.ts。specs/003-auth-mypage の research.md R-03、data-model.md の
// sessions.id_hash・sessions.expires_at と 3 の __Host-session）。D1 は使わない。
import { describe, expect, it } from "vitest";

import {
  EXPIRED_SESSION_DELETE_LIMIT,
  LOGIN_PENDING_MAX_AGE_MS,
  SESSION_COOKIE_NAME,
  SESSION_EXTEND_THRESHOLD_DAYS,
  SESSION_LIFETIME_DAYS,
  SESSION_MAX_AGE_SECONDS,
  clearSessionCookie,
  generateSessionId,
  hashSessionId,
  isSessionIdFormat,
  needsExtension,
  serializeSessionCookie,
  sessionExpiresAt,
  sessionExtendCutoff,
} from "../../app/lib/auth/session-rules";

const DAY = 86_400_000;
const NOW = new Date("2026-12-06T03:00:00.000Z");

describe("定数", () => {
  it("期限は 30 日、延長の境目は 29 日、削除は 1,000 件、login.pending は 10 分", () => {
    expect(SESSION_LIFETIME_DAYS).toBe(30);
    expect(SESSION_EXTEND_THRESHOLD_DAYS).toBe(29);
    expect(SESSION_MAX_AGE_SECONDS).toBe(30 * 86_400);
    expect(EXPIRED_SESSION_DELETE_LIMIT).toBe(1000);
    expect(LOGIN_PENDING_MAX_AGE_MS).toBe(10 * 60 * 1000);
  });

  it("Cookie の名前は __Host-session", () => {
    expect(SESSION_COOKIE_NAME).toBe("__Host-session");
  });
});

describe("セッション ID", () => {
  it("43 文字の base64url で、毎回違う", () => {
    const ids = new Set(Array.from({ length: 50 }, () => generateSessionId()));
    expect(ids.size).toBe(50);
    for (const id of ids) {
      expect(id).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(isSessionIdFormat(id)).toBe(true);
    }
  });
});

describe("ハッシュ", () => {
  it("SHA-256 の16進の 64 文字で、同じ入力は同じ値、入力が違えば違う値", async () => {
    const id = generateSessionId();
    const hash = await hashSessionId(id);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashSessionId(id)).toBe(hash);
    expect(await hashSessionId(generateSessionId())).not.toBe(hash);
  });

  it("既知の入力の SHA-256 と一致する", async () => {
    // SHA-256("abc")
    expect(await hashSessionId("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("ハッシュはセッション ID と同じ文字列にならない", async () => {
    const id = generateSessionId();
    expect(await hashSessionId(id)).not.toContain(id);
  });
});

describe("Cookie の値の形の判定", () => {
  it("43 文字の base64url だけ通す", () => {
    expect(isSessionIdFormat("A".repeat(43))).toBe(true);
    expect(isSessionIdFormat("a-_".repeat(14) + "a")).toBe(true);
  });

  it.each([
    ["空", ""],
    ["42 文字", "A".repeat(42)],
    ["44 文字", "A".repeat(44)],
    ["記号（+）", "A".repeat(42) + "+"],
    ["記号（/）", "A".repeat(42) + "/"],
    ["記号（=）", "A".repeat(42) + "="],
    ["空白", "A".repeat(42) + " "],
    ["改行つき", "A".repeat(43) + "\n"],
    ["日本語", "あ".repeat(43)],
  ])("通さない: %s", (_name, value) => {
    expect(isSessionIdFormat(value)).toBe(false);
  });

  it("文字列でない値は通さない", () => {
    expect(isSessionIdFormat(undefined)).toBe(false);
    expect(isSessionIdFormat(null)).toBe(false);
    expect(isSessionIdFormat(123)).toBe(false);
  });
});

describe("期限と延長の要否", () => {
  it("期限は今 + 30 日、延長の境目は今 + 29 日", () => {
    expect(sessionExpiresAt(NOW).getTime()).toBe(NOW.getTime() + 30 * DAY);
    expect(sessionExtendCutoff(NOW).getTime()).toBe(NOW.getTime() + 29 * DAY);
  });

  it("expires_at が今 + 29 日より前なら延ばす", () => {
    expect(needsExtension(new Date(NOW.getTime() + 29 * DAY - 1), NOW)).toBe(true);
    expect(needsExtension(new Date(NOW.getTime() + 28 * DAY), NOW)).toBe(true);
    expect(needsExtension(new Date(NOW.getTime() + 1000), NOW)).toBe(true);
  });

  it("expires_at が今 + 29 日と同じか後なら延ばさない（SQL の expires_at < ? と同じ）", () => {
    expect(needsExtension(new Date(NOW.getTime() + 29 * DAY), NOW)).toBe(false);
    expect(needsExtension(new Date(NOW.getTime() + 29 * DAY + 1), NOW)).toBe(false);
    expect(needsExtension(new Date(NOW.getTime() + 30 * DAY), NOW)).toBe(false);
  });
});

describe("Cookie の文字列", () => {
  it("作る: 属性と Max-Age=2592000", () => {
    const id = "A".repeat(43);
    expect(serializeSessionCookie(id)).toBe(`__Host-session=${id}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`);
  });

  it("消す: 値が空で Max-Age=0", () => {
    expect(clearSessionCookie()).toBe("__Host-session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0");
  });

  it("__Host- の条件（Path=/ で Secure、Domain を付けない）を満たす", () => {
    for (const cookie of [serializeSessionCookie("A".repeat(43)), clearSessionCookie()]) {
      expect(cookie).toContain("Path=/");
      expect(cookie).toContain("Secure");
      expect(cookie).not.toMatch(/Domain=/i);
    }
  });
});
