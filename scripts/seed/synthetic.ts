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

// ---- 手元の D1 に入れる合成データ（F4。specs/004-izakaya の data-model.md の 8、research.md R-16） ----
// SYNTHETIC_DATASET・SYNTHETIC_IZAKAYA_EXTRAS は F2 の移行のテストが次の番号と件数を直に書いているので変えない。
// F4 の確かめ（一覧・検索・近い10件・お気に入り）に要る店・店とタグの組・お気に入りは、ここに足す。
//
// 足した店（番号 9〜18。すべて載せている店で、新しい座標をもつ）
// - 店名のワイルドカードの確かめ: 9「100%」・10「100円」（逃がさないと 100% に当たる）・11「a_b」・12「axb」（同じく a_b に当たる）・
//   13「c\d」・14「cd」・15「Bar ABC」・16「ＡＢＣ」（全角。半角の bar abc には当たらない）・17・18 は普通の名前
// - 有効な座標のある載せている店は、元の 3 店（1・2・4）と足した 10 店で 13 店（近い10件が 10 件に切れる）
// - タグ 1（立ち飲み）は、有効な座標のある載せている店のうち 4 店（1・9・10・11）にだけ付く（タグで絞った近い10件が 10 件未満）。
//   タグ 2 は 8 店、タグ 3 は 3 店、タグ 4 は 2 店、タグ 5 は 3 店。店 9・11・15・16・17 は2つ以上のタグをもつ（AND の確かめ）
// - 合成のユーザー1のお気に入りに、非表示の店（8）と place_id の無い店（7）と足した店（15・12）を入れる。作成日時はどれも違い、
//   マイページの並び（作成日時の新しい順）の確かめに使える
//
// F8（一覧の段階表示。specs/008-izakaya-list-more の data-model.md の 6、research.md S-02）で足した店（番号 19〜28）
// - すべて載せている店で、座標とタグが無い（location: null。店とタグの組を足さない）。載せている店は 15 → 25 店になり、
//   「次の10件を表示」→「残りの5件を表示」→ ボタンが消える、を確かめられる（表示順では 19〜28 が最後）
// - 座標とタグが無いので、有効な座標のある載せている店（13 店）とタグの件数（F4 の近い10件とタグの E2E の前提）は変わらない
// - 店名は、店名検索のテストの語（E2E の 100・a_b・c\d・abc、単体の いろは・にほへ・とちり・ぬるを・たれそ・つねな・bar・%・_・\）に当たらない

/** F8 で足す店（番号 19〜28）の店名の後ろ。店名検索のテストの語に当たらないもの */
const F8_SHOP_NAMES = ["あさき", "ゆめみ", "しゑひ", "もせす", "うたげ", "ゆうげ", "よいどれ", "はしご", "ちどり", "なごり"] as const;

const SEED_STAMP = (n: number) => `2024-06-${String(10 + n).padStart(2, "0")}T11:00:00.000000Z`;

/** 旅程表の店の行。firstId から連番の番号、位置は 0 からの順。作った日時は 1 分ずつずらす */
function planItemRows(planId: number, firstId: number, izakayaIds: number[]): Dataset["planItems"] {
  return izakayaIds.map((izakayaId, position) => {
    const stamp = `2024-07-${String(planId).padStart(2, "0")}T10:${String(position + 1).padStart(2, "0")}:00.000000Z`;
    return { id: firstId + position, planId, izakayaId, position, createdAt: stamp, updatedAt: stamp };
  });
}

export const SYNTHETIC_SEED_DATASET: Dataset = {
  ...SYNTHETIC_DATASET,
  izakayas: [
    ...SYNTHETIC_DATASET.izakayas,
    izakaya(9, "100% ほへと", "合成の紹介文です。店名に % を含む店。", SEED_STAMP(0)),
    izakaya(10, "100円 ちりぬ", "合成の紹介文です。% を逃がさないと 100% の検索に当たる店。", SEED_STAMP(1)),
    izakaya(11, "a_b るをわ", "合成の紹介文です。店名に _ を含む店。", SEED_STAMP(2)),
    izakaya(12, "axb かよた", "合成の紹介文です。_ を逃がさないと a_b の検索に当たる店。", SEED_STAMP(3)),
    izakaya(13, "c\\d れそつ", "合成の紹介文です。店名に \\ を含む店。", SEED_STAMP(4)),
    izakaya(14, "cd ねなら", "合成の紹介文です。", SEED_STAMP(5)),
    izakaya(15, "Bar ABC むうゐ", "合成の紹介文です。半角の英字の店。", SEED_STAMP(6)),
    izakaya(16, "ＡＢＣ のおく", "合成の紹介文です。全角の英字の店。", SEED_STAMP(7)),
    // 紹介文の改行を保ち、HTML として解釈しないことの確かめに使う（F4 の詳細の E2E）
    izakaya(17, "やまけ", "合成の紹介文です。\n2 行目です。<b>太字にしない</b>", SEED_STAMP(8)),
    izakaya(18, "ふこえ", null, SEED_STAMP(9)),
    // F8: 一覧の段階表示の確かめ用（座標とタグが無い。上の注）
    ...F8_SHOP_NAMES.map((name, i) => izakaya(19 + i, name, "合成の紹介文です。", SEED_STAMP(10 + i))),
  ],
  izakayaTags: [
    ...SYNTHETIC_DATASET.izakayaTags,
    { izakayaId: 9, tagId: 1 },
    { izakayaId: 9, tagId: 3 },
    { izakayaId: 10, tagId: 1 },
    { izakayaId: 11, tagId: 1 },
    { izakayaId: 11, tagId: 2 },
    { izakayaId: 12, tagId: 2 },
    { izakayaId: 13, tagId: 2 },
    { izakayaId: 14, tagId: 2 },
    { izakayaId: 15, tagId: 2 },
    { izakayaId: 15, tagId: 3 },
    { izakayaId: 16, tagId: 2 },
    { izakayaId: 16, tagId: 4 },
    { izakayaId: 17, tagId: 5 },
    { izakayaId: 18, tagId: 5 },
  ],
  // F5 の確かめ用の旅程表（specs/005-plans の data-model.md の 7）。番号は F2 の最大（旅程表 4・旅程表の店 6）の続き。
  // 作った日時は、一覧（新しい順）の並びが分かるよう、F2 の旅程表より新しく、1 日ずつずらす（新しい順: 7・6・5・4・3・1）
  // - 旅程表 5: 合成のユーザー2の公開中（他人の公開の旅程表を見る・操作できないことの確かめ。店 2 件）
  // - 旅程表 6: 合成のユーザー1の非公開。先頭が載せていない店（非表示の店 8）、次が place_id の無い店 7、続けて載せている店 1・2（C-012・C-019）
  // - 旅程表 7: 合成のユーザー1の公開中。載せている店が 7 件（並べ替えとスクロールの確かめ・撮影）。同じ店を 2 回入れない
  plans: [
    ...SYNTHETIC_DATASET.plans,
    {
      id: 5,
      userId: 2,
      name: "合成の旅程表（他人の公開）",
      isPublic: true,
      description: "合成の説明です。他人の公開の旅程表。",
      createdAt: "2024-07-05T10:00:00.000000Z",
      updatedAt: "2024-07-05T10:00:00.000000Z",
    },
    {
      id: 6,
      userId: 1,
      name: "合成の旅程表（載せていない店入り）",
      isPublic: false,
      description: "合成の説明です。\n載せていない店が先頭に入った旅程表。",
      createdAt: "2024-07-06T10:00:00.000000Z",
      updatedAt: "2024-07-06T10:00:00.000000Z",
    },
    {
      id: 7,
      userId: 1,
      name: "合成の旅程表（店が多い）",
      isPublic: true,
      description: "合成の説明です。店が 7 件の旅程表。",
      createdAt: "2024-07-07T10:00:00.000000Z",
      updatedAt: "2024-07-07T10:00:00.000000Z",
    },
  ],
  planItems: [
    ...SYNTHETIC_DATASET.planItems,
    ...planItemRows(5, 7, [1, 9]),
    ...planItemRows(6, 9, [8, 7, 1, 2]),
    ...planItemRows(7, 13, [1, 2, 4, 5, 6, 9, 10]),
  ],
  favorites: [
    ...SYNTHETIC_DATASET.favorites,
    // 非表示の店（8）と place_id の無い店（7）は、マイページに出ない。作成日時は並び順の確かめに使える違う値
    { id: 3, userId: 1, izakayaId: 8, createdAt: "2024-07-05T10:02:00.000000Z" },
    { id: 4, userId: 1, izakayaId: 7, createdAt: "2024-07-05T10:03:00.000000Z" },
    { id: 5, userId: 1, izakayaId: 15, createdAt: "2024-07-05T10:04:00.000000Z" },
    { id: 6, userId: 1, izakayaId: 12, createdAt: "2024-07-05T09:59:00.000000Z" },
  ],
};

/**
 * 手元の D1 に入れる合成データ専用の値。F4 で足した店（9〜18）は、西成区のあたりの架空の点で、どれも新しい座標。
 * F8 で足した店（19〜28）は、載せている店（place_id あり・非表示でない）で、座標が無い
 */
export const SYNTHETIC_SEED_EXTRAS: readonly SyntheticIzakayaExtra[] = [
  ...SYNTHETIC_IZAKAYA_EXTRAS,
  { izakayaId: 9, placeId: placeId(9), hidden: false, location: { lat: 34.6491, lng: 135.4993, age: "fresh" } },
  { izakayaId: 10, placeId: placeId(10), hidden: false, location: { lat: 34.6472, lng: 135.5004, age: "fresh" } },
  { izakayaId: 11, placeId: placeId(11), hidden: false, location: { lat: 34.6455, lng: 135.4978, age: "fresh" } },
  { izakayaId: 12, placeId: placeId(12), hidden: false, location: { lat: 34.6438, lng: 135.5011, age: "fresh" } },
  { izakayaId: 13, placeId: placeId(13), hidden: false, location: { lat: 34.6429, lng: 135.4992, age: "fresh" } },
  { izakayaId: 14, placeId: placeId(14), hidden: false, location: { lat: 34.6511, lng: 135.5044, age: "fresh" } },
  { izakayaId: 15, placeId: placeId(15), hidden: false, location: { lat: 34.6523, lng: 135.4969, age: "fresh" } },
  { izakayaId: 16, placeId: placeId(16), hidden: false, location: { lat: 34.6399, lng: 135.5002, age: "fresh" } },
  { izakayaId: 17, placeId: placeId(17), hidden: false, location: { lat: 34.6382, lng: 135.4957, age: "fresh" } },
  { izakayaId: 18, placeId: placeId(18), hidden: false, location: { lat: 34.6559, lng: 135.5021, age: "fresh" } },
  ...F8_SHOP_NAMES.map((_, i): SyntheticIzakayaExtra => ({ izakayaId: 19 + i, placeId: placeId(19 + i), hidden: false, location: null })),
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

// ---- 合成のクチコミ（F23。specs/023-izakaya-reviews の research.md R-06 の確かめ方・R-14 の「合成データ」、data-model.md の 1、tasks.md T011） ----
// Dataset（移行データの形）には入れず、scripts/seed/seed-sql.ts の syntheticReviewStatements が番号をキーにした upsert の文を作る
// （取り込みの import-sql.ts には触らない）。
// - 書く人は、合成データにすでにいるユーザー（合成ユーザー1〜3）。高い番号のユーザーを足さない（ユーザーの番号は AUTOINCREMENT なので、
//   足すと後でログインで作られる人の番号が変わる。test/db/login.test.ts）
//   - 合成ユーザー1（旧ユーザー。E2E の LEGACY_GOOGLE_SUB）: REVIEW_SHOP_MIXED に名前と匿名を1件ずつ（「自分」の印を読むだけで確かめる）
//   - 合成ユーザー2: 名前で出すだけ ／ 合成ユーザー3: 匿名だけ（名前で出すクチコミを書かない。E2E で「合成ユーザー3」が画面と応答に無いことを探す）
// - 探す値（FR-009 の確かめ。R-06）: 合成のクチコミの番号は 700001 から（ほかの合成データの番号と重ならない）。ユーザーの番号は小さいので
//   E2E では探さず、応答の欄の一覧を toStrictEqual で固定するテスト（テストの中で 990001〜 の人を作る）が担う
// - 日付（day_jst）と日時は決まった過去の値（今日の上限に数えられない）。消したクチコミは行ごと無いので入れない（S-03 の D）
// - 店（E2E の決まりのテーブル。e2e/helpers/reviews.ts がここの番号を使う）:
//   - REVIEW_SHOP_MIXED（4）: 名前・匿名・旧ユーザーの名前と匿名・改行と HTML のような文字のあるクチコミ
//   - REVIEW_SHOP_MANY（5）: 合成のクチコミが 51 件以上（S-02 の A の 50 件で止まる確かめ）。合成ユーザー2・3 が書く
//   - REVIEW_SHOP_EMPTY（19）と REVIEW_SHOP_W1〜W9（20〜28）: クチコミの無い店（F8 で足した、座標とタグの無い載せている店）

/** クチコミの確かめに使う店の番号（e2e/helpers/reviews.ts がこの値を使う） */
export const SYNTHETIC_REVIEW_SHOPS = {
  mixed: 4,
  many: 5,
  empty: 19,
  writable: [20, 21, 22, 23, 24, 25, 26, 27, 28],
} as const;

export type SyntheticReview = {
  id: number;
  izakayaId: number;
  userId: number;
  requestId: string;
  display: "named" | "anonymous";
  /** named のときだけ、書いたときのユーザーの名前 */
  displayName: string | null;
  body: string;
  dayJst: string;
  createdAt: string;
};

/** 合成のクチコミの番号の振り始め（R-06） */
export const SYNTHETIC_REVIEW_ID_START = 700_001;

/** クチコミを書く合成のユーザー（SYNTHETIC_DATASET の users と同じ番号・名前） */
const reviewAuthor = (id: number) => {
  const u = SYNTHETIC_DATASET.users.find((x) => x.id === id);
  if (u === undefined) throw new Error(`合成のユーザー ${id} が無い`);
  return { id: u.id, name: u.name };
};

/** 合成のクチコミを書く人。legacy は旧ユーザー（名前と匿名）、named は名前で出すだけ、anonymous は匿名だけ */
export const SYNTHETIC_REVIEW_AUTHORS = {
  legacy: reviewAuthor(1),
  named: reviewAuthor(2),
  anonymous: reviewAuthor(3),
} as const;

type ReviewSpec = { izakayaId: number; author: { id: number; name: string }; display: "named" | "anonymous"; body: string; dayJst: string };

const A = SYNTHETIC_REVIEW_AUTHORS;

const MIXED_REVIEWS: ReviewSpec[] = [
  { izakayaId: 4, author: A.named, display: "named", body: "合成のクチコミです。\n朝からやっていて、どて焼きがうまい。", dayJst: "2026-11-02" },
  { izakayaId: 4, author: A.anonymous, display: "anonymous", body: "合成の匿名のクチコミです。", dayJst: "2026-11-03" },
  { izakayaId: 4, author: A.legacy, display: "named", body: "合成の旧ユーザーのクチコミです（名前で出す）。", dayJst: "2026-11-04" },
  { izakayaId: 4, author: A.legacy, display: "anonymous", body: "合成の旧ユーザーのクチコミです（匿名）。", dayJst: "2026-11-05" },
  {
    izakayaId: 4,
    author: A.named,
    display: "named",
    body: "<b>太字にしない</b> & \"引用\" <script>alert(1)</script>\n\n2 段落目です。",
    dayJst: "2026-11-06",
  },
  { izakayaId: 4, author: A.anonymous, display: "anonymous", body: "合成の匿名のクチコミです。\n2 行目です。", dayJst: "2026-11-07" },
];

/** 51 件以上の店（55 件。名前で出す人と匿名の人が交互に書く） */
const MANY_REVIEWS: ReviewSpec[] = Array.from({ length: 55 }, (_, i) => {
  const anonymous = i % 2 === 1;
  return {
    izakayaId: 5,
    author: anonymous ? A.anonymous : A.named,
    display: anonymous ? "anonymous" : "named",
    body: `合成のクチコミ ${String(i + 1).padStart(2, "0")} 件目です。`,
    dayJst: `2026-10-${String((i % 28) + 1).padStart(2, "0")}`,
  } satisfies ReviewSpec;
});

/** 合成のクチコミ（番号は 700001 から。書いた順に番号が大きい） */
export const SYNTHETIC_REVIEWS: readonly SyntheticReview[] = [...MANY_REVIEWS, ...MIXED_REVIEWS].map((spec, i) => {
  const id = SYNTHETIC_REVIEW_ID_START + i;
  return {
    id,
    izakayaId: spec.izakayaId,
    userId: spec.author.id,
    requestId: `00000000-0000-4000-8000-${id.toString(16).padStart(12, "0")}`,
    display: spec.display,
    displayName: spec.display === "named" ? spec.author.name : null,
    body: spec.body,
    dayJst: spec.dayJst,
    createdAt: `${spec.dayJst}T03:00:00.000+00:00`,
  };
});

// ---- 合成のチェックイン（F24。specs/024-izakaya-checkins の research.md R-17 の「合成データ」、tasks.md T011） ----
// - E2E のユーザー本人（旧ユーザー。合成のユーザー1。Google アカウントの ID は synthetic-user-0001）: 店 1 に 3 回（日付を3日に分ける）・店 2 に 1 回
// - ほかの合成のユーザー: 本人がまだ来ていない店 9 と、本人も来ている店 1（ほかの人の回数が本人の値に混ざらないことの確かめ）
// - 日付は合成の固定の値（今日の日付に頼らない。E2E が今日チェックインしても、一意の索引にぶつからない）
// - 番号は 800001 から（合成のクチコミの 700001〜 と重ならない）。番号をキーにした upsert で入れる（scripts/seed/seed-sql.ts の syntheticCheckinStatements）

/** チェックインの確かめに使う店の番号（e2e/checkins.spec.ts がこの値を使う）。どれも座標の新しい載せている店 */
export const SYNTHETIC_CHECKIN_SHOPS = {
  /** 本人が 3 回来た店 */
  threeVisits: 1,
  /** 本人が 1 回来た店 */
  oneVisit: 2,
  /** 本人がまだ来ていない店（ほかの人は来ている。E2E がここでチェックインする） */
  notVisited: 9,
} as const;

export type SyntheticCheckin = { id: number; izakayaId: number; userId: number; visitDay: string; createdAt: string };

/** 合成のチェックインの番号の振り始め */
export const SYNTHETIC_CHECKIN_ID_START = 800_001;

const CHECKIN_SPECS: { izakayaId: number; userId: number; visitDay: string }[] = [
  { izakayaId: SYNTHETIC_CHECKIN_SHOPS.threeVisits, userId: 1, visitDay: "2026-11-20" },
  { izakayaId: SYNTHETIC_CHECKIN_SHOPS.threeVisits, userId: 1, visitDay: "2026-11-27" },
  { izakayaId: SYNTHETIC_CHECKIN_SHOPS.threeVisits, userId: 1, visitDay: "2026-12-04" },
  { izakayaId: SYNTHETIC_CHECKIN_SHOPS.oneVisit, userId: 1, visitDay: "2026-12-01" },
  { izakayaId: SYNTHETIC_CHECKIN_SHOPS.notVisited, userId: 2, visitDay: "2026-12-02" },
  { izakayaId: SYNTHETIC_CHECKIN_SHOPS.threeVisits, userId: 2, visitDay: "2026-12-03" },
  { izakayaId: 10, userId: 3, visitDay: "2026-12-02" },
];

/** 合成のチェックイン（番号は 800001 から） */
export const SYNTHETIC_CHECKINS: readonly SyntheticCheckin[] = CHECKIN_SPECS.map((spec, i) => ({
  id: SYNTHETIC_CHECKIN_ID_START + i,
  izakayaId: spec.izakayaId,
  userId: spec.userId,
  visitDay: spec.visitDay,
  createdAt: `${spec.visitDay}T03:00:00.000+00:00`,
}));
