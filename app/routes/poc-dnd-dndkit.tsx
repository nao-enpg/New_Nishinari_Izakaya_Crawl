// T14 の試作。poc/staging だけ。main に入れない。候補1: dnd-kit
import { DndKitList } from "~/components/poc-dnd/dndkit-list";
import { PocDndPage, usePocHandle, usePocOrder } from "~/components/poc-dnd/shared";

export function meta() {
  return [{ title: "T14 dnd-kit の試作" }, { name: "robots", content: "noindex" }];
}

export default function PocDndKit() {
  const state = usePocOrder();
  const handle = usePocHandle();
  return (
    <PocDndPage
      title="候補1: dnd-kit"
      state={state}
      handle={handle}
      notes={
        <>
          <p>キーボードで並べ替えられます（読み上げの知らせは日本語）。長押しは 250ms で、その間に指が動くとページのスクロールになります。</p>
          <p>
            キーボードの操作: {handle ? "カードの左上の取っ手" : "カード"}にフォーカスして Space、上下の矢印、もう一度 Space（Esc で取り消し）。
          </p>
        </>
      }
    >
      <DndKitList state={state} handle={handle} />
    </PocDndPage>
  );
}
