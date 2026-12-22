// Google のログインのボタン（specs/003-auth-mypage の contracts/screens.md の「ログインの画面」、research.md R-09・R-12、tasks.md T039・T057）。
// - /login の画面のボタン（LoginPageButton）: 押したときにその場で Google ログインを始める（app/lib/auth/login-flow.client.ts）。
//   画面が動き出すまで押せない（disabled）。戻り先は /login の loader が確かめた値
// - アプリ内ブラウザなら、始めずにボタンのすぐ下へ案内を出す（in-app-browser-notice.tsx。ページを移ったら消す。tasks.md T068）
// - 処理中は、ロゴの代わりに回る印を出し、押せない状態にする（aria-busy・aria-disabled）。bfcache で戻ったときは、root の Layout の中の部品（LoginFlowBridge）が押せる状態に戻す
// - 画面の中の「旅程表を作成(Googleログイン)」（LoginStartButton）は、/login へのふつうのリンク
// F9（specs/009-design-refresh の FR-020、research.md R-04、tasks.md T031）から、Google のログインを始めるのは /login のボタンだけ。
// ヘッダーの「Googleログイン」（LoginButton）は無くなり、ナビの「ログイン」（/login へのふつうのリンク。app/components/bottom-nav.tsx）になった。
// Google のロゴは飾り（alt を空に）。ボタンの文字に「Google」があるので、読み上げが重ならないようにする（D-028）。
import { LoaderCircle } from "lucide-react";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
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

/** 押す処理と処理中の状態、アプリ内ブラウザの案内を出すか（/login のボタンが使う） */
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

/**
 * 欧文の文字のすぐ後に和文の文字が続く所に <wbr> を入れる（「Googleログイン」→「Google<wbr>ログイン」）。
 * 文字の側は break-keep（和文の文字の間で折り返さない）と組み、狭い幅では「Google」と「ログイン」の境目でだけ折り返す
 * （「Googleログ」「イン」のように語の途中で折れない）。<wbr> は読み上げの名前と textContent を変えない。英語は空白で折り返す
 */
function withScriptBreaks(text: string): ReactNode[] {
  return text
    .split(/(?<=[A-Za-z])(?=[^\u0000-\u007F])/u)
    .flatMap((part, index) => (index === 0 ? [part] : [<wbr key={index} />, part]));
}

// ロゴ（処理中は回る印）と「Googleログイン」の文字。
// ロゴは縮めない（shrink-0）。文字は狭い幅で折り返す（BUTTON_CLASS の whitespace-normal。tasks.md T048）
function LoginButtonContent({ busy }: { busy: boolean }) {
  const t = useT();
  return (
    <>
      {busy ? (
        <LoaderCircle aria-hidden="true" className="size-6 animate-spin p-1 motion-reduce:animate-none" />
      ) : (
        <img src="/images/web_dark_rd_na.svg" alt="" width={24} height={24} className="size-6 shrink-0" />
      )}
      <span className="break-keep">{withScriptBreaks(t.header.login)}</span>
    </>
  );
}

// 狭い幅（拡大 200% のスマホ。CSS の幅 195px）では、ボタンを枠の幅までにして（max-w-full）文字を折り返し、高さを文字に合わせて伸ばす
// （h-auto・min-h-11。押せる大きさの 44px は保つ）。ふつうの幅（390px・1280px）では今までどおり1行で、高さ 44px（tasks.md T048）
// F22（specs/022-header-buttons の research.md R-03）: 副のボタンは暗い塗りになったが、Google のログインのボタンは「Sign in with Google」のブランドの決まり（枠と地）に
// 合わせて、今までの枠の線（--input）と透明の地のまま残す（角は Google の決まりで認められている丸い形）
const BUTTON_CLASS =
  "h-auto min-h-11 max-w-full gap-1.5 border-input bg-transparent py-1 pl-1 whitespace-normal hover:bg-input-surface aria-expanded:bg-input-surface aria-disabled:pointer-events-none aria-disabled:opacity-50";

/**
 * /login の画面のボタン（tasks.md T057、contracts/screens.md の「ログインの画面」）。
 * 画面が動き出すまで押せない（disabled。動き出す前は何も起きないので）。戻り先は returnTo（loader が確かめた値）。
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
      <InAppBrowserNotice show={showNotice} />
    </div>
  );
}

/**
 * 画面の中の「ログインしてから、この画面へ進む」リンク（旅程表一覧の「旅程表を作成(Googleログイン)」。specs/005-plans の research.md S-04）。
 * F9 から、その場で Google のログインを始めず、`/login?locale=<言語>&return_to=<returnTo>` へのふつうのリンク（ボタンの見た目）にする
 * （specs/009-design-refresh の FR-020、contracts/screens.md の 7、tasks.md の「ログインへの入口の洗い出し」と T031）。
 * /login で紹介を見てからボタンでログインし、ログインの後は returnTo（サイトの中のパスとクエリ。言語を含む。例 `/plans/new?locale=en`）に移る。
 * 戻り先の確かめ（自サイトの道だけ）は /login の loader がする。見た目は、ボタンの文字（children）だけ（ロゴは付けない）
 */
export function LoginStartButton({ returnTo, children }: { returnTo: string; children: string }) {
  const locale = useLocale();
  const href = `/login?locale=${locale}&return_to=${encodeURIComponent(returnTo)}`;
  return (
    <Button asChild size="lg">
      <a href={href}>{children}</a>
    </Button>
  );
}
