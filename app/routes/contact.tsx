// 問い合わせ（`/contact`。FR-015、docs/legacy/screens.md S08、docs/legacy/source/static_pages/contact.html.erb）。
// - 送信は、現行と同じ Google フォームに、ブラウザから直接 POST する（このサイトを通さない。送信後は Google の画面に移る）。
//   外のオリジンへ送るので、React Router の Form ではなく、ふつうの <form> にする（JavaScript が無くても送れる）
// - 項目の名前（entry.*）と、メールの欄が type="text" なのは現行どおり。言語の指定は送信先に付けない
// - 項目名を入力欄に結び付ける（D-026。現行は結び付いていなかった）
// - 写真の上の枠には半透明の地を敷く（research.md R-06）。入力欄は地の色を付けて、写真に関係なく読めるようにする
import { useId } from "react";

import { PhotoBackground } from "~/components/photo-background";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { useT } from "~/i18n";

const GOOGLE_FORM_ACTION =
  "https://docs.google.com/forms/u/0/d/e/1FAIpQLSd8a11-VnHmqE0l8xtahEgiXjxIQtHs3B3UoiC3n4ogBLdUmQ/formResponse";

export default function Contact() {
  const t = useT();
  const emailId = useId();
  const messageId = useId();
  return (
    <main className="flex min-h-[calc(100svh-3.5rem)] items-center justify-center px-4 py-8">
      <PhotoBackground />
      <div className="w-full max-w-md rounded-lg bg-photo-scrim p-6 text-photo-foreground shadow-lg md:p-8">
        <h1 className="mb-6 text-center text-2xl font-bold">{t.static_pages.contact.contact_form}</h1>
        <form action={GOOGLE_FORM_ACTION} method="post" className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor={emailId} className="text-base">
              {t.static_pages.contact.e_mail}
            </Label>
            <Input
              id={emailId}
              name="entry.1932653243"
              type="text"
              autoComplete="email"
              placeholder={t.static_pages.contact.email_placeholder}
              required
              className="h-10 bg-background text-foreground dark:bg-background"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={messageId} className="text-base">
              {t.static_pages.contact.msg}
            </Label>
            <Textarea
              id={messageId}
              name="entry.1841024108"
              required
              className="h-32 bg-background text-foreground dark:bg-background"
            />
          </div>
          <Button type="submit" size="lg" className="h-10 w-full text-base font-bold">
            {t.static_pages.contact.submit}
          </Button>
        </form>
      </div>
    </main>
  );
}
