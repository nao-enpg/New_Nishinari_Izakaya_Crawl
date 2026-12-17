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

`public/favicon.ico` は現行の `favicon.ico`、`public/apple-touch-icon.png` は `ogp.png` のジョッキを切り出したもの（下の手順）。元の画像は `docs/legacy/source/images/` にある。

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
| `../apple-touch-icon.png` | 180×180 | 13,652 | |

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
