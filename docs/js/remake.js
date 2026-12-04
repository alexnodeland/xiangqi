// The Build page's downloads in the reader's design (js/build.js loads this only when a reader asks for one): the
// release's print file remade with the design this browser keeps (localStorage "xq-studio", the studio's link) in its
// three filament slots, any inscription left off printed in the color around it (js/threemf.js), and the tops the design
// chose swapped in (js/tops.js). Each starts from the release's 3MF with project settings, which the site carries in
// print/ (the Pages workflow copies them from the release named in pyproject.toml). Nothing leaves the browser.
// Pure but for the fetches, which a caller can hand in (tests/build-downloads.test.mjs runs it in node).
import { rewrite3mf } from "./threemf.js?v=f3095eb79a";
import { parse } from "./design.js?v=61b3ca4fd8";
import { swaps } from "./tops.js?v=3d71b2372b";
import { topsOf } from "./saved.js?v=8821f300ec";

// the three prints a design changes, by the studio's group: each print's file and threemf.js's kind of file
export const FILES = {
  board: { file: "xiangqi-board", kind: "board" },
  red: { file: "xiangqi-pieces-red", kind: "pieces" },
  black: { file: "xiangqi-pieces-black", kind: "pieces" },
};

/** The design in a store's text as its files take it: {colours: {board: [3 codes or #hex], red, black}, off: Set of
 * feature ids, tops: the set on the tops}, or null for none (design.js parse(), and the tops it leaves to tops.js). */
export function designOf(stored, studio, catalogue) {
  const d = parse(stored, studio, catalogue);
  if (!d) return null;
  return { ...d, tops: topsOf(stored) };  // js/saved.js
}

/**
 * What one print's file takes of a design, for threemf.js rewrite3mf(): the colors by the file's own slots (the black
 * pieces' file numbers its slots by color: data/studio.json file_slots), each a catalog color's own hex (never the
 * softened one the site draws), the Bambu line of each catalog color (data/bambu-pla.json line_info: its filament
 * profile), each inscription kept or left off, and the tops to swap in ({top id: form file}, for a set other than the
 * oldest; none for the board).
 */
export function argsFor(design, which, studio, catalogue) {
  const byCode = new Map(catalogue.colours.map(e => [e.code, e]));
  const map = studio.file_slots[which], colours = {}, filaments = {};
  for (const role of [1, 2, 3]) {
    const c = design.colours[which][role - 1], e = byCode.get(c);
    colours[map[role]] = (e ? e.hex : c).toUpperCase();
    if (e && catalogue.line_info[e.line]) filaments[map[role]] = catalogue.line_info[e.line];
  }
  const features = Object.fromEntries(studio.features.map(f => [f.id, !design.off.has(f.id)]));
  const tops = FILES[which].kind === "pieces" ? Object.fromEntries(Object.entries(swaps(studio.tops.sets, design.tops))
    .filter(([id]) => id.startsWith(which + "-"))) : {};
  return { kind: FILES[which].kind, colours, filaments, features, tops };
}

const ROOT = () => (typeof document !== "undefined" && document.documentElement.dataset.root) || "";
const json = f => fetch(`${ROOT()}data/${f}`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
const FETCH = {
  data: () => Promise.all([json("studio.json"), json("bambu-pla.json")]),
  base: file => fetch(`${ROOT()}print/${file}.3mf`).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }),
  form: (file, v) => fetch(`${ROOT()}models/tops/${file}.json${v ? "?v=" + v : ""}`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
};

/**
 * One print's file made to the design in the store's text: {bytes, name} (name: the release's, with -studio, as the
 * studio's downloads were named). `which` is board, red or black. Throws when there is no design or no base file; the
 * caller then gives the release's own.
 */
export async function remake(which, stored, fetchers = {}) {
  const get = { ...FETCH, ...fetchers };
  const [studio, catalogue] = await get.data();
  const design = designOf(stored, studio, catalogue);
  if (!design) throw new Error("no design");
  const a = argsFor(design, which, studio, catalogue), forms = {};
  for (const [id, file] of Object.entries(a.tops)) forms[id] = await get.form(file, studio.tops.forms && studio.tops.forms[file]);
  const tops = Object.keys(forms).length ? { set: design.tops, forms } : null;
  const { bytes } = await rewrite3mf(await get.base(FILES[which].file), a.kind, a.colours, a.features, a.filaments, tops);
  return { bytes, name: `${FILES[which].file}-studio.3mf` };
}
