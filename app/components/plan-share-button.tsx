// 旅程表の共有のボタン（旅程表の詳細。改善点の洗い出しの 7 の (1)。2026-12-24 Nao「1だけ対応」。差分台帳 C-049）。
// 「Xに投稿」のリンク（specs/005-plans の US5。R-10）を替えた。公開中の旅程表で、持ち主にも見ている人にも出す（非公開の旅程表は持ち主しか開けないので出さない）。
// - 押すと、共有のシート（Web Share API の navigator.share。LINE なども選べる）を開く。渡すのは title（旅程表名）・text（「<旅程表名> <share_message>」）・url（詳細の絶対 URL）
// - シートが無い端末（多くのパソコンのブラウザ）は、url だけをクリップボードにコピーし、画面の下の帯で「リンクをコピーしました。」と知らせる
// - シートを利用者が閉じた（AbortError）ときは何もしない。シートがほかの理由で失敗したときは、コピーに切り替える
// - コピーもできないときは、赤の帯で知らせ、ボタンの下に URL を入れた読むだけの欄を出してフォーカスし、中身を選んだ状態にする（利用者が自分でコピーできるように。PR #110 のレビュー）
// - シートを開いている間・コピーしている間は、もう一度押しても何もしない（連打で共有のシートを重ねて開かない。PR #110 のレビュー）。
//   押せないことは aria-disabled で伝え、disabled にはしない（押した直後にフォーカスを失わないため）
// - 画面が動き出すまでは押せない（JavaScript が無いと何もできないため。DeleteButton と同じ）
// - URL のオリジンは root の loader の値（要求の値ではない。R-10。staging と本番で違う）を呼ぶ側が渡す
import { Share2 } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { useHydrated } from "~/components/locale-link";
import { Button } from "~/components/ui/button";
import { useT } from "~/i18n";
import { useActionNotice } from "~/lib/auth/client-flash";

export type PlanShareButtonProps = {
  /** 共有する値（app/lib/plans/rules.ts の buildPlanShare の結果） */
  share: { url: string; text: string; title: string };
};

/** シートを利用者が閉じたか（このときは知らせもコピーもしない） */
function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

export function PlanShareButton({ share }: PlanShareButtonProps) {
  const t = useT();
  const hydrated = useHydrated();
  const notice = useActionNotice();
  const fieldId = useId();
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  // コピーもできなかったときに出す URL の欄
  const [showUrl, setShowUrl] = useState(false);
  const fieldRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!showUrl) return;
    fieldRef.current?.focus();
    fieldRef.current?.select();
  }, [showUrl]);

  const copy = useCallback(async () => {
    try {
      if (navigator.clipboard === undefined) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(share.url);
      setShowUrl(false);
      notice.show({ type: "success", key: "plans_link_copied" });
    } catch {
      notice.show({ type: "danger", key: "plans_link_copy_failure" });
      setShowUrl(true);
    }
  }, [notice, share.url]);

  const onClick = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    try {
      const data: ShareData = { title: share.title, text: share.text, url: share.url };
      if (typeof navigator.share === "function" && (typeof navigator.canShare !== "function" || navigator.canShare(data))) {
        try {
          await navigator.share(data);
          return;
        } catch (error) {
          if (isAbort(error)) return;
          // シートが開けなかった（許可が無いなど）ときは、コピーに切り替える
        }
      }
      await copy();
    } finally {
      busy.current = false;
      setPending(false);
    }
  }, [copy, share]);

  return (
    <div className="flex flex-col items-start gap-2">
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="h-11 shrink-0 px-4 aria-disabled:opacity-60"
        disabled={!hydrated}
        aria-disabled={pending || undefined}
        onClick={() => void onClick()}
      >
        <Share2 aria-hidden="true" className="size-4" />
        {t.plans.show.share}
      </Button>
      {showUrl && (
        <div className="flex w-72 max-w-full flex-col gap-1">
          <label htmlFor={fieldId} className="text-sm text-muted-foreground">
            {t.plans.show.share_link_label}
          </label>
          <input
            ref={fieldRef}
            id={fieldId}
            data-testid="plan-share-url"
            type="url"
            readOnly
            value={share.url}
            onFocus={(event) => event.currentTarget.select()}
            className="h-11 w-full rounded-md border bg-background px-3 text-base"
          />
        </div>
      )}
    </div>
  );
}
