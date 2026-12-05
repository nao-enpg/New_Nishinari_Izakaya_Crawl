// 英語の辞書にキーが欠けると型エラーになることの確認（FR-011、research.md R-04）。
// テストとしては動かさない。`pnpm typecheck` が、下の @ts-expect-error が成り立つこと（＝型エラーが出ること）を確かめる。
import { en, type Messages } from "../app/i18n";

const { login: _omitted, ...headerWithoutLogin } = en.header;

// @ts-expect-error header.login が欠けている Messages は作れない
export const brokenMessages: Messages = { ...en, header: headerWithoutLogin };

// @ts-expect-error 文言の代わりに数を入れた Messages は作れない
export const wrongTypeMessages: Messages = { ...en, header: { ...en.header, login: 1 } };
