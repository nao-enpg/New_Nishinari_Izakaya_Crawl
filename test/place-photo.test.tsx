// 写真の部品のサーバーの描画（specs/004-izakaya の contracts/google.md の「写真の部品」、research.md R-06、tasks.md T023）。
// workerd には DOM が無いので、確かめるのはサーバーの描画だけ（設定が無ければ代替の画像、あれば空の枠）。
// 画面に入ったときだけ要素を作ること・作り直さないこと・gmp-error で代替の画像に替わることは、E2E（T028）で確かめる。
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";

import { PlacePhoto } from "../app/components/place-photo";

const PLACE_ID = "synthetic-place-0001";

function render(currentUrl: string, element: React.ReactNode): string {
  return renderToStaticMarkup(<MemoryRouter initialEntries={[currentUrl]}>{element}</MemoryRouter>);
}

describe("設定が無いとき（maps が null）は、サーバーの描画から代替の画像", () => {
  it("role=img と、辞書の名前（日本語）。外側に data-testid と data-place-id。リンクにしない", () => {
    const html = render("/izakayas", <PlacePhoto placeId={PLACE_ID} maps={null} />);
    expect(html).toContain('data-testid="place-photo"');
    expect(html).toContain(`data-place-id="${PLACE_ID}"`);
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="居酒屋の写真"');
    expect(html).not.toContain("<a");
    expect(html).not.toContain("gmp-");
  });

  it("英語の画面では名前が英語になる", () => {
    const html = render("/izakayas?locale=en", <PlacePhoto placeId={PLACE_ID} maps={null} />);
    expect(html).toContain('aria-label="Izakaya photo"');
  });

  it("href があれば、言語を保つリンクで包む", () => {
    const html = render("/izakayas?locale=en", <PlacePhoto placeId={PLACE_ID} href="/izakayas/3" maps={null} />);
    expect(html).toMatch(/<a [^>]*href="\/izakayas\/3\?locale=en"/);
    expect(html).toContain('role="img"');
  });
});

describe("設定があるとき（maps がある）は、サーバーの描画では最小 180px の空の枠だけ", () => {
  it("要素も代替の画像も出さない。一覧の設定（browserKey と mapId）をそのまま渡せる", () => {
    const maps = { browserKey: "dummy-key", mapId: "dummy-map" };
    const html = render("/izakayas", <PlacePhoto placeId={PLACE_ID} href="/izakayas/3" maps={maps} />);
    expect(html).toContain('data-testid="place-photo"');
    expect(html).toContain(`data-place-id="${PLACE_ID}"`);
    expect(html).toContain("min-h-[180px]");
    expect(html).not.toContain('role="img"');
    expect(html).not.toContain("<a");
    expect(html).not.toContain("gmp-");
    // キーを HTML に出さない
    expect(html).not.toContain("dummy-key");
  });
});

describe("placeId が null のとき（載せていない店。specs/005-plans の contracts/screens.md の「詳細」）", () => {
  it("設定が無くても、代替の画像を出し、リンクにしない", () => {
    const html = render("/plans/1", <PlacePhoto placeId={null} maps={null} />);
    expect(html).toContain('data-testid="place-photo"');
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="居酒屋の写真"');
    expect(html).not.toContain("<a");
    expect(html).not.toContain("gmp-");
    // 店の place_id が無いので、data-place-id は出さない
    expect(html).not.toContain("data-place-id");
  });

  it("設定があっても、部品の枠（最小 180px の空の枠）を作らず、代替の画像を出す", () => {
    const html = render("/plans/1", <PlacePhoto placeId={null} maps={{ browserKey: "dummy-key" }} />);
    expect(html).toContain('role="img"');
    expect(html).not.toContain("data-place-id");
    expect(html).not.toContain("dummy-key");
    // 枠は部品が入るところ。代替の画像の min-h は付くが、部品を入れる枠（ref の付く div）は無い
    expect(html.match(/<div/g)?.length).toBe(2);
  });

  it("href を渡されてもリンクにしない（載せていない店は詳細に行けない）", () => {
    const html = render("/plans/1?locale=en", <PlacePhoto placeId={null} href="/izakayas/3" maps={null} />);
    expect(html).not.toContain("<a");
    expect(html).toContain('aria-label="Izakaya photo"');
  });
});

// 組の名前（variant。specs/006-opening-hours の contracts/google.md の「写真の部品」）。サーバーの描画は card と detail で同じ（部品の作りはブラウザだけ）
describe('variant="detail"（詳細。F6）も、サーバーの描画は card と同じ', () => {
  it("設定が無ければ、今と同じ代替の画像（リンクにしない）", () => {
    const html = render("/izakayas/3", <PlacePhoto placeId={PLACE_ID} maps={null} variant="detail" />);
    expect(html).toBe(render("/izakayas/3", <PlacePhoto placeId={PLACE_ID} maps={null} />));
    expect(html).toContain('data-testid="place-photo"');
    expect(html).toContain('role="img"');
    expect(html).not.toContain("<a");
    expect(html).not.toContain("gmp-");
  });

  it("設定があれば、最小 180px の空の枠だけ。キーと gmp- で始まる要素を出さない", () => {
    const html = render("/izakayas/3", <PlacePhoto placeId={PLACE_ID} maps={{ browserKey: "dummy-key" }} variant="detail" />);
    expect(html).toBe(render("/izakayas/3", <PlacePhoto placeId={PLACE_ID} maps={{ browserKey: "dummy-key" }} />));
    expect(html).toContain("min-h-[180px]");
    expect(html).not.toContain('role="img"');
    expect(html).not.toContain("gmp-");
    expect(html).not.toContain("dummy-key");
  });

  it('variant="card" を明示しても、省いたときと同じ', () => {
    const maps = { browserKey: "dummy-key" };
    expect(render("/izakayas", <PlacePhoto placeId={PLACE_ID} maps={maps} variant="card" />)).toBe(
      render("/izakayas", <PlacePhoto placeId={PLACE_ID} maps={maps} />),
    );
  });
});
