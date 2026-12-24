// 消えるカードの中のボタンにフォーカスがあったときの、次のフォーカスの先（specs/014-in-page-actions の research.md S-03 の A・R-05。差分台帳 C-036）。
// 店を外す（旅程表の詳細。<li> の中の <article>）・旅程表の削除（旅程表一覧。<article> が並ぶ）の後に使う。
// - 消えるカード（ボタンを含む <article>。<li> の中なら <li>）の次のカードの見出し（h2。旅程表一覧のカードは、節に分けた C-048 から h3）。最後のカードなら前のカードの見出し
// - カードが無くなるときは、本文の見出し（main の h1）。それも無ければ本文の最初のリンクかボタン（旅程表一覧の「旅程表を作成」）
// - 見出しには tabindex="-1" を付けてフォーカスを受けられるようにする（帯の閉じるボタンの後と同じ作り）
// 消える前（読み直しの前）に呼ぶ。残るカードの要素は、読み直しの後も同じ要素のまま（key が変わらない）

/** 見出しを、フォーカスを受けられるようにして返す */
function focusable(heading: HTMLElement | null): HTMLElement | null {
  if (heading !== null && !heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
  return heading;
}

/** 消えるカードのボタン（から見た、次のフォーカスの先）。見つからなければ null */
export function focusTargetAfterRemoval(button: Element): HTMLElement | null {
  const card = button.closest("article");
  if (card === null) return null;
  const item = card.parentElement?.tagName === "LI" ? card.parentElement : card;
  const sibling = item.nextElementSibling ?? item.previousElementSibling;
  const heading = sibling?.querySelector<HTMLElement>("h2, h3") ?? null;
  if (heading !== null) return focusable(heading);
  const main = card.closest("main");
  const mainHeading = main?.querySelector<HTMLElement>("h1") ?? null;
  if (mainHeading !== null) return focusable(mainHeading);
  return main?.querySelector<HTMLElement>("a[href], button:not([disabled])") ?? null;
}
