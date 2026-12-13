// 旅程表の編集の画面（`/plans/:id/edit`。specs/005-plans の spec.md の US4、contracts/http.md の R14、contracts/screens.md の「作成と編集」、
// research.md R-01・S-05、data-model.md の 3「更新」・4、tasks.md T047）。
// - loader: 要ログイン（未ログインは requireUser の 302 で /login へ。戻り先はこの URL）→ `:id` を `parseId` で読み（`^[1-9][0-9]{0,8}$` だけ。ほかは 404）→
//   getOwnPlan（持ち主の条件は文の中）。他人の旅程表（公開中を含む）・無い番号は 404（存在を明かさない）。読むだけで、何も変えない
// - ブラウザに渡す値は plan（id・name・isPublic・description）だけ。名前・説明が無い旅程表は、空の文字（空の欄）で渡す。持ち主の番号は渡さない
// - フォームの送り先は /plans/<番号>（更新の action。app/routes/plan.tsx）。この経路に action は無い。検証に通らなかったときのフォームは、/plans/<番号> の画面が描く（R-01）
import { env } from "cloudflare:workers";

import type { ShouldRevalidateFunctionArgs } from "react-router";

import type { Route } from "./+types/plan-edit";
import { ActionRoutePreload } from "~/components/action-route-preload";
import { PlanForm } from "~/components/plan-form";
import { useLocale, useT, withLocale } from "~/i18n";
import { isFailedActionResult } from "~/lib/action-failure";
import { requireUser } from "~/lib/auth/require-user.server";
import { parseId } from "~/lib/izakaya-search";
import { getOwnPlan } from "~/lib/plans.server";

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const user = requireUser(context, request);
  const id = parseId(params.id);
  if (id === null) throw new Response(null, { status: 404 });
  const plan = await getOwnPlan(env.DB, user.id, id);
  if (plan === null) throw new Response(null, { status: 404 });
  return { plan: { id: plan.id, name: plan.name ?? "", isPublic: plan.isPublic, description: plan.description ?? "" } };
}

/** 送った結果が失敗の値（通信・サーバー・ログイン）なら読み直さない（電波が無いと読み直しも失敗するため。specs/007-error-notices の research.md R-03） */
export function shouldRevalidate({ actionResult, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs): boolean {
  if (isFailedActionResult(actionResult)) return false;
  return defaultShouldRevalidate;
}

export default function PlanEdit({ loaderData }: Route.ComponentProps) {
  const t = useT();
  const locale = useLocale();
  const { plan } = loaderData;
  return (
    <main className="mx-auto w-full max-w-xl px-4 py-6">
      {/* 更新の経路（clientAction がある）を先に読む（最初の送信で通信が切れても帯で知らせるため。F7 の research.md R-03、tasks.md T039） */}
      <ActionRoutePreload action={withLocale(`/plans/${plan.id}`, locale)} method="post" routeId="routes/plan" />
      <PlanForm
        action={withLocale(`/plans/${plan.id}`, locale)}
        operation="plan_update"
        defaultValues={{ name: plan.name, isPublic: plan.isPublic, description: plan.description }}
        multiline
        submitLabel={t.plans.edit.submit}
        backLabel={t.plans.edit.back}
      />
    </main>
  );
}
