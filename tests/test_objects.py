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
    for page in ("index.html", "zh-hant/index.html", "zh-hans/index.html"):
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
    assert 'stand(canvas, { shot: "story"' in gen and '"--floor", "0", "--gain", "1"' in gen


def test_story_waits_for_a_fast_line_and_motion():
    """The landing page's story loads nothing more with reduced motion or a slow or saving connection, imports
    three.js and the models only by a dynamic import, and the scroll is its only clock (no timer drives the set)."""
    src = (DOCS / "js" / "story.js").read_text(encoding="utf-8")
    assert "if (!reduced && !slow())" in src
    assert "conn.saveData" in src and "(2g|3g)" in src
    assert not re.search(r"^import\b", src, re.M), "three.js and the models only by a dynamic import"
    assert "setInterval" not in src and not re.search(r"performance\.now\(\)[^\n]*frame\(", src)
    assert json.loads((DOCS / "data" / "studio.json").read_text(encoding="utf-8"))["themes"]
