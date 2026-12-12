// フラッシュの context（specs/003-auth-mypage の research.md R-04・R-16）。
// root の middleware（app/lib/flash-middleware.server.ts）が、読んだフラッシュを入れる。root の loader が読んで画面に渡す。
// （F3 では名前の更新のふつうの POST の失敗の知らせもここに入れたが、F7 から欄の下の理由に替えた。specs/007-error-notices の contracts/http.md の 3）
import { createContext } from "react-router";

import type { Flash } from "./flash.server";

export const flashContext = createContext<Flash | null>(null);
