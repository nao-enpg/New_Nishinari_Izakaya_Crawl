// 名前の入力欄と「更新」のフォーム（マイページの「名前を編集」と、名前の編集の画面で使う。specs/003-auth-mypage の contracts/screens.md、research.md R-15、tasks.md T063・T064）。
// - fetcher を渡すと、その場の編集（`<fetcher.Form>`。隠しの値 inline=1）。画面は移らない。
//   送っている間の「更新」は aria-disabled="true"（押せない見た目と読み上げ。disabled にしない。押したボタンからフォーカスを外さないため。
//   ハートと同じ aria-disabled。ハートと違い pointer-events は止めない〈押し直しの先がボタンの外になり、フォーカスが外れるため〉。specs/007-error-notices の spec.md の US4 のシナリオ 2、tasks.md T050。2026-12-13 Nao の決定）。送っている間の押しは送らない（submit を止める）
// - 渡さなければ、ふつうのフォームの POST（`<Form reloadDocument>`）。JavaScript が動いていても、ふつうの POST で送る。
//   ふつうの POST の 422 は、/profile の画面が入れた値と理由のフォームを描く（F3 の R-15。F7 から flashContext の知らせは使わない）
// - 入力欄に maxlength は付けない（ブラウザの maxlength は UTF-16 の数で、書記素の数と合わない。上限は action の検証で守る）
// - 入力欄の読み上げの見出しは sr-only のラベル（profiles.name_label）
// - 誤り（422）の理由は欄の下に出す（FieldError。フォームの上の知らせは出さない。specs/007-error-notices の research.md R-06、contracts/screens.md の 3）。
//   欄は aria-invalid="true" と、aria-describedby に「理由の id」「決まりの説明・残りの文字数の id」をこの順で並べる。
//   フォーカス: 動き出す前（JavaScript が無い・名前の編集の画面からのふつうの POST の結果）は autofocus。動き出した後は、focusToken が替わるたびに、理由があれば focus()。
//   マイページは 422 の結果のときだけ focusToken を替える（app/lib/profile-inline.ts。通信・サーバーの失敗の帯ではフォーカスを動かさない。FR-009）。
//   上に貼り付くヘッダーに隠れないよう scroll-margin-top を付ける
// - 欄の下に残りの文字数（CharCounter。動き出す前は決まりの説明 profiles.name_hint。R-09）
// - F9（specs/009-design-refresh の docs/design.md の 1・5、FR-015、tasks.md T033）: 入力欄は部品（ui/input.tsx）の見た目のまま（--input-surface の地）、
//   欄と「更新」は 44px の高さ（h-10 で縮めない）
import { useEffect, useId, useRef, useState } from "react";
import { Form, type FetcherWithComponents } from "react-router";

import { CharCounter } from "~/components/char-counter";
import { FieldError } from "~/components/field-error";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { useLocale, useT, withLocale } from "~/i18n";
import { fillMessage } from "~/i18n/fill";
import { NAME_MAX_GRAPHEMES } from "~/lib/auth/name-rules";
import { fieldErrorKey } from "~/lib/field-errors";
import type { ProfileNameReason } from "~/lib/profile-inline";

/** 名前の誤りの理由（名前の更新の 422 の reason。contracts/http.md の 3） */
export type { ProfileNameReason };

export function ProfileNameForm({
  defaultName,
  fetcher,
  autoFocus = false,
  reason = null,
  focusToken,
}: {
  defaultName: string;
  fetcher?: Pick<FetcherWithComponents<unknown>, "Form" | "state">;
  autoFocus?: boolean;
  /** 通らなかった理由（あれば欄の下に出し、欄に aria-invalid を付ける） */
  reason?: ProfileNameReason | null;
  /** 欄へフォーカスを移す合図（マイページは 422 の結果ごとに替える）。替わるたびに、理由があれば欄へフォーカスを移す */
  focusToken?: unknown;
}) {
  const t = useT();
  const locale = useLocale();
  const inputId = useId();
  const errorId = useId();
  const hintId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(defaultName);
  const action = withLocale("/profile", locale);
  const submitting = fetcher !== undefined && fetcher.state !== "idle";

  // 合図が替わったら（422 の結果が届いたら）、誤りのある欄へ移る（動き出した後。ブラウザが欄を画面に入れる）
  useEffect(() => {
    if (reason !== null) inputRef.current?.focus();
  }, [reason, focusToken]);

  const fields = (
    <>
      {fetcher && <input type="hidden" name="inline" value="1" />}
      <Label htmlFor={inputId} className="sr-only">
        {t.profiles.name_label}
      </Label>
      <div className="space-y-1.5">
        <Input
          ref={inputRef}
          id={inputId}
          name="user[name]"
          type="text"
          defaultValue={defaultName}
          onChange={(event) => setValue(event.currentTarget.value)}
          autoComplete="name"
          autoFocus={autoFocus || reason !== null}
          aria-invalid={reason !== null ? "true" : undefined}
          aria-describedby={reason !== null ? `${errorId} ${hintId}` : hintId}
          className="scroll-mt-24"
        />
        {reason !== null && (
          <FieldError id={errorId} message={fillMessage(t.field_errors[fieldErrorKey("profile", reason)], { max: NAME_MAX_GRAPHEMES })} tone="photo" />
        )}
        <CharCounter id={hintId} value={value} max={NAME_MAX_GRAPHEMES} hint={t.profiles.name_hint} tone="photo" />
      </div>
      <Button
        type="submit"
        size="lg"
        aria-disabled={submitting ? "true" : undefined}
        className="w-full text-base font-bold aria-disabled:opacity-50 aria-disabled:hover:bg-primary"
      >
        {t.profiles.edit.submit}
      </Button>
    </>
  );

  if (fetcher) {
    return (
      <fetcher.Form
        method="post"
        action={action}
        className="space-y-3"
        onSubmit={(event) => {
          // 送っている間の押し（Enter・クリック）は送らない。React Router の Form は、止められた送信を送らない
          if (submitting) event.preventDefault();
        }}
      >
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
