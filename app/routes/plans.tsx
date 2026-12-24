// 旅程表一覧（`/plans`）と作成（action）（specs/005-plans の spec.md の US1、contracts/http.md の R10・R12・「作成」、contracts/screens.md の「旅程表一覧」「作成と編集」、
// research.md R-01・R-03・R-08・S-04、data-model.md の 3・4、tasks.md T022）。
// - loader（R10）: 公開中の旅程表と、ログイン中なら自分の旅程表を、作った日時の新しい順に返す。ログイン中かは root の middleware の userContext（要求の値から読まない）。
//   読むクエリは locale だけ（ほかは読まない）。ブラウザに渡す値は plans（id・name・mine・coverPlaceId・itemCount）・isLoggedIn・maps（ブラウザ用キーだけ）。持ち主の番号は渡さない
// - action（R12）: POST 以外は 404（ログインの確かめより前）→ requireUser（未ログインは何も作らずに /login へ。戻り先は作成の画面）→ 本文から plan[name]・plan[public]・
//   plan[description] だけを読む（plan[user_id] などは読まない）→ 検証（app/lib/plans/rules.ts）→ 作成。持ち主はログイン中のユーザーだけ。
//   通らなければ 422 の { failure: "validation", values, reasons }（何も作らない。この画面が、入れた値の入った作成のフォームを描く。URL は /plans のまま）。
//   作れたら 303 で /plans/<新しい番号>?locale=<言語> と Cookie の知らせ（notice・plans_create_success）
// - 画面: 上に「旅程表を作成」（ログイン中。作成の画面へのリンク）か「旅程表を作成(Googleログイン)」（未ログイン。F9 から /login へのふつうのリンクで、/login でログインした後に作成の画面へ移る。S-04、
//   specs/009-design-refresh の FR-020・tasks.md T031）。
//   続けてカードの並び（1〜3列。0 件なら何も出さない）。旅程表一覧には見出し（h1）を足さない（現行に無い。R-16）
// - 改善点の洗い出しの 9（2026-12-24 Nao「対応する」。差分台帳 C-048）: カードの並びを「自分の旅程表」（ログイン中の自分のもの。非公開を含む）と
//   「みんなの旅程表」（ほかの人の公開中のもの）の2つの節に分け、それぞれ見出し（h2）を付ける（カードの見出しは h3）。並びはどちらも作った日時の新しい順のまま。
//   カードのない節は出さない（未ログインは「みんなの旅程表」だけ）。カードに店の数（itemCount）を出す
import { env } from "cloudflare:workers";
import { data, redirect, type ShouldRevalidateFunctionArgs } from "react-router";

import type { Route } from "./+types/plans";
import { ActionRoutePreload } from "~/components/action-route-preload";
import { LocaleLink } from "~/components/locale-link";
import { LoginStartButton } from "~/components/login-button";
import { PlanCard } from "~/components/plan-card";
import { PlanForm } from "~/components/plan-form";
import { Button } from "~/components/ui/button";
import { getLocale, useLocale, useT, withLocale } from "~/i18n";
import { recallOrLoad, useRememberForBack } from "~/lib/back-cache";
import { isFailedActionResult, isGoneActionResult, runServerAction } from "~/lib/action-failure";
import { requireUser } from "~/lib/auth/require-user.server";
import { userContext } from "~/lib/auth/user-context";
import { getMapsConfig } from "~/lib/env.server";
import { serializeFlash } from "~/lib/flash.server";
import { createPlan, listPlans } from "~/lib/plans.server";
import { readPlanForm } from "~/lib/plans-request.server";
import { validatePlanForm } from "~/lib/plans/rules";

export async function loader({ context }: Route.LoaderArgs) {
  const user = context.get(userContext);
  const plans = await listPlans(env.DB, user?.id ?? null);
  const maps = getMapsConfig();
  return { plans, isLoggedIn: user !== null, maps: maps === null ? null : { browserKey: maps.browserKey } };
}

export async function action({ request, context }: Route.ActionArgs) {
  // 受けない方法は 404（ログインの確かめより前。未ログインでも 404）
  if (request.method.toUpperCase() !== "POST") throw new Response(null, { status: 404 });

  const locale = getLocale(new URL(request.url));
  const user = requireUser(context, request, withLocale("/plans/new", locale));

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

  const id = await createPlan(env.DB, user.id, result.value, new Date());
  return redirect(withLocale(`/plans/${id}`, locale), {
    status: 303,
    headers: { "Set-Cookie": serializeFlash({ type: "notice", key: "plans_create_success" }) },
  });
}

/** 通信とサーバーの失敗を、投げずに { ok: false, error } の値で返す（specs/007-error-notices の research.md R-03） */
export const clientAction = ({ serverAction }: Route.ClientActionArgs) => runServerAction(serverAction);

/** 送った結果が失敗の値（通信・サーバー・ログイン）なら読み直さない（電波が無いと読み直しも失敗するため。specs/007-error-notices の research.md R-03） */
export function shouldRevalidate({ actionResult, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs): boolean {
  if (isFailedActionResult(actionResult)) return false;
  // 旅程表の削除で「すでに無い」（404）のときも、読み直して消えたカードを外す（F14）
  if (isGoneActionResult(actionResult)) return true;
  return defaultShouldRevalidate;
}

/**
 * 戻る・進むで来たときは、前に読んだ値をタブのメモリから出し、サーバーへ読みに行かない（F19。specs/019-back-cache の research.md R-03）。
 * ほか（新しく開いた・送信の後の読み直し・30分を過ぎた）は、今までの loader を呼ぶ。最初の表示はサーバーの値のまま（hydrate は付けない）
 */
export async function clientLoader({ request, serverLoader }: Route.ClientLoaderArgs) {
  return recallOrLoad("plans", request, serverLoader);
}

export default function Plans({ loaderData, actionData }: Route.ComponentProps) {
  // 描いた後に、この履歴の位置の値として持つ（F19。R-02）
  useRememberForBack("plans", loaderData);
  const t = useT();
  const locale = useLocale();
  const { plans, isLoggedIn, maps } = loaderData;

  // 作成の検証に通らなかったとき（422）は、入れた値の入った作成のフォームを描く（読み直すと、一覧に戻る）
  if (actionData && "failure" in actionData) {
    return (
      <main className="mx-auto w-full max-w-xl px-4 py-6">
        <PlanForm
          action={withLocale("/plans", locale)}
          operation="plan_create"
          defaultValues={actionData.values}
          reasons={actionData.reasons}
          submitLabel={t.plans.new.submit}
          backLabel={t.plans.new.back}
        />
      </main>
    );
  }

  // 自分の旅程表と、ほかの人の公開中の旅程表に分ける（C-048。並びは loader の順のまま）
  const ownPlans = plans.filter((plan) => plan.mine);
  const otherPlans = plans.filter((plan) => !plan.mine);
  // 自分の旅程表があれば、削除の経路（clientAction がある）を先に読む（最初の送信で通信が切れても帯で知らせるため。F7 の tasks.md T039）
  const ownPlan = ownPlans[0];

  return (
    <main className="mx-auto w-full max-w-6xl space-y-4 px-4 py-6">
      {ownPlan !== undefined && <ActionRoutePreload action={withLocale(`/plans/${ownPlan.id}`, locale)} method="delete" routeId="routes/plan" />}
      {isLoggedIn ? (
        <Button asChild size="lg">
          <LocaleLink to="/plans/new">{t.plans.index.create_plan}</LocaleLink>
        </Button>
      ) : (
        <LoginStartButton returnTo={withLocale("/plans/new", locale)}>{t.plans.index.create_plan_login}</LoginStartButton>
      )}
      {ownPlans.length > 0 && <PlanSection id="plans-mine" heading={t.plans.index.mine_heading} plans={ownPlans} maps={maps} />}
      {otherPlans.length > 0 && <PlanSection id="plans-others" heading={t.plans.index.others_heading} plans={otherPlans} maps={maps} />}
    </main>
  );
}

/** 旅程表一覧の1つの節（見出しの h2 とカードの並び。C-048）。持ち主の操作（「…」）は自分の旅程表のカードだけ */
function PlanSection({
  id,
  heading,
  plans,
  maps,
}: {
  id: string;
  heading: string;
  plans: Route.ComponentProps["loaderData"]["plans"];
  maps: Route.ComponentProps["loaderData"]["maps"];
}) {
  const headingId = `${id}-heading`;
  return (
    <section data-testid={id} aria-labelledby={headingId} className="space-y-3 pt-2">
      <h2 id={headingId} className="text-xl leading-snug">
        {heading}
      </h2>
      <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {plans.map((plan) => (
          <PlanCard
            key={plan.id}
            id={plan.id}
            name={plan.name}
            coverPlaceId={plan.coverPlaceId}
            itemCount={plan.itemCount}
            maps={maps}
            ownerActions={plan.mine}
          />
        ))}
      </div>
    </section>
  );
}
