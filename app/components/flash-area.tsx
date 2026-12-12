// ヘッダーの下の知らせ（Cookie のフラッシュだけ。画面を移った先の知らせ。specs/001-foundation の research.md R-08、
// specs/007-error-notices の research.md R-01・S-01・S-02 の A、data-model.md の 6、contracts/screens.md の 1、tasks.md T024）。
// - 知らせごとに key を替えて、出し直す（同じ文の知らせが続いても読み上げ直す。specs/003-auth-mypage の R-16）
// - 欄の下に出すキー（FIELD_FLASH_KEYS。店の追加で旅程表を選んでいない）は出さない（使う画面が欄の下に出す）
import { FlashMessage } from "~/components/flash-message";
import { useT } from "~/i18n";
import { FIELD_FLASH_KEYS, type FlashKey, type FlashType } from "~/lib/flash";

export type ServerFlash = { type: FlashType; key: FlashKey; id: string };

export function FlashArea({ serverFlash }: { serverFlash: ServerFlash | null }) {
  const t = useT();
  if (!serverFlash) return null;
  if ((FIELD_FLASH_KEYS as readonly FlashKey[]).includes(serverFlash.key)) return null;
  return (
    <div className="mx-auto max-w-6xl space-y-2 px-4 pt-4">
      <FlashMessage key={`server-${serverFlash.id}`} type={serverFlash.type} message={t.flash.messages[serverFlash.key]} />
    </div>
  );
}
