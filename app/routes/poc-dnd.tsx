// T14 の試作。poc/staging だけ。main に入れない。
// 旅程表の「店のカードをドラッグ＆ドロップで並べ替える」操作を、スマホの実機で比べる入口。
import { Link } from "react-router";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";

export function meta() {
  return [{ title: "T14 ドラッグ＆ドロップの試作" }, { name: "robots", content: "noindex" }];
}

const CANDIDATES = [
  {
    to: "/poc/dnd/dndkit",
    title: "候補1: dnd-kit",
    body: "core 6.3.1 + sortable 10.0.0 + utilities 3.2.2。キーボードと読み上げに対応。長押しは 250ms。",
  },
  {
    to: "/poc/dnd/sortable",
    title: "候補2: SortableJS",
    body: "1.15.7。現行の Rails 版と同じ。キーボードでは並べ替えられない。長押しは 250ms。",
  },
  {
    to: "/poc/dnd/pragmatic",
    title: "候補3: Pragmatic drag and drop",
    body: "4.0.0 + hitbox 3.0.0 + auto-scroll 3.2.1。ブラウザ標準のドラッグ。落とす位置に線が出る。キーボードでは並べ替えられない。",
  },
] as const;

export default function PocDnd() {
  return (
    <main className="mx-auto max-w-2xl space-y-4 px-4 pt-6 pb-24">
      <h1 className="text-2xl font-bold">T14 ドラッグ＆ドロップの試作</h1>
      <p className="text-sm text-muted-foreground">
        旅程表の詳細の「店のカードを並べ替える」操作を、3つのライブラリで同じ見た目に作りました。iPhone の Safari と Android の Chrome で、それぞれ触って比べてください。
        データは合成の13件だけで、サーバーには何も送りません（保存は 300ms 待つだけの偽物）。
      </p>
      <ul className="space-y-3">
        {CANDIDATES.map((candidate) => (
          <li key={candidate.to}>
            <Card>
              <CardHeader>
                <CardTitle>
                  <Link to={candidate.to} className="text-primary underline underline-offset-4">
                    {candidate.title}
                  </Link>
                </CardTitle>
                <CardDescription>{candidate.body}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <Link to={candidate.to} className="text-primary underline underline-offset-4">
                  カード全体をつかむ
                </Link>
                <Link to={`${candidate.to}?handle=1`} className="text-primary underline underline-offset-4">
                  つまみ（左上の取っ手だけ）
                </Link>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
      <section className="space-y-1 text-sm">
        <h2 className="text-lg font-bold">試し方</h2>
        <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
          <li>カードを長押ししてから動かし、別の位置に離す（つまみのときは取っ手に触れて動かす）。</li>
          <li>ページをスクロールしたいときに、指がカードに当たっても、ドラッグが始まらずにスクロールできるか。</li>
          <li>リストの端に近づけたとき、ページが自動でスクロールするか。画面の高さを超えて、遠くの位置へ動かせるか。</li>
          <li>「詳細」「削除」を押しても、ドラッグが始まらないか。</li>
          <li>「保存の失敗を再現」を付けて並べ替え、300ms 後に元の順に戻って知らせが出るか。</li>
          <li>ライトとダーク（端末の設定）の両方で、ドラッグ中のカードと落とす位置が見分けられるか。</li>
        </ol>
      </section>
    </main>
  );
}
