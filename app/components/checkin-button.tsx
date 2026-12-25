// チェックインのボタン（F24。specs/024-izakaya-checkins の contracts/screens.md の 2・3・6、research.md R-01・R-02・R-06・R-10・R-11、
// data-model.md の 7、S-01 の A、tasks.md T017）。居酒屋の詳細の、タグの下・丸いボタンの列の上（S-03 の A）に置く。
// - ログインしていない: ボタンの見た目のリンク（ログインの画面。戻り先は今の詳細。動き出す前も動く）
// - ログイン中: 動き出す前・座標の無い店は押せない button（座標の無い店はすぐ下に添え書き。aria-describedby で結ぶ）。
//   今日済み（S-01 の A）は「今日はチェックイン済み」で押せない
// - 押したとき: 現在地を1回だけ取る（CHECKIN_POSITION_OPTIONS。置き場に入れない〈store: false〉。2026-12-25 Nao の判断で、近い10件・地図・おぢには使わない）
//   → 店の座標までの距離 → 100m 以内なら店の番号だけを送る（座標は送らない。FR-004）。位置情報の失敗と遠いときは、送らずに帯で知らせる
// - 取った現在地は、判定の後に持ち続けない（この部品の状態にも入れない）
// - 確かめている・送っている間は aria-busy と aria-disabled（disabled にしない。押した後もフォーカスをボタンに残す。続けて押しても1回）
// - 応答の作った・済みで回数の文と済みの形を替え、帯を出す。断られた・失敗は帯だけ（ボタンは押せる形に戻る）。投げる道を作らない
// - 回数の文: 1回以上のときだけ「来店 n回・最終来店 M月D日」（英語は1回のときだけ単数）
import { CircleCheck, MapPinCheck } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useFetcher, useLocation } from "react-router";

import { actionNoticeLoginHref } from "~/components/action-notice-bar";
import { useHydrated } from "~/components/locale-link";
import { Button, buttonVariants } from "~/components/ui/button";
import { useLocale, useT, withLocale } from "~/i18n";
import { fillMessage } from "~/i18n/fill";
import { useActionNotice } from "~/lib/auth/client-flash";
import { CHECKIN_POSITION_OPTIONS, checkinResponseEffect, decideCheckin, formatVisitDay } from "~/lib/checkins/rules";
import { requestCurrentPosition } from "~/lib/current-position";
import { cn } from "~/lib/utils";

/** 詳細の loader の checkin（data-model.md の 4.1）。ログインしていなければ null */
export type CheckinButtonProps = {
  izakayaId: number;
  checkin: {
    location: { lat: number; lng: number } | null;
    visits: { count: number; lastDay: string | null; today: boolean };
  } | null;
};

type Visits = { count: number; lastDay: string | null; today: boolean };

const BUTTON_CLASS = "h-12 w-full gap-2 text-base";

export function CheckinButton({ izakayaId, checkin }: CheckinButtonProps) {
  const t = useT();
  const locale = useLocale();
  const hydrated = useHydrated();
  const { pathname, search } = useLocation();
  const noteId = useId();

  if (checkin === null) {
    // ログインしていない: ログインの画面へ（ログインの後は同じ詳細へ戻る。FR-002）
    return (
      <a href={actionNoticeLoginHref(locale, pathname, search)} className={cn(buttonVariants({ variant: "default" }), BUTTON_CLASS)}>
        <MapPinCheck aria-hidden="true" className="size-5" />
        {t.izakaya_checkins.button}
      </a>
    );
  }

  return <LoggedInCheckinButton izakayaId={izakayaId} location={checkin.location} initialVisits={checkin.visits} hydrated={hydrated} noteId={noteId} />;
}

function LoggedInCheckinButton({
  izakayaId,
  location,
  initialVisits,
  hydrated,
  noteId,
}: {
  izakayaId: number;
  location: { lat: number; lng: number } | null;
  initialVisits: Visits;
  hydrated: boolean;
  noteId: string;
}) {
  const t = useT();
  const locale = useLocale();
  const fetcher = useFetcher<unknown>();
  const { show, clear } = useActionNotice();
  const [visits, setVisits] = useState<Visits>(initialVisits);
  // loader の値が替わったとき（読み直した・ほかの店へ移った）は、その値に合わせ直す
  useEffect(() => setVisits(initialVisits), [initialVisits]);
  /** 現在地を確かめている間（送る前） */
  const [locating, setLocating] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // 応答は、送信ごとに1回だけ扱う（idle に戻ったときに見る。結果のオブジェクトは送信ごとに替わる）
  const handled = useRef<unknown>(null);
  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data || handled.current === fetcher.data) return;
    handled.current = fetcher.data;
    // 作った・済みは回数を替えて済みの形に。断られた・失敗は帯だけ（ボタンは押せる形のまま）
    const effect = checkinResponseEffect(fetcher.data);
    if (effect.visits !== null) setVisits(effect.visits);
    if (effect.notice !== null) show(effect.notice);
  }, [fetcher.state, fetcher.data, show]);

  const busy = locating || fetcher.state !== "idle";
  const done = visits.today;

  async function onPress() {
    if (busy || done || location === null) return;
    clear();
    setLocating(true);
    try {
      // 現在地は判定にだけ使い、すぐ捨てる（この部品の状態に入れない）
      const decision = decideCheckin(await requestCurrentPosition(CHECKIN_POSITION_OPTIONS, { store: false }), location, {
        distance_m: t.izakaya_checkins.distance_m,
        distance_km: t.izakaya_checkins.distance_km,
      });
      if (!mounted.current) return;
      if (decision.kind === "notice") {
        show(decision.notice);
        return;
      }
      void fetcher.submit({ izakaya_id: String(izakayaId), inline: "1" }, { method: "post", action: withLocale("/izakaya_checkins", locale) });
    } finally {
      if (mounted.current) setLocating(false);
    }
  }

  const visitsText =
    visits.count > 0 && visits.lastDay !== null
      ? fillMessage(visits.count === 1 ? t.izakaya_checkins.visits_detail_one : t.izakaya_checkins.visits_detail, {
          n: visits.count,
          date: formatVisitDay(visits.lastDay, locale),
        })
      : null;

  let button;
  if (done) {
    // 今日済み（S-01 の A）: 副の塗りとチェックのアイコン。aria-disabled にして、押した後もフォーカスを残す
    button = (
      <Button type="button" variant="secondary" aria-disabled="true" className={cn(BUTTON_CLASS, "aria-disabled:pointer-events-none")}>
        <CircleCheck aria-hidden="true" className="size-5" />
        {t.izakaya_checkins.done_today}
      </Button>
    );
  } else if (!hydrated || location === null) {
    // 動き出す前（JavaScript が無いと押せない。FR-008）・座標の無い店（FR-013）
    button = (
      <Button type="button" disabled aria-describedby={location === null ? noteId : undefined} className={BUTTON_CLASS}>
        <MapPinCheck aria-hidden="true" className="size-5" />
        {t.izakaya_checkins.button}
      </Button>
    );
  } else {
    button = (
      <Button
        type="button"
        aria-busy={busy ? "true" : undefined}
        aria-disabled={busy ? "true" : undefined}
        className={cn(BUTTON_CLASS, "aria-disabled:pointer-events-none aria-disabled:opacity-50")}
        onClick={() => void onPress()}
      >
        <MapPinCheck aria-hidden="true" className="size-5" />
        {busy ? t.izakaya_checkins.checking : t.izakaya_checkins.button}
      </Button>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      {button}
      {location === null && !done ? (
        <p id={noteId} className="text-sm text-muted-foreground">
          {t.izakaya_checkins.no_location}
        </p>
      ) : null}
      {visitsText !== null ? <p className="text-sm text-muted-foreground">{visitsText}</p> : null}
    </div>
  );
}
