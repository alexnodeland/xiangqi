"""render/animate.py's keys are the ones it asks for, under the Blender that renders them.

Blender 5 moved an action's F-curves into a channelbag per action slot; the script went on reading action.fcurves
through getattr(..., "fcurves", []), found nothing, and so smooth() and the flyover's linear turn were skipped without a
word: the flyover eased in and out for a whole release. This runs the script for real (keys only, no render), and
checks every curve: the flyover's turn linear and steady, every other key eased in and out as smooth() sets it.

Needs Blender and the built models (out/board, out/pieces): skipped where either is missing (CI has neither).
"""

import json
import math
import os
import re
import shutil
import subprocess

import pytest

ROOT = os.path.join(os.path.dirname(__file__), "..")
BLENDER = os.environ.get("BLENDER") or shutil.which("blender") or "/opt/homebrew/bin/blender"
BUILT = all(os.path.exists(os.path.join(ROOT, "out", p)) for p in ("board/report.json", "board/face.json",
                                                                    "board/board-body-A.stl", "pieces/variants"))
blender = pytest.mark.skipif(not (os.path.exists(BLENDER) and BUILT), reason="needs Blender and the built models")


@pytest.fixture(scope="module")
def loops(tmp_path_factory):
    out = tmp_path_factory.mktemp("keys") / "keys.json"
    subprocess.run([BLENDER, "-b", "--python-exit-code", "1", "-P", os.path.join(ROOT, "render", "animate.py"), "--",
                    "--keys", str(out)], check=True, capture_output=True, cwd=ROOT)
    return json.load(open(out))


@blender
def test_every_loop_is_keyed(loops):
    assert sorted(loops) == ["assemble", "explode", "flyover", "fold"]
    for name, loop in loops.items():
        assert loop["objects"], name


@blender
def test_the_keys_are_as_the_script_asks(loops):
    """The flyover's turn linear; every other key Bezier and eased in and out, as smooth() sets it."""
    for name, loop in loops.items():
        for ob, o in loop["objects"].items():
            for c in o["curves"]:
                linear = name == "flyover" and ob == "pivot"
                for frame, _value, interpolation, easing in c["keys"]:
                    where = "%s %s %s[%d] at %d" % (name, ob, c["path"], c["index"], frame)
                    if linear:
                        assert interpolation == "LINEAR", where
                    else:
                        assert (interpolation, easing) == ("BEZIER", "EASE_IN_OUT"), where


@blender
def test_the_flyover_turns_steadily(loops):
    """A whole turn over the loop at a constant speed, so its seam doesn't stop: at each sampled frame f, the pivot has
    turned (f - 1) / n of the way round (docs/js/loops.js plays it so)."""
    loop = loops["flyover"]
    n = loop["frames"]
    for f, at in loop["objects"]["pivot"]["at"].items():
        assert math.isclose(at["rotation"][2], 2 * math.pi * (int(f) - 1) / n, abs_tol=1e-4), f


def test_no_script_reads_the_fcurves_blender_5_took_away():
    """Everywhere, Blender or not: no render script reaches for an action's F-curves the way Blender 4 kept them."""
    old = re.compile(r"""getattr\([\w.]*action, ["']fcurves["']|\w\.action\.fcurves""")
    for f in sorted(os.listdir(os.path.join(ROOT, "render"))):
        if f.endswith(".py"):
            assert not old.search(open(os.path.join(ROOT, "render", f), encoding="utf-8").read()), f
