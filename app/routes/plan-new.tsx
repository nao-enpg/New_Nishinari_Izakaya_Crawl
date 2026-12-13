// 旅程表の作成の画面（`/plans/new`。specs/005-plans の contracts/http.md の R11、contracts/screens.md の「作成と編集」、tasks.md T022）。
// - loader: 要ログイン（未ログインは requireUser の 302 で /login へ。戻り先はこの URL）。値は無い
// - フォームの送り先は /plans（作成の action。app/routes/plans.tsx）。この経路に action は無い。検証に通らなかったときのフォームは、/plans の画面が描く（R-01）
import type { ShouldRevalidateFunctionArgs } from "react-router";

import type { Route } from "./+types/plan-new";
import { ActionRoutePreload } from "~/components/action-route-preload";
import { PlanForm } from "~/components/plan-form";
import { useLocale, useT, withLocale } from "~/i18n";
import { isFailedActionResult } from "~/lib/action-failure";
import { requireUser } from "~/lib/auth/require-user.server";

export function loader({ request, context }: Route.LoaderArgs) {
  requireUser(context, request);
  return null;
}

/** 送った結果が失敗の値（通信・サーバー・ログイン）なら読み直さない（電波が無いと読み直しも失敗するため。specs/007-error-notices の research.md R-03） */
export function shouldRevalidate({ actionResult, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs): boolean {
  if (isFailedActionResult(actionResult)) return false;
  return defaultShouldRevalidate;
}

export default function PlanNew() {
  const t = useT();
  const locale = useLocale();
  return (
    <main className="mx-auto w-full max-w-xl px-4 py-6">
      {/* 作成の経路（clientAction がある）を先に読む（最初の送信で通信が切れても帯で知らせるため。F7 の research.md R-03、tasks.md T039） */}
      <ActionRoutePreload action={withLocale("/plans", locale)} method="post" routeId="routes/plans" />
      <PlanForm
        action={withLocale("/plans", locale)}
        operation="plan_create"
        defaultValues={{ name: "", isPublic: false, description: "" }}
        submitLabel={t.plans.new.submit}
        backLabel={t.plans.new.back}
      />
    </main>
  );
}
