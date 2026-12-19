// 相談の回数の上限と質問の数（specs/010-oji-consult の spec.md の Clarifications、research.md S-03・R-02）。
// 2026-12-16 Nao の決定: 1人1日 20 回、サイト全体で1日 500 回、質問はいつも 3 問。
// 2026-12-17 Nao の決定（F11。specs/011-oji-variety の FR-021a・S-08）: 考える量を low にするので、1人1日 10 回に下げる。
// D1 の文（consultations.server.ts）は、この値をバインドする（文に数字を書かない）。

/** 1人が1日（日本時間）に始められる相談の数 */
export const OJI_USER_DAILY_LIMIT = 10;
/** サイト全体で1日（日本時間）に始められる相談の数 */
export const OJI_SITE_DAILY_LIMIT = 500;
/** 1回の相談で聞く質問の数（3問で固定。次に何をするかは問の番号だけで決める） */
export const OJI_QUESTION_COUNT = 3;
/** 1回の相談で「ほかの店も」を使える回数（specs/011-oji-variety の FR-020。応答の othersLeft の初めの値） */
export const OJI_OTHERS_MAX = 2;
