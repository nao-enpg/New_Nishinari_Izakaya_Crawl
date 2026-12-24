// 旅程表の共有のボタン（旅程表の詳細。改善点の洗い出しの 7 の (1)。2026-12-24 Nao「1だけ対応」。差分台帳 C-047）。
// 「Xに投稿」のリンク（specs/005-plans の US5。R-10）を替えた。公開中の旅程表で、持ち主にも見ている人にも出す（非公開の旅程表は持ち主しか開けないので出さない）。
// - 押すと、共有のシート（Web Share API の navigator.share。LINE なども選べる）を開く。渡すのは title（旅程表名）・text（「<旅程表名> <share_message>」）・url（詳細の絶対 URL）
// - シートが無い端末（多くのパソコンのブラウザ）は、url だけをクリップボードにコピーし、画面の下の帯で「リンクをコピーしました。」と知らせる。
//   コピーもできないときは、赤の帯「リンクをコピーできませんでした。」
// - シートを利用者が閉じた（AbortError）ときは何もしない。シートがほかの理由で失敗したときは、コピーに切り替える
// - 画面が動き出すまでは押せない（JavaScript が無いと何もできないため。DeleteButton と同じ）
// - URL のオリジンは root の loader の値（要求の値ではない。R-10。staging と本番で違う）を呼ぶ側が渡す
import { Share2 } from "lucide-react";
import { useCallback } from "react";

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

  const copy = useCallback(async () => {
    try {
      if (navigator.clipboard === undefined) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(share.url);
      notice.show({ type: "success", key: "plans_link_copied" });
    } catch {
      notice.show({ type: "danger", key: "plans_link_copy_failure" });
    }
  }, [notice, share.url]);

  const onClick = useCallback(async () => {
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
  }, [copy, share]);

  return (
    <Button type="button" variant="outline" size="lg" className="h-11 shrink-0 px-4" disabled={!hydrated} onClick={() => void onClick()}>
      <Share2 aria-hidden="true" className="size-4" />
      {t.plans.show.share}
    </Button>
  );
}
