// 旧 URL `/oauth/google`（現行の Rails の Google ログインの入口。specs/003-auth-mypage の contracts/http.md の「経路の一覧」、research.md R-11、tasks.md T057）。
// 画面は無く、言語だけを引き継いで `/login` へ 302 で移す（ほかのクエリは捨てる）。GET 以外は action が無いので 404。
import { redirect } from "react-router";

import { getLocale } from "~/i18n";

export function loader({ request }: { request: Request }): never {
  throw redirect(`/login?locale=${getLocale(new URL(request.url))}`, 302);
}

export default function OauthGoogle() {
  return null;
}
