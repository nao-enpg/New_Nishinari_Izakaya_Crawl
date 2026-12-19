// 一覧の問い合わせの結合テスト（app/lib/izakaya-list.server.ts の listIzakayas。specs/004-izakaya の research.md R-01・R-02、
// data-model.md の 3「一覧」・4 `IzakayaListData`、tasks.md T025）。ローカルの D1（合成データ。モックにしない）で確かめる。
// 合成データは scripts/seed/synthetic.ts の SYNTHETIC_SEED_DATASET（pnpm db:seed と同じ文）。時刻は差し替える。
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { toDbDateTime } from "../../app/lib/db-datetime";
import { parseIzakayaSearch, type IzakayaSearch } from "../../app/lib/izakaya-search";
import { listIzakayas } from "../../app/lib/izakaya-list.server";
import { seededShuffle } from "../../app/lib/seeded-shuffle";
import { isLocationValid, locationExpiryCutoff } from "../../app/lib/izakaya-rules";
import { buildSeedStatements } from "../../scripts/seed/seed-sql.ts";

const NOW = new Date("2026-12-06T03:00:00.000Z");

/** 載せている店（hidden = 0 かつ place_id あり）の番号。合成データでは 8 が非表示、7 が place_id なし。19〜28 は F8 で足した座標とタグの無い店 */
const LISTED_IDS = [1, 2, 4, 5, 6, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28];

beforeEach(async () => {
  await env.DB.batch(
    ["sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
      env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
  await env.DB.batch(buildSeedStatements(NOW).map((s) => env.DB.prepare(s)));
});

/** 検索のクエリ文字列から、routes の loader と同じ手順で検索の条件を作る */
function search(query: string): IzakayaSearch {
  return parseIzakayaSearch(new URLSearchParams(query));
}

function nameQuery(name: string): string {
  return new URLSearchParams({ "q[name_cont]": name }).toString();
}

async function ids(query: string, userId: number | null = null): Promise<number[]> {
  const result = await listIzakayas(env.DB, search(query), userId, NOW);
  return result.shops.map((s) => s.id);
}

/** batch() の呼ばれた回数と、1回ごとの文の数を数える D1 の包み（中身は本物のローカルの D1） */
function countingDb() {
  const batchSizes: number[] = [];
  const db = {
    prepare: (query: string) => env.DB.prepare(query),
    batch: <T>(statements: D1PreparedStatement[]) => {
      batchSizes.push(statements.length);
      return env.DB.batch<T>(statements);
    },
  };
  return { db, batchSizes };
}

describe("載せている店だけを返す。並びは種で混ぜる（F13）", () => {
  it("非表示の店・place_id の無い店は返さない。種を渡さなければ番号の順", async () => {
    expect(await ids("")).toEqual(LISTED_IDS);
  });

  it("sort_order（表示順）は並びに使わない（番号の順。F13 の S-02）", async () => {
    await env.DB.batch([
      env.DB.prepare(`UPDATE "izakayas" SET "sort_order" = 0 WHERE "id" = 18`),
      env.DB.prepare(`UPDATE "izakayas" SET "sort_order" = 1000 WHERE "id" = 1`),
    ]);
    expect(await ids("")).toEqual(LISTED_IDS);
  });

  it("種を渡すと、番号の順に並べて seededShuffle で混ぜた並びになる（同じ種なら同じ並び。F13 の FR-001）", async () => {
    const first = await listIzakayas(env.DB, search(""), null, NOW, 777);
    const again = await listIzakayas(env.DB, search(""), null, NOW, 777);
    expect(first.shops.map((s) => s.id)).toEqual(seededShuffle(LISTED_IDS, 777));
    expect(again.shops.map((s) => s.id)).toEqual(first.shops.map((s) => s.id));
    // 表示順を変えても、同じ種なら同じ並び
    await env.DB.prepare(`UPDATE "izakayas" SET "sort_order" = 0 WHERE "id" = 18`).run();
    expect((await listIzakayas(env.DB, search(""), null, NOW, 777)).shops.map((s) => s.id)).toEqual(seededShuffle(LISTED_IDS, 777));
  });

  it("条件で絞ったときも、絞った店を番号の順に並べて混ぜる", async () => {
    const filtered = await ids("q[name_cont]=");
    const tagged = (await listIzakayas(env.DB, search(""), null, NOW)).shops.filter((s) => s.tagIds.length > 0).map((s) => s.id);
    expect(tagged.length).toBeGreaterThan(1);
    const tagId = (await listIzakayas(env.DB, search(""), null, NOW)).tags[0]!.id;
    const byTag = await ids(`q[tags_id_all][]=${tagId}`);
    const shuffled = await listIzakayas(env.DB, search(`q[tags_id_all][]=${tagId}`), null, NOW, 777);
    expect(shuffled.shops.map((s) => s.id)).toEqual(seededShuffle(byTag, 777));
    // 全店の並びの中の順のまま（同じ並びの中で絞る。Clarifications の Q2）
    const allShuffled = (await listIzakayas(env.DB, search(""), null, NOW, 777)).shops.map((s) => s.id);
    expect(shuffled.shops.map((s) => s.id)).toEqual(allShuffled.filter((id) => byTag.includes(id)));
    expect(filtered).toEqual(LISTED_IDS);
  });

  it("「0件の印」では、種を渡しても空", async () => {
    const result = await listIzakayas(env.DB, { name: "", tagIds: [], none: true }, null, NOW, 777);
    expect(result.shops).toEqual([]);
  });

  it("店の値は id・name・placeId・tagIds・location・favoriteId だけ（紹介文・表示順・取得日時を返さない）", async () => {
    const result = await listIzakayas(env.DB, search(""), null, NOW);
    for (const shop of result.shops) {
      expect(Object.keys(shop).sort()).toEqual(["favoriteId", "id", "location", "name", "placeId", "tagIds"]);
    }
    const json = JSON.stringify(result);
    expect(json).not.toContain("合成の紹介文");
    expect(json).not.toContain("sort_order");
    expect(json).not.toContain("sortOrder");
    expect(json).not.toContain("fetched");
    expect(json).not.toContain("description");
  });

  it("place_id は店の値として返す（写真の部品に渡す）", async () => {
    const result = await listIzakayas(env.DB, search(nameQuery("いろは")), null, NOW);
    expect(result.shops).toHaveLength(1);
    expect(result.shops[0]!.placeId).toMatch(/^synthetic-place-/);
  });
});

describe("店名の検索（LIKE を逃がす。Q-009）", () => {
  it("部分一致", async () => {
    expect(await ids(nameQuery("いろは"))).toEqual([1]);
    expect(await ids(nameQuery("架空酒場"))).toEqual(LISTED_IDS);
  });

  it("前後の空白（全角を含む）は除く", async () => {
    expect(await ids(nameQuery("  いろは　"))).toEqual([1]);
  });

  it("空の語は条件なし（全店）", async () => {
    expect(await ids(nameQuery("   "))).toEqual(LISTED_IDS);
  });

  it("% は文字どおりに扱う（100% は 100円 に当たらない）", async () => {
    expect(await ids(nameQuery("100%"))).toEqual([9]);
    expect(await ids(nameQuery("%"))).toEqual([9]);
  });

  it("_ は文字どおりに扱う（a_b は axb に当たらない）", async () => {
    expect(await ids(nameQuery("a_b"))).toEqual([11]);
    expect(await ids(nameQuery("_"))).toEqual([11]);
  });

  it("\\ は文字どおりに扱う（c\\d は cd に当たらない）", async () => {
    expect(await ids(nameQuery("c\\d"))).toEqual([13]);
    expect(await ids(nameQuery("\\"))).toEqual([13]);
  });

  it("半角英字は大文字と小文字を区別せず、全角英字は区別する（Q-009）", async () => {
    expect(await ids(nameQuery("bar abc"))).toEqual([15]);
    expect(await ids(nameQuery("BAR ABC"))).toEqual([15]);
    // 半角の abc は全角の ＡＢＣ には当たらない
    expect(await ids(nameQuery("abc"))).toEqual([15]);
    expect(await ids(nameQuery("ＡＢＣ"))).toEqual([16]);
    expect(await ids(nameQuery("ａｂｃ"))).toEqual([]);
  });

  it("非表示の店・place_id の無い店は、名前が当たっても返さない", async () => {
    // 7（place_id なし）「たれそ」・8（非表示）「つねな」
    expect(await ids(nameQuery("たれそ"))).toEqual([]);
    expect(await ids(nameQuery("つねな"))).toEqual([]);
  });

  it("値は文に埋め込まない（引用符を含む語でも壊れない）", async () => {
    expect(await ids(nameQuery(`'; DROP TABLE izakayas; --`))).toEqual([]);
    expect(await ids("")).toEqual(LISTED_IDS);
  });
});

describe("タグの AND", () => {
  it("1つのタグ（そのタグを持つ載せている店）", async () => {
    // タグ 1（立ち飲み）: 1・6・9・10・11（8 は無関係。6 は座標が無いが載せている）
    expect(await ids("q[tags_id_all][]=1")).toEqual([1, 6, 9, 10, 11]);
  });

  it("複数のタグは AND（すべてを持つ店だけ）", async () => {
    expect(await ids("q[tags_id_all][]=1&q[tags_id_all][]=2")).toEqual([1, 11]);
    expect(await ids("q[tags_id_all][]=3&q[tags_id_all][]=4&q[tags_id_all][]=5")).toEqual([4]);
  });

  it("同じタグを重ねても結果は同じ", async () => {
    expect(await ids("q[tags_id_all][]=1&q[tags_id_all][]=1")).toEqual(await ids("q[tags_id_all][]=1"));
  });

  it("存在しないタグの番号は0件", async () => {
    expect(await ids("q[tags_id_all][]=999999")).toEqual([]);
    expect(await ids("q[tags_id_all][]=1&q[tags_id_all][]=999999")).toEqual([]);
  });

  it("店名とタグの組み合わせ", async () => {
    // 「架空酒場」はどの店にも当たるので、タグ 2（安い）の店だけになる
    expect(await ids(`${nameQuery("架空酒場")}&q[tags_id_all][]=2`)).toEqual([1, 2, 11, 12, 13, 14, 15, 16]);
    expect(await ids(`${nameQuery("bar")}&q[tags_id_all][]=2&q[tags_id_all][]=3`)).toEqual([15]);
    expect(await ids(`${nameQuery("bar")}&q[tags_id_all][]=1`)).toEqual([]);
  });
});

describe("「0件」の印では、店・店のタグ・お気に入りを読まず、タグだけをすべて表示順に読む", () => {
  const NONE_QUERIES = [
    "q[tags_id_all][]=abc",
    `q[name_cont]=${"あ".repeat(201)}`,
    "q[tags_id_all][]=0",
    // 50 個を超えるタグ
    Array.from({ length: 51 }, (_, i) => `q[tags_id_all][]=${i + 1}`).join("&"),
  ];

  it("none の条件は、タグを読む1文だけを batch() で流し（店・店のタグ・お気に入りの文は流さない）、shops は空、tags はすべて", async () => {
    const statements: string[] = [];
    const batch = vi.fn(async (list: unknown[]) => {
      expect(list).toHaveLength(1);
      return [{ results: [{ id: 3, name: "合成のタグ3" }, { id: 1, name: "合成のタグ1" }] }];
    });
    const prepare = vi.fn((sql: string) => {
      statements.push(sql);
      return { sql, bind: vi.fn() };
    });
    const db = { prepare, batch } as unknown as Parameters<typeof listIzakayas>[0];
    for (const query of NONE_QUERIES) {
      const condition = search(query);
      expect(condition.none, query).toBe(true);
      for (const userId of [1, null]) {
        const result = await listIzakayas(db, condition, userId, NOW);
        expect(result.shops, query).toEqual([]);
        expect(result.tags, query).toEqual([{ id: 3, name: "合成のタグ3" }, { id: 1, name: "合成のタグ1" }]);
        expect(result.query, query).toEqual({ name: condition.name, tagIds: condition.tagIds });
      }
    }
    // 流した文は、タグを表示順に読む1文だけ（ふつうの一覧と同じ文）
    expect(new Set(statements)).toEqual(new Set([`SELECT id, name FROM tags ORDER BY sort_order, id`]));
    expect(statements.join("\n")).not.toMatch(/izakayas|izakaya_tags|favorites/);
    expect(batch).toHaveBeenCalledTimes(NONE_QUERIES.length * 2);
  });

  it("本物の D1 で、none の tags は、ふつうの一覧の tags と同じ（すべてのタグ。表示順）", async () => {
    const normal = await listIzakayas(env.DB, search(""), null, NOW);
    expect(normal.tags.length).toBeGreaterThan(0);
    for (const query of NONE_QUERIES) {
      const result = await listIzakayas(env.DB, search(query), 1, NOW);
      expect(result.shops, query).toEqual([]);
      expect(result.tags, query).toEqual(normal.tags);
    }
  });
});

describe("座標は、有効なものだけを返す（isLocationValid と同じ結果）", () => {
  type Row = { id: number; lat: number | null; lng: number | null; location_fetched_at: string | null };

  async function expectMatchesRule(): Promise<void> {
    const rows = (await env.DB.prepare(`SELECT "id", "lat", "lng", "location_fetched_at" FROM "izakayas"`).all<Row>()).results;
    const byId = new Map(rows.map((r) => [r.id, r]));
    const result = await listIzakayas(env.DB, search(""), null, NOW);
    for (const shop of result.shops) {
      const row = byId.get(shop.id)!;
      const valid = isLocationValid({ locationFetchedAt: row.location_fetched_at === null ? null : new Date(row.location_fetched_at) }, NOW);
      if (valid && row.lat !== null && row.lng !== null) expect(shop.location, `店 ${shop.id}`).toEqual({ lat: row.lat, lng: row.lng });
      else expect(shop.location, `店 ${shop.id}`).toBeNull();
    }
  }

  it("新しい座標・取得から 20 日を過ぎた座標は返し、30 日を過ぎた座標・座標の無い店は null", async () => {
    const result = await listIzakayas(env.DB, search(""), null, NOW);
    const byId = new Map(result.shops.map((s) => [s.id, s]));
    expect(byId.get(1)!.location).not.toBeNull(); // 新しい
    expect(byId.get(4)!.location).not.toBeNull(); // 20 日を過ぎた（まだ有効）
    expect(byId.get(5)!.location).toBeNull(); // 30 日を過ぎた
    expect(byId.get(6)!.location).toBeNull(); // 座標なし
    await expectMatchesRule();
  });

  it("ちょうど 30 日前の取得は有効でなく、その1ミリ秒後は有効（isLocationValid と同じ境界）", async () => {
    const cutoff = locationExpiryCutoff(NOW);
    await env.DB.prepare(`UPDATE "izakayas" SET "location_fetched_at" = ? WHERE "id" = 1`).bind(toDbDateTime(cutoff)).run();
    let result = await listIzakayas(env.DB, search(nameQuery("いろは")), null, NOW);
    expect(result.shops[0]!.location).toBeNull();
    await expectMatchesRule();

    await env.DB.prepare(`UPDATE "izakayas" SET "location_fetched_at" = ? WHERE "id" = 1`).bind(toDbDateTime(new Date(cutoff.getTime() + 1))).run();
    result = await listIzakayas(env.DB, search(nameQuery("いろは")), null, NOW);
    expect(result.shops[0]!.location).not.toBeNull();
    await expectMatchesRule();
  });
});

describe("タグ", () => {
  it("店の値は tagIds だけ（タグの表示順）。タグの名前は tags に1回だけ（すべてのタグ。条件で絞らない）", async () => {
    const result = await listIzakayas(env.DB, search("q[tags_id_all][]=1"), null, NOW);
    const byId = new Map(result.shops.map((s) => [s.id, s]));
    expect(byId.get(1)!.tagIds).toEqual([1, 2]);
    expect(byId.get(11)!.tagIds).toEqual([1, 2]);
    expect(result.tags).toEqual([
      { id: 1, name: "立ち飲み" },
      { id: 2, name: "安い" },
      { id: 3, name: "朝から" },
      { id: 4, name: "カラオケ" },
      { id: 5, name: "ホルモン" },
    ]);
    // タグの名前を店ごとには持たせない
    expect(JSON.stringify(result.shops)).not.toContain("立ち飲み");
  });

  it("タグの表示順（tags.sort_order）に並べる。番号の順ではない", async () => {
    // タグ 3 と 4 の表示順を入れ替える。店 4 のタグは 3・4・5 → 4・3・5
    await env.DB.batch([
      env.DB.prepare(`UPDATE "tags" SET "sort_order" = 4 WHERE "id" = 3`),
      env.DB.prepare(`UPDATE "tags" SET "sort_order" = 3 WHERE "id" = 4`),
    ]);
    const result = await listIzakayas(env.DB, search(nameQuery("とちり")), null, NOW);
    expect(result.shops).toHaveLength(1);
    expect(result.shops[0]!.tagIds).toEqual([4, 3, 5]);
    expect(result.tags.map((t) => t.id)).toEqual([1, 2, 4, 3, 5]);
  });

  it("タグの無い店は tagIds が空", async () => {
    const result = await listIzakayas(env.DB, search(nameQuery("にほへ")), null, NOW);
    expect(result.shops[0]!.tagIds).toEqual([2]);
    const noTags = await listIzakayas(env.DB, search(nameQuery("ぬるを")), null, NOW);
    expect(noTags.shops[0]!.tagIds).toEqual([]);
  });

  it("今の条件（query）は、読み取った後の値", async () => {
    const result = await listIzakayas(env.DB, search(`${nameQuery("  いろは ")}&q[tags_id_all][]=2&q[tags_id_all][]=1&q[tags_id_all][]=2`), null, NOW);
    expect(result.query).toEqual({ name: "いろは", tagIds: [2, 1] });
  });
});

describe("お気に入りの番号は、渡したユーザーの分だけ", () => {
  async function favoriteIds(userId: number | null): Promise<Map<number, number | null>> {
    const result = await listIzakayas(env.DB, search(""), userId, NOW);
    return new Map(result.shops.map((s) => [s.id, s.favoriteId]));
  }

  it("ユーザー 1 のお気に入り（載せている店の分だけ）。非表示の店・place_id の無い店の分は出ない", async () => {
    const map = await favoriteIds(1);
    expect(map.get(1)).toBe(1);
    expect(map.get(4)).toBe(2);
    expect(map.get(15)).toBe(5);
    expect(map.get(12)).toBe(6);
    expect(map.has(7)).toBe(false);
    expect(map.has(8)).toBe(false);
    for (const [id, favoriteId] of map) {
      if (![1, 4, 15, 12].includes(id)) expect(favoriteId, `店 ${id}`).toBeNull();
    }
  });

  it("ほかのユーザーの行は混ざらない", async () => {
    await env.DB.prepare(`INSERT INTO "favorites" ("id", "user_id", "izakaya_id", "created_at") VALUES (7, 2, 1, ?), (8, 2, 9, ?)`)
      .bind(toDbDateTime(NOW), toDbDateTime(NOW))
      .run();
    const user1 = await favoriteIds(1);
    expect(user1.get(1)).toBe(1);
    expect(user1.get(9)).toBeNull();
    const user2 = await favoriteIds(2);
    expect(user2.get(1)).toBe(7);
    expect(user2.get(9)).toBe(8);
    expect(user2.get(4)).toBeNull();
    // お気に入りの無いユーザー
    const user3 = await favoriteIds(3);
    expect([...user3.values()].every((v) => v === null)).toBe(true);
  });

  it("未ログイン（userId が null）では、すべて null で、お気に入りを問い合わせない（文は 3 つ）", async () => {
    const { db, batchSizes } = countingDb();
    const result = await listIzakayas(db, search(""), null, NOW);
    expect(result.shops.every((s) => s.favoriteId === null)).toBe(true);
    expect(batchSizes).toEqual([3]);
  });
});

describe("D1 への往復", () => {
  it("batch() の1回だけ（ログイン中は 5 文〈お気に入りと旅程表のプルダウンを足す〉、未ログインは 3 文）", async () => {
    const loggedIn = countingDb();
    await listIzakayas(loggedIn.db, search(`${nameQuery("架空")}&q[tags_id_all][]=1`), 1, NOW);
    expect(loggedIn.batchSizes).toEqual([5]);

    const anonymous = countingDb();
    await listIzakayas(anonymous.db, search(""), null, NOW);
    expect(anonymous.batchSizes).toEqual([3]);
  });
});

describe("旅程表のプルダウン（plans。data-model.md の 3「居酒屋一覧のプルダウン」・4）", () => {
  async function plansOf(userId: number | null, query = "") {
    return (await listIzakayas(env.DB, search(query), userId, NOW)).plans;
  }

  it("ログイン中は、自分の旅程表の { id, name } だけ。作った日時の新しい順（他人の旅程表・持ち主の番号は入らない）", async () => {
    // ユーザー1: 旅程表 1・3・6・7（作った日時は 7 > 6 > 3 > 1）。名前の無い旅程表 3 は name が null
    const user1 = await plansOf(1);
    expect(user1.map((p) => p.id)).toEqual([7, 6, 3, 1]);
    expect(user1.find((p) => p.id === 3)!.name).toBeNull();
    expect(user1.find((p) => p.id === 1)!.name).toBe("合成の旅程表（公開）");
    for (const plan of user1) expect(Object.keys(plan).sort()).toEqual(["id", "name"]);

    // ユーザー2: 旅程表 4（非公開）・5（公開）。ユーザー1の公開の旅程表は入らない
    expect((await plansOf(2)).map((p) => p.id)).toEqual([5, 4]);
    // 旅程表を持たないユーザー
    expect(await plansOf(3)).toEqual([]);
  });

  it("未ログイン（null）は空の配列", async () => {
    expect(await plansOf(null)).toEqual([]);
  });

  it("作った日時が同じなら、番号の大きい順", async () => {
    await env.DB.prepare(`UPDATE plans SET created_at = (SELECT created_at FROM plans WHERE id = 7) WHERE id IN (1, 3, 6)`).run();
    expect((await plansOf(1)).map((p) => p.id)).toEqual([7, 6, 3, 1]);
  });

  it("店の条件に関わらず同じ（検索で絞っても、旅程表は同じ）", async () => {
    expect(await plansOf(1, `${nameQuery("架空")}&q[tags_id_all][]=1`)).toEqual(await plansOf(1));
  });

  it("0 件の印（search.none）のときは空の配列（店が無いのでカードが出ない）", async () => {
    expect(await plansOf(1, "q[tags_id_all][]=abc")).toEqual([]);
  });
});
