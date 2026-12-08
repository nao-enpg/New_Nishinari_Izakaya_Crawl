// T14 の試作。poc/staging だけ。main に入れない。
// ドラッグ＆ドロップのライブラリ3つ（dnd-kit・SortableJS・Pragmatic drag and drop）を、スマホの実機で比べるための共通の部品。
// - 合成のデータ13件だけを使う。D1 にも Google にもサーバーにも送らない（保存は 300ms 待つだけの偽物）
// - 3つの候補で見た目と並びを同じにして、違いがライブラリだけになるようにする
// - 文言は試作なので日本語の直書き（app/i18n/ には足さない）
import { GripVertical } from "lucide-react";
import { useCallback, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Link, useLocation, useSearchParams } from "react-router";

import { Alert, AlertDescription } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import { Label } from "~/components/ui/label";

export type PocItem = { id: string; name: string; no: string };

/** 合成の店 01〜13（実在の店名ではない） */
export const POC_ITEMS: readonly PocItem[] = Array.from({ length: 13 }, (_, index) => {
  const no = String(index + 1).padStart(2, "0");
  return { id: `poc-${no}`, name: `合成の店 ${no}`, no };
});

/** 保存が失敗したとき、元の順に戻す前の待ち時間（保存の偽物の待ち時間と同じ） */
const FAKE_SAVE_MS = 300;

export type PocStatus =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved" }
  | { kind: "failed" }
  | { kind: "reset" };

export type PocOrderState = {
  order: PocItem[];
  /** 最新の順（イベントの中で読む用。描画を待たずに最新） */
  getOrder: () => PocItem[];
  /** 並べ替えを確定する（保存の偽物を走らせる）。順が変わらないときは何もしない */
  commit: (nextIds: string[]) => void;
  reset: () => void;
  simulateFailure: boolean;
  setSimulateFailure: (value: boolean) => void;
  status: PocStatus;
  lastButton: string | null;
  pressButton: (label: string, item: PocItem) => void;
};

/** 3つの候補で共通の状態。並べ替えの確定は commit だけを呼ぶ */
export function usePocOrder(): PocOrderState {
  const [order, setOrder] = useState<PocItem[]>([...POC_ITEMS]);
  const [status, setStatus] = useState<PocStatus>({ kind: "idle" });
  const [simulateFailure, setSimulateFailureState] = useState(false);
  const [lastButton, setLastButton] = useState<string | null>(null);
  const orderRef = useRef(order);
  const failureRef = useRef(false);

  const setSimulateFailure = useCallback((value: boolean) => {
    failureRef.current = value;
    setSimulateFailureState(value);
  }, []);

  const getOrder = useCallback(() => orderRef.current, []);

  const commit = useCallback((nextIds: string[]) => {
    const previous = orderRef.current;
    if (nextIds.length === previous.length && nextIds.every((id, index) => id === previous[index].id)) return;
    const byId = new Map(previous.map((item) => [item.id, item]));
    const next = nextIds.map((id) => byId.get(id)).filter((item): item is PocItem => item !== undefined);
    if (next.length !== previous.length) return;
    orderRef.current = next;
    setOrder(next);
    setStatus({ kind: "saving" });
    // 保存の偽物。送らずに待つだけ。失敗の再現がオンなら、並べ替える前の順に戻す（D-018 の見え方を試す）
    setTimeout(() => {
      if (failureRef.current) {
        orderRef.current = previous;
        setOrder(previous);
        setStatus({ kind: "failed" });
      } else {
        setStatus({ kind: "saved" });
      }
    }, FAKE_SAVE_MS);
  }, []);

  const reset = useCallback(() => {
    const initial = [...POC_ITEMS];
    orderRef.current = initial;
    setOrder(initial);
    setStatus({ kind: "reset" });
  }, []);

  const pressButton = useCallback((label: string, item: PocItem) => {
    setLastButton(`「${label}」が押されました（${item.name}。何も起きない見た目だけのボタン）`);
  }, []);

  return { order, getOrder, commit, reset, simulateFailure, setSimulateFailure, status, lastButton, pressButton };
}

/** `?handle=1` ならつまみ（取っ手のアイコンだけでつかむ）。無ければカード全体をつかむ */
export function usePocHandle(): boolean {
  const [params] = useSearchParams();
  return params.get("handle") === "1";
}

/** ドラッグ中に使う見た目の状態 */
export type PocCardState = "idle" | "dragging";

/** つまみのアイコン。dnd-kit だけはキーボードの対象にするので button にする（tag）。ほかは span */
export function PocHandle({ tag = "span", name, ...props }: { tag?: "span" | "button"; name: string } & ComponentProps<"button">) {
  const classes =
    "poc-handle -m-1 flex size-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-md border bg-secondary text-secondary-foreground select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:cursor-grabbing";
  const label = `${name} をつかんで並べ替え`;
  if (tag === "button") {
    return (
      <button type="button" aria-label={label} className={classes} {...props}>
        <GripVertical aria-hidden className="size-5" />
      </button>
    );
  }
  const { ref, ...spanProps } = props;
  return (
    <span
      role="img"
      aria-label={label}
      className={classes}
      ref={ref as React.Ref<HTMLSpanElement> | undefined}
      {...(spanProps as ComponentProps<"span">)}
    >
      <GripVertical aria-hidden className="size-5" />
    </span>
  );
}

/**
 * 旅程表の店のカードに近い見た目（店名の見出し、写真の場所の箱 180px、「詳細」「削除」の見た目だけのボタン）。
 * 3つの候補で同じ。つかむための属性（articleProps）とつまみ（handle）は、候補ごとに呼ぶ側が渡す。
 */
export function PocCard({
  item,
  state = "idle",
  grabWhole,
  articleProps,
  handle,
  noDragProps,
  onButton,
  indicator,
}: {
  item: PocItem;
  state?: PocCardState;
  /** カード全体をつかむモードか（カーソルと選択の抑止だけに使う） */
  grabWhole: boolean;
  articleProps?: ComponentProps<"article">;
  handle?: ReactNode;
  /** 「詳細」「削除」を押してもドラッグが始まらないようにする属性（候補ごと） */
  noDragProps?: ComponentProps<"button">;
  onButton: (label: string, item: PocItem) => void;
  /** 落とす位置の線など、カードの枠の外に重ねるもの */
  indicator?: ReactNode;
}) {
  const headingId = useId();
  const { className, ...rest } = articleProps ?? {};
  return (
    <article
      aria-labelledby={headingId}
      data-state={state}
      {...rest}
      className={
        "relative flex flex-col gap-3 rounded-xl border bg-card p-3 text-card-foreground shadow-sm transition-shadow " +
        (grabWhole ? "cursor-grab select-none [-webkit-touch-callout:none] " : "") +
        (state === "dragging" ? "border-dashed border-primary opacity-60 ring-2 ring-primary " : "") +
        (className ?? "")
      }
    >
      <div className="flex items-start gap-2">
        {handle}
        <h2 id={headingId} className="min-w-0 flex-1 text-lg leading-snug font-bold break-words">
          {item.name}
        </h2>
        <span className="shrink-0 rounded-full bg-secondary px-2.5 py-0.5 text-sm text-secondary-foreground tabular-nums">
          No. {item.no}
        </span>
      </div>
      <div className="flex h-[180px] items-center justify-center rounded-lg bg-muted text-muted-foreground">写真の場所</div>
      <div className="flex gap-2">
        <Button type="button" variant="outline" {...noDragProps} onClick={() => onButton("詳細", item)}>
          詳細
        </Button>
        <Button type="button" variant="destructive" {...noDragProps} onClick={() => onButton("削除", item)}>
          削除
        </Button>
      </div>
      {indicator}
    </article>
  );
}

/** 落とす位置の線（Pragmatic）。カードの上か下の境目に出す */
export function PocDropLine({ edge }: { edge: "top" | "bottom" }) {
  return (
    <div
      aria-hidden
      className={
        "pointer-events-none absolute inset-x-0 z-10 flex h-1 items-center rounded-full bg-primary " +
        (edge === "top" ? "-top-[10px]" : "-bottom-[10px]")
      }
    >
      <span className="-ml-1 size-3 rounded-full border-2 border-primary bg-background" />
    </div>
  );
}

/** 候補ごとの CSS（SortableJS が付けるクラスなど）。app.css には足さない */
export function PocStyles() {
  return (
    <style>{`
      .poc-sortable-ghost > article {
        border-style: dashed;
        border-color: var(--primary);
        opacity: 0.55;
        box-shadow: 0 0 0 2px var(--primary);
      }
      .poc-sortable-chosen > article {
        box-shadow: 0 10px 25px -5px var(--primary);
      }
      .poc-sortable-drag > article {
        box-shadow: 0 20px 40px -10px var(--foreground);
        outline: 2px solid var(--primary);
      }
    `}</style>
  );
}

function statusText(status: PocStatus): string {
  switch (status.kind) {
    case "saving":
      return "保存中…（300ms 待つだけ）";
    case "saved":
      return "保存しました（試作。実際には送っていない）";
    case "reset":
      return "元の順に戻しました";
    default:
      return "まだ並べ替えていません";
  }
}

/** 画面の上の方に出す、今の順と保存の結果。スクロールしても見えるよう、ヘッダーの下に貼り付ける */
function PocStatusPanel({ state }: { state: PocOrderState }) {
  const { status } = state;
  return (
    <section aria-label="今の順と保存の結果" className="sticky top-14 z-30 space-y-1.5 rounded-lg border bg-card p-2.5 text-sm text-card-foreground shadow-sm">
      <p className="tabular-nums" data-testid="poc-order">
        <span className="font-bold">今の順: </span>
        {state.order.map((item) => item.no).join(" ")}
      </p>
      <p aria-live="polite" data-testid="poc-status" className="min-h-5">
        {status.kind === "failed" ? "" : statusText(status)}
      </p>
      {status.kind === "failed" && (
        <Alert variant="destructive" data-testid="poc-failure">
          <AlertDescription>並べ替えを保存できませんでした（試作）。並べ替える前の順に戻しました。</AlertDescription>
        </Alert>
      )}
      {state.lastButton && <p className="text-xs text-muted-foreground">{state.lastButton}</p>}
    </section>
  );
}

const LIBRARIES = [
  { to: "/poc/dnd/dndkit", label: "dnd-kit" },
  { to: "/poc/dnd/sortable", label: "SortableJS" },
  { to: "/poc/dnd/pragmatic", label: "Pragmatic drag and drop" },
] as const;

/** 候補のページの枠。上に説明・つかみ方の切り替え・失敗の再現・元に戻す・今の順、下に説明の文 */
export function PocDndPage({
  title,
  notes,
  state,
  handle,
  children,
}: {
  title: string;
  notes: ReactNode;
  state: PocOrderState;
  handle: boolean;
  children: ReactNode;
}) {
  const { pathname } = useLocation();
  const failureId = useId();
  return (
    <main className="mx-auto max-w-2xl space-y-4 px-4 pt-6 pb-24">
      <PocStyles />
      <nav aria-label="試作の候補" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <Link to="/poc/dnd" className="text-primary underline underline-offset-4">
          試作の入口
        </Link>
        {LIBRARIES.map((library) => (
          <Link
            key={library.to}
            to={{ pathname: library.to, search: handle ? "?handle=1" : "" }}
            aria-current={library.to === pathname ? "page" : undefined}
            className={
              "underline-offset-4 " + (library.to === pathname ? "font-bold text-foreground" : "text-primary underline")
            }
          >
            {library.label}
          </Link>
        ))}
      </nav>
      <h1 className="text-2xl font-bold">{title}</h1>
      <div className="space-y-1 text-sm text-muted-foreground">{notes}</div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <span className="font-bold text-foreground">つかみ方:</span>
        <Link
          to={{ pathname, search: "" }}
          aria-current={!handle ? "page" : undefined}
          className={!handle ? "font-bold text-foreground" : "text-primary underline underline-offset-4"}
        >
          カード全体をつかむ（現行と同じ）
        </Link>
        <Link
          to={{ pathname, search: "?handle=1" }}
          aria-current={handle ? "page" : undefined}
          className={handle ? "font-bold text-foreground" : "text-primary underline underline-offset-4"}
        >
          つまみ（左上の取っ手だけ）
        </Link>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-2">
          <input
            id={failureId}
            type="checkbox"
            checked={state.simulateFailure}
            onChange={(event) => state.setSimulateFailure(event.target.checked)}
            className="size-5 accent-primary"
          />
          <Label htmlFor={failureId} className="text-sm">
            保存の失敗を再現
          </Label>
        </div>
        <Button type="button" variant="outline" onClick={state.reset}>
          元の順に戻す
        </Button>
      </div>
      <PocStatusPanel state={state} />
      <p className="text-sm text-muted-foreground">
        ここから下に、店のカードが13件並びます。ページ全体をスクロールしながら、カードを別の位置へ動かしてみてください（画面の端に近づけると自動でスクロールするかも見てください）。
      </p>
      {children}
      <p className="text-sm text-muted-foreground">
        ここまでがリストです。上のカードを下の方へ、下のカードを上の方へ動かして、スクロールしながらでも並べ替えられるかを確かめてください。
      </p>
    </main>
  );
}
