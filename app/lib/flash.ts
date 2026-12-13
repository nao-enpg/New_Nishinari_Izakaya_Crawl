// フラッシュ（操作の結果の知らせ）の種類とキー。ブラウザでも使う定数と型（specs/007-error-notices の tasks.md の共通の決まり、T011）。
// Cookie の読み書きは flash.server.ts に残す（ブラウザで読み込む部品から .server のモジュールを値として読み込まないため）。
import { messages, type Messages } from "~/i18n";

export const FLASH_TYPES = ["success", "danger", "notice", "alert"] as const;
export type FlashType = (typeof FLASH_TYPES)[number];

/** 辞書の flash.messages の下のキー（使う機能（F3 以降）が足す） */
export type FlashKey = keyof Messages["flash"]["messages"] & string;
/** 許すキーの一覧（Cookie を読むときに、ここに無いキーは「なし」にする） */
export const FLASH_MESSAGE_KEYS = Object.keys(messages.ja.flash.messages) as FlashKey[];

/**
 * 欄の下に出す Cookie のフラッシュのキー（specs/007-error-notices の research.md S-02 の A・R-08、data-model.md の 6、contracts/screens.md の 1）。
 * ヘッダーの下の知らせ（FlashArea）は出さず、使う画面が欄の下に出す（店の追加で旅程表を選んでいない → 居酒屋一覧の旅程表を選ぶ欄の下）
 */
export const FIELD_FLASH_KEYS = ["izakaya_plans_plan_required"] as const satisfies readonly FlashKey[];

