// 名前の編集の画面（`/profile/edit`。specs/003-auth-mypage の contracts/screens.md の「名前の編集の画面」、research.md R-15、FR-014、tasks.md T064）。
// JavaScript が無いとき用に、名前の入力欄と「更新」だけの画面を出す。送り先は /profile の action（ふつうのフォームの POST）。
// ここに action は無い（GET 以外は 404）。要ログイン（未ログインは /login へ誘導し、ログインの後にここへ戻る）。
// 写真の上の枠には半透明の地を敷く（research.md R-06）
// 欄の下の決まりの説明（動き出した後は残りの文字数）は ProfileNameForm が出す。送った結果の 422（欄の下の理由・autofocus）は /profile の画面が描く
// （specs/007-error-notices の research.md R-06・R-09、tasks.md T022）
// F9（specs/009-design-refresh の contracts/screens.md の 9、FR-015、tasks.md T033）: 構成・文言・操作は今のまま。写真の上の枠（bg-photo-scrim）は、ログインの画面（login.tsx。T030）と同じく角 20px と飾りの線にし、影を付けない（docs/design.md の 4。tasks.md の T011 の補い）。
// 見出し（h1）の書体と太さは base の層（font-bold は付けない）
import type { Route } from "./+types/profile-edit";
import { PhotoBackground } from "~/components/photo-background";
import { ProfileNameForm } from "~/components/profile-name-form";
import { useT } from "~/i18n";
import { requireUser } from "~/lib/auth/require-user.server";

export function loader({ request, context }: Route.LoaderArgs) {
  const user = requireUser(context, request);
  return { name: user.name };
}

export default function ProfileEdit({ loaderData }: Route.ComponentProps) {
  const t = useT();
  return (
    <main className="flex min-h-[calc(100svh-3.5rem-var(--nav-offset)-var(--oji-button-space,0px))] items-center justify-center px-4 py-8">
      <PhotoBackground />
      <div className="w-full max-w-md space-y-6 rounded-[20px] border bg-photo-scrim p-4 text-photo-foreground md:p-8">
        <h1 className="text-center text-2xl">{t.profiles.profile}</h1>
        <ProfileNameForm defaultName={loaderData.name} />
      </div>
    </main>
  );
}
