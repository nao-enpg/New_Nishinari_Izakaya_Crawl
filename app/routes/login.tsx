// ログインの画面（`/login`。specs/003-auth-mypage の contracts/screens.md の「ログインの画面」、contracts/http.md、research.md R-10・R-12、FR-004・FR-033、tasks.md T057）。
// - ログイン済みなら、画面を出さずに戻り先（確かめた return_to か、その言語のトップ）へ 302 で移す
// - 未ログインなら、見出し・短い説明・「Googleログイン」のボタン。ボタンは画面が動き出すまで押せない（disabled）。
//   JavaScript が無いときは <noscript> で、JavaScript が要る旨を案内する
// - 押した後の流れは app/components/login-button.tsx。戻り先は loader が確かめた値。ここに action は無い（GET 以外は 404）
// - 写真の上の枠には半透明の地を敷く（research.md R-06）
// - F9（specs/009-design-refresh の contracts/screens.md の 6、tasks.md T030）: 上から 見出し → 紹介のスライド（LoginIntro）→ ボタン → 説明 →
//   アプリ内ブラウザの案内（ボタンの部品の中）→ <noscript> の文。ボタンはスライドの外で、どの枚を見ていても見える。
//   スマホでスクロールしなくても、スライドとボタンが最初の画面（下のナビの上）に入るよう、上下の余白を詰める。
//   写真の上の枠は、カードと同じ角（20px）と飾りの線にし、影を付けない（docs/design.md の 4。tasks.md の T011 の補い）。
//   ログイン中に開いたときは今の振る舞いのまま（loader が画面を出さずに移す。紹介は出ない）
// - 本文の一番下に、お問い合わせ・利用規約・プライバシーポリシーへのリンク（LegalLinks。F9 の FR-021、C-031。フッターの代わり）。
//   枠は残りの高さの中で上下の中央に置き、リンクはその下（本文の一番下）
// - 説明の下に、利用規約とプライバシーポリシーへの同意の一文（Issue #23。差分台帳 A-007）。リンクは置かず、すぐ下の LegalLinks を指す
//   （2026-12-22 Nao「説明の下部にたす。これならそのすぐ下に規約があるからok」）
import { redirect } from "react-router";

import type { Route } from "./+types/login";
import { LegalLinks } from "~/components/legal-links";
import { LoginPageButton } from "~/components/login-button";
import { LoginIntro } from "~/components/login-intro";
import { PhotoBackground } from "~/components/photo-background";
import { getLocale, useT } from "~/i18n";
import { resolveReturnTo, sanitizeReturnTo, topPath } from "~/lib/auth/return-to";
import { userContext } from "~/lib/auth/user-context";

export function loader({ request, context }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const locale = getLocale(url);
  const returnTo = url.searchParams.get("return_to");
  if (context.get(userContext) !== null) {
    throw redirect(resolveReturnTo(returnTo, url.origin, locale), 302);
  }
  return { returnTo: sanitizeReturnTo(returnTo, url.origin) ?? topPath(locale) };
}

export default function Login({ loaderData }: Route.ComponentProps) {
  const t = useT();
  return (
    <main className="flex min-h-[calc(100svh-3.5rem-var(--nav-offset))] flex-col items-center gap-4 px-4 py-4 md:py-8">
      <PhotoBackground />
      <div className="flex w-full flex-1 items-center justify-center">
        <div className="w-full max-w-md space-y-4 rounded-[20px] border bg-photo-scrim p-4 text-center text-photo-foreground md:space-y-6 md:p-8">
          <h1 className="text-2xl">{t.login.heading}</h1>
          <LoginIntro />
          <div className="flex justify-center">
            <LoginPageButton returnTo={loaderData.returnTo} />
          </div>
          <p>{t.login.description}</p>
          <p>{t.login.consent}</p>
          <noscript>
            <p className="font-bold">{t.login.noscript}</p>
          </noscript>
        </div>
      </div>
      <LegalLinks />
    </main>
  );
}
