// Prisma の入口（specs/002-data-migration の research.md R-14）。F3〜F6 の読み書きは、要求ごとにここで作ったクライアントを使う。
//
// 守ること（CLAUDE.md、憲法 II）
// - Prisma でトランザクション（$transaction）を使わない。ネストした書き込み（親と子を一度に create）も使わない。
//   原子性が要る処理は env.DB.batch([...]) か1本の SQL で書く。
// - 行を変える処理は、すべて更新日時（updatedAt）を今の時刻にする（取り込みが「新しいサイトで変えた行」を見分けるため。research.md S-04）。
import { PrismaD1 } from "@prisma/adapter-d1";

import { PrismaClient } from "~/generated/prisma/client";

/** D1 のバインディングから Prisma のクライアントを作る。要求ごとに作り、要求をまたいで使い回さない */
export function createDb(d1: D1Database): PrismaClient {
  return new PrismaClient({ adapter: new PrismaD1(d1) });
}
