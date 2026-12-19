// 取り込みの書く前の確かめ（specs/002-data-migration の research.md R-06、spec の US1 の 6、FR-020・FR-022）。
//
// DB に触らずに、PC の上だけで、移行データ（dataset.json）とレポート（dataset-report.json）を確かめる。
// - 形（zod）: 項目と型、日時は旧 DB の書き出しの形（マイクロ秒まで、Z 付き）
// - 必須の値: 店名（空白だけも空とみなす）、ユーザーの Google アカウントの ID
// - 親の無い行、組の重複、旧番号の重複、Google アカウントの ID の重複
// - レポートとの食い違い: 件数、新しい番号の振り始め（旧番号の最大値より大きいこと）
// 店の確認のテーブル（.migration/izakaya-places.csv。--places）も確かめる（validatePlacesTable）:
// - 見出し（取り込みが読む列）、行があること
// - 番号の形と重複、番号が移行データにあるか（--data と一緒のときだけ）
// - 非表示（1 か空）、place_id の形（空・なし・Google の ID の文字だけ）とテーブルの中の重複
// - 新しい店の行（番号が空）の店名と place_id
// - --data と一緒のときは、移行データの店の行がすべてあるか（checkDatasetShopsInTable。行を消すと、取り込みで非表示になるため）
// - 旧番号の行のタグと紹介文の欄（F12。specs/012-place-sheet-tags の research.md R-01・R-02）: 空は「変えない」、書いた欄はそのとおり、
//   「なし」は外す・消す。「なし」と名前を混ぜた欄・区切りだけの欄・NUL を含む欄は止める
// - 旧番号の行のタグと紹介文、新しい店の行の紹介文が、ちょうど Excel のエラーの値（#NAME? など）なら止める（レビューの軽微）
// タグを足すファイル（.migration/tags.csv。F12 の research.md R-07・R-10）も確かめる（validateTagsFile・tagSpellingProblems）。
// 外れたら、テーブルの名前・行（何件目か、旧番号、組、テーブルの行の番号）・理由だけを返す。値は返さない（zod のメッセージも使わない）。
// DB の状態に依る確かめ（ぶつかり・生き返り・DB の印・place_id の重複・タグの名前）は、取り込みの SQL の中の検査で行う（import-sql.ts）。

import { z } from "zod";

import { countGraphemes } from "../../../app/lib/auth/name-rules.ts";
import type { Dataset, DatasetReport } from "./dataset-types.ts";
import { normalizeName } from "./names.ts";
import { CELL_NONE, PLACES_IMPORT_COLUMNS, PLACE_ID_NONE, TAG_NAME_MAX_GRAPHEMES, normalizeDescription, type PlacesSheet } from "./places-sheet.ts";
import type { PlacesTable, TagsFileRow } from "./places-table.ts";

export type Problem = { where: string; reason: string };

export type ValidateResult = { ok: true; dataset: Dataset; report: DatasetReport } | { ok: false; problems: Problem[] };

const LEGACY_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;

const id = z.number().int().positive();
const count = z.number().int().nonnegative();
const time = z.string().regex(LEGACY_TIME);
const text = z.string();
const nullableText = z.string().nullable();

const datasetSchema = z.object({
  users: z.array(
    z.object({ id, name: text, email: text, googleSub: nullableText, createdAt: time, updatedAt: time }),
  ),
  tags: z.array(z.object({ id, name: text, sortOrder: z.number().int(), createdAt: time, updatedAt: time })),
  izakayas: z.array(
    z.object({
      id,
      name: text,
      description: nullableText,
      legacyUrl: nullableText,
      cid: nullableText,
      createdAt: time,
      updatedAt: time,
    }),
  ),
  izakayaTags: z.array(z.object({ izakayaId: id, tagId: id })),
  plans: z.array(
    z.object({
      id,
      userId: id,
      name: nullableText,
      isPublic: z.boolean(),
      description: nullableText,
      createdAt: time,
      updatedAt: time,
    }),
  ),
  planItems: z.array(
    z.object({ id, planId: id, izakayaId: id, position: z.number().int().nonnegative(), createdAt: time, updatedAt: time }),
  ),
  favorites: z.array(z.object({ id, userId: id, izakayaId: id, createdAt: time })),
}) satisfies z.ZodType<Dataset>;

const reportSchema = z.object({
  source: z.object({
    izakayas: count,
    tags: count,
    izakaya_tags: count,
    users: count,
    authentications: count,
    plans: count,
    izakaya_plans: count,
    favorites: count,
  }),
  output: z.object({
    users: count,
    tags: count,
    izakayas: count,
    izakayaTags: count,
    plans: count,
    planItems: count,
    favorites: count,
  }),
  dropped: z.record(z.string(), count),
  adjusted: z.record(z.string(), count),
  nextIds: z.object({ users: id, izakayas: id, tags: id, plans: id, planItems: id, favorites: id }),
  warnings: z.array(z.string()),
}) satisfies z.ZodType<DatasetReport>;

/** 移行データのキーと、画面に出すテーブルの名前（DB の名前）と日本語の名前 */
const TABLES = {
  users: { table: "users", label: "ユーザー" },
  tags: { table: "tags", label: "タグ" },
  izakayas: { table: "izakayas", label: "店" },
  izakayaTags: { table: "izakaya_tags", label: "店とタグの組" },
  plans: { table: "plans", label: "旅程表" },
  planItems: { table: "plan_items", label: "旅程表の店" },
  favorites: { table: "favorites", label: "お気に入り" },
} as const satisfies Record<keyof Dataset, { table: string; label: string }>;

export function validateDataInput(datasetInput: unknown, reportInput: unknown): ValidateResult {
  const problems: Problem[] = [];
  const dataset = datasetSchema.safeParse(datasetInput);
  if (!dataset.success) problems.push(...dataset.error.issues.map(datasetShapeProblem));
  const report = reportSchema.safeParse(reportInput);
  if (!report.success) {
    for (const issue of report.error.issues) {
      const path = issue.path.map(String).join(".");
      problems.push({ where: "dataset-report", reason: `${path === "" ? "全体" : path} の形が違う` });
    }
  }
  if (!dataset.success || !report.success) return { ok: false, problems: dedupe(problems) };

  const d = dataset.data;
  problems.push(...checkValues(d), ...checkReport(d, report.data));
  return problems.length === 0 ? { ok: true, dataset: d, report: report.data } : { ok: false, problems: dedupe(problems) };
}

/**
 * 合成の移行データ（scripts/seed/synthetic.ts の値。write-synthetic-dataset.ts が .migration/ に書く）か。
 * 合成のユーザーの Google アカウントの ID は synthetic-user-… の形（本物は数字だけ）。staging・本番には取り込まない（レビューの LOW-7）
 */
export function isSyntheticDataset(dataset: Dataset): boolean {
  return dataset.users.some((u) => u.googleSub?.startsWith("synthetic-") === true);
}

export function formatProblems(problems: readonly Problem[]): string[] {
  return problems.map((p) => `${p.where}: ${p.reason}`);
}

function datasetShapeProblem(issue: z.core.$ZodIssue): Problem {
  const [key, index, ...rest] = issue.path;
  const table = typeof key === "string" && key in TABLES ? TABLES[key as keyof Dataset].table : undefined;
  if (table === undefined) return { where: "移行データ", reason: "形が違う" };
  if (typeof index !== "number") return { where: table, reason: "形が違う" };
  const where = `${table} の ${index + 1} 件目`;
  return rest.length === 0 ? { where, reason: "形が違う" } : { where, reason: `${rest.map(String).join(".")} の形が違う` };
}

function checkValues(d: Dataset): Problem[] {
  const problems: Problem[] = [];
  const add = (table: string, row: number | string, reason: string) => problems.push({ where: `${table} の ${row}`, reason });

  // 旧番号の重複
  for (const key of ["users", "tags", "izakayas", "plans", "planItems", "favorites"] as const) {
    const seen = new Set<number>();
    for (const row of d[key]) {
      if (seen.has(row.id)) add(TABLES[key].table, row.id, "番号の重複");
      seen.add(row.id);
    }
  }

  // 必須の値
  for (const s of d.izakayas) if (s.name.trim() === "") add("izakayas", s.id, "店名が空");
  const subs = new Set<string>();
  for (const u of d.users) {
    if (u.googleSub === null || u.googleSub.trim() === "") {
      add("users", u.id, "Google アカウントの ID が無い");
    } else {
      if (subs.has(u.googleSub)) add("users", u.id, "Google アカウントの ID の重複");
      subs.add(u.googleSub);
    }
  }

  // 親の無い行と組の重複
  const users = new Set(d.users.map((u) => u.id));
  const tags = new Set(d.tags.map((t) => t.id));
  const shops = new Set(d.izakayas.map((s) => s.id));
  const plans = new Set(d.plans.map((p) => p.id));

  const pairs = new Set<string>();
  for (const t of d.izakayaTags) {
    const row = `店 ${t.izakayaId}・タグ ${t.tagId}`;
    if (!shops.has(t.izakayaId)) add("izakaya_tags", row, "店が無い");
    if (!tags.has(t.tagId)) add("izakaya_tags", row, "タグが無い");
    if (pairs.has(row)) add("izakaya_tags", row, "組の重複");
    pairs.add(row);
  }
  for (const p of d.plans) if (!users.has(p.userId)) add("plans", p.id, "ユーザーが無い");
  for (const i of d.planItems) {
    if (!plans.has(i.planId)) add("plan_items", i.id, "旅程表が無い");
    if (!shops.has(i.izakayaId)) add("plan_items", i.id, "店が無い");
  }
  const favorites = new Set<string>();
  for (const f of d.favorites) {
    if (!users.has(f.userId)) add("favorites", f.id, "ユーザーが無い");
    if (!shops.has(f.izakayaId)) add("favorites", f.id, "店が無い");
    const pair = `${f.userId}:${f.izakayaId}`;
    if (favorites.has(pair)) add("favorites", f.id, "同じユーザーと店の組の重複");
    favorites.add(pair);
  }
  return problems;
}

function checkReport(d: Dataset, r: DatasetReport): Problem[] {
  const problems: Problem[] = [];
  for (const key of Object.keys(TABLES) as (keyof Dataset)[]) {
    if (r.output[key] !== d[key].length) {
      problems.push({ where: "dataset-report", reason: `${TABLES[key].label}の件数が移行データと違う` });
    }
  }
  for (const key of ["users", "tags", "izakayas", "plans", "planItems", "favorites"] as const) {
    const maxId = Math.max(0, ...d[key].map((row) => row.id));
    if (r.nextIds[key] <= maxId) {
      problems.push({ where: "dataset-report", reason: `${TABLES[key].label}の新しい番号の振り始めが、旧番号の最大値以下` });
    }
  }
  return problems;
}

// ---- 店の確認のテーブル ----

export type PlacesValidateResult = { ok: true; sheet: PlacesSheet } | { ok: false; problems: Problem[] };

/**
 * Excel のエラーの値（レビューの軽微）。式として読まれた欄を Excel がこの値に変えて保存することがある。欄がちょうどこの値なら、
 * 元の文が失われた見込みが高いので、取り込まずに止める（値は出さない）
 */
const EXCEL_ERROR_VALUES: ReadonlySet<string> = new Set(["#NAME?", "#VALUE!", "#REF!", "#DIV/0!", "#N/A", "#NUM!", "#NULL!", "#SPILL!", "#CALC!"]);

function isExcelError(text: string): boolean {
  return EXCEL_ERROR_VALUES.has(text.trim());
}

const excelErrorReason = (column: "タグ" | "紹介文") => `${column}が Excel のエラーの値（Excel が値を変えた可能性）`;

/** Google の place_id に使われる文字（英数字・_・-） */
const PLACE_ID = /^[A-Za-z0-9_-]{1,512}$/;
const TABLE_LABEL = "店の確認のテーブル";

/**
 * 店の確認のテーブルを確かめ、取り込みに渡す形にする。
 * datasetShopIds は --data と一緒のときの移行データの店の番号（--places だけのときは null。番号が DB にあるかは SQL の検査で確かめる）。
 */
export function validatePlacesTable(table: PlacesTable, datasetShopIds: ReadonlySet<number> | null): PlacesValidateResult {
  const missing = PLACES_IMPORT_COLUMNS.filter((c) => !table.header.includes(c));
  if (missing.length > 0) {
    return { ok: false, problems: missing.map((c) => ({ where: TABLE_LABEL, reason: `見出しに「${c}」が無い` })) };
  }

  const problems: Problem[] = [];
  const sheet: PlacesSheet = { shops: [], newShops: [] };
  const lineOfId = new Map<number, number>();
  const ownerOfPlaceId = new Map<string, string>();
  const label = (line: number, id?: number) => (id === undefined ? `${line} 行目` : `${line} 行目（番号 ${id}）`);

  for (const { line, cells } of table.rows) {
    const cell = (c: string) => (cells[c] ?? "").trim();
    const number = cell("番号");
    const placeIdText = cell("place_id");
    const hiddenText = cell("非表示");
    const name = cell("店名");
    const description = cell("紹介文");
    const tagsText = cell("タグ");
    const isNew = number === "";
    // 取り込みが読む欄も、店のリンクも空の新しい店の行は、メモだけの行とみなして読み飛ばす
    if (isNew && [placeIdText, hiddenText, name, description, tagsText, cell("店のリンク")].every((v) => v === "")) continue;

    let id: number | undefined;
    if (!isNew) {
      if (!/^\d+$/.test(number) || !Number.isSafeInteger(Number(number)) || Number(number) <= 0) {
        problems.push({ where: `${TABLE_LABEL}の ${label(line)}`, reason: "番号の形が違う" });
        continue;
      }
      id = Number(number);
    }
    const where = `${TABLE_LABEL}の ${label(line, id)}`;
    const add = (reason: string) => problems.push({ where, reason });
    let rowOk = true;
    const fail = (reason: string) => {
      add(reason);
      rowOk = false;
    };

    if (id !== undefined) {
      const first = lineOfId.get(id);
      if (first !== undefined) fail(`番号の重複（${first} 行目と同じ）`);
      else lineOfId.set(id, line);
      if (datasetShopIds !== null && !datasetShopIds.has(id)) fail("番号が移行データに無い");
    }

    if (hiddenText !== "" && hiddenText !== "1") fail("非表示は 1 か空");

    const isNone = placeIdText === PLACE_ID_NONE;
    if (placeIdText !== "" && !isNone) {
      if (!PLACE_ID.test(placeIdText)) {
        fail("place_id の形が違う");
      } else {
        const owner = ownerOfPlaceId.get(placeIdText);
        if (owner !== undefined) fail(`place_id の重複（${owner}と同じ）`);
        else ownerOfPlaceId.set(placeIdText, label(line, id));
      }
    }

    if (id !== undefined) {
      // 旧番号の行のタグと紹介文（F12）。空は「変えない」なので、項目を付けない（F2 の形のまま）
      const oldTags = readOldShopTags(tagsText);
      if (isExcelError(tagsText)) fail(excelErrorReason("タグ"));
      else if (oldTags.kind === "error") fail(oldTags.reason);
      // 紹介文は trim() ではなく、SQL の側と同じ決まりでそろえて読む（research.md R-02）。そろえて空なら「変えない」、「なし」は消す（S-01）。
      // ただし JS の trim() で消える空白（NBSP など）だけの欄も「変えない」（契約の「空白だけは変えない」。レビューの軽微）
      const rawDescription = cells["紹介文"] ?? "";
      if (rawDescription.includes("\u0000")) fail("紹介文に使えない文字がある");
      if (isExcelError(rawDescription)) fail(excelErrorReason("紹介文"));
      const oldDescription = rawDescription.trim() === "" ? "" : normalizeDescription(rawDescription);
      if (rowOk) {
        sheet.shops.push({
          id,
          line,
          decided: placeIdText !== "",
          placeId: placeIdText === "" || isNone ? null : placeIdText,
          hidden: hiddenText === "1",
          ...(oldTags.kind === "set" ? { tags: { kind: "set" as const, names: oldTags.names } } : {}),
          ...(oldDescription === ""
            ? {}
            : { description: { kind: "set" as const, value: oldDescription === CELL_NONE ? null : oldDescription } }),
        });
      }
      continue;
    }

    // 新しい店の行
    for (const [column, value] of [["店名", name], ["紹介文", description], ["タグ", tagsText]] as const) {
      if (value.includes("\u0000")) fail(`${column}に使えない文字がある`);
    }
    if (isExcelError(description)) fail(excelErrorReason("紹介文"));
    if (name === "") fail("新しい店の店名が無い");
    if (placeIdText === "") fail("新しい店の place_id が無い（pnpm migrate:places で探すか、place_id を書く）");
    else if (isNone) fail("新しい店の place_id に「なし」は書けない（載せないなら行を消す）");
    if (rowOk) {
      const tags = [...new Set(tagsText.split("、").map((t) => t.trim()).filter((t) => t !== ""))];
      sheet.newShops.push({
        line,
        placeId: placeIdText,
        name,
        description: description === "" ? null : description,
        hidden: hiddenText === "1",
        tags,
      });
    }
  }

  if (sheet.shops.length === 0 && sheet.newShops.length === 0 && problems.length === 0) {
    problems.push({ where: TABLE_LABEL, reason: "行が無い" });
  }
  return problems.length === 0 ? { ok: true, sheet } : { ok: false, problems };
}

/**
 * 旧番号の行のタグの欄を読む（F12 の research.md R-01）。空は keep、「なし」は名前の無い set、書いた欄は「、」で割って前後の空白を除き、
 * 空と重なりを捨てた set。「なし」と名前を混ぜた欄・名前の残らない欄（区切りだけ）・NUL を含む欄は止める
 */
function readOldShopTags(text: string): { kind: "keep" } | { kind: "set"; names: string[] } | { kind: "error"; reason: string } {
  if (text === "") return { kind: "keep" };
  if (text.includes("\u0000")) return { kind: "error", reason: "タグに使えない文字がある" };
  const names = [...new Set(text.split("、").map((t) => t.trim()).filter((t) => t !== ""))];
  if (names.length === 0) return { kind: "error", reason: "タグの欄に名前が無い（外すなら「なし」）" };
  if (names.includes(CELL_NONE)) {
    return names.length === 1 ? { kind: "set", names: [] } : { kind: "error", reason: "タグの欄で「なし」と名前を混ぜている" };
  }
  return { kind: "set", names };
}

/** 画面に出す番号の数の上限 */
const ID_LIMIT = 20;

/**
 * --data と一緒のとき、移行データの店の行がすべてテーブルにあるかを確かめる（レビューの MEDIUM-1）。
 * 移行データの店を載せないときも、行は消さずに非表示に 1 を書く（行を消すと、取り込みは「テーブルに無くなった店」として
 * 非表示にするか、表示中なら止まる）。番号の形が違う行は数えない（validatePlacesTable が止める）。
 */
export function checkDatasetShopsInTable(table: PlacesTable, datasetShopIds: ReadonlySet<number>): Problem[] {
  const inTable = new Set<number>();
  for (const { cells } of table.rows) {
    const number = (cells["番号"] ?? "").trim();
    if (/^\d+$/.test(number) && Number.isSafeInteger(Number(number))) inTable.add(Number(number));
  }
  const missing = [...datasetShopIds].filter((id) => !inTable.has(id)).sort((a, b) => a - b);
  if (missing.length === 0) return [];
  const shown = missing.slice(0, ID_LIMIT).join(", ");
  const rest = missing.length > ID_LIMIT ? ` ほか ${missing.length - ID_LIMIT} 件` : "";
  return [
    {
      where: TABLE_LABEL,
      reason: `移行データの店の行が無い（番号 ${shown}${rest}）。pnpm migrate:places を流し直すと行が戻る。載せないときも、行は消さずに非表示に 1 を書く`,
    },
  ];
}

// ---- タグを足すファイル（.migration/tags.csv。F12） ----

export type TagsValidateResult = { ok: true; tagsToAdd: NonNullable<PlacesSheet["tagsToAdd"]> } | { ok: false; problems: Problem[] };

const TAGS_LABEL = "tags.csv";

/** 名前に使えない文字（店のテーブルのタグの区切り、おぢの題材の文書の区切りとテーブルの列の区切り。F12 の research.md R-10） */
const TAG_NAME_BANNED: readonly { char: string; reason: string }[] = [
  { char: "、", reason: "名前に「、」がある（店のテーブルのタグの区切り）" },
  { char: "・", reason: "名前に「・」がある（おぢの題材の文書の区切り）" },
  { char: "|", reason: "名前に「|」がある（おぢの題材の文書のテーブルの区切り）" },
];

/**
 * tags.csv の名前を確かめ、足すタグ（前後の空白を除いた名前そのもの。NFKC にしない）をファイルの順に返す（F12 の data-model.md の 1.2、
 * research.md R-10、S-06）。datasetTagNames は --data と一緒のときの移行データのタグの名前（表記だけ違う名前を止める。research.md R-07）。
 * 使えない文字と「なし」は、NFKC でそろえた形でも確かめる（半角の ､・･、全角の ｜ も止まる）。
 */
export function validateTagsFile(rows: readonly TagsFileRow[], datasetTagNames: readonly string[] | null): TagsValidateResult {
  const problems: Problem[] = [];
  const tagsToAdd: { line: number; name: string }[] = [];
  const firstLine = new Map<string, number>();
  for (const row of rows) {
    const name = row.name.trim();
    const add = (reason: string) => problems.push({ where: `${TAGS_LABEL} の ${row.line} 行目`, reason });
    const reason = tagNameProblem(name);
    if (reason !== null) {
      add(reason);
      continue;
    }
    const key = normalizeName(name);
    const first = firstLine.get(key);
    if (first !== undefined) {
      add(`同じ名前が2つある（${first} 行目と同じ）`);
      continue;
    }
    firstLine.set(key, row.line);
    tagsToAdd.push({ line: row.line, name });
  }
  if (datasetTagNames !== null) problems.push(...tagSpellingProblems(tagsToAdd, datasetTagNames, "移行データ"));
  problems.sort((a, b) => lineOf(a) - lineOf(b));
  return problems.length === 0 ? { ok: true, tagsToAdd } : { ok: false, problems };
}

/** 1つの名前の決まり（外れていれば理由） */
function tagNameProblem(name: string): string | null {
  if (name === "") return "名前が空";
  if (countGraphemes(name) > TAG_NAME_MAX_GRAPHEMES) return `名前が長すぎる（${TAG_NAME_MAX_GRAPHEMES} 文字まで）`;
  if (/\p{Cc}/u.test(name)) return "名前に改行・タブなどの制御文字がある";
  const folded = name.normalize("NFKC");
  for (const { char, reason } of TAG_NAME_BANNED) if (name.includes(char) || folded.includes(char)) return reason;
  if (name === CELL_NONE || folded.trim() === CELL_NONE) return "名前が「なし」（タグの欄の印）";
  return null;
}

/**
 * tags.csv の名前のうち、ほかのタグ（DB か移行データ）と表記だけ違う名前（normalizeName で同じで、名前が違う。F12 の research.md R-07）。
 * DB とは、書く先の確かめの後・当てる前の読むだけの問い合わせの結果と比べる（SQL では NFKC ができないため）。
 */
export function tagSpellingProblems(
  tagsToAdd: readonly { line: number; name: string }[],
  existingNames: readonly string[],
  source: "DB" | "移行データ",
): Problem[] {
  const reason =
    source === "DB"
      ? "DB のタグと表記だけ違う（同じタグなら DB の表記に合わせる）"
      : "移行データのタグと表記だけ違う（同じタグなら移行データの表記に合わせる）";
  const byKey = new Map<string, Set<string>>();
  for (const name of existingNames) {
    const key = normalizeName(name);
    byKey.set(key, (byKey.get(key) ?? new Set()).add(name));
  }
  return tagsToAdd
    .filter((t) => {
      const same = byKey.get(normalizeName(t.name));
      return same !== undefined && !same.has(t.name);
    })
    .map((t) => ({ where: `${TAGS_LABEL} の ${t.line} 行目`, reason }));
}

function lineOf(problem: Problem): number {
  const m = / (\d+) 行目/.exec(problem.where);
  return m ? Number(m[1]) : 0;
}

function dedupe(problems: Problem[]): Problem[] {
  const seen = new Set<string>();
  return problems.filter((p) => {
    const key = `${p.where}\u0000${p.reason}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
