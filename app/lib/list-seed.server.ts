// 一覧の並びの種を決める（specs/013-izakaya-list-random の research.md R-02・S-01、spec.md の FR-002）。
// - URL の種（parseRandom）があればそれ。無い・形に合わないときは新しい種（newListSeed。乱数は Web Crypto）。
// - E2E のビルドだけ、種の無い要求で決まった種（wrangler.jsonc の e2e の vars LIST_SEED_FOR_TEST）を使う。
//   APP_ENV が e2e でないときは、値があっても読まない（手元・staging・本番では使わない。test/list-seed.test.ts）。
import type { AppEnv } from "~/lib/env.server";
import { parseId } from "~/lib/izakaya-search";
import { cryptoRandom } from "~/lib/oji/random";
import { newListSeed } from "~/lib/seeded-shuffle";

/** E2E のビルドの決まった種。APP_ENV が e2e で、値が番号の形のときだけ数。ほかは null */
export function listSeedForTest(appEnv: AppEnv, raw: string | undefined): number | null {
  if (appEnv !== "e2e") return null;
  return parseId(raw);
}

/** 一覧の種。URL の種 → E2E の決まった種 → 新しい種 の順 */
export function resolveListSeed(urlSeed: number | null, appEnv: AppEnv, rawTestSeed: string | undefined): number {
  return urlSeed ?? listSeedForTest(appEnv, rawTestSeed) ?? newListSeed(cryptoRandom());
}
