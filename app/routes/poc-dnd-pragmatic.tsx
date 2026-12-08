// T14 の試作。poc/staging だけ。main に入れない。候補3: Pragmatic drag and drop
import { PragmaticList } from "~/components/poc-dnd/pragmatic-list";
import { PocDndPage, usePocHandle, usePocOrder } from "~/components/poc-dnd/shared";

export function meta() {
  return [{ title: "T14 Pragmatic drag and drop の試作" }, { name: "robots", content: "noindex" }];
}

export default function PocDndPragmatic() {
  const state = usePocOrder();
  const handle = usePocHandle();
  return (
    <PocDndPage
      title="候補3: Pragmatic drag and drop"
      state={state}
      handle={handle}
      notes={
        <>
          <p>ブラウザ標準のドラッグです。キーボードでは並べ替えられません。タッチの長押しの時間は、OS とブラウザで決まります（変えられません）。</p>
          <p>リストの端に近づけると、ページが自動でスクロールします。落とす位置に線が出ます。</p>
        </>
      }
    >
      <PragmaticList state={state} handle={handle} />
    </PocDndPage>
  );
}
