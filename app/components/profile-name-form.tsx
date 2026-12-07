// 名前の入力欄と「更新」のフォーム（マイページの「名前を編集」と、名前の編集の画面で使う。specs/003-auth-mypage の contracts/screens.md、research.md R-15、tasks.md T063・T064）。
// - fetcher を渡すと、その場の編集（`<fetcher.Form>`。隠しの値 inline=1。送信中は「更新」を押せない）。画面は移らない
// - 渡さなければ、ふつうのフォームの POST（`<Form reloadDocument>`）。JavaScript が動いていても、ふつうの POST で送る。
//   `flashContext` の失敗の知らせは、ページ全体の要求の描画にだけ届くため（`.data` の要求には届かない。R-15）
// - 入力欄に maxlength は付けない（ブラウザの maxlength は UTF-16 の数で、書記素の数と合わない。上限は action の検証で守る）
// - 入力欄の読み上げの見出しは sr-only のラベル（profiles.name_label）
import { useId } from "react";
import { Form, type FetcherWithComponents } from "react-router";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { useLocale, useT, withLocale } from "~/i18n";

export function ProfileNameForm({
  defaultName,
  fetcher,
  autoFocus = false,
}: {
  defaultName: string;
  fetcher?: Pick<FetcherWithComponents<unknown>, "Form" | "state">;
  autoFocus?: boolean;
}) {
  const t = useT();
  const locale = useLocale();
  const inputId = useId();
  const action = withLocale("/profile", locale);
  const submitting = fetcher !== undefined && fetcher.state !== "idle";

  const fields = (
    <>
      {fetcher && <input type="hidden" name="inline" value="1" />}
      <Label htmlFor={inputId} className="sr-only">
        {t.profiles.name_label}
      </Label>
      <Input
        id={inputId}
        name="user[name]"
        type="text"
        defaultValue={defaultName}
        autoComplete="name"
        autoFocus={autoFocus}
        className="h-10 bg-background text-foreground dark:bg-background"
      />
      <Button type="submit" size="lg" disabled={submitting} className="h-10 w-full text-base font-bold">
        {t.profiles.edit.submit}
      </Button>
    </>
  );

  if (fetcher) {
    return (
      <fetcher.Form method="post" action={action} className="space-y-3">
        {fields}
      </fetcher.Form>
    );
  }
  return (
    <Form method="post" action={action} reloadDocument className="space-y-3">
      {fields}
    </Form>
  );
}
