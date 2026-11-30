# /// script
# requires-python = ">=3.11"
# dependencies = ["opencc-python-reimplemented==0.1.7"]
# ///
"""The real Bambu Lab PLA colours, for the studio's swatches and themes: data/bambu-pla.json.

    uv run --script src/bambu_colours.py [path to filaments_color_codes.json]

Read from Bambu Studio's own table (Resources/profiles/BBL/filament/filaments_color_codes.json), which carries each
filament's colour, product code and its name in twelve languages. Kept: the single-colour, opaque, decorative PLA
lines (not translucent, glow, or engineering grades). Bambu names colours in Simplified Chinese; the Traditional
name is OpenCC's Hong Kong conversion, as for the rest of the site. The file records the Bambu Studio version and
date it was read from, and is checked in, since the build machines have no Bambu Studio.
"""

import datetime
import json
import os
import plistlib
import sys

from opencc import OpenCC

APP = "/Applications/BambuStudio.app"
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
    APP, "Contents", "Resources", "profiles", "BBL", "filament", "filaments_color_codes.json")
LINES = ["PLA Basic", "PLA Matte", "PLA Silk", "PLA Silk+", "PLA Metal", "PLA Wood", "PLA Marble", "PLA Sparkle",
         "PLA Galaxy"]
OUT = os.path.join(os.getcwd(), "data", "bambu-pla.json")

table = json.load(open(SRC, encoding="utf-8"))["data"]
s2hk = OpenCC("s2hk")
colours, seen = [], set()
for e in table:
    if e["fila_type"] not in LINES or len(e["fila_color"]) != 1:  # one colour, not a gradient or a blend
        continue
    key = (e["fila_type"], e["fila_color_code"])
    if key in seen:
        continue
    seen.add(key)
    names = e["fila_color_name"]
    colours.append({"line": e["fila_type"], "code": e["fila_color_code"], "hex": e["fila_color"][0][:7].upper(),
                    "en": names["en"], "zh_hans": names["zh"], "zh_hant": s2hk.convert(names["zh"])})
colours.sort(key=lambda c: (LINES.index(c["line"]), c["code"]))
# each line's Bambu filament id and system profile, so a 3MF can name the filament as well as its colour: the profile
# is the one for the X1C/P1S family (the project block the print files carry), which Bambu Studio adapts to the X2D
PROFILES = os.path.expanduser("~/Library/Application Support/BambuStudio/system/BBL/filament")
if not os.path.isdir(PROFILES):
    PROFILES = os.path.join(APP, "Contents", "Resources", "profiles", "BBL", "filament")
profile_names = set()
for dirpath, _, files in os.walk(PROFILES):
    for f in files:
        if f.endswith(".json"):
            try:
                profile_names.add(json.load(open(os.path.join(dirpath, f), encoding="utf-8")).get("name"))
            except (OSError, ValueError):
                pass
line_info = {}
for e in table:
    line = e["fila_type"]
    if line in LINES and line not in line_info:
        profile = "Bambu %s @BBL X1C" % line
        assert profile in profile_names, "no Bambu Studio profile named %r" % profile
        x2d = [n for n in ("0.2", "0.4") if "Bambu %s @BBL X2D %s nozzle" % (line, n) in profile_names]
        line_info[line] = {"id": e["fila_id"], "profile": profile, "vendor": "Bambu Lab", "x2d_nozzles": x2d}
try:
    version = plistlib.load(open(os.path.join(APP, "Contents", "Info.plist"), "rb"))["CFBundleShortVersionString"]
except OSError:
    version = "unknown"
json.dump({"source": "Bambu Studio %s, Resources/profiles/BBL/filament/filaments_color_codes.json" % version,
           "read": datetime.date.today().isoformat(), "lines": LINES, "line_info": line_info, "colours": colours},
          open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
open(OUT, "a", encoding="utf-8").write("\n")
print("%d colours in %d lines -> %s" % (len(colours), len({c["line"] for c in colours}), os.path.relpath(OUT)))
