// 移行データ（dataset.json）とそのレポート（dataset-report.json）の型（specs/002-data-migration の research.md S-04）。
// 何も読み込まない（workerd のテストと、取り込みの SQL を作る関数〈import-sql.ts〉・突き合わせ〈import-verify.ts〉からも読むため。
// legacy-export.ts は Node の部品を使うので、ここからは読まない）。作り方は dataset.ts。

/** 旧 DB の書き出しのテーブル（シーケンスを除く）。legacy-export.ts の LegacyTable と同じことを dataset.ts で型で確かめる */
export type LegacySourceTable =
  | "izakayas"
  | "tags"
  | "izakaya_tags"
  | "users"
  | "authentications"
  | "plans"
  | "izakaya_plans"
  | "favorites";

export type Dataset = {
  users: {
    id: number;
    name: string;
    email: string;
    googleSub: string | null;
    createdAt: string;
    updatedAt: string;
  }[];
  tags: { id: number; name: string; sortOrder: number; createdAt: string; updatedAt: string }[];
  izakayas: {
    id: number;
    name: string;
    description: string | null;
    /** 旧「Google Mapで見る」の URL。DB には入れない（C-004・FR-006）。店の確認のテーブルで、Nao が確かめるリンクに使う */
    legacyUrl: string | null;
    /** place_id の照合（pnpm migrate:places）に使う。DB には入れない（FR-006） */
    cid: string | null;
    createdAt: string;
    updatedAt: string;
  }[];
  izakayaTags: { izakayaId: number; tagId: number }[];
  plans: {
    id: number;
    userId: number;
    name: string | null;
    isPublic: boolean;
    description: string | null;
    createdAt: string;
    updatedAt: string;
  }[];
  planItems: { id: number; planId: number; izakayaId: number; position: number; createdAt: string; updatedAt: string }[];
  favorites: { id: number; userId: number; izakayaId: number; createdAt: string }[];
};

/** 新しい番号の振り始めを持つテーブル */
export type NextIdTable = "users" | "izakayas" | "tags" | "plans" | "planItems" | "favorites";

export type DatasetReport = {
  source: Record<LegacySourceTable, number>;
  output: Record<keyof Dataset, number>;
  /** 移さなかった行の数（理由ごと） */
  dropped: Record<string, number>;
  /** 値を補ったり直したりした行の数（理由ごと） */
  adjusted: Record<string, number>;
  /** 新しい行の番号の振り始め（旧番号の最大値とシーケンスの値の大きい方 + 1） */
  nextIds: Record<NextIdTable, number>;
  /** 確認が要ること（番号だけ） */
  warnings: string[];
};
