// 旅程表の詳細（`/plans/:id`）（specs/005-plans の spec.md の US1、contracts/http.md の R13、contracts/screens.md の「共通」「詳細」、
// research.md R-01・R-03・S-05・S-07・S-09・S-10・R-16、data-model.md の 3「詳細」「更新」「削除」・4、tasks.md T022・T047）。US1 は loader、US4 は action（更新・削除）を足す。
// - loader: `:id` を `parseId` で読み（`^[1-9][0-9]{0,8}$` だけ）→ null なら 404 → `getPlanDetail` → 無ければ 404。
//   非公開で持ち主でない人（未ログインを含む）は、中身を返さずに 302 `/plans?locale=<言語>` と Cookie の知らせ（alert・plans_public_false。S-07）。
//   持ち主かは、旅程表の user_id とログイン中のユーザー（root の middleware の userContext）で決める（要求の値から読まない）。
//   ブラウザに渡す値は plan（id・name・description・isPublic・mine）・items（id・izakayaId・name・listed）だけ。持ち主の番号（user_id）は渡さない。
//   F17（specs/017-plan-card-plain の FR-002、research.md の S-02・R-03。差分台帳 C-035）: 店のカードに写真を出さないので、Maps の設定（ブラウザ用キー）を返さず、
//   店の place_id も（載せている店も）渡さない。getPlanDetail は変えず、ここで外す
// - 画面: 見出し（h1）は旅程表名（名前が無ければ「名前なし」の斜体）。説明（あれば。文字のまま。white-space: pre-line で改行を保つ。dangerouslySetInnerHTML を使わない）。
//   持ち主には公開設定（US5。「他の人に公開する: 公開か非公開」）と、公開中なら「Xに投稿」（US5。buildXShareUrl。オリジンは root の loader の値。target="_blank"・rel="noopener noreferrer"）、
//   「居酒屋を追加」（US2。居酒屋一覧へのリンク）と、並べ替えの説明（US3。plans.show.description）。店のカードの並び（PlanItemList。持ち主は並べ替え・外す、
//   ほかの人は読むだけ）。<head> は F1 のまま（旅程表名と説明は入れない。R-16）
// - action（R15・R16。US4）: 方法の確かめ（PATCH・PUT・POST は更新、DELETE は削除、ほかは 404。ログインの確かめより先）→ requireUser（未ログインは何も変えずに /login へ。
//   更新の戻り先は編集の画面、削除の戻り先は一覧）→ `:id`（`^[1-9][0-9]{0,8}$` だけ。ほかは 404）→
//   更新: getOwnPlan（持ち主の条件は文の中。他人・無い番号は 404 で、検証に通らない値でも 404 が先）→ 本文から plan[name]・plan[public]・plan[description] だけを読み、検証
//   （通らなければ 422 の { failure: "validation", values, reasons }。何も変えない。この画面が、入れた値の入った編集のフォームを描く。URL は /plans/<番号> のまま）→ updatePlan
//   （持ち主の条件つき。0 行なら 404）→ 303 /plans/<番号>?locale=<言語> と知らせ（notice・plans_update_success）。
//   削除: F2 の deletePlan（旅程表の店 → 旅程表を1つの batch()。両方に持ち主の条件）。消えなければ（他人・無い番号）404 → 303 /plans?locale=<言語> と知らせ（success・plans_destroy_success）。
//   持ち主はログイン中のユーザーだけ（本文の plan[user_id] などは読まない）。D1 の失敗は捕まえずに投げる（F1 の 500 のエラーページ）。ログに項目を足さない
// - F14（specs/014-in-page-actions の research.md R-02。差分台帳 C-036）: 削除の本文に inline=1 があるとき（旅程表一覧の DeleteButton）は、移さずに値で返す。
//   消せたら 200 の { ok: true }（Cookie の知らせは付けない）。未ログインは 401 の { ok: false, error: "unauthenticated" }、形が合わない・他人の・無い番号は
//   404 の { ok: false, error: "not_found" }（投げない）。inline が無い削除と、更新は今までどおり（更新は inline を読まない）
// - shouldRevalidate: 並べ替えの送信（PATCH /izakaya_plans/<番号>/reorder）の後は、詳細の loader を呼び直さない（R-06）。店を外す（DELETE /izakaya_plans/<番号>）の後や、
//   409 の読み直し（revalidate()）は、既定のまま
// - F9（specs/009-design-refresh の contracts/screens.md の 9、FR-015、tasks.md T032）: 構成・文言・操作は今のまま。見出し（h1）の書体と太さは base の層（font-bold は付けない）
import { env } from "cloudflare:workers";
import { data, redirect, type ShouldRevalidateFunctionArgs, useRouteLoaderData } from "react-router";

import type { Route } from "./+types/plan";
import type { loader as rootLoader } from "~/root";
import { LocaleLink } from "~/components/locale-link";
import { PlanForm } from "~/components/plan-form";
import { PlanItemList } from "~/components/plan-item-list";
import { PlanName } from "~/components/plan-name";
import { Button } from "~/components/ui/button";
import { getLocale, useLocale, useT, withLocale } from "~/i18n";
import { recallOrLoad, useRememberForBack } from "~/lib/back-cache";
import { isFailedActionResult, isGoneActionResult, runServerActionOnSamePage } from "~/lib/action-failure";
import { requireUser } from "~/lib/auth/require-user.server";
import { readInline } from "~/lib/favorites-request.server";
import { userContext } from "~/lib/auth/user-context";
import { serializeFlash } from "~/lib/flash.server";
import { parseId } from "~/lib/izakaya-search";
import { deletePlan } from "~/lib/plan-deletion.server";
import { getOwnPlan, getPlanDetail, updatePlan } from "~/lib/plans.server";
import { readPlanForm } from "~/lib/plans-request.server";
import { buildXShareUrl, isReorderSubmission, planDisplayName, validatePlanForm } from "~/lib/plans/rules";

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const id = parseId(params.id);
  if (id === null) throw new Response(null, { status: 404 });
  const detail = await getPlanDetail(env.DB, id);
  if (detail === null) throw new Response(null, { status: 404 });

  const user = context.get(userContext);
  const mine = user !== null && user.id === detail.plan.userId;
  if (!detail.plan.isPublic && !mine) {
    // 非公開の旅程表は、持ち主だけが開ける。ほかの人（未ログインを含む）は、中身を返さずに一覧へ移す（言語を保つ）
    throw redirect(withLocale("/plans", getLocale(new URL(request.url))), {
      status: 302,
      headers: { "Set-Cookie": serializeFlash({ type: "alert", key: "plans_public_false" }) },
    });
  }

  const { plan } = detail;
  return {
    plan: { id: plan.id, name: plan.name, description: plan.description, isPublic: plan.isPublic, mine },
    // place_id は渡さない（F17。写真の部品を作らないので使わない）
    items: detail.items.map(({ id, izakayaId, name, listed }) => ({ id, izakayaId, name, listed })),
  };
}

const UPDATE_METHODS = new Set(["PATCH", "PUT", "POST"]);

export async function action({ request, params, context }: Route.ActionArgs) {
  // 受けない方法は 404（ログインの確かめより前。未ログインでも 404）
  const method = request.method.toUpperCase();
  const isUpdate = UPDATE_METHODS.has(method);
  if (!isUpdate && method !== "DELETE") throw new Response(null, { status: 404 });

  const locale = getLocale(new URL(request.url));
  // 画面を移らない削除（F14）。更新の本文は readPlanForm が読むので、ここでは削除のときだけ読む
  if (!isUpdate && (await readInline(request))) return destroyInline(context, parseId(params.id));
  const id = parseId(params.id);
  // 未ログインの戻り先: 更新は編集の画面、削除は一覧（番号の形が合わないときは、番号を戻り先に使わない）
  const returnTo = isUpdate && id !== null ? withLocale(`/plans/${id}/edit`, locale) : withLocale("/plans", locale);
  const user = requireUser(context, request, returnTo);
  if (id === null) throw new Response(null, { status: 404 });

  if (!isUpdate) {
    // 持ち主の条件は deletePlan の文の中。消えなければ（他人・無い番号）何も消えていない
    const { deleted } = await deletePlan(env.DB, { planId: id, userId: user.id });
    if (!deleted) throw new Response(null, { status: 404 });
    return redirect(withLocale("/plans", locale), {
      status: 303,
      headers: { "Set-Cookie": serializeFlash({ type: "success", key: "plans_destroy_success" }) },
    });
  }

  // 他人の旅程表・無い番号は、検証より先に 404（存在を明かさない）
  if ((await getOwnPlan(env.DB, user.id, id)) === null) throw new Response(null, { status: 404 });

  const body = await readPlanForm(request);
  const result = validatePlanForm(body);
  if (!result.ok) {
    return data(
      {
        failure: "validation" as const,
        values: { name: body.name, isPublic: body.isPublic === "1", description: body.description },
        reasons: result.reasons,
      },
      { status: 422 },
    );
  }

  // 書く文も持ち主の条件を持つ。0 行（確かめた後に消えた・持ち主が替わった）は 404
  if (!(await updatePlan(env.DB, user.id, id, result.value, new Date()))) throw new Response(null, { status: 404 });
  return redirect(withLocale(`/plans/${id}`, locale), {
    status: 303,
    headers: { "Set-Cookie": serializeFlash({ type: "notice", key: "plans_update_success" }) },
  });
}

/** 画面を移らない削除（F14。research.md R-02）。値で返し、移さない・投げない（D1 の失敗は投げる） */
async function destroyInline(context: Route.ActionArgs["context"], id: number | null) {
  const user = context.get(userContext);
  if (user === null) return data({ ok: false as const, error: "unauthenticated" as const }, { status: 401 });
  const deleted = id !== null && (await deletePlan(env.DB, { planId: id, userId: user.id })).deleted;
  if (!deleted) return data({ ok: false as const, error: "not_found" as const }, { status: 404 });
  return data({ ok: true as const });
}

/**
 * 通信とサーバーの失敗を、投げずに { ok: false, error } の値で返す（specs/007-error-notices の research.md R-03）。
 * 成功の転送が今の画面と同じとき（旅程表一覧の削除 → 旅程表一覧）は、今の <Form> と同じく履歴を置き換える（runServerActionOnSamePage）
 */
export const clientAction = ({ serverAction }: Route.ClientActionArgs) => runServerActionOnSamePage(serverAction);

/**
 * 並べ替えの送信の後は、詳細の loader を呼び直さない（画面の順は、ブラウザの中で持つ。R-06）。
 * 送った結果が失敗の値（通信・サーバー・ログイン）のときも読み直さない（F7 の research.md R-03）。ほかは既定のまま
 */
export function shouldRevalidate({ formMethod, formAction, actionResult, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs): boolean {
  if (isReorderSubmission(formMethod, formAction)) return false;
  if (isFailedActionResult(actionResult)) return false;
  // 店を外すで「すでに無い」（404）のときも、読み直して消えた店を外す（F14）
  if (isGoneActionResult(actionResult)) return true;
  return defaultShouldRevalidate;
}

/**
 * 戻る・進むで来たときは、前に読んだ値をタブのメモリから出し、サーバーへ読みに行かない（F19。specs/019-back-cache の research.md R-03）。
 * ほか（新しく開いた・送信の後の読み直し・30分を過ぎた）は、今までの loader を呼ぶ。最初の表示はサーバーの値のまま（hydrate は付けない）
 */
export async function clientLoader({ request, serverLoader }: Route.ClientLoaderArgs) {
  return recallOrLoad("plan", request, serverLoader);
}

export default function Plan({ loaderData, actionData }: Route.ComponentProps) {
  // 描いた後に、この履歴の位置の値として持つ（F19。R-02）
  useRememberForBack("plan", loaderData);
  const t = useT();
  const locale = useLocale();
  const { plan, items } = loaderData;
  // 「Xに投稿」の URL のオリジンは、要求の値ではなく root の loader の値を使う（R-10。staging と本番で違う）
  const origin = useRouteLoaderData<typeof rootLoader>("root")?.origin;

  // 更新の検証に通らなかったとき（422）は、入れた値の入った編集のフォームを描く（読み直すと、詳細に戻る）。持ち主の確かめは済んでいる（action が先に 404）
  if (actionData && "failure" in actionData) {
    return (
      <main className="mx-auto w-full max-w-xl px-4 py-6">
        <PlanForm
          action={withLocale(`/plans/${plan.id}`, locale)}
          operation="plan_update"
          defaultValues={actionData.values}
          multiline
          reasons={actionData.reasons}
          submitLabel={t.plans.edit.submit}
          backLabel={t.plans.edit.back}
        />
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-6xl space-y-4 px-4 py-6">
      <h1 className="text-2xl leading-snug break-words">
        <PlanName name={plan.name} />
      </h1>
      {plan.description !== null && plan.description.trim() !== "" && (
        <p data-testid="plan-description" className="break-words whitespace-pre-line">
          {plan.description}
        </p>
      )}
      {/* 持ち主の欄。公開設定と、公開中なら「Xに投稿」（US5。FR-021。非公開の旅程表と持ち主でない人には出さない）。
          「居酒屋を追加」は居酒屋一覧へのリンク（旅程表に店を足す導線。US2）。並べ替えの説明（US3。ここだけで足す） */}
      {plan.mine && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p data-testid="plan-public" className="text-sm">
            {t.plans.show.public}: {plan.isPublic ? t.plans.show.public_true : t.plans.show.public_false}
          </p>
          {plan.isPublic && origin && (
            <Button asChild variant="outline" size="lg" className="h-11 px-4">
              <a
                href={buildXShareUrl({
                  origin,
                  planId: plan.id,
                  locale,
                  displayName: planDisplayName(plan.name, t.plans.untitled).text,
                  message: t.plans.show.x_message,
                })}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t.plans.show.x_share}
              </a>
            </Button>
          )}
          <Button asChild variant="outline" size="lg" className="h-11 px-4">
            <LocaleLink to="/izakayas">{t.plans.show.add_izakaya}</LocaleLink>
          </Button>
          {items.length > 0 && <p className="text-sm text-muted-foreground">{t.plans.show.description}</p>}
        </div>
      )}
      {items.length > 0 && <PlanItemList key={plan.id} items={items} mine={plan.mine} />}
    </main>
  );
}
