// The reader's set of tops on the 3D models (Alex, 2026-12-04: "all the design page changes should be reflected in all
// tabs"), for every scene that draws a piece: the studio's stage (studio.js), Play's 3D board (play3d.js), and the set
// standing on the landing page and on Build (loops.js stand(), loop()). A piece whose top the set changes takes its
// form's glyph and disc (docs/models/tops/<script>-<code point>.json, src/top_sets.py, made into the closed prisms the
// print has by js/tops.js), in place of the meshes its model carries; every other piece keeps its own. A set's forms
// are all fetched before any top changes (prepare()), so a scene turns to a set at once, never piece by piece; for the
// oldest set nothing is fetched at all, and a model's own tops come back.
import * as THREE from "three";
import { applier, formsFor, setOf, topMeshes, topsUnder } from "./tops.js?v=3d71b2372b";

const ROOT = document.documentElement.dataset.root || "";
const forms = new Map(), geos = new Map();
// models/tops/<form>.json, by its hash as served (src/i18n.py writes the hashes into studio.json's tops.forms)
function loadForm(file, studio) {
  if (!forms.has(file)) {
    const v = studio.tops.forms && studio.tops.forms[file];
    const got = fetch(`${ROOT}models/tops/${file}.json${v ? "?v=" + v : ""}`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
    forms.set(file, got);
    got.catch(() => forms.delete(file));
  }
  return forms.get(file);
}
/**
 * A form's glyph and disc ({glyph, disc}: BufferGeometry) as the models carry a piece's (render/export_glb.py:
 * millimeters under a node scaled to meters, y up, so the print's (x, y, z) is (x, z, -y)), each triangle its own, so
 * every face shades flat as the printed one does. Only their top face is drawn: the two are flush inlays, so their
 * walls and floor lie inside the piece, never seen (the whole prism, js/tops.js prism(), is the print's: a form's
 * top face is about a quarter of its triangles, and 32 pieces of them would have added half the story's light set).
 * The light models (docs/models/lite) and the chariot taken apart (its tops whole in its first section) keep the same
 * frame.
 */
export function geoOf(file, studio) {
  if (!geos.has(file)) {
    geos.set(file, loadForm(file, studio).then(form => {
      const meshes = topMeshes(form), out = {};
      for (const part of ["glyph", "disc"]) {
        // (prism() lists the top face's triangles first, as many as the form's own)
        const { positions: P, triangles: all } = meshes[part], T = all.slice(0, form[part].t.length), pos = new Float32Array(T.length * 3);
        for (let k = 0; k < T.length; k++) {
          const i = 3 * T[k];
          pos[3 * k] = P[i];
          pos[3 * k + 1] = P[i + 2];
          pos[3 * k + 2] = -P[i + 1];
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        g.computeVertexNormals();
        g.userData.form = file;
        out[part] = g;
      }
      return out;
    }));
    geos.get(file).catch(() => geos.delete(file));
  }
  return geos.get(file);
}

// each top mesh's own geometry, kept the first time it is seen (js/tops.js applier())
const own = new WeakMap();
/**
 * Every form a set needs, fetched (only those of the tops under `only`, an object of the scene, where one is given:
 * the studio's one piece): resolves to apply(root), which puts the set on every top under root (a mesh named as a
 * piece's top) and gives the others their own back; it returns how many meshes changed. studio: data/studio.json.
 */
export async function prepare(set, studio, only = null) {
  const sets = studio && studio.tops ? studio.tops.sets : { oldest: {} }, files = formsFor(sets, setOf(set), only && topsUnder(only));
  const got = Object.fromEntries(await Promise.all(files.map(async f => [f, await geoOf(f, studio)])));
  return applier(sets, setOf(set), got, own);
}
/** Whether a mesh wears another set's top now (for the checks: the form's file, or null for its own). */
export const formOf = mesh => (mesh.geometry && mesh.geometry.userData.form) || null;
