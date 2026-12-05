// The studio's 3MF, sliced: `just studio-proof` (needs Bambu Studio and `just fallbacks` / `python3 -I src/x2d_presets.py`).
//
// docs/js/threemf.js writes each released file with every feature left out; Bambu Studio's command-line slicer slices
// it and the released file on X2D presets. A left-out feature prints in the color around it, so its slot loses
// those layers: the file must slice, its features' slot must use less filament, and the print must be shorter.
// (Not the count of color changes: on the X2D slot 1 has a nozzle of its own and the count is only of swaps between
// slots 2 and 3, which a file of one side's pieces makes at its top layers whatever is left out.)
//
// Then the piece test as Build remakes it (docs/js/remake.js) in designs whose two sides use three to six filaments:
// each must slice with a filament for each of its slots, every one of them used, and the G-code must carry the
// file's own colors, slot by slot.
//
// Then the board and the hinge test in each script the Design page offers (Simplified Mandarin, Traditional Mandarin,
// Traditional Cantonese: docs/js/threemf.js rescript()), as Build remakes them: each must slice, every slot used, the
// words' slot (3) near the released board's and the print as long; and with the talk left off, less of slot 3.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { remake } from "../docs/js/remake.js";
import { FEATURES, rewrite3mf, unzip } from "../docs/js/threemf.js";

const BS = "/Applications/BambuStudio.app/Contents/MacOS/BambuStudio";
const OUT = "out/proof";
const FILES = [  // file, group, nozzle, the slot whose use must fall
  ["xiangqi-pieces-red", "pieces", "0.2", 2],
  ["xiangqi-board", "board", "0.4", 3],
];
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

function slice(file, nozzle, tag, slots = 3) {
  const dir = `${OUT}/${tag}`, X = "out/x2d";
  try {
    execFileSync(BS, ["--debug", "1", "--slice", "1", "--load-settings", `${X}/machine-${nozzle}.json;${X}/process-${nozzle}.json`,
      "--load-filaments", Array.from({ length: slots }, () => `${X}/filament-${nozzle}.json`).join(";"), "--outputdir", dir, file],
    { stdio: "ignore", timeout: 3600e3 });
  } catch (e) {
    throw new Error(`${tag}: Bambu Studio exited ${e.status}`);
  }
  const r = JSON.parse(readFileSync(`${dir}/result.json`, "utf8")), p = r.sliced_plates[0];
  const head = readFileSync(`${dir}/plate_1.gcode`, "utf8").slice(0, 4e6).match(/^; filament_colour = (.*)$/m);
  return { changes: p.filament_change_times, grams: Object.fromEntries(p.filaments.map(f => [f.id, f.total_used_g])),
           hours: p.main_predication / 3600, colours: head ? head[1].split(";") : [] };
}

let failed = false;
const released = {};
for (const [name, group, nozzle, slot] of FILES) {
  const src = `out/fallback/${name}.3mf`, off = `${OUT}/${name}-all-off.3mf`;
  const features = Object.fromEntries(Object.keys(FEATURES[group]).map(f => [f, false]));
  const { bytes, moved } = await rewrite3mf(readFileSync(src), group, { 1: "#847D48", 2: "#FFFFFF", 3: "#000000" }, features);
  writeFileSync(off, bytes);
  const a = slice(src, nozzle, `${name}-released`), b = slice(off, nozzle, `${name}-all-off`);
  released[name] = a;
  const ok = (b.grams[slot] ?? 0) < a.grams[slot] && b.hours < a.hours;
  failed ||= !ok;
  const g = x => Object.entries(x).map(([k, v]) => `${k}: ${v.toFixed(1)} g`).join(", ");
  console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${moved} parts moved; color changes ${a.changes} -> ${b.changes}; ` +
    `${a.hours.toFixed(2)} h -> ${b.hours.toFixed(2)} h; slots ${g(a.grams)} -> ${g(b.grams)}`);
}
// the piece test in a design, as Build makes it: [what, the store's colors, how many slots]
const BOARD = "board=11800.10802.10201";
const DESIGNS = [
  ["the set's own colors", "red=10801.10201.10101&black=10801.10101.10201", 3],
  ["Ink and jade", "red=13500.11100.10200&black=13500.11101.11100", 4],
  ["five", "red=10801.10100.10200&black=10802.10101.10100", 5],
  ["six", "red=10801.10100.10200&black=10802.10101.11100", 6],
];
const read = f => JSON.parse(readFileSync(f, "utf8"));
const fetchers = { data: async () => [read("docs/data/studio.json"), read("docs/data/bambu-pla.json")],
  base: async f => readFileSync(`out/fallback/${f}.3mf`), form: async f => read(`docs/models/tops/${f}.json`),
  script: async f => read(`docs/models/script/${f}.json`) };
for (const [what, colours, n] of DESIGNS) {
  const { bytes, slots } = await remake("coupon", `d=1&${BOARD}&${colours}&tops=modern`, fetchers);
  const file = `${OUT}/xiangqi-coupon-${n}.3mf`;
  writeFileSync(file, bytes);
  const r = slice(file, "0.2", `xiangqi-coupon-${n}`, slots);
  const block = (await unzip(bytes)).find(e => e.name === "Metadata/project_settings.config");
  const want = JSON.parse(new TextDecoder().decode(block.data)).filament_colour;
  const used = Object.values(r.grams).filter(g => g > 0).length;
  const ok = slots === n && Object.keys(r.grams).length === n && used === n && r.colours.join() === want.join();
  failed ||= !ok;
  console.log(`${ok ? "ok  " : "FAIL"} xiangqi-coupon in ${what}: ${slots} slots, ${used} used, G-code colors ${r.colours.join(" ")}; ` +
    `${r.hours.toFixed(2)} h, ${r.changes} color changes`);
}
// the board's words in each script
const FIRST = `${BOARD}&red=10801.10201.10101&black=10801.10101.10201`;
const g1 = x => Object.entries(x).map(([k, v]) => `${k}: ${v.toFixed(1)} g`).join(", ");
for (const [script, what] of [["hant", "Traditional Mandarin"], ["hans", "Simplified Mandarin"], ["yue", "Traditional Cantonese"]]) {
  const a = released["xiangqi-board"];
  for (const [which, off] of [["board", ""], ["board", "&off=talk"], ["hinge", ""]]) {
    const { bytes, swapped } = await remake(which, `d=1&${FIRST}&script=${script}${off}`, fetchers);
    const tag = `xiangqi-${which}-${script}${off ? "-talk-off" : ""}`, file = `${OUT}/${tag}.3mf`;
    writeFileSync(file, bytes);
    const r = slice(file, "0.4", tag);
    const used = Object.values(r.grams).filter(g => g > 0).length;
    let ok = swapped === (which === "board" ? 8 : 4) && used === 3;
    if (which === "board" && !off) ok &&= Math.abs(r.grams[3] - a.grams[3]) < 0.25 * a.grams[3] && Math.abs(r.hours - a.hours) < 0.1 * a.hours;
    if (off) ok &&= r.grams[3] < released[`script-${script}`].grams[3];
    if (which === "board" && !off) released[`script-${script}`] = r;
    failed ||= !ok;
    const was = which === "board" ? ` (released ${a.hours.toFixed(2)} h)` : "", wasG = which === "board" ? ` (released ${g1(a.grams)})` : "";
    console.log(`${ok ? "ok  " : "FAIL"} ${tag} (${what}${off ? ", the talk left off" : ""}): ${swapped} meshes swapped; ` +
      `${r.hours.toFixed(2)} h${was}; slots ${g1(r.grams)}${wasG}`);
  }
}
// and the files the Build page itself made (src/design_check.py keeps its downloads in out/downloads/): each the same
// file as made here, entry for entry, and each slices
for (const [script, what] of [["hant", "Traditional Mandarin"], ["hans", "Simplified Mandarin"], ["yue", "Traditional Cantonese"]]) {
  const file = `out/downloads/xiangqi-board-${script}-studio.3mf`;
  if (!existsSync(file)) { console.log(`--   ${file}: not there (run just design-check first)`); continue; }
  const mine = (await remake("board", `d=1&${FIRST}&script=${script}`, fetchers)).bytes;
  const [a, b] = [await unzip(readFileSync(file)), await unzip(mine)];
  const same = a.length === b.length && a.every((e, i) => e.name === b[i].name && Buffer.from(e.data).equals(Buffer.from(b[i].data)));
  const r = slice(file, "0.4", `downloaded-board-${script}`);
  const used = Object.values(r.grams).filter(g => g > 0).length;
  const ok = same && used === 3;
  failed ||= !ok;
  console.log(`${ok ? "ok  " : "FAIL"} the board downloaded from the Build page in ${what}: ${same ? "the same file, entry for entry" : "a different file"}; ` +
    `${r.hours.toFixed(2)} h; slots ${g1(r.grams)}`);
}
process.exit(failed ? 1 : 0);
