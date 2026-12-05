// The set's loops, live, in the reader's studio design. docs/js/renders.js gives a loop marked data-render="<loop>" the
// still of its key frame at once; as the loop nears the screen it hands it here, and the loop is played over that
// still as its motion over the set's own models (docs/models, the studio's), scripted from render/animate.py's keys and
// camera, lit as its scene, through Blender's own view transform for the shot (a LUT, docs/renders/<loop>/lut.png),
// with ambient occlusion, a soft-shadowed key light, multisampling and supersampling. It fades in on its key frame and
// plays on from there. One renderer for the page; one loop plays at a time, only while it is on screen and the tab is
// visible. With reduced motion renders.js never hands one over: the still stays. "Show the original" stops them all.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { RectAreaLightUniformsLib } from "three/addons/lights/RectAreaLightUniformsLib.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { SMAAPass } from "three/addons/postprocessing/SMAAPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { meshSlot } from "./design.js?v=d923e2393d";
import { prepare } from "./tops3d.js?v=42284e8cda";
import { prepare as prepareScript } from "./script3d.js?v=30ea38ce62";

const ROOT = document.documentElement.dataset.root || "";
// a phone's budget for WebGL: a touch screen draws at no more than 1.5 pixels a CSS pixel and without multisampling,
// any other screen at no more than 2
const coarse = () => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
const ratio = () => Math.min(typeof devicePixelRatio === "number" ? devicePixelRatio : 1, coarse() ? 1.5 : 2);
// a software renderer (where a GPU is on the browser's blocklist, Chrome draws WebGL with SwiftShader, on the CPU):
// asked once a page, of a throwaway context. Such a renderer draws the standing objects at one pixel a CSS pixel and
// without multisampling, each sample of which it pays for on the CPU (2026-12-02: a phone-sized frame of the story
// took half a second there with them)
let soft = null;
const software = () => {
  if (soft !== null) return soft;
  soft = false;
  try {
    const gl = document.createElement("canvas").getContext("webgl2") || document.createElement("canvas").getContext("webgl");
    const info = gl && gl.getExtension("WEBGL_debug_renderer_info");
    soft = !!info && /swiftshader|llvmpipe|softpipe|software|basic render/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
    if (gl) gl.getExtension("WEBGL_lose_context")?.loseContext();
  } catch (e) { /* no answer: a GPU */ }
  return soft;
};
const S = 0.001, T = 8.0, WELL_D = 4.8, PIECE_H = 9.0, R_K = 3.5;  // out/board/report.json
const FPS = 24;
// the loops, as render/animate.py makes them: the scene's lights and world, the camera, and what moves
export const SHOTS = {
  // gain: the light before the view transform, fitted per loop on the script's own colors against its EEVEE frames
  // (and checked on the other designs, which it wasn't fitted on): three.js's lighting of the scene runs bright
  fold: {
    frames: 7 * FPS, exposure: -0.7, gain: 0.90, world: [[0.80, 0.78, 0.74], 0.6], plane: 4,
    lights: [[[0.25, -0.45, 0.6], [40, 0, 25], 45, 0.6], [[-0.5, 0.1, 0.4], [-20, -60, 0], 14, 0.8], [[0.0, 0.3, 0.7], [-25, 0, 0], 14, 0.8]],
    camera: [[0.36, -0.46, 0.40], [0, 0.0, 0.01], 50],
    // standing free on the page (stand(), the Build page's .obj[data-shot=fold]): drawn back so the lid's whole sweep
    // stays in a 16:9 box, as its still (src/story_posters.py) frames it; the near plane far enough out that the face's
    // inlays, flush with it, don't fight it for the depth (WebKit's buffer is coarser than Chromium's)
    clearCamera: [[0.42, -0.56, 0.46], [0, 0, 0.014], 53], aspect: 16 / 9, near: 0.05,
    // half B about the hinge (degrees), by frame: animate.py fold()'s keys, eased as Blender's Bezier keys
    keys: n => [[1, 0], [Math.floor(0.15 * n), 0], [Math.floor(0.45 * n), -180], [Math.floor(0.62 * n), -180], [Math.floor(0.90 * n), 0], [n, 0]],
    /** The open case turned over (trays up), the pieces upside down in half A's wells; half B folds about the hinge. */
    async build({ root, dress, zUp, cells }) {
      const flip = new THREE.Group(); flip.rotation.set(0, Math.PI, 0, "ZYX"); flip.position.z = T * S; root.add(flip);
      const board = zUp(await lite("board")); dress(board); flip.add(board);
      const halfA = board.getObjectByName("halfA"), halfB = board.getObjectByName("halfB");
      await Promise.all(cells.map(async c => {
        const p = zUp(await lite(`${c.side}-${c.kind.toLowerCase()}`)); dress(p);
        p.position.set(c.x * S, c.y * S, (WELL_D - PIECE_H / 2) * S);
        p.rotation.set(Math.PI, 0, Math.PI, "ZYX");
        const holder = new THREE.Group(); holder.rotation.x = -Math.PI / 2; holder.add(p); halfA.add(holder);
      }));
      const keys = this.keys(this.frames);
      return { frame: f => { halfB.rotation.x = keyed(keys, f) * Math.PI / 180; } };
    },
  },
  flyover: {
    frames: 8 * FPS, exposure: -0.7, gain: 0.87, world: [[0.80, 0.78, 0.74], 0.6], plane: 4,
    lights: [[[0.25, -0.45, 0.6], [40, 0, 25], 45, 0.6], [[-0.5, 0.1, 0.4], [-20, -60, 0], 14, 0.8], [[0.0, 0.3, 0.7], [-25, 0, 0], 14, 0.8]],
    camera: [[0, -0.36, 0.17], [0, 0, 0], 40],
    clearCamera: [[0, -0.5, 0.24], [0, 0, -0.02], 48], aspect: 16 / 9, near: 0.05,  // standing free: the whole board at every turn
    /** The board set up for a game, standing on its feet; the camera on a pivot at the center, one turn. */
    async build({ root, dress, zUp }) {
      const lift = new THREE.Group(); lift.position.z = R_K * S; root.add(lift);
      const board = zUp(await lite("board")); dress(board); lift.add(board);
      await Promise.all(START.map(async ([side, kind, x, y, rot]) => {
        const p = zUp(await lite(`${side}-${kind.toLowerCase()}`)); dress(p);
        p.position.set(x * S, y * S, (T + 4.5) * S);
        p.rotation.set(0, 0, rot * Math.PI / 180, "ZYX");
        lift.add(p);
      }));
      // the pivot's turn at frame f: 0 at 1, a whole turn at n + 1, linear, as animate.py keys it (a steady orbit,
      // its seam without a stop; tests/test_animate.py checks Blender keeps it so)
      const n = this.frames;
      return { orbit: f => 2 * Math.PI * (f - 1) / n };
    },
  },
  assemble: {
    frames: 8 * FPS, exposure: -0.7, gain: 0.89, world: [[0.80, 0.78, 0.74], 0.6], plane: 4,
    lights: [[[0.25, -0.45, 0.6], [40, 0, 25], 45, 0.6], [[-0.5, 0.1, 0.4], [-20, -60, 0], 14, 0.8], [[0.0, 0.3, 0.7], [-25, 0, 0], 14, 0.8]],
    camera: [[0.26, -0.40, 0.33], [0, 0, 0.035], 42],
    // standing free: held still (not the loop's drift in and out), wide enough for the pieces at their highest
    clearCamera: [[0.30, -0.47, 0.39], [0, 0.012, 0.014], 38], aspect: 16 / 9, near: 0.05,
    /** All 32 pieces hover above the board, settle onto their points front ranks first, hold, and lift away; the
     * camera drifts in as they settle and back out as they lift. animate.py assemble()'s keys, eased as Blender's. */
    async build({ root, dress, zUp }) {
      const n = this.frames, z = T + 4.5, F = x => Math.floor(x * n);
      const lift = new THREE.Group(); lift.position.z = R_K * S; root.add(lift);
      const board = zUp(await lite("board")); dress(board); lift.add(board);
      const pieces = await Promise.all(START.map(async ([side, kind, x, y, rot]) => {
        const p = zUp(await lite(`${side}-${kind.toLowerCase()}`)); dress(p);
        const ay = Math.abs(y), delay = F(0.06 + 0.22 * (ay - 34.5) / 69.0 + 0.04 * Math.abs(x) / 92.0);
        const high = z + 70 + 0.25 * ay, land = Math.min(delay + F(0.22), F(0.62));
        const at = [1, delay, land, F(0.78), F(0.96), n];
        p.position.set(x * S, y * S, z * S);
        lift.add(p);
        return { p, rot, height: at.map((f, i) => [f, [high, high, z, z, high, high][i]]), spin: at.map((f, i) => [f, [90, 90, 0, 0, 90, 90][i]]) };
      }));
      // the camera: location and Blender's own Euler angles (track -Z to the target, Y up), keyed and eased per channel
      const wide = [[0.26, -0.40, 0.33], [0, 0.0, 0.035]], close = [[0.215, -0.345, 0.27], [0, -0.024, 0.0]];
      const track = ([loc, tgt]) => {
        const c = new THREE.PerspectiveCamera(); c.up.set(0, 0, 1); c.position.set(...loc); c.lookAt(...tgt);
        const e = new THREE.Euler().setFromQuaternion(c.quaternion, "ZYX");
        return [...loc, e.x, e.y, e.z];
      };
      const W = track(wide), C = track(close), at = [1, F(0.08), F(0.62), F(0.80), F(0.97), n], by = [W, W, C, C, W, W];
      const channels = W.map((_, k) => at.map((f, i) => [f, by[i][k]]));
      return {
        frame: f => { for (const q of pieces) { q.p.position.z = keyed(q.height, f) * S; q.p.rotation.set(0, 0, (q.rot + keyed(q.spin, f)) * Math.PI / 180, "ZYX"); } },
        camera: f => { const v = channels.map(c => keyed(c, f)); return { loc: v.slice(0, 3), euler: v.slice(3) }; },
      };
    },
  },
  explode: {
    // the chariot as the printer makes it (Alex, 2026-12-01: "the slices at the pauses and the metal disc and the
    // magnet being inserted"): turned over onto its top face, as it prints, it parts into the three sections the
    // printer makes, cut at the two pauses (src/slice_pieces.py), with the steel disc and the magnet over the pockets
    // they drop into; then it closes up in build order, as the print goes, and turns back. The cut faces show the
    // print's walls and its grid infill. Seen three-quarters from above, so every cut face and pocket shows
    frames: 6 * FPS, exposure: -0.7, gain: 0.86,
    shadow: { angle: 0.35, radius: 24 }, world: [[0.80, 0.78, 0.74], 0.6], plane: 4,
    lights: [[[0.25, -0.45, 0.6], [40, 0, 25], 45, 0.6], [[-0.5, 0.1, 0.4], [-20, -60, 0], 14, 0.8], [[0.0, 0.3, 0.7], [-25, 0, 0], 14, 0.8]],
    camera: [[0.030, -0.0823, 0.0647], [0, 0, 0.0195], 55],
    // standing free on the page (stand()), in a 5:4 box (render/objects.py CLEAR_CAMERA, held equal); its shadow
    // reaches about this far (meters)
    clearCamera: [[0.030, -0.0823, 0.0647], [0, 0, 0.0195], 55], reach: 0.06,
    aspect: 1.25,  // render/objects.py's still (1600 x 1280): a box of any shape shows all of it
    // in a box much wider than that (the Build page's, the drawing's 2:1), the piece apart fills the drawing's extent:
    // its height the box's, standing where the drawing's piece stands (a little over a quarter in from the left), its
    // leaders to the right where the drawing's words are (stand(): fitted at the frame it's apart and held)
    fit: { at: 85, wide: 1.6, x: 0.27, y: 0.5, h: 0.9 },
    async build({ root, dress, zUp }) {
      const P = await printed("black", dress, zUp), h = new THREE.Group();
      h.position.z = PIECE_HH * S; h.add(P.g); root.add(h);
      return { frame: f => P.at((f - 1) / this.frames), marks: () => P.marks() };
    },
  },
  story: {
    // the landing page's one object (js/story.js): the whole set through its real states, driven by the reader's scroll
    // (T from 0 to 7, frame 1 + 100 T): the case closed on the table; opened on its hinge, the pieces in their wells
    // and the guide in the lid (1); the pieces taken out and set beside it, the wells' lineage bare (2); the open board
    // turned over in the hands, face up on its feet (3); the pieces on their points, set up for a game (4); the
    // colorway through the studio's themes and home (5); one piece lifted and taken apart (6); the set, turned slowly
    // round (7). Seen in a square: the stills (src/story_posters.py) and the live view frame it the same.
    frames: 701, aspect: 1, reach: 0.34, shadowMap: 1024,
    camera: [[0, -0.44, 0.44], [0, 0, 0], 45],
    async build({ root, dress, zUp, cells, slotMat, sweep = [] }) {
      const ss = (a, b, t) => { const u = Math.max(0, Math.min(1, (t - a) / (b - a))); return u * u * (3 - 2 * u); };
      // the set from its light models (lite(), below): a piece here is 25 to 120 pixels across, and the full ones are
      // 7 million triangles a frame (2026-12-02); the chariot taken apart is seen close, and is the full sliced one
      // the whole set in one group, which the reader turns over in hand at the story's end (hand(), whole)
      const all = new THREE.Group(); root.add(all);
      const B = new THREE.Group(); all.add(B);
      const board = zUp(await lite("board")); dress(board); B.add(board);
      const halfB = board.getObjectByName("halfB");
      // each piece's well, its place beside the board, and its point: the k-th of a side and kind in each
      const byKind = list => { const m = new Map(); for (const e of list) { const k = e.side + e.kind; m.set(k, [...(m.get(k) || []), e]); } return m; };
      const starts = byKind(START.map(([side, kind, x, y, rot]) => ({ side, kind, x, y, rot })));
      const seen = new Map(), aside = { red: 0, black: 0 };
      const ps = await Promise.all(cells.map(async c => {
        const k = c.side + c.kind, i = seen.get(k) || 0; seen.set(k, i + 1);
        const st = starts.get(k)[i], a = aside[c.side]++;
        const g = new THREE.Group(), p = zUp(await lite(`${c.side}-${c.kind.toLowerCase()}`)); dress(p); g.add(p); all.add(g);
        // stored upright in half A's wells of the case turned trays up (x mirrored); beside it on the table, red to the
        // left and black to the right, four by four; on its point on the face of the board standing on its feet
        const well = [-c.x, c.y, T - WELL_D + PIECE_H / 2, 0];
        const sgn = c.side === "red" ? -1 : 1, col = a % 4, row = Math.floor(a / 4);
        const side = [sgn * (152 + 24 * col), 36 - 24 * row, PIECE_H / 2, 0];
        const point = [st.x, st.y, R_K + T + PIECE_H / 2, st.rot];
        return { g, p, well, side, point, out: (c.y + 103.5) / 69 * 0.6 + (c.side === "black") * 0.4, in: (Math.abs(st.y) - 34.5) / 69 };
      }));
      // the piece that comes apart: red's chariot on the near left corner, as the printer makes it (printed(): its
      // three sections, the steel disc and the magnet), standing in for the whole model
      const X = ps.find(q => q.point[0] === FILES[0] && q.point[1] === -103.5);
      X.P = await printed("red", dress, zUp);
      X.g.remove(X.p); X.g.add(X.P.g);
      // the sweep: each slot's color and finish from the reader's own through the themes and back
      const base = Object.fromEntries(Object.entries(slotMat).map(([k, m]) => [k, { c: m.color.clone(), r: m.roughness, m: m.metalness }]));
      const looks = [base, ...sweep.map(t => Object.fromEntries(["board", "red", "black"].flatMap(g => t[g].map((x, i) =>
        [g + (i + 1), { c: new THREE.Color(x.hex), r: x.roughness, m: x.metalness }])))), base];
      // never a color between two colorways: each holds, and the next crosses the set file by file, a wipe along the
      // board's files from the reader's left (its line stops between files, so a piece is always wholly one or the
      // other). The slots' materials draw the next colorway left of the line (uWipe, in the world's x)
      const wipe = { value: -1 };
      for (const m of Object.values(slotMat)) {
        const b = m.userData.next = { c: { value: new THREE.Color() }, r: { value: 0.5 }, m: { value: 0 } };
        m.onBeforeCompile = sh => {
          Object.assign(sh.uniforms, { uWipe: wipe, uNext: b.c, uNextR: b.r, uNextM: b.m });
          sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying float vWX;")
            .replace("#include <project_vertex>", "#include <project_vertex>\nvWX = (modelMatrix * vec4(transformed, 1.0)).x;");
          sh.fragmentShader = sh.fragmentShader
            .replace("#include <common>", "#include <common>\nvarying float vWX;\nuniform float uWipe, uNextR, uNextM;\nuniform vec3 uNext;")
            .replace("vec4 diffuseColor = vec4( diffuse, opacity );", "vec4 diffuseColor = vec4( vWX < uWipe ? uNext : diffuse, opacity );")
            .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nif (vWX < uWipe) roughnessFactor = uNextR;")
            .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nif (vWX < uWipe) metalnessFactor = uNextM;");
        };
        m.customProgramCacheKey = () => "wipe";
      }
      const put = (m, l) => { m.color.copy(l.c); m.roughness = l.r; m.metalness = l.m; };
      const colour = t => {
        const n = looks.length - 1, k = Math.floor((t - SWEEP[0]) / SWEEP[1]);
        if (k < 0 || k >= n) { for (const [key, m] of Object.entries(slotMat)) put(m, (k < 0 ? looks[0] : looks[n])[key] || base[key]); wipe.value = -1; return; }
        const u = (t - SWEEP[0] - k * SWEEP[1]) / SWEEP[1], w = (u - SWEEP[2]) / (1 - SWEEP[2]);
        for (const [key, m] of Object.entries(slotMat)) {
          put(m, looks[k][key] || base[key]);
          const b = looks[k + 1][key] || base[key], nx = m.userData.next;
          nx.c.value.copy(b.c); nx.r.value = b.r; nx.m.value = b.m;
        }
        // the line between files j - 1 and j (j from 0 to 9, the board's edges beyond): none yet, then file by file
        const j = w < 0 ? -1 : Math.min(10, Math.floor(w * 11)) - 1;
        wipe.value = j < 0 ? -1 : j > 9 ? 1 : (j - 4.5) * 0.023;
      };
      const box = new THREE.Box3();
      const at = (q, a, b, u, lift) => {  // a piece between two places, carried in an arc
        const h = lift * Math.sin(Math.PI * u);
        q.g.position.set((a[0] + (b[0] - a[0]) * u) * S, (a[1] + (b[1] - a[1]) * u) * S, (a[2] + (b[2] - a[2]) * u + h) * S);
        q.g.rotation.set(0, 0, (a[3] + (b[3] - a[3]) * u) * Math.PI / 180);
      };
      // the camera by T: where it stands, what it looks at, its lens (Blender's mm across the square)
      const orbit = a => [0.36 * Math.sin(a), -0.36 * Math.cos(a), 0.27];
      // where the chariot is taken apart: on the table beside the board (its center at its half height), the camera
      // three-quarters above it, the board out of the picture behind
      const X1 = [-0.245, 0.0, PIECE_H / 2 * S], XT = [X1[0], X1[1], 0.0195];
      // the case shut, three-quarters from the right, filling the frame a little above its middle (it rests on the page
      // under the head's card, and shows with the first scroll on a wide screen, whose stage is a screen tall)
      const views = [[0, [0.25, -0.40, 0.25], [0, -0.06, -0.036], 50], [1, [0, -0.316, 0.325], [0, -0.005, 0], 45],
        // the pieces out, the wells bare: down close over half A's lineage (Learn ends there), then back for Play
        [1.72, [0, -0.215, 0.235], [0, -0.06, 0], 45], [2.02, [0, -0.215, 0.235], [0, -0.06, 0], 45],
        [2.3, [0, -0.36, 0.47], [0, -0.01, 0], 40], [3, [0, -0.36, 0.47], [0, -0.01, 0], 40], [4, [0, -0.356, 0.325], [0, -0.008, 0], 48],
        [5, [-0.163, -0.331, 0.30], [0, -0.008, 0], 48], [5.2, [-0.26, -0.36, 0.30], [-0.13, -0.02, 0.02], 45],
        [5.42, [XT[0] + 0.022, XT[1] - 0.124, XT[2] + 0.067], XT, 45],
        [5.85, [XT[0] + 0.022, XT[1] - 0.124, XT[2] + 0.067], XT, 45], [6, [...orbit(0)], [0, 0, 0], 45]];
      const lerp3 = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);
      let tilt = 0, yaw = 0, over = 0;
      // the whole set in the reader's hand at the story's end: turned about the table by turn radians (the camera goes
      // round, so the light and the shadow keep to the viewer as everywhere), over (0 to 1: on its back, resting on the
      // pieces' tops, which the magnets hold), and seen closer by zoom (the lens)
      let turn = 0, flipped = 0, zoom = 1;
      return {
        frame: f => {
          const t = (f - 1) / 100;
          all.rotation.x = 0; all.position.z = 0;  // the reader's turn over comes last, on the set as the story places it
          halfB.rotation.x = -Math.PI * (1 - ss(0.15, 0.95, t));
          const flip = ss(2.36, 2.64, t);  // brief: on edge for a moment
          B.rotation.set(0, Math.PI * (1 + flip), 0);
          tilt = Math.abs(Math.sin(Math.PI * flip));
          board.updateMatrixWorld(true); root.updateMatrixWorld(true);
          box.setFromObject(board); B.position.z += -box.min.y;  // on the table, or lifted clear of it as it turns
          for (const q of ps) {
            if (t < 2) at(q, q.well, q.side, ss(1.05 + 0.55 * q.out, 1.4 + 0.55 * q.out, t), 46);
            else at(q, q.side, q.point, ss(3.05 + 0.55 * q.in, 3.4 + 0.55 * q.in, t), 52);
          }
          // the chariot: lifted from its point and set on the table beside the board, then through its print (turned
          // over, apart, closed, turned back), in the reader's hand while it's held there, and set back on its point
          const up = ss(5.08, 5.3, t) - ss(5.86, 6, t);
          X.g.position.x += (X1[0] - X.g.position.x) * up; X.g.position.y += (X1[1] - X.g.position.y) * up;
          X.g.position.z += (X1[2] - X.g.position.z) * up;
          const held = ss(5.32, 5.42, t) - ss(5.8, 5.88, t);
          X.P.at(Math.max(0, Math.min(1, (t - 5.3) / 0.56)), { over: over * held, spin: yaw * held });
          colour(t);
          // the set turned over whole about its width, and set down on the table again (lifted clear as it turns)
          all.rotation.x = Math.PI * flipped;
          if (flipped) { all.updateMatrixWorld(true); box.setFromObject(all); all.position.z = -box.min.y; }
          tilt = Math.max(tilt, Math.abs(Math.sin(Math.PI * flipped)));
        },
        // the board on edge as it turns over throws its shadow far: shorter and lighter then
        shadow: () => 1 - 0.8 * tilt,
        marks: () => X.P.marks(),
        /** The chariot held aside (Build): turned by yaw radians, and over (1) or not (0); or, whole, the set in hand at
         * the story's end: turned by y radians, over by o (0 to 1), seen z times closer. */
        hand: (y, o, z = 1, whole = false) => { if (whole) { turn = y; flipped = o; zoom = z; } else { yaw = y; over = o; } },
        camera: f => {
          const t = (f - 1) / 100;
          let c;
          if (t >= 6) { const a = (t - 6) * 2.2; c = { loc: orbit(a), tgt: [0, 0, 0], lens: 45 }; } else {
            let i = 0;
            while (i < views.length - 2 && views[i + 1][0] <= t) i++;
            const [ta, la, ga, na] = views[i], [tb, lb, gb, nb] = views[i + 1], u = ss(ta, tb, t);
            c = { loc: lerp3(la, lb, u), tgt: lerp3(ga, gb, u), lens: na + (nb - na) * u };
          }
          if (turn || zoom !== 1) {  // the reader's hand: round the target about the table's up, and a longer lens
            const [x, y, z] = c.loc.map((v, i) => v - c.tgt[i]), cs = Math.cos(turn), sn = Math.sin(turn);
            c.loc = [c.tgt[0] + x * cs - y * sn, c.tgt[1] + x * sn + y * cs, c.tgt[2] + z];
            c.lens *= zoom;
          }
          return c;
        },
      };
    },
  },
  "anatomy-side": {
    // render/anatomy.py's turning piece, the Build page's rim view: the black chariot standing on a shadow catcher (only its
    // shadow reaches the picture), laid on the lineage tiles' cream as src/site_assets.py lays the frames; one turn
    // fitted on the first theme against anatomy.py's frames (gain, the table's bounce, the catcher's shadow), checked
    // on the strong design
    frames: 72, exposure: -1.3, gain: 0.85, world: [[0.69, 0.60, 0.53], 0.15], plane: 4,
    catcher: 0.7, flat: "#d8c3b2", ao: false, near: 0.001, ground: [[0.69, 0.60, 0.53], 4.5],
    // its lights aimed at the piece's middle, as anatomy.py's area() aims them: [location, watts, size]
    lightsAt: [0, 0, PIECE_H / 2 * S],
    lights: [[[0.06, -0.12, 0.16], 2.4, 0.2], [[-0.14, -0.02, 0.08], 0.8, 0.25], [[0.0, 0.12, 0.2], 0.8, 0.3]],
    camera: [[0, -0.080, 0.016], [0, 0, PIECE_H * 0.42 * S], 85],
    shadow: { angle: 0.6, radius: 8, map: 512, near: 0.02, far: 0.6 },
    /** The piece stands on the table by its underside and turns about its axis, a whole turn in 72 frames. */
    async build({ root, dress, zUp }) {
      const turn = new THREE.Group(); turn.position.z = PIECE_H / 2 * S; root.add(turn);
      const piece = zUp(await model("black-chariot")); dress(piece); turn.add(piece);
      const n = this.frames;
      return { frame: f => { turn.rotation.z = 2 * Math.PI * (f - 1) / n; } };
    },
  },
};
// --- the Build pages' stand-ins (js/standins.js; Alex, 2026-12-04: "live stand-ins"): Blender's stills of the set with
// a top in sight, drawn once by stand() in the reader's set of tops, each from its still's own camera (its location,
// target and lens, or its orthographic scale, and render/objects.py's CROP: its lens and shift drawn in), at its still's
// own size, so it lies in the still's place on the page, every box and loupe framing it as it framed the still. Each is
// lit as every object on the site is (RIG, NeutralToneMapping: what js/renders.js shows a design's reader of those
// stills too); a still that stands on the page is the object alone (alone: its shadow is the page's own mask of the
// still's), one on a table has the table's color behind it (ground, the still's own) with the object's shadow on it.
// view: frame, the still's whole frame (its aspect; a lens or ortho scale is across its wider side, as Blender's);
// crop, the part of it the still is (left, bottom, right, top, as shares); up, the camera's up where it looks straight
// down (Blender's frame)
// render/objects.py CROP (held equal by tests/standins.test.mjs)
export const CROP = {
  "board-closed": [0.100, 0.108, 0.936, 0.815],
  "pieces-coupon": [-0.045, 0.166, 1.075, 0.852],
  "pieces-turn-red-horse": [-0.028, 0.141, 1.027, 0.888],
  "pieces-turn-black-general": [-0.028, 0.141, 1.027, 0.888],
};
// pieces standing on the table by their undersides, as render_pieces.py and render/objects.py place them: [side, kind,
// x mm, y mm, turn in degrees]
async function standing(root, dress, zUp, placed, get = model) {
  await Promise.all(placed.map(async ([side, kind, x, y, turn]) => {
    const p = zUp(await get(`${side}-${kind.toLowerCase()}`)); dress(p);
    p.position.set(x * S, y * S, PIECE_H / 2 * S);
    p.rotation.set(0, 0, turn * Math.PI / 180, "ZYX");
    root.add(p);
  }));
}
// the open case turned over, trays up, each piece in cells (renders/fold/cells.json, out/board/face.json's cells_a)
// upside down in half A's wells, as render_board.py's board-open and board-tray-lineage lay it
async function trays(root, dress, zUp, cells, get) {
  const flip = new THREE.Group(); flip.rotation.set(0, Math.PI, 0, "ZYX"); flip.position.z = T * S; root.add(flip);
  const board = zUp(await get("board")); dress(board); flip.add(board);
  const halfA = board.getObjectByName("halfA");
  await Promise.all(cells.map(async c => {
    const p = zUp(await get(`${c.side}-${c.kind.toLowerCase()}`)); dress(p);
    p.position.set(c.x * S, c.y * S, (WELL_D - PIECE_H / 2) * S);
    p.rotation.set(Math.PI, 0, Math.PI, "ZYX");
    const holder = new THREE.Group(); holder.rotation.x = -Math.PI / 2; holder.add(p); halfA.add(holder);
  }));
}
const TABLE = "#c0ad9e", TILE = "#d8c3b2";  // the board's and the pieces' stills' table, as they show it; anatomy.py's cream
const ON_TABLE = [0.30, 0.20, 0.13, 0.62];  // a shadow on it
const KINDS = ["Chariot", "Horse", "Elephant", "Advisor", "General", "Canon", "Soldier"];
// render_pieces.py's one piece turned four ways (a slot at angle phi faces the camera once the piece is turned by -phi)
const turned = (side, kind) => ({
  frames: 1, reach: 0.09, alone: true, camera: [[0, -0.40, 0.11], [0, 0, 0.004], null], near: 0.2,
  view: { frame: [1600, 551], crop: CROP[`pieces-turn-${side}-${kind.toLowerCase()}`], ortho: 0.106 }, size: [1200, 292],
  async build({ root, dress, zUp }) {
    await standing(root, dress, zUp, [0, 90, 180, 270].map((phi, col) => [side, kind, (col - 1.5) * 25, 0, -phi]));
    return {};
  },
});
// the case shut, as render_board.py and render/objects.py lay it: half A folded under half B about the hinge, the case on
// the table on half A's face; half B's face up, its words in sight (the board's script, js/script3d.js)
async function shut(root, dress, zUp) {
  const lift = new THREE.Group(); lift.position.z = T * S; root.add(lift);
  const board = zUp(await lite("board")); dress(board); lift.add(board);
  board.getObjectByName("halfA").rotation.x = Math.PI;
}
export const STANDINS = {
  // print.html's board: the case shut (render/objects.py, from render_board.py's camera), its face's words in sight
  "board-closed": {
    frames: 1, reach: 0.3, alone: true, camera: [[0.30, -0.30, 0.25], [0, 0.06, 0.005], 55], near: 0.05, view: { frame: [1600, 1066], crop: CROP["board-closed"] }, size: [1200, 676],
    async build({ root, dress, zUp }) { await shut(root, dress, zUp); return {}; },
  },
  // print.html's piece test: render_pieces.py's four test pieces, three-quarters from above (render/objects.py)
  "pieces-coupon": {
    frames: 1, reach: 0.09, alone: true, camera: [[0.03, -0.17, 0.11], [0, 0, 0.003], 70], view: { frame: [1600, 888], crop: CROP["pieces-coupon"] }, size: [1200, 408],
    async build({ root, dress, zUp }) {
      await standing(root, dress, zUp, [["black", "General", -40.5, 0, -20], ["red", "Horse", -13.5, 0, 70], ["red", "Chariot", 13.5, 0, 160],
        ["black", "Soldier", 40.5, 0, 250]]);
      return {};
    },
  },
  // print.html's red and black pieces: one piece turned four ways, every label to the camera, seen level and flat
  "pieces-turn-red-horse": turned("red", "Horse"),
  "pieces-turn-black-general": turned("black", "General"),
  // build-case.html: the tray, half A's wells with black's sixteen in them and red's bare, close (render_board.py)
  "board-tray-lineage": {
    frames: 1, reach: 0.3, ground: TABLE, shade: ON_TABLE, camera: [[0, -0.20, 0.22], [0, -0.07, 0], 60], near: 0.02, view: { frame: [1800, 1200] }, size: [1600, 1067],
    async build({ root, dress, zUp, cells }) { await trays(root, dress, zUp, cells.slice(16), model); return {}; },
  },
  // the case open, every piece in its well
  "board-open": {
    frames: 1, reach: 0.3, ground: TABLE, shade: ON_TABLE, camera: [[0, -0.42, 0.40], [0, -0.02, 0], 48], near: 0.05, view: { frame: [1800, 1200] }, size: [1600, 1067],
    async build({ root, dress, zUp, cells }) { await trays(root, dress, zUp, cells, lite); return {}; },
  },
  // set up for a game, the board on its feet
  "board-play": {
    frames: 1, reach: 0.3, ground: TABLE, shade: ON_TABLE, camera: [[0, -0.50, 0.42], [0, -0.01, 0], 48], near: 0.05, view: { frame: [1800, 1200] }, size: [1600, 1067],
    async build({ root, dress, zUp }) {
      const lift = new THREE.Group(); lift.position.z = R_K * S; root.add(lift);
      const board = zUp(await lite("board")); dress(board); lift.add(board);
      await Promise.all(START.map(async ([side, kind, x, y, rot]) => {
        const p = zUp(await lite(`${side}-${kind.toLowerCase()}`)); dress(p);
        p.position.set(x * S, y * S, (T + PIECE_H / 2) * S);
        p.rotation.set(0, 0, rot * Math.PI / 180, "ZYX");
        lift.add(p);
      }));
      return {};
    },
  },
  // the fourteen tops, straight down (render_pieces.py)
  "pieces-tops": {
    frames: 1, reach: 0.12, ground: TABLE, shade: ON_TABLE, camera: [[0, 0, 0.5], [0, 0, 0], null], near: 0.2, view: { frame: [1800, 820], ortho: 0.19, up: [0, 1, 0] }, size: [1600, 729],
    async build({ root, dress, zUp }) {
      await standing(root, dress, zUp, ["black", "red"].flatMap((side, row) => KINDS.map((kind, col) => [side, kind, (col - 3) * 25, (0.5 - row) * 27, 0])));
      return {};
    },
  },
  // build-case.html: the case shut, on its table (render_board.py), half B's face and its words up
  "board-shut": {
    frames: 1, reach: 0.3, ground: TABLE, shade: ON_TABLE, camera: [[0.30, -0.30, 0.25], [0, 0.06, 0.005], 55], near: 0.05, view: { frame: [1800, 1200] }, size: [1600, 1067],
    async build({ root, dress, zUp }) { await shut(root, dress, zUp); return {}; },
  },
  // Up close, the board's face: red's palace straight down, 九宫 and its readings and the file numbers behind it
  // (anatomy.py --board), the full model's words at the still's size
  "anatomy-board": {
    frames: 1, reach: 0.05, ground: TILE, shade: [0.36, 0.25, 0.17, 0.55], camera: [[0, -0.081, 0.3], [0, -0.081, 0], null], near: 0.1, view: { frame: [480, 480], ortho: 0.070, up: [0, 1, 0] }, size: [360, 360],
    async build({ root, dress, zUp }) { const board = zUp(await model("board")); dress(board); root.add(board); return {}; },
  },
  // build-case.html's loops' stills (src/story_posters.py: the loop standing free at the frame js/story.js starts it
  // from, from its clear camera, the object alone, its shadow the page's mask), for a reader whose design picks a script
  // for the board's words: the same live shot at the same frame, so the still matches the live object it gives way to
  "loop-flyover": { ...SHOTS.flyover, key: 1, alone: true, size: [1200, 675] },
  "loop-assemble": { ...SHOTS.assemble, key: 85, alone: true, size: [1200, 675] },
  // Up close: the black chariot's top, straight down, on anatomy.py's cream
  "anatomy-top": {
    frames: 1, reach: 0.04, ground: TILE, shade: [0.36, 0.25, 0.17, 0.55], camera: [[0, 0, 0.3], [0, 0, 0], null], near: 0.1, view: { frame: [480, 480], ortho: 0.032, up: [0, 1, 0] }, size: [480, 480],
    async build({ root, dress, zUp }) { await standing(root, dress, zUp, [["black", "Chariot", 0, 0, 0]]); return {}; },
  },
};
Object.assign(SHOTS, STANDINS);
// the start position, as animate.py lays it out: [side, kind, x, y (mm), turn (degrees)]
const BACK = ["Chariot", "Horse", "Elephant", "Advisor", "General", "Advisor", "Elephant", "Horse", "Chariot"];
const FILES = [-4, -3, -2, -1, 0, 1, 2, 3, 4].map(i => 23.0 * i);
export const START = [["red", -1, 0.0], ["black", 1, 180.0]].flatMap(([side, sgn, rot]) => [
  ...FILES.map((x, i) => [side, BACK[i], x, sgn * 103.5, rot]),
  ...[-69.0, 69.0].map(x => [side, "Canon", x, sgn * 57.5, rot]),
  ...FILES.filter((_, i) => i % 2 === 0).map(x => [side, "Soldier", x, sgn * 34.5, rot])]);
/** A key-framed value at frame f: between two keys, eased in and out (smoothstep, Blender's auto-clamped Bezier). */
export function keyed(keys, f) {
  for (let i = 0; i < keys.length - 1; i++) {
    const [f0, a0] = keys[i], [f1, a1] = keys[i + 1];
    if (f >= f0 && f <= f1) { const u = (f - f0) / Math.max(1, f1 - f0); return a0 + (a1 - a0) * u * u * (3 - 2 * u); }
  }
  return keys[keys.length - 1][1];
}

// --- a chariot as the printer makes it ---------------------------------------------------------------------------------
// The pieces print top face down and pause twice (src/pieces.py PIECE_PAUSES): at 2.6 mm the steel disc drops into its
// pocket, at 8.6 mm the magnet into its own; so the printer makes three sections (src/slice_pieces.py cuts the model
// there: docs/models/<side>-chariot-sliced.glb, nodes s1, s2, s3, each with its inlays fused in it, as printed). At(u),
// u from 0 to 1 a whole cycle: upright; turned over onto its top face, as it prints; apart, the last made first (the
// cap, the magnet, section 2, the disc), each turning a little as it rises, like leaves lifting; held; closed again in
// build order, each part falling into place faster as it lands (a precise click: the disc into section 1's pocket,
// section 2 onto it, the magnet into section 2's pocket, the cap over all); turned back. All in mm along the piece's
// own axis (the model's y), the piece's center on the table at its half height.
const PIECE_R = 10.7, PIECE_HH = PIECE_H / 2;
export const PRINTED = {
  pauses: [2.6, 8.6],  // print z, mm: PIECE_PAUSES
  // where each part lifts to when apart (mm, up in print orientation) and how far it turns about the axis (degrees)
  // the disc hovers just over section 1's open pocket, its face clear; the magnet just over section 2's
  apart: { s1: [0, 0], disc: [2.5, -9], s2: [16, 6], magnet: [25, 11], s3: [29, 14] },
  // when in its cycle (0 to 1): upright and held, the reader's anchor; turned over; each part apart (the last made
  // first); held; each closed (build order); turned back
  cycle: { turn: [0.14, 0.24], open: [0.26, 0.42, 0.04], close: [0.64, 0.74, 0.05], back: [0.89, 0.97] },
  opens: ["s3", "magnet", "s2", "disc"], closes: ["disc", "s2", "magnet", "s3"],
  disc: [6.35, 1.0, 2.7], magnet: [2.0, 6.0, -0.8],  // radius, height, center (mm along the axis, top face up)
};
async function printed(side, dress, zUp) {
  const sliced = zUp(await model(`${side}-chariot-sliced`));
  sliced.traverse(o => { o.name = o.name.replace(/(body|text|disc|glyph|bottom)[._]?\d+$/, "$1"); });
  dress(sliced);
  const inner = sliced.children[0];  // the model's own frame (y up: the piece's axis)
  const parts = Object.fromEntries(["s1", "s2", "s3"].map(n => [n, inner.getObjectByName(n)]));
  // the steel disc, brushed, and the magnet, nickel-plated: plain cylinders at their measured sizes
  // (the room's bright ceiling, mirrored whole in a face looking up, made it a white disc: it takes less of the room,
  // userData.room, which the scene gives it as its own envMap, and its brushing catches the key light)
  const steel = new THREE.MeshPhysicalMaterial({ color: new THREE.Color().setRGB(0.36, 0.37, 0.39, THREE.LinearSRGBColorSpace), metalness: 1, roughness: 0.55,
    anisotropy: 0.85 });
  steel.userData.room = 0.6;
  const nickel = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.58, 0.56, 0.53, THREE.LinearSRGBColorSpace), metalness: 1, roughness: 0.18 });
  for (const [n, mat] of [["disc", steel], ["magnet", nickel]]) {
    const [r, h, y] = PRINTED[n], m = new THREE.Mesh(new THREE.CylinderGeometry(r * S, r * S, h * S, 96), mat);
    m.position.y = y * S; m.castShadow = m.receiveShadow = true; m.name = n;
    const holder = new THREE.Group(); holder.add(m); inner.add(holder); parts[n] = holder;
  }
  for (const [n, o] of Object.entries(parts)) o.userData.y0 = o.position.y;
  const g = new THREE.Group(); g.add(sliced);
  const seg = (u, a, b) => Math.max(0, Math.min(1, (u - a) / (b - a)));
  const inOut = x => x * x * (3 - 2 * x), out = x => 1 - (1 - x) ** 3, into = x => x * x * x;
  return {
    g, parts,
    /** The cycle at u (0 to 1); over: an extra half turn the reader gives it (0 or 1); spin: radians about the table. */
    at(u, { over = 0, spin = 0 } = {}) {
      const C = PRINTED.cycle, flip = inOut(seg(u, ...C.turn)) - inOut(seg(u, ...C.back));
      const th = Math.PI * (flip + over);
      // turned about its own center, lifted just clear of the table as a hand turns it
      g.rotation.set(th, 0, spin, "ZYX");
      g.position.z = (PIECE_R * Math.abs(Math.sin(th)) + PIECE_HH * Math.abs(Math.cos(th)) - PIECE_HH) * S;
      const up = Math.cos(th);  // which way the table's up runs along the piece's axis: down it, turned over
      let apartness = 0;
      for (const [n, [lift, turn]] of Object.entries(PRINTED.apart)) {
        const i = PRINTED.opens.indexOf(n), j = PRINTED.closes.indexOf(n);
        const k = n === "s1" ? 0 : out(seg(u, C.open[0] + C.open[2] * i, C.open[1] + C.open[2] * i)) *
          (1 - into(seg(u, C.close[0] + C.close[2] * j, C.close[1] + C.close[2] * j)));
        apartness = Math.max(apartness, k);
        const o = parts[n];
        o.position.y = o.userData.y0 + up * lift * k * S;
        o.rotation.y = turn * k * Math.PI / 180;
      }
      this.apart = apartness;
    },
    /** Where the disc and the magnet are (world, the side toward the page's right), and how far apart the piece is:
     * what the leaders point at. */
    marks() {
      const v = n => { const w = new THREE.Vector3(); parts[n].children[0].getWorldPosition(w); return w; };
      const d = v("disc"), m = v("magnet");
      d.x += PRINTED.disc[0] * S; m.x += PRINTED.magnet[0] * S;
      return { disc: d, magnet: m, k: this.apart || 0 };
    },
  };
}

// --- shared: the renderer, the loaders, the models -------------------------------------------------------------------
let renderer = null;
const draco = new DRACOLoader().setDecoderPath("https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/");
const loader = new GLTFLoader().setDRACOLoader(draco);
// a dropped connection (a phone's network, a busy server) is tried once more, and a failure is never kept: the next
// design, or the next visit to the loop, asks again rather than failing on the same broken promise
const again = (fn, tries = 2) => fn().catch(e => tries > 1 ? new Promise(ok => setTimeout(ok, 500)).then(() => again(fn, tries - 1)) : Promise.reject(e));
const get = url => again(() => fetch(url).then(r => { if (!r.ok) throw new Error(url); return r; }));
const models = new Map();
const model = name => {
  if (!models.has(name)) {
    models.set(name, again(() => new Promise((ok, fail) => loader.load(`${ROOT}models/${name}.glb`, g => ok(g.scene), undefined, fail)))
      .catch(e => { models.delete(name); throw e; }));
  }
  return models.get(name).then(s => s.clone(true));
};
// the set's light models (docs/models/lite, src/lite_models.py: each part decimated to a share of its triangles, half A's
// tray body whole): the landing page's story and the Build page's fold, flyover and settling set, where a piece is a
// few dozen CSS pixels across and the full and light pictures can't be told apart (2026-12-02, compared at 1440 at
// DPR 2 and 390 at DPR 3). The full models (5.7 MB against 2.1) stay for what is seen close: the turning piece and the
// chariot taken apart
const lite = name => model("lite/" + name);
async function lutFor(shot) {
  const meta = (await get(`${ROOT}renders/${shot}/manifest.json`).then(r => r.json())).lut;
  const bmp = await get(`${ROOT}renders/${shot}/lut.png`).then(r => r.blob()).then(b => createImageBitmap(b, { colorSpaceConversion: "none" }));
  const c = new OffscreenCanvas(bmp.width, bmp.height), x = c.getContext("2d");
  x.drawImage(bmp, 0, 0);
  const px = x.getImageData(0, 0, bmp.width, bmp.height).data, n = meta.n, data = new Uint8Array(n * n * n * 4);
  for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) {
    const s = ((n - 1 - b) * bmp.width + g * n + r) * 4, d = (r + n * (g + n * b)) * 4;
    data[d] = px[s]; data[d + 1] = px[s + 1]; data[d + 2] = px[s + 2]; data[d + 3] = 255;
  }
  const t = new THREE.Data3DTexture(data, n, n, n);
  t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
  return { tex: t, ...meta };
}
const LUT_FS = `precision highp float; precision highp sampler3D;
uniform sampler2D tDiffuse; uniform sampler3D tLut; uniform float lutN, lutLo, lutHi, gain; varying vec2 vUv;
uniform vec4 flatColour;  // a shot laid on a flat color (display values; a = 1), or none (a = 0)
vec3 view(vec3 x) {
  float x1 = exp2(lutLo + (lutHi - lutLo) / (lutN - 1.0));
  vec3 s = (log2(max(x, vec3(x1))) - lutLo) / (lutHi - lutLo) * (lutN - 1.0);
  s = clamp(mix(s, x / x1, vec3(lessThan(x, vec3(x1)))), 0.0, lutN - 1.0);
  return texture(tLut, (s + 0.5) / lutN).rgb;
}
void main() {
  vec4 c = texture2D(tDiffuse, vUv);
  vec3 x = max(c.rgb, vec3(0.0)) * gain;
  if (flatColour.a > 0.5) {  // its coverage (its light premultiplied by it) laid on the color, as the site lays it
    float a = clamp(c.a, 0.0, 1.0);
    gl_FragColor = vec4(view(x / max(a, 1e-4)) * a + flatColour.rgb * (1.0 - a), 1.0);
  } else gl_FragColor = vec4(view(x), 1.0);
}`;

/**
 * A loop drawn into a canvas: {frame(f), size(w, h), dispose()}. pixelRatio: drawn at twice the canvas's CSS size,
 * which supersamples a desktop's and matches a phone's screen. mats: the design's materials by slot ({board: [3],
 * red, black} of {hex, roughness, metalness}); off: the inscriptions left off; studio: data/studio.json.
 */
export async function loop(canvas, { shot, mats, off = new Set(), studio, cells, pixelRatio = ratio(), gain, tops = "oldest" }) {
  const D = SHOTS[shot];
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ canvas: document.createElement("canvas"), antialias: false, alpha: false });
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.VSMShadowMap;
    RectAreaLightUniformsLib.init();
  }
  const ctx = canvas.getContext("2d");
  const scene = new THREE.Scene(), root = new THREE.Group();
  root.rotation.x = -Math.PI / 2;  // Blender's z up becomes three's y up
  scene.add(root);
  const slotMat = {};
  for (const g of ["board", "red", "black"]) mats[g].forEach((m, i) => {
    slotMat[g + (i + 1)] = new THREE.MeshStandardMaterial({ color: new THREE.Color(m.hex), roughness: m.roughness, metalness: m.metalness });
  });
  const table = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.16, 0.10, 0.06, THREE.LinearSRGBColorSpace), roughness: 0.65 });
  // the table, or for a shot rendered on a shadow catcher, only the shadows on it (the rest of the frame is clear)
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(D.plane, D.plane), D.catcher ? new THREE.ShadowMaterial({ opacity: D.catcher }) : table);
  plane.receiveShadow = true;
  root.add(plane);
  const dress = o => o.traverse(m => {
    if (!m.isMesh) return;
    const r = meshSlot(m.name, studio, off);
    m.material = r ? slotMat[r.group + r.slot] : table;
    m.castShadow = m.receiveShadow = true;
  });
  const zUp = obj => { const g = new THREE.Group(); obj.rotation.x = Math.PI / 2; g.add(obj); return g; };
  const motion = await D.build({ root, dress, zUp, cells });
  const swapped = (await prepare(tops, studio))(root);  // the characters on the tops in the reader's set (js/tops3d.js)
  // the camera: Blender's lens is across the frame's width (a 36 mm sensor)
  const [loc, tgt, lens] = D.camera, three = v => new THREE.Vector3(v[0], v[2], -v[1]);
  const camera = new THREE.PerspectiveCamera(30, 16 / 9, D.near ?? 0.01, 20);
  // where the camera is at frame f: still, or on its pivot (about Blender's z at the origin), looking at its target
  const toThree = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);  // Blender's z up
  const cameraAt = f => {
    if (motion.camera) {  // keyed: its location and Blender's Euler angles (XYZ, which is three's "ZYX")
      const { loc: l, euler } = motion.camera(f);
      camera.position.copy(three(l));
      camera.quaternion.copy(toThree).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...euler, "ZYX")));
      return;
    }
    const a = motion.orbit ? motion.orbit(f) : 0, c = Math.cos(a), s = Math.sin(a);
    camera.position.copy(three([loc[0] * c - loc[1] * s, loc[0] * s + loc[1] * c, loc[2]]));
    camera.lookAt(three(tgt));
  };
  cameraAt(1);
  const aim = aspect => { camera.aspect = aspect; camera.fov = 2 * Math.atan(Math.tan(Math.atan(18 / lens)) / aspect) * 180 / Math.PI; camera.updateProjectionMatrix(); };
  // the lights: the scene's area lights (Blender's P watts over a size x size square is a radiance of P / (pi A)), and
  // the key's shadow from a spot of its power
  D.lights.forEach((light, i) => {
    const [p, rot, P, size] = D.lightsAt ? [light[0], null, light[1], light[2]] : light;
    const l = new THREE.RectAreaLight(0xffffff, P / (Math.PI * size * size), size, size);
    l.position.set(...p);
    if (rot) l.rotation.set(...rot.map(d => d * Math.PI / 180), "ZYX");
    else {  // aimed at a point: Blender's to_track_quat("-Z", "Y"), in Blender's own frame
      const c = new THREE.PerspectiveCamera(); c.up.set(0, 0, 1); c.position.set(...p); c.lookAt(...D.lightsAt);
      l.quaternion.copy(c.quaternion);
    }
    root.add(l);
    if (i === 0) {
      root.updateMatrixWorld(true);
      const spot = new THREE.SpotLight(0xffffff, P / Math.PI, 0, D.shadow?.angle ?? Math.PI / 2, 1, 2);
      l.getWorldPosition(spot.position);
      spot.target.position.copy(spot.position).add(new THREE.Vector3(0, 0, -1).applyQuaternion(l.getWorldQuaternion(new THREE.Quaternion())));
      const map = D.shadow?.map ?? 2048;  // a coarser map blurs wider: the soft shadow of a large light close by
      spot.castShadow = true; spot.shadow.mapSize.set(map, map); spot.shadow.radius = D.shadow?.radius ?? 10; spot.shadow.blurSamples = 16;
      spot.shadow.camera.near = D.shadow?.near ?? 0.2; spot.shadow.camera.far = D.shadow?.far ?? 2; spot.shadow.bias = -0.0004;
      // the shadow alone: the same spot unshadowed and negative cancels it wherever it isn't shadowed, so the area
      // light itself does the shading and the spot only takes its light away where something stands in it
      const anti = spot.clone(); anti.intensity = -spot.intensity; anti.castShadow = false;
      anti.target.position.copy(spot.target.position);
      scene.add(spot, spot.target, anti, anti.target);
    }
  });
  // the world's light all round; for a shot on a shadow catcher, the lower half the light its table bounces (Cycles'
  // catcher, hidden from the camera, still lights what stands on it: the tile cream warms the piece from below)
  const [wc, ws] = D.world, [gc, gs] = D.ground || [wc, ws];
  const env = new THREE.DataTexture(new Float32Array(Array.from({ length: 64 * 32 }, (_, i) => i < 64 * 16
    ? [gc[0] * gs, gc[1] * gs, gc[2] * gs, 1] : [wc[0] * ws, wc[1] * ws, wc[2] * ws, 1]).flat()), 64, 32, THREE.RGBAFormat, THREE.FloatType);
  env.mapping = THREE.EquirectangularReflectionMapping; env.colorSpace = THREE.LinearSRGBColorSpace; env.needsUpdate = true;
  scene.environment = env; scene.background = D.catcher ? null : env;

  const lut = await lutFor(shot);
  let composer = null, W = 0, H = 0;
  const size = (w, h) => {
    if (w === W && h === H && composer) return;
    W = w; H = h;
    const pw = Math.round(w * pixelRatio), ph = Math.round(h * pixelRatio);
    renderer.setPixelRatio(1); renderer.setSize(pw, ph, false);
    if (composer) composer.dispose();
    composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(pw, ph, { type: THREE.HalfFloatType, samples: 4 }));
    const pass = new RenderPass(scene, camera);
    if (D.catcher) { pass.clearColor = new THREE.Color(0, 0, 0); pass.clearAlpha = 0; }  // its coverage, for the flat color
    composer.addPass(pass);
    if (D.ao !== false) {
      const ao = new GTAOPass(scene, camera, pw, ph);
      ao.updateGtaoMaterial({ radius: 0.012, distanceExponent: 1, thickness: 0.004, scale: 1, samples: 16 });
      composer.addPass(ao);
    }
    composer.addPass(new ShaderPass({ uniforms: { tDiffuse: { value: null }, tLut: { value: lut.tex }, lutN: { value: lut.n }, lutLo: { value: lut.lo }, lutHi: { value: lut.hi },
      gain: { value: gain ?? D.gain ?? 1 },
      flatColour: { value: new THREE.Vector4(...(D.flat ? [1, 3, 5].map(i => parseInt(D.flat.slice(i, i + 2), 16) / 255) : [0, 0, 0]), D.flat ? 1 : 0) } },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: LUT_FS }));
    composer.addPass(new SMAAPass(pw, ph));
    canvas.width = pw; canvas.height = ph;
    aim(w / h);
  };
  return {
    frames: D.frames,
    size,
    /** Draw frame f (1 to frames) into the canvas. */
    frame(f) {
      if (motion.frame) motion.frame(f);
      cameraAt(f);
      composer.render();
      ctx.drawImage(renderer.domElement, 0, 0, canvas.width, canvas.height);
    },
    dispose() { if (composer) composer.dispose(); scene.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); },
    /** The set on its tops, and how many top meshes took another set's form (the checks: src/design_check.py). */
    tops: { set: tops, swapped },
  };
}

// --- standing on the page ------------------------------------------------------------------------------------------
// A loop as an object on the page (DIRECTION.md, "Objects on the substrate"): the same scene and motion, on a clear
// canvas with no table, only the object's own shadow falling on the page (a catcher in the page's shade, --obj-shade),
// under the light every object on the site stands in (RIG: the key high at the viewer's upper left and a little
// behind, held against the camera, so shadows fall to the lower right; a low fill from the right, a faint rim from
// behind; the studio's room all round), with three's NeutralToneMapping, as js/play3d.js draws the board and
// render/objects.py renders stills (its RIG, held equal by a test); the landing page's stills are this renderer's own
// frames (src/story_posters.py).
export const RIG = { key: [-2.45, 1.18, 0.8], fill: [0.9, 0.25, 0.28], rim: [2.6, 0.45, 0.42], room: 0.6 };
// the story's colorway sweep (the Design chapter): from T, each colorway's share of T, the part of it held before the
// next wipes in; the set leaves the reader's own colors a held share after the start and is back in them at the end
// (story.js reads it, so the chapter's "Shown in your studio colors" steps aside while it isn't so)
export const SWEEP = [4.04, 0.188, 0.55];
/**
 * A loop standing on the page, drawn into its own canvas: {frames, size(w, h), frame(f), at(p), shade(rgba),
 * dispose()}. at(p) draws the loop p of the way through (0 to 1): its progress, set by whatever drives it (the reader's
 * scroll), never a timer of its own. shade: the shadow's [r, g, b, a] (0-1, sRGB), the page's --obj-shade.
 */
export async function stand(canvas, { shot, mats, off = new Set(), studio, cells, sweep, shade = [0.16, 0.09, 0.03, 0.46], pixelRatio = ratio(), keep = false, antialias = true, renderer = null, script = "mixed", tops = "oldest" }) {
  const D = SHOTS[shot];
  // in a phone's budget: a capped pixel ratio (a page keeps one live view, and iOS's web-content process was killed by
  // too much WebGL, 2026-12-01), but multisampled on a phone too: at 1.5 pixels a CSS pixel the board's hairlines (its
  // grid, its inscriptions) fell between the samples and broke into dashes, which no pass after the fact can join; the
  // story's canvas is about a third of a megapixel on a phone, and its light models left the budget for it
  if (software()) { antialias = false; pixelRatio = Math.min(pixelRatio, 1); }
  // (a renderer given, stillRenderer()'s: the Build pages' stand-ins, drawn one after another with it, each into an
  // image; it is the caller's, and dispose() leaves it)
  const r = renderer || new THREE.WebGLRenderer({ canvas, antialias, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: keep });
  r.setClearColor(0x000000, 0);
  r.toneMapping = THREE.NeutralToneMapping;
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.VSMShadowMap;
  const scene = new THREE.Scene(), root = new THREE.Group();
  root.rotation.x = -Math.PI / 2;  // Blender's z up becomes three's y up
  scene.add(root);
  const pm = new THREE.PMREMGenerator(r);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = RIG.room;
  if (D.ground) scene.background = new THREE.Color(D.ground);  // a stand-in on its still's table: the table's color, as shown
  const slotMat = {};
  for (const g of ["board", "red", "black"]) mats[g].forEach((m, i) => {
    slotMat[g + (i + 1)] = new THREE.MeshStandardMaterial({ color: new THREE.Color(m.hex), roughness: m.roughness, metalness: m.metalness });
  });
  const steel = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.62, 0.62, 0.64, THREE.LinearSRGBColorSpace), roughness: 0.25, metalness: 1 });
  const dress = o => o.traverse(m => {
    if (!m.isMesh) return;
    const k = meshSlot(m.name, studio, off);
    m.material = k ? slotMat[k.group + k.slot] : m.material.metalness === 1 ? m.material : steel;
    m.castShadow = true;
  });
  const zUp = obj => { const g = new THREE.Group(); obj.rotation.x = Math.PI / 2; g.add(obj); return g; };
  const motion = await D.build({ root, dress, zUp, cells, slotMat, sweep });
  // the characters on the tops in the reader's set (js/tops3d.js): all its forms in before the first frame
  const topsOn = await prepare(tops, studio), swapped = topsOn(root);
  // and the words on the board's face in the reader's script (js/script3d.js), the same way
  const scriptOn = await prepareScript(script, studio), scripted = scriptOn(root);
  root.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  ownRoom(root, scene);
  // the catcher: the table, seen only where a shadow falls on it
  const reach = D.reach || 0.3;
  const catcher = new THREE.Mesh(new THREE.PlaneGeometry(reach * 14, reach * 14),
    new THREE.ShadowMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
  catcher.rotation.x = -Math.PI / 2;
  catcher.receiveShadow = true;
  catcher.renderOrder = -1;
  catcher.visible = !D.alone;  // a stand-in for a still whose shadow is a mask the page fills: the object alone
  scene.add(catcher);
  let shadeA = 1;
  const setShade = ([cr, cg, cb, ca]) => { catcher.material.color.setRGB(cr, cg, cb, THREE.SRGBColorSpace); shadeA = ca; catcher.material.opacity = ca * 0.8; };
  setShade(D.shade || shade);
  const light = (c, v) => { const l = new THREE.DirectionalLight(c, v); scene.add(l, l.target); return l; };
  const key = light(0xffffff, RIG.key[2]), fill = light(0xfff1e2, RIG.fill[2]), rim = light(0xffffff, RIG.rim[2]);
  key.castShadow = true;
  key.shadow.mapSize.set(D.shadowMap || 1024, D.shadowMap || 1024);
  key.shadow.radius = D.shadowMap ? 10 : 16;
  key.shadow.blurSamples = 20;
  key.shadow.bias = -0.0004;
  Object.assign(key.shadow.camera, { left: -reach * 1.6, right: reach * 1.6, bottom: -reach * 1.6, top: reach * 1.6, near: reach * 0.5, far: reach * 14 });
  key.shadow.camera.updateProjectionMatrix();
  // the camera, as loop()'s: Blender's lens across the frame's width
  const [loc, tgt, lens] = D.clearCamera || D.camera, three = v => new THREE.Vector3(v[0], v[2], -v[1]);
  const V = D.view;  // a stand-in's still's camera (STANDINS)
  const camera = V && V.ortho ? new THREE.OrthographicCamera(-1, 1, 1, -1, D.near ?? 0.005, 20) : new THREE.PerspectiveCamera(30, 16 / 9, D.near ?? 0.005, 20);
  if (V && V.up) camera.up.copy(three(V.up));  // looking straight down: the picture's up, as Blender's camera has it
  const toThree = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  const look = three(tgt);
  let lensNow = lens;
  const cameraAt = f => {
    if (motion.camera && !D.clearCamera) {  // a loop's own moving camera, but where it stands free: its clear one
      const { loc: l, euler, tgt: g, lens: n } = motion.camera(f);
      if (g) {  // a camera with a target and a lens of its own
        camera.position.copy(three(l)); look.copy(three(g)); camera.up.set(0, 1, 0); camera.lookAt(look);
        if (n && n !== lensNow) { lensNow = n; aim(camera.aspect); }
        return;
      }
      camera.position.copy(three(l));
      camera.quaternion.copy(toThree).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...euler, "ZYX")));
      return;
    }
    const a = motion.orbit ? motion.orbit(f) : 0, c = Math.cos(a), sn = Math.sin(a);
    camera.position.copy(three([loc[0] * c - loc[1] * sn, loc[0] * sn + loc[1] * c, loc[2]]));
    camera.lookAt(look);
  };
  // the rig against the camera's bearing, aimed at the target on the table
  const lit = () => {
    const o = camera.position.clone().sub(look), base = Math.atan2(o.x, o.z), d = reach * 6;
    for (const [l, [az, el]] of [[key, RIG.key], [fill, RIG.fill], [rim, RIG.rim]]) {
      const a = base + az;
      l.position.set(look.x + d * Math.cos(el) * Math.sin(a), d * Math.sin(el), look.z + d * Math.cos(el) * Math.cos(a));
      l.target.position.set(look.x, 0, look.z);
    }
  };
  // the lens across the frame's width (Blender's); a shot seen in a frame of its own shape (D.aspect) keeps all of that
  // frame in any box, as its still does under object-fit: contain
  const aim = aspect => {
    const half = Math.atan(18 / lensNow), frame = D.aspect || aspect;
    camera.aspect = aspect;
    camera.fov = 2 * Math.atan(Math.tan(half) / Math.min(aspect, frame)) * 180 / Math.PI;
    camera.updateProjectionMatrix();
  };
  // a shot with a fit (D.fit), in a box wider than D.fit.wide: the object at frame fit.at measured as the camera sees it,
  // and the view zoomed and shifted so its box is fit.h of the canvas's height, centered at (fit.x, fit.y)
  const fitTo = (w, h) => {
    camera.clearViewOffset();
    if (V) return still(w, h);
    const Fi = D.fit;
    if (!Fi || w / h < Fi.wide) return;
    if (motion.frame) motion.frame(Fi.at);
    cameraAt(Fi.at);
    root.updateMatrixWorld(true); camera.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(root), v = new THREE.Vector3();
    let x0 = 1, x1 = -1, y0 = 1, y1 = -1;
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).project(camera);
      x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
    }
    const z = Fi.h * 2 / Math.max(1e-3, y1 - y0), vw = w / z, vh = h / z;
    const px = ((x0 + x1) / 2 + 1) / 2 * w, py = (1 - (y0 + y1) / 2) / 2 * h;
    camera.setViewOffset(w, h, px - Fi.x * vw, py - Fi.y * vh, vw, vh);
  };
  // a stand-in's still's frame (render/objects.py crop()): its lens (or ortho scale) across its wider side, drawn in
  // to the part of the whole frame the still is, and Blender's shift (as shares of that side) to center it there
  const still = (w, h) => {
    const [fw, fh] = V.frame, [x0, y0, x1, y1] = V.crop || [0, 0, 1, 1], pw = fw * (x1 - x0), ph = fh * (y1 - y0);
    const side = pw >= ph ? x1 - x0 : (y1 - y0) * fh / fw, sx = ((x0 + x1) / 2 - 0.5) / side, sy = ((y0 + y1) / 2 - 0.5) * fh / fw / side;
    const a = w / h, big = Math.max(w, h);
    if (V.ortho) {
      const s = V.ortho * side, hw = a >= 1 ? s / 2 : s / 2 * a, hh = a >= 1 ? s / 2 / a : s / 2;
      Object.assign(camera, { left: -hw + sx * s, right: hw + sx * s, top: hh + sy * s, bottom: -hh + sy * s });
    } else {
      const t = 18 / (lens / side);  // the half-width of a 36 mm sensor over the lens
      camera.aspect = a;
      camera.fov = 2 * Math.atan(a >= 1 ? t / a : t) * 180 / Math.PI;
      camera.setViewOffset(w, h, sx * big, -sy * big, w, h);
    }
    camera.updateProjectionMatrix();
  };
  let W = 0, H = 0, F = 1;
  const draw = f => {
    F = f;
    if (motion.frame) motion.frame(f);
    cameraAt(f);
    lit();
    catcher.material.opacity = shadeA * 0.8 * (motion.shadow ? motion.shadow(f) : 1);
    r.render(scene, camera);
  };
  // the scene's programs compiled where the browser can do it off the main thread (KHR_parallel_shader_compile), before
  // the first frame: the set is built while the reader may be scrolling, and its first frame was the build's longest task
  if (r.compileAsync) { cameraAt(1); lit(); await r.compileAsync(scene, camera).catch(() => {}); }
  return {
    frames: D.frames,
    size(w, h) { w = Math.min(w, 2048); h = Math.min(h, 2048); if (w === W && h === H) return; W = w; H = h; r.setPixelRatio(pixelRatio); r.setSize(w, h, false); aim(w / h); fitTo(w, h); draw(F); },
    /** Draw frame f (1 to frames). */
    frame: draw,
    /** Draw the loop p of the way through (0 to 1). */
    at(p) { draw(1 + Math.max(0, Math.min(1, p)) * (D.frames - 1)); },
    shade(rgba) { setShade(rgba); draw(F); },
    /** What the leaders point at, on the canvas (CSS px), and how far apart the piece is; null for a shot without. */
    marks() {
      if (!motion.marks) return null;
      const m = motion.marks(), at = v => { const p = v.clone().project(camera); return [(p.x + 1) / 2 * W, (1 - p.y) / 2 * H]; };
      return { disc: at(m.disc), magnet: at(m.magnet), k: m.k };
    },
    /** A piece the reader holds (the shot's own, if it has one): turned by yaw radians, and over or not; with zoom and
     * whole, the shot's whole object (the story's set at its end), seen zoom times closer. */
    hand(yaw, over, zoom = 1, whole = false) { if (motion.hand) { motion.hand(yaw, over, zoom, whole); draw(F); } },
    /** The set on its tops, and how many top meshes took another set's form (the checks: src/design_check.py). */
    tops: { set: topsOn.set, swapped },
    /** The script on the board's face, and how many of its meshes took the script's parts (the checks). */
    script: { script: scriptOn.script, swapped: scripted },
    /** The scene as drawn, for a still's passes (src/story_posters.py, which keeps the drawing): null otherwise. */
    inside: keep ? { scene, renderer: r, camera, catcher, slotMat } : null,
    /** Give it all back: geometry, materials, the room's light, and the context itself. */
    dispose() {
      scene.traverse(o => { if (o.isMesh) { o.geometry.dispose(); for (const m of [].concat(o.material)) m.dispose(); } });
      if (scene.environment) scene.environment.dispose();
      pm.dispose();
      if (renderer) { if (key.shadow.map) key.shadow.map.dispose(); r.renderLists.dispose(); return; }  // the caller's renderer stays
      r.dispose(); r.forceContextLoss();
    },
  };
}

/**
 * A renderer for the Build pages' stand-ins (js/standins.js): one context a page, on a canvas never on the page, which
 * stand() draws each stand-in with in turn ({renderer}), each read into an image; the caller gives it back
 * (dispose() and forceContextLoss()) once its last is drawn. Never a live view: nothing on the page shows this canvas
 * (a context shared by the page's live objects flickered on Alex's iPhone, 2026-12-04).
 */
export function stillRenderer() {
  const r = new THREE.WebGLRenderer({ canvas: document.createElement("canvas"), antialias: !software(), alpha: true, premultipliedAlpha: true,
    preserveDrawingBuffer: true });
  r.setPixelRatio(1);
  return r;
}

// a material that takes less of the room than the scene gives (userData.room): the scene's environment as its own envMap,
// since three.js gives every material without one the scene's environmentIntensity
function ownRoom(root, scene) {
  root.traverse(o => {
    for (const m of o.isMesh ? [].concat(o.material) : []) if (m.userData.room !== undefined) {
      m.envMap = scene.environment; m.envMapIntensity = m.userData.room * scene.environmentIntensity; m.needsUpdate = true;
    }
  });
}

// --- the page --------------------------------------------------------------------------------------------------------
const live = new Map();  // video -> {canvas, loop, f, visible, key, turns, ro}
let playing = null, raf = 0, generation = 0, seen = null, cells = null;
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
function tick(t) {
  raf = 0;
  if (!playing || document.hidden) return;
  const s = live.get(playing);
  if (s.t0 === undefined) s.t0 = t - ((s.f || s.key) - 1) / FPS * 1000;  // on from the frame it shows
  const f = 1 + Math.floor(((t - s.t0) / 1000) * FPS) % s.loop.frames;
  if (f !== s.f) {
    const round = f < s.f;  // back at its start: a whole loop played
    s.f = f; s.loop.frame(f);
    if (round) { s.turns++; choose(); return; }  // its turn may pass; choose() asks for the next frame of whichever plays
  }
  raf = requestAnimationFrame(tick);
}
// The most visible loop plays and the others hold their frame. Loops as visible as each other (side by side, as the
// Build page's flyover and settling set are on a wide screen) take turns, a whole loop each: the one that has played
// fewer turns, then the one nearer the screen's middle.
function choose() {
  const shown = [...live].filter(([, s]) => s.visible);
  const most = Math.max(0, ...shown.map(([, s]) => s.visible));
  let best = null, rank = null;
  for (const [v, s] of shown) {
    if (s.visible < most - 0.01) continue;
    const r = v.getBoundingClientRect(), d = Math.hypot((r.left + r.right) / 2 - innerWidth / 2, (r.top + r.bottom) / 2 - innerHeight / 2);
    if (!rank || s.turns < rank[0] || (s.turns === rank[0] && d < rank[1])) { rank = [s.turns, d]; best = v; }
  }
  if (best !== playing) { if (playing && live.get(playing)) live.get(playing).t0 = undefined; playing = best; }
  if (playing && !raf) raf = requestAnimationFrame(tick);
}
addEventListener("visibilitychange", () => { if (!document.hidden) { for (const s of live.values()) s.t0 = undefined; choose(); } });
// two loops on screen at once: as the reader scrolls (which the observer doesn't report while both stay whole), the
// one nearer the middle takes over, a choice a frame at most
let choosing = false;
addEventListener("scroll", () => {
  if (live.size < 2 || choosing) return;
  choosing = true;
  requestAnimationFrame(() => { choosing = false; choose(); });
}, { passive: true });
const place = (v, c) => Object.assign(c.style, { left: `${v.offsetLeft}px`, top: `${v.offsetTop}px`, width: `${v.offsetWidth}px`,
  height: `${v.offsetHeight}px`, borderRadius: getComputedStyle(v).borderRadius });

/** Play this loop (a video that renders.js shows as its key frame's still) live in these materials, from frame key. */
export async function take(v, { mats, off, studio, key = 1, tops = "oldest" }) {
  if (reduced || live.has(v)) return;
  const my = generation;  // a newer design, or "Show the original", while this one loads: it builds nothing
  if (v.dataset.render === "fold") cells = cells || get(`${ROOT}renders/fold/cells.json`).then(r => r.json()).catch(e => { cells = null; throw e; });
  const canvas = document.createElement("canvas");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", v.getAttribute("aria-label") || "");
  Object.assign(canvas.style, { position: "absolute", zIndex: "1", margin: "0", opacity: "0", transition: "opacity .45s ease", pointerEvents: "none" });
  const l = await loop(canvas, { shot: v.dataset.render, mats, off, studio, cells: await cells, tops });
  if (my !== generation || live.has(v)) { l.dispose(); return; }
  const host = v.parentElement;
  if (getComputedStyle(host).position === "static") host.style.position = "relative";
  l.size(Math.max(1, v.offsetWidth), Math.max(1, v.offsetHeight));
  place(v, canvas);
  v.after(canvas);
  const s = { canvas, loop: l, f: key, key, visible: 0, turns: 0 };
  s.ro = new ResizeObserver(() => { place(v, canvas); l.size(Math.max(1, v.offsetWidth), Math.max(1, v.offsetHeight)); l.frame(s.f); });
  s.ro.observe(v);
  live.set(v, s);
  l.frame(key);  // the still's own frame, so the loop fades in over it without a jump
  canvas.getBoundingClientRect();
  canvas.style.opacity = "1";
  // on screen now (as the observer will report), so it plays at once; the observer follows it from here
  const r = v.getBoundingClientRect();
  s.visible = r.bottom > 0 && r.top < innerHeight && r.width > 0 ? 0.01 : 0;
  if (!seen) seen = new IntersectionObserver(es => { for (const e of es) { const t = live.get(e.target); if (t) t.visible = e.isIntersecting ? e.intersectionRatio : 0; } choose(); },
    { threshold: [0, 0.25, 0.5, 0.75, 1] });
  seen.observe(v);
  choose();
}
/** Every live loop goes; the stills under them stay (renders.js changes or removes those). */
export function stop() {
  generation++;
  for (const [v, s] of live) { if (seen) seen.unobserve(v); s.ro.disconnect(); s.canvas.remove(); s.loop.dispose(); }
  live.clear();
  playing = null;
}
