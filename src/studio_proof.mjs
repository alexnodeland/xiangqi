// The studio's 3MF, sliced: `just studio-proof` (needs Bambu Studio and `just fallbacks` / `python3 -I src/x2d_presets.py`).
//
// docs/js/threemf.js writes each released file with every feature left out; Bambu Studio's command-line slicer slices
// it and the released file on X2D presets. A left-out feature prints in the colour around it, so its slot loses
// those layers: the file must slice, its features' slot must use less filament, and the print must be shorter.
// (Not the count of colour changes: on the X2D slot 1 has a nozzle of its own and the count is only of swaps between
// slots 2 and 3, which a file of one side's pieces makes at its top layers whatever is left out.)
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { FEATURES, rewrite3mf } from "../docs/js/threemf.js";

const BS = "/Applications/BambuStudio.app/Contents/MacOS/BambuStudio";
const OUT = "out/proof";
const FILES = [  // file, group, nozzle, the slot whose use must fall
  ["xiangqi-pieces-red", "pieces", "0.2", 2],
  ["xiangqi-board", "board", "0.4", 3],
];
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

function slice(file, nozzle, tag) {
  const dir = `${OUT}/${tag}`, X = "out/x2d";
  try {
    execFileSync(BS, ["--debug", "1", "--slice", "1", "--load-settings", `${X}/machine-${nozzle}.json;${X}/process-${nozzle}.json`,
      "--load-filaments", [1, 2, 3].map(() => `${X}/filament-${nozzle}.json`).join(";"), "--outputdir", dir, file],
    { stdio: "ignore", timeout: 3600e3 });
  } catch (e) {
    throw new Error(`${tag}: Bambu Studio exited ${e.status}`);
  }
  const r = JSON.parse(readFileSync(`${dir}/result.json`, "utf8")), p = r.sliced_plates[0];
  return { changes: p.filament_change_times, grams: Object.fromEntries(p.filaments.map(f => [f.id, f.total_used_g])),
           hours: p.main_predication / 3600 };
}

let failed = false;
for (const [name, group, nozzle, slot] of FILES) {
  const src = `out/fallback/${name}.3mf`, off = `${OUT}/${name}-all-off.3mf`;
  const features = Object.fromEntries(Object.keys(FEATURES[group]).map(f => [f, false]));
  const { bytes, moved } = await rewrite3mf(readFileSync(src), group, { 1: "#847D48", 2: "#FFFFFF", 3: "#000000" }, features);
  writeFileSync(off, bytes);
  const a = slice(src, nozzle, `${name}-released`), b = slice(off, nozzle, `${name}-all-off`);
  const ok = (b.grams[slot] ?? 0) < a.grams[slot] && b.hours < a.hours;
  failed ||= !ok;
  const g = x => Object.entries(x).map(([k, v]) => `${k}: ${v.toFixed(1)} g`).join(", ");
  console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${moved} parts moved; colour changes ${a.changes} -> ${b.changes}; ` +
    `${a.hours.toFixed(2)} h -> ${b.hours.toFixed(2)} h; slots ${g(a.grams)} -> ${g(b.grams)}`);
}
process.exit(failed ? 1 : 0);
