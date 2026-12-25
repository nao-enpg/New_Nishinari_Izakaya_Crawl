// ログインの画面の紹介のスライド（specs/009-design-refresh の FR-019、contracts/screens.md の 6、data-model.md の 3・4、research.md S-04、tasks.md T029）。
// - 5枚（お気に入り → 旅程表を作って並べる → 西成おぢに相談 → お店でチェックイン → マイページ）。状態は「今の枚数」だけで、ブラウザの保存に残さない
//   （4枚目のチェックインは F24。specs/024-izakaya-checkins の contracts/screens.md の 5、research.md R-12。2026-12-25 Nao「ログイン画面のチュートリアルにもチェックイン機能を1枚追加したい」）
//   （3枚目は F9 では「公開して X で共有」だった。Issue #74〈#53 の1件。2026-12-20 Nao〉でおぢの紹介に替えた。旅程表の「Xに投稿」の機能は残る）
// - 読み上げ: 全体は <section>（名前 login_intro.label を持つので role は region）に aria-roledescription（login_intro.carousel）。
//   各枚は role="group"・aria-roledescription（login_intro.slide）・aria-label（login_intro.slide_n。「1 / 5」など）。
//   横の並び（スクロールする欄）は tabindex="0" と名前（login_intro.track。section の名前と別の言葉。T039 のレビュー）を持ち、
//   フォーカスがあるときの左右の矢印のキーはブラウザのスクロールで動く（自前のキーの処理は足さない。scroll-snap で1枚ずつ止まる）。
//   並びも role="group"（T039 の後の直し）。aria-roledescription は付けないので、e2e/login-intro.spec.ts の枚の数え方
//   （[role="group"][aria-roledescription]）には入らない
// - 今の枚数は、スクロールの位置から IntersectionObserver で決める（前後のボタンの aria-disabled と、飾りの点に使う）。勝手には送らない
// - 前後のボタンは、押した時点のスクロールの位置にいちばん近い枚から1枚動かす。滑らかに動くかは CSS の scroll-behavior に任せる
//   （動きを減らす設定では滑らかにしない。motion-safe と app/app.css の prefers-reduced-motion）
// - JavaScript が無いとき（@media (scripting: none)。app/app.css の .login-intro-*）: 5枚を縦に積み、前後のボタンと点は出さない。
//   JavaScript があるときは最初から横の並びで描く（動き出した後に縦から横へ切り替えない）
// - 絵はアプリの画面を簡単にした SVG（aria-hidden。読み上げは各枚の見出しと説明）。文字は辞書から（英語の画面では英語）。
//   店名と旅程表の名前は架空のもの（login_intro.illustration.*）。色は docs/design.md の 1 の変数（class で付ける。インラインの style は使わない）
//   おぢの枚だけ、おぢのボタンとシートと同じ /images/oji.png を SVG の <image> で置く（画像のファイルは足さない。CSP の img-src 'self' の中）
import { ChevronLeft, ChevronRight, GripVertical, Heart, MapPinCheck, Route, UserRound } from "lucide-react";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { useLocale, useT, type Messages } from "~/i18n";
import { fillMessage } from "~/i18n/fill";
import { formatVisitDay } from "~/lib/checkins/rules";
import { cn } from "~/lib/utils";

/** 紹介の1枚（data-model.md の 4。文言は辞書の道筋を省略せずに書く〈test/i18n.test.ts が使われているキーを文字で探すため〉） */
interface IntroSlide {
  id: "favorites" | "plans" | "oji" | "checkin" | "mypage";
  title: (t: Messages) => string;
  body: (t: Messages) => string;
  illustration: (t: Messages) => ReactNode;
}

const ICON_STROKE = 1.75;

// ---- 絵（アプリの画面を簡単にしたもの。viewBox は 280×150） -----------------------------------------------------

/** 絵の外枠（飾り。読み上げない） */
function Illustration({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 280 150" aria-hidden="true" focusable="false" className="block h-auto w-full [@media(max-height:600px)]:mx-auto [@media(max-height:600px)]:h-20 [@media(max-height:600px)]:w-auto [@media(max-height:600px)]:max-w-full" fontSize={12}>
      <rect x="0.5" y="0.5" width="279" height="149" rx="16" className="fill-background stroke-border" />
      {children}
    </svg>
  );
}

/** 店のカード（写真の場所・店名・ハート）。favorite はハートが入っているか */
function ShopRow({ y, name, favorite }: { y: number; name: string; favorite: boolean }) {
  return (
    <g>
      <rect x="14" y={y} width="252" height="56" rx="12" className="fill-card stroke-border" />
      <rect x="24" y={y + 10} width="52" height="36" rx="8" className="fill-input-surface" />
      <text x="88" y={y + 26} className="fill-foreground">
        {name}
      </text>
      <rect x="88" y={y + 34} width="40" height="10" rx="5" className="fill-secondary" />
      <rect x="134" y={y + 34} width="30" height="10" rx="5" className="fill-secondary" />
      <Heart
        x={234}
        y={y + 17}
        width={22}
        height={22}
        strokeWidth={ICON_STROKE}
        aria-hidden="true"
        className={favorite ? "fill-accent-neon text-accent-neon" : "text-muted-foreground"}
      />
    </g>
  );
}

function FavoritesIllustration({ t }: { t: Messages }) {
  return (
    <Illustration>
      <ShopRow y={14} name={t.login_intro.illustration.shop_1} favorite />
      <ShopRow y={80} name={t.login_intro.illustration.shop_2} favorite={false} />
    </Illustration>
  );
}

function PlansIllustration({ t }: { t: Messages }) {
  const shops = [t.login_intro.illustration.shop_1, t.login_intro.illustration.shop_2, t.login_intro.illustration.shop_3];
  return (
    <Illustration>
      <Route x={14} y={10} width={18} height={18} strokeWidth={ICON_STROKE} aria-hidden="true" className="text-primary" />
      <text x="38" y="24" className="fill-foreground">
        {t.login_intro.illustration.plan_name}
      </text>
      {shops.map((shop, index) => {
        const y = 36 + index * 36;
        return (
          <g key={shop}>
            <rect x="14" y={y} width="252" height="30" rx="10" className={index === 1 ? "fill-card stroke-primary" : "fill-card stroke-border"} />
            <circle cx="32" cy={y + 15} r="9" className="fill-secondary" />
            <text x="32" y={y + 19} textAnchor="middle" fontSize={11} className="fill-secondary-foreground">
              {index + 1}
            </text>
            <text x="50" y={y + 19} className="fill-foreground">
              {shop}
            </text>
            <GripVertical x={240} y={y + 6} width={18} height={18} strokeWidth={ICON_STROKE} aria-hidden="true" className="text-muted-foreground" />
          </g>
        );
      })}
    </Illustration>
  );
}

/** おぢの画像（public/images/oji.png）の幅と高さ（oji-button.tsx・oji-sheet.tsx の <img> と同じ比） */
const OJI_IMAGE = { src: "/images/oji.png", width: 58, height: 124 } as const;

/**
 * 西成おぢに相談（F10・F11 のシートを簡単にしたもの）。上におぢの絵とシートの見出し、おぢの吹き出し（文は Gemini が作るので棒で表す）、
 * 「おぢのおすすめ」の見出しと、すすめられた店のカード（架空の店名）。文字は辞書から（oji.sheet.title・oji.sheet.recommended_heading）
 */
function OjiIllustration({ t }: { t: Messages }) {
  const ojiHeight = 30;
  const ojiWidth = (ojiHeight * OJI_IMAGE.width) / OJI_IMAGE.height;
  return (
    <Illustration>
      <image href={OJI_IMAGE.src} x={14} y={6} width={ojiWidth} height={ojiHeight} preserveAspectRatio="xMidYMid meet" />
      <text x={22 + ojiWidth} y="26" className="fill-foreground">
        {t.oji.sheet.title}
      </text>
      <rect x="14" y="42" width="220" height="30" rx="15" className="fill-background stroke-border" />
      <rect x="28" y="53" width="150" height="8" rx="4" className="fill-input-surface" />
      <text x="14" y="92" fontSize={11} className="fill-muted-foreground">
        {t.oji.sheet.recommended_heading}
      </text>
      <rect x="14" y="100" width="252" height="38" rx="10" className="fill-card stroke-primary" />
      <rect x="24" y="107" width="36" height="24" rx="6" className="fill-input-surface" />
      <text x="70" y="123" className="fill-foreground">
        {t.login_intro.illustration.shop_1}
      </text>
    </Illustration>
  );
}

/** 絵のための決まった回数と日付（4枚目。数と日付は飾りで、本人の値ではない。年は出さないので何年でもよい） */
const CHECKIN_SAMPLE = { count: 3, day: "2026-12-24" } as const;

/**
 * お店でチェックイン（F24。詳細を簡単にしたもの。research.md R-12）: 架空の店名・タグの札2つ・横長のシアンのボタン（アイコンと「チェックイン」）・
 * その下に弱い色で「来店 3回・最終来店 12月24日」（辞書の文で、数と日付は絵のための決まった値）
 */
function CheckinIllustration({ t }: { t: Messages }) {
  const date = formatVisitDay(CHECKIN_SAMPLE.day, useLocale());
  return (
    <Illustration>
      <text x="14" y="28" className="fill-foreground">
        {t.login_intro.illustration.shop_1}
      </text>
      <rect x="14" y="38" width="48" height="14" rx="7" className="fill-secondary" />
      <rect x="68" y="38" width="38" height="14" rx="7" className="fill-secondary" />
      <rect x="14" y="64" width="252" height="34" rx="17" className="fill-primary" />
      <MapPinCheck x={104} y={72} width={18} height={18} strokeWidth={ICON_STROKE} aria-hidden="true" className="text-primary-foreground" />
      <text x="128" y="86" className="fill-primary-foreground">
        {t.izakaya_checkins.button}
      </text>
      <text x="14" y="120" fontSize={11} className="fill-muted-foreground">
        {fillMessage(t.izakaya_checkins.visits_detail, { n: CHECKIN_SAMPLE.count, date })}
      </text>
    </Illustration>
  );
}

/**
 * マイページ（Issue #69 の後の形。見出し「お気に入り居酒屋」と、写真の場所と店名だけのカード。ハートと旅程表の節は無い）。
 * 4枚目の絵は Issue #69 でマイページから旅程表を外したのに合わせて、旅程表の欄を外した（Issue #74 の続き。2026-12-20 Nao）
 */
function MypageIllustration({ t }: { t: Messages }) {
  const shops = [t.login_intro.illustration.shop_1, t.login_intro.illustration.shop_2];
  return (
    <Illustration>
      <UserRound x={14} y={10} width={18} height={18} strokeWidth={ICON_STROKE} aria-hidden="true" className="text-primary" />
      <text x="38" y="24" className="fill-foreground">
        {t.header.mypage}
      </text>
      <text x="14" y="50" fontSize={11} className="fill-muted-foreground">
        {t.profiles.show.favorite_izakaya}
      </text>
      {shops.map((shop, index) => {
        const y = 56 + index * 44;
        return (
          <g key={shop}>
            <rect x="14" y={y} width="252" height="38" rx="10" className="fill-card stroke-border" />
            <rect x="22" y={y + 7} width="36" height="24" rx="6" className="fill-input-surface" />
            <text x="68" y={y + 23} className="fill-foreground">
              {shop}
            </text>
          </g>
        );
      })}
    </Illustration>
  );
}

/** 5枚。この順（data-model.md の 4。4枚目のチェックインは F24） */
/**
 * 日本語の題を文節で折るための区切り（2026-12-24。320px の幅で「お気に入り / に」と1文字だけ次の行に落ちたため）。
 * 題は [word-break:keep-all] で文字の途中では折らず、区切りの <wbr> でだけ折る。読み上げの名前は変わらない（<wbr> は文字を足さない）。
 * 辞書の題（login_intro.*.title）と区切りをつないだ文字が一致しないとき（辞書を変えたとき）は、区切りを使わず今までどおり描く
 * （text-wrap: balance は日本語では語の途中で切れることがあるので使わない。Safari は word-break: auto-phrase に未対応）
 */
const JA_TITLE_PHRASES: Record<IntroSlide["id"], readonly string[]> = {
  favorites: ["気になる店を", "お気に入りに"],
  plans: ["呑み歩きの", "旅程表を", "作って並べる"],
  oji: ["西成おぢに", "相談"],
  checkin: ["お店で", "チェックイン"],
  mypage: ["マイページで", "まとめて見る"],
};

/** 題を描く。日本語で区切りが辞書の題と一致するときだけ、文節の <wbr> と keep-all で折る */
function SlideTitle({ id, title }: { id: IntroSlide["id"]; title: string }) {
  const phrases = JA_TITLE_PHRASES[id];
  if (phrases.join("") !== title) return <h2 className="text-xl leading-tight">{title}</h2>;
  return (
    <h2 className="text-xl leading-tight [word-break:keep-all]">
      {phrases.map((phrase, index) => (
        <Fragment key={phrase}>
          {index > 0 && <wbr />}
          {phrase}
        </Fragment>
      ))}
    </h2>
  );
}

const SLIDES: readonly IntroSlide[] = [
  {
    id: "favorites",
    title: (t) => t.login_intro.favorites.title,
    body: (t) => t.login_intro.favorites.body,
    illustration: (t) => <FavoritesIllustration t={t} />,
  },
  {
    id: "plans",
    title: (t) => t.login_intro.plans.title,
    body: (t) => t.login_intro.plans.body,
    illustration: (t) => <PlansIllustration t={t} />,
  },
  {
    id: "oji",
    title: (t) => t.login_intro.oji.title,
    body: (t) => t.login_intro.oji.body,
    illustration: (t) => <OjiIllustration t={t} />,
  },
  {
    id: "checkin",
    title: (t) => t.login_intro.checkin.title,
    body: (t) => t.login_intro.checkin.body,
    illustration: (t) => <CheckinIllustration t={t} />,
  },
  {
    id: "mypage",
    title: (t) => t.login_intro.mypage.title,
    body: (t) => t.login_intro.mypage.body,
    illustration: (t) => <MypageIllustration t={t} />,
  },
];

// ---- 部品 ---------------------------------------------------------------------------------------------------

/** 横の並びのスクロールの位置に、いちばん近い枚の番号（0 から） */
function nearestIndex(track: HTMLElement, items: readonly HTMLElement[]): number {
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  items.forEach((item, index) => {
    const distance = Math.abs(item.offsetLeft - track.scrollLeft);
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  });
  return best;
}

export function LoginIntro() {
  const t = useT();
  const total = SLIDES.length;
  const [current, setCurrent] = useState(0);
  const trackRef = useRef<HTMLDivElement>(null);
  const slideRefs = useRef<(HTMLDivElement | null)[]>([]);

  // 今の枚数: 横の並びの中で、いちばん広く見えている枚（IntersectionObserver。並びを根にする）
  useEffect(() => {
    const track = trackRef.current;
    const items = slideRefs.current.filter((item): item is HTMLDivElement => item !== null);
    if (track === null || items.length === 0 || typeof IntersectionObserver === "undefined") return;
    const ratios = new Map<Element, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) ratios.set(entry.target, entry.intersectionRatio);
        let best = 0;
        let bestRatio = -1;
        items.forEach((item, index) => {
          const ratio = ratios.get(item) ?? 0;
          if (ratio > bestRatio) {
            best = index;
            bestRatio = ratio;
          }
        });
        setCurrent(best);
      },
      { root: track, threshold: [0, 0.25, 0.5, 0.75, 1] },
    );
    for (const item of items) observer.observe(item);
    return () => observer.disconnect();
  }, []);

  /** 押した時点の位置から delta 枚動かす（端より先へは動かさない） */
  function move(delta: -1 | 1): void {
    const track = trackRef.current;
    const items = slideRefs.current.filter((item): item is HTMLDivElement => item !== null);
    if (track === null || items.length === 0) return;
    const from = nearestIndex(track, items);
    const to = Math.min(Math.max(from + delta, 0), items.length - 1);
    if (to === from) return;
    // behavior は指定しない（CSS の scroll-behavior に任せる。動きを減らす設定では滑らかにしない）
    track.scrollTo({ left: items[to]!.offsetLeft });
  }

  const atStart = current === 0;
  const atEnd = current === total - 1;

  return (
    <section aria-roledescription={t.login_intro.carousel} aria-label={t.login_intro.label} className="space-y-3 text-left">
      <div
        ref={trackRef}
        role="group"
        tabIndex={0}
        aria-label={t.login_intro.track}
        className="login-intro-track relative gap-3 rounded-[20px] motion-safe:scroll-smooth"
      >
        {SLIDES.map((slide, index) => (
          <div
            key={slide.id}
            ref={(element) => {
              slideRefs.current[index] = element;
            }}
            role="group"
            aria-roledescription={t.login_intro.slide}
            aria-label={fillMessage(t.login_intro.slide_n, { n: index + 1, total })}
            className="flex flex-col gap-3 rounded-[20px] border bg-card p-4 text-card-foreground"
          >
            {slide.illustration(t)}
            <SlideTitle id={slide.id} title={slide.title(t)} />
            <p className="text-sm leading-relaxed text-muted-foreground">{slide.body(t)}</p>
          </div>
        ))}
      </div>
      {/* 前後のボタンは 44×44px のまま。狭い幅（拡大 200% のスマホ。CSS の幅 195px）では、点の欄が縮んで折り返し、次へのボタンが枠の外へ出ない（tasks.md T048） */}
      <div className="login-intro-controls items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={t.login_intro.prev}
          aria-disabled={atStart ? "true" : undefined}
          className="aria-disabled:opacity-50"
          onClick={() => move(-1)}
        >
          <ChevronLeft aria-hidden="true" strokeWidth={ICON_STROKE} className="size-5" />
        </Button>
        {/* 今の枚数の点（飾り。読み上げは各枚のラベル） */}
        <div aria-hidden="true" className="flex min-w-0 flex-wrap items-center justify-center gap-2">
          {SLIDES.map((slide, index) => (
            <span key={slide.id} className={cn("size-2 rounded-full", index === current ? "bg-primary" : "bg-input")} />
          ))}
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={t.login_intro.next}
          aria-disabled={atEnd ? "true" : undefined}
          className="aria-disabled:opacity-50"
          onClick={() => move(1)}
        >
          <ChevronRight aria-hidden="true" strokeWidth={ICON_STROKE} className="size-5" />
        </Button>
      </div>
    </section>
  );
}
