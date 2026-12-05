// The board's script on the 3D models (Alex, 2026-12-04), for every scene that draws the board: the studio's stage
// (studio.js), Play's 3D board (play3d.js), and the set standing on the landing page and on Build (loops.js stand()).
// A board in a script other than mixed (the released board's) takes that script's field, river, palace and talk on
// each half (docs/models/script/<script>-board.json, src/board_scripts.py, made by js/facescript.js), in place of the
// meshes its model carries; the lines, the file numbers and the body keep their own. A script's file is fetched before
// any part changes (prepare()), so a scene turns to it at once, never part by part; for mixed nothing is fetched at all,
// and a model's own parts come back.
import * as THREE from "three";
import { DEFAULT, applier, fileOf, partMesh, riverWall, scriptOf } from "./facescript.js?v=94f46a9a20";

const ROOT = document.documentElement.dataset.root || "";
const geos = new Map();
/**
 * A script's parts ({"field A": BufferGeometry, …}) as the models carry the board's (render/export_glb.py: millimeters
 * under a node scaled to meters, y up, so the print's (x, y, z) is (x, z, -y)), each triangle its own, so every face
 * shades flat as the printed one does. Only what can be seen is drawn: each part's top face (the parts are flush
 * inlays, so their walls and floor lie inside the board), and the field's wall along the river, where each half's face
 * meets the fold and nothing covers it (seen as the board folds; the body starts at the same edge). The whole prism is
 * the print's (js/threemf.js). studio: data/studio.json, whose scripts.files src/i18n.py fills with each file's hash.
 */
export function geoOf(script, studio) {
  const file = fileOf(script, "board");
  if (!geos.has(file)) {
    const v = studio && studio.scripts && studio.scripts.files && studio.scripts.files[file];
    geos.set(file, fetch(`${ROOT}models/script/${file}.json${v ? "?v=" + v : ""}`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(data => {
        const out = {};
        for (const name of Object.keys(data.parts)) {
          // (prism() lists the top face's triangles first, as many as the part's own, then the floor's, then the walls)
          const mesh = partMesh(data, name), P = mesh.positions, n = data.parts[name].t.length;
          const T = mesh.triangles.slice(0, n).concat(name.startsWith("field") ? riverWall(mesh, n) : []);
          const pos = new Float32Array(T.length * 3);
          for (let k = 0; k < T.length; k++) {
            const i = 3 * T[k];
            pos[3 * k] = P[i];
            pos[3 * k + 1] = P[i + 2];
            pos[3 * k + 2] = -P[i + 1];
          }
          const g = new THREE.BufferGeometry();
          g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
          g.computeVertexNormals();
          g.userData.script = data.script;
          out[name] = g;
        }
        return out;
      }));
    geos.get(file).catch(() => geos.delete(file));
  }
  return geos.get(file);
}

// each board part's own geometry, kept the first time it is seen (js/facescript.js applier())
const own = new WeakMap();
/**
 * The script's parts, fetched: resolves to apply(root), which puts the script on every board part under root and gives
 * the others their own back; it returns how many meshes changed. studio: data/studio.json.
 */
export async function prepare(script, studio) {
  const s = scriptOf(script);
  return applier(s, s === DEFAULT ? null : await geoOf(s, studio), own);
}
/** Which script a mesh wears now (for the checks: the script, or null for the model's own). */
export const scriptOfMesh = mesh => (mesh.geometry && mesh.geometry.userData.script) || null;
