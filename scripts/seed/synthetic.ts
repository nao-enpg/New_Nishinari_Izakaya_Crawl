// 合成データ（specs/002-data-migration の FR-040・FR-041、research.md S-07、contracts/checks-and-seed.md の「合成データが含むもの」）。
// 手元の D1・テスト・画面の撮影に使う。移行データ（scripts/migrate/lib/dataset.ts の Dataset）と同じ形の固定のデータと、
// 合成データ専用の値（place_id・非表示・座標）を置く。取り込みと同じ関数で SQL を作って入れる（pnpm db:seed。US4）。
//
// 実在の人や店の値は使わない（FR-041、憲法 III）。
// - Google アカウントの ID は synthetic-user-0001 の形（数字だけの本物と見分けられる）。メールアドレスは example.invalid だけ
// - 店名は「架空酒場」、ユーザー名は「合成ユーザー」。place_id は synthetic-place-0001 の形、座標は西成区のあたりの架空の点
// - 旧 URL と CID は持たない（DB に入れない値。C-004・FR-006）

import {
  LOCATION_REFRESH_DAYS,
  LOCATION_VALID_DAYS,
  locationExpiryCutoff,
  locationRefreshCutoff,
} from "../../app/lib/izakaya-rules.ts";
import type { Dataset, DatasetReport } from "../migrate/lib/dataset-types.ts";

/** 座標の古さ。取得日時は、入れる時刻から決める（locationFetchedAt） */
export type LocationAge = "fresh" | "over20" | "over30";

export type SyntheticIzakayaExtra = {
  izakayaId: number;
  placeId: string | null;
  hidden: boolean;
  location: { lat: number; lng: number; age: LocationAge } | null;
};

const DAY_MS = 86_400_000;

/** 座標の取得日時。新しい（1日前）・20 日を過ぎた（取り直す）・30 日を過ぎた（有効でない） */
export function locationFetchedAt(age: LocationAge, now: Date): Date {
  const days = { fresh: 1, over20: LOCATION_REFRESH_DAYS + 1, over30: LOCATION_VALID_DAYS + 1 }[age];
  return new Date(now.getTime() - days * DAY_MS);
}

/**
 * 古さの区分の範囲（入れる時刻から見て）。今の取得日時がこの範囲（after より後、atOrBefore 以前。null は端なし）なら、
 * 2回目の db:seed で取得日時を書き直さない（scripts/migrate/lib/import-sql.ts の SyntheticShop）
 */
export function locationAgeRange(age: LocationAge, now: Date): { after: Date | null; atOrBefore: Date | null } {
  if (age === "fresh") return { after: locationRefreshCutoff(now), atOrBefore: null };
  if (age === "over20") return { after: locationExpiryCutoff(now), atOrBefore: locationRefreshCutoff(now) };
  return { after: null, atOrBefore: locationExpiryCutoff(now) };
}

const user = (n: number, created: string, updated = created) => ({
  id: n,
  name: `合成ユーザー${n}`,
  email: `user${n}@example.invalid`,
  googleSub: `synthetic-user-${String(n).padStart(4, "0")}`,
  createdAt: created,
  updatedAt: updated,
});

const izakaya = (id: number, name: string, description: string | null, created: string, updated = created) => ({
  id,
  name: `架空酒場 ${name}`,
  description,
  legacyUrl: null,
  cid: null,
  createdAt: created,
  updatedAt: updated,
});

const placeId = (n: number) => `synthetic-place-${String(n).padStart(4, "0")}`;

/**
 * 特徴（FR-040）
 * - 欠番: 店 3、旅程表 2、旅程表の店 4
 * - 紹介文が空: 店 2 ／ タグが複数: 店 1（2つ）・店 4（3つ）
 * - 名前が空で店の無い旅程表: 3 ／ 公開: 1、非公開: 3・4
 * - 旅程表とお気に入りを持つ: ユーザー 1 ／ 旅程表だけ: 2 ／ どちらも無い: 3
 * - 同じ店を同じ旅程表に2回: 旅程表 1 の店 1（D-014 の確かめ用。F5）
 * - place_id が無い: 店 7 ／ 座標が無い（place_id あり）: 店 6 ／ 20 日を過ぎた座標: 店 4 ／ 30 日を過ぎた座標: 店 5 ／ 非表示: 店 8
 */
export const SYNTHETIC_DATASET: Dataset = {
  users: [
    user(1, "2024-06-10T10:00:00.000000Z", "2024-09-01T10:00:00.000000Z"),
    user(2, "2024-07-01T12:30:00.000000Z"),
    user(3, "2024-08-15T08:00:00.000000Z"),
  ],
  tags: [
    { id: 1, name: "立ち飲み", sortOrder: 1, createdAt: "2024-06-01T09:00:00.000000Z", updatedAt: "2024-06-01T09:00:00.000000Z" },
    { id: 2, name: "安い", sortOrder: 2, createdAt: "2024-06-01T09:00:01.000000Z", updatedAt: "2024-06-01T09:00:01.000000Z" },
    { id: 3, name: "朝から", sortOrder: 3, createdAt: "2024-06-01T09:00:02.000000Z", updatedAt: "2024-06-01T09:00:02.000000Z" },
    { id: 4, name: "カラオケ", sortOrder: 4, createdAt: "2024-06-01T09:00:03.000000Z", updatedAt: "2024-06-01T09:00:03.000000Z" },
    { id: 5, name: "ホルモン", sortOrder: 5, createdAt: "2024-06-01T09:00:04.000000Z", updatedAt: "2024-06-01T09:00:04.000000Z" },
  ],
  izakayas: [
    izakaya(1, "いろは", "合成の紹介文です。カウンターだけの小さな店。", "2024-06-02T10:00:00.000000Z", "2024-10-01T10:00:00.000000Z"),
    izakaya(2, "にほへ", null, "2024-06-02T10:05:00.000000Z"),
    izakaya(4, "とちり", "合成の紹介文です。朝から開いている。", "2024-06-03T11:00:00.000000Z"),
    izakaya(5, "ぬるを", "合成の紹介文です。", "2024-06-04T11:00:00.000000Z"),
    izakaya(6, "わかよ", "合成の紹介文です。座標をまだ取っていない店。", "2024-06-05T11:00:00.000000Z"),
    izakaya(7, "たれそ", "合成の紹介文です。place_id の無い店。", "2024-06-06T11:00:00.000000Z"),
    izakaya(8, "つねな", "合成の紹介文です。非表示の店。", "2024-06-07T11:00:00.000000Z"),
  ],
  izakayaTags: [
    { izakayaId: 1, tagId: 1 },
    { izakayaId: 1, tagId: 2 },
    { izakayaId: 2, tagId: 2 },
    { izakayaId: 4, tagId: 3 },
    { izakayaId: 4, tagId: 4 },
    { izakayaId: 4, tagId: 5 },
    { izakayaId: 6, tagId: 1 },
  ],
  plans: [
    {
      id: 1,
      userId: 1,
      name: "合成の旅程表（公開）",
      isPublic: true,
      description: "合成の説明です。",
      createdAt: "2024-07-01T10:00:00.000000Z",
      updatedAt: "2024-07-02T10:00:00.000000Z",
    },
    {
      id: 3,
      userId: 1,
      name: null,
      isPublic: false,
      description: null,
      createdAt: "2024-07-03T10:00:00.000000Z",
      updatedAt: "2024-07-03T10:00:00.000000Z",
    },
    {
      id: 4,
      userId: 2,
      name: "合成の旅程表（非公開）",
      isPublic: false,
      description: null,
      createdAt: "2024-07-04T10:00:00.000000Z",
      updatedAt: "2024-07-04T10:00:00.000000Z",
    },
  ],
  planItems: [
    { id: 1, planId: 1, izakayaId: 1, position: 0, createdAt: "2024-07-01T10:01:00.000000Z", updatedAt: "2024-07-01T10:01:00.000000Z" },
    { id: 2, planId: 1, izakayaId: 2, position: 1, createdAt: "2024-07-01T10:02:00.000000Z", updatedAt: "2024-07-01T10:02:00.000000Z" },
    { id: 3, planId: 1, izakayaId: 1, position: 2, createdAt: "2024-07-01T10:03:00.000000Z", updatedAt: "2024-07-01T10:03:00.000000Z" },
    { id: 5, planId: 4, izakayaId: 4, position: 0, createdAt: "2024-07-04T10:01:00.000000Z", updatedAt: "2024-07-04T10:01:00.000000Z" },
    { id: 6, planId: 4, izakayaId: 7, position: 1, createdAt: "2024-07-04T10:02:00.000000Z", updatedAt: "2024-07-04T10:02:00.000000Z" },
  ],
  favorites: [
    { id: 1, userId: 1, izakayaId: 1, createdAt: "2024-07-05T10:00:00.000000Z" },
    { id: 2, userId: 1, izakayaId: 4, createdAt: "2024-07-05T10:01:00.000000Z" },
  ],
};

/** 合成データ専用の値（place_id・非表示・座標）。すべての店にちょうど1つずつ */
export const SYNTHETIC_IZAKAYA_EXTRAS: readonly SyntheticIzakayaExtra[] = [
  { izakayaId: 1, placeId: placeId(1), hidden: false, location: { lat: 34.6485, lng: 135.5012, age: "fresh" } },
  { izakayaId: 2, placeId: placeId(2), hidden: false, location: { lat: 34.6461, lng: 135.4987, age: "fresh" } },
  { izakayaId: 4, placeId: placeId(4), hidden: false, location: { lat: 34.6442, lng: 135.5025, age: "over20" } },
  { izakayaId: 5, placeId: placeId(5), hidden: false, location: { lat: 34.6418, lng: 135.4963, age: "over30" } },
  { izakayaId: 6, placeId: placeId(6), hidden: false, location: null },
  { izakayaId: 7, placeId: null, hidden: false, location: null },
  { izakayaId: 8, placeId: placeId(8), hidden: true, location: { lat: 34.6503, lng: 135.5038, age: "fresh" } },
];

/**
 * 合成データを移行データとして書き出すときのレポート（dataset-report.json の形）。取り込みの道具を手元で試すのに使う
 * （scripts/seed/write-synthetic-dataset.ts）。旧 DB は無いので、旧 DB の件数は合成データの件数と同じ、移さなかった行は無し、
 * 新しい番号の振り始めは旧番号の最大値の次にする。
 */
export function syntheticDatasetReport(dataset: Dataset = SYNTHETIC_DATASET): DatasetReport {
  const next = (rows: readonly { id: number }[]) => Math.max(0, ...rows.map((r) => r.id)) + 1;
  return {
    source: {
      izakayas: dataset.izakayas.length,
      tags: dataset.tags.length,
      izakaya_tags: dataset.izakayaTags.length,
      users: dataset.users.length,
      authentications: dataset.users.filter((u) => u.googleSub !== null).length,
      plans: dataset.plans.length,
      izakaya_plans: dataset.planItems.length,
      favorites: dataset.favorites.length,
    },
    output: {
      users: dataset.users.length,
      tags: dataset.tags.length,
      izakayas: dataset.izakayas.length,
      izakayaTags: dataset.izakayaTags.length,
      plans: dataset.plans.length,
      planItems: dataset.planItems.length,
      favorites: dataset.favorites.length,
    },
    dropped: {},
    adjusted: {},
    nextIds: {
      users: next(dataset.users),
      izakayas: next(dataset.izakayas),
      tags: next(dataset.tags),
      plans: next(dataset.plans),
      planItems: next(dataset.planItems),
      favorites: next(dataset.favorites),
    },
    warnings: [],
  };
}
