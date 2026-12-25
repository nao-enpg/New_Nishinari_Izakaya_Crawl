// マイページ（`/profile`）と名前の更新（action）（specs/003-auth-mypage の contracts/http.md の「名前の更新」、contracts/screens.md の「マイページ」、
// research.md R-15・R-16、data-model.md の 1・6、FR-013・FR-015〜FR-018、tasks.md T063）。
// - loader: 要ログイン。名前と、お気に入りの店（F4 US4。specs/004-izakaya の research.md R-10・S-04、data-model.md の 4 `ProfileData`）と、Maps の設定（写真の部品に要る
//   ブラウザ用キーだけ。Map ID は返さない）を返す（ユーザーの番号・Google アカウントの ID・セッション ID は返さない）。
//   自分の旅程表（F5 US6）は、Issue #69 でマイページから外したので読まない（旅程表は旅程表の画面〈/plans〉で見る）
// - action: 要ログイン。POST・PATCH・PUT を受け、DELETE などは 404。確かめの順は「方法 → 本文 → ログイン → 書く」で、inline=1 の未ログイン
//   （行が無いときも）は 401 の { error: "unauthenticated" }（specs/007-error-notices の contracts/http.md の 2）。読む値は `user[name]` と `inline` だけ（番号などでユーザーを指定させない）。
//   本文は 8192 バイトまで読む（Content-Length が上限を超える・数でないときは読まずに、無いときは読みながら上限で止めて、「値が無い」と同じ 422）。
//   検証（app/lib/auth/name-rules.ts）→ ログイン中のユーザーの行だけを1文で更新（app/lib/auth/profile.server.ts）。0 行なら未ログインとして誘導する
//   - 失敗（422）: { error, reason, name }（inline=1 も、ふつうの POST も同じ形）。理由は欄の下に出す（フォームの上の知らせは出さない。
//     specs/007-error-notices の contracts/http.md の 3、research.md R-06。F7 から flashContext に知らせを入れない）。ふつうの POST は、入力した値のフォームを描く
//   - 成功: inline=1 は 200 の { ok: true }、ふつうの POST は 303 で /profile へ。どちらも成功のフラッシュの Cookie を付ける
// - 画面: 「名前を編集」は、JavaScript が動いていれば、その場で入力欄を開く（useFetcher）。動いていなければ /profile/edit へのリンクとして動く。
//   ふつうの POST の 422 は、入力した値の入った /profile/edit と同じ形のフォームを出す
// - 画面（差分台帳 C-046。2026-12-24 Nao が UI 改善案の2を採用。それまでは写真の背景の上に半透明の枠が5つ〈C-034 の並び〉）:
//   写真の背景をやめ、暗い地の上に、上から 見出し「マイページ」（ナビの名前と同じ header.mypage）と名前・「名前を編集」（右に寄せた文字のボタン）
//   → 見出し「お気に入り居酒屋」とカード（一覧と同じ IzakayaCard。ハート無し。1〜3列。無ければ見出しだけ）
//   →「ホーム画面に追加」（F21。出さない端末では行ごと消す）と「ログアウト」（F9 でヘッダーから移した）を1行ずつ（app/components/list-row.ts）
//   → お問い合わせ・利用規約・プライバシーポリシーへのリンク（LegalLinks の枠の無い形。本文の一番下。F9 の FR-021、C-031。フッターの代わり）。
//   枠は店のカードだけ。「作成した旅程表」の節（F5 US6）と「トップページに戻る」は Issue #69 で外した（C-034）。
//   お気に入りの節は、見出しを指す `section aria-labelledby`（E2E が節のカードを数えられるように）
// - 見出し（h1・h2）の書体と太さは base の層（font-bold は付けない）
// - お気に入りの段階表示（差分台帳 C-045。2026-12-24 Nao「マイページのお気に入り居酒屋も、居酒屋一覧と同様に10件ずつのページネーションを導入」）:
//   居酒屋一覧の段階表示（F8。specs/008-izakaya-list-more）と同じ形にする。カードは入れた日時の新しい順の先頭から、URL の shown（parseShown。loader では読まない）までに切り、
//   カードの並びの直後に件数の文とボタン（IzakayaListMore。10件以下・0件のときは何も描かない）。押したときの扱いも一覧と同じ useListMoreClick
//   （JavaScript があれば loader を呼ばずに shown だけを置き換える。無ければふつうのリンクで # 付きの URL に移る）。カードには一覧と同じ id（izakaya-<番号>）を付ける。
//   loader の値（お気に入りの全部）は今のまま（Places UI Kit の部品は、描いたカードの分しか作られない）
import { env } from "cloudflare:workers";
import { useEffect, useId, useMemo, useReducer, useRef, useState } from "react";
import { data, Form, redirect, useFetcher, useLocation, type ShouldRevalidateFunctionArgs } from "react-router";

import { ChevronRight, LogOut, PencilLine } from "lucide-react";

import type { Route } from "./+types/profile";
import { InstallGuideCard } from "~/components/install-guide-card";
import { LegalLinks } from "~/components/legal-links";
import { LIST_ROW_CHEVRON_CLASS, LIST_ROW_CLASS, LIST_ROW_ICON_CLASS } from "~/components/list-row";
import { LocaleLink } from "~/components/locale-link";
import { ProfileNameForm } from "~/components/profile-name-form";
import { Button } from "~/components/ui/button";
import { getLocale, useLocale, useT, withLocale } from "~/i18n";
import { recallOrLoad, useRememberForBack } from "~/lib/back-cache";
import { isFailedActionResult, runServerAction } from "~/lib/action-failure";
import { noticeForActionResult } from "~/lib/action-notice";
import { useActionNotice } from "~/lib/auth/client-flash";
import { isNameFormBodySizeAcceptable, NAME_FORM_MAX_BYTES, validateNameUpdate } from "~/lib/auth/name-rules";
import { updateProfileName } from "~/lib/auth/profile.server";
import { loginRedirect, requireUser } from "~/lib/auth/require-user.server";
import { userContext } from "~/lib/auth/user-context";
import { IzakayaCard } from "~/components/izakaya-card";
import { IzakayaListMore, useListMoreClick } from "~/components/izakaya-list-more";
import { getMapsConfig } from "~/lib/env.server";
import { listProfileFavoritesAndVisits } from "~/lib/favorites.server";
import { listMoreState } from "~/lib/izakaya-list-more";
import { izakayasMoreHref, parseShown, withoutShown } from "~/lib/izakaya-search";
import { INITIAL_INLINE_NAME_STATE, inlineNameReducer } from "~/lib/profile-inline";
import { readLimitedBody } from "~/lib/read-limited-body";
import { serializeFlash } from "~/lib/flash.server";

const ACCEPTED_METHODS = ["POST", "PATCH", "PUT"];

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = requireUser(context, request);
  // お気に入りと、その店の本人の来店回数（F24。1回以上の店だけ）を batch() の1回で読む
  const { favorites, visitCounts } = await listProfileFavoritesAndVisits(env.DB, user.id);
  const maps = getMapsConfig();
  return { name: user.name, favorites, visitCounts, maps: maps === null ? null : { browserKey: maps.browserKey } };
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

/** お気に入りのカードの id（`<article id>`。「次の10件を表示」の # と、押した後のフォーカスの先。一覧と同じ形） */
const cardAnchorId = (id: number): string => `izakaya-${id}`;

/** 修飾キーつき・主ボタンでないクリックは、ふつうのリンクとして動かす（新しいタブで開くなど） */
function isPlainPrimaryClick(event: React.MouseEvent): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

/**
 * 戻る・進むで来たときは、前に読んだ値をタブのメモリから出し、サーバーへ読みに行かない（F19。specs/019-back-cache の research.md R-03）。
 * ほか（新しく開いた・送信の後の読み直し・30分を過ぎた）は、今までの loader を呼ぶ。最初の表示はサーバーの値のまま（hydrate は付けない）
 */
export async function clientLoader({ request, serverLoader }: Route.ClientLoaderArgs) {
  return recallOrLoad("profile", request, serverLoader);
}

export default function Profile({ loaderData, actionData }: Route.ComponentProps) {
  // 描いた後に、この履歴の位置の値として持つ（F19。R-02）
  useRememberForBack("profile", loaderData);
  const t = useT();
  const locale = useLocale();
  const favoriteHeadingId = useId();
  const { show, clear } = useActionNotice();
  const fetcher = useFetcher<typeof action>();
  const [editing, setEditing] = useState(false);
  // 画面を移ったら（location.key が変わったら）、編集中の状態を戻す
  const location = useLocation();
  const locationKey = location.key;
  useEffect(() => setEditing(false), [locationKey]);

  // お気に入りの段階表示（C-045）。出す件数は URL の shown。key は店の番号なので、足しても前のカードは作り直さない
  const { favorites, visitCounts } = loaderData;
  const shown = parseShown(new URLSearchParams(location.search));
  const listMore = listMoreState(favorites.length, shown);
  const visibleFavorites = useMemo(() => favorites.slice(0, listMore.visible), [favorites, listMore.visible]);
  const showMore = useListMoreClick({
    items: favorites,
    visibleItems: visibleFavorites,
    state: listMore,
    conditionKey: location.pathname + withoutShown(location.search),
    search: location.search,
    shown,
    anchorId: cardAnchorId,
  });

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
    // 写真の背景をやめ、暗い地の上に1つの流れで並べる（差分台帳 C-046。2026-12-24 Nao が UI 改善案の2を採用）。
    // 上から: 見出し「マイページ」と名前・名前の編集 → お気に入りの見出しとカード → 「ホーム画面に追加」「ログアウト」の行 → サイトの情報へのリンク
    <main className="mx-auto w-full max-w-6xl space-y-8 px-4 py-6 md:py-8">
      <div className="space-y-2">
        <h1 className="text-[1.75rem]">{t.header.mypage}</h1>
        {plainFailure ? (
          <div className="max-w-md">
            <ProfileNameForm defaultName={plainFailure.name} reason={plainFailure.reason} />
          </div>
        ) : (
          <>
            <div className="flex max-w-md items-center justify-between gap-2">
              <p className="min-w-0 text-lg break-words">{loaderData.name}</p>
              {!editing && (
                <Button asChild variant="ghost" className="shrink-0 text-primary">
                  <LocaleLink
                    to="/profile/edit"
                    onClick={(event) => {
                      if (!isPlainPrimaryClick(event)) return;
                      event.preventDefault();
                      setEditing(true);
                    }}
                  >
                    <PencilLine aria-hidden="true" strokeWidth={1.75} />
                    {t.profiles.edit_name}
                  </LocaleLink>
                </Button>
              )}
            </div>
            {editing && (
              <div className="max-w-md">
                <ProfileNameForm defaultName={loaderData.name} fetcher={fetcher} autoFocus reason={inline.reason} focusToken={inline.focusToken} />
              </div>
            )}
          </>
        )}
      </div>
      <section aria-labelledby={favoriteHeadingId} className="space-y-4">
        <h2 id={favoriteHeadingId} className="text-[1.375rem]">
          {t.profiles.show.favorite_izakaya}
        </h2>
        {visibleFavorites.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {/* ハートは出さない（現行どおり）。key は店の番号（一覧と同じ） */}
            {visibleFavorites.map((shop) => (
              <IzakayaCard
                key={shop.id}
                id={shop.id}
                anchorId={cardAnchorId(shop.id)}
                name={shop.name}
                placeId={shop.placeId}
                tags={[]}
                maps={loaderData.maps}
                // 本人の来店回数（F24。1回以上の店だけ）
                visitCount={visitCounts[shop.id]}
              />
            ))}
          </div>
        )}
        {/* 件数の文と「次の10件を表示」（C-045。一覧の F8 と同じ部品）。10件以下・0件のときは部品が何も描かない */}
        <IzakayaListMore
          total={favorites.length}
          state={listMore}
          href={listMore.showButton ? izakayasMoreHref(location.pathname, location.search, listMore.next, cardAnchorId(favorites[listMore.visible]!.id)) : ""}
          onClick={showMore}
        />
      </section>
      <div className="max-w-md space-y-4">
        {/* 1行ずつの操作（C-046）。線は行の間と上下 */}
        <ul className="border-t">
          {/* ホーム画面に追加（F21。specs/021-pwa-install の FR-006）。出さないときは中身が空になり、行ごと消す */}
          <li className="border-b empty:hidden">
            <InstallGuideCard variant="row" />
          </li>
          {/* ログアウト（F9〈contracts/screens.md の 8、FR-009〉からマイページの中）。今までと同じフォーム:
              JavaScript が無くても動くふつうのフォームの POST（/logout?locale=<言語>）で、reloadDocument で画面全体を読み直す。CSRF の確かめは入口（workers/）のまま */}
          <li className="border-b">
            <Form method="post" action={`/logout?locale=${locale}`} reloadDocument>
              <button type="submit" className={LIST_ROW_CLASS}>
                <LogOut aria-hidden="true" strokeWidth={1.75} className={LIST_ROW_ICON_CLASS} />
                <span>{t.header.logout}</span>
                <ChevronRight aria-hidden="true" strokeWidth={1.75} className={LIST_ROW_CHEVRON_CLASS} />
              </button>
            </Form>
          </li>
        </ul>
        {/* 本文の一番下に、サイトの情報へのリンク（F9 の FR-021、C-031。フッターはやめた）。写真が無いので枠を付けない */}
        <LegalLinks variant="plain" className="max-w-none" />
      </div>
    </main>
  );
}
