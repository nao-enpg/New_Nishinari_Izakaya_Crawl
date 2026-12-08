// ヘッダー（FR-002、docs/legacy/screens.md S00、research.md R-06）。
// サイト名（トップへ。言語を保つ）、JP / EN の切り替え、Google のロゴつきのログインのボタン。
// ロゴは飾り（alt を空に）。ボタンの文字に「Google」があるので、読み上げが重ならないようにする（D-028）。
// 現行の透明の地をやめ、背景つきにする（D-019。ライトでも読める）。
// ログインしていなければ「Googleログイン」（login-button.tsx）。ログイン中は「マイページ」と「ログアウト」（名前は出さない。現行どおり）。
// ログアウトは、JavaScript が無くても動くふつうのフォームの POST（reloadDocument で画面全体を読み直す。contracts/screens.md の「ヘッダー」）。
import { Form, useRouteLoaderData } from "react-router";

import { LocaleLink, LocaleSwitcher } from "~/components/locale-link";
import { LoginButton } from "~/components/login-button";
import { Button } from "~/components/ui/button";
import { useLocale, useT } from "~/i18n";
import type { loader } from "~/root";

export function SiteHeader() {
  const t = useT();
  const locale = useLocale();
  // エラーページでは loader のデータが無いことがある（無ければ、ログインしていない側を出す）
  const isLoggedIn = useRouteLoaderData<typeof loader>("root")?.isLoggedIn ?? false;
  return (
    <header className="sticky top-0 z-40 border-b bg-header backdrop-blur-sm">
      <div className="mx-auto flex min-h-14 max-w-6xl items-center justify-between gap-2 px-3 py-2 sm:px-4">
        <LocaleLink to="/" className="min-w-0 text-base leading-tight font-bold tracking-wide sm:text-lg">
          {t.header.title}
        </LocaleLink>
        <div className="flex shrink-0 items-center gap-1 sm:gap-3">
          <LocaleSwitcher
            className="flex items-center gap-1 text-sm"
            linkClassName="rounded-md px-1.5 py-1 font-medium underline-offset-4 hover:underline sm:px-2"
          />
          {isLoggedIn ? (
            <>
              <Button asChild variant="outline" size="lg">
                <LocaleLink to="/profile">{t.header.mypage}</LocaleLink>
              </Button>
              <Form method="post" action={`/logout?locale=${locale}`} reloadDocument>
                <Button type="submit" variant="outline" size="lg">
                  {t.header.logout}
                </Button>
              </Form>
            </>
          ) : (
            <LoginButton />
          )}
        </div>
      </div>
    </header>
  );
}
