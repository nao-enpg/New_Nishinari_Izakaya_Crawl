# public/images

F1 の画面が使う画像。Cloudflare の静的ファイルの配信で返す（Worker を通らない）。

## 置いているもの

| ファイル | 元 | 使う所 |
| --- | --- | --- |
| `top-1280.avif`・`top-1280.jpg`・`top-2560.avif`・`top-2560.jpg` | 現行の `top_small.jpg`（6691×4461、2.9MB） | トップの上の写真と、問い合わせ・ログイン・マイページ・名前の編集の背景（幅で 1280 と 2560 を選び、AVIF を読めないブラウザには JPEG） |
| `beer.avif`・`beer.jpg`・`cheers.avif`・`cheers.jpg` | 現行の `beer.jpg`・`cheers.jpg`（640 幅） | トップの入口のカードの背景（呑みに行くはビール、呑み計画を立てるは乾杯。F9 で一度外したが、2026-12-15 Nao が関門2で使い続けると決めた。`docs/design.md` の 5・9） |
| `ogp.png` | 現行のまま | OGP と X のカードの画像 |
| `x-logo.svg` | 現行のまま | 使っていない（F8 まではトップのフッターの X の共有のロゴ。F9 でフッターと X の共有をやめた〈FR-021、C-031〉。ファイルは残す。配信の型は `e2e/headers.spec.ts` が確かめる） |
| `web_dark_rd_na.svg` | 現行のまま | ログインの画面（`/login`）のログインのボタン（Google のロゴ。F9 からヘッダーにログインのボタンは無い） |
| `oji.png` | いらすとやの「立っているおじさんのイラスト」（Issue #24 で Nao が挙げた絵。元 373×800 の透過 PNG） | F10 のおぢのボタンとシートの見出し（白い丸の中に全身を出す）。下の「oji.png」 |

`public/favicon.ico` は現行の `favicon.ico`（F21 でも替えない。specs/021-pwa-install の S-03）。`public/apple-touch-icon.png` は、F1 では `ogp.png` のジョッキを切り出したもの（下の apple_touch_icon.py）だったが、F21 でホーム画面のアイコン（線で描き直したネオンのジョッキ）に替えた（下の pwa_icons_jug.py）。元の画像は `docs/legacy/source/images/` にある。

## 作り方（specs/001-foundation/research.md の S-06・S-08。2026-12-05 に1回だけ流した）

ビルドのたびには変換しない。作り直すときだけ、下の2つのスクリプトを流す。

- 道具: Python 3 と Pillow 13.0.0（AVIF の書き出しに対応したもの。`python3 -c "from PIL import features; print(features.check('avif'))"` が `True`）
- 設定: AVIF は `quality=55, speed=4`、JPEG は `quality=80, optimize=True, progressive=True`。縮小は LANCZOS
- 元の画像に EXIF（撮影の位置など）は無かった。Pillow の書き出しは EXIF を付けない

```sh
python3 -I convert_images.py docs/legacy/source/images public/images
python3 -I apple_touch_icon.py docs/legacy/source/images/ogp.png public/apple-touch-icon.png
```

### できたファイルの大きさ

| ファイル | 大きさ（px） | バイト | 目安 |
| --- | --- | --- | --- |
| `top-1280.avif` | 1280×853 | 104,585 | 200KB 以下 |
| `top-1280.jpg` | 1280×853 | 219,676 | |
| `top-2560.avif` | 2560×1707 | 280,907 | 500KB 以下 |
| `top-2560.jpg` | 2560×1707 | 662,563 | |
| `beer.avif` | 640×428 | 14,659 | |
| `beer.jpg` | 640×428 | 33,612 | |
| `cheers.avif` | 640×427 | 17,657 | |
| `cheers.jpg` | 640×427 | 40,082 | |
| `../apple-touch-icon.png` | 180×180 | 13,652 | F1 のジョッキ（F21 で替えた。下の「ホーム画面のアイコン」） |

### oji.png（F10、specs/010-oji-consult/research.md の S-05。2026-12-16 に1回だけ流した）

- 元: Nao が送った、いらすとやの「立っているおじさんのイラスト」（373×800、RGBA）。Issue #24 にいらすとやのページがある。
- 縮め方: Pillow 13.0.0 で、縦横の比を保って高さ 124px（58×124）に LANCZOS で縮めた。色と形は変えず、透過もそのまま。`optimize=True` で保存（8,556 バイト）。
- 使う所: おぢのボタン（右下）とシートの見出し。白い丸の中に全身を出す。
- いらすとやの規約: 使い方の範囲の中で使う。絵だけを配る使い方はしない。リポジトリは今 public なので、Nao が時期を決めてプライベートにする予定（plan の「Nao に知らせること」）。

```python
from PIL import Image
im = Image.open(元の PNG)
w = round(im.width * 124 / im.height)
im.resize((w, 124), Image.Resampling.LANCZOS).save("public/images/oji.png", optimize=True)
```

### convert_images.py

```python
# F1 の背景とカードの画像を作る（specs/001-foundation/research.md S-08）。1回だけ流す。
import sys
from pathlib import Path
from PIL import Image

src = Path(sys.argv[1])   # docs/legacy/source/images
out = Path(sys.argv[2])   # public/images
out.mkdir(parents=True, exist_ok=True)

AVIF = dict(quality=55, speed=4)
JPEG = dict(quality=80, optimize=True, progressive=True)

def save(im, stem):
    im.save(out / f"{stem}.avif", **AVIF)
    im.save(out / f"{stem}.jpg", **JPEG)

top = Image.open(src / "top_small.jpg").convert("RGB")
for w in (1280, 2560):
    h = round(top.height * w / top.width)
    save(top.resize((w, h), Image.Resampling.LANCZOS), f"top-{w}")

for name in ("beer", "cheers"):
    save(Image.open(src / f"{name}.jpg").convert("RGB"), name)

for f in sorted(out.glob("*")):
    if f.suffix in (".avif", ".jpg"):
        with Image.open(f) as im:
            print(f"{f.name}\t{im.size[0]}x{im.size[1]}\t{f.stat().st_size}")
```

### apple_touch_icon.py

```python
# apple-touch-icon（180×180）を ogp.png のジョッキから作る（specs/001-foundation/research.md S-06）。1回だけ流す。
# 枠のネオンの光（色相が青〜紫〜赤紫の画素）と暗い画素を黒にし、ジョッキの黄・橙・水色の線だけを黒の地に残す。
import sys, colorsys
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
im = Image.open(src).convert("RGB").crop((795, 218, 935, 358))
px = im.load()
for y in range(im.height):
    for x in range(im.width):
        r, g, b = px[x, y]
        h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
        if (0.58 <= h <= 0.97 and s > 0.25) or v < 0.12:   # 青〜紫〜赤紫（枠の光）と暗い画素
            px[x, y] = (0, 0, 0)
im.resize((180, 180), Image.Resampling.LANCZOS).save(dst, optimize=True)
```

### apple_touch_icon.py は履歴

F1 の apple-touch-icon（ジョッキ）の作り方。F21 で `public/apple-touch-icon.png` を下の pwa_icons_jug.py の絵に替えたので、今は使わない。

## ホーム画面のアイコン（F21、specs/021-pwa-install の research.md R-06。2026-12-21 に作り直した）

ホーム画面に追加したときのアイコン（案A。藍の地に、今のファビコンと OGP のジョッキを線で描き直したネオンのジョッキ）。F21 では最初に案C（ネオン文字「西成泥酔」）で入れたが、staging の iPhone で見て、2026-12-21 Nao が「アイコンをやっぱりAのジョッキに変更」と決めた。ビルドのたびには作らない。作り直すときだけ流す。

- 道具: Python 3 と Pillow 13.0.0、cairosvg（線を描く。SVG のぼかしの filter は描かないので、光は Pillow のぼかしで足す）
- 線の色: 取っ手と体は橙 #ff6a3d、泡は黄 #ffd23f、中の線はシアン #4cc9e8（`--primary`）。地は #07091a（`--background`）
- ふつうの用途はジョッキを幅の約 7 割に、Android の丸い切り抜き用（maskable）は安全な円（直径 80%）の内側に収めた

```sh
python3 -I pwa_icons_jug.py public
```

| ファイル | 大きさ（px） | バイト | 使う所 |
| --- | --- | --- | --- |
| `../icons/icon-192.png` | 192×192 | 14,259 | manifest（用途 any） |
| `../icons/icon-512.png` | 512×512 | 48,935 | manifest（用途 any） |
| `../icons/icon-maskable-512.png` | 512×512 | 36,407 | manifest（用途 maskable） |
| `../apple-touch-icon.png` | 180×180 | 13,067 | iPhone・iPad のホーム画面 |

### pwa_icons_jug.py

```python
# 使い方: python3 -I pwa_icons_jug.py <public のディレクトリ>
# ホーム画面のアイコン（案A。ネオンのジョッキ。今のファビコンと OGP のジョッキを線で描き直したもの）。
# 線は cairosvg で描き、光（にじみ）は Pillow のぼかしで足す（cairosvg は SVG のぼかしの filter を描かないため）。
import io, sys
import cairosvg
from PIL import Image, ImageFilter
public = sys.argv[1]
S = 512
BG = (7, 9, 26, 255)  # --background #07091a
# ジョッキの線（取っ手・体は橙、泡は黄、中の線はシアン）。元の座標で描き、中心（261, 245）を絵の真ん中へ寄せて k 倍する
STROKES = """
<path d="M330 215 h38 a28 28 0 0 1 28 28 v72 a28 28 0 0 1 -28 28 h-38" stroke="#ff6a3d" stroke-width="14"/>
<path d="M150 190 v170 a24 24 0 0 0 24 24 h132 a24 24 0 0 0 24 -24 v-170" stroke="#ff6a3d" stroke-width="14"/>
<path d="M140 196 c-22 -6 -26 -44 2 -54 c4 -30 46 -38 62 -16 c12 -26 58 -30 72 -2 c22 -16 62 -4 62 28 c24 6 26 40 4 46 c-6 22 -24 26 -34 12 v18 a12 12 0 0 1 -24 0 v-14 c-30 8 -96 6 -144 -18 z" stroke="#ffd23f" stroke-width="12"/>
<path d="M198 250 v74 M240 250 v74 M282 250 v74" stroke="#4cc9e8" stroke-width="12"/>
"""
def icon(k):
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {S} {S}" width="{S}" height="{S}">
<g transform="translate(256 256) scale({k}) translate(-261 -245)" fill="none" stroke-linecap="round" stroke-linejoin="round">{STROKES}</g></svg>'''
    lines = Image.open(io.BytesIO(cairosvg.svg2png(bytestring=svg.encode()))).convert("RGBA")
    im = Image.new("RGBA", (S, S), BG)
    glow = lines.filter(ImageFilter.GaussianBlur(9))
    im = Image.alpha_composite(im, glow)
    im = Image.alpha_composite(im, glow)
    im = Image.alpha_composite(im, lines)
    return im.convert("RGB")
any_ = icon(1.2)    # ふつう: ジョッキを大きめに（幅の約 7 割）
mask = icon(0.86)   # 切り抜き用: 安全な円（直径 80%）の内側
any_.save(f"{public}/icons/icon-512.png", optimize=True)
any_.resize((192, 192), Image.Resampling.LANCZOS).save(f"{public}/icons/icon-192.png", optimize=True)
mask.save(f"{public}/icons/icon-maskable-512.png", optimize=True)
any_.resize((180, 180), Image.Resampling.LANCZOS).save(f"{public}/apple-touch-icon.png", optimize=True)
```
