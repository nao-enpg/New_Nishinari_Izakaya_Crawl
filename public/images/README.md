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

`public/favicon.ico` は現行の `favicon.ico`（F21 でも替えない。specs/021-pwa-install の S-03）。`public/apple-touch-icon.png` は、F1 では `ogp.png` のジョッキを切り出したもの（下の apple_touch_icon.py）だったが、F21 でホーム画面のアイコン（ネオン文字「西成泥酔」）に替えた（下の pwa_icons.py）。元の画像は `docs/legacy/source/images/` にある。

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

F1 の apple-touch-icon（ジョッキ）の作り方。F21 で `public/apple-touch-icon.png` を下の pwa_icons.py の絵に替えたので、今は使わない。

## ホーム画面のアイコン（F21、specs/021-pwa-install の research.md R-06・S-04。2026-12-21 に1回だけ流した）

ホーム画面に追加したときのアイコン（案C。藍の地に、見出しの書体のシアンの光る文字「西成泥酔」を 2×2）。ビルドのたびには作らない。作り直すときだけ流す。

- 道具: Python 3 と Pillow 13.0.0、フォント RocknRoll One（Google Fonts の `RocknRollOne-Regular.ttf`。SIL Open Font License。リポジトリには入れない。google/fonts の `ofl/rocknrollone/` から取る）
- 小さい大きさ（ホーム画面の 60px ほど）で4文字が読めるよう、ふつうの用途は文字の塊を幅の約 84% に広げ、芯を光より明るいシアン（#9be6f7）、光のにじみを細くした（2026-12-21 Nao が関門1で承認）。Android の丸い切り抜き用（maskable）は、塊を安全な円（直径 80%）に収まる約 56% にした

```sh
python3 -I pwa_icons.py RocknRollOne-Regular.ttf public
```

| ファイル | 大きさ（px） | バイト | 使う所 |
| --- | --- | --- | --- |
| `../icons/icon-192.png` | 192×192 | 26,282 | manifest（用途 any） |
| `../icons/icon-512.png` | 512×512 | 83,973 | manifest（用途 any） |
| `../icons/icon-maskable-512.png` | 512×512 | 50,380 | manifest（用途 maskable） |
| `../apple-touch-icon.png` | 180×180 | 24,108 | iPhone・iPad のホーム画面 |

### pwa_icons.py

```python
# 使い方: python3 -I pwa_icons.py <RocknRollOne-Regular.ttf> <public のディレクトリ>
import sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter
font_path, public = sys.argv[1], sys.argv[2]
S = 512
BG = (7, 9, 26, 255)        # --background #07091a
GLOW = (76, 201, 232, 255)  # --primary #4cc9e8（光）
CORE = (155, 230, 247, 255) # 文字の芯 #9be6f7（光より明るい）
def icon(block, stroke, blur):
    size = int(block / 2 * 0.98)
    font = ImageFont.truetype(font_path, size)
    def layer(color, width):
        im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        for i, row in enumerate(["西成", "泥酔"]):
            y = S / 2 + (i - 0.5) * block / 2
            d.text((S / 2, y), row, font=font, fill=color, anchor="mm", stroke_width=width, stroke_fill=color)
        return im
    im = Image.new("RGBA", (S, S), BG)
    im = Image.alpha_composite(im, layer(GLOW, stroke + 6).filter(ImageFilter.GaussianBlur(blur)))
    im = Image.alpha_composite(im, layer(GLOW, stroke + 2))
    im = Image.alpha_composite(im, layer(CORE, max(stroke - 1, 0)))
    return im.convert("RGB")
any_ = icon(430, 4, 10)       # ふつう: 文字の塊は幅の約 84%
mask = icon(286, 3, 8)        # 切り抜き用: 安全な円（直径 80%）に収まる約 56%
any_.save(f"{public}/icons/icon-512.png", optimize=True)
any_.resize((192, 192), Image.Resampling.LANCZOS).save(f"{public}/icons/icon-192.png", optimize=True)
mask.save(f"{public}/icons/icon-maskable-512.png", optimize=True)
any_.resize((180, 180), Image.Resampling.LANCZOS).save(f"{public}/apple-touch-icon.png", optimize=True)
```
