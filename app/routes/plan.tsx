// 旅程表の詳細（`/plans/:id`）（specs/005-plans の spec.md の US1、contracts/http.md の R13、contracts/screens.md の「共通」「詳細」、
// research.md R-01・R-03・S-05・S-07・S-09・S-10・R-16、data-model.md の 3「詳細」「更新」「削除」・4、tasks.md T022・T047）。US1 は loader、US4 は action（更新・削除）を足す。
// - loader: `:id` を `parseId` で読み（`^[1-9][0-9]{0,8}$` だけ）→ null なら 404 → `getPlanDetail` → 無ければ 404。
//   非公開で持ち主でない人（未ログインを含む）は、中身を返さずに 302 `/plans?locale=<言語>` と Cookie の知らせ（alert・plans_public_false。S-07）。
//   持ち主かは、旅程表の user_id とログイン中のユーザー（root の middleware の userContext）で決める（要求の値から読まない）。
//   ブラウザに渡す値は plan（id・name・description・isPublic・mine）・items（id・izakayaId・name・listed・placeId）だけ。持ち主の番号（user_id）は渡さない。
//   F17（specs/017-plan-card-plain の FR-002、research.md の S-02・R-03。差分台帳 C-035）: 店のカードに写真を出さないので、Maps の設定（ブラウザ用キー）を返さない。
//   店の place_id は、F17 では渡さなかったが、「ここへ行く」（改善点の洗い出しの 5 の (1)。差分台帳 C-050）の経路の URL に使うので、載せている店の分だけ渡す
//   （getPlanDetail が載せていない店を null にしている）
// - 画面: 見出し（h1）は旅程表名（名前が無ければ「名前なし」の斜体）。説明（あれば。文字のまま。white-space: pre-line で改行を保つ。dangerouslySetInnerHTML を使わない）。
//   持ち主には公開の状態（US5）・「居酒屋を追加」（US2。居酒屋一覧へのリンク）・並べ替えの説明（US3。plans.show.description）。店のカードの並び（PlanItemList。
//   持ち主は並べ替え・外す、ほかの人は読むだけ）。<head> は F1 のまま（旅程表名と説明は入れない。R-16）
// - UI 改善案の5（2026-12-24 Nao 採用。差分台帳 C-051）: 公開の状態は「他の人に公開する: 公開」をやめ、目のアイコンと「公開中」＋「旅程表の一覧で、ほかの人も見られます」
//   （非公開は「非公開」＋「自分だけが見られます」）の2行。「居酒屋を追加」は主なボタン（シアン。スマホでは幅いっぱい）にして状態の行から分け、
//   並べ替えの説明はつかむアイコンを付けてカードのすぐ上に置く
// - 共有（改善点の洗い出しの 7 の (1)。2026-12-24 Nao「1だけ対応」。差分台帳 C-049）: 「Xに投稿」を PlanShareButton（共有のシート、無ければリンクのコピー）に替え、
//   公開中の旅程表なら持ち主にも見ている人にも出す（持ち主は状態の行の右、ほかの人は説明の下）。値は buildPlanShare。オリジンは root の loader の値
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
// - お気に入りから追加（改善点の洗い出しの 10。2026-12-24 Nao「対応」。差分台帳 A-011）: 持ち主には「居酒屋を追加」の下に副のボタン「お気に入りから追加」
//   （PlanAddFavorites。押すと下から出るシートで、お気に入りの店を選んでまとめて足す）。loader は持ち主のときだけ、本人のお気に入り（載せている店。入れた日時の新しい順）の
//   番号と店名を返す（place_id は返さない）。ほかの人には空の並び
// - F9（specs/009-design-refresh の contracts/screens.md の 9、FR-015、tasks.md T032）: 構成・文言・操作は今のまま。見出し（h1）の書体と太さは base の層（font-bold は付けない）
import { env } from "cloudflare:workers";
import { Eye, EyeOff, GripVertical, Plus } from "lucide-react";
import { data, redirect, type ShouldRevalidateFunctionArgs, useRouteLoaderData } from "react-router";

import type { Route } from "./+types/plan";
import type { loader as rootLoader } from "~/root";
import { LocaleLink } from "~/components/locale-link";
import { ADD_BUTTON_CLASS, PlanAddFavorites } from "~/components/plan-add-favorites";
import { PlanForm } from "~/components/plan-form";
import { PlanItemList } from "~/components/plan-item-list";
import { PlanName } from "~/components/plan-name";
import { PlanShareButton } from "~/components/plan-share-button";
import { Button } from "~/components/ui/button";
import { getLocale, useLocale, useT, withLocale } from "~/i18n";
import { recallOrLoad, useRememberForBack } from "~/lib/back-cache";
import { isFailedActionResult, isGoneActionResult, runServerActionOnSamePage } from "~/lib/action-failure";
import { requireUser } from "~/lib/auth/require-user.server";
import { readInline } from "~/lib/favorites-request.server";
import { userContext } from "~/lib/auth/user-context";
import { serializeFlash } from "~/lib/flash.server";
import { parseId } from "~/lib/izakaya-search";
import { listProfileFavorites } from "~/lib/favorites.server";
import { deletePlan } from "~/lib/plan-deletion.server";
import { getOwnPlan, getPlanDetail, updatePlan } from "~/lib/plans.server";
import { readPlanForm } from "~/lib/plans-request.server";
import { buildPlanShare, isReorderSubmission, planDisplayName, validatePlanForm } from "~/lib/plans/rules";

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
  // お気に入りから追加のシートの店（持ち主だけ。行を指すユーザーはログイン中のユーザー。place_id はブラウザに渡さない）
  const favorites = mine && user !== null ? (await listProfileFavorites(env.DB, user.id)).map(({ id, name }) => ({ id, name })) : [];
  return {
    plan: { id: plan.id, name: plan.name, description: plan.description, isPublic: plan.isPublic, mine },
    // place_id は「ここへ行く」の経路の URL にだけ使う（載せている店だけ。載せていない店は getPlanDetail が null にする。写真の部品は作らない。C-050）
    items: detail.items.map(({ id, izakayaId, name, listed, placeId }) => ({ id, izakayaId, name, listed, placeId })),
    favorites,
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
  const { plan, items, favorites } = loaderData;
  // 共有の URL のオリジンは、要求の値ではなく root の loader の値を使う（R-10。staging と本番で違う）
  const origin = useRouteLoaderData<typeof rootLoader>("root")?.origin;
  // 共有のボタンは公開中の旅程表だけ（非公開は持ち主しか開けない）。持ち主にもほかの人にも出す
  const share =
    plan.isPublic && origin
      ? buildPlanShare({
          origin,
          planId: plan.id,
          locale,
          displayName: planDisplayName(plan.name, t.plans.untitled).text,
          message: t.plans.show.share_message,
        })
      : null;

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
      {/* 持ち主の欄（UI 改善案の5。C-051）。公開の状態の2行と、公開中なら共有のボタン（右）→ 主なボタンの「居酒屋を追加」→ 並べ替えの説明（カードのすぐ上） */}
      {plan.mine && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p data-testid="plan-public" className="flex items-start gap-2 text-sm leading-normal">
              {plan.isPublic ? (
                <Eye aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
              ) : (
                <EyeOff aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              )}
              <span className="flex flex-col">
                <span data-testid="plan-public-state">{plan.isPublic ? t.plans.show.public_true : t.plans.show.public_false}</span>
                <span className="text-muted-foreground">{plan.isPublic ? t.plans.show.public_true_note : t.plans.show.public_false_note}</span>
              </span>
            </p>
            {share !== null && <PlanShareButton share={share} />}
          </div>
          {/* 足すボタンの組。「居酒屋を追加」と「お気に入りから」（A-011）を横に並べる（スマホでは半分ずつ。1行の高さのままにして、最初の1画面に店のカードを2枚入れる。C-051 の SC-002） */}
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <Button asChild size="lg" className={ADD_BUTTON_CLASS}>
              <LocaleLink to="/izakayas">
                <Plus aria-hidden="true" className="size-5" />
                {t.plans.show.add_izakaya}
              </LocaleLink>
            </Button>
            <PlanAddFavorites planId={plan.id} favorites={favorites} itemShopIds={items.map((item) => item.izakayaId)} />
          </div>
          {items.length > 0 && (
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <GripVertical aria-hidden="true" className="size-4 shrink-0" />
              <span>{t.plans.show.description}</span>
            </p>
          )}
        </>
      )}
      {/* 持ち主でない人には、公開中の旅程表の共有のボタンだけ（C-049） */}
      {!plan.mine && share !== null && (
        <div>
          <PlanShareButton share={share} />
        </div>
      )}
      {items.length > 0 && <PlanItemList key={plan.id} items={items} mine={plan.mine} />}
    </main>
  );
}
