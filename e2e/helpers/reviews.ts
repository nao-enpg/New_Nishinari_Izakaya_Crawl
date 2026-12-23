// クチコミの E2E が使う合成の店の番号（specs/023-izakaya-reviews の tasks.md の「E2E の決まり」のテーブル、T011）。
// 値は scripts/seed/synthetic.ts の SYNTHETIC_REVIEW_SHOPS から取る（合成データと食い違わないように、番号を二重に書かない）。
// 書くシートを開くテストは、1本ごとに、クチコミの無い店を1つ使う（ほかのテストの書き込みで「一番上」「件数」が揺れないように）。
// 例外: W1 は ja・en を1本の中で順に確かめ、W4 を使う4本は test.describe.configure({ mode: "serial" }) で順に流す（店は増やさない）。
import { SYNTHETIC_REVIEWS, SYNTHETIC_REVIEW_AUTHORS, SYNTHETIC_REVIEW_SHOPS } from "../../scripts/seed/synthetic.ts";

const [w1, w2, w3, w4, w5, w6, w7, w8, w9] = SYNTHETIC_REVIEW_SHOPS.writable;

/** 合成のクチコミ（名前・匿名・旧ユーザーの名前と匿名・改行と HTML のような文字）のある店。読むだけ */
export const REVIEW_SHOP_MIXED: number = SYNTHETIC_REVIEW_SHOPS.mixed;
/** クチコミの無い店（誰も書かない）。読むだけ */
export const REVIEW_SHOP_EMPTY: number = SYNTHETIC_REVIEW_SHOPS.empty;
/** 合成のクチコミが 51 件以上ある店。読むだけ */
export const REVIEW_SHOP_MANY: number = SYNTHETIC_REVIEW_SHOPS.many;
/** US4 の場面 1・2（匿名と名前で書く。ja・en を1本の中で順に） */
export const REVIEW_SHOP_W1: number = w1;
/** US4 の場面 3（空・長すぎ。送らない）と、画面の高さを縮めて「投稿する」に届く確かめ */
export const REVIEW_SHOP_W2: number = w2;
/** US4 の場面 5（上限） */
export const REVIEW_SHOP_W3: number = w3;
/** US4 の場面 6（通信の失敗とログイン切れ・同じ request_id で送り直して1件・本文を直すと新しい request_id）。この4本は順に流す */
export const REVIEW_SHOP_W4: number = w4;
/** 二重押しで1件 */
export const REVIEW_SHOP_W5: number = w5;
/** US5 の場面 1（消す・「…」を Esc で閉じる） */
export const REVIEW_SHOP_W6: number = w6;
/** US5 の場面 2（別の人とログインしていない人には出ず、DELETE は 404） */
export const REVIEW_SHOP_W7: number = w7;
/** US5 の場面 3（匿名で書いた本人） */
export const REVIEW_SHOP_W8: number = w8;
/** 失敗の後に閉じて開き直すと書きかけが戻る・送っている途中で閉じても結果が帯に出る */
export const REVIEW_SHOP_W9: number = w9;

// 応答のデータに無いことを探す合成データの値（FR-009・SC-004。tasks.md の「共通の決まり」の FR-009 の確かめ方）。
// 書く人は合成データにすでにいるユーザーなので、ユーザーの番号は探さない（小さい番号はほかの値に紛れる）。

/** 匿名だけを書く合成のユーザーの名前（「合成ユーザー3」）。詳細の HTML と .data に無い */
export const REVIEW_ANONYMOUS_ONLY_AUTHOR_NAME: string = SYNTHETIC_REVIEW_AUTHORS.anonymous.name;
/** 合成のユーザーの Google の ID の印。詳細の HTML と .data に無い */
export const SYNTHETIC_GOOGLE_SUB_MARK = "synthetic-user-";
/** 合成のクチコミの番号（700001〜）。前後に数字が続かない形で探す */
export const SYNTHETIC_REVIEW_IDS: readonly number[] = SYNTHETIC_REVIEWS.map((r) => r.id);
/** 旧ユーザー（LEGACY_GOOGLE_SUB）の合成のクチコミの番号。旧ユーザーとして見たときだけ出てよい */
export const LEGACY_REVIEW_IDS: readonly number[] = SYNTHETIC_REVIEWS.filter((r) => r.userId === SYNTHETIC_REVIEW_AUTHORS.legacy.id).map((r) => r.id);
