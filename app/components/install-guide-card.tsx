// ホーム画面に追加のカードと手順のシート（specs/021-pwa-install の FR-006〜FR-010、research.md R-03〜R-05）。
// - マイページの一番下（サイトの情報へのリンクの上）に置く。トップの入口のカードの下にも置いていたが、2026-12-25 Nao の
//   「pwaの案内はマイページにもうあるので外す」で外した（差分台帳 C-046）。カードの形（variant="card"）は今は使っていない
// - variant="row" は、マイページの1行の形（アイコン・「ホーム画面に追加」・「>」。説明の一文は読み上げだけ。差分台帳 C-046、UI 改善案の2）。
//   名前つきの領域（region）とシートの動きは、カードの形と同じ
// - サーバーの描画と、画面が動き出す前・JavaScript が無いときは何も描かない（空の要素も置かない）。動き出してから、端末を見て出すかを決める
// - 「ホーム画面に追加」を押すと、ブラウザの追加の確認を出せるならそれを出す。出せない（または1回使った）ときは、端末ごとの手順を下から出るシートで見せる
// - 追加が済んだら（appinstalled）、カードを消す
// - 見た目は docs/design.md の決まり（カードの地・線・角 12px・中の余白 16px、主なボタン）。説明とボタンは真ん中に寄せる。光は付けない
// - シートは今の Sheet（radix の Dialog）。開くとシートの中へ移る。Trigger を使わず open で開け閉めするので、Radix は閉じた後に戻す先を持たない。
//   onCloseAutoFocus で「ホーム画面に追加」のボタンへ自分で戻す（FR-009。レビューの高-1）
// - ブラウザの確認（prompt）が失敗したときは、手順のシートへ進む（レビューの中-3）。パソコンは確認を1回使うとカードが消える（手順が無いため。spec の Edge Cases）
import { ChevronRight, Smartphone } from "lucide-react";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";

import { LIST_ROW_CHEVRON_CLASS, LIST_ROW_CLASS, LIST_ROW_ICON_CLASS } from "~/components/list-row";
import { Button } from "~/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "~/components/ui/sheet";
import { useT } from "~/i18n";
import { cn } from "~/lib/utils";
import { decideInstallGuide, type InstallGuide } from "~/lib/pwa/install-guide";
import { INITIAL_INSTALL_PROMPT_SNAPSHOT, installPromptStore, type InstallPromptSnapshot } from "~/lib/pwa/install-prompt";

type Device = { userAgent: string; maxTouchPoints: number; standalone: boolean };

const noopSubscribe = () => () => {};
const initialSnapshot = (): InstallPromptSnapshot => INITIAL_INSTALL_PROMPT_SNAPSHOT;

/** ホーム画面から開いているか（Chrome などは display-mode、iPhone・iPad の Safari は navigator.standalone） */
function isStandalone(): boolean {
  const media = typeof window.matchMedia === "function" && window.matchMedia("(display-mode: standalone)").matches;
  return media || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function InstallGuideCard({ className, variant = "card" }: { className?: string; variant?: "card" | "row" }) {
  const t = useT();
  const labelId = useId();
  const textId = useId();
  // 画面が動き出してから端末を読む（サーバーと最初の描画では null。何も描かない）
  const [device, setDevice] = useState<Device | null>(null);
  useEffect(() => {
    setDevice({ userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints ?? 0, standalone: isStandalone() });
  }, []);
  const store = installPromptStore;
  const snapshot = useSyncExternalStore(store?.subscribe ?? noopSubscribe, store?.getSnapshot ?? initialSnapshot, initialSnapshot);
  // 手順のシート（開いていないときは null）
  const [steps, setSteps] = useState<"ios" | "android" | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  if (device === null || snapshot.installed) return null;
  const guide: InstallGuide = decideInstallGuide({ ...device, hasPrompt: snapshot.hasPrompt });
  if (guide === "hidden") return null;

  async function onClick() {
    if (guide === "prompt" && store) {
      try {
        if (await store.prompt()) return;
      } catch {
        // 確認を出せなかった（ブラウザが断った）。手順へ進む
      }
    }
    setSteps(guide === "ios" ? "ios" : "android");
  }

  const items =
    steps === "ios"
      ? [t.pwa_install.ios_step1, t.pwa_install.ios_step2, t.pwa_install.ios_step3]
      : [t.pwa_install.android_step1, t.pwa_install.android_step2, t.pwa_install.android_step3];

  const sheet = (
    <Sheet open={steps !== null} onOpenChange={(open) => !open && setSteps(null)}>
      {/* 右上の ✕ は出さない（下の「閉じる」と同じ名前のボタンが2つにならないように）。Esc と外側を押しても閉じる */}
      <SheetContent
        aria-describedby={undefined}
        className="h-auto max-h-[75svh] overflow-auto"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          buttonRef.current?.focus();
        }}
      >
        <SheetHeader className="border-b">
          <SheetTitle>{t.pwa_install.title}</SheetTitle>
        </SheetHeader>
        <div className="space-y-4 p-4">
          <ol className="list-decimal space-y-2 pl-6 text-base leading-relaxed">
            {items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ol>
          {steps === "ios" && <p className="text-sm leading-relaxed text-muted-foreground">{t.pwa_install.ios_note}</p>}
          <Button type="button" size="lg" className="w-full" onClick={() => setSteps(null)}>
            {t.pwa_install.close}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );

  if (variant === "row") {
    return (
      <section aria-label={t.pwa_install.label} className={className}>
        <button ref={buttonRef} type="button" aria-describedby={textId} onClick={onClick} className={LIST_ROW_CLASS}>
          <Smartphone aria-hidden="true" strokeWidth={1.75} className={LIST_ROW_ICON_CLASS} />
          <span>{t.pwa_install.button}</span>
          <ChevronRight aria-hidden="true" strokeWidth={1.75} className={LIST_ROW_CHEVRON_CLASS} />
        </button>
        {/* 説明の一文は見た目に出さず、ボタンの説明として読み上げる */}
        <span id={textId} className="sr-only">
          {t.pwa_install.text}
        </span>
        {sheet}
      </section>
    );
  }

  return (
    <section aria-labelledby={labelId} className={cn("w-full rounded-lg border bg-card p-4 text-card-foreground", className)}>
      {/* 名前はボタンと同じ文言（見た目には出さない。説明の一文とボタンで足りるため） */}
      <h2 id={labelId} className="sr-only">
        {t.pwa_install.label}
      </h2>
      {/* 説明の一文とボタンを縦に並べ、真ん中に寄せる（2026-12-21 Nao「追加ボタンをセンタリングする」。staging の iPhone を見て） */}
      <div className="flex flex-col items-center gap-3 text-center">
        <p id={textId} className="text-sm leading-relaxed md:text-base">
          {t.pwa_install.text}
        </p>
        <Button ref={buttonRef} type="button" size="lg" aria-describedby={textId} onClick={onClick}>
          {t.pwa_install.button}
        </Button>
      </div>
      {sheet}
    </section>
  );
}
