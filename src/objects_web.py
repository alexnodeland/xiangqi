"""The site's pictures of objects standing on the page (render/objects.py's stills): for each shot, the object alone
as an alpha WebP (docs/img/obj/<shot>.webp) and its shadow as a mask (<shot>-shadow.webp: black, its alpha the shadow's
strength, a CSS mask as every browser takes one), which site.css fills with --obj-shade, the colour the live
views' shadow catchers take. The shadow is what the catcher added: where the object alone leaves the picture clear,
the full render's coverage over it.

    uv run --script src/objects_web.py [render/objects]
"""
# /// script
# dependencies = ["numpy", "pillow"]
# ///

import os
import sys

import numpy as np
from PIL import Image

ROOT = os.getcwd()
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "render", "objects")
DST = os.path.join(ROOT, "docs", "img", "obj")
WIDTH = 1600
FLOOR = 0.045
# Cycles' even room light fills a shadow more than the live views' studio room does: the shadow as deep as theirs
GAIN = 1.9
DITHER = 0  # the alpha plane codes noise dearly (2 kB a shadow becomes 20) and the browser's own scaling smooths it
os.makedirs(DST, exist_ok=True)


def load(path):
    im = Image.open(path)
    a = np.asarray(im).astype(np.float64)
    return a / (65535.0 if a.max() > 255 else 255.0)


for f in sorted(os.listdir(SRC)):
    if not f.endswith(".png") or f.endswith("-object.png"):
        continue
    shot = f[:-4]
    full, obj = load(os.path.join(SRC, f)), load(os.path.join(SRC, shot + "-object.png"))
    a_full, a_obj = full[..., 3], obj[..., 3]
    shadow = np.clip((a_full - a_obj) / np.maximum(1.0 - a_obj, 1e-3), 0.0, 1.0) * (a_obj < 0.999)
    # the room's light, shut out by the object far across the table, darkens it by a breath: below FLOOR it would show
    # as a faint halo with an edge, not as a shadow
    shadow = np.clip((shadow - FLOOR) / (1 - FLOOR) * GAIN, 0.0, 1.0)
    h, w = a_obj.shape
    size = (WIDTH, round(WIDTH * h / w))
    rgba = Image.fromarray(np.round(obj * 255).astype(np.uint8), "RGBA").resize(size, Image.LANCZOS)
    # the shadow's softness carries no detail worth its bytes: a quarter of the size, smooth (DITHER)
    rng = np.random.default_rng(7)
    small = (size[0] // 4, size[1] // 4)
    sh = Image.fromarray(np.round(shadow * 255).astype(np.uint8), "L").resize(small, Image.LANCZOS)
    s = np.asarray(sh).astype(np.float64) + rng.uniform(-0.5, 0.5, small[::-1]) * DITHER
    sh = Image.fromarray(np.clip(np.round(s), 0, 255).astype(np.uint8), "L")
    sh = Image.merge("RGBA", (*[Image.new("L", sh.size, 0)] * 3, sh))  # an alpha mask: black, as strong as the shadow
    rgba.save(os.path.join(DST, shot + ".webp"), "WEBP", quality=86, alpha_quality=90, method=6)
    sh.save(os.path.join(DST, shot + "-shadow.webp"), "WEBP", quality=80, alpha_quality=80, method=6)
    for n in (shot + ".webp", shot + "-shadow.webp"):
        print("%-24s %6.1f kB" % (n, os.path.getsize(os.path.join(DST, n)) / 1024))
