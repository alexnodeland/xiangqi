"""Gates on the heavy builds: every check a build ran must have passed. Skipped where a build has not run (CI
runs the 2-D art pipeline only; FreeCAD and Blender builds run locally with `just all`)."""

import json
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
REPORTS = ["out/glyphs/report.json", "out/glyphs/forms.json", "out/pieces/report.json", "out/pieces/top-sets.json",
           "out/board/report.json", "out/board/scripts.json"]


@pytest.mark.parametrize("rel", REPORTS)
def test_report_clean(rel):
    path = ROOT / rel
    if not path.exists():
        pytest.skip("%s not built" % rel)
    report = json.loads(path.read_text(encoding="utf-8"))
    failed = [c for c in report["checks"] if not c["ok"]]
    assert not failed, "\n".join("%s: %s" % (c["check"], c["detail"]) for c in failed)


def test_face_and_guide_clean():
    for rel in ("out/board/face.json", "out/board/guide.json"):
        path = ROOT / rel
        if not path.exists():
            pytest.skip("%s not built" % rel)
        failed = [c for c in json.loads(path.read_text(encoding="utf-8"))["checks"] if not c["ok"]]
        assert not failed, failed
