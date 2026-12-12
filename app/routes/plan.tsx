// 旅程表の詳細（`/plans/:id`）（specs/005-plans の spec.md の US1、contracts/http.md の R13、contracts/screens.md の「共通」「詳細」、
// research.md R-01・R-03・S-07・S-09・S-10・R-16、data-model.md の 3「詳細」・4、tasks.md T022）。US1 は loader だけ（更新・削除の action は US4 で足す）。
// - loader: `:id` を `parseId` で読み（`^[1-9][0-9]{0,8}$` だけ）→ null なら 404 → `getPlanDetail` → 無ければ 404。
//   非公開で持ち主でない人（未ログインを含む）は、中身を返さずに 302 `/plans?locale=<言語>` と Cookie の知らせ（alert・plans_public_false。S-07）。
//   持ち主かは、旅程表の user_id とログイン中のユーザー（root の middleware の userContext）で決める（要求の値から読まない）。
//   ブラウザに渡す値は plan（id・name・description・isPublic・mine）・items・maps（ブラウザ用キーだけ）。持ち主の番号（user_id）は渡さない。
//   載せていない店の place_id も渡さない（getPlanDetail が null にする）
// - 画面: 見出し（h1）は旅程表名（名前が無ければ「名前なし」の斜体）。説明（あれば。文字のまま。white-space: pre-line で改行を保つ。dangerouslySetInnerHTML を使わない）。
//   持ち主には「居酒屋を追加」（US2。居酒屋一覧へのリンク）と、並べ替えの説明（US3。plans.show.description）。店のカードの並び（PlanItemList。持ち主は並べ替え・外す、
//   ほかの人は読むだけ）。<head> は F1 のまま（旅程表名と説明は入れない。R-16）
// - shouldRevalidate: 並べ替えの送信（PATCH /izakaya_plans/<番号>/reorder）の後は、詳細の loader を呼び直さない（R-06）。店を外す（DELETE /izakaya_plans/<番号>）の後や、
//   409 の読み直し（revalidate()）は、既定のまま
import { env } from "cloudflare:workers";
import { redirect, type ShouldRevalidateFunctionArgs } from "react-router";

import type { Route } from "./+types/plan";
import { LocaleLink } from "~/components/locale-link";
import { PlanItemList } from "~/components/plan-item-list";
import { PlanName } from "~/components/plan-name";
import { Button } from "~/components/ui/button";
import { getLocale, useT, withLocale } from "~/i18n";
import { userContext } from "~/lib/auth/user-context";
import { getMapsConfig } from "~/lib/env.server";
import { serializeFlash } from "~/lib/flash.server";
import { parseId } from "~/lib/izakaya-search";
import { getPlanDetail } from "~/lib/plans.server";
import { isReorderSubmission } from "~/lib/plans/rules";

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

  const maps = getMapsConfig();
  const { plan } = detail;
  return {
    plan: { id: plan.id, name: plan.name, description: plan.description, isPublic: plan.isPublic, mine },
    items: detail.items,
    maps: maps === null ? null : { browserKey: maps.browserKey },
  };
}

/** 並べ替えの送信の後は、詳細の loader を呼び直さない（画面の順は、ブラウザの中で持つ。R-06）。ほかは既定のまま */
export function shouldRevalidate({ formMethod, formAction, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs): boolean {
  if (isReorderSubmission(formMethod, formAction)) return false;
  return defaultShouldRevalidate;
}

export default function Plan({ loaderData }: Route.ComponentProps) {
  const t = useT();
  const { plan, items, maps } = loaderData;
  return (
    <main className="mx-auto w-full max-w-6xl space-y-4 px-4 py-6">
      <h1 className="text-2xl leading-snug font-bold break-words">
        <PlanName name={plan.name} />
      </h1>
      {plan.description !== null && plan.description.trim() !== "" && (
        <p data-testid="plan-description" className="break-words whitespace-pre-line">
          {plan.description}
        </p>
      )}
      {/* 持ち主の欄。「居酒屋を追加」は居酒屋一覧へのリンク（旅程表に店を足す導線。US2）。並べ替えの説明（US3。ここだけで足す）。公開設定・X への投稿は US5 で足す */}
      {plan.mine && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button asChild variant="outline" size="lg" className="h-11 px-4">
            <LocaleLink to="/izakayas">{t.plans.show.add_izakaya}</LocaleLink>
          </Button>
          {items.length > 0 && <p className="text-sm text-muted-foreground">{t.plans.show.description}</p>}
        </div>
      )}
      {items.length > 0 && <PlanItemList items={items} maps={maps} mine={plan.mine} />}
    </main>
  );
}
