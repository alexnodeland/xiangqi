"""Text -> shapely outlines (mm, baseline at y = 0), rasterized from the same Noto fonts the pieces use."""

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from shapely.geometry import Polygon
from skimage import measure

PX = 40.0  # px per mm


def text_poly(txt, font_path, em_mm):
    # BASIC layout everywhere: Linux wheels lay text out with raqm when libfribidi is installed (CI has it, through
    # librsvg), placing combining tone marks differently from the Mac, which has none; see tests/test_face_web.py
    font = ImageFont.truetype(font_path, int(em_mm * PX), layout_engine=ImageFont.Layout.BASIC)
    left, top, right, bottom = font.getbbox(txt)
    im = Image.new("L", (int(right - left + 40), int(bottom - top + 40)), 0)
    ImageDraw.Draw(im).text((20 - left, 20 - top), txt, font=font, fill=255)
    a = np.asarray(im) > 127
    ascent = font.getmetrics()[0]
    polys = []
    for c in measure.find_contours(np.pad(a, 2).astype(float), 0.5):
        xy = np.column_stack([(c[:, 1] - 2 - 20 + left) / PX, -(c[:, 0] - 2 - 20 + top - ascent) / PX])
        if len(xy) >= 4:
            polys.append(Polygon(xy).buffer(0))
    polys.sort(key=lambda q: -q.area)
    geom = None
    for q in polys:  # even-odd nesting
        if geom is None:
            geom = q
        elif geom.contains(q.representative_point()):
            geom = geom.difference(q)
        else:
            geom = geom.union(q)
    if geom is None:
        raise ValueError("no ink rendered for %r" % txt)
    return geom.simplify(0.01)
