// 旅程表の編集の画面（`/plans/:id/edit`。specs/005-plans の spec.md の US4、contracts/http.md の R14、contracts/screens.md の「作成と編集」、
// research.md R-01・S-05、data-model.md の 3「更新」・4、tasks.md T047）。
// - loader: 要ログイン（未ログインは requireUser の 302 で /login へ。戻り先はこの URL）→ `:id` を `parseId` で読み（`^[1-9][0-9]{0,8}$` だけ。ほかは 404）→
//   getOwnPlan（持ち主の条件は文の中）。他人の旅程表（公開中を含む）・無い番号は 404（存在を明かさない）。読むだけで、何も変えない
// - ブラウザに渡す値は plan（id・name・isPublic・description）だけ。名前・説明が無い旅程表は、空の文字（空の欄）で渡す。持ち主の番号は渡さない
// - フォームの送り先は /plans/<番号>（更新の action。app/routes/plan.tsx）。この経路に action は無い。検証に通らなかったときのフォームは、/plans/<番号> の画面が描く（R-01）
import { env } from "cloudflare:workers";

import type { Route } from "./+types/plan-edit";
import { PlanForm } from "~/components/plan-form";
import { useLocale, useT, withLocale } from "~/i18n";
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

export default function PlanEdit({ loaderData }: Route.ComponentProps) {
  const t = useT();
  const locale = useLocale();
  const { plan } = loaderData;
  return (
    <main className="mx-auto w-full max-w-xl px-4 py-6">
      <PlanForm
        action={withLocale(`/plans/${plan.id}`, locale)}
        defaultValues={{ name: plan.name, isPublic: plan.isPublic, description: plan.description }}
        multiline
        submitLabel={t.plans.edit.submit}
        backLabel={t.plans.edit.back}
      />
    </main>
  );
}
