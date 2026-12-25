// 旅程表の読み書き（specs/005-plans の research.md R-02・R-03・R-04・R-11、data-model.md の 3・4、tasks.md T017）。
// 経路のファイル（app/routes/plans.tsx・plan.tsx）に置かないのは、React Router が、経路のファイルの loader・action 以外の export が `.server` のモジュールに依ると、
// ビルドを止めるため。US1 は、一覧（listPlans）・詳細（getPlanDetail）・作成（createPlan）。US2 は、店の追加（addPlanItem）・居酒屋一覧のプルダウンの文（ownPlanOptionsStatement）。US3 は、店を外す（removePlanItem）・並べ替え（reorderPlanItems）。US4 は、編集の前の確かめ（getOwnPlan）・更新（updatePlan。削除は F2 の plan-deletion.server.ts の deletePlan）。US6 のマイページの一覧（listProfileLists）は、Issue #69 でマイページから旅程表の節を外したので消した。
// - 要求の中で Prisma の client を使わない。D1 は `env.DB` の文（prepare().bind()）で読み書きする。`$transaction`・ネストした書き込みは使わない。値は文に埋め込まない
// - 文の番号は `?1` から飛ばさずに使う（D1 は、使っていない番号があると引数の数を確かめて失敗する。app/lib/favorites.server.ts の注意）
// - 持ち主は、呼ぶ側が渡す userId（ログイン中のユーザー。requireUser か userContext の結果）だけ。要求の本文・クエリの値で持ち主を指させない（憲法 III）
// - 載せている店 = `hidden = 0 AND place_id IS NOT NULL`（app/lib/izakaya-rules.ts の isListed と同じ決まり。C-012・C-019）。載せていない店の place_id は返さない
// - 0/1 の列（mine・listed・is_public）は数で返るので、ここで真偽に直す
import { toDbDateTime } from "./db-datetime";
import type { PlanFormValue } from "./plans/rules";

/** 旅程表一覧の1行（data-model.md の 4。持ち主の番号は返さない） */
export type PlanListItem = {
  id: number;
  /** NULL・空のものは、そのまま返す（「名前なし」は画面が出す。R-09） */
  name: string | null;
  /** ログイン中のユーザーの旅程表か */
  mine: boolean;
  /** カードの写真の店の place_id（並べた順で載せている店の1件目）。無ければ null */
  coverPlaceId: string | null;
  /** 旅程表の店の数（載せていない店・同じ店の2件目も数える。カードに出す。改善点の洗い出しの 9） */
  itemCount: number;
};

/** 旅程表の詳細（data-model.md の 3「詳細」）。plan.userId は loader の中だけで使い、ブラウザに渡さない */
export type PlanDetail = {
  plan: { id: number; userId: number; name: string | null; description: string | null; isPublic: boolean };
  items: { id: number; izakayaId: number; name: string; listed: boolean; placeId: string | null }[];
};

/** 編集の画面と更新の前の確かめが読む、自分の旅程表の値（data-model.md の 3「更新」。持ち主の番号は返さない） */
export type OwnPlan = { id: number; name: string | null; isPublic: boolean; description: string | null };

type OwnPlanRow = { id: number; name: string | null; is_public: number; description: string | null };
type PlanListRow = { id: number; name: string | null; mine: number; cover_place_id: string | null; item_count: number };
type PlanRow = { id: number; user_id: number; name: string | null; is_public: number; description: string | null };
type PlanItemRow = { id: number; izakaya_id: number; name: string; listed: number; place_id: string | null };
type IdRow = { id: number };

/**
 * カードの写真の店の place_id を決める副問い合わせ（並べた順で載せている店の1件目。D-016・C-012・C-019）。
 * 外側の文は、旅程表を `p` の別名で読む。一覧（listPlans）が使う（マイページ〈listProfileLists〉も使っていたが、Issue #69 で消した）
 */
const COVER_PLACE_ID_SUBQUERY =
  `(SELECT i.place_id FROM plan_items pi JOIN izakayas i ON i.id = pi.izakaya_id ` +
  `WHERE pi.plan_id = p.id AND i.hidden = 0 AND i.place_id IS NOT NULL ORDER BY pi.position, pi.id LIMIT 1)`;

/**
 * 旅程表一覧（R10。FR-001・FR-002）。公開中と、ログイン中なら自分の旅程表を、作った日時の新しい順（同じなら番号の大きい順）に返す。
 * userId が null（未ログイン）なら公開中だけ（どのユーザーにも当たらない番号 0 で比べる。番号は 1 から）。
 * カードの写真の place_id は、同じ文の副問い合わせで決める（並べた順で載せている店の1件目。決まりを二重に持たない）。
 * 店の数（itemCount）も同じ文の副問い合わせで数える（往復は1回のまま。改善点の洗い出しの 9）。
 * 「自分の旅程表」と「みんなの旅程表」に分けるのは画面（mine で分ける。並びはどちらもこの順のまま）
 */
export async function listPlans(db: Pick<D1Database, "prepare">, userId: number | null): Promise<PlanListItem[]> {
  const result = await db
    .prepare(
      `SELECT p.id, p.name, p.user_id = ?1 AS mine, ` +
        `${COVER_PLACE_ID_SUBQUERY} AS cover_place_id, ` +
        `(SELECT COUNT(*) FROM plan_items c WHERE c.plan_id = p.id) AS item_count ` +
        `FROM plans p WHERE p.is_public = 1 OR p.user_id = ?1 ORDER BY p.created_at DESC, p.id DESC`,
    )
    .bind(userId ?? 0)
    .all<PlanListRow>();
  return result.results.map((row) => ({
    id: row.id,
    name: row.name,
    mine: row.mine === 1,
    coverPlaceId: row.cover_place_id,
    itemCount: row.item_count,
  }));
}

/**
 * 旅程表の詳細（R13。FR-007・FR-008・FR-009・FR-024）。旅程表と、旅程表の店（並び順。店名と、載せているか・place_id）を、1回の batch() で読む。
 * 無い番号は null。載せていない店の place_id は返さない（null）。
 * 非公開の旅程表を持ち主でない人に見せるかは、呼ぶ側（loader）が plan.userId・plan.isPublic で決める（この関数は何も隠さない）
 */
export async function getPlanDetail(db: Pick<D1Database, "prepare" | "batch">, planId: number): Promise<PlanDetail | null> {
  const [plans, items] = await db.batch<PlanRow | PlanItemRow>([
    db.prepare(`SELECT id, user_id, name, is_public, description FROM plans WHERE id = ?1`).bind(planId),
    db
      .prepare(
        `SELECT pi.id, pi.izakaya_id, i.name, (i.hidden = 0 AND i.place_id IS NOT NULL) AS listed, ` +
          `CASE WHEN i.hidden = 0 AND i.place_id IS NOT NULL THEN i.place_id END AS place_id ` +
          `FROM plan_items pi JOIN izakayas i ON i.id = pi.izakaya_id WHERE pi.plan_id = ?1 ORDER BY pi.position, pi.id`,
      )
      .bind(planId),
  ]);
  const plan = (plans?.results as PlanRow[] | undefined)?.[0];
  if (plan === undefined) return null;
  return {
    plan: { id: plan.id, userId: plan.user_id, name: plan.name, description: plan.description, isPublic: plan.is_public === 1 },
    items: ((items?.results ?? []) as PlanItemRow[]).map((row) => ({
      id: row.id,
      izakayaId: row.izakaya_id,
      name: row.name,
      listed: row.listed === 1,
      placeId: row.place_id,
    })),
  };
}

/**
 * 旅程表を作る（R12。FR-005）。持ち主は渡した userId（ログイン中のユーザー）。1文（INSERT … RETURNING）。新しい番号を返す。
 * 名前・説明は検証した値（app/lib/plans/rules.ts の validatePlanForm）をそのまま保存する。日時は toDbDateTime(now)、公開は 1/0
 */
export async function createPlan(db: Pick<D1Database, "prepare">, userId: number, value: PlanFormValue, now: Date): Promise<number> {
  const result = await db
    .prepare(
      `INSERT INTO plans (user_id, name, is_public, description, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5) RETURNING id`,
    )
    .bind(userId, value.name, value.isPublic ? 1 : 0, value.description, toDbDateTime(now))
    .all<IdRow>();
  const created = result.results[0];
  if (created === undefined) throw new Error("旅程表の作成の結果が空");
  return created.id;
}

/**
 * 旅程表に店を最後に足す（R17。FR-012、D-014）。1文（INSERT … SELECT … RETURNING）で、文の中に次の条件を持つ（先に読んで確かめてから書く形にしない）:
 * - 持ち主: 旅程表の user_id がログイン中のユーザー（userId。requireUser の結果）
 * - 載せている店: hidden = 0 かつ place_id あり（app/lib/izakaya-rules.ts の isListed と同じ決まり）
 * 位置は今の最大 + 1（店が無ければ 0）。外した後の間の空いた位置でも最後に入る。同じ店でも、もう1件として入る。
 * 足せたら旅程表の番号を返す。他人の旅程表・無い旅程表・無い店・載せていない店は、行が1つも作られず null（種類は分けない。呼ぶ側が not_found として扱う）
 */
export async function addPlanItem(
  db: Pick<D1Database, "prepare">,
  userId: number,
  planId: number,
  izakayaId: number,
  now: Date,
): Promise<number | null> {
  const result = await db
    .prepare(
      `INSERT INTO plan_items (plan_id, izakaya_id, position, created_at, updated_at) ` +
        `SELECT p.id, i.id, COALESCE((SELECT MAX(position) + 1 FROM plan_items WHERE plan_id = p.id), 0), ?4, ?4 ` +
        `FROM plans p, izakayas i ` +
        `WHERE p.id = ?2 AND p.user_id = ?1 AND i.id = ?3 AND i.hidden = 0 AND i.place_id IS NOT NULL RETURNING id`,
    )
    .bind(userId, planId, izakayaId, toDbDateTime(now))
    .all<IdRow>();
  return result.results.length > 0 ? planId : null;
}

/**
 * 旅程表の最後に、渡した店を渡した順で続けて足す（お気に入りから追加。改善点の洗い出しの 10。差分台帳 A-011）。
 * 1文（INSERT … SELECT … RETURNING）で、addPlanItem と同じ条件（持ち主・載せている店）を文の中に持つ。1文なので、途中で失敗しても一部だけ入ることはない
 * （$transaction・batch() は要らない）。位置は「今の最大 + 1（店が無ければ 0）」に、渡した並びの順番（json_each の key）を足したもの。
 * 載せていない店・無い店は飛ばす（その分の位置は空く。間が空いてもよい。R-04）。同じ店でも、旅程表に既にあればもう1件として入る（addPlanItem と同じ）。
 * 足した行の数を返す。他人の旅程表・無い旅程表・足せる店が無いときは 0（呼ぶ側が not_found として扱う）。izakayaIds は parseAddFavorites の結果
 */
export async function addPlanItems(
  db: Pick<D1Database, "prepare">,
  userId: number,
  planId: number,
  izakayaIds: readonly number[],
  now: Date,
): Promise<number> {
  if (izakayaIds.length === 0) return 0;
  const result = await db
    .prepare(
      `INSERT INTO plan_items (plan_id, izakaya_id, position, created_at, updated_at) ` +
        `SELECT p.id, i.id, (SELECT COALESCE(MAX(position) + 1, 0) FROM plan_items WHERE plan_id = p.id) + j.key, ?4, ?4 ` +
        `FROM json_each(?3) j JOIN izakayas i ON i.id = j.value JOIN plans p ON p.id = ?2 AND p.user_id = ?1 ` +
        `WHERE i.hidden = 0 AND i.place_id IS NOT NULL ORDER BY j.key RETURNING id`,
    )
    .bind(userId, planId, JSON.stringify(izakayaIds), toDbDateTime(now))
    .all<IdRow>();
  return result.results.length;
}

/**
 * 居酒屋一覧のプルダウンの文（data-model.md の 3「居酒屋一覧のプルダウン」）。ログイン中のユーザーの旅程表の番号と名前を、作った日時の新しい順（同じなら番号の大きい順）に読む。
 * 一覧の batch() に足す（往復は1回のまま。app/lib/izakaya-list.server.ts）。持ち主は userId だけ
 */
export function ownPlanOptionsStatement(db: Pick<D1Database, "prepare">, userId: number): D1PreparedStatement {
  return db.prepare(`SELECT id, name FROM plans WHERE user_id = ?1 ORDER BY created_at DESC, id DESC`).bind(userId);
}

/**
 * 旅程表の店を外す（R18。FR-014）。1文（DELETE … RETURNING）で、文の中に持ち主の条件（旅程表の user_id がログイン中のユーザー）を持つ。
 * 外せたら旅程表の番号を返す。他人の旅程表の行・無い行は、何も消えず null（呼ぶ側が 404 にする）。残りの位置は書き換えない（間が空いてもよい。R-04）
 */
export async function removePlanItem(db: Pick<D1Database, "prepare">, userId: number, itemId: number): Promise<number | null> {
  const result = await db
    .prepare(`DELETE FROM plan_items WHERE id = ?1 AND plan_id IN (SELECT id FROM plans WHERE user_id = ?2) RETURNING plan_id`)
    .bind(itemId, userId)
    .all<{ plan_id: number }>();
  return result.results[0]?.plan_id ?? null;
}

/** 並べ替えの結果（FR-031 の種類のうち、文から分かるもの） */
export type ReorderResult = "ok" | "conflict" | "not_found";

/**
 * 旅程表の店を並べ替える（R19。FR-017、S-06）。order は新しい順の旅程表の店の番号の並び全部（app/lib/plans/rules.ts の parseReorderBody の結果）。
 * 1つの文（UPDATE）で、「movedId の行が、ログイン中のユーザーの旅程表の行」で、「order の組が、その旅程表の今の店の組とちょうど同じ」ときだけ、
 * 位置を 0 からの連番に書き換える（updated_at は now）。1文なので、途中で失敗しても一部だけ書き換わらない（batch() は要らない。R-04）。
 * 変えた行があれば ok。0 行なら、続けて読む1文で、movedId の行がログイン中のユーザーの旅程表に無ければ not_found、あれば conflict（組が合わない）。
 * D1 の失敗（例外）は投げる（呼ぶ側が捕まえて 500 にする）
 */
export async function reorderPlanItems(
  db: Pick<D1Database, "prepare">,
  userId: number,
  movedId: number,
  order: readonly number[],
  now: Date,
): Promise<ReorderResult> {
  const result = await db
    .prepare(
      `UPDATE plan_items ` +
        `SET position = (SELECT j.key FROM json_each(?1) j WHERE j.value = plan_items.id), updated_at = ?2 ` +
        `WHERE plan_id = (SELECT pi.plan_id FROM plan_items pi JOIN plans p ON p.id = pi.plan_id WHERE pi.id = ?3 AND p.user_id = ?4) ` +
        `AND (SELECT COUNT(*) FROM plan_items x WHERE x.plan_id = plan_items.plan_id) = json_array_length(?1) ` +
        `AND NOT EXISTS (SELECT 1 FROM plan_items y WHERE y.plan_id = plan_items.plan_id AND y.id NOT IN (SELECT value FROM json_each(?1)))`,
    )
    .bind(JSON.stringify(order), toDbDateTime(now), movedId, userId)
    .run();
  if (result.meta.changes > 0) return "ok";

  const owned = await db
    .prepare(`SELECT 1 AS found FROM plan_items pi JOIN plans p ON p.id = pi.plan_id WHERE pi.id = ?1 AND p.user_id = ?2`)
    .bind(movedId, userId)
    .all<{ found: number }>();
  return owned.results.length > 0 ? "conflict" : "not_found";
}

/**
 * 自分の旅程表を1件読む（R14・R15。編集の画面と、更新の前の確かめ）。1文（SELECT）で、持ち主の条件（user_id がログイン中のユーザー）を文の中に持つ。
 * 他人の旅程表（公開中を含む）・無い番号は null（呼ぶ側が 404 にする。存在を明かさない。S-05）。
 * 更新の前に読むのは、検証の失敗（422）より先に 404 を返すため（research.md R-01）。持ち主の番号は返さない
 */
export async function getOwnPlan(db: Pick<D1Database, "prepare">, userId: number, planId: number): Promise<OwnPlan | null> {
  const result = await db
    .prepare(`SELECT id, name, is_public, description FROM plans WHERE id = ?1 AND user_id = ?2`)
    .bind(planId, userId)
    .all<OwnPlanRow>();
  const row = result.results[0];
  if (row === undefined) return null;
  return { id: row.id, name: row.name, isPublic: row.is_public === 1, description: row.description };
}

/**
 * 旅程表を更新する（R15。FR-006）。1文（UPDATE）で、文の中に持ち主の条件（user_id がログイン中のユーザー）を持つ（先に読んで確かめてから書く形にしない）。
 * 名前・公開・説明・更新日時（now）だけを変え、作った日時と持ち主は変えない。値は検証した値（validatePlanForm の結果）をそのまま保存する。
 * 変えた行があれば true。他人の旅程表・無い番号は、行が変わらず false（呼ぶ側が 404 にする）
 */
export async function updatePlan(
  db: Pick<D1Database, "prepare">,
  userId: number,
  planId: number,
  value: PlanFormValue,
  now: Date,
): Promise<boolean> {
  const result = await db
    .prepare(`UPDATE plans SET name = ?3, is_public = ?4, description = ?5, updated_at = ?6 WHERE id = ?1 AND user_id = ?2`)
    .bind(planId, userId, value.name, value.isPublic ? 1 : 0, value.description, toDbDateTime(now))
    .run();
  return result.meta.changes > 0;
}
