// ヘッダーの下の知らせ（app/components/flash-area.tsx）を消す時期（2026-12-25 Nao「時間でも消したい」「5秒で進めて」。差分台帳 C-055）。
// 画面の下の帯（app/lib/auth/client-flash.tsx）とそろえ、閉じるボタンと、サイトの中の次の移動で消す。加えて、成功・お知らせは 5 秒で消す。
// - 時間: 種類が成功（success）・お知らせ（notice）の知らせだけ。エラー（danger）・注意（alert）は時間では消さない（2026-12-25 Nao「1 エラーは消さない」）。
//   画面が動き出してから数える。指（ポインター）を置いている間と、フォーカスが中にある間は止める（読んでいる途中で消えないように）。
//   止めた後は残りの時間から数え直す
// - 移動: 知らせを初めて出した画面の useLocation().key を覚え、key が変わったら（ほかの画面へ移った・戻る・進む）消し、閉じたものとして扱う
//   （root の loader はサイトの中の移動では読み直されないので、消さないと同じ知らせが出たまま残る。戻ると key が元に戻るので、
//   閉じたものとして扱わないと、出した画面に戻ったときに同じ知らせが残りの時間だけ出直す。PR #118 のレビュー）
// 部品の状態に頼らず確かめられるように、時間の計算と、隠すかの判定を純粋な関数にしておく（test/flash-auto-hide.test.ts）。

import type { FlashType } from "./flash";

/** 自動で消すまでの時間（ミリ秒） */
export const FLASH_AUTO_HIDE_MS = 5000;

/** 時間で消す種類か（成功・お知らせだけ。エラー・注意は × と移動だけで消す） */
export function autoHidesFlash(type: FlashType): boolean {
  return type === "success" || type === "notice";
}

export interface AutoHideTimer {
  /** 消すまでの残りの時間（ミリ秒） */
  remainingMs: number;
  /** 数えている間は、数え始めた時刻（ミリ秒）。止めている間は null */
  runningSince: number | null;
}

/** 新しい知らせの時計（止めた状態で、残りは 5 秒） */
export function createAutoHideTimer(): AutoHideTimer {
  return { remainingMs: FLASH_AUTO_HIDE_MS, runningSince: null };
}

/** 数え始める（数えている間は何もしない） */
export function resumeAutoHide(timer: AutoHideTimer, now: number): AutoHideTimer {
  if (timer.runningSince !== null) return timer;
  return { remainingMs: timer.remainingMs, runningSince: now };
}

/** 止める。数えた分を残りから引く（0 より小さくしない）。止めている間は何もしない */
export function pauseAutoHide(timer: AutoHideTimer, now: number): AutoHideTimer {
  if (timer.runningSince === null) return timer;
  const elapsed = Math.max(0, now - timer.runningSince);
  return { remainingMs: Math.max(0, timer.remainingMs - elapsed), runningSince: null };
}

/** 知らせを初めて出した画面（知らせの id と、そのときの useLocation().key） */
export interface FlashShownAt {
  id: string;
  locationKey: string;
}

/** 知らせを初めて出した画面から移ったか（shownAt が別の知らせのものなら、まだ移っていない） */
export function hasMovedAway(shownAt: FlashShownAt | null, flashId: string | null, locationKey: string): boolean {
  return flashId !== null && shownAt !== null && shownAt.id === flashId && shownAt.locationKey !== locationKey;
}

/**
 * 隠すか。知らせが無い・閉じた（時間切れを含む）・初めて出した画面から移った、のどれかなら隠す。
 * shownAt が別の知らせのもの（新しい知らせを初めて描いたところ）なら、今の画面で出したものとして扱う
 */
export function isFlashHidden({
  flashId,
  shownAt,
  locationKey,
  closedId,
}: {
  flashId: string | null;
  shownAt: FlashShownAt | null;
  locationKey: string;
  closedId: string | null;
}): boolean {
  if (flashId === null) return true;
  if (closedId === flashId) return true;
  return hasMovedAway(shownAt, flashId, locationKey);
}
