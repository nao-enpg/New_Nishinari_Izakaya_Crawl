// 作った写真の部品を、そのタブのメモリにだけ持って使い回す（Places UI Kit の回数を減らす案 E。2026-12-26 Nao「A と E を入れて staging で試す」）。
// - 一覧から詳細へ移って「戻る」と、カードは作り直される（F19 の back-cache は loader の値だけを持つ）。部品を作り直すと、
//   そのたびに1件の課金になる（Places UI Kit の概要「billed per component instantiation」）。前に作った部品が今どこにも付いていなければ、
//   それを枠に付け直し、新しく作らない。
// - 持つのは Google の部品の要素そのもの（中身を読み出したり、写したり、保存したりしない）。タブのメモリだけで、ブラウザの保存・サーバーには出さない。
//   持つ長さは作ってから MAX_AGE_MS（back-cache と同じ30分）、件数は LIMIT まで（古いものから捨てる）。読み直し・タブを閉じたら消える。
//   規約の見方: Terms of Service 3.2.3(b) No Caching に当たると読まれる余地はごく小さい（グレー）。Doc「西成泥酔旅行 Places UI Kit の回数を減らす案と規約の原文」の E。
// - 付いている（isConnected）要素は返さない。同じ画面に同じ店の部品が2つある（旅程表一覧で1店目が同じ旅程表が2つ）ときは、2つ目は新しく作る。
// - 付け直しで Google が取り直して課金するかは、文書に書かれていない。2026-12-26 に staging で、付け直しても件数が増えないことを確かめた
//   （一覧の6件と詳細の1件の後、詳細 → 戻る を5回くり返しても、Cloud Monitoring の件数は7件のまま）。
// - 鍵は組の名前（variant）と place_id。言語は鍵に入れない（部品の言語は、ページで1回読む Maps JavaScript API の language で決まる）。

export const PLACE_ELEMENT_MAX_AGE_MS = 30 * 60 * 1000;
export const PLACE_ELEMENT_LIMIT = 60;

type Attachable = { readonly isConnected: boolean };

export type PlaceElementCache<E extends Attachable> = {
  /** 使える要素（期限の内で、今どこにも付いていない）。無ければ null */
  take(key: string): E | null;
  put(key: string, element: E): void;
  forget(key: string): void;
  clear(): void;
};

export function createPlaceElementCache<E extends Attachable>(
  options: { now?: () => number; maxAgeMs?: number; limit?: number } = {},
): PlaceElementCache<E> {
  const now = options.now ?? Date.now;
  const maxAgeMs = options.maxAgeMs ?? PLACE_ELEMENT_MAX_AGE_MS;
  const limit = options.limit ?? PLACE_ELEMENT_LIMIT;
  // Map は入れた順を保つ。使ったものは入れ直して、新しい側に回す
  const entries = new Map<string, { element: E; at: number }>();

  return {
    take(key) {
      const entry = entries.get(key);
      if (entry === undefined) return null;
      if (now() - entry.at > maxAgeMs) {
        entries.delete(key);
        return null;
      }
      if (entry.element.isConnected) return null;
      entries.delete(key);
      entries.set(key, entry);
      return entry.element;
    },
    put(key, element) {
      entries.delete(key);
      entries.set(key, { element, at: now() });
      while (entries.size > limit) {
        const oldest = entries.keys().next().value;
        if (oldest === undefined) break;
        entries.delete(oldest);
      }
    },
    forget(key) {
      entries.delete(key);
    },
    clear() {
      entries.clear();
    },
  };
}

/** 鍵（組の名前と place_id） */
export function placeElementKey(variant: string, placeId: string): string {
  return `${variant}\u0000${placeId}`;
}

/** ページで1つだけ持つ（写真の部品が使う） */
export const placeElementCache = createPlaceElementCache<HTMLElement>();
