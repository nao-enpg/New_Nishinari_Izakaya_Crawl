// 詳細の問い合わせの結合テスト（app/lib/izakaya-list.server.ts の getIzakayaDetail。specs/004-izakaya の research.md R-08、
// data-model.md の 3「詳細」・4 `IzakayaDetailData`、tasks.md T033）。ローカルの D1（合成データ。モックにしない）で確かめる。
// 合成データは scripts/seed/synthetic.ts の SYNTHETIC_SEED_DATASET（pnpm db:seed と同じ文）。
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

import { getIzakayaDetail } from "../../app/lib/izakaya-list.server";
import { buildSeedStatements } from "../../scripts/seed/seed-sql.ts";
import { SYNTHETIC_SEED_DATASET, SYNTHETIC_SEED_EXTRAS } from "../../scripts/seed/synthetic.ts";

const NOW = new Date("2026-12-06T03:00:00.000Z");

const DATASET = SYNTHETIC_SEED_DATASET;
const shopOf = (id: number) => DATASET.izakayas.find((i) => i.id === id)!;
const extraOf = (id: number) => SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === id)!;
const tagName = (id: number) => DATASET.tags.find((t) => t.id === id)!.name;

/** 載せていない店（非表示か place_id なし）の番号 */
const UNLISTED_IDS = SYNTHETIC_SEED_EXTRAS.filter((e) => e.hidden || e.placeId === null).map((e) => e.izakayaId);
/** 紹介文のある店・無い店（合成データから選ぶ） */
const WITH_DESCRIPTION = DATASET.izakayas.find((i) => i.description !== null && !UNLISTED_IDS.includes(i.id))!;
const WITHOUT_DESCRIPTION = DATASET.izakayas.find((i) => i.description === null && !UNLISTED_IDS.includes(i.id))!;
/** タグを2つ以上もつ載せている店 */
const MULTI_TAG = DATASET.izakayas.find(
  (i) => !UNLISTED_IDS.includes(i.id) && DATASET.izakayaTags.filter((t) => t.izakayaId === i.id).length >= 2,
)!;

beforeEach(async () => {
  await env.DB.batch(
    ["sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
      env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
  await env.DB.batch(buildSeedStatements(NOW).map((s) => env.DB.prepare(s)));
});

/** batch() の呼ばれた回数と、1回ごとの文の数、prepare() に渡った文を記録する D1 の包み（中身は本物のローカルの D1） */
function recordingDb() {
  const batchSizes: number[] = [];
  const queries: string[] = [];
  const db = {
    prepare: (query: string) => {
      queries.push(query);
      return env.DB.prepare(query);
    },
    batch: <T>(statements: D1PreparedStatement[]) => {
      batchSizes.push(statements.length);
      return env.DB.batch<T>(statements);
    },
  };
  return { db, batchSizes, queries };
}

describe("載せている店の詳細", () => {
  it("店の値は id・name・description・placeId・tags だけ（秘密・座標・表示順・取得日時を返さない）", async () => {
    const shop = await getIzakayaDetail(env.DB, WITH_DESCRIPTION.id);
    expect(shop).not.toBeNull();
    expect(Object.keys(shop!).sort()).toEqual(["description", "id", "name", "placeId", "tags"]);
    const json = JSON.stringify(shop);
    expect(json).not.toContain("lat");
    expect(json).not.toContain("lng");
    expect(json).not.toContain("fetched");
    expect(json).not.toContain("sort_order");
  });

  it("自前の店名・紹介文・place_id・番号を返す", async () => {
    const shop = await getIzakayaDetail(env.DB, WITH_DESCRIPTION.id);
    expect(shop).toMatchObject({
      id: WITH_DESCRIPTION.id,
      name: WITH_DESCRIPTION.name,
      description: WITH_DESCRIPTION.description,
      placeId: extraOf(WITH_DESCRIPTION.id).placeId,
    });
  });

  it("紹介文が NULL の店は、description が null のまま返る（空文字にしない）", async () => {
    const shop = await getIzakayaDetail(env.DB, WITHOUT_DESCRIPTION.id);
    expect(shop).not.toBeNull();
    expect(shop!.description).toBeNull();
  });

  it("紹介文は加工せずに返す（前後の空白・改行・HTML の記号もそのまま。整えるのは loader）", async () => {
    const raw = "  一行目\n<b>二行目</b> & \"三行目\"\n  ";
    await env.DB.prepare(`UPDATE "izakayas" SET "description" = ? WHERE "id" = ?`).bind(raw, WITH_DESCRIPTION.id).run();
    const shop = await getIzakayaDetail(env.DB, WITH_DESCRIPTION.id);
    expect(shop!.description).toBe(raw);
  });

  it("タグを持つ店は、タグの表示順（sort_order、同じなら番号）で、番号と名前を返す", async () => {
    const shop = await getIzakayaDetail(env.DB, MULTI_TAG.id);
    const ids = DATASET.izakayaTags.filter((t) => t.izakayaId === MULTI_TAG.id).map((t) => t.tagId);
    const expected = DATASET.tags
      .filter((t) => ids.includes(t.id))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
      .map((t) => ({ id: t.id, name: t.name }));
    expect(shop!.tags).toEqual(expected);
    expect(shop!.tags.length).toBeGreaterThanOrEqual(2);
  });

  it("タグの sort_order を入れ替えると、その順になる。同じ値なら番号の順", async () => {
    const ids = DATASET.izakayaTags.filter((t) => t.izakayaId === MULTI_TAG.id).map((t) => t.tagId);
    const [first, second] = ids as [number, number];
    // 2つ目のタグを先頭に、1つ目を最後にする
    await env.DB.batch([
      env.DB.prepare(`UPDATE "tags" SET "sort_order" = 0 WHERE "id" = ?`).bind(second),
      env.DB.prepare(`UPDATE "tags" SET "sort_order" = 1000 WHERE "id" = ?`).bind(first),
    ]);
    const shop = await getIzakayaDetail(env.DB, MULTI_TAG.id);
    expect(shop!.tags[0]).toEqual({ id: second, name: tagName(second) });
    expect(shop!.tags.at(-1)).toEqual({ id: first, name: tagName(first) });

    // 同じ値なら番号の順
    await env.DB.prepare(`UPDATE "tags" SET "sort_order" = 7`).run();
    const tied = await getIzakayaDetail(env.DB, MULTI_TAG.id);
    expect(tied!.tags.map((t) => t.id)).toEqual([...ids].sort((a, b) => a - b));
  });

  it("タグの無い店は、空の配列", async () => {
    await env.DB.prepare(`DELETE FROM "izakaya_tags" WHERE "izakaya_id" = ?`).bind(MULTI_TAG.id).run();
    const shop = await getIzakayaDetail(env.DB, MULTI_TAG.id);
    expect(shop!.tags).toEqual([]);
  });

  it("ほかの店のタグは混ざらない", async () => {
    const shop = await getIzakayaDetail(env.DB, WITH_DESCRIPTION.id);
    const own = DATASET.izakayaTags.filter((t) => t.izakayaId === WITH_DESCRIPTION.id).map((t) => t.tagId);
    expect(shop!.tags.map((t) => t.id).sort()).toEqual([...own].sort());
  });

  it("座標が古い（有効でない）店も、詳細には載る（座標を使わない）", async () => {
    const stale = SYNTHETIC_SEED_EXTRAS.find((e) => e.location?.age === "over30" && !e.hidden && e.placeId !== null)!;
    const shop = await getIzakayaDetail(env.DB, stale.izakayaId);
    expect(shop).not.toBeNull();
    expect(shop!.id).toBe(stale.izakayaId);
  });
});

describe("載せていない店・無い番号は null", () => {
  it("非表示の店は null", async () => {
    const hidden = SYNTHETIC_SEED_EXTRAS.find((e) => e.hidden)!;
    expect(await getIzakayaDetail(env.DB, hidden.izakayaId)).toBeNull();
  });

  it("place_id の無い店は null", async () => {
    const noPlace = SYNTHETIC_SEED_EXTRAS.find((e) => e.placeId === null)!;
    expect(await getIzakayaDetail(env.DB, noPlace.izakayaId)).toBeNull();
  });

  it("無い番号は null", async () => {
    expect(await getIzakayaDetail(env.DB, 999_999)).toBeNull();
  });

  it("載せていない店すべてが null（合成データの全部）", async () => {
    for (const id of UNLISTED_IDS) expect(await getIzakayaDetail(env.DB, id)).toBeNull();
  });

  it("非表示にすると null になり、表示に戻すと返る（行は消えない）", async () => {
    const id = WITH_DESCRIPTION.id;
    await env.DB.prepare(`UPDATE "izakayas" SET "hidden" = 1 WHERE "id" = ?`).bind(id).run();
    expect(await getIzakayaDetail(env.DB, id)).toBeNull();
    await env.DB.prepare(`UPDATE "izakayas" SET "hidden" = 0 WHERE "id" = ?`).bind(id).run();
    expect((await getIzakayaDetail(env.DB, id))?.id).toBe(id);
  });

  it("place_id を外すと null になる", async () => {
    const id = WITH_DESCRIPTION.id;
    await env.DB.prepare(`UPDATE "izakayas" SET "place_id" = NULL WHERE "id" = ?`).bind(id).run();
    expect(await getIzakayaDetail(env.DB, id)).toBeNull();
  });
});

describe("問い合わせの形（S-05）", () => {
  it("batch() は1回で、文は2つ（店とタグ）", async () => {
    const { db, batchSizes } = recordingDb();
    await getIzakayaDetail(db, WITH_DESCRIPTION.id);
    expect(batchSizes).toEqual([2]);
  });

  it("載せていない店でも batch() は1回", async () => {
    const { db, batchSizes } = recordingDb();
    await getIzakayaDetail(db, UNLISTED_IDS[0]!);
    expect(batchSizes).toEqual([2]);
  });

  it("値は文に埋め込まない（prepare に渡る文に番号が入らない）", async () => {
    const { db, queries } = recordingDb();
    await getIzakayaDetail(db, 123456);
    expect(queries.length).toBe(2);
    for (const query of queries) {
      expect(query).not.toContain("123456");
      expect(query).toContain("?");
    }
  });
});
