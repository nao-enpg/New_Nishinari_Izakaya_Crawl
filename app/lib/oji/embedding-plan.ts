// どのベクトルを作り直すかを決める（specs/025-oji-rag の research.md R-05・S-06、spec FR-020）。
// 純粋な関数（ハッシュは Web Crypto）。毎時の定期処理（workers/oji-embeddings-sync.ts）と、Nao の PC の取り込み（scripts/migrate/）の両方が使う。
// - 元の文のハッシュが変わった・ベクトルが無い店とクチコミを、店 → クチコミの順、番号の小さい順に並べる
// - 元のクチコミが無くなったベクトルの行（消し損ね）を挙げる。店は消さないので店の行は挙げない
import { reviewSourceText, shopSourceText, sourceHash } from "./embedding-codec";

export type PlanShop = { id: number; name: string; description: string | null; tags: readonly string[] };
export type PlanReview = { id: number; izakayaId: number; shopName: string; body: string };

/** 作るもの1件 */
export type EmbeddingWorkItem =
  | { kind: "shop"; izakayaId: number; text: string; hash: string }
  | { kind: "review"; reviewId: number; izakayaId: number; text: string; hash: string };

export type EmbeddingPlan = {
  /** 作る・作り直すもの（店 → クチコミ、番号の小さい順） */
  items: EmbeddingWorkItem[];
  /** 元のクチコミが無いベクトルの行（クチコミの番号） */
  orphanReviewIds: number[];
};

export async function planEmbeddingWork(input: {
  shops: readonly PlanShop[];
  reviews: readonly PlanReview[];
  /** 今ある店のベクトルの、店の番号 → 元の文のハッシュ */
  shopHashes: ReadonlyMap<number, string>;
  /** 今あるクチコミのベクトルの、クチコミの番号 → 元の文のハッシュ */
  reviewHashes: ReadonlyMap<number, string>;
  /** true なら、ハッシュが同じでも全部を作り直す（取り込みの --embeddings） */
  rebuildAll?: boolean;
}): Promise<EmbeddingPlan> {
  const items: EmbeddingWorkItem[] = [];
  for (const shop of [...input.shops].sort((a, b) => a.id - b.id)) {
    const text = shopSourceText(shop);
    const hash = await sourceHash(text);
    if (input.rebuildAll === true || input.shopHashes.get(shop.id) !== hash) items.push({ kind: "shop", izakayaId: shop.id, text, hash });
  }
  for (const review of [...input.reviews].sort((a, b) => a.id - b.id)) {
    const text = reviewSourceText(review.shopName, review.body);
    const hash = await sourceHash(text);
    if (input.rebuildAll === true || input.reviewHashes.get(review.id) !== hash) {
      items.push({ kind: "review", reviewId: review.id, izakayaId: review.izakayaId, text, hash });
    }
  }
  const reviewIds = new Set(input.reviews.map((review) => review.id));
  const orphanReviewIds = [...input.reviewHashes.keys()].filter((id) => !reviewIds.has(id)).sort((a, b) => a - b);
  return { items, orphanReviewIds };
}
