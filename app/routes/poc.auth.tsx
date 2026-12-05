import { env } from "cloudflare:workers";
import { useEffect, useRef, useState } from "react";
import type { Route } from "./+types/poc.auth";
import { authEnabled, publicFirebaseConfig } from "../lib/auth/config.server";

/**
 * PoC d（T12）: Google ログインの実機検証ページ（iPhone の Safari、Android の Chrome）。
 * リダイレクト方式とポップアップ方式を選んでログインし、各段階の結果を画面に記録する。
 * ID トークンは、サーバーの /poc/auth/verify で検証して、結果の形だけを表示する（D1・セッションは使わない）。
 */

export async function loader() {
  const enabled = authEnabled(env);
  return { enabled, config: authEnabled(env) ? publicFirebaseConfig(env) : null };
}

export function headers() {
  return { "cache-control": "no-store" };
}

type Log = { at: string; text: string };

export default function PocAuth({ loaderData }: Route.ComponentProps) {
  const { enabled, config } = loaderData;
  const [logs, setLogs] = useState<Log[]>([]);
  const started = useRef(false);
  const log = (text: string) => setLogs((l) => [...l, { at: new Date().toISOString().slice(11, 23), text }]);

  async function firebase() {
    const { initializeApp, getApps } = await import("firebase/app");
    const auth = await import("firebase/auth");
    const app = getApps()[0] ?? initializeApp(config!);
    const a = auth.getAuth(app);
    // ブラウザ側のログイン状態は、タブを閉じたら消えてよい
    await auth.setPersistence(a, auth.browserSessionPersistence);
    return { a, auth };
  }

  async function verify(idToken: string) {
    const res = await fetch("/poc/auth/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ idToken }),
      credentials: "same-origin",
    });
    log(`サーバーでの検証: HTTP ${res.status} ${await res.text()}`);
    const { a, auth } = await firebase();
    await auth.signOut(a); // ログイン状態は残さない
  }

  // リダイレクト方式から戻ってきたとき
  useEffect(() => {
    if (!enabled || started.current) return;
    started.current = true;
    log(`UA: ${navigator.userAgent}`);
    (async () => {
      try {
        const { a, auth } = await firebase();
        const result = await auth.getRedirectResult(a);
        if (result) {
          log("リダイレクトの結果: ログイン成功");
          await verify(await result.user.getIdToken());
        } else {
          log("リダイレクトの結果: なし");
        }
      } catch (e) {
        log(`リダイレクトの結果でエラー: ${(e as { code?: string }).code ?? String(e)}`);
      }
    })();
  }, [enabled]);

  async function signIn(mode: "redirect" | "popup") {
    try {
      const { a, auth } = await firebase();
      const provider = new auth.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      log(`${mode} でログイン開始`);
      if (mode === "redirect") {
        await auth.signInWithRedirect(a, provider);
        return;
      }
      const result = await auth.signInWithPopup(a, provider);
      log("ポップアップの結果: ログイン成功");
      await verify(await result.user.getIdToken());
    } catch (e) {
      log(`エラー: ${(e as { code?: string }).code ?? String(e)}`);
    }
  }

  return (
    <main className="mx-auto max-w-xl p-4 space-y-4">
      <h1 className="text-xl font-bold">PoC d: Google ログイン</h1>
      {!enabled ? (
        <p>Firebase の設定（FIREBASE_PROJECT_ID・FIREBASE_AUTH_DOMAIN・FIREBASE_API_KEY・SITE_ORIGIN）がありません。</p>
      ) : (
        <>
          <div className="flex gap-2">
            <button className="rounded border px-3 py-2" onClick={() => signIn("redirect")}>
              リダイレクト方式
            </button>
            <button className="rounded border px-3 py-2" onClick={() => signIn("popup")}>
              ポップアップ方式
            </button>
          </div>
          <ol className="text-xs font-mono space-y-1">
            {logs.map((l, i) => (
              <li key={i}>
                {l.at} {l.text}
              </li>
            ))}
          </ol>
        </>
      )}
    </main>
  );
}
