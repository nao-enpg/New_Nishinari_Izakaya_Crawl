// 戻ったときに呼び直さない（F19。specs/019-back-cache の research.md R-01〜R-04、spec の FR-001〜FR-007）。
// 居酒屋一覧・旅程表一覧・旅程表の詳細・マイページの loader の値を、そのタブの JavaScript のメモリにだけ持ち、
// ブラウザの戻る・進むで同じ履歴の位置に来たときに、サーバーへ読みに行かずに出す。
// - 持つ（R-02）: 4つの画面の部品が描いた後に useRememberForBack で持つ。1件は { 画面・履歴の印・URL（パスとクエリ）・値・時刻 }。
//   新しいものから BACK_CACHE_LIMIT 件まで。ブラウザの保存（sessionStorage など）・サーバーには出さない（FR-007）
// - 使う（R-03）: 4つの経路の clientLoader が recallOrLoad を呼ぶ。popstate で来た移動（来た先の history.state.key を印として覚える）で、
//   印・履歴の印・URL・画面が合い、BACK_CACHE_MAX_AGE_MS を過ぎていなければ、持った値を返す。ほかは serverLoader()。
//   root の shouldRevalidate は isBackHit が真なら読み直さない（root の分の要求も出さない）。移動が済んだら root が印を忘れる（settle）
// - 捨てる（R-04）: 送信（GET でない画面の移動・fetcher）の始まりと終わりに、root が forgetAll を呼ぶ。そのとき世代を進め、
//   前の世代に初めて見た値（送信の後も画面に残る古い loader の値）は持ち直さない。画面の読み直しではメモリごと消える
// HTTP のキャッシュ（応答のヘッダー・Cloudflare）は変えない（R-05。P7 の C-3-2）
import { useEffect } from "react";
import { useLocation } from "react-router";

/** 持つ長さ（S-02 の A。30分） */
export const BACK_CACHE_MAX_AGE_MS = 30 * 60 * 1000;
/** 持つ件数（新しいものから） */
export const BACK_CACHE_LIMIT = 10;

/** 前の結果を出す画面（経路） */
export type BackCacheRoute = "izakayas" | "plans" | "plan" | "profile";

type Entry = { route: BackCacheRoute; historyKey: string; path: string; data: object; at: number };

export type BackCache = {
  /** 戻る・進む（popstate）で来た先の履歴の印を覚える */
  notePop(historyKey: string): void;
  /** 移動が済んだら印を忘れる（同じ位置での読み直しでは使わない） */
  settle(): void;
  remember(route: BackCacheRoute, historyKey: string, path: string, data: unknown): void;
  recall(route: BackCacheRoute, historyKey: string, path: string): object | null;
  /** 戻る・進むで、どれかの画面の持った1件に当たるか（root を読み直さないか） */
  hasHit(historyKey: string, path: string): boolean;
  forgetAll(): void;
};

export function createBackCache(now: () => number = Date.now): BackCache {
  let entries: Entry[] = [];
  let generation = 0;
  const firstSeen = new WeakMap<object, number>();
  let popKey: string | null = null;

  const fresh = (entry: Entry): boolean => now() - entry.at <= BACK_CACHE_MAX_AGE_MS;
  const find = (historyKey: string, path: string, route?: BackCacheRoute): Entry | undefined => {
    if (popKey === null || popKey !== historyKey) return undefined;
    return entries.find((entry) => entry.historyKey === historyKey && entry.path === path && (route === undefined || entry.route === route) && fresh(entry));
  };

  return {
    notePop(historyKey) {
      popKey = historyKey;
    },
    settle() {
      popKey = null;
    },
    remember(route, historyKey, path, data) {
      if (typeof data !== "object" || data === null) return;
      const seen = firstSeen.get(data);
      if (seen === undefined) firstSeen.set(data, generation);
      else if (seen !== generation) return;
      entries = entries.filter((entry) => !(entry.route === route && entry.historyKey === historyKey));
      entries.push({ route, historyKey, path, data, at: now() });
      if (entries.length > BACK_CACHE_LIMIT) entries = entries.slice(entries.length - BACK_CACHE_LIMIT);
    },
    recall(route, historyKey, path) {
      return find(historyKey, path, route)?.data ?? null;
    },
    hasHit(historyKey, path) {
      return find(historyKey, path) !== undefined;
    },
    forgetAll() {
      entries = [];
      generation += 1;
    },
  };
}

/** React Router が history.state に書く履歴の印（key）。無ければ "default"（React Router と同じ） */
export function historyKeyOf(state: unknown): string {
  if (typeof state !== "object" || state === null) return "default";
  const key = (state as { key?: unknown }).key;
  return typeof key === "string" ? key : "default";
}

/** GET でない送信か（formMethod は大文字・小文字のどちらでも来る） */
export function isMutationMethod(method: string | undefined): boolean {
  return method !== undefined && method.toUpperCase() !== "GET";
}

// ここから下はブラウザだけ。タブに1つの入れ物を持ち、root が読み込んだときから popstate を聞く
export const backCache: BackCache = createBackCache();

if (typeof window !== "undefined") {
  window.addEventListener("popstate", (event) => backCache.notePop(historyKeyOf(event.state)));
}

function currentHistoryKey(): string {
  return typeof window === "undefined" ? "default" : historyKeyOf(window.history.state);
}

/** 経路の clientLoader から呼ぶ。戻る・進むで当たれば持った値、ほかは serverLoader()（今までの loader） */
export async function recallOrLoad<T>(route: BackCacheRoute, request: Request, serverLoader: () => Promise<T>): Promise<T> {
  const url = new URL(request.url);
  const hit = backCache.recall(route, currentHistoryKey(), url.pathname + url.search);
  return hit !== null ? (hit as T) : serverLoader();
}

/** root の shouldRevalidate から呼ぶ。戻る・進むで来た先が持った1件に当たるか */
export function isBackHit(nextUrl: URL): boolean {
  return typeof window !== "undefined" && backCache.hasHit(currentHistoryKey(), nextUrl.pathname + nextUrl.search);
}

/** 4つの画面の部品から呼ぶ。描いた後に、今の履歴の位置・URL と loader の値を持つ */
export function useRememberForBack(route: BackCacheRoute, data: unknown): void {
  const location = useLocation();
  useEffect(() => {
    backCache.remember(route, location.key, location.pathname + location.search, data);
  }, [route, location.key, location.pathname, location.search, data]);
}
