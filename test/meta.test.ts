// 各画面の <head> の中身（specs/001-foundation/contracts/head.md、FR-019〜FR-025、D-021・D-022）。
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
