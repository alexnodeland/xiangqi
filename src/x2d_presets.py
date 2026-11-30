"""Bambu Lab X2D slicer presets, flattened, for the command-line slicer: out/x2d/*.json.

    python3 -I src/x2d_presets.py

Bambu Studio's command-line slicer takes presets as complete files, but its system presets are stored as chains
(each names the preset it `inherits` from and overrides some keys). This follows each chain and writes the merged
preset, as the app itself does when it shows one. It reads the profiles the app actually uses: the ones it keeps up
to date in ~/Library/Application Support/BambuStudio/system (newer than those bundled with the app), or the bundled
ones if there are none; out/x2d/SOURCE.txt records which, and their version.

  out/x2d/machine-0.4.json, process-0.4.json, filament-0.4.json   the board and hinge coupon (0.4 mm nozzle)
  out/x2d/machine-0.2.json, process-0.2.json, filament-0.2.json   the pieces and their coupon (0.2 mm nozzle)
"""

import json
import os
import sys

UPDATED = os.path.expanduser("~/Library/Application Support/BambuStudio/system/BBL")
BUNDLED = "/Applications/BambuStudio.app/Contents/Resources/profiles/BBL"
APP = UPDATED if os.path.isdir(UPDATED) else BUNDLED
OUT = os.path.join(os.getcwd(), "out", "x2d")
PRESETS = {  # nozzle -> (machine, process, filament)
    "0.4": ("Bambu Lab X2D 0.4 nozzle", "0.20mm Standard @BBL X2D", "Bambu PLA Basic @BBL X2D 0.4 nozzle"),
    "0.2": ("Bambu Lab X2D 0.2 nozzle", "0.10mm Standard @BBL X2D 0.2 nozzle", "Bambu PLA Basic @BBL X2D 0.2 nozzle"),
}


def index(kind):
    """name -> file for every preset of a kind (machine, process, filament) in the app's BBL profiles."""
    out = {}
    root = os.path.join(APP, kind)
    for dirpath, _, files in os.walk(root):
        for f in files:
            if f.endswith(".json"):
                path = os.path.join(dirpath, f)
                try:
                    name = json.load(open(path, encoding="utf-8")).get("name")
                except (OSError, ValueError):
                    continue
                if name:
                    out[name] = path
    return out


def flatten(name, presets, seen=()):
    if name in seen:
        raise SystemExit("inheritance loop at %s" % name)
    if name not in presets:
        raise SystemExit("no preset named %r in %s" % (name, APP))
    d = json.load(open(presets[name], encoding="utf-8"))
    base = flatten(d["inherits"], presets, seen + (name,)) if d.get("inherits") else {}
    base.update({k: v for k, v in d.items() if k != "inherits"})
    return base


def main():
    if not os.path.isdir(APP):
        sys.exit("Bambu Studio's profiles are not at %s" % APP)
    os.makedirs(OUT, exist_ok=True)
    kinds = {k: index(k) for k in ("machine", "process", "filament")}
    try:
        version = json.load(open(APP + ".json", encoding="utf-8")).get("version", "?")
    except OSError:
        version = "?"
    open(os.path.join(OUT, "SOURCE.txt"), "w").write("%s\nprofile version %s\n" % (APP, version))
    print("profiles: %s (version %s)" % (APP, version))
    for nozzle, names in PRESETS.items():
        for kind, name in zip(("machine", "process", "filament"), names):
            d = flatten(name, kinds[kind])
            d["from"] = "system"
            path = os.path.join(OUT, "%s-%s.json" % (kind, nozzle))
            json.dump(d, open(path, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
            print("%-22s %3d keys  %s" % (os.path.relpath(path), len(d), name))


if __name__ == "__main__":
    main()
