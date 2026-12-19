// place_id の付与の道具の中身（specs/002-data-migration の contracts/izakaya-places-table.md、research.md S-05）。
// CLI（scripts/migrate/places.ts）は、ここに画面・秘密の入力・fetch を渡すだけ。テストはそれらを差し替える。
//
//   pnpm migrate:places
//
// - 入力: .migration/dataset.json の店（旧番号・店名・旧 URL の CID）と、.migration/izakaya-places.csv（あれば。Nao が直したもの）。
//   移行データが無いとき（公開の後に消した後）は、テーブルの新しい店の行だけを探し、旧番号の行はそのまま書き戻す。
// - place_id が書いてある行・「なし」の行は探さない（FR-027）。Nao の書いたところは残す。前のファイルは .bak に残す。
// - サーバー用の Places API キーを画面で聞く（表示しない・保存しない。環境変数 PLACES_SERVER_KEY があればそれ）。探す店が無ければ聞かない。
// - 画面には件数だけを出す。店名・place_id・Google が返した値・リンクの転送先は出さない（FR-026、SC-006）。
// - 終了コード: 0（全部の行を振り分けた。要確認があっても 0）、1（入力が読めない・キーが拒まれた・テーブルを書けない）、2（使い方の誤り）。
// - F12（specs/012-place-sheet-tags の contracts/places-table.md の 3、research.md R-08、S-04・S-07）: 移行データがあるとき、旧番号の行の
//   「タグ」と「紹介文」に今の値を、列ごとに、その列の旧番号の行の欄がすべて空のときの1回だけ写す。写した後はテーブルがその列の正。
//   移行データから読むのは、店の紹介文とタグ（番号・名前・表示順）と店とタグの組だけ（ユーザー・旅程表・お気に入りは読まない）。

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { z } from "zod";

import { matchAll, type MatchTarget, type Outcome } from "./places-match.ts";
import {
  CANDIDATE_COLUMNS,
  CANDIDATE_LINK_COLUMNS,
  CELL_NONE,
  PLACES_COLUMNS,
  REVIEW_REASONS,
  candidateLink,
  matchText,
  normalizeDescription,
  oldShopLink,
} from "./places-sheet.ts";
import {
  PLACES_TABLE_PATH,
  PlacesTableError,
  checkPlacesTableWritable,
  emptyPlacesTable,
  readPlacesTable,
  writePlacesTable,
  type FileOps,
  type PlacesTable,
} from "./places-table.ts";

export type PlacesDeps = {
  /** リポジトリの根（.migration/ のある場所） */
  cwd: string;
  env: NodeJS.ProcessEnv;
  /** 画面に1行出す */
  print: (line: string) => void;
  /** 問いを出して、表示せずに1行を読む */
  askSecret: (question: string) => Promise<string>;
  /** Google への問い合わせ（テストで差し替える） */
  fetch?: typeof fetch;
  /** テーブルを書けるかの確かめ（テストで差し替える） */
  fileOps?: FileOps;
};

export const PLACES_USAGE = "使い方: pnpm migrate:places（引数は付けない。.migration/dataset.json と .migration/izakaya-places.csv を使う）";

const DATASET_PATH = ".migration/dataset.json";

/** 道具が読む移行データの部分（店の旧番号・店名・旧 URL の CID・紹介文と、タグ〈番号・名前・表示順〉と店とタグの組だけ。F12 で紹介文・タグ・組を足した） */
const datasetShopsSchema = z.object({
  izakayas: z.array(
    z.object({ id: z.number().int().positive(), name: z.string(), cid: z.string().nullable(), description: z.string().nullable() }),
  ),
  tags: z.array(z.object({ id: z.number().int().positive(), name: z.string(), sortOrder: z.number().int() })),
  izakayaTags: z.array(z.object({ izakayaId: z.number().int().positive(), tagId: z.number().int().positive() })),
});

type DatasetShops = z.infer<typeof datasetShopsSchema>;
type DatasetShop = DatasetShops["izakayas"][number];

export async function runPlaces(argv: readonly string[], deps: PlacesDeps): Promise<number> {
  const { print } = deps;
  try {
    parseArgs({ args: [...argv], allowPositionals: false, strict: true, options: {} });
  } catch {
    print(PLACES_USAGE);
    return 2;
  }
  try {
    return await run(deps);
  } catch {
    // ここまで来るのは予期しないエラーだけ。メッセージに値が入りうるので出さない
    print("予期しないエラーで止まりました（値を出さないため、詳しい内容は出していません。Claude に相談してください）");
    return 1;
  }
}

async function run(deps: PlacesDeps): Promise<number> {
  const { print, cwd } = deps;
  const tablePath = join(cwd, PLACES_TABLE_PATH);

  // 1. 入力
  const dataset = readDatasetShops(join(cwd, DATASET_PATH), print);
  if (dataset === "error") return 1;
  const shops = dataset === null ? null : dataset.izakayas;
  let existing: PlacesTable | null;
  try {
    existing = readPlacesTable(tablePath);
  } catch (error) {
    print(`== 店の確認のテーブル（${PLACES_TABLE_PATH}）を読めない: ${error instanceof PlacesTableError ? error.message : "不明な理由"}`);
    return 1;
  }
  if (shops === null && existing === null) {
    print(`移行データ（${DATASET_PATH}）も、店の確認のテーブル（${PLACES_TABLE_PATH}）も無い（先に pnpm migrate:local を流す。scripts/migrate/README.md）`);
    return 1;
  }
  if (shops === null) print("移行データが無いので、新しい店だけを探す");

  // 2. テーブルを書けるか（Excel で開いたままでないか）を、Google に問い合わせる前に確かめる
  try {
    checkPlacesTableWritable(tablePath, deps.fileOps);
  } catch (error) {
    print(error instanceof PlacesTableError ? error.message : "テーブルを書けない");
    return 1;
  }

  // 3. 移行データの店とテーブルの行を合わせる（Nao の並べた順と書いたところを残し、増えた店は後ろに足す）
  const table: PlacesTable = existing ?? emptyPlacesTable();
  const byId = new Map((shops ?? []).map((s) => [s.id, s] as const));
  const inTable = new Set<number>();
  for (const row of table.rows) {
    const shop = shopOf(row.cells["番号"], byId);
    if (!shop) continue;
    inTable.add(shop.id);
    row.cells["旧の店のリンク"] = shop.cid === null ? "" : oldShopLink(shop.cid);
    if ((row.cells["店名"] ?? "").trim() === "") row.cells["店名"] = shop.name;
  }
  let nextLine = Math.max(1, ...table.rows.map((r) => r.line)) + 1;
  for (const shop of [...byId.values()].sort((a, b) => a.id - b.id)) {
    if (inTable.has(shop.id)) continue;
    const cells: Record<string, string> = Object.fromEntries(table.header.map((h) => [h, ""]));
    for (const c of PLACES_COLUMNS) cells[c] = "";
    cells["番号"] = String(shop.id);
    cells["店名"] = shop.name;
    cells["旧の店のリンク"] = shop.cid === null ? "" : oldShopLink(shop.cid);
    table.rows.push({ line: nextLine++, cells });
  }
  print(
    `== 入力: 移行データの店 ${shops === null ? "なし" : shops.length}・テーブルの行 ${existing === null ? "なし（新しく作る）" : existing.rows.length}`,
  );

  // 3.5（F12）. 旧番号の行のタグと紹介文に、移行データの値を写す（列ごとに、欄がすべて空のときだけ。移行データが無ければ写さない）
  if (dataset !== null) {
    for (const line of copyTagsAndDescriptions(table, dataset, byId)) print(line);
  }

  // 4. 探す行を決める（place_id が書いてある・「なし」の行は探さない）
  const targets: MatchTarget[] = [];
  for (const [index, row] of table.rows.entries()) {
    const c = row.cells;
    if ((c["place_id"] ?? "").trim() !== "") continue;
    const number = (c["番号"] ?? "").trim();
    if (number !== "") {
      const shop = shopOf(number, byId);
      if (shop) targets.push({ key: index, name: shop.name, source: { cid: shop.cid } });
      continue;
    }
    const name = (c["店名"] ?? "").trim();
    const link = (c["店のリンク"] ?? "").trim();
    if (name !== "" && link !== "") targets.push({ key: index, name, source: { link } });
  }
  const skipped = table.rows.length - targets.length;

  // 5. Google で探す（1件ずつ順に）
  let outcomes = new Map<number, Outcome>();
  let calls = 0;
  let quotaHit = false;
  if (targets.length > 0) {
    let apiKey: string;
    try {
      apiKey = deps.env.PLACES_SERVER_KEY || (await deps.askSecret("Places API のサーバー用キーを貼り付けて Enter（表示されません）: ")).trim();
    } catch {
      print("キーを読めなかった。PowerShell などの端末から流すか、環境変数 PLACES_SERVER_KEY で渡す");
      return 1;
    }
    if (apiKey === "") {
      print("キーが空なので止めました");
      return 1;
    }
    print(`== Google で探す: ${targets.length} 店（1件ずつ順に問い合わせる）`);
    const result = await matchAll(targets, { apiKey, fetch: deps.fetch });
    if (result.kind === "denied") {
      print("== キーが拒まれた（Google が 401 か 403 を返した）。テーブルは書き出していない");
      print("   すること: Google Cloud のコンソールで、キーの API の制限と課金を確かめる（Places API (New) を許しているか、課金が有効か）");
      return 1;
    }
    ({ outcomes, calls, quotaHit } = result);
  }

  // 6. 結果をテーブルに書く（place_id と候補とリンクだけ。Google の店名・住所・座標は書かない）
  for (const target of targets) {
    const outcome = outcomes.get(target.key);
    if (!outcome) continue;
    const cells = table.rows[target.key]!.cells;
    cells["照合"] = matchText(outcome);
    cells["place_id"] = outcome.kind === "confirmed" ? outcome.placeId : "";
    const candidates = outcome.kind === "review" ? outcome.candidates : [];
    for (const [i, column] of CANDIDATE_COLUMNS.entries()) {
      const id = candidates[i];
      cells[column] = id ?? "";
      cells[CANDIDATE_LINK_COLUMNS[i]!] = id === undefined ? "" : candidateLink(target.name, id);
    }
  }

  // 7. 書き出す
  const hadTable = existsSync(tablePath);
  try {
    writePlacesTable(tablePath, table, deps.fileOps);
  } catch (error) {
    print(error instanceof PlacesTableError ? error.message : "テーブルを書けない");
    return 1;
  }

  // 8. 件数だけを出す
  const values = [...outcomes.values()];
  print(`== 振り分け（Google への問い合わせ ${calls} 件）`);
  print(`   確定 ${values.filter((o) => o.kind === "confirmed").length}`);
  for (const reason of REVIEW_REASONS) {
    const n = values.filter((o) => o.kind === "review" && o.reason === reason).length;
    if (n > 0) print(`   要確認: ${reason} ${n}`);
  }
  print(`   探さなかった行 ${skipped}（place_id か「なし」が書いてある行、探す手がかりの無い行）`);
  if (quotaHit) {
    print("   Google の上限に当たったので、残りの店は問い合わせずに「要確認: 取得の失敗」にした。時間をおいてもう一度動かすと、続きから探す");
  }
  print(`== 書き出した: ${PLACES_TABLE_PATH}${hadTable ? `（前のファイルは ${PLACES_TABLE_PATH}.bak）` : ""}`);
  return 0;
}

/**
 * 旧番号の行（移行データにある番号）の「タグ」と「紹介文」に、移行データの値を写す（F12 の research.md R-08、S-07）。
 * - 列ごとに決める: その列の旧番号の行の欄（「なし」を含む）がすべて空なら写す。1つでも書いてあれば、その列はどの行も変えない。
 * - タグ: その店のタグの名前を、表示順（表示順、同じなら番号）に「、」で区切る。欄に書けない名前（copyableTagName）のタグか、同じ名前の
 *   タグが2つ以上あるタグが付いた店は、写さずに空のまま（欄に書けない・取り込みで止まるため。数を出す）。
 * - 紹介文: そろえた値（normalizeDescription）。空なら空のまま。ちょうど「なし」なら写さない（消す印と取り違えないため。数を出す）。
 * 画面に出す行（数と列の名前だけ）を返す。
 */
function copyTagsAndDescriptions(table: PlacesTable, dataset: DatasetShops, byId: ReadonlyMap<number, DatasetShop>): string[] {
  const oldRows = table.rows.filter((row) => shopOf(row.cells["番号"], byId) !== undefined);
  const written = (column: "タグ" | "紹介文") => oldRows.some((row) => (row.cells[column] ?? "").trim() !== "");
  const copyTags = !written("タグ");
  const copyDescriptions = !written("紹介文");

  const nameCount = new Map<string, number>();
  for (const t of dataset.tags) nameCount.set(t.name, (nameCount.get(t.name) ?? 0) + 1);
  const tagById = new Map(dataset.tags.map((t) => [t.id, t] as const));
  const counts = { tags: 0, tagsSkipped: 0, descriptions: 0, descriptionsSkipped: 0 };
  for (const row of oldRows) {
    const shop = shopOf(row.cells["番号"], byId)!;
    if (copyTags) {
      const tags = dataset.izakayaTags
        .filter((pair) => pair.izakayaId === shop.id)
        .map((pair) => tagById.get(pair.tagId))
        .filter((t) => t !== undefined)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
      if (tags.some((t) => !copyableTagName(t.name) || (nameCount.get(t.name) ?? 0) > 1)) {
        counts.tagsSkipped++;
      } else if (tags.length > 0) {
        row.cells["タグ"] = tags.map((t) => t.name).join("、");
        counts.tags++;
      }
    }
    if (copyDescriptions) {
      const description = normalizeDescription(shop.description ?? "");
      if (description === CELL_NONE) {
        counts.descriptionsSkipped++;
      } else if (description !== "") {
        row.cells["紹介文"] = description;
        counts.descriptions++;
      }
    }
  }
  const lines = [
    `== 写した欄（移行データから）: タグ ${counts.tags}・紹介文 ${counts.descriptions}（写さなかった店: タグ ${counts.tagsSkipped}・紹介文 ${counts.descriptionsSkipped}）`,
  ];
  const kept = [...(copyTags ? [] : ["タグ（書いてある欄がある）"]), ...(copyDescriptions ? [] : ["紹介文（書いてある欄がある）"])];
  if (kept.length > 0) lines.push(`   写さなかった列: ${kept.join("・")}`);
  return lines;
}

/**
 * タグの名前を、そのまま店のテーブルのタグの欄に書けるか。「、」がある（区切り）、ちょうど「なし」（全部外す印）、前後に空白がある
 * （取り込みが除くので名前が合わない）、空白を除くと空（読み飛ばされる）の名前は書けない（レビューの軽微）
 */
function copyableTagName(name: string): boolean {
  const trimmed = name.trim();
  return !name.includes("、") && name !== CELL_NONE && trimmed === name && trimmed !== "";
}

/** 移行データの店（とタグ・組）を読む。無ければ null、読めない・形が違えば "error"（値は出さない） */
function readDatasetShops(path: string, print: (line: string) => void): DatasetShops | null | "error" {
  if (!existsSync(path)) return null;
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    print(`移行データ（${DATASET_PATH}）を JSON として読めない`);
    return "error";
  }
  const parsed = datasetShopsSchema.safeParse(json);
  if (!parsed.success) {
    print(`移行データ（${DATASET_PATH}）の店の形が違う（pnpm migrate:local で作り直す）`);
    return "error";
  }
  return parsed.data;
}

function shopOf(number: string | undefined, byId: ReadonlyMap<number, DatasetShop>): DatasetShop | undefined {
  const text = (number ?? "").trim();
  return /^\d+$/.test(text) ? byId.get(Number(text)) : undefined;
}
