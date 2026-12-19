// place_id の付与の道具の入口（scripts/migrate/lib/places-main.ts。CLI は scripts/migrate/places.ts）のテスト
// （specs/002-data-migration の contracts/izakaya-places-table.md の「呼び方」と「道具の振る舞い」、spec の US2・FR-024〜FR-027・FR-050）。
// 画面の出力・秘密の入力・Google への通信を差し替える。値はすべて合成のもの。
// F12（specs/012-place-sheet-tags の contracts/places-table.md の 3、research.md R-08、S-04・S-07）の旧番号の行のタグ・紹介文の写しも確かめる。

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { SYNTHETIC_DATASET } from "../../seed/synthetic.ts";
import type { Dataset } from "../lib/dataset-types.ts";
import { runPlaces, type PlacesDeps } from "../lib/places-main.ts";
import { PLACES_COLUMNS } from "../lib/places-sheet.ts";
import { formatPlacesTable, parsePlacesTable, type FileOps, type PlacesTable } from "../lib/places-table.ts";

const TABLE = ".migration/izakaya-places.csv";

/** 合成の移行データに、合成の CID を付けたもの（店 7 だけ CID が無い） */
function dataset(): Dataset {
  const d = structuredClone(SYNTHETIC_DATASET);
  for (const s of d.izakayas) s.cid = s.id === 7 ? null : `9000${s.id}`;
  return d;
}

const uri = (cid: string) => `https://maps.google.com/?cid=${cid}&g_mp=synthetic`;
const EXTRA = { displayName: { text: "グーグルの店名" }, formattedAddress: "大阪市西成区架空1-2-3", location: { latitude: 34.6461, longitude: 135.4987 } };

/** 店名ごとの Google の候補（無い店名は候補なし） */
const GOOGLE: Record<string, { id: string; googleMapsUri?: string }[]> = {
  "架空酒場 いろは": [{ id: "synthetic-place-0001", googleMapsUri: uri("90001") }],
  "架空酒場 にほへ": [{ id: "synthetic-place-0002", googleMapsUri: uri("90002") }],
  "架空酒場 とちり": [{ id: "synthetic-place-0099", googleMapsUri: uri("12121") }],
  "架空酒場 ぬるを": [
    { id: "synthetic-place-0005", googleMapsUri: uri("90005") },
    { id: "synthetic-place-0055", googleMapsUri: uri("90005") },
  ],
  "架空酒場 たれそ": [{ id: "synthetic-place-0007", googleMapsUri: uri("90007") }],
  "架空酒場 つねな": [{ id: "synthetic-place-0008", googleMapsUri: uri("90008") }],
  "架空酒場 新店": [{ id: "synthetic-place-0100", googleMapsUri: uri("100100") }],
};

type Options = {
  env?: NodeJS.ProcessEnv;
  secrets?: string[];
  /** 何件目の Text Search で何を返すか（既定は GOOGLE のとおり） */
  status?: (n: number) => number | undefined;
  fileOps?: FileOps;
};

function fake(options: Options = {}) {
  const out: string[] = [];
  const secretQuestions: string[] = [];
  const searched: string[] = [];
  const linkCalls: string[] = [];
  const secrets = [...(options.secrets ?? ["SYNTHETIC-KEY"])];
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url === "https://places.googleapis.com/v1/places:searchText") {
      const body = JSON.parse(String(init?.body)) as { textQuery: string; locationRestriction?: unknown };
      searched.push(body.textQuery);
      const status = options.status?.(searched.length);
      if (status !== undefined) return new Response("{}", { status });
      // 寄せる指定の2回目も同じ答え
      const list = GOOGLE[body.textQuery] ?? [];
      return new Response(JSON.stringify(list.length > 0 ? { places: list.map((p) => ({ ...p, ...EXTRA })) } : {}), { status: 200 });
    }
    linkCalls.push(url);
    if (url === "https://maps.app.goo.gl/SyntheticNew") {
      return new Response(null, {
        status: 302,
        headers: { Location: "https://www.google.com/maps/place/%E6%9E%B6%E7%A9%BA/@34.6461,135.4987,17z/data=!4m6!3m5!1s0x6000e0b2:0x18704" },
      });
    }
    throw new TypeError("fetch failed");
  }) as typeof fetch;
  const deps: PlacesDeps = {
    cwd,
    env: options.env ?? { PATH: "/bin" },
    print: (line) => out.push(line),
    askSecret: async (question) => {
      secretQuestions.push(question);
      return secrets.shift() ?? "";
    },
    fetch: fetchFn,
    fileOps: options.fileOps,
  };
  return { deps, out, secretQuestions, searched, linkCalls, text: () => [...out, ...secretQuestions].join("\n") };
}

let cwd: string;
beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), "places-test-"));
  mkdirSync(join(cwd, ".migration"));
});
afterEach(() => {
  rmSync(cwd, { recursive: true, force: true });
});

const writeDataset = (d: unknown = dataset()) => writeFileSync(join(cwd, ".migration", "dataset.json"), JSON.stringify(d));
const readTable = (): PlacesTable => parsePlacesTable(readFileSync(join(cwd, TABLE)));
const writeTable = (table: PlacesTable) => writeFileSync(join(cwd, TABLE), formatPlacesTable(table));
const cellsOf = (table: PlacesTable, id: number) => table.rows.find((r) => r.cells["番号"] === String(id))!.cells;

/** 画面とファイルに出てはいけない値（Google の店名・住所・座標、転送先の URL、キー） */
const GOOGLE_VALUES = ["グーグルの店名", "大阪市西成区", "34.6461", "135.4987", "maps/place", "SYNTHETIC-KEY"];

describe("1回目（移行データの店を全部探す）", () => {
  it("キーを画面で聞き、店ごとに振り分けたテーブルを書き出す。画面には件数だけ", async () => {
    writeDataset();
    const f = fake();
    expect(await runPlaces([], f.deps)).toBe(0);

    expect(f.secretQuestions).toEqual(["Places API のサーバー用キーを貼り付けて Enter（表示されません）: "]);
    const table = readTable();
    expect(table.header).toEqual([...PLACES_COLUMNS]);
    expect(table.rows.map((r) => r.cells["番号"])).toEqual(["1", "2", "4", "5", "6", "7", "8"]);

    expect(cellsOf(table, 1)).toMatchObject({
      店名: "架空酒場 いろは",
      照合: "確定",
      place_id: "synthetic-place-0001",
      旧の店のリンク: "https://maps.google.com/?cid=90001",
      候補1: "",
      候補1のリンク: "",
      非表示: "",
    });
    expect(cellsOf(table, 4)).toMatchObject({
      照合: "要確認: CID が一致しない",
      place_id: "",
      候補1: "synthetic-place-0099",
      候補1のリンク: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent("架空酒場 とちり")}&query_place_id=synthetic-place-0099`,
      候補2: "",
    });
    expect(cellsOf(table, 5)).toMatchObject({ 照合: "要確認: 一致が複数", 候補1: "synthetic-place-0005", 候補2: "synthetic-place-0055" });
    expect(cellsOf(table, 6)).toMatchObject({ 照合: "要確認: 候補なし", 候補1: "" });
    expect(cellsOf(table, 7)).toMatchObject({ 照合: "要確認: CID が無い", 旧の店のリンク: "", 候補1: "synthetic-place-0007" });

    const screen = f.text();
    expect(screen).toContain("確定 3");
    expect(screen).toContain("要確認: CID が一致しない 1");
    expect(screen).toContain("要確認: 一致が複数 1");
    expect(screen).toContain("要確認: 候補なし 1");
    expect(screen).toContain("要確認: CID が無い 1");
    // 画面に店名と place_id を出さない
    expect(screen).not.toMatch(/架空酒場|synthetic-place-/);
    // 画面とテーブルに、Google の店名・住所・座標とキーが無い（FR-026・SC-006）
    const file = readFileSync(join(cwd, TABLE), "utf8");
    for (const v of GOOGLE_VALUES) {
      expect(screen).not.toContain(v);
      expect(file).not.toContain(v);
    }
    // 前のファイルが無ければ .bak は作らない
    expect(existsSync(join(cwd, `${TABLE}.bak`))).toBe(false);
  });

  it("環境変数 PLACES_SERVER_KEY があれば、聞かずにそれを使う", async () => {
    writeDataset();
    const f = fake({ env: { PATH: "/bin", PLACES_SERVER_KEY: "SYNTHETIC-KEY" } });
    expect(await runPlaces([], f.deps)).toBe(0);
    expect(f.secretQuestions).toEqual([]);
    expect(f.searched.length).toBeGreaterThan(0);
  });
});

describe("2回目（FR-027）", () => {
  it("確定の店と Nao の書いたところは探し直さず、そのまま残す。place_id が空の店だけを探し、前のファイルを .bak に残す", async () => {
    writeDataset();
    expect(await runPlaces([], fake().deps)).toBe(0);
    const first = readTable();

    // Nao がテーブルを直す（列の順を変え、メモと、Excel が崩した数字の欄を足す）
    const edited: PlacesTable = {
      header: ["メモ", "CID", ...first.header],
      rows: first.rows.map((r) => ({ line: r.line, cells: { メモ: "", CID: "", ...r.cells } })),
    };
    cellsOf(edited, 4)["place_id"] = "synthetic-place-0099"; // 要確認の店に、候補から写す
    cellsOf(edited, 5)["place_id"] = "なし"; // 付けないと決める
    cellsOf(edited, 8)["非表示"] = "1";
    cellsOf(edited, 8)["メモ"] = "閉店したらしい";
    cellsOf(edited, 6)["CID"] = "1.23457E+19";
    writeTable(edited);
    const before = readFileSync(join(cwd, TABLE));

    const f = fake();
    expect(await runPlaces([], f.deps)).toBe(0);
    // 探したのは place_id が空の店（6 と 7）だけ。6 は CID の欄（崩れた数字）ではなく移行データの CID で照合する
    expect([...new Set(f.searched)]).toEqual(["架空酒場 わかよ", "架空酒場 たれそ"]);
    const second = readTable();
    expect(second.header.slice(0, 2)).toEqual(["メモ", "CID"]);
    expect(cellsOf(second, 1)).toMatchObject({ 照合: "確定", place_id: "synthetic-place-0001" });
    expect(cellsOf(second, 4)).toMatchObject({ place_id: "synthetic-place-0099" });
    expect(cellsOf(second, 5)).toMatchObject({ place_id: "なし" });
    expect(cellsOf(second, 8)).toMatchObject({ 非表示: "1", メモ: "閉店したらしい" });
    expect(cellsOf(second, 6)).toMatchObject({ CID: "1.23457E+19", 照合: "要確認: 候補なし" });
    expect(readFileSync(join(cwd, `${TABLE}.bak`))).toEqual(before);
    expect(f.text()).toContain("探さなかった行 5");
  });

  it("探す店が無ければ、キーを聞かずにテーブルを書き直して終わる", async () => {
    writeDataset();
    expect(await runPlaces([], fake().deps)).toBe(0);
    const table = readTable();
    for (const r of table.rows) if (r.cells["place_id"] === "") r.cells["place_id"] = "なし";
    writeTable(table);
    const f = fake();
    expect(await runPlaces([], f.deps)).toBe(0);
    expect(f.secretQuestions).toEqual([]);
    expect(f.searched).toEqual([]);
    expect(readTable()).toEqual(table);
  });

  it("移行データに増えた店は、テーブルの後ろに足す（Nao の並べた順を変えない）", async () => {
    const d = dataset();
    const later = d.izakayas.shift()!;
    writeDataset(d);
    expect(await runPlaces([], fake().deps)).toBe(0);
    writeDataset(dataset());
    const f = fake();
    expect(await runPlaces([], f.deps)).toBe(0);
    const table = readTable();
    expect(table.rows.at(-1)!.cells["番号"]).toBe(String(later.id));
    expect(f.searched).toContain(later.name);
  });
});

describe("移行データが無いとき（公開の後）", () => {
  it("新しい店の行だけを探し、旧番号の行はそのまま書き戻す", async () => {
    const empty = Object.fromEntries(PLACES_COLUMNS.map((c) => [c, ""]));
    writeTable({
      header: [...PLACES_COLUMNS],
      rows: [
        { line: 2, cells: { ...empty, 番号: "1", 店名: "架空酒場 いろは", 照合: "確定", place_id: "synthetic-place-0001" } },
        { line: 3, cells: { ...empty, 番号: "6", 店名: "架空酒場 わかよ", 照合: "要確認: 候補なし" } },
        { line: 4, cells: { ...empty, 店名: "架空酒場 新店", 店のリンク: "https://maps.app.goo.gl/SyntheticNew", タグ: "立ち飲み" } },
        { line: 5, cells: { ...empty, 店名: "架空酒場 別の新店", place_id: "synthetic-place-0200" } },
        { line: 6, cells: { ...empty, 店名: "架空酒場 リンク待ち" } },
      ],
    });
    const f = fake();
    expect(await runPlaces([], f.deps)).toBe(0);
    expect(f.text()).toContain("移行データが無いので、新しい店だけを探す");
    expect(f.searched).toEqual(["架空酒場 新店"]);
    expect(f.linkCalls).toEqual(["https://maps.app.goo.gl/SyntheticNew"]);
    const table = readTable();
    expect(table.rows[0]!.cells).toMatchObject({ 番号: "1", 照合: "確定", place_id: "synthetic-place-0001" });
    expect(table.rows[1]!.cells).toMatchObject({ 番号: "6", 照合: "要確認: 候補なし", place_id: "" });
    expect(table.rows[2]!.cells).toMatchObject({ 番号: "", 照合: "確定", place_id: "synthetic-place-0100", タグ: "立ち飲み" });
    expect(table.rows[3]!.cells).toMatchObject({ place_id: "synthetic-place-0200", 照合: "" });
    // 転送先の URL（Google の店名や座標が入る）は、テーブルにも画面にも出さない
    const file = readFileSync(join(cwd, TABLE), "utf8");
    for (const v of GOOGLE_VALUES) {
      expect(file).not.toContain(v);
      expect(f.text()).not.toContain(v);
    }
  });

  it("移行データもテーブルも無ければ、何も書かずに 1", async () => {
    const f = fake();
    expect(await runPlaces([], f.deps)).toBe(1);
    expect(existsSync(join(cwd, TABLE))).toBe(false);
  });
});

describe("Google の失敗", () => {
  it("上限に当たったら、残りの店を「取得の失敗」にして全部を書き出し、0 で終わる（もう一度動かすと続きから）", async () => {
    writeDataset();
    const f = fake({ status: (n) => (n >= 3 ? 429 : undefined) });
    expect(await runPlaces([], f.deps)).toBe(0);
    const table = readTable();
    expect(table.rows).toHaveLength(7);
    expect(table.rows.filter((r) => r.cells["照合"] === "要確認: 取得の失敗").length).toBe(5);
    expect(f.text()).toContain("Google の上限に当たった");
  });

  it("キーが拒まれたら、何も書き出さずに 1。キーの API の制限と課金を確かめるよう出す", async () => {
    writeDataset();
    const f = fake({ status: () => 403 });
    expect(await runPlaces([], f.deps)).toBe(1);
    expect(existsSync(join(cwd, TABLE))).toBe(false);
    expect(f.text()).toContain("キーが拒まれた");
    expect(f.text()).toContain("API の制限と課金");
    expect(f.searched).toHaveLength(1);
  });
});

describe("止まるとき（終了コード 1・2）", () => {
  it("引数があれば使い方の誤りで 2", async () => {
    for (const argv of [["--force"], ["extra"]]) {
      const f = fake();
      expect(await runPlaces(argv, f.deps)).toBe(2);
      expect(f.text()).toContain("使い方: pnpm migrate:places");
    }
  });

  it("移行データを JSON として読めない・形が違うときは 1（値は出さない）", async () => {
    for (const content of ["{ not json", JSON.stringify({ izakayas: [{ id: "x", name: "架空酒場 いろは" }] })]) {
      writeFileSync(join(cwd, ".migration", "dataset.json"), content);
      const f = fake();
      expect(await runPlaces([], f.deps)).toBe(1);
      expect(f.text()).not.toContain("架空酒場");
      expect(f.searched).toEqual([]);
    }
  });

  it("テーブルが UTF-8 でなければ、「CSV UTF-8 で保存し直す」と出して 1", async () => {
    writeDataset();
    writeFileSync(join(cwd, TABLE), new Uint8Array([0x94, 0xd4, 0x8d, 0x86, 0x0d, 0x0a]));
    const f = fake();
    expect(await runPlaces([], f.deps)).toBe(1);
    expect(f.text()).toContain("CSV UTF-8 で保存し直す");
    expect(f.searched).toEqual([]);
  });

  it("テーブルが Excel で開いたままなら、Google に問い合わせる前に、何も変えずに止まる", async () => {
    writeDataset();
    writeTable({ header: [...PLACES_COLUMNS], rows: [] });
    const before = readFileSync(join(cwd, TABLE));
    const busy = Object.assign(new Error("EBUSY"), { code: "EBUSY" });
    const f = fake({
      fileOps: {
        checkWritable: () => {
          throw busy;
        },
      },
    });
    expect(await runPlaces([], f.deps)).toBe(1);
    expect(f.text()).toContain("Excel でテーブルを閉じてから、もう一度動かしてください");
    expect(f.searched).toEqual([]);
    expect(f.secretQuestions).toEqual([]);
    expect(readFileSync(join(cwd, TABLE))).toEqual(before);
    expect(existsSync(join(cwd, `${TABLE}.bak`))).toBe(false);
  });

  it("キーが空なら、問い合わせずに 1", async () => {
    writeDataset();
    const f = fake({ secrets: [""] });
    expect(await runPlaces([], f.deps)).toBe(1);
    expect(f.searched).toEqual([]);
  });
});

// ---- F12: 旧番号の行のタグ・紹介文の写し（列ごとに、欄がすべて空のときの最初の1回だけ。S-07） ----

describe("F12 US4: 移行データのタグと紹介文を旧番号の行に写す", () => {
  /** 合成のタグと紹介文が出てはいけない（画面） */
  const F12_VALUES = ["立ち飲み", "安い", "朝から", "カラオケ", "ホルモン", "合成の紹介文", "合成ユーザー", "example.invalid", "合成の旅程表"];

  /** 全部の店の place_id を決めたテーブル（探す店が無い。タグと紹介文は空） */
  function decidedTable(extra: Record<number, Record<string, string>> = {}): PlacesTable {
    const empty = Object.fromEntries(PLACES_COLUMNS.map((c) => [c, ""]));
    return {
      header: [...PLACES_COLUMNS],
      rows: dataset().izakayas.map((s, i) => ({
        line: i + 2,
        cells: { ...empty, 番号: String(s.id), 店名: s.name, place_id: `synthetic-place-${String(s.id).padStart(4, "0")}`, ...extra[s.id] },
      })),
    };
  }

  it("1回目: タグの列も紹介文の列も全部空なら、タグを表示順（表示順、同じなら番号）に「、」で、紹介文をそろえて写す。画面には数だけ", async () => {
    const d = dataset();
    d.tags.find((t) => t.id === 1)!.sortOrder = 9; // 立ち飲みを後ろへ
    d.tags.find((t) => t.id === 4)!.sortOrder = 3; // カラオケと朝からは同じ表示順（番号の順）
    d.izakayas.find((s) => s.id === 5)!.description = "\u3000合成の紹介文です。\r\n2行目 ";
    writeDataset(d);
    const f = fake();
    expect(await runPlaces([], f.deps)).toBe(0);
    const table = readTable();
    expect(cellsOf(table, 1)["タグ"]).toBe("安い、立ち飲み");
    expect(cellsOf(table, 4)["タグ"]).toBe("朝から、カラオケ、ホルモン");
    expect(cellsOf(table, 2)["タグ"]).toBe("安い");
    expect(cellsOf(table, 5)["タグ"]).toBe("");
    expect(cellsOf(table, 1)["紹介文"]).toBe(d.izakayas[0]!.description);
    expect(cellsOf(table, 5)["紹介文"]).toBe("合成の紹介文です。\n2行目");
    expect(cellsOf(table, 2)["紹介文"]).toBe("");
    const screen = f.text();
    expect(screen).toContain("== 写した欄（移行データから）: タグ 4・紹介文 6（写さなかった店: タグ 0・紹介文 0）");
    expect(screen).not.toContain("写さなかった列");
    for (const v of F12_VALUES) expect(screen).not.toContain(v);
    // 移行データのユーザー・旅程表の値は読まない（テーブルにも出ない）
    const file = readFileSync(join(cwd, TABLE), "utf8");
    for (const v of ["合成ユーザー", "example.invalid", "合成の旅程表", "合成の説明"]) expect(file).not.toContain(v);
  });

  it("タグの列に書いた欄か「なし」の欄が1つでもあれば、タグの列はどの行も変えない（空の欄も空のまま）。紹介文の列は別に決まる", async () => {
    writeDataset();
    for (const marker of ["立ち飲み", "なし"]) {
      writeTable(decidedTable({ 2: { タグ: marker } }));
      const f = fake();
      expect(await runPlaces([], f.deps)).toBe(0);
      const table = readTable();
      expect(cellsOf(table, 2)["タグ"]).toBe(marker);
      for (const id of [1, 4, 5, 6, 7, 8]) expect(cellsOf(table, id)["タグ"]).toBe("");
      expect(cellsOf(table, 1)["紹介文"]).toBe(dataset().izakayas[0]!.description);
      expect(f.text()).toContain("== 写した欄（移行データから）: タグ 0・紹介文 6（写さなかった店: タグ 0・紹介文 0）");
      expect(f.text()).toContain("   写さなかった列: タグ（書いてある欄がある）");
    }
  });

  it("紹介文の列に書いた欄があれば、紹介文の列だけ変えない。2回目は両方の列とも写さない（写した後はテーブルが正）", async () => {
    writeDataset();
    writeTable(decidedTable({ 4: { 紹介文: "合成の直した紹介文" } }));
    expect(await runPlaces([], fake().deps)).toBe(0);
    const first = readTable();
    expect(cellsOf(first, 4)["紹介文"]).toBe("合成の直した紹介文");
    expect(cellsOf(first, 1)["紹介文"]).toBe("");
    expect(cellsOf(first, 1)["タグ"]).toBe("立ち飲み、安い");

    // Nao が欄を1つ空にしても、写り直らない（空は「変えない」）
    cellsOf(first, 1)["タグ"] = "";
    writeTable(first);
    const f = fake();
    expect(await runPlaces([], f.deps)).toBe(0);
    expect(cellsOf(readTable(), 1)["タグ"]).toBe("");
    expect(f.text()).toContain("   写さなかった列: タグ（書いてある欄がある）・紹介文（書いてある欄がある）");
  });

  it("同じ回に移行データから足された旧番号の行は、判定に影響しない。写さない列では、その行の欄も空のまま", async () => {
    const d = dataset();
    const later = d.izakayas.splice(0, 1)[0]!;
    const table = decidedTable({ 2: { タグ: "安い" } });
    table.rows = table.rows.filter((r) => r.cells["番号"] !== String(later.id));
    writeDataset(dataset());
    writeTable(table);
    expect(await runPlaces([], fake().deps)).toBe(0);
    const after = readTable();
    expect(cellsOf(after, later.id)["タグ"]).toBe("");
    expect(cellsOf(after, later.id)["紹介文"]).toBe(later.description);
  });

  it("タグの名前に「、」がある店と、移行データで同じ名前のタグが2つ以上あるタグが付いた店は写さず、数だけを出す。紹介文がちょうど「なし」の店も", async () => {
    const d = dataset();
    d.tags.find((t) => t.id === 3)!.name = "朝、昼";
    d.tags.push({ id: 6, name: "立ち飲み", sortOrder: 6, createdAt: d.tags[0]!.createdAt, updatedAt: d.tags[0]!.updatedAt });
    d.izakayaTags.push({ izakayaId: 6, tagId: 6 });
    d.izakayas.find((s) => s.id === 8)!.description = " なし ";
    writeDataset(d);
    writeTable(decidedTable());
    const f = fake();
    expect(await runPlaces([], f.deps)).toBe(0);
    const table = readTable();
    expect(cellsOf(table, 4)["タグ"]).toBe(""); // 「朝、昼」
    expect(cellsOf(table, 1)["タグ"]).toBe(""); // 立ち飲み（同じ名前が2つ）
    expect(cellsOf(table, 6)["タグ"]).toBe("");
    expect(cellsOf(table, 2)["タグ"]).toBe("安い");
    expect(cellsOf(table, 8)["紹介文"]).toBe("");
    expect(f.text()).toContain("== 写した欄（移行データから）: タグ 1・紹介文 5（写さなかった店: タグ 3・紹介文 1）");
    expect(f.text()).not.toContain("朝、昼");
  });

  it("タグの名前がちょうど「なし」・前後に空白がある・空白を除くと空のタグが付いた店も写さず、数だけを出す（レビューの軽微）", async () => {
    const d = dataset();
    const at = d.tags[0]!.createdAt;
    d.tags.find((t) => t.id === 3)!.name = "なし"; // 店 4
    d.tags.push({ id: 6, name: " 合成の前後空白 ", sortOrder: 6, createdAt: at, updatedAt: at });
    d.tags.push({ id: 7, name: "\u3000", sortOrder: 7, createdAt: at, updatedAt: at });
    d.izakayaTags.push({ izakayaId: 2, tagId: 6 }, { izakayaId: 6, tagId: 7 });
    writeDataset(d);
    writeTable(decidedTable());
    const f = fake();
    expect(await runPlaces([], f.deps)).toBe(0);
    const table = readTable();
    expect(cellsOf(table, 4)["タグ"]).toBe(""); // 「なし」
    expect(cellsOf(table, 2)["タグ"]).toBe(""); // 前後に空白
    expect(cellsOf(table, 6)["タグ"]).toBe(""); // 空白を除くと空
    expect(cellsOf(table, 1)["タグ"]).toBe("立ち飲み、安い");
    expect(f.text()).toContain("== 写した欄（移行データから）: タグ 1・紹介文 6（写さなかった店: タグ 3・紹介文 0）");
    expect(f.text()).not.toContain("合成の前後空白");
  });

  it("新しい店の行には写さない。移行データが無いときは、旧番号の行の欄が書いてあるまま残る（S-04）", async () => {
    const table = decidedTable({ 1: { タグ: "立ち飲み", 紹介文: "合成の直した紹介文" } });
    const empty = Object.fromEntries(PLACES_COLUMNS.map((c) => [c, ""]));
    table.rows.push({ line: 9, cells: { ...empty, 店名: "架空酒場 新店", place_id: "synthetic-place-0100" } });
    writeTable(table);
    const f = fake();
    expect(await runPlaces([], f.deps)).toBe(0);
    const after = readTable();
    expect(cellsOf(after, 1)).toMatchObject({ タグ: "立ち飲み", 紹介文: "合成の直した紹介文" });
    expect(cellsOf(after, 2)).toMatchObject({ タグ: "", 紹介文: "" });
    expect(after.rows.at(-1)!.cells).toMatchObject({ タグ: "", 紹介文: "" });
    expect(f.text()).not.toContain("写した欄");
  });

  it("探す店が無ければ、キーを聞かずに写しだけをして書き出す（前のファイルは .bak）", async () => {
    writeDataset();
    writeTable(decidedTable());
    const before = readFileSync(join(cwd, TABLE));
    const f = fake();
    expect(await runPlaces([], f.deps)).toBe(0);
    expect(f.secretQuestions).toEqual([]);
    expect(f.searched).toEqual([]);
    expect(cellsOf(readTable(), 1)["タグ"]).toBe("立ち飲み、安い");
    expect(readFileSync(join(cwd, `${TABLE}.bak`))).toEqual(before);
  });
});
