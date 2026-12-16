// おぢのボタン（specs/010-oji-consult の contracts/screens.md の 1、research.md R-12、FR-001・FR-001a・FR-012、tasks.md T024）。
// - root の App に置く（Layout には置かない。Layout はエラーページでも使われ、root の ErrorBoundary は App を使わないので、エラーページには出ない）
// - ハイドレーションの後だけ出す（JavaScript が無い環境では出さない）。/login では出さない
// - 右下に固定。スマホの幅は下のナビの上（--nav-offset はすでに env(safe-area-inset-bottom) を含むので2重に足さない）、
//   パソコンの幅（--nav-offset が 0）では env(safe-area-inset-bottom) を足す
// - 直径 72px の白い丸、縁の線なし。中に /images/oji.png を高さ約 86% で全身が見えるように置き、alt は空（ボタンの名前で伝える）
// - 画面を移ったら（パスかクエリが変わったら。言語の切り替えを含む。ojiLocationKey）シートを閉じる（FR-012、tasks.md T031）
import { useEffect, useState } from "react";
import { useLocation } from "react-router";

import { OjiSheet, ojiLocationKey } from "~/components/oji-sheet";
import { Sheet, SheetTrigger } from "~/components/ui/sheet";
import { useT } from "~/i18n";

export function OjiButton() {
  const t = useT();
  const location = useLocation();
  const { pathname } = location;
  const locationKey = ojiLocationKey(location);
  const [hydrated, setHydrated] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setHydrated(true);
  }, []);

  // 画面を移ったら閉じる（届いていない応答はシートの側で捨てる）
  useEffect(() => {
    setOpen(false);
  }, [locationKey]);

  if (!hydrated || pathname === "/login") return null;

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          type="button"
          className="fixed right-[calc(env(safe-area-inset-right)+1rem)] bottom-[calc(var(--nav-offset)+1rem)] z-30 flex size-[72px] items-end justify-center overflow-hidden rounded-full bg-white md:bottom-[calc(env(safe-area-inset-bottom)+1rem)]"
        >
          <img src="/images/oji.png" alt="" width={58} height={124} className="h-[86%] w-auto" />
          <span className="sr-only">{t.oji.button.label}</span>
        </button>
      </SheetTrigger>
      <OjiSheet open={open} onClose={() => setOpen(false)} />
    </Sheet>
  );
}
