// 相談のシート（specs/010-oji-consult の contracts/screens.md の 2、contracts/http.md の 4、data-model.md の 5、research.md R-02・R-06・R-12、
// FR-002〜FR-005・FR-012、tasks.md T025）。
// - shadcn/ui の Sheet（app/components/ui/sheet.tsx。下から出る）の中身。開いたボタンと Sheet の根は app/components/oji-button.tsx
// - 開くと requestId を crypto.randomUUID() で作って useRef に持ち、POST /oji/consultations を fetch で呼ぶ（credentials: "same-origin"、
//   AbortSignal.timeout(15000)。root の loader を呼び直さない。plan の Complexity Tracking）。選択肢を押すとすぐ loading にして押せなくし、POST /oji/answers を呼ぶ
// - 何問目か（「n/3」。読み上げは「3問中n問目」）、前の質問と答えは上に小さく残す、おすすめの店名と理由
// - おすすめから「詳細を見る」（シートを閉じて店の詳細へ）と「旅程表に追加」（F5 の部品と口をそのまま使う）（US2。tasks.md T029）
// - おぢの文（あいさつ・質問・選択肢・理由）は文字としてだけ出す（React が逃がす。dangerouslySetInnerHTML を使わない。R-06）
// - 考え中は role="status" の欄（いつも置き、考え中のときだけ文を入れる。読み上げに伝わる）。絵の動きは motion-reduce で止める
// - 応答の error と通信の失敗（fetch が投げた・JSON でない応答）は error の状態にする。理由ごとの文言とログインの案内は US4（tasks.md T034）で足し、
//   ここでは失敗の1文だけを出す
// - 状態ごとの中身は、export する部品（OjiQuestionView・OjiRecommendedView・OjiErrorView）に分ける（Radix の Sheet は portal なので、
//   サーバーの描画の部品のテストでは中身が出ないため。data-model.md の 5）
// - 相談は一時的なやりとり（US3。FR-012・FR-013、tasks.md T031）: 閉じたら closed に戻し、requestId を捨てる（届いた応答も捨てる）。
//   開くたびと「もう一度相談する」で新しい requestId を作る（beginOjiSession・discardOjiSession）。画面の移動（pathname と search の変化。
//   言語の切り替えを含む）で閉じるのは、開け閉めを持つ oji-button.tsx が ojiLocationKey の変化で行う。送っている間は「もう一度相談する」も押せない
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { AddToPlanButton, AddToPlanForm } from "~/components/add-to-plan-form";
import { LocaleLink } from "~/components/locale-link";
import { Button } from "~/components/ui/button";
import { SheetContent, SheetHeader, SheetTitle } from "~/components/ui/sheet";
import { useLocale, useT, type Messages } from "~/i18n";
import { fillMessage } from "~/i18n/fill";
import { OJI_QUESTION_COUNT } from "~/lib/oji/limits";
import { cn } from "~/lib/utils";

/** シートの状態（data-model.md の 5。保存しない） */
export type OjiSheetState =
  | { kind: "closed" }
  | { kind: "login_required" }
  | { kind: "loading"; step: "start" | "answer" }
  | {
      kind: "question";
      consultationId: number;
      turn: 1 | 2 | 3;
      greeting: string | null;
      question: string;
      choices: string[];
      history: { question: string; answer: string }[];
    }
  | { kind: "recommended"; intro: string; izakayas: { id: number; name: string; reason: string }[]; plans: { id: number; name: string | null }[] }
  | {
      kind: "error";
      reason: "limited_user" | "limited_site" | "resting" | "no_izakayas" | "timeout" | "failed" | "network";
      retryAt?: string;
    };

type QuestionState = Extract<OjiSheetState, { kind: "question" }>;
type RecommendedState = Extract<OjiSheetState, { kind: "recommended" }>;
type ErrorState = Extract<OjiSheetState, { kind: "error" }>;

/** ブラウザの待ちの上限（ミリ秒。contracts/http.md の 4） */
const REQUEST_TIMEOUT_MS = 15_000;

type PostResult = { kind: "response"; status: number; body: unknown } | { kind: "network" };

/** 自サイトの口に JSON を送る。通信の失敗・時間切れ・JSON でない応答は network */
async function postJson(path: string, payload: unknown): Promise<PostResult> {
  try {
    const response = await fetch(path, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    try {
      return { kind: "response", status: response.status, body: await response.json() };
    } catch {
      return { kind: "network" };
    }
  } catch {
    return { kind: "network" };
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const isStringArray = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === "string");
const isTurn = (value: unknown): value is 1 | 2 | 3 => value === 1 || value === 2 || value === 3;

/** 失敗の応答を error の状態にする（contracts/http.md の 1 の一覧） */
function errorStateFrom(result: PostResult): ErrorState {
  if (result.kind === "network" || !isRecord(result.body)) return { kind: "error", reason: "network" };
  const body = result.body;
  switch (body.error) {
    case "limited":
      return {
        kind: "error",
        reason: body.scope === "user" ? "limited_user" : "limited_site",
        ...(typeof body.retryAt === "string" ? { retryAt: body.retryAt } : {}),
      };
    case "resting":
    case "no_izakayas":
    case "timeout":
      return { kind: "error", reason: body.error };
    default:
      return { kind: "error", reason: "failed" };
  }
}

/** 始める口の成功の応答を、1問目の状態にする。形が違えば null */
function firstQuestionFrom(body: unknown): QuestionState | null {
  if (!isRecord(body) || body.ok !== true) return null;
  const { consultationId, greeting, question, choices } = body;
  if (typeof consultationId !== "number" || typeof question !== "string" || !isStringArray(choices)) return null;
  return {
    kind: "question",
    consultationId,
    turn: 1,
    greeting: typeof greeting === "string" ? greeting : null,
    question,
    choices,
    history: [],
  };
}

/** 答える口の成功の応答を、次の質問かおすすめの状態にする。形が違えば null */
function nextStateFrom(body: unknown, previous: QuestionState, choice: number): QuestionState | RecommendedState | null {
  if (!isRecord(body) || body.ok !== true) return null;
  if (body.kind === "question") {
    const { turn, question, choices } = body;
    if (!isTurn(turn) || typeof question !== "string" || !isStringArray(choices)) return null;
    return {
      kind: "question",
      consultationId: previous.consultationId,
      turn,
      greeting: null,
      question,
      choices,
      history: [...previous.history, { question: previous.question, answer: previous.choices[choice] ?? "" }],
    };
  }
  if (body.kind === "recommended") {
    const { intro, izakayas, plans } = body;
    if (typeof intro !== "string" || !Array.isArray(izakayas) || !Array.isArray(plans)) return null;
    const shops = izakayas.filter(
      (shop): shop is { id: number; name: string; reason: string } =>
        isRecord(shop) && typeof shop.id === "number" && typeof shop.name === "string" && typeof shop.reason === "string",
    );
    const planOptions = plans.filter(
      (plan): plan is { id: number; name: string | null } => isRecord(plan) && typeof plan.id === "number" && (typeof plan.name === "string" || plan.name === null),
    );
    if (shops.length === 0) return null;
    return {
      kind: "recommended",
      intro,
      izakayas: shops.map(({ id, name, reason }) => ({ id, name, reason })),
      plans: planOptions.map(({ id, name }) => ({ id, name })),
    };
  }
  return null;
}

/**
 * 相談の区切り（data-model.md の 5。保存しない）
 * - requestId: 始める口に送る値。開いたときと「もう一度相談する」を押したときに1回作る。閉じている間は null
 * - generation: 閉じた・始め直した後に届いた応答を捨てるための番号。始めるたびと閉じるたびに進める
 */
export type OjiSession = { generation: number; requestId: string | null };

/** 閉じている（一度も開いていない）ときの区切り */
export const OJI_SESSION_CLOSED: OjiSession = { generation: 0, requestId: null };

/** 新しい相談を始める（開いたとき・「もう一度相談する」）。新しい requestId を作り、番号を進める */
export function beginOjiSession(session: OjiSession, newRequestId: () => string = () => crypto.randomUUID()): OjiSession {
  return { generation: session.generation + 1, requestId: newRequestId() };
}

/** 閉じる。requestId を捨て、番号を進める（閉じる前に送った要求の応答は、番号が合わないので捨てる。FR-012） */
export function discardOjiSession(session: OjiSession): OjiSession {
  return { generation: session.generation + 1, requestId: null };
}

/** 画面の移動を見分ける値（pathname と search。言語の切り替えは ?locale= の変化。# だけの変化は移動としない。FR-012） */
export function ojiLocationKey(location: { pathname: string; search: string; hash?: string }): string {
  return JSON.stringify([location.pathname, location.search]);
}

/** 相談の状態と、口の呼び出し（開いている間だけ動く） */
function useOjiConsultation(open: boolean) {
  const locale = useLocale();
  const [state, setState] = useState<OjiSheetState>({ kind: "closed" });
  const session = useRef<OjiSession>(OJI_SESSION_CLOSED);
  // 送っている間（loading の間）は、次の送信（選択肢・「もう一度相談する」）を受けない（二重押しを止める）
  const sending = useRef(false);

  const start = useCallback(async () => {
    session.current = beginOjiSession(session.current);
    const { generation, requestId } = session.current;
    sending.current = true;
    setState({ kind: "loading", step: "start" });
    const result = await postJson("/oji/consultations", { requestId, locale });
    if (session.current.generation !== generation) return;
    sending.current = false;
    const first = result.kind === "response" && result.status === 200 ? firstQuestionFrom(result.body) : null;
    setState(first ?? errorStateFrom(result));
  }, [locale]);

  useEffect(() => {
    if (open) {
      void start();
      return;
    }
    session.current = discardOjiSession(session.current);
    sending.current = false;
    setState({ kind: "closed" });
    // 開いたときだけ始める（言語が変わったら、画面を移るので閉じる。FR-012）
  }, [open]);

  const answer = useCallback(async (previous: QuestionState, choice: number) => {
    if (sending.current) return;
    const { generation } = session.current;
    sending.current = true;
    setState({ kind: "loading", step: "answer" });
    const result = await postJson("/oji/answers", { consultationId: previous.consultationId, turn: previous.turn, choice });
    if (session.current.generation !== generation) return;
    sending.current = false;
    const next = result.kind === "response" && result.status === 200 ? nextStateFrom(result.body, previous, choice) : null;
    setState(next ?? errorStateFrom(result));
  }, []);

  /** 「もう一度相談する」（FR-013。新しい requestId で始め直す。回数に数える） */
  const retry = useCallback(() => {
    if (sending.current) return;
    void start();
  }, [start]);

  return { state, answer, retry };
}

/** シートの中身（Sheet の根と開くボタンは oji-button.tsx。onClose はシートを閉じる。「詳細を見る」で使う） */
export function OjiSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const { state, answer, retry } = useOjiConsultation(open);
  const loading = state.kind === "loading";

  return (
    <SheetContent closeLabel={t.oji.sheet.close} aria-describedby={undefined}>
      <SheetHeader className="flex-row items-center gap-3 border-b pr-16">
        <img src="/images/oji.png" alt="" width={58} height={124} className="h-10 w-auto shrink-0" />
        <SheetTitle>{t.oji.sheet.title}</SheetTitle>
      </SheetHeader>
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4">
        {loading && (
          <div className="flex flex-1 items-center justify-center py-8">
            <img
              src="/images/oji.png"
              alt=""
              width={58}
              height={124}
              className="h-24 w-auto motion-safe:animate-pulse motion-reduce:animate-none"
            />
          </div>
        )}
        {state.kind === "question" && (
          <OjiQuestionView state={state} t={t} disabled={loading} onChoose={(choice) => void answer(state, choice)} />
        )}
        {state.kind === "recommended" && (
          <OjiRecommendedView state={state} t={t} onShowDetail={onClose} onRetry={retry} retryDisabled={loading} />
        )}
        {state.kind === "error" && <OjiErrorView state={state} t={t} />}
        {/* 考え中の知らせ（いつも置き、考え中のときだけ文を入れる） */}
        <p role="status" className={cn("text-center text-sm text-muted-foreground", !loading && "sr-only")}>
          {loading ? t.oji.sheet.thinking : ""}
        </p>
      </div>
    </SheetContent>
  );
}

/** 質問（あいさつは1問目だけ、何問目か、前の質問と答え、質問、選択肢のボタン） */
export function OjiQuestionView({
  state,
  t,
  disabled,
  onChoose,
}: {
  state: QuestionState;
  t: Messages;
  disabled: boolean;
  onChoose: (choice: number) => void;
}) {
  const values = { n: state.turn, total: OJI_QUESTION_COUNT };
  return (
    <div className="flex flex-col gap-4">
      {state.history.length > 0 && (
        <ol className="flex flex-col gap-2 text-[13px] text-muted-foreground">
          {state.history.map((item, index) => (
            <li key={index} className="flex flex-col gap-0.5">
              <span>{item.question}</span>
              <span className="text-foreground">{item.answer}</span>
            </li>
          ))}
        </ol>
      )}
      {state.greeting !== null && <p>{state.greeting}</p>}
      <p className="text-sm text-muted-foreground">
        <span aria-hidden="true">{fillMessage(t.oji.sheet.progress, values)}</span>
        <span className="sr-only">{fillMessage(t.oji.sheet.progress_label, values)}</span>
      </p>
      <p className="text-lg">{state.question}</p>
      <div className="flex flex-col gap-2">
        {state.choices.map((choice, index) => (
          <button
            key={index}
            type="button"
            disabled={disabled}
            onClick={() => onChoose(index)}
            className="min-h-11 rounded-lg border border-input bg-transparent px-4 py-2 text-left text-foreground hover:bg-input-surface disabled:pointer-events-none disabled:opacity-50"
          >
            {choice}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * おすすめ（前置き、旅程表を選ぶ欄、店ごとのカード。FR-009〜FR-011、contracts/http.md の 4、contracts/screens.md の 2、tasks.md T029）
 * - 店ごとのカード: 店名・理由・「詳細を見る」・「追加」。写真の部品（Places UI Kit）と地図は出さない（FR-009）
 * - 「詳細を見る」: その店の詳細（/izakayas/:id。LocaleLink で今の言語のまま）へのリンク。押すと onShowDetail でシートを閉じてから移る（FR-010）。
 *   読み上げの名前は「詳細を見る + 店名」（同じ名前のリンクが並ぶため。plan-card.tsx の「見る」と同じ）
 * - 「旅程表に追加」: F5 の部品（app/components/add-to-plan-form.tsx）をそのまま使い回す。新しい口を作らない（FR-011）。
 *   シートの中に旅程表を選ぶ欄（AddToPlanForm。POST /izakaya_plans?locale=<言語> への同じオリジンのふつうのフォーム）を1つ置き、
 *   店ごとの「追加」（AddToPlanButton。form 属性でその欄のフォームに結ぶ。読み上げの名前は「追加 + 店名」）で送る。
 *   旅程表を選んでいないときは、送らずに欄の下に理由を出す（AddToPlanForm の F7 の決まりのまま）。送った後は F5 の口が 303 で移す
 *   （成功は旅程表の詳細と知らせ、ログイン切れはログインの画面。シートは画面の移動で閉じる）
 * - 旅程表が無い（plans が空）ときは、欄と「追加」の代わりに、旅程表を作る画面（/plans/new）への案内
 * - 最後に「もう一度相談する」（FR-013、US3。tasks.md T031）。フォームに結ばないふつうのボタンで、押すと onRetry で新しい相談を始める。
 *   送っている間（retryDisabled）は押せない
 */
export function OjiRecommendedView({
  state,
  t,
  onShowDetail,
  onRetry,
  retryDisabled = false,
}: {
  state: RecommendedState;
  t: Messages;
  onShowDetail?: () => void;
  onRetry?: () => void;
  retryDisabled?: boolean;
}) {
  const idPrefix = useId();
  const formId = `${idPrefix}-add-to-plan`;
  const hasPlans = state.plans.length > 0;
  return (
    <section className="flex flex-col gap-3" aria-labelledby={`${idPrefix}-heading`}>
      <h3 id={`${idPrefix}-heading`} className="text-lg">
        {t.oji.sheet.recommended_heading}
      </h3>
      <p>{state.intro}</p>
      {hasPlans ? (
        <AddToPlanForm formId={formId} plans={state.plans} />
      ) : (
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm text-muted-foreground">{t.oji.sheet.no_plans}</p>
          <Button asChild variant="outline" size="lg" className="h-11 px-4">
            <LocaleLink to="/plans/new">{t.plans.index.create_plan}</LocaleLink>
          </Button>
        </div>
      )}
      <ul className="flex flex-col gap-3">
        {state.izakayas.map((shop) => {
          const headingId = `${idPrefix}-shop-${shop.id}`;
          const detailId = `${headingId}-detail`;
          return (
            <li key={shop.id}>
              <article aria-labelledby={headingId} className="flex flex-col gap-2 rounded-[20px] border bg-background p-4">
                <h4 id={headingId} className="font-heading text-base break-words">
                  {shop.name}
                </h4>
                <p data-oji-reason="" className="text-sm text-muted-foreground">
                  {shop.reason}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button asChild variant="outline" size="lg" className="h-11 px-4">
                    <LocaleLink to={`/izakayas/${shop.id}`} onClick={onShowDetail} aria-labelledby={`${detailId} ${headingId}`}>
                      <span id={detailId}>{t.oji.sheet.show_detail}</span>
                    </LocaleLink>
                  </Button>
                  {hasPlans && <AddToPlanButton formId={formId} izakayaId={shop.id} headingId={headingId} />}
                </div>
              </article>
            </li>
          );
        })}
      </ul>
      <Button type="button" variant="outline" size="lg" className="h-11 self-start px-4" disabled={retryDisabled} onClick={onRetry}>
        {t.oji.sheet.retry}
      </Button>
    </section>
  );
}

/** 失敗の知らせ（理由ごとの文言は US4 で足す。ここでは失敗の1文だけ） */
export function OjiErrorView({ t }: { state: ErrorState; t: Messages }) {
  return (
    <p role="alert" className="text-destructive">
      {t.oji.sheet.failed}
    </p>
  );
}
