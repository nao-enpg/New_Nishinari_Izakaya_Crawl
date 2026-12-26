// 写真の部品（specs/004-izakaya の research.md R-06・S-03・S-04・R-18、contracts/google.md の「写真の部品」、contracts/screens.md の「共通」、FR-008・FR-027）。
// Google の Places UI Kit（pre-GA）の部品を、枠が画面に入ったときだけ作って入れる。部品の種類と子の要素は、組の名前（variant）で決まる。
// - detail（居酒屋の詳細。F6 の S-02）: 詳しい版（gmp-place-details）。写真・曜日ごとの営業時間・帰属（app/lib/google/place-elements.ts の組から作る）。
// - card（それ以外の画面）: Place Details Compact。写真・営業中かどうか・帰属（同じ組から作る。評価・種類・価格帯は出さない）。
// - 課金は要素を作るごとに1件。一覧を開いたときに全店で作ると無料枠を超えるので、画面に入る前には作らない（費用の要。憲法 IV）。
// - 設定（maps）が無いときは、サーバーの描画から代替の画像。あるときは、サーバーの描画では最小 180px の空の枠だけ
//   （読み込んだ後に高さがあまり変わらないように）。
// - 読み込みの失敗（reject）と要素の gmp-error は、代替の画像に替える（部品は pre-GA。表示できなくてもページは動く）。
// - placeId が null（載せていない店。F5 の旅程表の詳細）のときは、設定があっても部品の枠を作らず、代替の画像を出す（リンクにもしない。data-place-id も出さない）。
// - 要素は1回だけ作る。親の描き直しでは作り直さず、外れるとき（unmount）は observer を外す。
// - 作った要素はタブのメモリ（app/lib/google/place-element-cache.ts）に持ち、同じ店・同じ組の枠がまた描かれたとき（一覧から詳細へ移って「戻る」、
//   近い10件やタグの切り替えで戻ったとき）は、今どこにも付いていなければ、新しく作らずにそれを付け直す。付け直しは画面に入るのを待たない
//   （作らないので課金されない）。gmp-error が出た要素と、中が押された要素（Google の小窓を開いたまま外れると壊れる）は持たない（Places UI Kit の回数を減らす案 E。2026-12-26 Nao）。
// - 写真・住所・営業時間・URL は、D1 にもブラウザの保存にも置かない（部品が自分で取って出す。FR-025）。
// - gmp-place-name は入れない（S-03）。gmp-place-media に lightbox-preferred を付けない（S-04）。部品は <a> で囲まず、上に何も重ねない（帰属を隠さない）。
// - 作る時期の処理（画面に入ったとき・1回だけ作る）は variant で分けない。分けるのは、作る要素の名前と子だけ。
// - F9（specs/009-design-refresh の FR-013、data-model.md の 5、docs/design.md の 7、research.md R-02、tasks.md T025）: 見た目は、部品を入れる枠の class
//   （app/app.css の .place-photo-frame。color-scheme: dark・部品の CSS の変数・枠の線と角の丸み）と、帰属の要素の dark-scheme-color="white"・
//   light-scheme-color="white"（OS がライトの設定でも暗い地で読める白。T039 のレビュー）だけで変える。
//   子の組（app/lib/google/place-elements.ts）は変えず、帰属の要素を作るときに属性を付ける。枠の幅（カード 180〜300px、詳細 250〜400px）は、
//   サーバーの描画を variant で分けないため、呼ぶ側（izakaya-card.tsx・izakaya.tsx）の入れ物で決める。
import { ImageOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { LocaleLink } from "~/components/locale-link";
import { useLocale, useT } from "~/i18n";
import { loadGoogleLibraries } from "~/lib/google/maps-loader";
import { placeElementCache, placeElementKey } from "~/lib/google/place-element-cache";
import { placeElementSpec, type PlaceVariant } from "~/lib/google/place-elements";

type PlacePhotoProps = {
  /** 店の place_id。null は載せていない店で、部品を作らずに代替の画像を出す（リンクにしない） */
  placeId: string | null;
  /** 代替の画像のリンク先（サイト内のパス）。省けば、代替の画像をリンクにしない（詳細の画面）。placeId が null のときは使わない */
  href?: string;
  /** 設定。null なら代替の画像。一覧の `{ browserKey, mapId }` もそのまま渡せる */
  maps: { browserKey: string } | null;
  /** 組の名前。省けば "card"（写真・営業中かどうか・帰属）。居酒屋の詳細は "detail"（写真・曜日ごとの営業時間・帰属） */
  variant?: PlaceVariant;
};

/** 画面に入る少し手前から作り始める */
const ROOT_MARGIN = "200px";

/** contracts/google.md の要素を作る。組（variant）で部品の種類と子が決まる。place_id は子の place 属性にだけ入れる */
function createPlaceElement(placeId: string, variant: PlaceVariant): HTMLElement {
  const spec = placeElementSpec(variant);
  const root = document.createElement(spec.tag);
  if (spec.orientation !== undefined) root.setAttribute("orientation", spec.orientation);
  const request = document.createElement("gmp-place-details-place-request");
  request.setAttribute("place", placeId);
  root.appendChild(request);
  for (const tag of spec.children) {
    const child = document.createElement(tag);
    // 帰属（クレジット）の色は黒・白・灰色からしか選べない。暗い地で読める白にする（F9。docs/design.md の 7）。
    // OS がライトの設定のときも地は暗いので、light-scheme-color も白にする（T039 のレビュー）
    if (tag === "gmp-place-attribution") {
      child.setAttribute("dark-scheme-color", "white");
      child.setAttribute("light-scheme-color", "white");
    }
    root.appendChild(child);
  }
  return root;
}

export function PlacePhoto({ placeId, href, maps, variant = "card" }: PlacePhotoProps) {
  const t = useT();
  const locale = useLocale();
  const [failed, setFailed] = useState(false);
  const frameRef = useRef<HTMLDivElement>(null);
  // 要素を作った店（place_id）。同じ店では作り直さない。作った後に variant が変わっても作り直さない（どの画面も variant を決まった値で渡す）
  const createdFor = useRef<string | null>(null);
  // 枠に付けた要素（gmp-error の受け口を、効果を回し直すたびに付け外しするため）
  const attached = useRef<HTMLElement | null>(null);
  // 設定の値そのものを依存にする（親の描き直しで maps の入れ物が替わっても、効果を回し直さない）
  const browserKey = maps?.browserKey ?? null;
  const fallback = placeId === null || browserKey === null || failed;

  useEffect(() => {
    if (placeId === null || browserKey === null || failed) {
      // 代替の画像に替わった（枠の要素は捨てられた）。作った記録を消す。place_id が「ある → null → 同じもの」と替わったときに、新しい枠に部品を入れ直すため
      createdFor.current = null;
      attached.current = null;
      return;
    }
    const frame = frameRef.current;
    if (!frame) return;

    let cancelled = false;
    const onError = () => {
      if (!cancelled) setFailed(true);
    };
    const listen = (element: HTMLElement) => {
      element.addEventListener("gmp-error", onError);
      attached.current = element;
    };
    const unlisten = () => attached.current?.removeEventListener("gmp-error", onError);

    if (createdFor.current === placeId) {
      // もう付けてある（言語などで効果を回し直しただけ）。受け口だけを付け直す
      if (attached.current) listen(attached.current);
      return () => {
        cancelled = true;
        unlisten();
      };
    }

    const key = placeElementKey(variant, placeId);
    const kept = placeElementCache.take(key);
    if (kept) {
      // 前に作った要素がどこにも付いていない。作らずに付け直す（課金されない）
      frame.replaceChildren(kept);
      createdFor.current = placeId;
      listen(kept);
      return () => {
        cancelled = true;
        unlisten();
      };
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (cancelled || !entries.some((entry) => entry.isIntersecting)) return;
        // 入ったら外す（作るのは1回だけ）
        observer.disconnect();
        loadGoogleLibraries({ browserKey, locale }, ["places"]).then(
          () => {
            if (cancelled || createdFor.current === placeId) return;
            const element = createPlaceElement(placeId, variant);
            // 持っている間に失敗した要素は、もう使い回さない（この受け口は要素が生きている間ずっと付けておく）
            element.addEventListener("gmp-error", () => placeElementCache.forget(key));
            // 中が押された要素も、もう使い回さない。Google の小窓（帰属の情報・写真の拡大）を開いたまま戻ると、付け直した部品に小窓の残りが重なり、
            // 押しても開かなくなる（dialog が開いた印のまま外れるため）。小窓は閉じた shadow DOM の中で外から分からないので、押されたかどうかで決める
            element.addEventListener("click", () => placeElementCache.forget(key), { capture: true });
            placeElementCache.put(key, element);
            listen(element);
            frame.replaceChildren(element);
            createdFor.current = placeId;
          },
          () => {
            if (!cancelled) setFailed(true);
          },
        );
      },
      { rootMargin: ROOT_MARGIN },
    );
    observer.observe(frame);
    return () => {
      cancelled = true;
      observer.disconnect();
      unlisten();
    };
  }, [browserKey, failed, locale, placeId, variant]);

  if (fallback) {
    // 角は部品の枠（.place-photo-frame）と同じ 16px（rounded-2xl）。詳細では外側のカードの枠をやめたので、代替の画像も自分で角を丸める（C-053）。
    // key を枠（"frame"）と分ける。同じ div のままだと React が枠の要素を使い回し、gmp-error の後に、失敗した部品の要素が
    // 代替の画像の中に残る（部品は React の外で枠に入れるため。リンクにしない代替の画像〈居酒屋の詳細と、旅程表のカード〉で起きていた）。key が違えば、枠ごと捨てて代替の画像を作り直す（F6。FR-005）
    const image = (
      <div
        key="fallback"
        role="img"
        aria-label={t.izakayas.photo_alt}
        className="flex min-h-[180px] w-full items-center justify-center rounded-2xl bg-muted text-muted-foreground"
      >
        <ImageOff aria-hidden="true" className="size-10" />
      </div>
    );
    return (
      <div data-testid="place-photo" data-place-id={placeId ?? undefined}>
        {href === undefined || placeId === null ? (
          image
        ) : (
          <LocaleLink to={href} className="block">
            {image}
          </LocaleLink>
        )}
      </div>
    );
  }

  return (
    <div data-testid="place-photo" data-place-id={placeId}>
      <div key="frame" ref={frameRef} className="place-photo-frame min-h-[180px] w-full" />
    </div>
  );
}
