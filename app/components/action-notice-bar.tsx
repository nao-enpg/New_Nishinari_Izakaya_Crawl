// 画面の下の帯（specs/007-error-notices の research.md R-01・R-05、contracts/screens.md の 2、data-model.md の 6、tasks.md T013）。
// 画面を移らずに出す知らせ（ブラウザ側の知らせすべて。S-01 の A）を、画面の下に貼り付けて出す。状態は app/lib/auth/client-flash.tsx。
// - 位置: position: fixed で画面の下。幅は本文と同じ（max-w-6xl）で、左右と下に余白。iPhone の下の端は env(safe-area-inset-bottom) を足す
// - 中身（左から）: 種類の印・読み上げだけの種類の名前・文（ここにだけ role を付ける）、［ログインの画面へのリンク］、閉じるボタン（44×44 px）
//   色・印・役割は FlashMessage と同じ（danger・alert は role="alert"、success・notice は role="status"）。フォーカスは動かさない
// - 知らせごとに key（番号）を替えて出し直す（同じ文が続いても読み上げ直す）
// - 下の空き: 帯の高さを ResizeObserver で測り、本文の最後に同じ高さの空きを置き、<html> に scroll-padding-bottom を付ける
//   （一番下の内容も帯の上までスクロールでき、Tab で移ったフォーカスが帯に隠れない。WCAG 2.4.11）
// - 閉じるボタン: 押すと消える。押したときに閉じるボタンにフォーカスがあれば、帯を出した操作の要素（画面に残っていれば）か本文の見出しへ移す
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";

import { FLASH_STYLES } from "~/components/flash-message";
import { Button } from "~/components/ui/button";
import { useLocale, useT, type Locale } from "~/i18n";
import { focusAfterClose, useActionNotice } from "~/lib/auth/client-flash";
import { cn } from "~/lib/utils";

/** ログインの画面へのリンク（R-05）。戻り先は今の画面（パスとクエリ） */
export function actionNoticeLoginHref(locale: Locale, pathname: string, search: string): string {
  return `/login?locale=${locale}&return_to=${encodeURIComponent(pathname + search)}`;
}

/** 本文の見出し（閉じた後のフォーカスの移り先）。フォーカスを受けられるように tabindex="-1" を付ける */
function findMainHeading(): HTMLElement | null {
  const heading = document.querySelector<HTMLElement>("main h1") ?? document.querySelector<HTMLElement>("main h2");
  if (heading !== null && !heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
  return heading;
}

export function ActionNoticeBar() {
  const t = useT();
  const locale = useLocale();
  const { pathname, search } = useLocation();
  const { notice, id, returnFocusTo, clear } = useActionNotice();
  const barRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [height, setHeight] = useState(0);

  // 帯の高さを測る（文の長さ・画面の幅で変わる）。出ていないときは 0
  useEffect(() => {
    const bar = barRef.current;
    if (notice === null || bar === null) {
      setHeight(0);
      return;
    }
    const measure = () => setHeight(bar.getBoundingClientRect().height);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [notice, id]);

  // <html> の scroll-padding-bottom（フォーカスとスクロールの止まる位置を帯の上にする）
  useEffect(() => {
    if (height <= 0) return;
    const root = document.documentElement;
    root.style.scrollPaddingBottom = `${height}px`;
    return () => {
      root.style.scrollPaddingBottom = "";
    };
  }, [height]);

  if (notice === null) return null;
  const { role, Icon, className } = FLASH_STYLES[notice.type];

  function close() {
    const hadFocus = document.activeElement === closeRef.current;
    const target = returnFocusTo;
    clear();
    if (hadFocus) focusAfterClose(target, findMainHeading);
  }

  return (
    <>
      {/* 本文の最後の空き（帯に隠れる分）。読み上げない */}
      <div aria-hidden="true" style={{ height }} />
      <div ref={barRef} data-testid="action-notice" className="fixed inset-x-0 bottom-0 z-50 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className={cn("mx-auto flex max-w-6xl items-center gap-2 rounded-lg border py-1 pr-1 pl-4 text-sm shadow-lg", className)}>
          <p key={id} role={role} className="flex flex-1 items-start gap-2 py-2">
            <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>
              <span className="sr-only">{t.flash.types[notice.type]}: </span>
              {t.flash.messages[notice.key]}
            </span>
          </p>
          {notice.login === true && (
            <Button asChild variant="outline" size="lg" className="h-11 shrink-0 px-4">
              <a href={actionNoticeLoginHref(locale, pathname, search)}>{t.action_notice.login}</a>
            </Button>
          )}
          <Button
            ref={closeRef}
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t.action_notice.close}
            className="size-11 shrink-0 text-current hover:bg-current/10 hover:text-current"
            onClick={close}
          >
            <X aria-hidden="true" className="size-5" />
          </Button>
        </div>
      </div>
    </>
  );
}
