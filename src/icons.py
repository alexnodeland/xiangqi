# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow==13.0.0"]  # pinned: the PNGs are committed, and another Pillow may encode them otherwise
# ///
"""The site's icons: the black chariot's top, as the product shows it in the studio's first theme, rim and all.

    uv run --script src/icons.py        (`just i18n` runs it)

Made from the same sources as every piece the site draws: the glyph from docs/data/tops.svg (src/face_web.py, the
print's own outlines), the piece's measures from src/pieces.py (docs/js/piece.js PIECE), and the colors of the
studio's first theme (data/studio.json, data/bambu-pla.json, softened as docs/js/design.js SOFT does). Writes:
  docs/img/icon.svg               the favicon, on a transparent background
  docs/img/icon-48.png            the favicon for browsers without SVG icons, transparent
  docs/img/apple-touch-icon.png   180 x 180 on the site's brown (iOS paints a transparent icon's background black)
  docs/img/icon-192.png, icon-512.png   Play's app from the Home Screen (the manifests, src/i18n.py webapp()): the same
                                  piece on the same brown, at the sizes Chrome's install asks for
  docs/img/icon-maskable-512.png  the same, smaller in its square, for a launcher that crops its icons to a shape of its
                                  own (the piece inside the maskable icon's safe zone, a circle 80 % of the square wide)
"""

import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMG = os.path.join(ROOT, "docs", "img")
TOP = "black-chariot"
EDGE, DISC = 10.704, 8.918  # mm: the piece's edge and its top's recess (src/pieces.py R_EQ, RECESS_R)
SOFT = {"#FFFFFF": "#F1EEE8", "#000000": "#1E1D1C"}  # design.js SOFT: no plastic is pure white or black
BRAND = "#56351A"  # the site's own brown (every page's theme-color, and Play's app's colors in its manifests)
APP = {"icon-192.png": (192, 0.84), "icon-512.png": (512, 0.84), "icon-maskable-512.png": (512, 0.72)}


def colours():
    """The first theme's black piece: body (its rim), disc and glyph, as the site shows them."""
    studio = json.load(open(os.path.join(ROOT, "data", "studio.json"), encoding="utf-8"))
    by = {e["code"]: e["hex"].upper() for e in json.load(open(os.path.join(ROOT, "data", "bambu-pla.json"),
                                                                encoding="utf-8"))["colours"]}
    hexes = [by.get(c, c.upper()) for c in studio["themes"][0]["black"]]
    return [SOFT.get(h, h) for h in hexes]


def glyph_rings():
    """The glyph's rings in mm, y up, centered on the piece (docs/data/tops.svg: hundredths of a mm, relative steps)."""
    sheet = open(os.path.join(ROOT, "docs", "data", "tops.svg"), encoding="utf-8").read()
    d = re.search(r'<g id="%s"><path class="a" fill-rule="evenodd" d="([^"]*)"/>' % TOP, sheet).group(1)
    rings = []
    for sub in re.findall(r"M[^Mz]*z", d):
        head, _, steps = sub[1:-1].partition("l")
        x, y = map(int, re.findall(r"-?\d+", head))
        ring, nums = [(x, y)], list(map(int, re.findall(r"-?\d+", steps)))
        for dx, dy in zip(nums[::2], nums[1::2]):
            x, y = x + dx, y + dy
            ring.append((x, y))
        rings.append([(a / 100, b / 100) for a, b in ring])
    return d, rings


def svg():
    body, disc, glyph = colours()
    d, _ = glyph_rings()
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="%s %s %s %s">'
            '<circle r="%s" fill="%s"/><circle r="%s" fill="%s"/>'
            '<path transform="scale(0.01 -0.01)" fill="%s" fill-rule="evenodd" d="%s"/></svg>\n'
            % (-EDGE, -EDGE, 2 * EDGE, 2 * EDGE, EDGE, body, DISC, disc, glyph, d))


def png(size, background=None, fill=1.0):
    """The piece drawn `fill` of the way across a square `size` pixels wide, 8x supersampled."""
    from PIL import Image, ImageChops, ImageDraw
    body, disc, glyph = colours()
    _, rings = glyph_rings()
    S = size * 8
    k = S * fill / (2 * EDGE)  # pixels a mm
    at = lambda x, y: (S / 2 + x * k, S / 2 - y * k)  # noqa: E731
    im = Image.new("RGBA", (S, S), background or (0, 0, 0, 0))
    dr = ImageDraw.Draw(im)
    for r, c in ((EDGE, body), (DISC, disc)):
        dr.ellipse([S / 2 - r * k, S / 2 - r * k, S / 2 + r * k, S / 2 + r * k], fill=c)
    mask = Image.new("1", (S, S), 0)
    for ring in rings:  # even-odd: each ring flips what it covers
        m = Image.new("1", (S, S), 0)
        ImageDraw.Draw(m).polygon([at(x, y) for x, y in ring], fill=1)
        mask = ImageChops.logical_xor(mask, m)
    im.paste(Image.new("RGBA", (S, S), glyph), (0, 0), mask)
    return im.resize((size, size), Image.LANCZOS)


def main():
    with open(os.path.join(IMG, "icon.svg"), "w", encoding="utf-8") as fh:
        fh.write(svg())
    png(48).save(os.path.join(IMG, "icon-48.png"), optimize=True)
    png(180, BRAND, 0.84).convert("RGB").save(os.path.join(IMG, "apple-touch-icon.png"), optimize=True)
    for name, (size, fill) in APP.items():
        png(size, BRAND, fill).convert("RGB").save(os.path.join(IMG, name), optimize=True)
    print("icons: docs/img/icon.svg, icon-48.png, apple-touch-icon.png, " + ", ".join(APP))


if __name__ == "__main__":
    main()
