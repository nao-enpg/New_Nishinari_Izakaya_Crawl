// カードの写真の場所（居酒屋のカード・旅程表のカード。Issue #92、差分台帳 C-039）。
// 写真の部品（PlacePhoto）の入れ物（幅 180〜300px、カードがそれより広いときは真ん中。docs/design.md の 7）に、透明の覆いを重ねる。
// - 覆いは押しを受けるだけ。押すとカード（useCardLink）が、カードの中の詳細へのリンク（店名・「見る」）を押したのと同じ移動をする
//   （覆いはサイトの div なので、押した所からカードまでの並びに Google の部品は入らない）
// - 帰属を隠さない・薄めない: 覆いには地・不透明度・ぼかしを付けない（Maps JavaScript API Policies の attribution。2026-12-21 Nao が読んで決めた）。
//   部品の中の撮影者と「Google マップ」はカードの上では押せない（居酒屋の詳細の部品では押せる）
// - 読み上げとキーボードは今のまま: aria-hidden、Tab で止まらない、役割を付けない
// - 部品は Google の閉じた作り（shadow DOM）の中で重なりを作ることがあるので、覆いは z-10 にし、入れ物を isolate にする
import type { ReactNode } from "react";

export function CardPhoto({ children }: { children: ReactNode }) {
  return (
    <div className="relative isolate mx-auto w-full max-w-[300px] min-w-[180px]">
      {children}
      <div aria-hidden="true" data-card-cover="" className="absolute inset-0 z-10" />
    </div>
  );
}
