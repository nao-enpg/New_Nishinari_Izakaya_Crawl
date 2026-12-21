// カードの押しを、カードの中の詳細へのリンクに回すかの判断（specs/018-card-link の research.md R-01〜R-03、FR-002〜FR-004。差分台帳 C-039）。
// DOM を使わない純粋な関数にする（workerd の Vitest で確かめるため。test/card-link.test.ts）。DOM から値を作るのは app/components/card-link.ts の useCardLink。
// - 押した所からカード（<article>）の手前までの要素の並びに、操作の部品（リンク・ボタン・入力の部品・操作の役割・編集できる要素）があれば移らない（その部品の動きだけ）
// - Google の写真の部品（gmp- で始まる要素）の中は、丸ごと Google の動きだけ（S-01 の A。部品の中は閉じた作りで、写真と帰属のリンクを見分けられないため。2026-12-20 Nao 承認）。
//   Issue #92 から、居酒屋のカードと旅程表のカードは写真の上に透明の覆い（app/components/card-photo.tsx）を重ね、覆いを押すと移る。
//   この判断は、覆いの無い所で部品の中が押されたとき（覆いの下に押しが抜けたときなど）の守りとして残す
// - 押した点が操作の部品の枠の内なら移らない（押しを受けない部品〈送っている間のハート〉の下に押しが抜けたときのため）。
//   Google の部品は点の位置では見ない（覆いを押した点は部品の枠の内になるため。Issue #92）
// - 主のボタン以外・修飾キー付き（新しいタブなどはリンクそのものに任せる）・文字を選んでいる・ドラッグした後・取り消し済みの押しも移らない

/** 押した所からカードの手前までの要素の1つ（タグ名・role・編集できるかだけ） */
export type CardClickPathEntry = {
  /** 要素のタグ名（大文字・小文字は問わない） */
  tagName: string;
  /** role 属性の値（無ければ null） */
  role: string | null;
  /** contenteditable で編集できる要素か */
  contentEditable: boolean;
};

export type CardClickInput = {
  /** MouseEvent.button（0 が主のボタン） */
  button: number;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  /** ほかの処理が既に取り消したか（Event.defaultPrevented） */
  defaultPrevented: boolean;
  /** カードの中で文字を選んでいるか */
  selecting: boolean;
  /** 押し始めてからドラッグ（並べ替え）が始まったか */
  dragged: boolean;
  /**
   * 押した点が、カードの中の操作の部品の枠の内にあるか。押しを受けない部品（送っている間のハートは pointer-events: none。
   * disabled のボタンも）を押すと、押しが下のカードに届き、並びには部品が入らないため、点の位置でも見る
   */
  onControl: boolean;
  /** 押した所（先頭）からカードの手前までの要素。カードそのものを押したときは空 */
  path: readonly CardClickPathEntry[];
};

/** 押すと自分の動きを持つ要素のタグ名（大文字） */
const INTERACTIVE_TAGS = new Set(["A", "BUTTON", "INPUT", "SELECT", "TEXTAREA", "LABEL", "SUMMARY", "OPTION", "DETAILS", "DIALOG"]);

/** 操作の役割（WAI-ARIA の widget の役割のうち、押して動くもの） */
const INTERACTIVE_ROLES = new Set([
  "button",
  "link",
  "checkbox",
  "radio",
  "switch",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "tab",
  "option",
  "combobox",
  "slider",
  "spinbutton",
  "textbox",
  "searchbox",
]);

/** Google の部品（Places UI Kit の要素）のタグ名の頭 */
const GOOGLE_ELEMENT_PREFIX = "GMP-";

/** カードの中の操作の部品を選ぶ CSS のセレクター（押した点の位置で見るため。useCardLink が使う。Google の部品は入れない〈Issue #92〉） */
export const CARD_CONTROL_SELECTOR = [
  ...[...INTERACTIVE_TAGS].map((tag) => tag.toLowerCase()),
  ...[...INTERACTIVE_ROLES].map((role) => `[role="${role}"]`),
  "[contenteditable]:not([contenteditable='false'])",
].join(", ");

function stopsCardClick(entry: CardClickPathEntry): boolean {
  const tag = entry.tagName.toUpperCase();
  if (INTERACTIVE_TAGS.has(tag)) return true;
  if (tag.startsWith(GOOGLE_ELEMENT_PREFIX)) return true;
  if (entry.contentEditable) return true;
  const role = entry.role?.trim().toLowerCase();
  return role !== undefined && INTERACTIVE_ROLES.has(role);
}

/** カードの押しを、カードの中の詳細へのリンクに回すか */
export function shouldFollowCardClick(input: CardClickInput): boolean {
  if (input.defaultPrevented) return false;
  if (input.button !== 0 || input.ctrlKey || input.metaKey || input.shiftKey || input.altKey) return false;
  if (input.selecting || input.dragged || input.onControl) return false;
  return !input.path.some(stopsCardClick);
}
