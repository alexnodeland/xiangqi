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
import { meshSlot } from "./design.js?v=ca60d10b52";

const ROOT = document.documentElement.dataset.root || "";
// a phone's budget for WebGL: a touch screen draws at no more than 1.5 pixels a CSS pixel and without multisampling,
// any other screen at no more than 2
const coarse = () => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
const ratio = () => Math.min(typeof devicePixelRatio === "number" ? devicePixelRatio : 1, coarse() ? 1.5 : 2);
const S = 0.001, T = 8.0, WELL_D = 4.8, PIECE_H = 9.0, R_K = 3.5;  // out/board/report.json
const FPS = 24;
// the loops, as render/animate.py makes them: the scene's lights and world, the camera, and what moves
export const SHOTS = {
  // gain: the light before the view transform, fitted per loop on the script's own colours against its EEVEE frames
  // (and checked on the other designs, which it wasn't fitted on): three.js's lighting of the scene runs bright
  fold: {
    frames: 7 * FPS, exposure: -0.7, gain: 0.90, world: [[0.80, 0.78, 0.74], 0.6], plane: 4,
    lights: [[[0.25, -0.45, 0.6], [40, 0, 25], 45, 0.6], [[-0.5, 0.1, 0.4], [-20, -60, 0], 14, 0.8], [[0.0, 0.3, 0.7], [-25, 0, 0], 14, 0.8]],
    camera: [[0.36, -0.46, 0.40], [0, 0.0, 0.01], 50],
    // half B about the hinge (degrees), by frame: animate.py fold()'s keys, eased as Blender's Bezier keys
    keys: n => [[1, 0], [Math.floor(0.15 * n), 0], [Math.floor(0.45 * n), -180], [Math.floor(0.62 * n), -180], [Math.floor(0.90 * n), 0], [n, 0]],
    /** The open case turned over (trays up), the pieces upside down in half A's wells; half B folds about the hinge. */
    async build({ root, dress, zUp, cells }) {
      const flip = new THREE.Group(); flip.rotation.set(0, Math.PI, 0, "ZYX"); flip.position.z = T * S; root.add(flip);
      const board = zUp(await model("board")); dress(board); flip.add(board);
      const halfA = board.getObjectByName("halfA"), halfB = board.getObjectByName("halfB");
      await Promise.all(cells.map(async c => {
        const p = zUp(await model(`${c.side}-${c.kind.toLowerCase()}`)); dress(p);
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
    /** The board set up for a game, standing on its feet; the camera on a pivot at the centre, one turn. */
    async build({ root, dress, zUp }) {
      const lift = new THREE.Group(); lift.position.z = R_K * S; root.add(lift);
      const board = zUp(await model("board")); dress(board); lift.add(board);
      await Promise.all(START.map(async ([side, kind, x, y, rot]) => {
        const p = zUp(await model(`${side}-${kind.toLowerCase()}`)); dress(p);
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
    /** All 32 pieces hover above the board, settle onto their points front ranks first, hold, and lift away; the
     * camera drifts in as they settle and back out as they lift. animate.py assemble()'s keys, eased as Blender's. */
    async build({ root, dress, zUp }) {
      const n = this.frames, z = T + 4.5, F = x => Math.floor(x * n);
      const lift = new THREE.Group(); lift.position.z = R_K * S; root.add(lift);
      const board = zUp(await model("board")); dress(board); lift.add(board);
      const pieces = await Promise.all(START.map(async ([side, kind, x, y, rot]) => {
        const p = zUp(await model(`${side}-${kind.toLowerCase()}`)); dress(p);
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
    frames: 6 * FPS, exposure: -0.7, gain: 0.86,
    // one small piece: the key's shadow drawn over a narrow cone, so its few centimetres get the map's detail, and
    // softened to the area light's wide penumbra (EEVEE's) at that piece's height above the table
    shadow: { angle: 0.35, radius: 24 }, world: [[0.80, 0.78, 0.74], 0.6], plane: 4,
    lights: [[[0.25, -0.45, 0.6], [40, 0, 25], 45, 0.6], [[-0.5, 0.1, 0.4], [-20, -60, 0], 14, 0.8], [[0.0, 0.3, 0.7], [-25, 0, 0], 14, 0.8]],
    camera: [[0.0, -0.13, 0.062], [0, 0, 0.025], 55],
    // standing free on the page (stand()), in a 5:4 box: closer, and nothing of it touching the picture's edge
    // (render/objects.py CLEAR_CAMERA, held equal); its shadow reaches about this far (metres)
    clearCamera: [[0.0, -0.106, 0.054], [0, 0, 0.0215], 55], reach: 0.06,
    /** One piece, the black chariot, comes apart into its layers (glyph, top disc, side text, body, the coin saying
     * underneath, and the steel disc and magnet sealed inside), turns a full turn while apart, comes back together,
     * flips to its underside and back: animate.py explode()'s keys, eased as Blender's. Its layers are the model's own
     * meshes (black-chariot-glyph and the rest); the steel parts are plain cylinders, as the script makes them. */
    async build({ root, dress, zUp }) {
      const n = this.frames, F = x => Math.floor(x * n);
      const spin = new THREE.Group(); spin.position.z = 0.022; root.add(spin);
      const piece = zUp(await model("black-chariot")); dress(piece); spin.add(piece);
      const part = name => piece.getObjectByName(`black-chariot-${name}`);
      const text = part("text"), mm = text.scale.x;  // each layer's node holds the model's mm -> m scale: widen on it
      const steel = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.62, 0.62, 0.64, THREE.LinearSRGBColorSpace), roughness: 0.25, metalness: 1 });
      const cylinder = (r, depth, z, segments = 32) => {  // Blender's cylinder stands on z; three's on y
        const holder = new THREE.Group(), m = new THREE.Mesh(new THREE.CylinderGeometry(r * S, r * S, depth * S, segments), steel);
        m.rotation.x = Math.PI / 2; m.position.z = z * S; m.castShadow = m.receiveShadow = true;
        holder.add(m); spin.add(holder);
        return holder;
      };
      const magnet = cylinder(2.0, 6.0, -0.8), weight = cylinder(6.35, 1.0, 2.7, 96);
      const a = 1, b = F(0.18), c = F(0.42), d = F(0.62);
      const apart = [[a, 0], [b, 0], [F(0.30), 1], [c, 1], [d, 0], [n, 0]];  // 0 together, 1 apart
      const out = { glyph: 16, disc: 9, bottom: -9 };  // mm along the piece's axis when apart
      // the spin: a whole turn about z while apart (by d), then over about x to the underside and back
      const turnZ = [[a, 0], [d, 2 * Math.PI], [F(0.72), 2 * Math.PI], [F(0.82), 2 * Math.PI], [F(0.90), 2 * Math.PI], [n, 2 * Math.PI]];
      const turnX = [[a, 0], [d, 0], [F(0.72), 0], [F(0.82), Math.PI], [F(0.90), Math.PI], [n, 2 * Math.PI]];
      return {
        frame: f => {
          const k = keyed(apart, f);
          for (const [name, mm] of Object.entries(out)) part(name).position.y = mm * S * k;  // the model's y is the piece's axis
          text.scale.set(mm * (1 + 0.22 * k), mm, mm * (1 + 0.22 * k));
          magnet.position.z = -18 * S * k; weight.position.z = 5.5 * S * k;
          spin.rotation.set(keyed(turnX, f), 0, keyed(turnZ, f), "ZYX");
        },
      };
    },
  },
  story: {
    // the landing page's one object (js/story.js): the whole set through its real states, driven by the reader's scroll
    // (T from 0 to 7, frame 1 + 100 T): the case closed on the table; opened on its hinge, the pieces in their wells
    // and the guide in the lid (1); the pieces taken out and set beside it, the wells' lineage bare (2); the open board
    // turned over in the hands, face up on its feet (3); the pieces on their points, set up for a game (4); the
    // colourway through the studio's themes and home (5); one piece lifted and taken apart (6); the set, turned slowly
    // round (7). Seen in a square: the stills (src/story_posters.py) and the live view frame it the same.
    frames: 701, aspect: 1, reach: 0.34, shadowMap: 1024,
    camera: [[0, -0.44, 0.44], [0, 0, 0], 45],
    async build({ root, dress, zUp, cells, slotMat, sweep = [] }) {
      const ss = (a, b, t) => { const u = Math.max(0, Math.min(1, (t - a) / (b - a))); return u * u * (3 - 2 * u); };
      const B = new THREE.Group(); root.add(B);
      const board = zUp(await model("board")); dress(board); B.add(board);
      const halfB = board.getObjectByName("halfB");
      // each piece's well, its place beside the board, and its point: the k-th of a side and kind in each
      const byKind = list => { const m = new Map(); for (const e of list) { const k = e.side + e.kind; m.set(k, [...(m.get(k) || []), e]); } return m; };
      const starts = byKind(START.map(([side, kind, x, y, rot]) => ({ side, kind, x, y, rot })));
      const seen = new Map(), aside = { red: 0, black: 0 };
      const ps = await Promise.all(cells.map(async c => {
        const k = c.side + c.kind, i = seen.get(k) || 0; seen.set(k, i + 1);
        const st = starts.get(k)[i], a = aside[c.side]++;
        const g = new THREE.Group(), p = zUp(await model(`${c.side}-${c.kind.toLowerCase()}`)); dress(p); g.add(p); root.add(g);
        // stored upright in half A's wells of the case turned trays up (x mirrored); beside it on the table, red to the
        // left and black to the right, four by four; on its point on the face of the board standing on its feet
        const well = [-c.x, c.y, T - WELL_D + PIECE_H / 2, 0];
        const sgn = c.side === "red" ? -1 : 1, col = a % 4, row = Math.floor(a / 4);
        const side = [sgn * (152 + 24 * col), 36 - 24 * row, PIECE_H / 2, 0];
        const point = [st.x, st.y, R_K + T + PIECE_H / 2, st.rot];
        return { g, p, well, side, point, out: (c.y + 103.5) / 69 * 0.6 + (c.side === "black") * 0.4, in: (Math.abs(st.y) - 34.5) / 69 };
      }));
      // the piece that comes apart: red's chariot on the near left corner, its layers the model's own nodes and its
      // steel disc and magnet plain cylinders, as the explode loop has them
      const X = ps.find(q => q.point[0] === FILES[0] && q.point[1] === -103.5);
      const part = n => X.p.getObjectByName(`red-chariot-${n}`), text = part("text"), mm = text.scale.x;
      const steel = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.62, 0.62, 0.64, THREE.LinearSRGBColorSpace), roughness: 0.25, metalness: 1 });
      const cyl = (r, d, z) => { const h = new THREE.Group(), m = new THREE.Mesh(new THREE.CylinderGeometry(r * S, r * S, d * S, 64), steel);
        m.rotation.x = Math.PI / 2; m.position.z = z * S; m.castShadow = true; h.add(m); h.visible = false; X.g.add(h); return h; };
      const magnet = cyl(2.0, 6.0, -0.8), disc = cyl(6.35, 1.0, 2.7);
      // the sweep: each slot's colour and finish from the reader's own through the themes and back
      const base = Object.fromEntries(Object.entries(slotMat).map(([k, m]) => [k, { c: m.color.clone(), r: m.roughness, m: m.metalness }]));
      const looks = [base, ...sweep.map(t => Object.fromEntries(["board", "red", "black"].flatMap(g => t[g].map((x, i) =>
        [g + (i + 1), { c: new THREE.Color(x.hex), r: x.roughness, m: x.metalness }])))), base];
      // never a colour between two colourways: each holds, and the next crosses the set file by file, a wipe along the
      // board's files from the reader's left (its line stops between files, so a piece is always wholly one or the
      // other). The slots' materials draw the next colourway left of the line (uWipe, in the world's x)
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
      const SWEEP = [4.04, 0.188, 0.55];  // from, each colourway's share of T, the part of it held before the next wipes in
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
      // where the chariot comes apart: lifted off its point and held over the table beside the board, at the explode
      // loop's height, the camera close and low as that loop's, the board out of the picture behind it
      const X1 = [-0.245, 0.0, 0.022];
      // the case closed, small and high in the frame: on the landing page it rests across the head's lower edge
      const views = [[0, [0.416, -0.566, 0.246], [0.0453, -0.1133, -0.1097], 50], [1, [0, -0.316, 0.325], [0, -0.005, 0], 45],
        // the pieces out, the wells bare: down close over half A's lineage (Learn ends there), then back for Play
        [1.72, [0, -0.215, 0.235], [0, -0.06, 0], 45], [2.02, [0, -0.215, 0.235], [0, -0.06, 0], 45],
        [2.3, [0, -0.36, 0.47], [0, -0.01, 0], 40], [3, [0, -0.36, 0.47], [0, -0.01, 0], 40], [4, [0, -0.356, 0.325], [0, -0.008, 0], 48],
        [5, [-0.163, -0.331, 0.30], [0, -0.008, 0], 48], [5.2, [-0.26, -0.36, 0.30], [-0.13, -0.02, 0.02], 45],
        [5.42, [X1[0], X1[1] - 0.115, X1[2] + 0.036], [X1[0], X1[1], X1[2] + 0.002], 45],
        [5.85, [X1[0], X1[1] - 0.115, X1[2] + 0.036], [X1[0], X1[1], X1[2] + 0.002], 45], [6, [...orbit(0)], [0, 0, 0], 45]];
      const lerp3 = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);
      let tilt = 0, yaw = 0, over = 0;
      return {
        frame: f => {
          const t = (f - 1) / 100;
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
          // the chariot: lifted from its point and carried forward over the table in front of the board, apart there,
          // together, and set back down on its point
          const up = ss(5.08, 5.3, t) - ss(5.86, 6, t), k = ss(5.44, 5.58, t) - ss(5.72, 5.85, t);
          X.g.position.x += (X1[0] - X.g.position.x) * up; X.g.position.y += (X1[1] - X.g.position.y) * up;
          X.g.position.z += (X1[2] - X.g.position.z) * up;
          for (const [n, d] of [["glyph", 16], ["disc", 9], ["bottom", -9]]) part(n).position.y = d * S * k;
          text.scale.set(mm * (1 + 0.22 * k), mm, mm * (1 + 0.22 * k));
          magnet.visible = disc.visible = k > 0.001;
          magnet.position.z = -18 * S * k; disc.position.z = 5.5 * S * k;
          // and in the reader's hand while it's held there: turned by a drag or the arrow keys, turned over by the button
          const held = ss(5.32, 5.42, t) - ss(5.8, 5.88, t);
          X.g.rotation.set(Math.PI * over * held, 0, 2 * Math.PI * ss(5.44, 5.85, t) + yaw * held, "ZYX");
          colour(t);
        },
        // the board on edge as it turns over throws its shadow far: shorter and lighter then
        shadow: () => 1 - 0.8 * tilt,
        /** The chariot held aside (Build): turned by yaw radians, and over (1) or not (0). */
        hand: (y, o) => { yaw = y; over = o; },
        camera: f => {
          const t = (f - 1) / 100;
          if (t >= 6) { const a = (t - 6) * 2.2; return { loc: orbit(a), tgt: [0, 0, 0], lens: 45 }; }
          let i = 0;
          while (i < views.length - 2 && views[i + 1][0] <= t) i++;
          const [ta, la, ga, na] = views[i], [tb, lb, gb, nb] = views[i + 1], u = ss(ta, tb, t);
          return { loc: lerp3(la, lb, u), tgt: lerp3(ga, gb, u), lens: na + (nb - na) * u };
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
uniform vec4 flatColour;  // a shot laid on a flat colour (display values; a = 1), or none (a = 0)
vec3 view(vec3 x) {
  float x1 = exp2(lutLo + (lutHi - lutLo) / (lutN - 1.0));
  vec3 s = (log2(max(x, vec3(x1))) - lutLo) / (lutHi - lutLo) * (lutN - 1.0);
  s = clamp(mix(s, x / x1, vec3(lessThan(x, vec3(x1)))), 0.0, lutN - 1.0);
  return texture(tLut, (s + 0.5) / lutN).rgb;
}
void main() {
  vec4 c = texture2D(tDiffuse, vUv);
  vec3 x = max(c.rgb, vec3(0.0)) * gain;
  if (flatColour.a > 0.5) {  // its coverage (its light premultiplied by it) laid on the colour, as the site lays it
    float a = clamp(c.a, 0.0, 1.0);
    gl_FragColor = vec4(view(x / max(a, 1e-4)) * a + flatColour.rgb * (1.0 - a), 1.0);
  } else gl_FragColor = vec4(view(x), 1.0);
}`;

/**
 * A loop drawn into a canvas: {frame(f), size(w, h), dispose()}. pixelRatio: drawn at twice the canvas's CSS size,
 * which supersamples a desktop's and matches a phone's screen. mats: the design's materials by slot ({board: [3],
 * red, black} of {hex, roughness, metalness}); off: the inscriptions left off; studio: data/studio.json.
 */
export async function loop(canvas, { shot, mats, off = new Set(), studio, cells, pixelRatio = ratio(), gain }) {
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
    if (D.catcher) { pass.clearColor = new THREE.Color(0, 0, 0); pass.clearAlpha = 0; }  // its coverage, for the flat colour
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
/**
 * A loop standing on the page, drawn into its own canvas: {frames, size(w, h), frame(f), at(p), shade(rgba),
 * dispose()}. at(p) draws the loop p of the way through (0 to 1): its progress, set by whatever drives it (the reader's
 * scroll), never a timer of its own. shade: the shadow's [r, g, b, a] (0-1, sRGB), the page's --obj-shade.
 */
export async function stand(canvas, { shot, mats, off = new Set(), studio, cells, sweep, shade = [0.16, 0.09, 0.03, 0.46], pixelRatio = ratio(), keep = false }) {
  const D = SHOTS[shot];
  // in a phone's budget: a capped pixel ratio, multisampling only off a touch screen (a page keeps one live view, and
  // iOS's web-content process was killed by too much WebGL, 2026-12-01)
  const r = new THREE.WebGLRenderer({ canvas, antialias: !coarse(), alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: keep });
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
  root.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  // the catcher: the table, seen only where a shadow falls on it
  const reach = D.reach || 0.3;
  const catcher = new THREE.Mesh(new THREE.PlaneGeometry(reach * 14, reach * 14),
    new THREE.ShadowMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
  catcher.rotation.x = -Math.PI / 2;
  catcher.receiveShadow = true;
  catcher.renderOrder = -1;
  scene.add(catcher);
  let shadeA = 1;
  const setShade = ([cr, cg, cb, ca]) => { catcher.material.color.setRGB(cr, cg, cb, THREE.SRGBColorSpace); shadeA = ca; catcher.material.opacity = ca * 0.8; };
  setShade(shade);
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
  const camera = new THREE.PerspectiveCamera(30, 16 / 9, D.near ?? 0.005, 20);
  const toThree = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  const look = three(tgt);
  let lensNow = lens;
  const cameraAt = f => {
    if (motion.camera) {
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
  let W = 0, H = 0, F = 1;
  const draw = f => {
    F = f;
    if (motion.frame) motion.frame(f);
    cameraAt(f);
    lit();
    catcher.material.opacity = shadeA * 0.8 * (motion.shadow ? motion.shadow(f) : 1);
    r.render(scene, camera);
  };
  return {
    frames: D.frames,
    size(w, h) { w = Math.min(w, 2048); h = Math.min(h, 2048); if (w === W && h === H) return; W = w; H = h; r.setPixelRatio(pixelRatio); r.setSize(w, h, false); aim(w / h); draw(F); },
    /** Draw frame f (1 to frames). */
    frame: draw,
    /** Draw the loop p of the way through (0 to 1). */
    at(p) { draw(1 + Math.max(0, Math.min(1, p)) * (D.frames - 1)); },
    shade(rgba) { setShade(rgba); draw(F); },
    /** A piece the reader holds (the shot's own, if it has one): turned by yaw radians, and over or not. */
    hand(yaw, over) { if (motion.hand) { motion.hand(yaw, over); draw(F); } },
    /** Give it all back: geometry, materials, the room's light, and the context itself. */
    dispose() {
      scene.traverse(o => { if (o.isMesh) { o.geometry.dispose(); for (const m of [].concat(o.material)) m.dispose(); } });
      if (scene.environment) scene.environment.dispose();
      pm.dispose(); r.dispose(); r.forceContextLoss();
    },
  };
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
export async function take(v, { mats, off, studio, key = 1 }) {
  if (reduced || live.has(v)) return;
  const my = generation;  // a newer design, or "Show the original", while this one loads: it builds nothing
  if (v.dataset.render === "fold") cells = cells || get(`${ROOT}renders/fold/cells.json`).then(r => r.json()).catch(e => { cells = null; throw e; });
  const canvas = document.createElement("canvas");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", v.getAttribute("aria-label") || "");
  Object.assign(canvas.style, { position: "absolute", zIndex: "1", margin: "0", opacity: "0", transition: "opacity .45s ease", pointerEvents: "none" });
  const l = await loop(canvas, { shot: v.dataset.render, mats, off, studio, cells: await cells });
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
