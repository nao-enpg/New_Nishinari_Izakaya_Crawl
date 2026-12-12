// 旅程表の作成の画面（`/plans/new`。specs/005-plans の contracts/http.md の R11、contracts/screens.md の「作成と編集」、tasks.md T022）。
// - loader: 要ログイン（未ログインは requireUser の 302 で /login へ。戻り先はこの URL）。値は無い
// - フォームの送り先は /plans（作成の action。app/routes/plans.tsx）。この経路に action は無い。検証に通らなかったときのフォームは、/plans の画面が描く（R-01）
import type { Route } from "./+types/plan-new";
import { PlanForm } from "~/components/plan-form";
import { useLocale, useT, withLocale } from "~/i18n";
import { requireUser } from "~/lib/auth/require-user.server";

export function loader({ request, context }: Route.LoaderArgs) {
  requireUser(context, request);
  return null;
}

export default function PlanNew() {
  const t = useT();
  const locale = useLocale();
  return (
    <main className="mx-auto w-full max-w-xl px-4 py-6">
      <PlanForm
        action={withLocale("/plans", locale)}
        defaultValues={{ name: "", isPublic: false, description: "" }}
        submitLabel={t.plans.new.submit}
        backLabel={t.plans.new.back}
      />
    </main>
  );
}
