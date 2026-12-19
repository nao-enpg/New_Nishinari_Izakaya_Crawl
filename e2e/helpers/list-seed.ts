// 居酒屋一覧の並びの種（F13。specs/013-izakaya-list-random の research.md S-01・R-03・R-04・R-07、tasks.md T021・T022）を扱う E2E の部品。
// - E2E のビルドでは、種（random）の無い /izakayas は、決まった種（wrangler.jsonc の env.e2e.vars.LIST_SEED_FOR_TEST）で混ぜた並びで出る。
//   画面が動き出した後に、URL の末尾へ &random=<種> が書き込まれる（ほかのクエリは元の文字と順のまま。履歴は増えない）
// - 期待の並びは、loader と同じ作り方（店の番号の小さい順に並べてから seededShuffle）で作る。店の番号をテストに直書きしない
// - 合成データ（scripts/seed/synthetic.ts）だけを使う
import type { Page } from "@playwright/test";

import { seededShuffle } from "../../app/lib/seeded-shuffle.ts";
import { SYNTHETIC_SEED_EXTRAS } from "../../scripts/seed/synthetic.ts";
import { expect } from "../fixtures";

/**
 * E2E のビルドの決まった種。wrangler.jsonc の env.e2e.vars.LIST_SEED_FOR_TEST と合わせる
 * （食い違いは e2e/izakaya-list-random.spec.ts の「前提」のテストが見つける）
 */
export const E2E_LIST_SEED = 20261219;

/** 並びの種のキー（app/lib/izakaya-search.ts の RANDOM_KEY と同じ） */
const RANDOM_KEY = "random";

/** 載せている店（place_id があり、非表示でない店）の番号。番号の小さい順 */
export const LISTED_IDS_BY_NUMBER: readonly number[] = SYNTHETIC_SEED_EXTRAS.filter((e) => !e.hidden && e.placeId !== null)
  .map((e) => e.izakayaId)
  .sort((a, b) => a - b);

/**
 * 条件に合う店の番号の組を、種で混ぜた並びにする（loader と同じ: 番号の小さい順に並べてから seededShuffle。research.md S-02・R-01）。
 * タグや店名で絞った一覧も、絞った店の組をこの形で混ぜた並びで出る
 */
export function seededOrder(ids: readonly number[], seed: number = E2E_LIST_SEED): number[] {
  return seededShuffle(
    [...ids].sort((a, b) => a - b),
    seed,
  );
}

/** 載せている店の、決まった種の並び（種の無い /izakayas で出る並び） */
export const LISTED_IDS_SEEDED: readonly number[] = seededOrder(LISTED_IDS_BY_NUMBER);

/**
 * クエリの文字（`?` は無くてもよい）から random をすべて除く。ほかは元の文字と順のまま（作り直さない）。
 * 残りが無ければ ""、あれば `?` で始まる文字（app/lib/izakaya-search.ts の withoutRandom と同じ形）
 */
export function searchWithoutRandom(search: string): string {
  const query = search.startsWith("?") ? search.slice(1) : search;
  if (query === "") return "";
  const rest = query
    .split("&")
    .filter((part) => {
      const rawKey = part.split("=", 1)[0]!;
      try {
        return decodeURIComponent(rawKey) !== RANDOM_KEY;
      } catch {
        return true;
      }
    })
    .join("&");
  return rest === "" ? "" : `?${rest}`;
}

/** URL（文字か URL）の、パスと「random を除いたクエリ」。ホストと # は含めない */
export function pathWithoutRandom(url: string | URL): string {
  const parsed = typeof url === "string" ? new URL(url, "http://e2e.invalid") : url;
  return parsed.pathname + searchWithoutRandom(parsed.search);
}

/** クエリの文字の末尾に random=<種> を足す（種の書き込みの後の形。search は random を含まないこと） */
export function searchWithSeed(search: string, seed: number = E2E_LIST_SEED): string {
  const rest = searchWithoutRandom(search);
  return rest === "" ? `?${RANDOM_KEY}=${seed}` : `${rest}&${RANDOM_KEY}=${seed}`;
}

/** URL の random の値（最後の値。無ければ null） */
export function randomOf(url: string | URL): string | null {
  const parsed = typeof url === "string" ? new URL(url, "http://e2e.invalid") : url;
  return parsed.searchParams.getAll(RANDOM_KEY).at(-1) ?? null;
}

/** URL の種の形（番号と同じ。app/lib/izakaya-search.ts の parseId と同じ） */
const SEED_PATTERN = /^[1-9][0-9]{0,8}$/;

/** その URL で開いたときに使われる種（URL に形の合う random があればその値、無ければ決まった種） */
export function expectedSeedOf(path: string): number {
  const raw = randomOf(path);
  return raw !== null && SEED_PATTERN.test(raw) ? Number(raw) : E2E_LIST_SEED;
}

/**
 * 一覧の URL に種が書き込まれる（random の値が seed になる）のを待つ。goto の直後に URL を見る前に呼ぶ。
 * 書き込みは画面が動き出した後（useEffect）なので、waitForHydration の後でも、まだのことがある
 */
export async function waitForSeedWritten(page: Page, seed: number = E2E_LIST_SEED): Promise<void> {
  await expect(page).toHaveURL((url) => url.pathname === "/izakayas" && url.searchParams.getAll(RANDOM_KEY).length === 1 && randomOf(url) === String(seed));
}

/**
 * 今の画面が居酒屋一覧なら、URL に形の合う種が入るのを待つ（種の値は問わない）。
 * 一覧の上で開くシート（おぢの相談）は、URL のクエリが変わると閉じるので、開く前に書き込みを待つ（F13）
 */
export async function waitForSeedIfList(page: Page): Promise<void> {
  if (new URL(page.url()).pathname !== "/izakayas") return;
  await expect(page).toHaveURL((url) => SEED_PATTERN.test(randomOf(url) ?? ""));
}
