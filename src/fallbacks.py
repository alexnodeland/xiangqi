"""3MFs with project settings: the same files with a three-filament project block (python3 -I src/fallbacks.py).

Bambu Studio's command-line slicer needs a project block to slice a file at all; with this one, every file slices on
X2D presets with each part's filament honored. The block is Josh-3D's original, trimmed from his six filaments to
the three these files use, with the colors of the set's own Bambu filaments (data/bambu-pla.json), so the slots
open showing the right colors. Opening one asks you to switch the printer from the original's P1S to your X2D.
Each copy keeps the print pauses its build wrote into the file (src/bambu3mf.py, pauses_xml()).

The block also carries what printing the set taught (LESSONS, 2026-12-28 to 12-31, X2D, Textured PEI): every file
avoids crossing walls, so travels stay out of the open magnet and disc pockets (on the green pieces they crossed them
about 2,800 times and strung into the holes), and the board's files lay their first layer slower, with narrower lines,
on a warmer bed (the first board's small face text lifted and tore at the original's 50 mm/s, 0.5 mm lines and 55 °C;
25/50 mm/s, 0.42 mm and 65 °C, then 60, held it). PRINTING.md says the same for anyone setting up by hand.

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
BOARD_FILES = {"out/board/xiangqi-hinge-coupon.3mf", "out/board/xiangqi-case-test.3mf", "out/board/xiangqi-board.3mf"}
LESSONS = {"reduce_crossing_wall": "1"}  # Avoid crossing walls
BOARD_LESSONS = {"initial_layer_speed": "25", "initial_layer_infill_speed": "50", "initial_layer_line_width": "0.42",
                 "textured_plate_temp": ["60"] * 3, "textured_plate_temp_initial_layer": ["65"] * 3}


def lessons(rel):
    return dict(LESSONS, **(BOARD_LESSONS if rel in BOARD_FILES else {}))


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


def main():
    os.makedirs(DST, exist_ok=True)
    base = three_filaments(json.load(open(SETTINGS)))
    for rel, slots in FILES.items():
        info = [LINE_INFO[CATALOGUE[s]["line"]] for s in slots]  # each slot names the Bambu line it prints in
        block = dict(base, filament_colour=[CATALOGUE[s]["hex"] for s in slots], filament_ids=[i["id"] for i in info],
                     filament_settings_id=[i["profile"] for i in info], filament_vendor=[i["vendor"] for i in info],
                     **lessons(rel))
        assert all(k in base for k in lessons(rel)), "a lesson the original block has no key for"
        out = os.path.join(DST, os.path.basename(rel))
        shutil.copyfile(os.path.join(ROOT, rel), out)
        with zipfile.ZipFile(out, "a", zipfile.ZIP_DEFLATED) as z:
            if "Metadata/project_settings.config" not in z.namelist():
                z.writestr("Metadata/project_settings.config", json.dumps(block, indent=4))
        print("wrote %s  %s" % (out, ", ".join("%s %s" % (CATALOGUE[s]["line"], CATALOGUE[s]["en"]) for s in slots)))


if __name__ == "__main__":
    main()
