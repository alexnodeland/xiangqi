"""3MFs with project settings: the same files with a three-filament project block (python3 -I src/fallbacks.py).

Bambu Studio's command-line slicer needs a project block to slice a file at all; with this one, every file slices on
X2D presets with each part's filament honored. The block is Josh-3D's original, trimmed from his six filaments to
the three these files use, with the colors of the set's own Bambu filaments (data/bambu-pla.json), so the slots
open showing the right colors. Opening one asks you to switch the printer from the original's P1S to your X2D.

The studio (docs/js/threemf.js) starts from these files: it leaves features out by moving parts between the three
slots, and writes your colors into the block.
"""

import html
import json
import os
import shutil
import zipfile

ROOT = os.getcwd()
SETTINGS = os.path.join(ROOT, "ref", "unz", "Metadata", "project_settings.config")
CAT = json.load(open(os.path.join(ROOT, "data", "bambu-pla.json")))
COLOURS, LINE_INFO = CAT["colours"], CAT["line_info"]
CATALOGUE = {(c["line"], c["code"]): c for c in COLOURS}
# each file's three slots, as (Bambu line, color code): what the set is printed in
BRONZE, WHITE, BLACK = ("PLA Basic", "10801"), ("PLA Basic", "10100"), ("PLA Basic", "10101")
LATTE, COCOA = ("PLA Matte", "11800"), ("PLA Basic", "10802")
FILES = {
    "out/pieces/xiangqi-coupon.3mf": (BRONZE, WHITE, BLACK),
    "out/pieces/xiangqi-pieces-red.3mf": (BRONZE, WHITE, BLACK),     # body, top disc + side text + saying, glyph
    # (the pieces' files number slots by color: 2 is off-white and 3 black in both, so the roles swap for black)
    "out/pieces/xiangqi-pieces-black.3mf": (BRONZE, WHITE, BLACK),   # body, glyph, top disc + side text + saying
    "out/board/xiangqi-hinge-coupon.3mf": (LATTE, COCOA, WHITE),
    "out/board/xiangqi-case-test.3mf": (LATTE, COCOA, WHITE),
    "out/board/xiangqi-board.3mf": (LATTE, COCOA, WHITE),            # body + inlays, face, lines + text
}
DST = os.path.join(ROOT, "out", "fallback")
# Every file carries its own print pauses: the build report that gives the heights, the keys down to them, and the
# layer height the file prints at, which puts each pause on the first layer above its height. A print whose pauses are
# missed seals its pockets empty, so they are in the file and not left to the person's memory. The pieces print at
# 0.10 mm layers on the 0.2 mm nozzles, the board's files at 0.20 on the 0.4 (PRINTING.md); the case test's lid is the
# board's own, so it pauses at the board's heights (src/board.py, PAUSES and TEST_PAUSES), as does the hinge coupon,
# which holds both halves' pockets. At another layer height, move the pauses on the preview's layer slider.
PIECES = ("out/pieces/report.json", ("print_pauses_mm",), 0.1)
BOARD = ("out/board/report.json", ("print_pauses_mm",), 0.2)
PAUSED = {"out/pieces/xiangqi-coupon.3mf": PIECES, "out/pieces/xiangqi-pieces-red.3mf": PIECES,
          "out/pieces/xiangqi-pieces-black.3mf": PIECES, "out/board/xiangqi-hinge-coupon.3mf": BOARD,
          "out/board/xiangqi-case-test.3mf": ("out/board/report.json", ("case_test", "print_pauses_mm"), 0.2),
          "out/board/xiangqi-board.3mf": BOARD}
PAUSE_GCODE = "M400 U1"  # every Bambu printer's pause (machine_pause_gcode)
# At each pause the bed drops 50 mm, so there is room to reach in, and comes back to 0.4 mm above the layer about to
# print, where the slicer's own next moves take over (Alex, 2026-12-26). Both heights are written out, never relative:
# a relative return from a Z that moved during the pause would drive the bed into the nozzle. The two feed rates
# differ because the slicer deletes a feed rate that repeats the one before it.
PAUSE_DROP, PAUSE_BACK = 50.0, 0.4
PAUSE_FEEDS = (900, 600)  # mm/min: down at 15 mm/s, back up at 10 (the X2D's Z tops out at 20)
MIN_HEIGHT = 180.0  # the shortest Bambu printer's build height (A1 mini): every drop must stay under it


def three_filaments(d):
    """Josh-3D's block is for a one-nozzle P1S with six filaments: every six-long list is per filament, the flush
    matrix is 6 x 6 and the flush vector holds two values per filament. Keep the first three."""
    n = len(d["filament_colour"])
    out = {}
    for k, v in d.items():
        if isinstance(v, list) and len(v) == n:
            v = v[:3]
        elif k == "flush_volumes_matrix" and len(v) == n * n:
            v = [v[r * n + c] for r in range(3) for c in range(3)]
        elif k == "flush_volumes_vector" and len(v) == 2 * n:
            v = v[:6]
        elif k == "inherits_group" and len(v) == n + 2:  # the process, then each filament, then the printer
            v = v[:4] + v[-1:]
        out[k] = v
    return out


def pause_gcode(top_z):
    """The G-code run before the layer that tops out at top_z: drop the bed, pause, bring it back. The nozzle is at
    the last layer's top when it starts (top_z less one layer) and leaves it just above the layer about to print."""
    down, back = round(top_z + PAUSE_DROP, 4), round(top_z + PAUSE_BACK, 4)
    assert down < MIN_HEIGHT, "a pause at %g mm would drop the bed past %g mm" % (top_z, MIN_HEIGHT)
    return "\n".join(("; xiangqi pause: the bed drops %g mm, so there is room to reach in" % PAUSE_DROP,
                      "M400", "G1 Z%g F%d" % (down, PAUSE_FEEDS[0]), PAUSE_GCODE,
                      "G1 Z%g F%d" % (back, PAUSE_FEEDS[1]), "M400", "; xiangqi pause: done"))


def pauses_xml(heights, layer):
    """Bambu Studio's per-layer block with a pause at the first layer above each height: a pause runs before its
    layer prints, so each pocket is open and whole when the printer stops. Each is a custom G-code (type 4), which
    the slicer writes out as it stands; a plain pause (type 1) runs the printer's own pause G-code, with no room made.
    """
    def attr(text):
        return html.escape(text, quote=True).replace("\n", "&#10;")
    tops = [round(z + layer, 4) for z in sorted(heights)]
    rows = "".join('<layer top_z="%g" type="4" extruder="1" color="" extra="%s" gcode="%s"/>\n'
                   % (t, attr(pause_gcode(t)), attr(pause_gcode(t))) for t in tops)
    return ('<?xml version="1.0" encoding="utf-8"?>\n<custom_gcodes_per_layer>\n<plate>\n<plate_info id="1"/>\n'
            + rows + '<mode value="MultiAsSingle"/>\n</plate>\n</custom_gcodes_per_layer>\n')


def main():
    os.makedirs(DST, exist_ok=True)
    base = three_filaments(json.load(open(SETTINGS)))
    for rel, slots in FILES.items():
        info = [LINE_INFO[CATALOGUE[s]["line"]] for s in slots]  # each slot names the Bambu line it prints in
        block = dict(base, filament_colour=[CATALOGUE[s]["hex"] for s in slots], filament_ids=[i["id"] for i in info],
                     filament_settings_id=[i["profile"] for i in info], filament_vendor=[i["vendor"] for i in info])
        out = os.path.join(DST, os.path.basename(rel))
        shutil.copyfile(os.path.join(ROOT, rel), out)
        with zipfile.ZipFile(out, "a", zipfile.ZIP_DEFLATED) as z:
            if "Metadata/project_settings.config" not in z.namelist():
                z.writestr("Metadata/project_settings.config", json.dumps(block, indent=4))
            if rel in PAUSED:
                report, keys, layer = PAUSED[rel]
                heights = json.load(open(os.path.join(ROOT, report)))
                for k in keys:
                    heights = heights[k]
                heights = heights.values()
                z.writestr("Metadata/custom_gcode_per_layer.xml", pauses_xml(heights, layer))
        print("wrote %s  %s" % (out, ", ".join("%s %s" % (CATALOGUE[s]["line"], CATALOGUE[s]["en"]) for s in slots)))


if __name__ == "__main__":
    main()
