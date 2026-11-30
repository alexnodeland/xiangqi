"""Fallback 3MFs: the same files with Josh-3D's project-settings block added (python3 -I src/fallbacks.py).

Bambu Studio's command-line slicer needs that block to slice a file at all; with it, the coupon slices on X2D
presets with every part's filament honoured. Use these only if Bambu Studio refuses the preset-free files in
out/. Opening one asks you to switch the printer from the original's P1S to your X2D.
"""

import os
import shutil
import zipfile

ROOT = os.getcwd()
SETTINGS = os.path.join(ROOT, "ref", "unz", "Metadata", "project_settings.config")
SRC = ["out/pieces/xiangqi-coupon.3mf", "out/pieces/xiangqi-pieces-red.3mf", "out/pieces/xiangqi-pieces-black.3mf",
       "out/board/xiangqi-hinge-coupon.3mf", "out/board/xiangqi-board.3mf"]
DST = os.path.join(ROOT, "out", "fallback")
os.makedirs(DST, exist_ok=True)
for rel in SRC:
    out = os.path.join(DST, os.path.basename(rel))
    shutil.copyfile(os.path.join(ROOT, rel), out)
    with zipfile.ZipFile(out, "a", zipfile.ZIP_DEFLATED) as z:
        if "Metadata/project_settings.config" not in z.namelist():
            z.write(SETTINGS, "Metadata/project_settings.config")
    print("wrote", out)
