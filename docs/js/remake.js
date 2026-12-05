// The Build page's downloads in the reader's design (js/build.js loads this only when a reader asks for one): the
// release's print file remade with the design this browser keeps (localStorage "xq-studio", the studio's link) in its
// filament slots (three; the piece test's as many as the design's filaments), any inscription left off printed in the
// color around it (js/threemf.js), the tops the design chose swapped in (js/tops.js), and the board's face in the script
// it chose (js/facescript.js: the board's and the hinge test's river, palace and talk). Each starts from the
// release's 3MF with project settings, which the site carries in print/ (the Pages workflow copies them from the release
// named in pyproject.toml). Nothing leaves the browser.
// Pure but for the fetches, which a caller can hand in (tests/build-downloads.test.mjs runs it in node).
import { rewrite3mf } from "./threemf.js?v=5e3ce1eff3";
import { parse, testSlots } from "./design.js?v=d923e2393d";
import { swaps } from "./tops.js?v=3d71b2372b";
import { topsOf } from "./saved.js?v=98dd680ec6";
import { fileOf } from "./facescript.js?v=94f46a9a20";

// the five prints a design remakes: each print's file, threemf.js's kind of file, and the studio's group whose colors
// it prints in. The two tests: the hinge test is a piece of the board, its parts in the board's slots (case, face,
// lines); the piece test holds both sides' pieces, in as many slots as the two sides have filaments (design.js
// testSlots())
export const FILES = {
  coupon: { file: "xiangqi-coupon", kind: "coupon" },
  hinge: { file: "xiangqi-hinge-coupon", kind: "board", group: "board", face: "hinge" },
  red: { file: "xiangqi-pieces-red", kind: "pieces", group: "red" },
  black: { file: "xiangqi-pieces-black", kind: "pieces", group: "black" },
  board: { file: "xiangqi-board", kind: "board", group: "board", face: "board" },
};
// the piece test's four pieces, by their tops' ids (src/pieces.py; render/objects.py's still and loops.js's stand-in
// show the same four: tests/build-downloads.test.mjs)
export const PIECE_TEST = ["black-general", "red-horse", "red-chariot", "black-soldier"];

/** The design in a store's text as its files take it: {colours: {board: [3 codes or #hex], red, black}, off: Set of
 * feature ids, script: the board's script, tops: the set on the tops}, or null for none (design.js parse(), and the
 * tops it leaves to tops.js). */
export function designOf(stored, studio, catalogue) {
  const d = parse(stored, studio, catalogue);
  if (!d) return null;
  return { ...d, tops: topsOf(stored) };  // js/saved.js
}

/**
 * What one print's file takes of a design, for threemf.js rewrite3mf(): the colors by the file's own slots (the black
 * pieces' file numbers its slots by color: data/studio.json file_slots; the piece test's are design.js testSlots()'s,
 * `at` each side's slot for each role), each a catalog color's own hex (never the softened one the site draws), the
 * Bambu line of each catalog color (data/bambu-pla.json line_info: its filament profile), each inscription kept or left
 * off, the tops to swap in ({top id: form file}, for a set other than the oldest; the file's own pieces' only; none
 * for the board's), and the board's script (its models/script file for the board or the hinge test, for a script
 * other than mixed; null otherwise).
 */
export function argsFor(design, which, studio, catalogue) {
  const byCode = new Map(catalogue.colours.map(e => [e.code, e])), f = FILES[which], colours = {}, filaments = {};
  const put = (slot, c) => {
    const e = byCode.get(c);
    colours[slot] = (e ? e.hex : c).toUpperCase();
    if (e && catalogue.line_info[e.line]) filaments[slot] = catalogue.line_info[e.line];
  };
  let at = null;
  if (f.kind === "coupon") {
    const plan = testSlots(design.colours);
    plan.order.forEach((c, i) => put(i + 1, c));
    at = plan.at;
  } else {
    const map = studio.file_slots[f.group];
    for (const role of [1, 2, 3]) put(map[role], design.colours[f.group][role - 1]);
  }
  const features = Object.fromEntries(studio.features.map(x => [x.id, !design.off.has(x.id)]));
  const mine = id => f.kind === "coupon" ? PIECE_TEST.includes(id) : f.kind === "pieces" && id.startsWith(f.group + "-");
  const tops = Object.fromEntries(Object.entries(swaps(studio.tops.sets, design.tops)).filter(([id]) => mine(id)));
  return { kind: f.kind, colours, filaments, features, tops, at, script: f.face ? fileOf(design.script, f.face) : null };
}

const ROOT = () => (typeof document !== "undefined" && document.documentElement.dataset.root) || "";
const json = f => fetch(`${ROOT()}data/${f}`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
const FETCH = {
  data: () => Promise.all([json("studio.json"), json("bambu-pla.json")]),
  base: file => fetch(`${ROOT()}print/${file}.3mf`).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }),
  form: (file, v) => fetch(`${ROOT()}models/tops/${file}.json${v ? "?v=" + v : ""}`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
  script: (file, v) => fetch(`${ROOT()}models/script/${file}.json${v ? "?v=" + v : ""}`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
};

/**
 * One print's file made to the design in the store's text: {bytes, name, slots, swapped} (name: the release's, with
 * -studio, as the studio's downloads were named; how many filament slots it has, and top meshes it swapped). `which` is
 * a key of FILES. Throws when there is no design or no base file; the caller then gives the release's own.
 */
export async function remake(which, stored, fetchers = {}) {
  const get = { ...FETCH, ...fetchers };
  const [studio, catalogue] = await get.data();
  const design = designOf(stored, studio, catalogue);
  if (!design) throw new Error("no design");
  const a = argsFor(design, which, studio, catalogue), forms = {};
  for (const [id, file] of Object.entries(a.tops)) forms[id] = await get.form(file, studio.tops.forms && studio.tops.forms[file]);
  const tops = Object.keys(forms).length ? { set: design.tops, forms } : null;
  const script = a.script ? await get.script(a.script, studio.scripts && studio.scripts.files && studio.scripts.files[a.script]) : null;
  const { bytes, slots, swapped } = await rewrite3mf(await get.base(FILES[which].file), a.kind, a.colours, a.features, a.filaments, tops, a.at, script);
  return { bytes, name: `${FILES[which].file}-studio.3mf`, slots, swapped };
}
