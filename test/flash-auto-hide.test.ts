// ヘッダーの下の知らせを消す時期（app/lib/flash-auto-hide.ts。2026-12-25 Nao。差分台帳 C-055）。
// 時間の計算（5 秒・止める・残りから数え直す）と、隠すかの判定（閉じた・移った）を確かめる。
// 押したとき・指を置いたとき・移ったときの部品の動きは、E2E（e2e/auth.spec.ts の「ヘッダーの下の知らせを消す」）で確かめる。
import { describe, expect, it } from "vitest";

import {
  autoHidesFlash,
  createAutoHideTimer,
  FLASH_AUTO_HIDE_MS,
  hasMovedAway,
  isFlashHidden,
  pauseAutoHide,
  resumeAutoHide,
} from "../app/lib/flash-auto-hide";

describe("時間で消す種類（2026-12-25 Nao「1 エラーは消さない」）", () => {
  it("成功・お知らせは時間で消す", () => {
    expect(autoHidesFlash("success")).toBe(true);
    expect(autoHidesFlash("notice")).toBe(true);
  });

  it("エラー・注意は時間で消えない（× と移動だけで消す）", () => {
    expect(autoHidesFlash("danger")).toBe(false);
    expect(autoHidesFlash("alert")).toBe(false);
  });
});

describe("自動で消すまでの時間", () => {
  it("5 秒", () => {
    expect(FLASH_AUTO_HIDE_MS).toBe(5000);
  });

  it("新しい知らせの時計は、止めた状態で残り 5 秒", () => {
    expect(createAutoHideTimer()).toEqual({ remainingMs: 5000, runningSince: null });
  });

  it("数え始めると、始めた時刻を覚える（残りは変えない）", () => {
    expect(resumeAutoHide(createAutoHideTimer(), 1000)).toEqual({ remainingMs: 5000, runningSince: 1000 });
  });

  it("数えている間に数え始めても、始めた時刻は替えない", () => {
    const running = resumeAutoHide(createAutoHideTimer(), 1000);
    expect(resumeAutoHide(running, 3000)).toBe(running);
  });

  it("止めると、数えた分を残りから引く（指を置いた・フォーカスが入った）", () => {
    const running = resumeAutoHide(createAutoHideTimer(), 1000);
    expect(pauseAutoHide(running, 3000)).toEqual({ remainingMs: 3000, runningSince: null });
  });

  it("止めた後にまた数えると、残りから数える", () => {
    const paused = pauseAutoHide(resumeAutoHide(createAutoHideTimer(), 0), 2000);
    const resumed = resumeAutoHide(paused, 10_000);
    expect(resumed).toEqual({ remainingMs: 3000, runningSince: 10_000 });
    expect(pauseAutoHide(resumed, 11_000)).toEqual({ remainingMs: 2000, runningSince: null });
  });

  it("残りは 0 より小さくならない。時刻が戻っても増えない", () => {
    const running = resumeAutoHide(createAutoHideTimer(), 1000);
    expect(pauseAutoHide(running, 99_000).remainingMs).toBe(0);
    expect(pauseAutoHide(running, 500).remainingMs).toBe(5000);
  });

  it("止めている間に止めても変わらない", () => {
    const timer = createAutoHideTimer();
    expect(pauseAutoHide(timer, 3000)).toBe(timer);
  });
});

describe("隠すか（閉じた・移った）", () => {
  const base = { flashId: "a", shownAt: { id: "a", locationKey: "k1" }, locationKey: "k1", closedId: null };

  it("出した画面のままで、閉じていなければ出す", () => {
    expect(isFlashHidden(base)).toBe(false);
  });

  it("知らせが無ければ隠す", () => {
    expect(isFlashHidden({ ...base, flashId: null })).toBe(true);
  });

  it("閉じた（時間切れを含む）知らせは隠す", () => {
    expect(isFlashHidden({ ...base, closedId: "a" })).toBe(true);
  });

  it("初めて出した画面からほかの画面へ移ったら隠す（戻る・進むも key が替わる）", () => {
    expect(isFlashHidden({ ...base, locationKey: "k2" })).toBe(true);
  });

  it("新しい知らせは、前の知らせを閉じていても出す", () => {
    expect(isFlashHidden({ ...base, flashId: "b", closedId: "a" })).toBe(false);
  });

  it("新しい知らせを初めて描くとき（出した画面をまだ覚えていない）は、今の画面で出したものとして出す", () => {
    expect(isFlashHidden({ ...base, flashId: "b", locationKey: "k2" })).toBe(false);
    expect(isFlashHidden({ ...base, flashId: "b", shownAt: null, locationKey: "k2" })).toBe(false);
  });
});

describe("出した画面から移ったか（移ったら閉じたものとして扱う。PR #118 のレビュー）", () => {
  const shownAt = { id: "a", locationKey: "k1" };

  it("出した画面のままなら移っていない", () => {
    expect(hasMovedAway(shownAt, "a", "k1")).toBe(false);
  });

  it("ほかの画面の key なら移った（部品はここで閉じたものとして扱うので、k1 に戻っても出し直さない）", () => {
    expect(hasMovedAway(shownAt, "a", "k2")).toBe(true);
    expect(isFlashHidden({ flashId: "a", shownAt, locationKey: "k1", closedId: "a" })).toBe(true);
  });

  it("別の知らせの記録や、知らせが無いときは移っていない", () => {
    expect(hasMovedAway(shownAt, "b", "k2")).toBe(false);
    expect(hasMovedAway(null, "a", "k2")).toBe(false);
    expect(hasMovedAway(shownAt, null, "k2")).toBe(false);
  });
});
