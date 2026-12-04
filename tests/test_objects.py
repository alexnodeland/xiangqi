"""The set as objects standing on the page (DIRECTION.md, "Objects on the substrate"): one light for every object,
live or rendered, so their shadows agree across the page and a still gives way to its live view without a jump; and
each still's files, the object and its shadow, are there and small."""

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"


def rig_of_objects_py():
    src = (ROOT / "render" / "objects.py").read_text(encoding="utf-8")
    m = re.search(r'RIG = \{"key": \(([^)]*)\), "fill": \(([^)]*)\), "rim": \(([^)]*)\)', src)
    return [tuple(float(x) for x in g.split(",")) for g in m.groups()]


def test_one_light_for_every_object():
    """render/objects.py's RIG is loops.js's (every live object on the landing page, js/story.js) and play3d.js's."""
    key, fill, rim = rig_of_objects_py()
    loops = (DOCS / "js" / "loops.js").read_text(encoding="utf-8")
    m = re.search(r"export const RIG = \{ key: \[([^\]]*)\], fill: \[([^\]]*)\], rim: \[([^\]]*)\]", loops)
    assert [tuple(float(x) for x in g.split(",")) for g in m.groups()] == [key, fill, rim]
    play3d = (DOCS / "js" / "play3d.js").read_text(encoding="utf-8")
    assert "const RIG = [[key, %s, %s], [fill, %s, %s], [rim, %s, %s]];" % (*key[:2], *fill[:2], *rim[:2]) in play3d
    lights = ("new THREE.DirectionalLight(0xffffff, %s), fill = new THREE.DirectionalLight(0xfff1e2, %s), "
              "rim = new THREE.DirectionalLight(0xffffff, %s)") % (key[2], fill[2], rim[2])
    assert lights in play3d


def test_a_loops_clear_camera_is_its_stills():
    """A loop standing on the page is seen from the camera its still was rendered from."""
    src = (ROOT / "render" / "objects.py").read_text(encoding="utf-8")
    loops = (DOCS / "js" / "loops.js").read_text(encoding="utf-8")
    m = re.search(r'CLEAR_CAMERA = \{"explode": \(\(([^)]*)\), \(([^)]*)\)\)\}', src)
    loc, tgt = [[float(x) for x in g.split(",")] for g in m.groups()]
    m = re.search(r"clearCamera: \[\[([^\]]*)\], \[([^\]]*)\], 55\]", loops)
    assert [[float(x) for x in g.split(",")] for g in m.groups()] == [loc, tgt]


def test_every_still_has_its_object_and_shadow_and_is_small():
    """Each of the story's stills the landing page names is on disk with its shadow's mask, the two under 110 kB, and
    site.css masks that shadow; src/story_posters.py draws them from the states the page names."""
    css = (DOCS / "css" / "site.css").read_text(encoding="utf-8")
    shots = set()
    for page in ("index.html", "zh-hant/index.html", "zh-hans/index.html", "yue/index.html"):
        html = (DOCS / page).read_text(encoding="utf-8")
        shots |= set(re.findall(r'(?:src|data-src)="(?:\.\./)?img/story/(s\d+)\.webp"', html))
    assert len(shots) >= 8, shots
    for shot in shots:
        obj, shadow = DOCS / "img" / "story" / (shot + ".webp"), DOCS / "img" / "story" / (shot + "-shadow.webp")
        assert obj.exists() and shadow.exists(), shot
        assert obj.stat().st_size + shadow.stat().st_size < 110_000, shot
        url = "url(../img/story/%s-shadow.webp)" % shot
        assert ".poster.%s i{-webkit-mask-image:%s;mask-image:%s}" % (shot, url, url) in css, shot
    gen = (ROOT / "src" / "story_posters.py").read_text(encoding="utf-8")
    # the live renderer's own frames: their shadows need no floor or gain (Blender's do: render/objects.py)
    assert "stand(canvas, { shot, mats" in gen and '{"shot": "story", "frames"' in gen
    assert '"--floor", "0", "--gain", "1"' in gen


def test_story_waits_for_a_fast_line_and_motion():
    """The landing page's story loads nothing more with reduced motion or a slow or saving connection, imports
    three.js and the models only by a dynamic import, and the scroll is its only clock (no timer drives the set)."""
    src = (DOCS / "js" / "story.js").read_text(encoding="utf-8")
    assert "if (!reduced && !slow())" in src
    assert "conn.saveData" in src and "(2g|3g)" in src
    # (statically, only the store's one reader, js/saved.js: a few lines every page loads)
    assert re.findall(r"^import\b.*$", src, re.M) == [m for m in re.findall(r"^import\b.*$", src, re.M)
                                                       if re.search(r'from "\./saved\.js\?v=[0-9a-f]+";$', m)], \
        "three.js and the models only by a dynamic import"
    assert len(re.findall(r"^import\b", src, re.M)) == 1
    assert "setInterval" not in src and not re.search(r"performance\.now\(\)[^\n]*frame\(", src)
    assert json.loads((DOCS / "data" / "studio.json").read_text(encoding="utf-8"))["themes"]


def test_the_story_draws_its_light_models():
    """The landing page's set is drawn from the light models (src/lite_models.py, docs/models/lite: a few hundred
    thousand triangles a pass, not 3.5 million), each made from the full model as it is now (lite.json records its
    sha-256, so a full model remade by `just site` without `just lite` fails here), every piece and the board, each
    with fewer triangles; the chariot taken apart is the full sliced one. The Build page's three loops of the whole set
    are drawn from them too (2026-12-02: 5.7 MB of models a full scroll, now 2.1)."""
    import hashlib
    lite = DOCS / "models" / "lite"
    rec = json.loads((lite / "lite.json").read_text(encoding="utf-8"))
    kinds = ["general", "advisor", "elephant", "chariot", "horse", "canon", "soldier"]
    assert sorted(rec) == sorted(["board"] + ["%s-%s" % (s, k) for s in ("red", "black") for k in kinds])
    for name, r in rec.items():
        full = (DOCS / "models" / (name + ".glb")).read_bytes()
        stale = "%s changed since its light model: just lite" % name
        assert r["source"] == "sha256:" + hashlib.sha256(full).hexdigest(), stale
        assert (lite / (name + ".glb")).exists(), name
        before, after = r["triangles"]
        assert after < before, name
    assert sum(r["triangles"][1] for r in rec.values()) < 0.3 * sum(r["triangles"][0] for r in rec.values())
    loops = (DOCS / "js" / "loops.js").read_text(encoding="utf-8")
    assert 'const lite = name => model("lite/" + name);' in loops
    story = loops[loops.index("  story: {"):loops.index('  "anatomy-side": {')]
    assert 'lite("board")' in story and "lite(`${c.side}-" in story and 'model("' not in story
    assert "printed(\"red\"" in story
    # and the Build page's fold, flyover and settling set: the board and every piece light (the turning piece and the
    # chariot taken apart, seen close, stay full)
    for loop, nxt in (("fold", "flyover"), ("flyover", "assemble"), ("assemble", "explode")):
        shot = loops[loops.index("  %s: {" % loop):loops.index("  %s: {" % nxt)]
        assert shot.count('lite("board")') == 1 and shot.count("await lite(`$") == 1, loop
        assert "await model(" not in shot, loop
    turning = loops[loops.index('  "anatomy-side": {'):]
    assert 'model("black-chariot")' in turning


def test_the_explode_is_the_print():
    """The explode is the chariot as the printer makes it (Alex, 2026-12-01): src/slice_pieces.py cuts it at the two
    print pauses src/pieces.py makes (and its build report records, where built), into three sections; loops.js PRINTED
    and render/objects.py's still part them the same way, with the steel disc and the magnet, and the site's models
    carry the three sections, each part named as the piece's own."""
    src = (ROOT / "src" / "slice_pieces.py").read_text(encoding="utf-8")
    loops = (DOCS / "js" / "loops.js").read_text(encoding="utf-8")
    objs = (ROOT / "render" / "objects.py").read_text(encoding="utf-8")
    pauses = tuple(float(x) for x in re.search(r"PAUSES = \(([\d.]+), ([\d.]+)\)", src).groups())
    assert pauses == tuple(float(x) for x in re.search(r"pauses: \[([\d.]+), ([\d.]+)\]", loops).groups())
    report = ROOT / "out" / "pieces" / "report.json"
    if report.exists():
        assert sorted(json.loads(report.read_text())["print_pauses_mm"].values()) == list(pauses)
    js_block, py_block = loops.split("apart: {")[1].split("}")[0], objs.split("APART = {")[1].split("}")[0]
    num = r"([\d.-]+), ([\d.-]+)"
    apart_js = {k: (float(a), float(b)) for k, a, b in re.findall(r"(s1|s2|s3|disc|magnet): \[%s\]" % num, js_block)}
    apart_py = {k: (float(a), float(b)) for k, a, b in re.findall(r'"(s1|s2|s3|disc|magnet)": \(%s\)' % num, py_block)}
    assert apart_js == apart_py and len(apart_js) == 5, (apart_js, apart_py)
    for side in ("red", "black"):
        glb = (DOCS / "models" / ("%s-chariot-sliced.glb" % side)).read_bytes()
        n = int.from_bytes(glb[12:16], "little")
        nodes = [nd.get("name", "") for nd in json.loads(glb[20:20 + n])["nodes"]]
        assert {"s1", "s2", "s3"} <= set(nodes), nodes
        for part in ("body", "text", "disc", "glyph", "bottom"):
            assert any(re.match(r"%s-chariot-%s([._]?\d+)?$" % (side, part), x) for x in nodes), (side, part)


def test_the_prints_and_the_loops_stand_on_the_build_page():
    """Build's five prints (its first chapter, print.html) are render/objects.py's stills of them (each drawn in from
    its own render's camera, CROP), and its fold, flyover and settling set (the chapter on the case, build-case.html)
    are loops standing on the page (.obj[data-shot]) whose stills are the live renderer's own frames
    (src/story_posters.py LOOPS: the frame js/story.js starts each from, from the clear camera loops.js gives it); each
    still with its shadow's mask, small, and masked by build.css."""
    html = (DOCS / "print.html").read_text(encoding="utf-8")
    case = (DOCS / "build-case.html").read_text(encoding="utf-8")
    css = (DOCS / "css" / "build.css").read_text(encoding="utf-8")
    objs = (ROOT / "render" / "objects.py").read_text(encoding="utf-8")
    prints = re.findall(r'<i class="sq-sh ([a-z-]+)"></i><img src="img/obj/([a-z-]+)\.webp"', html)
    assert len(prints) == 5 and all(a == b for a, b in prints), prints
    crop = re.search(r"^CROP = \{(.*?)^\}", objs, re.M | re.S).group(1)
    for shot, _ in prints:
        assert '"%s": (' % shot in crop, shot
        assert 'shot == "%s"' % shot in objs or '"%s"' % shot in objs.split("for shot in SHOTS:")[1], shot
    loops = re.findall(r'data-shot="(fold|flyover|assemble)"[^>]*><div class="poster \1"><i></i>'
                       r'<img src="img/obj/\1\.webp"', case)
    assert sorted(loops) == ["assemble", "flyover", "fold"], loops
    gen = (ROOT / "src" / "story_posters.py").read_text(encoding="utf-8")
    story = (DOCS / "js" / "story.js").read_text(encoding="utf-8")
    # one plays at a time; side by side, as visible as each other, they take turns, a whole loop each
    assert "if (!best || (turns.get(el) || 0) < (turns.get(best) || 0)) best = el;" in story
    assert "tok++; cancelAnimationFrame(clock); clock = 0;" in story
    keys = json.loads(re.search(r"^LOOPS = (\{[^}]*\})", gen, re.M).group(1))
    js_keys = dict(re.findall(r"(\w+): (\d+)", re.search(r"const KEYS = \{([^}]*)\}", story).group(1)))
    assert {k: int(v) for k, v in js_keys.items() if k in keys} == keys
    src = (DOCS / "js" / "loops.js").read_text(encoding="utf-8")
    for loop in keys:
        shot = src[src.index("  %s: {" % loop):]
        head = shot.split("async build")[0]
        assert re.search(r"clearCamera: \[\[[^\]]*\], \[[^\]]*\], \d+\], aspect: 16 / 9", head), loop
    for name in [p for p, _ in prints] + list(keys):
        obj, shadow = DOCS / "img" / "obj" / (name + ".webp"), DOCS / "img" / "obj" / (name + "-shadow.webp")
        assert obj.exists() and shadow.exists(), name
        assert obj.stat().st_size + shadow.stat().st_size < 70_000, name
        url = "url(../img/obj/%s-shadow.webp)" % name
        assert "-webkit-mask-image:%s;mask-image:%s}" % (url, url) in css, name


def test_a_still_not_in_the_readers_design_is_grey_then_says_so():
    """The landing page's stills and the Build page's pictures share one rule set: gray until they are in the reader's
    design (the story's in site.css's story block, not an inline style), and after eight seconds still gray, shown as
    they are with one word saying so, site.css's .own-c, shown on the story's stage only over the still on show when it
    is one of those."""
    css = (DOCS / "css" / "site.css").read_text(encoding="utf-8")
    build = (DOCS / "css" / "build.css").read_text(encoding="utf-8")
    story = (DOCS / "js" / "story.js").read_text(encoding="utf-8")
    grey = ':root.xq-saved:not(.xq-orig) .story-obj .poster img[data-render]:not([src^="blob:"])'
    assert grey + ":not([data-own-colours]){filter:grayscale(1)" in css
    assert css.index("grayscale(1)") > css.index(".story-obj{")
    assert "<style>" not in (DOCS / "index.html").read_text(encoding="utf-8")
    assert re.search(r"^\.own-c\{position:absolute;", css, re.M) and not re.search(r"^\.own-c\{", build, re.M)
    # the word shows only over the still on show when it is one shown as it is, never over a recolored one or the live
    # set; and a still is marked only once it has had its source (a still waiting in data-src is never marked)
    assert ".story-obj > .own-c{display:none}" in css
    shown = ':root.xq-saved:not(.xq-orig) .story-obj:not(.is-in):has(.poster.on img[data-own-colours]'
    assert shown + ':not([src^="blob:"])) > .own-c{display:block}' in css
    assert 'if (timers.has(img) || !img.getAttribute("src") || img.src.startsWith("blob:")' in story
    assert 'class="own-c">${t("In the set\'s own colors")}' in story
    zh = json.loads((ROOT / "data" / "i18n" / "zh-Hant.json").read_text(encoding="utf-8"))["js"]
    assert "In the set's own colors" in zh
