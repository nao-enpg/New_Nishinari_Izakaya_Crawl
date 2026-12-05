// エラーページ（FR-017、docs/legacy/screens.md S11、research.md R-11、C-013・Q-006）。
// サイトの枠（ヘッダー）の中に、表示中の言語で出し、言語を保ってトップへ戻れるようにする。
// 404 と 405（GET・HEAD 以外の要求。入口で 404 に直す）は「見つかりません」、それ以外は「エラーが発生しました」。
// 失敗の詳細（メッセージ・スタック）は出さない。失敗はログに出す（app/entry.server.tsx）。
import { LocaleLink } from "~/components/locale-link";
import { Button } from "~/components/ui/button";
import { useT } from "~/i18n";

export function isNotFoundStatus(status: number): boolean {
  return status === 404 || status === 405;
}

export function ErrorPage({ status }: { status: number }) {
  const t = useT();
  const notFound = isNotFoundStatus(status);
  return (
    <main className="mx-auto flex min-h-[calc(100svh-3.5rem)] max-w-xl flex-col items-center justify-center gap-4 px-4 py-12 text-center">
      <p aria-hidden="true" className="text-6xl font-bold tracking-wider text-primary md:text-7xl">
        {notFound ? 404 : status}
      </p>
      <h1 className="text-2xl font-bold md:text-3xl">
        {notFound ? t.errors.not_found.title : t.errors.server_error.title}
      </h1>
      <p className="text-muted-foreground">{notFound ? t.errors.not_found.body : t.errors.server_error.body}</p>
      <Button asChild size="lg" className="mt-2 h-10 px-5 text-base">
        <LocaleLink to="/">{t.errors.back_to_top}</LocaleLink>
      </Button>
    </main>
  );
}
