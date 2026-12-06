// フラッシュの context（specs/003-auth-mypage の research.md R-04・R-16）。
// root の middleware（app/lib/flash-middleware.server.ts）が、読んだフラッシュを入れる。root の loader が読んで画面に渡す。
// ふつうの POST の action が失敗の知らせ（profiles_update_danger）をこの context に入れて、同じ応答の画面に出す。
import { createContext } from "react-router";

import type { Flash } from "./flash.server";

export const flashContext = createContext<Flash | null>(null);
