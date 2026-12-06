// Google マップの URL から、店を表す番号（CID）を取り出す。
//
// CID は Google マップの場所ごとの 10 進の番号。URL には次の形で入っている。
// - `?cid=1234567890`（`ludocid=` のこともある）
// - `/data=!4m2!3m1!1s0x6000e0b2:0x1234abcd`（フィーチャー ID。`:` の後ろが CID の 16 進表記）
// テイクアウトの保存済みリストの URL は後者、旧 DB の「Google Mapで見る」の URL はどちらかの形
// （docs/legacy/db-survey.md の 4c）。Places API (New) の `googleMapsUri` は前者の形で返る
// （2026-12-06 の T003〈T13 の残り〉で、Text Search (New) の候補 10 件のすべてが `https://maps.google.com/?cid=<10 進>&g_mp=…`
// の形だったことを確かめた。Google の文書には形が書かれていないので、変われば照合の段が働かず、全部の店が「要確認」になる。
// specs/002-data-migration/research.md S-05）。

const CID_PARAM = /[?&](?:cid|ludocid)=(\d+)/i;
const FEATURE_ID = /0x[0-9a-f]+:0x([0-9a-f]+)/i;
const SHORT_LINK = /^https?:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps)\//i;

/** URL から CID（10 進の文字列）を取り出す。取り出せなければ null。 */
export function extractCid(url: string): string | null {
  const text = safeDecode(url);
  const param = CID_PARAM.exec(text);
  if (param?.[1]) return BigInt(param[1]).toString();
  const feature = FEATURE_ID.exec(text);
  if (feature?.[1]) return BigInt(`0x${feature[1]}`).toString();
  return null;
}

/** 短縮 URL（maps.app.goo.gl など）か。手元では CID を取り出せない。 */
export function isShortLink(url: string): boolean {
  return SHORT_LINK.test(url.trim());
}

function safeDecode(url: string): string {
  try {
    return decodeURIComponent(url);
  } catch {
    return url;
  }
}
