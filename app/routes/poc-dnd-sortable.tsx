// T14 の試作。poc/staging だけ。main に入れない。候補2: SortableJS
import { PocDndPage, usePocHandle, usePocOrder } from "~/components/poc-dnd/shared";
import { SortableList } from "~/components/poc-dnd/sortable-list";

export function meta() {
  return [{ title: "T14 SortableJS の試作" }, { name: "robots", content: "noindex" }];
}

export default function PocDndSortable() {
  const state = usePocOrder();
  const handle = usePocHandle();
  return (
    <PocDndPage
      title="候補2: SortableJS"
      state={state}
      handle={handle}
      notes={
        <>
          <p>現行の Rails 版と同じライブラリです。キーボードでは並べ替えられません。タッチの長押しは 250ms です。</p>
          <p>離すと、SortableJS が動かした DOM を元に戻してから、React の状態で並べ替えています。</p>
        </>
      }
    >
      <SortableList state={state} handle={handle} />
    </PocDndPage>
  );
}
