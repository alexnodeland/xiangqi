"""The table talk card that lives in the board's lid (docs/rules-card.html, printed through docs/css/card.css).

Two sides, landscape, cut to lie in the lid's open tray with about a millimeter clear all round. The front is table
talk in English, Mandarin (Simplified, pinyin) and Cantonese (Traditional, Jyutping), with a QR code to the site; the
back, "Calling moves", is how to say a move aloud (piece, file, way, number), with the direction words and the numbers
one to nine in both languages. The card is trilingual by design, so it is the same on every language's page.

    import card; card.trim()       # the cut size in whole millimeters, from src/board.py's tray
    card.with_card(page)           # rules-card.html with both sides written between their markers (src/i18n.py)

Every Chinese word and every reading comes from data/set.json (the talk, the move record's words and numbers, the
pieces, and the card's own headings and names of the two languages), and so does the talk's English; the card's own
English captions (the parts of a move, the two notes on files and distances, the example's caption) are written
here. The size comes from src/board.py's constants, read without running FreeCAD; the QR code is made by segno
(pinned wherever src/i18n.py runs). docs/css/card.css holds the same size, and tests/test_card.py holds the two
together. src/card_check.py prints the page in Chromium and measures the PDF (`just card-check`).
"""

import ast
import html
import json
import os
import re
import unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = "https://xiangqi.alexnodeland.com/"
URL_SHOWN = "xiangqi.alexnodeland.com"
CLEAR = 1.0  # aimed-for clearance each side in the tray (mm)
QR_MM = 19.0  # the QR symbol's side, its quiet zone outside it
STARTS = ("<!-- card front: src/card.py writes the card's front here, from data/set.json and src/board.py -->",
          "<!-- card back: src/card.py writes the card's back here -->")
ENDS = ("<!-- /card front -->", "<!-- /card back -->")
SLANT, STRAIGHT = "馬八進七", "兵三進一"  # black's horse (Screen horses), red's soldier (the immortal points the way)
ROLES = ("piece", "on file", "which way", "to file")
TRAY_NAMES = ("BX", "BY", "SEAM", "WALL", "RIVER_WALL", "FAR_WALL")


def board():
    """src/board.py's tray constants, read from its source (it runs only inside FreeCAD)."""
    out = {}
    for node in ast.parse(open(os.path.join(ROOT, "src", "board.py"), encoding="utf-8").read()).body:
        if not isinstance(node, ast.Assign):
            continue
        for t in node.targets:
            pairs = zip(t.elts, node.value.elts) if isinstance(t, ast.Tuple) and isinstance(node.value, ast.Tuple) \
                else [(t, node.value)]
            for a, b in pairs:
                if isinstance(a, ast.Name) and a.id in TRAY_NAMES:
                    out[a.id] = float(ast.literal_eval(b))
    missing = [n for n in TRAY_NAMES if n not in out]
    if missing:
        raise ValueError("src/board.py no longer assigns %s" % ", ".join(missing))
    return out


def tray():
    """The lid's open tray (mm): its width inside the two side walls, and its depth from the river wall to the far
    wall."""
    b = board()
    return 2 * (b["BX"] - b["WALL"]), (b["BY"] - b["FAR_WALL"]) - (b["SEAM"] + b["RIVER_WALL"])


def trim():
    """The card's cut size (mm): the tray less CLEAR each side, to the nearest whole millimeter, which must leave
    0.8 to 1.2 mm each side."""
    out = []
    for inside in tray():
        size = round(inside - 2 * CLEAR)
        if not 0.8 <= (inside - size) / 2 <= 1.2:
            raise ValueError("a %d mm card leaves %.2f mm each side in a %.1f mm tray" % (size, (inside - size) / 2,
                                                                                          inside))
        out.append(size)
    return tuple(out)


def data():
    return json.load(open(os.path.join(ROOT, "data", "set.json"), encoding="utf-8"))


def words(d=None):
    """What the card says, from data/set.json, checked for the shape its layout is drawn for."""
    d = d or data()
    note = d["notation"]
    marks = {w["text"] for w in note["words"]} | {n["text"] for n in note["numerals"]}
    talk = [(x["en"], x["mandarin"][0], x["mandarin"][1], x["cantonese"][0], x["cantonese"][1]) for x in d["talk"]]
    moves = [t for t in talk if len(t[3]) == 4 and set(t[3][1:]) <= marks]  # a move: a piece, then the record's words
    rows = [t for t in talk if t not in moves]
    if len(moves) != 1 or len(rows) != 7:
        raise ValueError("the card's front is laid out for seven phrases and one move; data/set.json's talk has %d "
                         "phrases and %d moves" % (len(rows), len(moves)))
    first = moves[0]
    py, jp = first[2].split(), first[4].split()
    if not len(py) == len(jp) == len(first[1]) == 4:
        raise ValueError("the first move: four characters, a reading each: %r" % (first,))
    way = {w["text"]: w for w in note["words"]}
    ways = [(w["role"], w["text"], w["simp"], w["pinyin"], w["jyutping"]) for w in note["words"]
            if w["role"] in ("forward", "back", "across")]
    nums = [(n["text"], n["pinyin"], n["jyutping"]) for n in note["numerals"]]
    num = {t: (p, j) for t, p, j in nums}
    piece = {}  # a piece's character as printed (traditional) -> (simplified, pinyin, Jyutping, side)
    for pc in d["pieces"]:
        for side in ("red", "black"):
            x = pc[side]
            piece.setdefault(x["trad"], (x["simp"], x["pinyin"], x["jyutping"], side))

    def move(m):
        """A four-character move -> (simplified, pinyin syllables, Jyutping syllables)."""
        p, frm, w, to = m
        return (piece[p][0] + frm + way[w]["simp"] + to, [piece[p][1], num[frm][0], way[w]["pinyin"], num[to][0]],
                [piece[p][2], num[frm][1], way[w]["jyutping"], num[to][1]])

    if move(first[3]) != (first[1], py, jp):
        raise ValueError("the first move's readings aren't its piece's, numbers' and way's: %r" % (move(first[3]),))
    openings = " ".join(o["en"] for o in d["openings"])
    if SLANT not in openings or STRAIGHT not in openings:
        raise ValueError("the back's examples are moves from the set's openings: %s, %s" % (SLANT, STRAIGHT))
    if piece[SLANT[0]][3] != "black" or piece[STRAIGHT[0]][3] != "red":
        raise ValueError("the back's examples are black's horse and red's soldier")
    return {"rows": rows, "first": first, "py": py, "jp": jp, "ways": ways, "nums": nums,
            "slant": (SLANT,) + move(SLANT), "card": d["card"]}


def qr():
    """The QR code to the site: segno's symbol as one SVG path (a run of dark modules a rectangle), and its measures."""
    import segno
    code = segno.make(URL, error="m", micro=False)
    rows = [list(r) for r in code.matrix_iter(scale=1, border=4)]
    n = len(rows)
    d = []
    for y, row in enumerate(rows):
        x = 0
        while x < n:
            if row[x]:
                x0 = x
                while x < n and row[x]:
                    x += 1
                d.append("M%d %dh%dv1h-%dz" % (x0, y, x - x0, x - x0))
            else:
                x += 1
    module = QR_MM / (n - 8)
    return "".join(d), {"version": code.version, "error": code.error, "modules": n - 8, "side": n,
                        "module_mm": round(module, 4), "with_quiet_zone_mm": round(module * n, 3)}


e = html.escape
SC, TC = 'lang="zh-Hans"', 'lang="zh-Hant"'


def cell(text, reading, simplified):
    return ('<div class="tt-c"><span class="tt-w%s" %s>%s</span><span class="tt-rd">%s</span></div>'
            % (" tt-sc" if simplified else "", SC if simplified else TC, e(text), e(reading)))


def header(w):
    m, c = w["card"]["mandarin"], w["card"]["cantonese"]
    return ['<div class="tt-h tt-hen"><span class="tt-name">English</span><span class="tt-cap">&nbsp;</span></div>',
            '<div class="tt-h"><span class="tt-name">%s</span><span class="tt-hz tt-sc" %s>%s</span>'
            '<span class="tt-cap">%s</span></div>' % (e(m["en"]), SC, e(m["simp"]), e(m["script"])),
            '<div class="tt-h"><span class="tt-name">%s</span><span class="tt-hz" %s>%s</span>'
            '<span class="tt-cap">%s</span></div>' % (e(c["en"]), TC, e(c["trad"]), e(c["script"]))]


def title(side):
    return ('<div class="tt-head"><p class="tt-title">%s</p><p class="tt-sub"><span class="tt-sc" %s>%s</span>'
            '<span class="tt-dot" aria-hidden="true">·</span><span %s>%s</span></p></div>'
            % (e(side["en"]), SC, e(side["simp"]), TC, e(side["trad"])))


def front(w):
    en, sc, py, tc, jp = w["first"]
    ruby = ['<span class="tt-lab">Mandarin</span>'] + ['<span class="tt-py">%s</span>' % e(s) for s in w["py"]]
    ruby += ['<span class="tt-lab"></span>'] + ['<span class="tt-ch" %s>%s</span>' % (TC, e(c)) for c in tc]
    ruby += ['<span class="tt-lab">Cantonese</span>'] + ['<span class="tt-jp">%s</span>' % e(s) for s in w["jp"]]
    ledger = header(w)
    for en_, sc_, py_, tc_, jp_ in w["rows"]:
        ledger += ['<div class="tt-c tt-en">%s</div>' % e(en_), cell(sc_, py_, True), cell(tc_, jp_, False)]
    path, info = qr()
    return (
        '<div class="ttc tt-front" lang="en" data-i18n-skip data-cc="off">'
        '<div class="tt-panel">%s'
        '<div class="tt-move"><p class="tt-lead">%s</p><div class="tt-ruby">%s</div></div>'
        '<div class="tt-qr" style="--qr:%s;--qz:%s"><svg class="tt-qrc" viewBox="0 0 %d %d" '
        'shape-rendering="crispEdges" aria-hidden="true" focusable="false"><path d="%s"/></svg><div class="tt-qt">'
        '<span class="tt-lead">Rules, '
        'pieces and lessons</span><span class="tt-url">%s</span></div></div></div>'
        '<div class="tt-rule"></div><div class="tt-ledger">%s</div></div>'
        % (title(w["card"]["front"]), e(en), "".join(ruby), info["with_quiet_zone_mm"], round(info["module_mm"] * 4, 3),
           info["side"], info["side"], path, e(URL_SHOWN), "".join(ledger)))


def back(w, size):
    tw, th = size
    k = lambda t: '<span class="tt-k" %s>%s</span>' % (TC, e(t))  # noqa: E731
    slots = "".join('<span class="tt-ch" %s>%s</span>' % (TC, e(c)) for c in w["first"][3])
    slots += "".join('<span class="tt-role">%s</span>' % e(r) for r in ROLES)
    first, last = w["nums"][0][0], w["nums"][-1][0]
    rules = ('<div class="tt-rules"><p>Files run %s to %s from each player\'s own right, as printed behind each back '
             'rank.</p><p>After %s or %s, a chariot, cannon, soldier or general moves that many points: %s is one '
             'point forward. A horse, elephant or advisor lands on that file, like the horse at right.</p></div>'
             % (k(first), k(last), k(w["ways"][0][1]), k(w["ways"][1][1]), k(STRAIGHT)))
    ledger = header(w)
    for role, tc, sc, py, jp in w["ways"]:
        ledger += ['<div class="tt-c tt-en">%s</div>' % e(role), cell(sc, py, True), cell(tc, jp, False)]
    slant, sc, py, jp = w["slant"]
    ledger.append('<div class="tt-c tt-en tt-ex"><span>black\'s horse,</span><span>file 8 forward</span>'
                  '<span>to file 7</span></div>')
    for chars, syls, simplified in ((sc, py, True), (slant, jp, False)):
        ledger.append('<div class="tt-c"><div class="tt-mv%s">%s%s</div></div>' % (
            "" if simplified else " tt-mvt",
            "".join('<span class="tt-mc%s" %s>%s</span>' % (" tt-sc" if simplified else "", SC if simplified else TC,
                                                             e(c)) for c in chars),
            "".join('<span class="tt-mr">%s</span>' % e(x) for x in syls)))
    nums = ['<span class="tt-lab">Mandarin</span>'] + ['<span class="tt-py">%s</span>' % e(p) for _, p, _ in w["nums"]]
    nums += ['<span class="tt-lab tt-mid">one to nine</span>'] + ['<span class="tt-n" %s>%s</span>' % (TC, e(t))
                                                                   for t, _, _ in w["nums"]]
    nums += ['<span class="tt-lab">Cantonese</span>'] + ['<span class="tt-jp">%s</span>' % e(j)
                                                         for _, _, j in w["nums"]]
    # the back's outline, on its trim (its inner edge the trim's): cut on the front's marks, a back printed true loses
    # it, and one printed off keeps it along the edges it moved from, showing how far (the page says how to read it)
    outline = ('<svg class="tt-outline" viewBox="0 0 %d %d" preserveAspectRatio="none" aria-hidden="true" '
               'focusable="false"><rect x="-0.075" y="-0.075" width="%.2f" height="%.2f"/></svg>'
               % (tw, th, tw + 0.15, th + 0.15))
    return (
        '<div class="ttc tt-back" lang="en" data-i18n-skip data-cc="off">'
        '<div class="tt-panel">%s<div class="tt-anat"><p class="tt-lead">a move in four characters</p>'
        '<div class="tt-slots">%s</div></div>%s</div>'
        '<div class="tt-rule"></div><div class="tt-right"><div class="tt-ledger tt-ways">%s</div>'
        '<div class="tt-nums">%s</div></div>%s</div>'
        % (title(w["card"]["back"]), slots, rules, "".join(ledger), "".join(nums), outline))


def blocks(d=None):
    """The two sides' markup: (front, back)."""
    w = words(d)
    return front(w), back(w, trim())


def with_card(page):
    """rules-card.html with each side written between its markers; a page without them is returned as it is."""
    if STARTS[0] not in page:
        return page
    for start, end, block in zip(STARTS, ENDS, blocks()):
        a, b = page.index(start) + len(start), page.index(end)
        page = page[:a] + block + page[b:]
    return page


def mainland_chars(d=None):
    """The characters the card sets in Simplified (lang="zh-Hans"), which it draws from the mainland-standard cut of
    LXGW WenKai on every language's page (src/fonts.py cuts them for each)."""
    text = "".join(re.findall(r'<span class="[^"]*tt-sc[^"]*" lang="zh-Hans">([^<]*)</span>', "".join(blocks(d))))
    return "".join(sorted({c for c in text if unicodedata.category(c) == "Lo"}))
