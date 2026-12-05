// The script of the words on the board's face (Alex, 2026-12-04: "For the River, Palace and Table Talk notes on the
// board, we should be able to choose traditional or simplified modern Chinese script"): the Design page's choice
// (data/studio.json scripts), for the 3D boards (js/script3d.js) and the Build page's downloads (js/threemf.js).
//
// "mixed" is the released board's: Mandarin in Simplified with pinyin, Cantonese in Traditional with Jyutping. Each
// other script ("hans" Simplified Mandarin, "hant" Traditional Mandarin, "yue" Traditional Cantonese) changes the
// river, the palace and the talk on both halves, and the field around them, whose pockets lie where the words do:
// shipped as models/script/<script>-board.json (and -hinge.json, the hinge test's two halves of the river) by
// src/board_scripts.py, each part's top face as FreeCAD meshed it for print, in micrometers in the board's frame. A part
// is a prism through the board's 1 mm inlay layer, so js/tops.js prism() makes the whole closed mesh from that face, as
// src/board_scripts.py made and checked it. Pure: no page touched, so node runs it too (tests/facescript.test.mjs).
import { prism } from "./tops.js?v=3d71b2372b";

export const DEFAULT = "mixed";
export const SCRIPTS = ["mixed", "hans", "hant", "yue"];
/** A script's id from a link or a store: anything unknown, or none, is mixed (old links keep the released board). */
export const scriptOf = v => SCRIPTS.includes(v) ? v : DEFAULT;
/** The parts a script changes, as the print files name them: each half's field and words; the hinge test's field and
 * river (its box reaches no palace and no talk). */
export const PARTS = {
  board: ["field A", "river A", "palace A", "talk A", "field B", "river B", "palace B", "talk B"],
  hinge: ["field A", "river A", "field B", "river B"],
};
/** A script's file for a print (board or hinge): models/script/<script>-<kind>.json, or null for mixed. */
export const fileOf = (script, kind) => scriptOf(script) === DEFAULT ? null : `${scriptOf(script)}-${kind}`;

/** One part of a script's file as a closed mesh: {positions: [x, y, z, …] mm, triangles}, the board's frame. */
export const partMesh = (file, name) => prism(file.parts[name], ...file.z_mm, file.unit_mm);
/**
 * A field's wall along the river, from its closed mesh (partMesh(); `top`: how many triangle corners its top face has,
 * which prism() lists first, then the floor's as many, then the walls): the wall triangles whose corners all lie at the
 * edge nearest the fold. It is the one wall of a part a 3D board shows: each half's face meets the fold there and
 * nothing covers it (the body starts at the same edge), seen as the board folds. [a, b, c, …]
 */
export function riverWall({ positions: P, triangles: all }, top) {
  let edge = Infinity;
  for (let i = 1; i < P.length; i += 3) edge = Math.min(edge, Math.abs(P[i]));
  const out = [];
  for (let k = 2 * top; k < all.length; k += 3) {
    const tri = [all[k], all[k + 1], all[k + 2]];
    if (tri.every(v => Math.abs(Math.abs(P[3 * v + 1]) - edge) < 1e-3)) out.push(...tri);
  }
  return out;
}

// --- a script on a scene's board (js/script3d.js makes each part's geometry) -----------------------------------------
// The board's meshes are named as render/export_glb.py names them (board-field-A, board-river-B, …); every scene that
// draws the board (the studio's stage, Play's 3D board, the set standing on the landing page and on Build) puts a
// script on them with applier(), which takes a model's meshes as nodes of any tree with traverse() (three.js's
// Object3D), so node checks it too.
export const PART_MESH = /^board-(field|river|palace|talk)-([AB])$/;
/**
 * apply(root): `script` on every board part under root, given each part's geometry (got: {"field A": geometry, …},
 * the script's) and a WeakMap that keeps each mesh's own geometry from the first time it is seen (a scene turns its
 * own clones, never the models it clones from). Mixed gives every part its own back; a part whose geometry isn't in
 * `got` is left as it is. Returns how many meshes changed.
 */
export function applier(script, got, own) {
  const s = scriptOf(script);
  const apply = root => {
    let n = 0;
    root.traverse(o => {
      const m = o.isMesh && PART_MESH.exec(o.name);
      if (!m) return;
      if (!own.has(o)) own.set(o, o.geometry);
      const name = `${m[1]} ${m[2]}`;
      if (s !== DEFAULT && !(got && got[name])) return;
      const g = s === DEFAULT ? own.get(o) : got[name];
      if (o.geometry !== g) { o.geometry = g; n++; }
    });
    return n;
  };
  apply.script = s;
  return apply;
}
