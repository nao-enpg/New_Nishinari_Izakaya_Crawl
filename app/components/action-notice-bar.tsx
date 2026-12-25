// 画面の下の帯（specs/007-error-notices の research.md R-01・R-05、contracts/screens.md の 2、data-model.md の 6、tasks.md T013）。
// 画面を移らずに出す知らせ（ブラウザ側の知らせすべて。S-01 の A）を、画面の下に貼り付けて出す。状態は app/lib/auth/client-flash.tsx。
// - 位置: position: fixed で画面の下（bottom: var(--nav-offset)。スマホでは下のナビの上。specs/009-design-refresh の contracts/screens.md の 1、research.md R-03）。
//   幅は本文と同じ（max-w-6xl）で、左右と下に余白（左右は横向きの iPhone の左右の安全域も足す。T039 のレビュー）。iPhone の下の端の余白は、スマホでは --nav-offset に入っているので二重に足さない
//   （下の余白は max(0.75rem, env(safe-area-inset-bottom) - var(--nav-offset))。パソコンの幅では --nav-offset が 0 なので、今までどおり下の端の余白を足す）
// - 中身（左から）: 種類の印・読み上げだけの種類の名前・文（ここにだけ role を付ける）、［ログインの画面へのリンク］、閉じるボタン（44×44 px）
//   色・印・役割は FlashMessage と同じ（danger・alert は role="alert"、success・notice は role="status"）。フォーカスは動かさない
// - 色（F9。docs/design.md の 1・4、tasks.md T010）: FlashMessage と同じ暗い地の4種類（--flash-*）。角 12px。影は付けない（暗い地では効かない）
// - 知らせごとに key（番号）を替えて出し直す（同じ文が続いても読み上げ直す）
// - 読み上げの場所（T056 のレビューで直した）: role="status" は中身ごと差し込むと読み上げられないことがあるので、中身の空の role="status" の要素を
//   いつも置いておき（知らせが無いときも。場所を取らない）、中身だけを入れ替える。role="alert" は差し込みで読み上げられるので、知らせのときだけ置く。
//   知らせが無いときは、帯の見た目・data-testid="action-notice"・ボタン・リンクを出さない（帯は見えない）
// - 下の空き: 帯の高さを ResizeObserver で測り、本文の最後に同じ高さの空きを置き、<html> に scroll-padding-bottom を付ける
//   （一番下の内容も帯の上までスクロールでき、Tab で移ったフォーカスが帯に隠れない。WCAG 2.4.11）。
//   書く値は calc(<帯の高さ>px + var(--nav-offset) + var(--oji-button-space, 0px))（ナビの分と、右下のおぢのボタンの分〈出している間だけ。
//   oji-button.tsx が書く〉を上書きして消さない）。帯が消えたら書いた値を外し、CSS の値（app.css）に戻る
//   あわせて <html> に --action-notice-height（<帯の高さ>px）を書く。右下のおぢのボタン（app/components/oji-button.tsx）はこの分だけ上へ動き、帯にもフォーカスにも隠れない。帯が消えたら外す
// - 行き先のリンク（F14。specs/014-in-page-actions の research.md R-03・S-01 の A）: 知らせが link を持つときだけ、ログインのボタンと同じ場所・見た目（高さ 44px）で
//   サイトの中のリンク（LocaleLink。言語を付ける）を出す。押して移ると、帯は移動で消える
// - 文に埋める値（F24。specs/024-izakaya-checkins の research.md R-10）: 知らせが values を持つときだけ、文の {名前} を埋める（遠いときの距離）
// - 閉じるボタン: 押すと消える。押したときに閉じるボタンにフォーカスがあれば、帯を出した操作の要素（画面に残っていれば）か本文の見出しへ移す
import { X } from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";

import { FLASH_STYLES } from "~/components/flash-message";
import { LocaleLink } from "~/components/locale-link";
import { Button } from "~/components/ui/button";
import { useLocale, useT, type Locale } from "~/i18n";
import { fillMessage } from "~/i18n/fill";
import type { NoticeSpec } from "~/lib/action-notice";
import { focusAfterClose, useActionNotice } from "~/lib/auth/client-flash";
import { cn } from "~/lib/utils";

/** 帯の文。文に埋める値（values。F24 の遠いときの距離）があれば {名前} を埋める */
function noticeText(template: string, notice: NoticeSpec): string {
  return notice.values === undefined ? template : fillMessage(template, notice.values);
}

/** ログインの画面へのリンク（R-05）。戻り先は今の画面（パスとクエリ） */
export function actionNoticeLoginHref(locale: Locale, pathname: string, search: string): string {
  return `/login?locale=${locale}&return_to=${encodeURIComponent(pathname + search)}`;
}

/** 本文の見出し（閉じた後のフォーカスの移り先）。フォーカスを受けられるように tabindex="-1" を付ける */
export function findMainHeading(): HTMLElement | null {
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
    root.style.scrollPaddingBottom = `calc(${height}px + var(--nav-offset) + var(--oji-button-space, 0px))`;
    // 帯の高さを CSS の変数にも書く（右下に固定したおぢのボタンが帯の上へ逃げる。specs/010-oji-consult の contracts/screens.md の 1）
    root.style.setProperty("--action-notice-height", `${height}px`);
    return () => {
      root.style.scrollPaddingBottom = "";
      root.style.removeProperty("--action-notice-height");
    };
  }, [height]);

  function close() {
    const hadFocus = document.activeElement === closeRef.current;
    const target = returnFocusTo;
    clear();
    if (hadFocus) focusAfterClose(target, findMainHeading);
  }

  const style = notice === null ? null : FLASH_STYLES[notice.type];
  // 文の要素の中身（印・読み上げだけの種類の名前・文）。知らせごとに key（番号）を替えて作り直す（同じ文が続いても読み上げ直す）
  const content =
    notice === null || style === null ? null : (
      <Fragment key={id}>
        <style.Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span>
          <span className="sr-only">{t.flash.types[notice.type]}: </span>
          {noticeText(t.flash.messages[notice.key], notice)}
        </span>
      </Fragment>
    );
  const textClassName = "flex flex-1 items-start gap-2 py-2";

  return (
    <>
      {/* 本文の最後の空き（帯に隠れる分）。読み上げない */}
      {notice !== null && <div aria-hidden="true" style={{ height }} />}
      {/* 知らせが無いときも、この要素と role="status" の場所は置いたまま（帯の見た目・data-testid・ボタンは出さない。場所を取らず、押す邪魔もしない） */}
      <div
        ref={barRef}
        data-testid={notice !== null ? "action-notice" : undefined}
        className={cn(
          "fixed inset-x-0 bottom-(--nav-offset) z-50",
          // 左右の余白は 1rem と横向きの左右の安全域（fixed なので <body> の余白〈app/app.css〉を受けない。T039 のレビュー）
          notice !== null
            ? "pr-[calc(1rem+env(safe-area-inset-right))] pb-[max(0.75rem,calc(env(safe-area-inset-bottom)-var(--nav-offset)))] pl-[calc(1rem+env(safe-area-inset-left))]"
            : "pointer-events-none",
        )}
      >
        <div className={cn(style !== null && "mx-auto flex max-w-6xl items-center gap-2 rounded-lg border py-1 pr-1 pl-4 text-sm", style?.className)}>
          {/* role="status" の場所（いつも置く。中身だけを入れ替える）。空の間は場所を取らない（absolute。display: none にはしない） */}
          <p role="status" className={style?.role === "status" ? textClassName : "absolute"}>
            {style?.role === "status" && content}
          </p>
          {/* role="alert" は差し込みで読み上げられるので、知らせのときだけ置く */}
          {style?.role === "alert" && (
            <p key={id} role="alert" className={textClassName}>
              {content}
            </p>
          )}
          {notice?.login === true && (
            <Button asChild variant="outline" size="lg" className="h-11 shrink-0 px-4">
              <a href={actionNoticeLoginHref(locale, pathname, search)}>{t.action_notice.login}</a>
            </Button>
          )}
          {notice?.link !== undefined && (
            <Button asChild variant="outline" size="lg" className="h-11 shrink-0 px-4">
              <LocaleLink to={notice.link.to}>{t.action_notice[notice.link.label]}</LocaleLink>
            </Button>
          )}
          {notice !== null && (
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
          )}
        </div>
      </div>
    </>
  );
}

/**
 * 帯と同じ知らせを、その場（シートの中など）に出す形（F14。specs/014-in-page-actions の research.md R-08）。
 * おぢのシート（Radix の Dialog。モーダル）が開いている間は、画面の下の帯がシートに隠れ、シートの外は読み上げからも外れるため、
 * シートの中の「追加」の結果は、旅程表を選ぶ欄の下にこの形で出す。色・印・読み上げの役割・リンク（ログイン・旅程表を見る）は帯と同じ。閉じるボタンは無い
 * （次の送信で消える）。role="status" の場所はいつも置き、中身だけを入れ替える（帯と同じ理由）。id が替わると出し直す（同じ文でも読み上げ直す）
 */
export function InlineActionNotice({ notice, id }: { notice: NoticeSpec | null; id: number }) {
  const t = useT();
  const locale = useLocale();
  const { pathname, search } = useLocation();
  const style = notice === null ? null : FLASH_STYLES[notice.type];
  const content =
    notice === null || style === null ? null : (
      <Fragment key={id}>
        <style.Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span>
          <span className="sr-only">{t.flash.types[notice.type]}: </span>
          {noticeText(t.flash.messages[notice.key], notice)}
        </span>
      </Fragment>
    );
  const textClassName = "flex flex-1 items-start gap-2";
  return (
    <div
      data-testid={notice !== null ? "inline-action-notice" : undefined}
      className={cn(style !== null && "flex flex-col gap-2 rounded-lg border px-4 py-3 text-sm", style?.className)}
    >
      <p role="status" className={style?.role === "status" ? textClassName : "sr-only"}>
        {style?.role === "status" && content}
      </p>
      {style?.role === "alert" && (
        <p key={id} role="alert" className={textClassName}>
          {content}
        </p>
      )}
      {notice?.login === true && (
        <Button asChild variant="outline" size="lg" className="h-11 self-start px-4">
          <a href={actionNoticeLoginHref(locale, pathname, search)}>{t.action_notice.login}</a>
        </Button>
      )}
      {notice?.link !== undefined && (
        <Button asChild variant="outline" size="lg" className="h-11 self-start px-4">
          <LocaleLink to={notice.link.to}>{t.action_notice[notice.link.label]}</LocaleLink>
        </Button>
      )}
    </div>
  );
}
