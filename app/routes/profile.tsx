// マイページ（`/profile`）と名前の更新（action）（specs/003-auth-mypage の contracts/http.md の「名前の更新」、contracts/screens.md の「マイページ」、
// research.md R-15・R-16、data-model.md の 1・6、FR-013・FR-015〜FR-018、tasks.md T063）。
// - loader: 要ログイン。名前と、お気に入りの店（F4 US4。specs/004-izakaya の research.md R-10・S-04、data-model.md の 4 `ProfileData`）と、自分の旅程表
//   （F5 US6。specs/005-plans の data-model.md の 3・4。お気に入りの文と1つの batch()）と、Maps の設定（写真の部品に要る
//   ブラウザ用キーだけ。Map ID は返さない）を返す（ユーザーの番号・Google アカウントの ID・セッション ID・旅程表の持ち主の番号は返さない）
// - action: 要ログイン。POST・PATCH・PUT を受け、DELETE などは 404。確かめの順は「方法 → 本文 → ログイン → 書く」で、inline=1 の未ログイン
//   （行が無いときも）は 401 の { error: "unauthenticated" }（specs/007-error-notices の contracts/http.md の 2）。読む値は `user[name]` と `inline` だけ（番号などでユーザーを指定させない）。
//   本文は 8192 バイトまで読む（Content-Length が上限を超える・数でないときは読まずに、無いときは読みながら上限で止めて、「値が無い」と同じ 422）。
//   検証（app/lib/auth/name-rules.ts）→ ログイン中のユーザーの行だけを1文で更新（app/lib/auth/profile.server.ts）。0 行なら未ログインとして誘導する
//   - 失敗（422）: { error, reason, name }（inline=1 も、ふつうの POST も同じ形）。理由は欄の下に出す（フォームの上の知らせは出さない。
//     specs/007-error-notices の contracts/http.md の 3、research.md R-06。F7 から flashContext に知らせを入れない）。ふつうの POST は、入力した値のフォームを描く
//   - 成功: inline=1 は 200 の { ok: true }、ふつうの POST は 303 で /profile へ。どちらも成功のフラッシュの Cookie を付ける
// - 画面: 「名前を編集」は、JavaScript が動いていれば、その場で入力欄を開く（useFetcher）。動いていなければ /profile/edit へのリンクとして動く。
//   ふつうの POST の 422 は、入力した値の入った /profile/edit と同じ形のフォームを出す
// - 写真の上の枠には半透明の地を敷く（research.md R-06）
// - 画面（上から）: 見出しと名前の枠 → 見出し「お気に入り居酒屋」とカード（一覧と同じ IzakayaCard。ハート無し。1〜3列。無ければ見出しだけ）
//   → 見出し「作成した旅程表」とカード（旅程表一覧と同じ PlanCard。「見る」だけ。1〜3列。無ければ見出しだけ）→「戻る」→「ログアウト」（中身の最後。F9 でヘッダーから移した）
//   → お問い合わせ・利用規約・プライバシーポリシーへのリンク（LegalLinks。本文の一番下。F9 の FR-021、C-031。フッターの代わり）。
//   お気に入りと旅程表の節は、それぞれ見出しを指す `section aria-labelledby`（E2E が節ごとにカードを数えられるように）
// - F9（specs/009-design-refresh の contracts/screens.md の 8・9、docs/design.md の 3〜5、FR-015、tasks.md T033）: 構成・文言・操作は今のまま、class だけ替える。
//   写真の上の枠（bg-photo-scrim）は、ログインの画面（login.tsx。T030）と同じく角 20px と飾りの線にし、影を付けない（docs/design.md の 4。tasks.md の T011 の補い）。
//   見出し（h1・h2）の書体と太さは base の層（font-bold は付けない）
import { env } from "cloudflare:workers";
import { useEffect, useId, useReducer, useRef, useState } from "react";
import { data, Form, redirect, useFetcher, useLocation, type ShouldRevalidateFunctionArgs } from "react-router";

import type { Route } from "./+types/profile";
import { LegalLinks } from "~/components/legal-links";
import { LocaleLink } from "~/components/locale-link";
import { PhotoBackground } from "~/components/photo-background";
import { ProfileNameForm } from "~/components/profile-name-form";
import { Button } from "~/components/ui/button";
import { getLocale, useLocale, useT, withLocale } from "~/i18n";
import { isFailedActionResult, runServerAction } from "~/lib/action-failure";
import { noticeForActionResult } from "~/lib/action-notice";
import { useActionNotice } from "~/lib/auth/client-flash";
import { isNameFormBodySizeAcceptable, NAME_FORM_MAX_BYTES, validateNameUpdate } from "~/lib/auth/name-rules";
import { updateProfileName } from "~/lib/auth/profile.server";
import { loginRedirect, requireUser } from "~/lib/auth/require-user.server";
import { userContext } from "~/lib/auth/user-context";
import { IzakayaCard } from "~/components/izakaya-card";
import { PlanCard } from "~/components/plan-card";
import { getMapsConfig } from "~/lib/env.server";
import { listProfileLists } from "~/lib/plans.server";
import { INITIAL_INLINE_NAME_STATE, inlineNameReducer } from "~/lib/profile-inline";
import { readLimitedBody } from "~/lib/read-limited-body";
import { serializeFlash } from "~/lib/flash.server";

const ACCEPTED_METHODS = ["POST", "PATCH", "PUT"];

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = requireUser(context, request);
  const { favorites, plans } = await listProfileLists(env.DB, user.id);
  const maps = getMapsConfig();
  return { name: user.name, favorites, plans, maps: maps === null ? null : { browserKey: maps.browserKey } };
}

export async function action({ request, context }: Route.ActionArgs) {
  // 現行にルートが無い方法（DELETE など）は 404（ログインの確かめより前）
  if (!ACCEPTED_METHODS.includes(request.method.toUpperCase())) throw new Response(null, { status: 404 });

  const locale = getLocale(new URL(request.url));
  const profilePath = withLocale("/profile", locale);

  // 確かめの順は「方法 → 本文 → ログイン → 書く」（specs/007-error-notices の contracts/http.md の 2。inline=1 の未ログインを 401 で返すため、
  // 本文を先に読む）。読む値は user[name] と inline だけ。フォームでない本文・ファイルは「値が無い」と同じ扱い。
  // 本文は 8192 バイトまで読む（申告された長さが超える・数でない要求は読まない。長さが無い要求は、読みながら上限で止める。どちらも「値が無い」と同じ扱い。R-15）
  let name: string | null = null;
  let inline = false;
  if (isNameFormBodySizeAcceptable(request.headers.get("Content-Length"))) {
    try {
      const bytes = await readLimitedBody(request, NAME_FORM_MAX_BYTES);
      if (bytes !== null) {
        const contentType = request.headers.get("Content-Type");
        const form = await new Request(request.url, {
          method: "POST",
          headers: contentType === null ? {} : { "Content-Type": contentType },
          body: bytes,
        }).formData();
        const value = form.get("user[name]");
        if (typeof value === "string") name = value;
        inline = form.get("inline") === "1";
      }
    } catch {
      name = null;
    }
  }

  // 未ログイン: inline=1 は 401（画面を移らず、帯にログインのリンク）。ふつうの POST は /login へ（ログインの画面に理由）。本文の名前は使わない
  if (inline && context.get(userContext) === null) return unauthenticated();
  const user = requireUser(context, request, profilePath);

  const result = name === null ? null : validateNameUpdate(name);
  if (result === null || !result.ok) {
    // 理由（reason）を返し、画面は欄の下に出す（フォームの上の知らせは出さない。specs/007-error-notices の contracts/http.md の 3、R-06）。
    // 名前が読めないとき（本文が無い・大きすぎる・形が違う）は blank と空の名前
    const reason = result === null ? ("blank" as const) : result.reason;
    return data({ error: "invalid_name" as const, reason, name: name ?? "" }, { status: 422 });
  }

  const updated = await updateProfileName({ db: env.DB, userId: user.id, name: result.name, now: new Date() });
  // ユーザーの行が無い（消えた）ときは、未ログインとして扱う（inline=1 は 401、ふつうの POST は /login へ）
  if (!updated) {
    if (inline) return unauthenticated();
    throw loginRedirect(request, profilePath);
  }

  const flash = serializeFlash({ type: "success", key: "profiles_update_success" });
  if (inline) return data({ ok: true as const }, { headers: { "Set-Cookie": flash } });
  return redirect(profilePath, { status: 303, headers: { "Set-Cookie": flash } });
}

/** その場の編集（inline=1）の未ログインの応答（contracts/http.md の 2） */
function unauthenticated() {
  return data({ error: "unauthenticated" as const }, { status: 401 });
}

/** 通信とサーバーの失敗を、投げずに { ok: false, error } の値で返す（specs/007-error-notices の research.md R-03） */
export const clientAction = ({ serverAction }: Route.ClientActionArgs) => runServerAction(serverAction);

/** 送った結果が失敗の値（通信・サーバー・ログイン）なら読み直さない（電波が無いと読み直しも失敗するため。research.md R-03） */
export function shouldRevalidate({ actionResult, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs): boolean {
  if (isFailedActionResult(actionResult)) return false;
  return defaultShouldRevalidate;
}

/** 修飾キーつき・主ボタンでないクリックは、ふつうのリンクとして動かす（新しいタブで開くなど） */
function isPlainPrimaryClick(event: React.MouseEvent): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

export default function Profile({ loaderData, actionData }: Route.ComponentProps) {
  const t = useT();
  const locale = useLocale();
  const favoriteHeadingId = useId();
  const planHeadingId = useId();
  const { show, clear } = useActionNotice();
  const fetcher = useFetcher<typeof action>();
  const [editing, setEditing] = useState(false);
  // 画面を移ったら（location.key が変わったら）、編集中の状態を戻す
  const { key: locationKey } = useLocation();
  useEffect(() => setEditing(false), [locationKey]);

  // その場の編集の誤りの理由（422 の reason）と、欄へフォーカスを移す合図。欄の下に出す（フォームの上・帯には出さない。F7 の research.md R-06）。
  // 送り始めたら前の理由を消し、422 でない結果でも消す。欄へ移るのは 422 の結果のときだけ（帯の知らせはフォーカスを動かさない。FR-009。
  // app/lib/profile-inline.ts。T056 のレビューで直した）
  const [inline, dispatchInline] = useReducer(inlineNameReducer, INITIAL_INLINE_NAME_STATE);
  // 編集を閉じたら、前の理由は消す
  useEffect(() => {
    if (!editing) dispatchInline({ type: "close" });
  }, [editing]);

  // その場の編集の結果は、送信ごとに1回だけ扱う（idle に戻ったときに見る。同じ形の結果が続いても、結果のオブジェクトは送信ごとに替わる）
  const handled = useRef<unknown>(null);
  // 送り始めたら、前の帯の知らせと欄の下の理由を消す（F7 の R-01。T056 のレビュー）
  useEffect(() => {
    if (fetcher.state !== "submitting") return;
    clear();
    dispatchInline({ type: "submit" });
  }, [fetcher.state, clear]);
  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data || handled.current === fetcher.data) return;
    const result = fetcher.data;
    handled.current = result;
    // 欄の下の理由: 422 なら出して欄へ移り、ほかの結果なら消す（フォーカスは動かさない）
    dispatchInline({ type: "result", result });
    // 成功は ok が true のときだけ（通信・サーバーの失敗は { ok: false, error } なので、編集を閉じない）
    if ("ok" in result && result.ok === true) {
      setEditing(false);
      clear();
      return;
    }
    // 通信・サーバーの失敗と、ログインが切れた（401）は帯に出す。編集は開いたままで、入れた値は残る
    const notice = noticeForActionResult("profile_inline", result);
    if (notice !== null) {
      show(notice);
      return;
    }
    // 422: 欄の下に理由を出し、欄へ移る（上の dispatchInline。ProfileNameForm が focusToken の替わるたびに focus()）
  }, [fetcher.state, fetcher.data, show, clear]);

  // ふつうの POST の 422（JavaScript が無いとき、または名前の編集の画面から）: 入力した値の入ったフォームと、欄の下の理由を出す
  // （clientAction の失敗の値〈{ ok: false, error }〉は、ここでは描かない）
  const plainFailure = actionData && "reason" in actionData ? actionData : null;

  return (
    <main className="flex min-h-[calc(100svh-3.5rem-var(--nav-offset)-var(--oji-button-space,0px))] flex-col items-center justify-center gap-6 px-4 py-8">
      <PhotoBackground />
      <div className="w-full max-w-md space-y-6 rounded-[20px] border bg-photo-scrim p-4 text-photo-foreground md:p-8">
        <h1 className="text-center text-2xl">{t.profiles.profile}</h1>
        {plainFailure ? (
          <ProfileNameForm defaultName={plainFailure.name} reason={plainFailure.reason} />
        ) : (
          <>
            <p className="text-center text-xl font-bold break-words">{loaderData.name}</p>
            {editing ? (
              <ProfileNameForm defaultName={loaderData.name} fetcher={fetcher} autoFocus reason={inline.reason} focusToken={inline.focusToken} />
            ) : (
              <div className="flex justify-center">
                <Button asChild variant="outline" size="lg">
                  <LocaleLink
                    to="/profile/edit"
                    onClick={(event) => {
                      if (!isPlainPrimaryClick(event)) return;
                      event.preventDefault();
                      setEditing(true);
                    }}
                  >
                    {t.profiles.edit_name}
                  </LocaleLink>
                </Button>
              </div>
            )}
          </>
        )}
      </div>
      <section aria-labelledby={favoriteHeadingId} className="w-full max-w-6xl space-y-4 rounded-[20px] border bg-photo-scrim p-4 text-photo-foreground md:p-8">
        <h2 id={favoriteHeadingId} className="text-center text-xl">
          {t.profiles.show.favorite_izakaya}
        </h2>
        {loaderData.favorites.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {/* ハートは出さない（現行どおり）。key は店の番号（一覧と同じ） */}
            {loaderData.favorites.map((shop) => (
              <IzakayaCard key={shop.id} id={shop.id} name={shop.name} placeId={shop.placeId} tags={[]} maps={loaderData.maps} />
            ))}
          </div>
        )}
      </section>
      <section aria-labelledby={planHeadingId} className="w-full max-w-6xl space-y-4 rounded-[20px] border bg-photo-scrim p-4 text-photo-foreground md:p-8">
        <h2 id={planHeadingId} className="text-center text-xl">
          {t.profiles.show.plan_list}
        </h2>
        {loaderData.plans.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {/* 持ち主の操作（「編集」「削除」）は出さない（「見る」だけ。FR-023） */}
            {loaderData.plans.map((plan) => (
              <PlanCard key={plan.id} id={plan.id} name={plan.name} coverPlaceId={plan.coverPlaceId} maps={loaderData.maps} />
            ))}
          </div>
        )}
      </section>
      <p className="w-full max-w-md rounded-[20px] border bg-photo-scrim p-3 text-center text-photo-foreground">
        <LocaleLink to="/" className="underline underline-offset-4">
          {t.profiles.show.back}
        </LocaleLink>
      </p>
      {/* ログアウト（最後。specs/009-design-refresh の contracts/screens.md の 8、FR-009）。今までヘッダーにあったものと同じフォーム:
          JavaScript が無くても動くふつうのフォームの POST（/logout?locale=<言語>）で、reloadDocument で画面全体を読み直す。CSRF の確かめは入口（workers/）のまま */}
      <div className="flex w-full max-w-md justify-center rounded-[20px] border bg-photo-scrim p-3">
        <Form method="post" action={`/logout?locale=${locale}`} reloadDocument>
          <Button type="submit" variant="outline" size="lg">
            {t.header.logout}
          </Button>
        </Form>
      </div>
      {/* 本文の一番下（ログアウトのボタンの下）に、サイトの情報へのリンク（F9 の FR-021、C-031。フッターはやめた） */}
      <LegalLinks />
    </main>
  );
}
