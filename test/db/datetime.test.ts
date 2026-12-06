// D1 に書く日時の形（app/lib/db-datetime.ts。specs/002-data-migration の research.md R-01、data-model.md の「共通の決まり」）。
// 取り込み・合成データ・定期の処理が SQL で書く日時と、Prisma（app/lib/db.server.ts の入口）で書く日時が、
// 同じ形になり、互いに読めることを、ローカルの D1 で確かめる。
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

import { fromLegacyTimestamp, toDbDateTime } from "../../app/lib/db-datetime";
import { createDb } from "../../app/lib/db.server";

const DB_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}\+00:00$/;

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM "tags"').run();
});

describe("toDbDateTime", () => {
  it("+00:00 付きの ISO 8601 で、ミリ秒まで", () => {
    expect(toDbDateTime(new Date("2025-06-07T12:34:56.789Z"))).toBe("2025-06-07T12:34:56.789+00:00");
    expect(toDbDateTime(new Date("2025-06-07T12:34:56Z"))).toBe("2025-06-07T12:34:56.000+00:00");
  });

  it("文字列の大小が、時刻の前後と一致する", () => {
    const times = [
      "1999-12-31T23:59:59.999Z",
      "2025-01-01T00:00:00.000Z",
      "2025-01-01T00:00:00.001Z",
      "2025-01-01T09:00:00.000Z",
      "2025-10-01T00:00:00.000Z",
      "2026-12-06T03:00:00.000Z",
    ].map((s) => new Date(s));
    const strings = times.map(toDbDateTime);
    expect([...strings].sort()).toEqual(strings);
    for (const s of strings) expect(s).toMatch(DB_DATETIME);
  });
});

describe("fromLegacyTimestamp（旧 DB の書き出しの日時）", () => {
  it("マイクロ秒をミリ秒に切り捨て、+00:00 にする（四捨五入しない）", () => {
    expect(fromLegacyTimestamp("2024-06-13T10:00:00.123456Z")).toBe("2024-06-13T10:00:00.123+00:00");
    expect(fromLegacyTimestamp("2024-06-13T10:00:00.999999Z")).toBe("2024-06-13T10:00:00.999+00:00");
    expect(fromLegacyTimestamp("2024-06-13T10:00:00.000000Z")).toBe("2024-06-13T10:00:00.000+00:00");
  });

  it("形の違う値は、値を出さずに失敗する", () => {
    expect(() => fromLegacyTimestamp("2024-06-13 10:00:00")).toThrow(/^日時の形式が違う$/);
    expect(() => fromLegacyTimestamp("2024-06-13T10:00:00.123Z")).toThrow(/^日時の形式が違う$/);
  });
});

describe("Prisma と SQL の往復（tags.created_at・tags.updated_at）", () => {
  const when = new Date("2025-06-07T12:34:56.789Z");

  it("Prisma で書いた日時は、SQL で書く形と同じ文字列になる", async () => {
    const db = createDb(env.DB);
    await db.tag.create({ data: { id: 1, name: "合成のタグ", sortOrder: 1, createdAt: when, updatedAt: when } });
    const row = await env.DB.prepare('SELECT "created_at", "updated_at" FROM "tags" WHERE "id" = 1').first<{
      created_at: string;
      updated_at: string;
    }>();
    expect(row?.created_at).toBe(toDbDateTime(when));
    expect(row?.updated_at).toBe(toDbDateTime(when));
  });

  it("SQL で書いた日時（旧 DB の値を切り捨てたもの）を、Prisma が同じ時刻として読む", async () => {
    const legacy = "2025-06-07T12:34:56.789999Z";
    await env.DB.prepare(
      'INSERT INTO "tags" ("id", "name", "sort_order", "created_at", "updated_at") VALUES (2, ?, 2, ?, ?)',
    )
      .bind("合成のタグ", fromLegacyTimestamp(legacy), toDbDateTime(when))
      .run();
    const tag = await createDb(env.DB).tag.findUniqueOrThrow({ where: { id: 2 } });
    expect(tag.createdAt.toISOString()).toBe("2025-06-07T12:34:56.789Z");
    expect(tag.updatedAt.getTime()).toBe(when.getTime());
  });

  it("SQL で書いた日時を、Prisma の比べる条件で正しく選べる", async () => {
    const stmt = env.DB.prepare(
      'INSERT INTO "tags" ("id", "name", "sort_order", "created_at", "updated_at") VALUES (?, ?, ?, ?, ?)',
    );
    const t = (iso: string) => toDbDateTime(new Date(iso));
    await env.DB.batch([
      stmt.bind(11, "古い", 1, t("2025-01-01T00:00:00.000Z"), t("2025-01-01T00:00:00.000Z")),
      stmt.bind(12, "境目", 2, t("2025-06-01T00:00:00.000Z"), t("2025-06-01T00:00:00.000Z")),
      stmt.bind(13, "新しい", 3, t("2025-06-01T00:00:00.001Z"), t("2025-06-01T00:00:00.001Z")),
    ]);
    const after = await createDb(env.DB).tag.findMany({
      where: { createdAt: { gt: new Date("2025-06-01T00:00:00.000Z") } },
      select: { id: true },
    });
    expect(after.map((r) => r.id)).toEqual([13]);
  });
});
