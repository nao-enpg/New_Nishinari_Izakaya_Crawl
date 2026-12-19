// 各画面の <head> の中身（specs/001-foundation/contracts/head.md、FR-019〜FR-025、D-021・D-022）。
// F8（specs/008-izakaya-list-more の contracts/head.md、research.md R-07、FR-012）: canonical と og:url から shown だけを除く。合成の値だけを使う。
import type { MetaDescriptor } from "react-router";
import { describe, expect, it } from "vitest";

import { messages } from "../app/i18n";
import { buildMeta } from "../app/lib/meta";

const ORIGIN = "https://nishinari-izakaya.net";

/** name か property が key の meta の content を、すべて並べる */
function contents(descriptors: MetaDescriptor[], key: string): string[] {
  return descriptors
    .filter((d) => (d as { name?: string }).name === key || (d as { property?: string }).property === key)
    .map((d) => (d as { content: string }).content);
}

function links(descriptors: MetaDescriptor[], rel: string): string[] {
  return descriptors
    .filter((d) => (d as { tagName?: string }).tagName === "link" && (d as { rel?: string }).rel === rel)
    .map((d) => (d as { href: string }).href);
}

function titles(descriptors: MetaDescriptor[]): string[] {
  return descriptors.filter((d) => "title" in d).map((d) => (d as { title: string }).title);
}

describe.each([
  ["ja", "/", "", `${ORIGIN}/`],
  ["ja", "/contact", "?locale=ja", `${ORIGIN}/contact?locale=ja`],
  ["en", "/terms", "?locale=en", `${ORIGIN}/terms?locale=en`],
  ["en", "/", "?foo=1&locale=en", `${ORIGIN}/?foo=1&locale=en`],
] as const)("%s %s%s", (locale, pathname, search, url) => {
  const meta = buildMeta({ origin: ORIGIN, pathname, search });
  const t = messages[locale];

  it("題名はサイト名を1つだけ（D-022）", () => {
    expect(titles(meta)).toEqual([t.layouts.application.title]);
  });

  it("説明は表示言語の meta.description を1つだけ（D-022）", () => {
    expect(contents(meta, "description")).toEqual([t.meta.description]);
    expect(contents(meta, "og:description")).toEqual([t.meta.description]);
  });

  it("canonical と og:url は、開いた URL（?locale= を含む）", () => {
    expect(links(meta, "canonical")).toEqual([url]);
    expect(contents(meta, "og:url")).toEqual([url]);
  });

  it("OGP と X のカード（現行の application_helper.rb と同じ項目）", () => {
    expect(contents(meta, "og:site_name")).toEqual([t.layouts.application.title]);
    expect(contents(meta, "og:title")).toEqual([t.layouts.application.title]);
    expect(contents(meta, "og:type")).toEqual(["website"]);
    expect(contents(meta, "og:image")).toEqual([`${ORIGIN}/images/ogp.png`]);
    expect(contents(meta, "og:locale")).toEqual(["ja_JP"]); // 現行どおり固定
    expect(contents(meta, "twitter:card")).toEqual(["summary_large_image"]);
    expect(contents(meta, "twitter:image")).toEqual([`${ORIGIN}/images/ogp.png`]);
  });

  it("keywords は出さない（現行は空）", () => {
    expect(contents(meta, "keywords")).toEqual([]);
  });
});

describe("オリジンが分からないとき", () => {
  it("絶対 URL の項目（canonical・og:url・og:image・twitter:image）を出さず、ほかは出す", () => {
    const meta = buildMeta({ origin: undefined, pathname: "/", search: "" });
    expect(links(meta, "canonical")).toEqual([]);
    expect(contents(meta, "og:url")).toEqual([]);
    expect(contents(meta, "og:image")).toEqual([]);
    expect(contents(meta, "twitter:image")).toEqual([]);
    expect(titles(meta)).toEqual([messages.ja.layouts.application.title]);
  });
});

describe("canonical と og:url から shown を除く（F8 の R-07、FR-012）", () => {
  it.each([
    ["shown を除く（後ろ）", "/izakayas", "?locale=ja&shown=20", `${ORIGIN}/izakayas?locale=ja`],
    ["shown を除く（前）。ほかのクエリは元の文字のまま", "/izakayas", "?shown=20&q%5Bname_cont%5D=a", `${ORIGIN}/izakayas?q%5Bname_cont%5D=a`],
    [
      "ほかのクエリの文字と順を残す",
      "/izakayas",
      "?q%5Btags_id_all%5D%5B%5D=2&shown=30&locale=en&q[name_cont]=a+b&utf8=%E2%9C%93",
      `${ORIGIN}/izakayas?q%5Btags_id_all%5D%5B%5D=2&locale=en&q[name_cont]=a+b&utf8=%E2%9C%93`,
    ],
    ["shown だけなら ? を付けない", "/izakayas", "?shown=20", `${ORIGIN}/izakayas`],
    ["shown が2つでも、すべて除く", "/izakayas", "?shown=10&locale=ja&shown=20", `${ORIGIN}/izakayas?locale=ja`],
    ["一覧でない画面でも除く", "/contact", "?locale=en&shown=20", `${ORIGIN}/contact?locale=en`],
  ] as const)("%s", (_name, pathname, search, url) => {
    const meta = buildMeta({ origin: ORIGIN, pathname, search });
    expect(links(meta, "canonical")).toEqual([url]);
    expect(contents(meta, "og:url")).toEqual([url]);
  });

  it("名前の一部だけ合うキー（shown2・xshown）は除かない", () => {
    const meta = buildMeta({ origin: ORIGIN, pathname: "/izakayas", search: "?shown2=1&xshown=2&shown=20" });
    expect(links(meta, "canonical")).toEqual([`${ORIGIN}/izakayas?shown2=1&xshown=2`]);
  });
});

describe("canonical と og:url から random も除く（F13 の FR-008、R-05）", () => {
  it.each([
    ["random と shown を除く", "/izakayas", "?random=12345&shown=20&locale=ja", `${ORIGIN}/izakayas?locale=ja`],
    ["random だけなら ? を付けない", "/izakayas", "?random=12345", `${ORIGIN}/izakayas`],
    ["ほかのクエリは元の文字と順のまま", "/izakayas", "?q%5Bname_cont%5D=a&random=7&locale=en", `${ORIGIN}/izakayas?q%5Bname_cont%5D=a&locale=en`],
  ])("%s", (_label, pathname, search, expected) => {
    const meta = buildMeta({ origin: ORIGIN, pathname, search });
    expect(links(meta, "canonical")).toEqual([expected]);
    expect(contents(meta, "og:url")).toEqual([expected]);
  });
});
