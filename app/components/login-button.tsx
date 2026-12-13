// 「Googleログイン」のボタン（specs/003-auth-mypage の contracts/screens.md の「ヘッダー」、research.md R-09・R-12、tasks.md T039）。
// - ふだんは `/login?locale=<言語>&return_to=<今の画面>` へのリンク（JavaScript が動いていないときは、これで /login へ移る）。
//   今の画面が /login のときは、今の return_to（無ければ付けない）をそのまま使う（/login は戻り先にできない決まりなので、画面の中のボタンと同じ戻り先にする。tasks.md T089）
// - JavaScript が動いていれば、押したときにその場で Google ログインを始める（app/lib/auth/login-flow.client.ts）。
//   修飾キー（Ctrl・⌘・Shift・Alt）つきのクリックと、左以外のボタンは、ふつうのリンクのまま
// - アプリ内ブラウザなら、始めずに案内を出す（in-app-browser-notice.tsx。ページを移ったら消す。tasks.md T068）
// - 処理中は、ロゴの代わりに回る印を出し、押せない状態にする（aria-busy・aria-disabled）。bfcache で戻ったときは、root の Layout の中の部品（LoginFlowBridge）が押せる状態に戻す
// - /login の画面のボタン（LoginPageButton）は、同じ押す処理と処理中の状態を共有する（押す前に画面が動き出すのを待つ。tasks.md T057）
// - 画面の中のボタン（LoginStartButton。F5 の旅程表一覧の「旅程表を作成(Googleログイン)」。specs/005-plans の research.md S-04、tasks.md T018）は、
//   同じ押す処理で、戻り先を呼ぶ側が渡す（ログインの後に作成の画面へ移る）。文言も呼ぶ側が渡す
// Google のロゴは飾り（alt を空に）。ボタンの文字に「Google」があるので、読み上げが重ならないようにする（D-028）。
import { LoaderCircle } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useLocation, useRouteLoaderData } from "react-router";

import { InAppBrowserNotice } from "~/components/in-app-browser-notice";
import { useHydrated } from "~/components/locale-link";
import { Button } from "~/components/ui/button";
import { noticeKeyFor } from "~/lib/action-notice";
import { useActionNotice } from "~/lib/auth/client-flash";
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

/** 押す処理と処理中の状態、アプリ内ブラウザの案内を出すか（ヘッダーのリンクと /login のボタンが、それぞれ使う） */
function useLoginStart(): { busy: boolean; showNotice: boolean; start: (returnTo: string) => void } {
  const locale = useLocale();
  const { key } = useLocation();
  const [showNotice, setShowNotice] = useState(false);
  // ページを移ったら（サイトの中の移動で location.key が変わったら）案内を消す
  useEffect(() => {
    setShowNotice(false);
  }, [key]);
  const data = useRouteLoaderData<typeof loader>("root");
  const firebase = data?.firebase ?? null;
  const { show } = useActionNotice();
  const status = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const busy = status === "busy";

  function start(returnTo: string): void {
    // 処理中の押し直しは無視する
    if (busy) return;
    void getLoginFlow().start({
      config: firebase,
      returnTo,
      locale,
      // 通信・サーバーの失敗を分けて帯に出す（specs/007-error-notices の research.md R-10、tasks.md T044）
      onFailure: (failure) => {
        const notice = noticeKeyFor("login", failure);
        if (notice !== null) show(notice);
      },
      onInAppBrowser: () => setShowNotice(true),
    });
  }
  return { busy, showNotice, start };
}

// ロゴ（処理中は回る印）と「Googleログイン」の文字
function LoginButtonContent({ busy }: { busy: boolean }) {
  const t = useT();
  return (
    <>
      {busy ? (
        <LoaderCircle aria-hidden="true" className="size-6 animate-spin p-1 motion-reduce:animate-none" />
      ) : (
        <img src="/images/web_dark_rd_na.svg" alt="" width={24} height={24} className="size-6" />
      )}
      {t.header.login}
    </>
  );
}

const BUTTON_CLASS = "gap-1.5 pl-1 aria-disabled:pointer-events-none aria-disabled:opacity-50";

export function LoginButton() {
  const locale = useLocale();
  const { pathname, search } = useLocation();
  const { busy, showNotice, start } = useLoginStart();
  // 戻り先: 今の画面。/login の画面なら、その return_to（無ければ空。空は、流れの中でその言語のトップになる。値の確かめも流れの中）
  const place = pathname === "/login" ? (new URLSearchParams(search).get("return_to") ?? "") : pathname + search;
  const href = `/login?locale=${locale}${place === "" ? "" : `&return_to=${encodeURIComponent(place)}`}`;

  function onClick(event: React.MouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    // その場で始める。処理中の押し直しも、/login へ移さずに無視する（start の中で見る）
    event.preventDefault();
    start(place);
  }

  // 案内（ヘッダーの外へはみ出す、ボタンの右下の小さな枠）の位置の基準にするため、relative の要素で包む
  return (
    <div className="relative">
      <Button asChild variant="outline" size="lg" className={BUTTON_CLASS}>
        <a
          href={href}
          onClick={onClick}
          aria-busy={busy ? "true" : undefined}
          aria-disabled={busy ? "true" : undefined}
        >
          <LoginButtonContent busy={busy} />
        </a>
      </Button>
      <InAppBrowserNotice show={showNotice} placement="header" />
    </div>
  );
}

/**
 * /login の画面のボタン（tasks.md T057、contracts/screens.md の「ログインの画面」）。
 * 画面が動き出すまで押せない（disabled。動き出す前は何も起きないので）。押した後はヘッダーと同じ流れで、戻り先は returnTo（loader が確かめた値）。
 */
export function LoginPageButton({ returnTo }: { returnTo: string }) {
  const hydrated = useHydrated();
  const { busy, showNotice, start } = useLoginStart();
  return (
    <div className="flex w-full flex-col items-center gap-3">
      <Button
        type="button"
        variant="outline"
        size="lg"
        className={BUTTON_CLASS}
        disabled={!hydrated}
        onClick={() => start(returnTo)}
        aria-busy={busy ? "true" : undefined}
        aria-disabled={busy ? "true" : undefined}
      >
        <LoginButtonContent busy={busy} />
      </Button>
      <InAppBrowserNotice show={showNotice} placement="inline" />
    </div>
  );
}

/**
 * 画面の中の「ログインしてから、この画面へ進む」ボタン（旅程表一覧の「旅程表を作成(Googleログイン)」。S-04）。
 * ヘッダーの「Googleログイン」と同じ流れで、ログインの後は returnTo（サイトの中のパスとクエリ。言語を含む。例 `/plans/new?locale=en`）に移る。
 * JavaScript が動いていないときは `/login?locale=<言語>&return_to=<returnTo>` へのリンク（C-001）。修飾キーつき・左以外のクリックは、ふつうのリンクのまま。
 * 処理中は回る印を出して押せない状態にする。アプリ内ブラウザの案内はボタンのすぐ下（inline）。見た目は、ボタンの文字（children）だけ（ロゴは付けない）
 */
export function LoginStartButton({ returnTo, children }: { returnTo: string; children: string }) {
  const locale = useLocale();
  const { busy, showNotice, start } = useLoginStart();
  const href = `/login?locale=${locale}&return_to=${encodeURIComponent(returnTo)}`;

  function onClick(event: React.MouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    start(returnTo);
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <Button asChild size="lg" className="aria-disabled:pointer-events-none aria-disabled:opacity-50">
        <a href={href} onClick={onClick} aria-busy={busy ? "true" : undefined} aria-disabled={busy ? "true" : undefined}>
          {busy && <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />}
          {children}
        </a>
      </Button>
      <InAppBrowserNotice show={showNotice} placement="inline" />
    </div>
  );
}
