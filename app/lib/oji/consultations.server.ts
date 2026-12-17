// 相談の記録の文（specs/010-oji-consult の data-model.md の 3、research.md S-03・S-04・R-03・R-05、FR-015・FR-017・FR-017a・FR-021・FR-024）。
// - 要求の中で Prisma の client を使わない。D1 は `env.DB` の文（prepare().bind()）で読み書きする。書く処理は1つの文か `batch()`（`$transaction` を使わない）
// - 持ち主の確かめは、書く文の条件の中（user_id = ?）。userId は呼ぶ側が渡すログイン中のユーザー（userContext）だけ。要求の本文の値で持ち主を指させない
// - 上限の数（1人 20・サイト 500）は limits.ts からバインドする（文に数字を書かない）
// - 載せている店 = `hidden = 0 AND place_id IS NOT NULL`（app/lib/izakaya-rules.ts の isListed と同じ決まり）
// - 文の番号は `?1` から飛ばさずに使う（D1 は、使っていない番号があると引数の数を確かめて失敗する）
import { toDbDateTime } from "../db-datetime";
import { ownPlanOptionsStatement } from "../plans.server";
import { dayJst } from "./day-jst";
import { OJI_SITE_DAILY_LIMIT, OJI_USER_DAILY_LIMIT } from "./limits";

type Db = Pick<D1Database, "prepare" | "batch">;

/** 相談の状態（data-model.md の 2） */
export type OjiStatus = "in_progress" | "recommended" | "limited" | "rejected" | "failed";

/** Gemini が数えたトークンの数（相談の記録に足す） */
export type OjiUsage = { inputTokens: number; outputTokens: number };

/** 1問目（二重送信のときに返す） */
export type OjiFirstTurn = { greeting: string | null; question: string; choices: string[]; answered: boolean };

/** 始めた結果（data-model.md の 3.1、contracts/http.md の 2） */
export type StartConsultationResult =
  /** 新しい相談を作った（数えた） */
  | { kind: "started"; consultationId: number }
  /** 上限（新しく limited の行を作ったか、その日の limited の行がすでにあって作らなかったか、同じ requestId の limited の行） */
  | { kind: "limited"; scope: "user" | "site" }
  /** 同じ requestId の相談がすでにある（二重送信。数え直さない） */
  | { kind: "existing"; consultationId: number; status: Exclude<OjiStatus, "limited">; firstTurn: OjiFirstTurn | null };

/** 答えを照らし合わせるための、その人の相談のやりとり（data-model.md の 3.3） */
export type OjiConsultationTurns = {
  status: OjiStatus;
  locale: "ja" | "en";
  geminiCalls: number;
  turns: { turnNo: number; question: string; choices: string[]; answerIndex: number | null }[];
};

/** おすすめの材料（店の一覧と、その人の旅程表。data-model.md の 3.5・3.7） */
export type OjiRecommendSources = {
  /** 載せている店（並びは一覧と同じ sort_order・番号）。紹介文の NULL は空の文字。タグは表示順の名前 */
  izakayas: { id: number; name: string; description: string; tags: string[] }[];
  /** その人の旅程表（ownPlanOptionsStatement と同じ並び。名前の NULL はそのまま） */
  plans: { id: number; name: string | null }[];
};

const LISTED = `hidden = 0 AND place_id IS NOT NULL`;

/** 載せている店が1つでもあるか（3.1 の前の確かめ。0 件なら相談を始めず 503 no_izakayas） */
export async function hasListedIzakayas(db: Pick<D1Database, "prepare">): Promise<boolean> {
  const row = await db.prepare(`SELECT 1 AS found FROM izakayas WHERE ${LISTED} LIMIT 1`).first<{ found: number }>();
  return row !== null;
}

/** その人のその日の数え（counted = 1 の行） */
async function userDayCount(db: Pick<D1Database, "prepare">, userId: number, day: string): Promise<number> {
  const row = await db
    .prepare(`SELECT COUNT(*) AS n FROM oji_consultations WHERE user_id = ?1 AND day_jst = ?2 AND counted = 1`)
    .bind(userId, day)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/** 上限の向き（その人の数が 20 以上なら user、でなければ site。今の時刻で決め直す） */
async function limitScope(db: Pick<D1Database, "prepare">, userId: number, day: string): Promise<"user" | "site"> {
  return (await userDayCount(db, userId, day)) >= OJI_USER_DAILY_LIMIT ? "user" : "site";
}

function parseChoices(json: string): string[] {
  const value: unknown = JSON.parse(json);
  if (!Array.isArray(value) || !value.every((choice) => typeof choice === "string")) throw new Error("選択肢の記録の形が違う");
  return value;
}

/**
 * 相談を始める（3.1）。1つの文で「その人の今日の数 < 20 かつ サイトの今日の数 < 500」を確かめて行を作る
 * （上限なら limited・counted = 0 の行。ただし limited の行は1人1日1行まで）。同じ requestId の行があれば作らない（二重送信）。
 * 載せている店の確かめ（hasListedIzakayas）は、呼ぶ側がこの前にする
 */
export async function startConsultation(
  db: Db,
  args: { userId: number; requestId: string; locale: "ja" | "en"; now: Date },
): Promise<StartConsultationResult> {
  const day = dayJst(args.now);
  const now = toDbDateTime(args.now);
  const inserted = await db
    .prepare(
      `INSERT INTO oji_consultations ` +
        `(user_id, request_id, locale, status, counted, day_jst, gemini_calls, input_tokens, output_tokens, created_at, updated_at) ` +
        `SELECT ?1, ?2, ?3, CASE WHEN ok THEN 'in_progress' ELSE 'limited' END, CASE WHEN ok THEN 1 ELSE 0 END, ?4, 0, 0, 0, ?5, ?5 ` +
        `FROM (SELECT ` +
        `(SELECT COUNT(*) FROM oji_consultations WHERE user_id = ?1 AND day_jst = ?4 AND counted = 1) < ?6 ` +
        `AND (SELECT COUNT(*) FROM oji_consultations WHERE day_jst = ?4 AND counted = 1) < ?7 AS ok) ` +
        `WHERE NOT EXISTS (SELECT 1 FROM oji_consultations WHERE user_id = ?1 AND request_id = ?2) ` +
        `AND (ok OR NOT EXISTS (SELECT 1 FROM oji_consultations WHERE user_id = ?1 AND day_jst = ?4 AND status = 'limited')) ` +
        `ON CONFLICT (user_id, request_id) DO NOTHING ` +
        `RETURNING id, status`,
    )
    .bind(args.userId, args.requestId, args.locale, day, now, OJI_USER_DAILY_LIMIT, OJI_SITE_DAILY_LIMIT)
    .all<{ id: number; status: OjiStatus }>();

  const created = inserted.results[0];
  if (created !== undefined) {
    if (created.status === "limited") return { kind: "limited", scope: await limitScope(db, args.userId, day) };
    return { kind: "started", consultationId: created.id };
  }

  // 行が作られなかった: 同じ requestId の行がある（二重送信）か、その日の limited の行がすでにある
  const existing = await db
    .prepare(`SELECT id, status FROM oji_consultations WHERE user_id = ?1 AND request_id = ?2`)
    .bind(args.userId, args.requestId)
    .first<{ id: number; status: OjiStatus }>();
  if (existing === null || existing.status === "limited") return { kind: "limited", scope: await limitScope(db, args.userId, day) };

  const turn = await db
    .prepare(`SELECT greeting, question, choices_json, answer_index FROM oji_consultation_turns WHERE consultation_id = ?1 AND turn_no = 1`)
    .bind(existing.id)
    .first<{ greeting: string | null; question: string; choices_json: string; answer_index: number | null }>();
  return {
    kind: "existing",
    consultationId: existing.id,
    status: existing.status,
    firstTurn:
      turn === null
        ? null
        : { greeting: turn.greeting, question: turn.question, choices: parseChoices(turn.choices_json), answered: turn.answer_index !== null },
  };
}

/**
 * 質問のやりとりを記録する（3.2 の1問目・3.4 の次の質問）。`batch()` の1回で、その人の進行中の相談にだけ、やりとりの行を足し、
 * Gemini の回数とトークンを足す。入れられたら true。ほかの人の相談・進行中でない相談では何も変えず false
 */
export async function recordTurn(
  db: Db,
  args: {
    consultationId: number;
    userId: number;
    turnNo: number;
    greeting: string | null;
    question: string;
    choices: string[];
    usage: OjiUsage;
    now: Date;
  },
): Promise<boolean> {
  const now = toDbDateTime(args.now);
  const [insertResult] = await db.batch([
    db
      .prepare(
        `INSERT INTO oji_consultation_turns (consultation_id, turn_no, greeting, question, choices_json, created_at) ` +
          `SELECT ?1, ?2, ?3, ?4, ?5, ?6 ` +
          `WHERE EXISTS (SELECT 1 FROM oji_consultations WHERE id = ?1 AND user_id = ?7 AND status = 'in_progress')`,
      )
      .bind(args.consultationId, args.turnNo, args.greeting, args.question, JSON.stringify(args.choices), now, args.userId),
    db
      .prepare(
        `UPDATE oji_consultations SET gemini_calls = gemini_calls + 1, input_tokens = input_tokens + ?1, output_tokens = output_tokens + ?2, updated_at = ?3 ` +
          `WHERE id = ?4 AND user_id = ?5 AND status = 'in_progress'`,
      )
      .bind(args.usage.inputTokens, args.usage.outputTokens, now, args.consultationId, args.userId),
  ]);
  return (insertResult?.meta.changes ?? 0) > 0;
}

/**
 * 答えを照らし合わせるために、その人の相談のやりとりと状態を読む（3.3 の読み。状態を問わない）。
 * 行が無い（その人の相談でない・無い・やりとりが無い）なら null（呼ぶ側は 404）
 */
export async function readConsultationTurns(
  db: Pick<D1Database, "prepare">,
  consultationId: number,
  userId: number,
): Promise<OjiConsultationTurns | null> {
  const rows = (
    await db
      .prepare(
        `SELECT t.turn_no, t.question, t.choices_json, t.answer_index, c.locale, c.gemini_calls, c.status ` +
          `FROM oji_consultation_turns t JOIN oji_consultations c ON c.id = t.consultation_id ` +
          `WHERE c.id = ?1 AND c.user_id = ?2 ORDER BY t.turn_no`,
      )
      .bind(consultationId, userId)
      .all<{
        turn_no: number;
        question: string;
        choices_json: string;
        answer_index: number | null;
        locale: string;
        gemini_calls: number;
        status: OjiStatus;
      }>()
  ).results;
  const first = rows[0];
  if (first === undefined) return null;
  return {
    status: first.status,
    locale: first.locale === "en" ? "en" : "ja",
    geminiCalls: first.gemini_calls,
    turns: rows.map((row) => ({
      turnNo: row.turn_no,
      question: row.question,
      choices: parseChoices(row.choices_json),
      answerIndex: row.answer_index,
    })),
  };
}

/**
 * 答えを記録する（3.3 の書き）。その人の進行中の相談の、まだ答えていないやりとりにだけ書く。書けたら true。
 * 変わった行が 0（二重送信・答え済み・ほかの人の相談・終わった相談）なら false（呼ぶ側は 409）
 */
export async function recordAnswer(
  db: Pick<D1Database, "prepare">,
  args: { consultationId: number; userId: number; turnNo: number; choice: number; now: Date },
): Promise<boolean> {
  const result = await db
    .prepare(
      `UPDATE oji_consultation_turns SET answer_index = ?1, answered_at = ?2 ` +
        `WHERE consultation_id = ?3 AND turn_no = ?4 AND answer_index IS NULL ` +
        `AND EXISTS (SELECT 1 FROM oji_consultations WHERE id = ?3 AND user_id = ?5 AND status = 'in_progress')`,
    )
    .bind(args.choice, toDbDateTime(args.now), args.consultationId, args.turnNo, args.userId)
    .run();
  return (result.meta.changes ?? 0) > 0;
}

type ShopRow = { id: number; name: string; description: string | null };
type TagRow = { izakaya_id: number; name: string };
type PlanOptionRow = { id: number; name: string | null };

/**
 * おすすめの材料を読む（3.5・3.7）。載せている店（番号・店名・紹介文・タグの名前）と、その人の旅程表（F5 の ownPlanOptionsStatement）を、
 * `batch()` の1回（3文）で読む。紹介文は切らずに返す（80 字で切るのは prompt.server.ts）
 */
export async function readRecommendSources(db: Db, userId: number): Promise<OjiRecommendSources> {
  const [shopResult, tagResult, planResult] = await db.batch([
    db.prepare(`SELECT id, name, description FROM izakayas WHERE ${LISTED} ORDER BY sort_order, id`),
    db.prepare(
      `SELECT it.izakaya_id, t.name FROM izakaya_tags it JOIN tags t ON t.id = it.tag_id JOIN izakayas i ON i.id = it.izakaya_id ` +
        `WHERE i.hidden = 0 AND i.place_id IS NOT NULL ORDER BY t.sort_order, t.id`,
    ),
    ownPlanOptionsStatement(db, userId),
  ]);
  const tagsByShop = new Map<number, string[]>();
  for (const row of tagResult!.results as TagRow[]) {
    const list = tagsByShop.get(row.izakaya_id);
    if (list) list.push(row.name);
    else tagsByShop.set(row.izakaya_id, [row.name]);
  }
  return {
    izakayas: (shopResult!.results as ShopRow[]).map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description ?? "",
      tags: tagsByShop.get(row.id) ?? [],
    })),
    plans: (planResult!.results as PlanOptionRow[]).map((row) => ({ id: row.id, name: row.name })),
  };
}

/**
 * すすめた店を記録し、相談を recommended にする（3.5）。`batch()` の1回で、その人の進行中の相談にだけ、すすめた店の行（出した順）を足し、
 * 状態と Gemini の回数とトークンを書き換える。picks は検査（R-06）で載っている店に絞ったもの。書けたら true、ほかの人の相談・進行中でない相談では false
 */
export async function recordRecommendations(
  db: Db,
  args: { consultationId: number; userId: number; picks: { izakayaId: number; reason: string }[]; usage: OjiUsage; now: Date },
): Promise<boolean> {
  const now = toDbDateTime(args.now);
  const inserts = args.picks.map((pick, position) =>
    db
      .prepare(
        `INSERT INTO oji_recommendations (consultation_id, izakaya_id, position, reason, created_at) ` +
          `SELECT ?1, ?2, ?3, ?4, ?5 ` +
          `WHERE EXISTS (SELECT 1 FROM oji_consultations WHERE id = ?1 AND user_id = ?6 AND status = 'in_progress')`,
      )
      .bind(args.consultationId, pick.izakayaId, position, pick.reason, now, args.userId),
  );
  // 状態の更新は最後（先に変えると、すすめた店の行の条件〈進行中〉に当たらなくなる）
  const update = db
    .prepare(
      `UPDATE oji_consultations SET status = 'recommended', gemini_calls = gemini_calls + 1, ` +
        `input_tokens = input_tokens + ?1, output_tokens = output_tokens + ?2, updated_at = ?3 ` +
        `WHERE id = ?4 AND user_id = ?5 AND status = 'in_progress'`,
    )
    .bind(args.usage.inputTokens, args.usage.outputTokens, now, args.consultationId, args.userId);
  const results = await db.batch([...inserts, update]);
  return (results.at(-1)?.meta.changes ?? 0) > 0;
}

/**
 * 相談を失敗・断りで終える（3.6）。その人の進行中の相談だけを failed か rejected にし、Gemini の回数（呼んだなら 1）とトークンを足す。
 * 変えられたら true
 */
export async function endConsultation(
  db: Pick<D1Database, "prepare">,
  args: { consultationId: number; userId: number; status: "failed" | "rejected"; geminiCalls: 0 | 1; usage: OjiUsage; now: Date },
): Promise<boolean> {
  const result = await db
    .prepare(
      `UPDATE oji_consultations SET status = ?1, gemini_calls = gemini_calls + ?2, input_tokens = input_tokens + ?3, ` +
        `output_tokens = output_tokens + ?4, updated_at = ?5 ` +
        `WHERE id = ?6 AND user_id = ?7 AND status = 'in_progress'`,
    )
    .bind(args.status, args.geminiCalls, args.usage.inputTokens, args.usage.outputTokens, toDbDateTime(args.now), args.consultationId, args.userId)
    .run();
  return (result.meta.changes ?? 0) > 0;
}

/**
 * Gemini を呼んだ後（費用がかかった後）に記録が書けなかったときの後始末（3.6a。research.md R-10）。その人の相談に、Gemini の回数と
 * トークンを足し、まだ進行中なら failed にする（ほかの要求がすでに終えた相談は、状態を変えずに回数とトークンだけを足す）。
 * 失敗で終えるとき（3.6 の failed）も、これを使う（ほかの要求が先に終えていても、使った分を残すため）。変えられたら true
 */
export async function settleConsultation(
  db: Pick<D1Database, "prepare">,
  args: { consultationId: number; userId: number; geminiCalls: 0 | 1; usage: OjiUsage; now: Date },
): Promise<boolean> {
  const result = await db
    .prepare(
      `UPDATE oji_consultations SET status = CASE WHEN status = 'in_progress' THEN 'failed' ELSE status END, ` +
        `gemini_calls = gemini_calls + ?1, input_tokens = input_tokens + ?2, output_tokens = output_tokens + ?3, updated_at = ?4 ` +
        `WHERE id = ?5 AND user_id = ?6`,
    )
    .bind(args.geminiCalls, args.usage.inputTokens, args.usage.outputTokens, toDbDateTime(args.now), args.consultationId, args.userId)
    .run();
  return (result.meta.changes ?? 0) > 0;
}
