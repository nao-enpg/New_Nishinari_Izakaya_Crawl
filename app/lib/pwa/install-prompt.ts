// 追加の確認のイベント（beforeinstallprompt）の置き場（specs/021-pwa-install の research.md R-04、FR-008）。
// - イベントは画面が動き出す前に来ることがあるので、root がこのモジュールを読み込んだ時点（ブラウザだけ）で聞き耳を立てる
// - 来たら preventDefault（ブラウザの小さな帯は出さず、カードから出す）して持っておく。prompt は1回しか使えないので、使ったら捨てる
// - appinstalled が来たら捨て、「追加済み」にする（カードを消す）
// - 部品は useSyncExternalStore で読む（状態が変わらない間は同じオブジェクトを返す）
// インラインのスクリプトは足さない（CSP の nonce を増やさない）。service worker も使わない（S-01 の A）。

/** beforeinstallprompt（標準の型に無いので、使う所だけ書く） */
type BeforeInstallPromptEvent = Event & { prompt: () => Promise<unknown> };

export type InstallPromptSnapshot = { hasPrompt: boolean; installed: boolean };

export type InstallPromptStore = {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => InstallPromptSnapshot;
  /** 持っている確認を出す。出せたら true（出した後は捨てる）。持っていなければ false */
  prompt: () => Promise<boolean>;
};

/** サーバーの描画と、ブラウザで最初に描くときの値 */
export const INITIAL_INSTALL_PROMPT_SNAPSHOT: InstallPromptSnapshot = { hasPrompt: false, installed: false };

export function createInstallPromptStore(target: EventTarget): InstallPromptStore {
  let deferred: BeforeInstallPromptEvent | null = null;
  let snapshot: InstallPromptSnapshot = INITIAL_INSTALL_PROMPT_SNAPSHOT;
  const listeners = new Set<() => void>();

  function update(next: InstallPromptSnapshot): void {
    if (next.hasPrompt === snapshot.hasPrompt && next.installed === snapshot.installed) return;
    snapshot = next;
    for (const listener of listeners) listener();
  }

  target.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    update({ hasPrompt: true, installed: snapshot.installed });
  });
  target.addEventListener("appinstalled", () => {
    deferred = null;
    update({ hasPrompt: false, installed: true });
  });

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => snapshot,
    async prompt() {
      const event = deferred;
      if (!event) return false;
      deferred = null;
      update({ hasPrompt: false, installed: snapshot.installed });
      await event.prompt();
      return true;
    },
  };
}

/** ブラウザで1つだけ作る置き場（サーバーでは null） */
export const installPromptStore: InstallPromptStore | null =
  typeof window === "undefined" ? null : createInstallPromptStore(window);
