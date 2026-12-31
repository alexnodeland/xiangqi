"""The print pauses in every released file (src/bambu3mf.py): at each, the bed drops out of the way and comes back to a
height written out in full, above the layer about to print; and every file, plain or with project settings, carries
its build's own pauses."""

import importlib.util
import json
import os
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
import bambu3mf as b  # noqa: E402


@pytest.fixture(scope="module")
def fb():
    here = os.getcwd()
    os.chdir(ROOT)  # it finds the catalog from the working directory, as `just fallbacks` runs it
    try:
        spec = importlib.util.spec_from_file_location("fallbacks", ROOT / "src" / "fallbacks.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
    finally:
        os.chdir(here)
    return mod


def moves(gcode):
    return [(float(m.group(1)), int(m.group(2))) for m in re.finditer(r"^G1 Z([\d.]+) F(\d+)$", gcode, re.M)]


def test_a_pause_drops_the_bed_and_brings_it_back():
    g = b.pause_gcode(2.6)
    lines = g.splitlines()
    assert moves(g) == [(52.6, 900), (3.0, 600)]
    assert lines.index("G1 Z52.6 F900") < lines.index("M400 U1") < lines.index("G1 Z3 F600")
    assert lines[1] == "M400", "the last layer's moves finish before the bed moves"
    assert "G91" not in g and "G90" not in g and "E" not in "".join(ln for ln in lines if not ln.startswith(";"))


def test_the_return_is_above_the_layer_to_print_and_the_feeds_differ():
    for top in (0.4, 2.6, 7.8, 8.7):
        (down, _), (back, _) = moves(b.pause_gcode(top))
        assert top < back <= top + 0.5 and down == pytest.approx(top + b.PAUSE_DROP)
    assert b.PAUSE_FEEDS[0] != b.PAUSE_FEEDS[1], "the slicer drops a feed rate that repeats the last"


def test_no_pause_drops_the_bed_past_the_shortest_printer():
    with pytest.raises(AssertionError):
        b.pause_gcode(b.MIN_HEIGHT - b.PAUSE_DROP)


def test_the_block_holds_each_pause_as_custom_g_code_one_layer_up():
    plate = ET.fromstring(b.pauses_xml([7.6, 2.4], 0.2)).find("plate")
    rows = plate.findall("layer")
    assert [r.get("top_z") for r in rows] == ["2.6", "7.8"]
    for r in rows:
        assert r.get("type") == "4"
        assert r.get("extra") == r.get("gcode") == b.pause_gcode(float(r.get("top_z")))


def constant(path, name):
    return float(re.search(r"^%s = ([\d.]+)" % name, (ROOT / path).read_text(encoding="utf-8"), re.M).group(1))


def test_every_file_carries_its_pauses(fb):
    """Each released file and its copy with project settings stop before the layers its build reports, at the layer
    height it prints at: a print whose pauses are missed seals its pockets empty."""
    layer = {"pieces": constant("src/pieces.py", "PIECE_LAYER"), "board": constant("src/board.py", "LAYER")}
    assert layer == {"pieces": 0.1, "board": 0.2}, "PRINTING.md's layer heights"
    for rel in fb.FILES:
        group = rel.split("/")[1]
        plain, copy = ROOT / rel, ROOT / "out" / "fallback" / os.path.basename(rel)
        report = ROOT / "out" / group / "report.json"
        if not (plain.exists() and copy.exists() and report.exists()):
            pytest.skip("out/ isn't built: run `just pieces`, `just board` and `just fallbacks`")
        r = json.loads(report.read_text(encoding="utf-8"))
        heights = (r["case_test"] if rel.endswith("case-test.3mf") else r)["print_pauses_mm"].values()
        want = [round(h + layer[group], 4) for h in sorted(heights)]
        assert len(want) == 2, rel
        for f in (plain, copy):
            got = b.pauses_in(f)
            assert [t for t, _ in got] == want, "%s: pauses at %s, its build's at %s" % (f, [t for t, _ in got], want)
            assert all(g == b.pause_gcode(t) for t, g in got), f


def test_project_settings_carry_the_print_lessons(fb):
    """Every copy with project settings avoids crossing walls (travels kept out of the open magnet and disc pockets),
    and the board's files lay the first layer at 25/50 mm/s with 0.42 mm lines on a 65 °C bed, 60 after: what the
    first board's face needed to hold (PRINTING.md, "What printing the set taught")."""
    assert fb.LESSONS == {"reduce_crossing_wall": "1"}
    assert fb.BOARD_LESSONS == {"initial_layer_speed": "25", "initial_layer_infill_speed": "50",
                                "initial_layer_line_width": "0.42", "textured_plate_temp": ["60"] * 3,
                                "textured_plate_temp_initial_layer": ["65"] * 3}
    assert fb.BOARD_FILES <= set(fb.FILES) and all(r.startswith("out/board/") for r in fb.BOARD_FILES)
    import zipfile
    for rel in fb.FILES:
        copy = ROOT / "out" / "fallback" / os.path.basename(rel)
        if not copy.exists():
            pytest.skip("out/fallback isn't built: run `just fallbacks`")
        with zipfile.ZipFile(copy) as z:
            block = json.loads(z.read("Metadata/project_settings.config"))
        for k, v in fb.lessons(rel).items():
            assert block[k] == v, "%s: %s is %r, the lesson %r" % (copy.name, k, block[k], v)
        assert block["curr_bed_type"] == "Textured PEI Plate", copy.name
