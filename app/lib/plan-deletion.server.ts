// 旅程表の削除（specs/002-data-migration の data-model.md の「関係（参照）」、FR-044、research.md R-13・R-16、憲法 II・III）。
// F5 の旅程表の画面が使う。
//
// - 旅程表の店 → 旅程表の順に、2つの文を1つの batch() で消す（D1 は連鎖削除を使わない。途中で失敗すれば何も消えない）。
// - 両方の文に持ち主の条件（plans.user_id）を付ける。D1 の batch() は、0 行しか消さない文があっても巻き戻さないので、
//   親の文だけに条件を付けると、持ち主でないユーザーの番号で、他人の旅程表の店が消えてしまうため。
// - ユーザーの番号は必ず受け取る（未ログインのときに呼ばない。F5 の画面で確かめる）。
// - D1 を直接使う（Prisma の $transaction とネストした書き込みは、D1 では原子的でないため。CLAUDE.md）。

export type DeletePlanInput = {
  planId: number;
  /** ログイン中のユーザーの番号（持ち主の確認に使う） */
  userId: number;
};

/** 旅程表を消す。持ち主でないか、無い旅程表なら何も消さずに { deleted: false } */
export async function deletePlan(db: D1Database, input: DeletePlanInput): Promise<{ deleted: boolean }> {
  const { planId, userId } = input;
  if (!Number.isSafeInteger(planId) || !Number.isSafeInteger(userId)) throw new TypeError("旅程表とユーザーの番号は整数");
  const [, plans] = await db.batch([
    db
      .prepare(`DELETE FROM "plan_items" WHERE "plan_id" IN (SELECT "id" FROM "plans" WHERE "id" = ?1 AND "user_id" = ?2)`)
      .bind(planId, userId),
    db.prepare(`DELETE FROM "plans" WHERE "id" = ?1 AND "user_id" = ?2`).bind(planId, userId),
  ]);
  return { deleted: (plans!.meta.changes ?? 0) > 0 };
}
