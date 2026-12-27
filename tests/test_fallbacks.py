"""The pauses src/fallbacks.py writes into every released file: at each, the bed drops out of the way
and comes back to a height written out in full, above the layer about to print."""

import importlib.util
import os
import re
import xml.etree.ElementTree as ET
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]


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


def test_a_pause_drops_the_bed_and_brings_it_back(fb):
    g = fb.pause_gcode(2.6)
    lines = g.splitlines()
    assert moves(g) == [(52.6, 900), (3.0, 600)]
    assert lines.index("G1 Z52.6 F900") < lines.index("M400 U1") < lines.index("G1 Z3 F600")
    assert lines[1] == "M400", "the last layer's moves finish before the bed moves"
    assert "G91" not in g and "G90" not in g and "E" not in "".join(ln for ln in lines if not ln.startswith(";"))


def test_the_return_is_above_the_layer_to_print_and_the_feeds_differ(fb):
    for top in (0.4, 2.6, 7.8, 8.7):
        (down, _), (back, _) = moves(fb.pause_gcode(top))
        assert top < back <= top + 0.5 and down == pytest.approx(top + fb.PAUSE_DROP)
    assert fb.PAUSE_FEEDS[0] != fb.PAUSE_FEEDS[1], "the slicer drops a feed rate that repeats the last"


def test_no_pause_drops_the_bed_past_the_shortest_printer(fb):
    with pytest.raises(AssertionError):
        fb.pause_gcode(fb.MIN_HEIGHT - fb.PAUSE_DROP)


def test_the_block_holds_each_pause_as_custom_g_code_one_layer_up(fb):
    plate = ET.fromstring(fb.pauses_xml([7.6, 2.4], 0.2)).find("plate")
    rows = plate.findall("layer")
    assert [r.get("top_z") for r in rows] == ["2.6", "7.8"]
    for r in rows:
        assert r.get("type") == "4"
        assert r.get("extra") == r.get("gcode") == fb.pause_gcode(float(r.get("top_z")))


def test_every_file_carries_its_pauses(fb):
    assert set(fb.PAUSED) == set(fb.FILES), "a file without its pauses seals its pockets empty"
    for rel, (_, _, layer) in fb.PAUSED.items():
        assert layer == (0.1 if rel.startswith("out/pieces/") else 0.2), rel
