// ハート（お気に入りの登録・解除のボタン。specs/004-izakaya の contracts/screens.md の「一覧」のハート、research.md S-06・R-09、tasks.md T044）。ログイン中だけ、一覧のカードの差し込み口に入れる。
// - `<form method="post" action=…>` の中の `<button type="submit" aria-pressed>`。名前は `izakayas.favorite`（入っていても入っていなくても同じ。入っているかは aria-pressed で伝える）。
//   中身は lucide のハート（入っていれば塗り。色だけに頼らず、塗りと白抜きの形の違いで伝える）
// - 入っていないとき: `POST /favorites?izakaya_id=<番号>&locale=<言語>`。入っているとき: `POST /favorites/<お気に入りの番号>?locale=<言語>`（JavaScript が無いときの解除）
// - JavaScript が動いていれば、送信を止めて `useFetcher` で送る（本文に inline=1、解除は method: "delete"）。ページを移らない。送っている間は aria-disabled="true"（disabled にしない。フォーカスを失わないため。押しは送らない＝続けて押しても1回。T061 のレビュー）。
//   応答の favoriteId（サーバーの今の状態）にハートを合わせる。notFound（ほかのタブで外していた）なら、帯に失敗の知らせ（danger・favorites_not_found。F7 の S-03）を出す
// - 通信・サーバーの失敗（clientAction の { ok: false, error }）とログインが切れた（401 の { favoriteId: null, error: "unauthenticated" }）は、ハートを
//   押す前の形のまま（FR-008）、帯に出す（noticeForActionResult。ログインが切れたはログインのリンク付き。specs/007-error-notices の research.md R-02）。送り始めたら帯を消す
// - 一覧の loader の値（favoriteId）が変わったとき（条件を変えた・読み直した）は、その値に合わせ直す
// - 応答を受けたら onResult(favoriteId) で親に知らせる。一覧は、店ごとの「最後の応答」を持ち、カードが作り直されたとき
//   （近い10件から「戻る」など）の初期値にする（loader の古い値に戻さない。data-model.md の 7）
// - F9（specs/009-design-refresh の contracts/screens.md の 4、docs/design.md の 1・5）: ハートは入っているときだけ桃色（--accent-neon）の塗り。
//   入っていないときは白抜きのまま（形の違いで伝える）。フォーカスの輪は base の層の2色の輪
// - 送信と応答の扱いは useFavoriteToggle にまとめ、詳細の丸いボタンの列の「お気に入り」（app/components/detail-actions.tsx。差分台帳 A-009）も使う
import { Heart } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useFetcher } from "react-router";

import { Button } from "~/components/ui/button";
import { useLocale, useT, withLocale } from "~/i18n";
import { noticeForActionResult, noticeKeyFor } from "~/lib/action-notice";
import { useActionNotice } from "~/lib/auth/client-flash";
import { cn } from "~/lib/utils";

/** お気に入りの action の応答（JavaScript があるとき。inline=1。specs/004-izakaya の data-model.md の 4 `FavoriteResult`） */
export type FavoriteResult = { favoriteId: number | null; notFound?: true };

/** 成功の応答か（favoriteId があり、error が無い）。通信・サーバーの失敗・401 の値は偽 */
function isFavoriteResult(result: unknown): result is FavoriteResult {
  return result !== null && typeof result === "object" && "favoriteId" in result && !("error" in result);
}

export type FavoriteButtonProps = {
  /** 店の番号 */
  izakayaId: number;
  /** お気に入りの番号。入っていなければ null（loader の値） */
  favoriteId: number | null;
  /** 応答でハートの状態が決まったときに呼ぶ（サーバーの今の状態。notFound のときは null） */
  onResult?: (favoriteId: number | null) => void;
};

export type FavoriteToggle = {
  /** 入っているか（今見せている状態） */
  pressed: boolean;
  /** 送っている途中か */
  sending: boolean;
  /** form の action（JavaScript が無いときの送り先） */
  action: string;
  /** form の onSubmit（JavaScript が動いているときは、ページを移らずに fetcher で送る） */
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

/** お気に入りの登録・解除の送信と、応答に合わせた状態（一覧のハートと詳細の「お気に入り」で同じ動き） */
export function useFavoriteToggle({ izakayaId, favoriteId, onResult }: FavoriteButtonProps): FavoriteToggle {
  const locale = useLocale();
  const fetcher = useFetcher<unknown>();
  const { show, clear } = useActionNotice();
  /** 送った操作（入れる・外す）。帯の知らせの選び方に使う */
  const operation = useRef<"favorite_add" | "favorite_remove">("favorite_add");
  // 今見せている状態（お気に入りの番号。入っていなければ null）
  const [shownId, setShownId] = useState<number | null>(favoriteId);
  useEffect(() => setShownId(favoriteId), [favoriteId]);

  // 応答は、送信ごとに1回だけ扱う（idle に戻ったときに見る。結果のオブジェクトは送信ごとに替わる）
  const handled = useRef<unknown>(null);
  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data || handled.current === fetcher.data) return;
    const result = fetcher.data;
    handled.current = result;
    if (!isFavoriteResult(result)) {
      // 失敗: ハートは押す前の形のまま。帯に理由を出す
      const notice = noticeForActionResult(operation.current, result);
      if (notice !== null) show(notice);
      return;
    }
    setShownId(result.favoriteId);
    onResult?.(result.favoriteId);
    if (result.notFound) {
      const notice = noticeKeyFor("favorite_remove", "not_found");
      if (notice !== null) show(notice);
    }
  }, [fetcher.state, fetcher.data, show, onResult]);

  const pressed = shownId !== null;
  const sending = fetcher.state !== "idle";
  const action = pressed
    ? withLocale(`/favorites/${shownId}`, locale)
    : withLocale(`/favorites?izakaya_id=${izakayaId}`, locale);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    // JavaScript が動いているときは、ページを移らずに送る。送っている間の押しは、送らない
    event.preventDefault();
    if (sending) return;
    operation.current = pressed ? "favorite_remove" : "favorite_add";
    clear();
    void fetcher.submit({ inline: "1" }, { method: pressed ? "delete" : "post", action });
  };

  return { pressed, sending, action, onSubmit };
}

export function FavoriteButton(props: FavoriteButtonProps) {
  const t = useT();
  const { pressed, sending, action, onSubmit } = useFavoriteToggle(props);

  return (
    <form
      method="post"
      action={action}
      // React Router の経路の情報の取り込み（fog of war）の印。解除の送り先（/favorites/<番号>）は番号の入った経路で、URL ごとに経路の情報を取りに行くため、
      // 入れた後（送り先が替わったとき）に先に取る（通信が切れた後の最初の解除がエラーページにならないように。F7 の tasks.md T039）
      data-discover="true"
      onSubmit={onSubmit}
    >
      <Button
        type="submit"
        variant="outline"
        size="icon-lg"
        aria-pressed={pressed}
        aria-disabled={sending ? "true" : undefined}
        className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
      >
        <Heart aria-hidden="true" className={cn("size-5", pressed && "fill-accent-neon text-accent-neon")} />
        <span className="sr-only">{t.izakayas.favorite}</span>
      </Button>
    </form>
  );
}
