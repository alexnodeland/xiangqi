# /// script
# requires-python = ">=3.11"
# dependencies = [
#   "playwright==1.64.0", "pymupdf==2.3", "opencv-python-headless==5.1.0.95", "numpy==2.6.0", "segno==1.6.6",
# ]
# ///
"""The table talk card, printed: each language's page (docs/rules-card.html and its three copies) printed to PDF in
Chromium on US Letter and on A4, as its Print button prints it, and the PDF measured on its own pages, in millimeters:

- two pages, each the paper chosen, the paper a new reader gets with nothing kept (English Letter, Chinese A4);
- the front's crop marks: eight 7 mm strokes 3 mm outside the trim, the trim the board's (src/card.py trim(), from
  src/board.py) within 0.3 mm, centered on the page;
- the 100 mm bar, its ticks 10 mm apart, as drawn and on a 600 dpi raster;
- the back's outline (its trim, which the cut takes off a back printed true) behind the front's trim within 0.3 mm,
  flipped on either edge; moved by the page's Move the back exactly, kept on the device, and clamped at 25 mm;
- nothing on the back closer than 6 mm to its trim (600 dpi);
- the QR code read back as the site's address; every glyph from the site's fonts (the card's Simplified words in the
  mainland cut, its Traditional in the TC cut), nothing from the system's;
- the re-feed arrows in the short-edge margins, clear of the page's edge, the crop marks and the trim.

    just card-check              # or: uv run --script src/card_check.py

Writes out/card/report.json and pictures of each side (out/card/<language>-<paper>-front.png, -back.png) and of the
page on a screen (out/card/<language>-screen.png). Needs Playwright's Chromium; `just check` runs it, and skips it where
$CI is set (CI has no browser). tests/test_card.py holds the size, the words and the page's defaults without one.
"""

import functools
import http.server
import json
import os
import sys
import threading

import cv2
import numpy as np
import pymupdf
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOCS = os.path.join(ROOT, "docs")
OUT = os.path.join(ROOT, "out", "card")
sys.path.insert(0, os.path.join(ROOT, "src"))
import card  # noqa: E402

PT = 25.4 / 72  # mm a PDF point
PAPERS = {"letter": (279.4, 215.9), "a4": (297.0, 210.0)}
LANGS = {"en": "", "zh-Hant": "zh-hant/", "zh-Hans": "zh-hans/", "yue-Hant": "yue/"}
DEFAULT = {"en": "letter", "zh-Hant": "a4", "zh-Hans": "a4", "yue-Hant": "a4"}
TOL, MARK, GAP, BAR, INSIDE = 0.3, 7.0, 3.0, 100.0, 6.0
CROP_W, BAR_W, OUTLINE_W = 0.15, 0.2, 0.15  # stroke widths, mm
NUDGE = (2.5, -1.5)  # the back moved 2.5 mm right and 1.5 mm down, through the page's own fields
DPI = 600


class Server(http.server.ThreadingHTTPServer):
    daemon_threads = True


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    server = Server(("127.0.0.1", 0), functools.partial(Quiet, directory=DOCS))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return "http://127.0.0.1:%d/" % server.server_address[1]


results = []


def check(what, ok, said=""):
    results.append({"check": what, "ok": bool(ok), "said": said})
    print(("ok    " if ok else "FAIL  ") + what + ("  (%s)" % said if said else ""))


def lines(page, width):
    """The page's stroked straight lines of a stroke width (mm), each ((x0, y0), (x1, y1)) in mm from its top left."""
    out = []
    for d in page.get_drawings():
        if "s" not in (d.get("type") or "") or abs((d.get("width") or 0) * PT - width) > 0.02:
            continue
        for it in d["items"]:
            if it[0] == "l":
                a, b = it[1], it[2]
                out.append(((a.x * PT, a.y * PT), (b.x * PT, b.y * PT)))
            elif it[0] == "re":
                r = it[1]
                x0, y0, x1, y1 = r.x0 * PT, r.y0 * PT, r.x1 * PT, r.y1 * PT
                out += [((x0, y0), (x1, y0)), ((x1, y0), (x1, y1)), ((x0, y1), (x1, y1)), ((x0, y0), (x0, y1))]
    return out


def crop_marks(page):
    """The front's trim from its crop marks: (left, top, right, bottom) mm, and the marks' lengths and gaps."""
    marks = [ln for ln in lines(page, CROP_W) if abs(length(ln) - MARK) < 0.5]
    vert = [ln for ln in marks if abs(ln[0][0] - ln[1][0]) < 0.01]
    horiz = [ln for ln in marks if abs(ln[0][1] - ln[1][1]) < 0.01]
    if len(vert) != 4 or len(horiz) != 4:
        return None, {"marks": len(marks), "vertical": len(vert), "horizontal": len(horiz)}
    xs = sorted({round(ln[0][0], 3) for ln in vert})
    ys = sorted({round(ln[0][1], 3) for ln in horiz})
    trim = (xs[0], ys[0], xs[-1], ys[-1])
    gaps = []
    for ln in vert:  # a vertical mark runs from 3 mm to 10 mm beyond the trim's top or bottom
        lo, hi = sorted((ln[0][1], ln[1][1]))
        gaps.append(trim[1] - hi if hi <= trim[1] else lo - trim[3])
    for ln in horiz:
        lo, hi = sorted((ln[0][0], ln[1][0]))
        gaps.append(trim[0] - hi if hi <= trim[0] else lo - trim[2])
    return trim, {"marks": 8, "columns": xs, "rows": ys, "lengths": sorted(round(length(ln), 3) for ln in marks),
                  "gaps": sorted(round(g, 3) for g in gaps)}


def length(ln):
    return ((ln[0][0] - ln[1][0]) ** 2 + (ln[0][1] - ln[1][1]) ** 2) ** 0.5


def bar(page):
    """The 100 mm bar as drawn: its length and its ticks' positions (mm)."""
    ls = lines(page, BAR_W)
    rule = [ln for ln in ls if abs(ln[0][1] - ln[1][1]) < 0.01 and length(ln) > 50]
    ticks = sorted(ln[0][0] for ln in ls if abs(ln[0][0] - ln[1][0]) < 0.01)
    if len(rule) != 1:
        return None
    (x0, y), (x1, _) = rule[0]
    return {"length": round(abs(x1 - x0), 3), "y": round(y, 3), "x": round(min(x0, x1), 3),
            "ticks": [round(t - min(x0, x1), 3) for t in ticks]}


def outline(page, tw, th):
    """The back's trim from its outline, the inner edge of a 0.15 mm stroke round the card: (left, top, right,
    bottom)."""
    ls = lines(page, OUTLINE_W)
    vert = sorted({round(ln[0][0], 3) for ln in ls if abs(ln[0][0] - ln[1][0]) < 0.01 and abs(length(ln) - th) < 1})
    horiz = sorted({round(ln[0][1], 3) for ln in ls if abs(ln[0][1] - ln[1][1]) < 0.01 and abs(length(ln) - tw) < 1})
    if len(vert) != 2 or len(horiz) != 2:
        return None
    h = OUTLINE_W / 2
    return (vert[0] + h, horiz[0] + h, vert[1] - h, horiz[1] - h)


def raster(page, dpi=DPI):
    pix = page.get_pixmap(dpi=dpi, colorspace=pymupdf.csGRAY, alpha=False)
    return np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width)


def ink_inside(img, trim, dpi=DPI, inset=0.1):
    """How far the ink inside a trim stays from each of its edges (mm): left, top, right, bottom."""
    k = dpi / 25.4
    x0, y0, x1, y1 = (int(round((v + s) * k)) for v, s in zip(trim, (inset, inset, -inset, -inset)))
    region = img[y0:y1, x0:x1] < 235
    ys, xs = np.nonzero(region)
    if not len(xs):
        return None
    return (round(xs.min() / k + inset, 2), round(ys.min() / k + inset, 2),
            round((x1 - x0 - 1 - xs.max()) / k + inset, 2), round((y1 - y0 - 1 - ys.max()) / k + inset, 2))


def bar_on_raster(img, b, dpi=DPI):
    """The bar's ink, end to end along its rule (mm): 100 mm and its end ticks' stroke."""
    k = dpi / 25.4
    row = img[int(round(b["y"] * k)) - 1:int(round(b["y"] * k)) + 2, :].min(axis=0) < 128
    xs = np.nonzero(row)[0]
    xs = xs[(xs > (b["x"] - 2) * k) & (xs < (b["x"] + BAR + 2) * k)]
    return round((xs.max() - xs.min() + 1) / k, 3) if len(xs) else None


def qr_text(img, trim, dpi=DPI):
    """The QR code read from the front's left panel."""
    k = dpi / 25.4
    x0, y0, x1, y1 = int(trim[0] * k), int((trim[1] + trim[3]) / 2 * k), int((trim[0] + 70) * k), int(trim[3] * k)
    crop = cv2.resize(img[y0:y1, x0:x1], None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)
    text, _, _ = cv2.QRCodeDetector().detectAndDecode(crop)
    return text


def spans(page):
    """Every text span on a page: (text, font name)."""
    out = []
    for blk in page.get_text("dict")["blocks"]:
        for ln in blk.get("lines", []):
            out += [(s["text"], s["font"]) for s in ln["spans"]]
    return out


GUIDES = """() => [...document.querySelectorAll('.tt-s1 .tt-guide')].map(g => { const r = g.getBoundingClientRect();
  return [r.left, r.top, r.right, r.bottom].map(v => v * 25.4 / 96); })"""


def fonts_ready(pg):
    """As the Print button does: every character on the sheets in its font, then the fonts settled."""
    pg.evaluate("""async () => { const text = [...document.querySelectorAll('.sheet')].map(s => s.textContent).join('');
      const faces = ['"LXGW WenKai TC"', '"LXGW WenKai"', '"Noto Sans"'];
      await Promise.all(faces.flatMap(f => ['400', '700'].map(w => document.fonts.load(`${w} 16px ${f}`, text)
        .catch(() => {})))); await document.fonts.ready; }""")


def pdf(pg, path):
    pg.emulate_media(media="print")
    pg.wait_for_timeout(150)
    data = pg.pdf(prefer_css_page_size=True, print_background=True)
    guides = pg.evaluate(GUIDES)
    pg.emulate_media(media="screen")
    open(path, "wb").write(data)
    return pymupdf.open(path), guides


def main():
    os.makedirs(OUT, exist_ok=True)
    tw, th = card.trim()
    sc, url = set(card.mainland_chars()), card.URL
    base = serve()
    report = {"trim_mm": [tw, th], "tray_mm": list(card.tray()), "runs": []}
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for lang, d in LANGS.items():
            for paper, (pw, ph) in PAPERS.items():
                who = "%s %s" % (lang, paper)
                ctx = browser.new_context(viewport={"width": 1280, "height": 900})  # empty storage
                pg = ctx.new_page()
                errors = []
                pg.on("pageerror", lambda e, errors=errors: errors.append(str(e)))
                pg.goto(base + d + "rules-card.html", wait_until="networkidle")
                fonts_ready(pg)
                if paper == "letter":
                    pg.screenshot(path=os.path.join(OUT, "%s-screen.png" % lang), full_page=True)
                got = pg.evaluate("() => document.querySelector('.cardband').dataset.paper")
                check("%s: with nothing kept, the paper is %s" % (lang, DEFAULT[lang]), got == DEFAULT[lang], got)
                if paper != DEFAULT[lang]:
                    pg.check("input[name=paper][value=%s]" % paper)
                    kept = pg.evaluate("() => localStorage.getItem('xq-card-paper')")
                    check("%s: the paper chosen is kept" % who, kept == paper, str(kept))
                run = {"lang": lang, "paper": paper}
                doc, guides = pdf(pg, os.path.join(OUT, "%s-%s.pdf" % (lang, paper)))
                sizes = [(pp.rect.width * PT, pp.rect.height * PT) for pp in doc]
                run["pages_mm"] = [[round(a, 2), round(b, 2)] for a, b in sizes]
                check("%s: two pages, each %s × %s mm" % (who, pw, ph), len(doc) == 2 and all(
                    abs(a - pw) < TOL and abs(b - ph) < TOL for a, b in sizes), str(run["pages_mm"]))
                if len(doc) != 2:
                    continue
                front, back = doc[0], doc[1]
                trim, marks = crop_marks(front)
                run["crop_marks"] = marks
                check("%s: eight crop marks, 7 mm long, 3 mm outside the trim" % who, trim and all(
                    abs(v - MARK) < 0.05 for v in marks["lengths"]) and all(abs(g - GAP) < 0.05 for g in marks["gaps"]),
                    json.dumps(marks))
                if not trim:
                    continue
                w, h = trim[2] - trim[0], trim[3] - trim[1]
                off = ((trim[0] - (pw - trim[2])) / 2, (trim[1] - (ph - trim[3])) / 2)
                run["front_trim_mm"] = {"box": [round(v, 3) for v in trim], "size": [round(w, 3), round(h, 3)],
                                        "off_center": [round(v, 3) for v in off]}
                check("%s: the trim between the marks is the board's %d × %d mm" % (who, tw, th),
                      abs(w - tw) <= TOL and abs(h - th) <= TOL, "%.3f × %.3f mm" % (w, h))
                check("%s: the front centered on the page" % who, max(map(abs, off)) <= TOL,
                      "%.3f, %.3f mm off" % off)
                b = bar(front)
                img = raster(front)
                seen = bar_on_raster(img, b) if b else None
                run["bar"] = dict(b or {}, raster_mm=seen)
                check("%s: the bar is 100 mm, its ticks 10 mm apart" % who, b and abs(b["length"] - BAR) <= TOL and len(
                    b["ticks"]) == 11 and all(abs(t - 10 * i) < 0.05 for i, t in enumerate(b["ticks"])), json.dumps(b))
                check("%s: the bar's ink end to end is 100 mm (and its end ticks' stroke) at %d dpi" % (who, DPI),
                      seen is not None and abs(seen - BAR - BAR_W) <= TOL, "%s mm" % seen)
                text = qr_text(img, trim)
                run["qr"] = text
                check("%s: the QR code reads %s" % (who, url), text == url, repr(text))
                inner = ink_inside(img, trim)
                run["front_ink_from_trim_mm"] = inner
                bt = outline(back, tw, th)
                if not bt:
                    check("%s: the back's outline is drawn round its trim" % who, False)
                    continue
                run["back_trim_mm"] = [round(v, 3) for v in bt]
                short = (pw - bt[2], bt[1], pw - bt[0], bt[3])  # flipped on the short edge, seen from the front
                long_ = (bt[0], ph - bt[3], bt[2], ph - bt[1])  # flipped on the long edge
                miss = [round(max(abs(a - c) for a, c in zip(f, trim)), 3) for f in (short, long_)]
                run["back_behind_front_mm"] = {"short_edge": miss[0], "long_edge": miss[1]}
                check("%s: the back's trim lands behind the front's, flipped on either edge" % who,
                      max(miss) <= TOL and abs(bt[2] - bt[0] - tw) <= TOL and abs(bt[3] - bt[1] - th) <= TOL,
                      "%.3f mm on the short edge, %.3f on the long" % tuple(miss))
                gap = ink_inside(raster(back), bt)
                run["back_ink_from_trim_mm"] = gap
                check("%s: nothing on the back within %d mm of its trim" % (who, INSIDE), gap and min(gap) >= INSIDE,
                      "left %.2f, top %.2f, right %.2f, bottom %.2f mm" % gap if gap else "no ink")
                fonts = sorted({f[3].split("+")[-1] for pp in doc for f in pp.get_fonts()})
                run["fonts"] = fonts
                check("%s: every glyph from the site's fonts" % who,
                      all(f.startswith(("LXGWWenKai", "NotoSans")) for f in fonts), ", ".join(fonts))
                drawn = spans(front) + spans(back)
                simp = {f for t, f in drawn if t.strip() and set(t.strip()) <= sc and any(c in t for c in "军话谱")}
                trad = {f for t, f in drawn if t.strip() in ("將軍", "廣東話", "記譜")}
                check("%s: the Simplified words in the mainland cut, the Traditional in the TC cut" % who,
                      simp and trad and all("WenKai-" in f or f.endswith("WenKai") for f in simp)
                      and all("WenKaiTC" in f for f in trad), "simplified %s, traditional %s" % (simp, trad))
                g = sorted(guides)
                run["guides_mm"] = [[round(v, 2) for v in r] for r in g]
                check("%s: the re-feed arrows in the short-edge margins, clear of the edge, marks and trim" % who,
                      len(g) == 2 and g[0][0] >= 5 and g[0][2] <= trim[0] - 10 and g[1][0] >= trim[2] + 10
                      and g[1][2] <= pw - 5 and all(trim[1] < r[1] and r[3] < trim[3] for r in g), json.dumps(g))
                for i, side in enumerate(("front", "back")):
                    doc[i].get_pixmap(dpi=150).save(os.path.join(OUT, "%s-%s-%s.png" % (lang, paper, side)))
                # the back moved through the page's own fields: exactly that far, the front where it was; kept
                pg.fill("#backX", str(NUDGE[0]))
                pg.fill("#backY", str(NUDGE[1]))
                moved, _ = pdf(pg, os.path.join(OUT, "%s-%s-moved.pdf" % (lang, paper)))
                mt, mb = crop_marks(moved[0])[0], outline(moved[1], tw, th)
                if mt and mb:
                    shift = (mb[0] - bt[0], mb[1] - bt[1], mb[2] - bt[2], mb[3] - bt[3])
                    run["moved"] = {"set": list(NUDGE), "back_shift_mm": [round(v, 3) for v in shift],
                                    "front_shift_mm": round(max(abs(a - c) for a, c in zip(mt, trim)), 3)}
                    check("%s: Move the back %+g right, %+g up moves the back exactly so, and the front not" % (
                        who, *NUDGE), all(abs(s - NUDGE[0]) < 0.05 for s in shift[0::2]) and all(
                        abs(s + NUDGE[1]) < 0.05 for s in shift[1::2]) and run["moved"]["front_shift_mm"] < 0.05,
                        json.dumps(run["moved"]))
                else:
                    check("%s: Move the back: the moved print measured" % who, False, "marks or outline not found")
                kept = pg.evaluate("() => localStorage.getItem('xq-card-back')")
                pg.reload(wait_until="networkidle")
                shown = pg.evaluate("""() => [document.getElementById('backX').value, document.getElementById('backY')
                  .value, getComputedStyle(document.querySelector('.cardband')).getPropertyValue('--back-x').trim()]""")
                check("%s: how far the back moves is kept, and shown again" % who,
                      json.loads(kept or "null") == {"x": NUDGE[0], "y": NUDGE[1]} and shown[:2] == [
                          str(NUDGE[0]), str(NUDGE[1])] and shown[2] == "%gmm" % NUDGE[0], "%s %s" % (kept, shown))
                pg.fill("#backX", "40")
                far = pg.evaluate("() => JSON.parse(localStorage.getItem('xq-card-back')).x")
                check("%s: the back moves 25 mm at most" % who, far == 25, str(far))
                check("%s: no script errors" % who, not errors, "; ".join(errors))
                report["runs"].append(run)
                ctx.close()
        browser.close()
    report["checks"] = results
    with open(os.path.join(OUT, "report.json"), "w", encoding="utf-8") as fh:
        fh.write(json.dumps(report, ensure_ascii=False, indent=1) + "\n")
    bad = [r for r in results if not r["ok"]]
    print("card-check: %d passed, %d failed (out/card/report.json)" % (len(results) - len(bad), len(bad)))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
