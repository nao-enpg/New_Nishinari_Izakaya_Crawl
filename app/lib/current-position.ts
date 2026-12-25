// 現在地の取り方と、取った現在地のタブの中の置き場（改善1・2・8 の(1)。差分台帳 A-009）。
// - 現在地はブラウザの中だけで使う（specs/004-izakaya の research.md S-01）。サーバーに送らない。URL・history.state・
//   localStorage などの保存・Cookie・ログに入れない。置き場はこのモジュールの変数（タブのメモリ）だけで、読み直すと消える
// - 書き込むのは、ブラウザで getCurrentPosition が成功したときだけ（サーバーの描画では navigator が無く、ここの値は null のまま。
//   要求をまたいで値が残ることは無い）
// - 置き場の値は、近い10件の後に開いたおぢのシートで距離を出すのに使う（改善8 の(1)）。古くなった値（POSITION_MAX_AGE_MS を過ぎた）は使わない
// - 取れないときは理由を返すだけで、投げない。呼ぶ側は距離を出さないだけにする。理由は、断られた（denied）・時間切れ（timeout）・
//   取れない（unavailable。位置が分からない・呼び出しが投げた・知らない失敗）・使えないブラウザ（unsupported）に分ける
//   （後のチェックイン機能で、断られたときだけ許可の案内を出すため。レビューの指摘 3）
// - 後のチェックイン機能も、このモジュールで現在地を取る（取り方の引数は呼ぶ側が決める）
import { useSyncExternalStore } from "react";

import type { LatLng } from "~/lib/nearby";

/** 置き場の現在地を使ってよい長さ（15分。歩くと 1km ほど動くので、それより古い現在地からの距離は出さない） */
export const POSITION_MAX_AGE_MS = 15 * 60 * 1000;

export type StoredPosition = { position: LatLng; takenAt: number };

export type PositionFailure = "denied" | "timeout" | "unavailable" | "unsupported";

export type PositionResult = { ok: true; position: LatLng } | { ok: false; reason: PositionFailure };

/** GeolocationPositionError の code（1 断られた・2 取れない・3 時間切れ）を理由にする。知らない値は取れないとみなす */
export function positionFailureOf(error: unknown): Exclude<PositionFailure, "unsupported"> {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === 1) return "denied";
  if (code === 3) return "timeout";
  return "unavailable";
}

let stored: StoredPosition | null = null;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

/** 置き場の現在地（無ければ null） */
export function getStoredPosition(): StoredPosition | null {
  return stored;
}

/** 置き場に現在地を入れる（null で消す） */
export function setStoredPosition(position: LatLng | null, now: number = Date.now()): void {
  stored = position === null ? null : { position, takenAt: now };
  notify();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 置き場の現在地（描き直しにつながる）。サーバーの描画と、動き出す前は null */
export function useStoredPosition(): StoredPosition | null {
  return useSyncExternalStore(subscribe, getStoredPosition, () => null);
}

/** 置き場の値が、now の時点で使ってよいものなら、その座標。古い・無いときは null */
export function freshPosition(value: StoredPosition | null, now: number = Date.now()): LatLng | null {
  if (value === null) return null;
  return now - value.takenAt <= POSITION_MAX_AGE_MS ? value.position : null;
}

/**
 * ブラウザに現在地を1回聞く。成功したら置き場にも入れる（store: false なら入れない）。投げない（失敗は理由を返す）。
 * geolocation が無い（使えないブラウザ・サーバーの描画）ときは、すぐ unsupported。
 * チェックイン（specs/024-izakaya-checkins の research.md R-02）は store: false で呼ぶ。その場の判定だけに使い、
 * 近い10件・地図・おぢの距離の置き場には入れない（2026-12-25 Nao の判断）
 */
export function requestCurrentPosition(options: PositionOptions, { store = true }: { store?: boolean } = {}): Promise<PositionResult> {
  if (typeof navigator === "undefined" || !navigator.geolocation) return Promise.resolve({ ok: false, reason: "unsupported" });
  return new Promise((resolve) => {
    try {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const value = { lat: position.coords.latitude, lng: position.coords.longitude };
          if (store) setStoredPosition(value);
          resolve({ ok: true, position: value });
        },
        (error) => resolve({ ok: false, reason: positionFailureOf(error) }),
        options,
      );
    } catch {
      // 呼び出しそのものが投げるブラウザでも、落とさずに失敗として返す
      resolve({ ok: false, reason: "unavailable" });
    }
  });
}
