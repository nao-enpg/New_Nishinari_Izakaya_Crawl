// 「Googleログイン」のボタン（specs/003-auth-mypage の contracts/screens.md の「ヘッダー」、research.md R-09・R-12、tasks.md T039）。
// - ふだんは `/login?locale=<言語>&return_to=<今の画面>` へのリンク（JavaScript が動いていないときは、これで /login へ移る）
// - JavaScript が動いていれば、押したときにその場で Google ログインを始める（app/lib/auth/login-flow.client.ts）。
//   修飾キー（Ctrl・⌘・Shift・Alt）つきのクリックと、左以外のボタンは、ふつうのリンクのまま
// - 処理中は、ロゴの代わりに回る印を出し、押せない状態にする（aria-busy・aria-disabled）。bfcache で戻ったときは、root の App が押せる状態に戻す
// Google のロゴは飾り（alt を空に）。ボタンの文字に「Google」があるので、読み上げが重ならないようにする（D-028）。
import { LoaderCircle } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useLocation, useRouteLoaderData } from "react-router";

import { Button } from "~/components/ui/button";
import { useClientFlash } from "~/lib/auth/client-flash";
import { getLoginFlow, type LoginFlowStatus } from "~/lib/auth/login-flow.client";
import { useLocale, useT } from "~/i18n";
import type { loader } from "~/root";

// サーバーの描画では呼ばれない（サーバーには getLoginFlow が無い。購読と読み取りはブラウザだけ）
function subscribe(listener: () => void): () => void {
  return getLoginFlow().subscribe(listener);
}
function getSnapshot(): LoginFlowStatus {
  return getLoginFlow().getSnapshot();
}
function getServerSnapshot(): LoginFlowStatus {
  return "idle";
}

export function LoginButton() {
  const t = useT();
  const locale = useLocale();
  const { pathname, search } = useLocation();
  const data = useRouteLoaderData<typeof loader>("root");
  const firebase = data?.firebase ?? null;
  const { show } = useClientFlash();
  const status = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const busy = status === "busy";
  const place = pathname + search;
  const href = `/login?locale=${locale}&return_to=${encodeURIComponent(place)}`;

  function onClick(event: React.MouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    // その場で始める。処理中の押し直しも、/login へ移さずに無視する
    event.preventDefault();
    if (busy) return;
    void getLoginFlow().start({
      config: firebase,
      returnTo: place,
      locale,
      onFailure: () => show({ type: "danger", key: "oauth_login_failure" }),
    });
  }

  return (
    <Button
      asChild
      variant="outline"
      size="lg"
      className="gap-1.5 pl-1 aria-disabled:pointer-events-none aria-disabled:opacity-50"
    >
      <a
        href={href}
        onClick={onClick}
        aria-busy={busy ? "true" : undefined}
        aria-disabled={busy ? "true" : undefined}
      >
        {busy ? (
          <LoaderCircle aria-hidden="true" className="size-6 animate-spin p-1 motion-reduce:animate-none" />
        ) : (
          <img src="/images/web_dark_rd_na.svg" alt="" width={24} height={24} className="size-6" />
        )}
        {t.header.login}
      </a>
    </Button>
  );
}
