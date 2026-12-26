"""3MFs with project settings: the same files with a three-filament project block (python3 -I src/fallbacks.py).

Bambu Studio's command-line slicer needs a project block to slice a file at all; with this one, every file slices on
X2D presets with each part's filament honored. The block is Josh-3D's original, trimmed from his six filaments to
the three these files use, with the colors of the set's own Bambu filaments (data/bambu-pla.json), so the slots
open showing the right colors. Opening one asks you to switch the printer from the original's P1S to your X2D.

The studio (docs/js/threemf.js) starts from these files: it leaves features out by moving parts between the three
slots, and writes your colors into the block.
"""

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
# Files that carry their own print pauses: the build report that gives the heights, the keys down to them, and the
# layer height they print at. A print whose pauses are missed seals its pockets empty, so the case test's are in the
# file and not left to the person's memory. Its lid holds magnets, so it pauses higher than the board's (src/board.py,
# TEST_PAUSES). (The other files' are still added by hand in the preview: PRINTING.md.)
PAUSED = {"out/board/xiangqi-case-test.3mf": ("out/board/report.json", ("case_test", "print_pauses_mm"), 0.2)}
PAUSE_GCODE = "M400 U1"  # every Bambu printer's pause (machine_pause_gcode)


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


def pauses_xml(heights, layer):
    """Bambu Studio's per-layer block with a pause at the first layer above each height: a pause runs before its
    layer prints, so each pocket is open and whole when the printer stops."""
    rows = "".join('<layer top_z="%g" type="1" extruder="1" color="" extra="" gcode="%s"/>\n'
                   % (round(z + layer, 4), PAUSE_GCODE) for z in sorted(heights))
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
