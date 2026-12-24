// トップ（`/`。FR-014、docs/legacy/screens.md S01、docs/legacy/source/static_pages/top.html.erb）。
// - 見出し「Welcome to DEEP OSAKA」は、どちらの言語でも英語（Q-007）。日本語の画面では、その部分の言語を英語と示す
// - フッターは無い（F9 から。2026-12-15 Nao が関門2で決めた。FR-021、C-031。スマホで見える範囲を広く取るため）。
//   お問い合わせ・利用規約・プライバシーポリシーへのリンクは、ログインの画面とマイページの一番下（app/components/legal-links.tsx）
// - F9（specs/009-design-refresh の contracts/screens.md の 3、research.md R-05、docs/design.md の 2・3・5・9、FR-010、tasks.md T023）:
//   - 上に今のネオンの写真（public/images/top-*。CSS の背景 .bg-photo-top）を、パソコンで画面の高さの 70% に出し、下側を地の色へぼかす（スマホは C-046 で 40%。下の Home を参照）。
//     写真は飾りなので読み上げない。CSS の背景なので、写真が届く前に文字とカードが出る（F1 の SC-006・R-18）。写真が届く前と届かないときは暗い地
//   - 写真の下側（ぼかした地の上）に、見出し（見出しの書体。弱い光の text-shadow）と説明（何ができるかを言う文。C-046）。写真の上に absolute で乗せず、通常の流れで
//     負のマージンで重ねる（文字が伸びたら写真の下へ伸びる。文字の後ろは、ぼかしの濃い所か地の色。T039 のレビュー）
//   - その下に入口のカード2枚（写真・名前・説明。説明の地はスマホとパソコンで違う。下の TopCard）。写真は今までのビール（呑みに行く）と乾杯（呑み計画を立てる）
//     （2026-12-15 Nao が関門2で「今まで使っていた画像をそのまま継続利用」と決めた。tasks.md T049）。F9 ではスマホは縦に2枚、パソコンは横に2枚（スマホも横は C-046）。
//     リンクの名前（aria-label。カードの見出しと同じ文言。D-007）と説明の読み上げ（aria-describedby）は今のまま。
//     フォーカスの輪は base の層の2色の輪（シアンの 2px の輪と、地の色に固めた 2px の隙間。research.md R-07、docs/design.md の 5）
// - スマホの幅（768px 未満）は、写真を画面の高さの 40%（20rem より低くしない）にし、入口の2枚を横に並べて、2枚とも最初の画面に入れる
//   （差分台帳 C-046。2026-12-24 Nao が UI 改善案の3を「スマホ表示のみで、パソコンは今のまま」で採用）。パソコンの幅（768px 以上）の高さ・並び・大きさは今のまま。
//   説明と入口のカードの説明の文言は、全部の幅で「何ができるか」を言う文にした（辞書の static_pages.top.*）
import { useId } from "react";

import { InstallGuideCard } from "~/components/install-guide-card";
import { LocaleLink } from "~/components/locale-link";
import { useLocale, useT } from "~/i18n";

export default function Home() {
  const t = useT();
  const locale = useLocale();
  return (
    // 画面の高さいっぱい（ヘッダーとスマホの下のナビとおぢのボタンの分を引く）。下のナビとボタンの分の空きは <body> の下の余白（root.tsx）が持つ
    <main className="flex min-h-[calc(100svh-3.5rem-var(--nav-offset)-var(--oji-button-space,0px))] flex-col">
      <div aria-hidden="true" className="relative">
        {/*
          今のネオンの写真（飾り）。届く前と届かないときは暗い地。
          - スマホの幅（C-046）: 画面の高さの 40%。ただし背の低い画面（iPhone SE の Safari の見える高さ 約550px など）でも入口の2枚が下のナビより上に入るように、
            「画面の高さ − 24.5rem」（ヘッダー・ナビ・見出しと説明・入口の分）を超えない。10rem より低くしない
          - パソコンの幅: 今のまま画面の高さの 70%、20rem より低くしない
        */}
        <div className="bg-photo-top h-[max(10rem,min(40svh,calc(100svh-24.5rem)))] bg-background bg-cover bg-center md:h-[70svh] md:min-h-80" />
        {/*
          写真の下側を地の色へぼかす（光で読みやすさを足さない）。
          - スマホの幅: 写真の全部の高さに敷き、下の 60%（40% から下。10rem の 60% = 6rem 以上）は地の色の 85% 以上の濃さ。見出しと説明は、この濃い所（-mt-24 = 6rem）に重ねる
          - パソコンの幅: 今のまま写真の 2/3（20rem より低くしない）。下の 45%（55% から下。20rem の 45% = 9rem 以上）が 85% 以上の濃さで、見出しと説明は -mt-36 = 9rem で重ねる
        */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-full bg-linear-to-b from-transparent via-background/85 via-40% to-background md:h-2/3 md:min-h-80 md:via-55%" />
      </div>
      {/*
        見出しと説明（T039 のレビュー）: 写真の上に absolute で乗せず、通常の流れで写真の下側に負のマージンで重ねる。
        背の低い画面・横向き・200% の拡大で文字が伸びたときは、写真の下（地の色の上）へ伸びる（上の写真へは伸びない）。
        文字の後ろは、ぼかしの濃い所（地の色の 85% 以上）か地の色
      */}
      <div className="relative mx-auto -mt-24 flex w-full max-w-4xl flex-col items-center gap-3 px-4 text-center md:-mt-36 md:gap-4">
        <h1
          lang={locale === "ja" ? "en" : undefined}
          className="text-[2rem] leading-tight text-foreground [text-shadow:var(--glow-soft)] md:text-[2.75rem]"
        >
          {t.static_pages.top.welcome}
        </h1>
        {/* 説明の \n は改行にする（white-space: pre-line。日本語は「はしご酒の順番を決められます。」の前で2行。C-044 の形） */}
        <p className="max-w-2xl text-base leading-relaxed whitespace-pre-line text-foreground md:text-lg">{t.static_pages.top.description}</p>
      </div>
      {/* 入口の2枚は、どの幅でも横に2枚（スマホも横に並べる。C-046） */}
      <div className="mx-auto grid w-full max-w-3xl grid-cols-2 gap-3 px-4 pt-4 pb-10 md:pt-8">
        <TopCard
          to="/izakayas"
          photoClassName="bg-photo-beer"
          title={t.static_pages.top.izakaya}
          description={t.static_pages.top.izakaya_description}
        />
        <TopCard
          to="/plans"
          photoClassName="bg-photo-cheers"
          title={t.static_pages.top.plan}
          description={t.static_pages.top.plan_description}
        />
      </div>
      {/* ホーム画面に追加（F21。specs/021-pwa-install の FR-006）。入口のカードのすぐ下（カードの間と同じ 12px）。出さないときは包みごと消す */}
      <div className="mx-auto -mt-7 w-full max-w-3xl px-4 pb-10 empty:hidden">
        <InstallGuideCard />
      </div>
    </main>
  );
}

/**
 * 入口のカード（写真・名前・説明）。リンクの名前（aria-label）はカードの見出しと同じ文言（現行の aria-label の直書きを訳語に。D-007）、
 * 説明は aria-describedby で読み上げる。
 * - 写真は CSS の背景（app/app.css の .bg-photo-beer・.bg-photo-cheers）。写真が届く前に文字が出て、届く前と届かないときは --card の暗い地
 * - 名前（見出しの書体）と説明は --photo-foreground で、写真が白でも黒でも読める地の上に載せる
 *   - スマホの幅（横に2枚。C-046、UI 改善案の3）: 角丸の箱を置かず、カードの写真の下側を地の色へぼかし（35% から下は地の色の 80% 以上）、その上に置く。
 *     余白と文字を少し小さくする（文字は 13px より小さくしない。docs/design.md の 3）。最小の高さは 160px
 *   - パソコンの幅: 今のまま、写真の下側の半透明の暗い地（--photo-scrim。角 12px）の箱の上（比は test/node/contrast.test.ts の「写真の上の文字」）。最小の高さは 224px
 * - 角 20px と --border の線（docs/design.md の 4・5）。光と影は付けない（2）。指したときは線をシアンにし、動きを減らす設定でなければ少し上へ動かす
 * - フォーカスの輪は base の層の :focus-visible のまま（輪の隙間を地の色に固めるので、写真の明るさに左右されない）。transition は transform だけにし、輪を動かさない
 */
function TopCard(props: { to: string; photoClassName: string; title: string; description: string }) {
  const descriptionId = useId();
  return (
    <LocaleLink
      to={props.to}
      aria-label={props.title}
      aria-describedby={descriptionId}
      // 写真のクラス（bg-photo-*）は cn に通さず、そのままつなぐ。cn（tailwind-merge と同じ合わせ方）は bg-photo-* を地の色のクラスと
      // みなし、後ろの bg-card とぶつかるとして写真のほうを落とす（写真が出なくなる。e2e/top.spec.ts）。bg-card は写真が届く前と届かないときの地
      className={`${props.photoClassName} relative flex min-h-40 flex-col justify-end overflow-hidden rounded-[20px] border bg-card bg-cover bg-center p-3 text-photo-foreground hover:border-primary motion-safe:transition-transform motion-safe:hover:-translate-y-0.5 md:min-h-56 md:p-4`}
    >
      {/* スマホの幅だけ: 写真の下側を地の色へぼかす（飾り。読み上げない）。パソコンの幅は下の箱の地 */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-linear-to-b from-transparent via-background/80 via-35% to-background/95 md:hidden" />
      <div className="relative md:rounded-lg md:bg-photo-scrim md:p-4">
        <h2 className="text-base leading-snug md:text-xl">{props.title}</h2>
        <p id={descriptionId} className="mt-1 text-[13px] leading-normal md:text-base">
          {props.description}
        </p>
      </div>
    </LocaleLink>
  );
}
