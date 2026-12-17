// 問い合わせ（`/contact`。FR-015、docs/legacy/screens.md S08、docs/legacy/source/static_pages/contact.html.erb）。
// - 送信は、現行と同じ Google フォームに、ブラウザから直接 POST する（このサイトを通さない。送信後は Google の画面に移る）。
//   外のオリジンへ送るので、React Router の Form ではなく、ふつうの <form> にする（JavaScript が無くても送れる）
// - 項目の名前（entry.*）と、メールの欄が type="text" なのは現行どおり。言語の指定は送信先に付けない
// - 項目名を入力欄に結び付ける（D-026。現行は結び付いていなかった）
// - 写真の上の枠には半透明の地を敷く（research.md R-06）。入力欄は地の色を付けて、写真に関係なく読めるようにする
// - 空の欄の確かめ（specs/007-error-notices の research.md R-07・R-06、contracts/screens.md の 3、tasks.md T025）:
//   - JavaScript がある: 画面が動き出したら noValidate にし（ブラウザ標準の吹き出しを出さない）、送るときに空（前後の空白だけを含む）の欄を確かめる。
//     空の欄があれば送らずに、欄のすぐ下に理由（FieldError）、欄に aria-invalid="true" と理由を指す aria-describedby、最初の誤りの欄（メール → メッセージ）へフォーカス。
//     通れば今どおり Google フォームへ送る。決まり（空でないこと）は増やさない（メールの形は確かめない）
//   - JavaScript が無い: required のまま（ブラウザ標準の確かめ。送り先が外のサイトで、サーバーで確かめて画面を返せないため）
// - F9（specs/009-design-refresh の contracts/screens.md の 9、docs/design.md の 1・4・5、FR-015、tasks.md T033）: 構成・文言・操作は今のまま、class だけ替える。
//   写真の上の枠（bg-photo-scrim）は、ログインの画面（login.tsx。T030）と同じく角 20px と飾りの線にし、影を付けない（docs/design.md の 4。tasks.md の T011 の補い）。
//   入力欄は部品（ui/input.tsx・ui/textarea.tsx）の見た目のまま（--input-surface の地。写真に関係なく読める）、欄と送信のボタンは 44px の高さ（h-10 で縮めない）。
//   見出し（h1）の書体と太さは base の層（font-bold は付けない）
import { useId, useRef, useState } from "react";

import { FieldError } from "~/components/field-error";
import { useHydrated } from "~/components/locale-link";
import { PhotoBackground } from "~/components/photo-background";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { useT } from "~/i18n";
import { fieldErrorKey, firstInvalidField, type FieldErrorReason } from "~/lib/field-errors";

const GOOGLE_FORM_ACTION =
  "https://docs.google.com/forms/u/0/d/e/1FAIpQLSd8a11-VnHmqE0l8xtahEgiXjxIQtHs3B3UoiC3n4ogBLdUmQ/formResponse";

type ContactReason = FieldErrorReason<"contact">;

export default function Contact() {
  const t = useT();
  const emailId = useId();
  const emailErrorId = useId();
  const messageId = useId();
  const messageErrorId = useId();
  const hydrated = useHydrated();
  const emailRef = useRef<HTMLInputElement>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const [reasons, setReasons] = useState<readonly ContactReason[]>([]);
  const emailInvalid = reasons.includes("email_blank");
  const messageInvalid = reasons.includes("message_blank");

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    const next: ContactReason[] = [];
    if ((emailRef.current?.value ?? "").trim() === "") next.push("email_blank");
    if ((messageRef.current?.value ?? "").trim() === "") next.push("message_blank");
    setReasons(next);
    const first = firstInvalidField("contact", next);
    if (first === null) return;
    // 送らずに、最初の誤りの欄へ移る（ブラウザが欄を画面に入れる）
    event.preventDefault();
    (first === "email" ? emailRef.current : messageRef.current)?.focus();
  }

  return (
    <main className="flex min-h-[calc(100svh-3.5rem-var(--nav-offset)-var(--oji-button-space,0px))] items-center justify-center px-4 py-8">
      <PhotoBackground />
      <div className="w-full max-w-md rounded-[20px] border bg-photo-scrim p-4 text-photo-foreground md:p-8">
        <h1 className="mb-6 text-center text-2xl">{t.static_pages.contact.contact_form}</h1>
        <form action={GOOGLE_FORM_ACTION} method="post" noValidate={hydrated} onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor={emailId} className="text-base">
              {t.static_pages.contact.e_mail}
            </Label>
            <Input
              ref={emailRef}
              id={emailId}
              name="entry.1932653243"
              type="text"
              autoComplete="email"
              placeholder={t.static_pages.contact.email_placeholder}
              required
              aria-invalid={emailInvalid ? "true" : undefined}
              aria-describedby={emailInvalid ? emailErrorId : undefined}
              className="scroll-mt-24"
            />
            {emailInvalid && <FieldError id={emailErrorId} message={t.field_errors[fieldErrorKey("contact", "email_blank")]} tone="photo" />}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={messageId} className="text-base">
              {t.static_pages.contact.msg}
            </Label>
            <Textarea
              ref={messageRef}
              id={messageId}
              name="entry.1841024108"
              required
              aria-invalid={messageInvalid ? "true" : undefined}
              aria-describedby={messageInvalid ? messageErrorId : undefined}
              className="h-32 scroll-mt-24"
            />
            {messageInvalid && <FieldError id={messageErrorId} message={t.field_errors[fieldErrorKey("contact", "message_blank")]} tone="photo" />}
          </div>
          <Button type="submit" size="lg" className="w-full text-base font-bold">
            {t.static_pages.contact.submit}
          </Button>
        </form>
      </div>
    </main>
  );
}
