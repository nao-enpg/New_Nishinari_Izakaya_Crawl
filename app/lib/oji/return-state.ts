// おぢのおすすめに戻れる（F16。specs/016-oji-return の research.md R-01〜R-03、FR-001〜FR-010。差分台帳 A-005 の Issue #68 の変更）。
// - おすすめの結果を、そのブラウザのタブの中（sessionStorage の1つの鍵）に JSON で持つ。サーバーには送らず、タブを閉じると消える
// - 持つのは、相談の番号・反応・回の並び（店の番号・店名・理由）・旅程表の番号と名前・「ほかの店も」の残りの回数・言語・戻り先の印
//   （React Router の location.key と一覧の pathname + search）・フォーカスを戻す店の番号だけ。メールアドレス・ユーザーの番号・セッションの値は持たない
// - 読むときは形を確かめ、合わなければ鍵ごと消す（FR-009）。sessionStorage が使えない・例外を投げるときは黙って何もしない（FR-010）
// - 開き直すのは、ログイン中で、持った位置（いつも居酒屋一覧）と今の位置（location.key と URL）と言語が同じときだけ（FR-001・FR-007）。
//   location.key が "default"（history.state に値が無い。別の文書の読み込みでも同じ値になりうる）の位置では持たず、開かない（R-03）
import type { OjiRecommendRound, OjiSheetState } from "~/components/oji-sheet";
import { LOCALES, type Locale } from "~/i18n";
import { OJI_OTHERS_MAX } from "~/lib/oji/limits";

type RecommendedState = Extract<OjiSheetState, { kind: "recommended" }>;

/** sessionStorage の鍵 */
export const OJI_RETURN_STORAGE_KEY = "nishinari:oji-return";

/** React Router が、履歴の値が無い位置に付ける key（見分けられないので使わない） */
const DEFAULT_LOCATION_KEY = "default";

/** 持つ値（版 1。research.md R-01） */
export type OjiReturnRecord = {
  v: 1;
  entry: { key: string; path: string };
  locale: Locale;
  /** 最後に押した「詳細を見る」の店の番号（無ければ null。S-03 の A） */
  focusShopId: number | null;
  state: {
    consultationId: number;
    reaction: string | null;
    rounds: OjiRecommendRound[];
    plans: { id: number; name: string | null }[];
    othersLeft: number;
  };
};

/** 読み書きに使う保存の口（sessionStorage と同じ形。テストでは偽物を渡す） */
export type OjiReturnStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isPositiveInteger = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value > 0;

/** 回の中身を、決めた鍵だけにそろえる（店は番号・店名・理由だけ） */
function cleanRound(round: OjiRecommendRound): OjiRecommendRound {
  switch (round.kind) {
    case "recommended":
      return { kind: "recommended", intro: round.intro, izakayas: round.izakayas.map(({ id, name, reason }) => ({ id, name, reason })) };
    case "none":
      return { kind: "none", intro: round.intro };
    case "exhausted":
      return { kind: "exhausted" };
  }
}

/**
 * おすすめの状態から持つ値を作る。送っている間（othersLoading）と、位置が "default" のときは null（持たない）。
 * 失敗の知らせ（othersError）は持たない
 */
export function ojiReturnRecordFrom(
  state: RecommendedState,
  entry: { key: string; path: string },
  locale: Locale,
  focusShopId: number | null,
): OjiReturnRecord | null {
  if (state.othersLoading || entry.key === DEFAULT_LOCATION_KEY) return null;
  return {
    v: 1,
    entry: { key: entry.key, path: entry.path },
    locale,
    focusShopId,
    state: {
      consultationId: state.consultationId,
      reaction: state.reaction,
      rounds: state.rounds.map(cleanRound),
      plans: state.plans.map(({ id, name }) => ({ id, name })),
      othersLeft: state.othersLeft,
    },
  };
}

/** 持った値を、シートのおすすめの状態に戻す（送っている間でなく、失敗の知らせも無い） */
export function ojiReturnStateOf(record: OjiReturnRecord): RecommendedState {
  return { kind: "recommended", ...record.state, othersLoading: false, othersError: null };
}

/** 店の形を確かめる（番号・店名・理由だけを残す）。合わなければ null */
function parseShops(value: unknown): { id: number; name: string; reason: string }[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const shops: { id: number; name: string; reason: string }[] = [];
  for (const shop of value) {
    if (!isRecord(shop) || !isPositiveInteger(shop.id) || typeof shop.name !== "string" || typeof shop.reason !== "string") return null;
    shops.push({ id: shop.id, name: shop.name, reason: shop.reason });
  }
  return shops;
}

/** 回の形を確かめる。合わなければ null */
function parseRound(value: unknown): OjiRecommendRound | null {
  if (!isRecord(value)) return null;
  switch (value.kind) {
    case "recommended": {
      const izakayas = parseShops(value.izakayas);
      return typeof value.intro === "string" && izakayas !== null ? { kind: "recommended", intro: value.intro, izakayas } : null;
    }
    case "none":
      return typeof value.intro === "string" ? { kind: "none", intro: value.intro } : null;
    case "exhausted":
      return { kind: "exhausted" };
    default:
      return null;
  }
}

/** 持った値（JSON の文字）を読む。形が合わなければ null（FR-009） */
export function parseOjiReturnRecord(raw: string | null): OjiReturnRecord | null {
  if (raw === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(value) || value.v !== 1) return null;
  const { entry, locale, focusShopId, state } = value;
  if (!isRecord(entry) || typeof entry.key !== "string" || typeof entry.path !== "string" || !entry.path.startsWith("/") || entry.path.startsWith("//")) {
    return null;
  }
  if (typeof locale !== "string" || !(LOCALES as readonly string[]).includes(locale)) return null;
  if (focusShopId !== null && !isPositiveInteger(focusShopId)) return null;
  if (!isRecord(state)) return null;
  const { consultationId, reaction, rounds, plans, othersLeft } = state;
  if (!isPositiveInteger(consultationId)) return null;
  if (reaction !== null && typeof reaction !== "string") return null;
  if (typeof othersLeft !== "number" || !Number.isInteger(othersLeft) || othersLeft < 0 || othersLeft > OJI_OTHERS_MAX) return null;
  if (!Array.isArray(rounds) || rounds.length === 0) return null;
  const parsedRounds: OjiRecommendRound[] = [];
  for (const round of rounds) {
    const parsed = parseRound(round);
    if (parsed === null) return null;
    parsedRounds.push(parsed);
  }
  // 最初の回は、いつも店のあるおすすめ（シートのおすすめの状態の決まり）
  if (parsedRounds[0]!.kind !== "recommended") return null;
  if (!Array.isArray(plans)) return null;
  const parsedPlans: { id: number; name: string | null }[] = [];
  for (const plan of plans) {
    if (!isRecord(plan) || !isPositiveInteger(plan.id) || (typeof plan.name !== "string" && plan.name !== null)) return null;
    parsedPlans.push({ id: plan.id, name: plan.name });
  }
  return {
    v: 1,
    entry: { key: entry.key, path: entry.path },
    locale: locale as Locale,
    focusShopId: focusShopId as number | null,
    state: { consultationId, reaction: reaction as string | null, rounds: parsedRounds, plans: parsedPlans, othersLeft },
  };
}

/** 今の画面で開き直すか（FR-001・FR-007。R-03） */
export function shouldReopenOji(
  record: OjiReturnRecord | null,
  here: { key: string; pathname: string; search: string; locale: Locale; signedIn: boolean },
): boolean {
  // 一覧でない画面は、持った位置の URL（いつも一覧）と合わないので開かない
  if (record === null || !here.signedIn) return false;
  if (here.key === DEFAULT_LOCATION_KEY || record.entry.key !== here.key) return false;
  return record.entry.path === here.pathname + here.search && record.locale === here.locale;
}

/** そのタブの sessionStorage（使えなければ null） */
export function ojiReturnStorage(): OjiReturnStorage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

/** 持った値を読む。形が合わなければ鍵ごと消して null。使えなければ null */
export function readOjiReturn(storage: OjiReturnStorage | null = ojiReturnStorage()): OjiReturnRecord | null {
  if (storage === null) return null;
  try {
    const raw = storage.getItem(OJI_RETURN_STORAGE_KEY);
    const record = parseOjiReturnRecord(raw);
    if (record === null && raw !== null) storage.removeItem(OJI_RETURN_STORAGE_KEY);
    return record;
  } catch {
    return null;
  }
}

/** 持つ（使えない・満杯なら黙って何もしない） */
export function writeOjiReturn(record: OjiReturnRecord, storage: OjiReturnStorage | null = ojiReturnStorage()): void {
  if (storage === null) return;
  try {
    storage.setItem(OJI_RETURN_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // 何もしない（FR-010）
  }
}

/** 捨てる（使えなければ黙って何もしない） */
export function clearOjiReturn(storage: OjiReturnStorage | null = ojiReturnStorage()): void {
  if (storage === null) return;
  try {
    storage.removeItem(OJI_RETURN_STORAGE_KEY);
  } catch {
    // 何もしない（FR-010）
  }
}
