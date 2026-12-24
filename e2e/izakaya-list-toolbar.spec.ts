// 居酒屋一覧の上の操作（F20。specs/020-izakaya-list-toolbar の spec の US1・US2、FR-001〜FR-006・FR-008、SC-001・SC-002、tasks.md T003・T006）。
// - 合成データ（pnpm db:reset の後）だけを使う。店名・タグ名は scripts/seed/synthetic.ts から読む（このファイルに値を書かない）
// - スマホの幅（390×844）。押す前に、画面が動き出して URL に種が書き込まれる（F13）のを待つ
// - 地図・近い10件の動きの中身は map.spec.ts・nearby.spec.ts（ここではボタンの置き場所と見た目の状態だけ）
import type { Page } from "@playwright/test";

import { TAG_CATEGORY_KEYS, TAG_CATEGORY_SEED } from "../app/lib/tag-categories.ts";
import { SYNTHETIC_SEED_DATASET } from "../scripts/seed/synthetic.ts";
import { expect, open, test } from "./fixtures";
import { E2E_LIST_SEED, LISTED_IDS_BY_NUMBER, LISTED_IDS_SEEDED, seededOrder, waitForSeedWritten } from "./helpers/list-seed";
import { waitForHydration } from "./helpers/login";

test.use({ viewport: { width: 390, height: 844 } });

const DATASET = SYNTHETIC_SEED_DATASET;
const tagNameOf = (tagId: number): string => DATASET.tags.find((t) => t.id === tagId)!.name;
const tagIdsOf = (id: number): number[] => DATASET.izakayaTags.filter((t) => t.izakayaId === id).map((t) => t.tagId);
const nameOf = (id: number): string => DATASET.izakayas.find((i) => i.id === id)!.name;
const idsWithTags = (...tagIds: number[]): number[] => seededOrder(LISTED_IDS_BY_NUMBER.filter((id) => tagIds.every((t) => tagIdsOf(id).includes(t))));

// 合成データでは、タグ 1 が 5 店、タグ 2 が 8 店、両方を持つ店が 2 店
const TAG_A = 1;
const TAG_B = 2;
/** どの店にも当たる店名の語（合成データの店名は「架空酒場」で始まる） */
const ANY_NAME = "架空酒場";

const nameInput = (page: Page) => page.getByRole("textbox", { name: "店名でさがす" });
const tagSearch = (page: Page) => page.getByTestId("tag-search");
const count = (page: Page) => page.getByTestId("izakaya-count");
const conditions = (page: Page) => page.getByTestId("izakaya-conditions");
const removeLink = (page: Page, name: string) => conditions(page).getByRole("link", { name: `${name}を外す`, exact: true });
const clearAll = (page: Page) => page.getByRole("link", { name: "すべて解除", exact: true });
const cardHeadings = (page: Page) => page.getByRole("article").getByRole("heading", { level: 2 });

async function openList(page: Page, params: [string, string][] = []): Promise<void> {
  const query = new URLSearchParams(params);
  query.set("locale", "ja");
  await open(page, `/izakayas?${query.toString()}`);
  await waitForHydration(page);
  await waitForSeedWritten(page);
}

function params(page: Page): URLSearchParams {
  return new URL(page.url()).searchParams;
}

test.describe("US1 開いてすぐ、何ができるか分かる", () => {
  test("何も押さずに、店名の欄・「検索」・「タグ」「近くの10件」「地図」・件数が最初の画面の中にある（SC-001）", async ({ page }) => {
    await openList(page);
    for (const target of [
      nameInput(page),
      page.getByRole("button", { name: "検索", exact: true }),
      tagSearch(page).locator("summary"),
      page.getByTestId("nearby-button"),
      page.getByTestId("map-button"),
      count(page),
    ]) {
      await expect(target).toBeInViewport({ ratio: 1 });
    }
    await expect(count(page)).toHaveText(`${LISTED_IDS_SEEDED.length}件`);
    // 並び（FR-001）: 店名の欄 → タグ → 近く → 地図 → 件数（上からの位置）
    const tops = await Promise.all(
      [nameInput(page), tagSearch(page).locator("summary"), page.getByTestId("map-button"), count(page)].map(async (l) => (await l.boundingBox())!.y),
    );
    expect([...tops].sort((a, b) => a - b)).toEqual(tops);
    const tagBox = (await tagSearch(page).locator("summary").boundingBox())!;
    const nearbyBox = (await page.getByTestId("nearby-button").boundingBox())!;
    expect(nearbyBox.x).toBeGreaterThan(tagBox.x);
  });

  test("「タグ」を開くと、押したボタンは動かずに、すぐ下にタグの欄が出る（S-01）", async ({ page }) => {
    await openList(page);
    const summary = tagSearch(page).locator("summary");
    const before = (await summary.boundingBox())!;
    await summary.click();
    await expect(tagSearch(page)).toHaveAttribute("open", "");
    const after = (await summary.boundingBox())!;
    expect(after.x).toBe(before.x);
    expect(after.y).toBe(before.y);
    const firstTag = tagSearch(page).getByRole("link").first();
    await expect(firstTag).toBeVisible();
    expect((await firstTag.boundingBox())!.y).toBeGreaterThan(after.y + after.height);
  });

  test("タグを2つ選ぶと、「タグ」に 2 と「2つ選択中」が付く（FR-003）", async ({ page }) => {
    await openList(page, [
      ["q[tags_id_all][]", String(TAG_A)],
      ["q[tags_id_all][]", String(TAG_B)],
    ]);
    const summary = tagSearch(page).locator("summary");
    await expect(summary).toContainText("2");
    await expect(summary.getByText("2つ選択中")).toHaveClass(/sr-only/);
    await expect(summary).toHaveClass(/border-primary/);
  });

  test("0件のときは「0件」と出る（US1 の場面 4）", async ({ page }) => {
    await openList(page, [["q[name_cont]", "存在しない店名zzz"]]);
    await expect(page.getByRole("article")).toHaveCount(0);
    await expect(count(page)).toHaveText("0件");
  });
});

test.describe("US2 今の条件が見えて、1つずつ外せる", () => {
  const nameAndTwoTags: [string, string][] = [
    ["q[name_cont]", ANY_NAME],
    ["q[tags_id_all][]", String(TAG_A)],
    ["q[tags_id_all][]", String(TAG_B)],
  ];

  test("店名とタグ2つが件数の横に出て、タグを1つ外すと、店名ともう1つのタグ・種・言語が残る（場面 1・2）", async ({ page }) => {
    await openList(page, [...nameAndTwoTags, ["shown", "20"]]);
    await expect(count(page)).toHaveText(`${idsWithTags(TAG_A, TAG_B).length}件`);
    await expect(removeLink(page, ANY_NAME)).toBeVisible();
    await expect(removeLink(page, tagNameOf(TAG_A))).toBeVisible();
    await expect(removeLink(page, tagNameOf(TAG_B))).toBeVisible();

    await removeLink(page, tagNameOf(TAG_A)).click();
    await expect(page).toHaveURL((url) => url.searchParams.getAll("q[tags_id_all][]").join(",") === String(TAG_B));
    expect(params(page).get("q[name_cont]")).toBe(ANY_NAME);
    expect(params(page).get("random")).toBe(String(E2E_LIST_SEED));
    expect(params(page).get("locale")).toBe("ja");
    expect(params(page).has("shown")).toBe(false);
    await expect(cardHeadings(page)).toHaveText(idsWithTags(TAG_B).slice(0, 10).map(nameOf));
    await expect(removeLink(page, tagNameOf(TAG_A))).toHaveCount(0);
  });

  test("店名を外すと店名だけが外れ、入力欄が空になる（場面 3）", async ({ page }) => {
    await openList(page, nameAndTwoTags);
    await expect(nameInput(page)).toHaveValue(ANY_NAME);
    await removeLink(page, ANY_NAME).click();
    await expect(page).toHaveURL((url) => !url.searchParams.has("q[name_cont]"));
    expect(params(page).getAll("q[tags_id_all][]")).toEqual([String(TAG_A), String(TAG_B)]);
    await expect(nameInput(page)).toHaveValue("");
  });

  test("「すべて解除」は条件が2つ以上のときだけ出て、店名もタグも外し、種と言語を残す（場面 4）", async ({ page }) => {
    await openList(page, [["q[tags_id_all][]", String(TAG_B)]]);
    await expect(removeLink(page, tagNameOf(TAG_B))).toBeVisible();
    await expect(clearAll(page)).toHaveCount(0);

    await openList(page, nameAndTwoTags);
    await clearAll(page).click();
    await expect(page).toHaveURL((url) => !url.searchParams.has("q[name_cont]") && url.searchParams.getAll("q[tags_id_all][]").length === 0);
    expect(params(page).get("random")).toBe(String(E2E_LIST_SEED));
    expect(params(page).get("locale")).toBe("ja");
    await expect(count(page)).toHaveText(`${LISTED_IDS_SEEDED.length}件`);
    await expect(conditions(page).getByRole("link")).toHaveCount(0);
  });
});

test.describe("US3 地図と近くの10件のボタン（FR-008）", () => {
  test("「地図」は開いている間 aria-expanded=true とシアンの枠。閉じると戻る", async ({ page }) => {
    await openList(page);
    const map = page.getByTestId("map-button");
    await expect(map).toHaveAccessibleName("地図");
    await expect(map).toHaveAttribute("aria-expanded", "false");
    await map.click();
    await expect(map).toHaveAttribute("aria-expanded", "true");
    await expect(map).toHaveClass(/border-primary/);
    await expect(map).toHaveAccessibleName("地図");
    await map.click();
    await expect(map).toHaveAttribute("aria-expanded", "false");
    await expect(map).not.toHaveClass(/border-primary/);
  });
});

test.describe("タグの見出し（差分台帳 C-054）", () => {
  // 合成データのタグのうち、見出しの元（TAG_CATEGORY_SEED）に名前があるものは、その見出しに出る。無いものは「その他」
  const LABELS = { area: "エリア", style: "呑み方", time: "呑む時間", food: "料理", mood: "店の雰囲気", after: "呑んだ後のお楽しみ" } as const;
  const categoryOf = (name: string): keyof typeof LABELS | null =>
    TAG_CATEGORY_KEYS.find((key) => TAG_CATEGORY_SEED[key].includes(name.trim())) ?? null;
  const expectedGroups = (): { label: string; names: string[] }[] => {
    const tags = [...DATASET.tags].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
    const keys = [...TAG_CATEGORY_KEYS, null] as const;
    return keys
      .map((key) => ({ label: key ? LABELS[key] : "その他", names: tags.filter((t) => categoryOf(t.name) === key).map((t) => t.name) }))
      .filter((g) => g.names.length > 0);
  };

  test("タグの欄を開くと、見出しごとにタグがまとまり、見出しの中のタグを押すと絞り込める（スマホの幅）", async ({ page }) => {
    const groups = expectedGroups();
    // 合成データでは、見出しのあるタグ（カラオケ・ホルモン）と「その他」が両方ある
    expect(groups.length).toBeGreaterThan(1);
    await openList(page);
    await tagSearch(page).locator("summary").click();
    await expect(tagSearch(page)).toHaveAttribute("open", "");
    const rendered = tagSearch(page).getByRole("group");
    await expect(rendered).toHaveCount(groups.length);
    for (const [i, group] of groups.entries()) {
      await expect(rendered.nth(i)).toHaveAccessibleName(group.label);
      await expect(rendered.nth(i).getByRole("link")).toHaveText(group.names);
    }
    // 見出しは画面の幅に収まる（横にはみ出さない）
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);
    // 見出しの中のタグも、今までどおり押せば絞り込める
    const last = groups.at(-1)!;
    await rendered.last().getByRole("link", { name: last.names[0]!, exact: true }).click();
    await expect(removeLink(page, last.names[0]!)).toBeVisible();
  });
});
