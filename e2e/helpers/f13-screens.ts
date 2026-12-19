// F13（居酒屋一覧のランダムな並び）の画面を「ある状態」にして開く部品（画面の撮影 e2e/screenshots.spec.ts が使う。
// specs/013-izakaya-list-random の spec.md の Assumptions「画面の撮影」、tasks.md T026）。
// - 合成データ（pnpm db:reset の後。載せている店は 25 店）と、偽の Google（app/lib/google/maps-loader.e2e.ts）だけを使う
// - 並びは E2E のビルドの決まった種（e2e/helpers/list-seed.ts の E2E_LIST_SEED）。撮る前に、カードの並びがその種の並びで、
//   URL に種が書き込まれていることを確かめる（撮影の中身が毎回同じになる）
// - 状態は2つ。どちらも未ログインで、暗い配色（F9 から暗い配色だけ）
//   - first: /izakayas を開いた状態（最初の10件、件数の文、ボタン「次の10件を表示」）
//   - more: first から「次の10件を表示」を1回押した状態（URL は random=<種>&shown=20。20件）
// - 開き方は F8 の部品（openF8State の more・remaining）を使い回す
import type { Page } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET } from "../../scripts/seed/synthetic.ts";
import { expect, type Locale } from "../fixtures";
import { openF8State } from "./f8-screens";
import { E2E_LIST_SEED, LISTED_IDS_SEEDED } from "./list-seed";

/** 画面の状態の名前 */
export type F13State = "first" | "more";

export const F13_STATES: readonly F13State[] = ["first", "more"];

const nameOf = (id: number): string => SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === id)!.name;

/** 状態になるまで操作する。呼び出し側は、続けて撮る（移り変わりが終わった後） */
export async function openF13State(page: Page, state: F13State, locale: Locale): Promise<void> {
  const visible = state === "first" ? 10 : 20;
  await openF8State(page, state === "first" ? "more" : "remaining", { locale, colorScheme: "dark" });
  // カードの並びは、決まった種で混ぜた並びの先頭から（番号の順ではない）
  await expect(page.getByRole("main").getByRole("article").getByRole("heading", { level: 2 })).toHaveText(LISTED_IDS_SEEDED.slice(0, visible).map(nameOf));
  // URL に種が入っている（押した後は、種の後ろに shown）
  const expected = state === "first" ? `?locale=${locale}&random=${E2E_LIST_SEED}` : `?locale=${locale}&random=${E2E_LIST_SEED}&shown=20`;
  await expect(page).toHaveURL((url) => url.pathname === "/izakayas" && url.search === expected);
}
