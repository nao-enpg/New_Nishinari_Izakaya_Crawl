// 旅程表の詳細の「お気に入りから追加」のボタンとシート（持ち主だけ。改善点の洗い出しの 10。2026-12-24 Nao「対応」。差分台帳 A-011）。
// - ボタン: 「居酒屋を追加」（主なボタン）の右の副のボタン「お気に入りから」（ハートのアイコン。スマホでは半分の幅、高さ 44px 以上）。サーバーの描画と動き出す前は disabled
//   （JavaScript が無いと押せない。詳細の「旅程表追加」と同じ S-01 の B）。動き出したら SheetTrigger（閉じたらこのボタンへフォーカスを戻す）
// - シート（下から出る。高さは中身に合わせ、画面の 75% まで。店の並びはシートの中でスクロール）: 題「お気に入りから追加」・閉じるボタン（44×44）・背景・Esc で閉じる。
//   開いたときのフォーカスはシートそのもの（題を読み上げる。詳細の旅程表追加のシートと同じ）。
//   中身は、お気に入りの店（入れた日時の新しい順。マイページと同じ並び）のチェックボックスの並び（1行 44px 以上。行のどこを押しても切り替わる）と、
//   シートの中の知らせ（失敗）と、「n店を追加」（主なボタン。1つも選んでいない・送っている間は aria-disabled で送らない）。
//   この旅程表に既にある店は、名前の右に弱い色で「追加済み」（選べる。同じ店を2件にするのは、1件ずつの追加と同じく許す）。
//   お気に入りが無い人には、案内と「居酒屋一覧へ」
// - 送り方: POST /plans/<番号>/favorites?locale=<言語> に、選んだ店の番号を、シートの上からの順で izakaya_ids に入れ、inline=1 を足して fetcher で送る（画面を移らない）。
//   旅程表にもこの順で入る。送り先の経路は先に読んでおく（ActionRoutePreload。F7）。送り終えると React Router が旅程表の詳細の loader を読み直し、店のカードが増える
// - 結果: 成功はシートを閉じて選んだ印を外し、閉じ終えてから帯（「お気に入りの店を旅程表に追加しました。」）。失敗（通信・サーバー・ログイン切れ・足せない）は、
//   シートを開いたまま「追加」の上に出す（InlineActionNotice。選んだ印は残す）。送っている途中で閉じたら、結果は帯に出す（詳細の旅程表追加の S-04 の A と同じ）
// - 選んだ印と送信の状態は、シートを閉じると中身が外れるので、中身の外（この部品）で持つ
import { Heart } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useFetcher } from "react-router";

import { InlineActionNotice } from "~/components/action-notice-bar";
import { ActionRoutePreload } from "~/components/action-route-preload";
import { LocaleLink, useHydrated } from "~/components/locale-link";
import { Button } from "~/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "~/components/ui/sheet";
import { useLocale, useT, withLocale } from "~/i18n";
import { fillMessage } from "~/i18n/fill";
import { noticeForActionResult, noticeForActionSuccess, type NoticeSpec } from "~/lib/action-notice";
import { useActionNotice } from "~/lib/auth/client-flash";

/** 足すボタンの形（旅程表の詳細の「居酒屋を追加」も使う）。スマホでは半分の幅、狭い画面（320px）では文字を折り返して高さを伸ばす */
export const ADD_BUTTON_CLASS = "h-auto min-h-11 w-full min-w-0 px-3 text-center leading-tight whitespace-normal sm:w-auto sm:px-4";

/** お気に入りの店（旅程表の詳細の loader の favorites。入れた日時の新しい順） */
export type FavoriteOption = { id: number; name: string };

export type PlanAddFavoritesProps = {
  planId: number;
  favorites: FavoriteOption[];
  /** この旅程表に今ある店の番号（「追加済み」を出すため） */
  itemShopIds: readonly number[];
};

/** 選んだ店の番号を、シートの並び（お気に入りの順）のまま返す（純粋）。旅程表にもこの順で入る */
export function selectedInListOrder(favorites: readonly FavoriteOption[], selected: ReadonlySet<number>): number[] {
  return favorites.filter((favorite) => selected.has(favorite.id)).map((favorite) => favorite.id);
}

/** 選んだ印を1つ切り替えた新しい組を返す（純粋） */
export function toggleSelected(selected: ReadonlySet<number>, id: number): Set<number> {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

type InlineNoticeState = { notice: NoticeSpec | null; id: number };

export function PlanAddFavorites({ planId, favorites, itemShopIds }: PlanAddFavoritesProps) {
  const t = useT();
  const locale = useLocale();
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(() => new Set());
  const [inlineNotice, setInlineNotice] = useState<InlineNoticeState>({ notice: null, id: 0 });
  const fetcher = useFetcher({ key: `plan-add-favorites-${planId}` });
  const busy = fetcher.state !== "idle";
  const { show, clear } = useActionNotice();
  const action = withLocale(`/plans/${planId}/favorites`, locale);
  const openRef = useRef(open);
  openRef.current = open;
  /** シートを閉じ終えてから帯に出す知らせ（成功） */
  const pendingBar = useRef<NoticeSpec | null>(null);
  const handled = useRef<unknown>(null);
  const inPlan = new Set(itemShopIds);
  const count = selected.size;

  // 送り始めたら前の知らせを消す
  useEffect(() => {
    if (fetcher.state !== "submitting") return;
    setInlineNotice((current) => ({ notice: null, id: current.id }));
    clear();
  }, [fetcher.state, clear]);

  // 結果が届いたら（送信ごとに1回）、成功はシートを閉じてから帯、失敗はシートの中（閉じていれば帯）
  useEffect(() => {
    if (fetcher.state !== "idle" || fetcher.data === undefined || handled.current === fetcher.data) return;
    handled.current = fetcher.data;
    const success = noticeForActionSuccess("plan_favorites_add", fetcher.data);
    const notice = success ?? noticeForActionResult("plan_favorites_add", fetcher.data);
    if (success !== null) setSelected(new Set());
    if (notice === null) return;
    if (!openRef.current) show(notice);
    else if (success === null) setInlineNotice((current) => ({ notice, id: current.id + 1 }));
    else {
      pendingBar.current = notice;
      setOpen(false);
    }
  }, [fetcher.state, fetcher.data, show]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    // 動き出した後だけ動く（シートは動き出した後にしか開かない）
    event.preventDefault();
    if (busy || count === 0) return;
    const formData = new FormData();
    for (const id of selectedInListOrder(favorites, selected)) formData.append("izakaya_ids", String(id));
    formData.set("inline", "1");
    void fetcher.submit(formData, { method: "post", action });
  }

  /** シートを閉じ終えたとき: シートの中の知らせを消し、成功の知らせがあれば帯に出す（フォーカスが戻り、外の aria-hidden が外れた後に出すため次の番に回す） */
  function onSheetClosed() {
    setInlineNotice((current) => (current.notice === null ? current : { notice: null, id: current.id }));
    const notice = pendingBar.current;
    pendingBar.current = null;
    if (notice !== null) window.setTimeout(() => show(notice), 0);
  }

  const face = (
    <>
      <Heart aria-hidden="true" className="size-5" />
      {t.plans.show.add_from_favorites}
    </>
  );
  const buttonClass = ADD_BUTTON_CLASS;

  if (!hydrated) {
    return (
      <Button type="button" variant="outline" size="lg" className={buttonClass} disabled>
        {face}
      </Button>
    );
  }
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <ActionRoutePreload action={action} method="post" routeId="routes/plan-favorites" />
      <SheetTrigger asChild>
        <Button type="button" variant="outline" size="lg" className={buttonClass}>
          {face}
        </Button>
      </SheetTrigger>
      <SheetContent
        className="h-auto max-h-[75svh] focus-visible:shadow-none focus-visible:outline-none"
        closeLabel={t.plans.show.favorites_sheet_close}
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          // 開いたときはシートそのもの（題を読み上げる）へ。最初のチェックボックスにはフォーカスしない
          event.preventDefault();
          (event.currentTarget as HTMLElement | null)?.focus();
        }}
        onCloseAutoFocus={onSheetClosed}
      >
        <SheetHeader className="pr-16">
          <SheetTitle>{t.plans.show.favorites_sheet_title}</SheetTitle>
        </SheetHeader>
        {favorites.length === 0 ? (
          <div className="flex flex-col items-start gap-3 px-4 pb-4">
            <p className="text-sm text-muted-foreground">{t.plans.show.favorites_empty}</p>
            <Button asChild variant="outline" size="lg" className="h-11 px-4">
              <LocaleLink to="/izakayas">{t.plans.show.favorites_empty_link}</LocaleLink>
            </Button>
          </div>
        ) : (
          <form method="post" action={action} onSubmit={onSubmit} className="flex min-h-0 flex-col gap-3 px-4 pb-4">
            <fieldset className="min-h-0 overflow-y-auto">
              <legend className="sr-only">{t.plans.show.favorites_sheet_title}</legend>
              <ul className="divide-y divide-border">
                {favorites.map((favorite) => (
                  <li key={favorite.id}>
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 py-2">
                      <input
                        type="checkbox"
                        name="izakaya_ids"
                        value={String(favorite.id)}
                        checked={selected.has(favorite.id)}
                        onChange={() => setSelected((current) => toggleSelected(current, favorite.id))}
                        className="size-5 shrink-0 accent-primary"
                      />
                      <span className="min-w-0 flex-1 break-words">{favorite.name}</span>
                      {inPlan.has(favorite.id) && <span className="shrink-0 text-sm text-muted-foreground">{t.plans.show.favorites_in_plan}</span>}
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
            <InlineActionNotice notice={inlineNotice.notice} id={inlineNotice.id} />
            <Button
              type="submit"
              size="lg"
              className="h-11 w-full shrink-0 px-4 aria-disabled:opacity-50"
              aria-disabled={busy || count === 0 ? "true" : undefined}
            >
              {fillMessage(t.plans.show.favorites_submit, { n: count })}
            </Button>
          </form>
        )}
      </SheetContent>
    </Sheet>
  );
}
