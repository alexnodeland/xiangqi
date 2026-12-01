// The play page's 3D board (play.html, js/play.js): the studio's full set in the reader's own studio colours, with the
// same marks as the 2D board, as flat shapes lying just above the face. play.js imports this only when the reader
// chooses 3D, so three.js, the Draco decoder and the models load then and never before. Where things lie, which point
// a tap lands on and the colours are board3d.js's (pure, tested); this file draws.
// - The camera stands behind the reader's own back rank (turned round for black), tilted to show the whole board. A
//   sideways drag turns it a little and a pinch or the wheel zooms, within bounds; a vertical swipe scrolls the page.
// - A tap is a press and release that didn't turn the view and moved under 8 px; it lands on a point (board3d.js
//   tapPoint) and goes to the page's own choose(), so the rules, marks and messages are the 2D board's.
// - It renders only when something changed or moves, and not at all while the tab is hidden or the board off screen.
// - The switch from 2D lifts the illustration into the model: the camera starts straight above the board, its points
//   exactly on the 2D board's points (a narrow lens, so the piece tops barely stand out from the face), then tilts and
//   moves down to the playing view; going back flies the camera to that same view from wherever the reader turned it.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { FACE, GROUPS, PIECE_TOP, PIECE_Y, cameraAt, meshSlot, readDesign, tapPoint, toWorld } from "./board3d.js?v=35b20f6bed";

// the same three.js and Draco decoder as the landing page and the studio (js/viewer.js, js/studio.js)
const DRACO = "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/";
const MODEL = { cannon: "canon" };  // the models' file names
const KINDS = ["general", "advisor", "elephant", "horse", "chariot", "cannon", "soldier"];
const NAMES = ["red", "black"].flatMap(s => KINDS.map(k => `${s}-${MODEL[k] || k}`));
const ELEV = 1.02;          // radians above the face: steep enough to read the far side, low enough to feel the pieces
const PLAY_FOV = 22, TOP_FOV = 7;  // degrees: the playing lens, and the long one that looks straight down like the 2D
const MOVE_MS = 300, LIFT = 0.008, CHOSEN_LIFT = 0.003;
// the board's extent (with the pieces on it), which the playing view fits
const BOX = { x: 0.1125, z: 0.123, y: 0.018 };

// the site's palette: bronze and cream marks on a dark backing, so each reads on a light face or a dark one, and every
// kind of mark is its own shape, never a colour against another
const BRONZE = 0xdcb873, CREAM = 0xefe4cf, DARK = 0x2e1a0a, WHITE = 0xffffff;

/** The 3D board in `el`; resolves once the models are in. root: the site's root path. onTap(x, y): a tap's point. */
export async function start(el, { root = "", onTap, onProgress = () => {}, reduced = false }) {
  if (!webgl()) throw new Error("webgl");
  let stored = null;
  try { stored = localStorage.getItem("xq-studio"); } catch (e) { /* private mode: the studio's first theme */ }
  const [studio, catalogue] = await Promise.all(["studio.json", "bambu-pla.json"].map(f => fetch(root + "data/" + f).then(r => {
    if (!r.ok) throw new Error(f);
    return r.json();
  })));
  const design = readDesign(stored, studio, catalogue);

  // --- the models ---------------------------------------------------------------------------------------------------
  const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath(DRACO));
  const share = new Map(NAMES.concat("board").map(n => [n, 0]));
  const progress = () => onProgress([...share.values()].reduce((a, b) => a + b, 0) / share.size);
  const load = name => new Promise((ok, fail) => loader.load(`${root}models/${name}.glb`, g => { share.set(name, 1); progress(); ok(g.scene); },
    e => { if (e.lengthComputable && e.total) { share.set(name, Math.min(0.99, e.loaded / e.total)); progress(); } }, fail));
  const [board, ...sources] = await Promise.all(["board", ...NAMES].map(load));
  const source = Object.fromEntries(NAMES.map((n, i) => [n, sources[i]]));

  const mats = {};
  for (const g of GROUPS) design.slots[g].forEach((s, i) => {
    mats[g + (i + 1)] = new THREE.MeshStandardMaterial({ color: s.hex, roughness: s.roughness, metalness: s.metalness });
  });
  const dress = root3 => root3.traverse(o => {
    if (!o.isMesh) return;
    const r = meshSlot(o.name, studio, design.off);
    if (r) o.material = mats[r.group + r.slot];
  });
  const halfA = board.getObjectByName("halfA");
  if (halfA) halfA.rotation.x = 0;  // open flat, as the studio's full set
  dress(board);
  for (const s of Object.values(source)) dress(s);

  // --- the stage ----------------------------------------------------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.NeutralToneMapping;  // as the studio: a filament's colour stays close to its swatch
  const canvas = renderer.domElement;
  canvas.style.touchAction = "pan-y";
  canvas.setAttribute("aria-hidden", "true");  // the page's button grid is the board for the keyboard and screen readers  // a vertical swipe scrolls the page; sideways drags and pinches turn and zoom
  el.appendChild(canvas);
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.6;
  const key = new THREE.DirectionalLight(0xffffff, 0.8);
  key.position.set(1, 2, 1.5);
  scene.add(key, board);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 6);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.rotateSpeed = 0.6;
  const target = new THREE.Vector3(0, FACE, 0);
  controls.target.copy(target);
  let side = "red", home = 1;

  // A camera pose: theta from straight down, phi round from +z (red's side), the lens (fov, degrees) and P, the
  // distance times tan(fov / 2), which sets how big the board looks whatever the lens.
  const size = () => { const r = el.getBoundingClientRect(); return { w: Math.max(1, r.width), h: Math.max(1, r.height) }; };
  const azimuth = () => (side === "black" ? Math.PI : 0);
  // straight down, the face's points exactly on the 2D board's: the SVG draws 100 units a point in a 920 × 1136 view
  function topPose() {
    const { w, h } = size(), perMetre = 100 * Math.min(w / 920, h / 1136) / 0.023;
    return { theta: 1e-3, phi: azimuth(), fov: TOP_FOV, P: h / (2 * perMetre) };
  }
  // the playing view: tilted ELEV above the face, as close as fits the whole board (each corner of its box sets a
  // least distance)
  function playPose() {
    const { w, h } = size(), tv = Math.tan(THREE.MathUtils.degToRad(PLAY_FOV) / 2), th = tv * w / h;
    const flip = side === "black" ? -1 : 1;
    const back = new THREE.Vector3(0, Math.sin(ELEV), flip * Math.cos(ELEV)), right = new THREE.Vector3(flip, 0, 0);
    const up = new THREE.Vector3().crossVectors(right, back);
    let dist = 0;
    for (const x of [-BOX.x, BOX.x]) for (const y of [0, BOX.y]) for (const z of [-BOX.z, BOX.z]) {
      const p = new THREE.Vector3(x, y, z);
      dist = Math.max(dist, p.dot(back) + Math.abs(p.dot(right)) * 1.03 / th, p.dot(back) + Math.abs(p.dot(up)) * 1.03 / tv);
    }
    home = dist;
    return { theta: Math.PI / 2 - ELEV, phi: azimuth(), fov: PLAY_FOV, P: dist * tv };
  }
  function apply(p) {
    const { w, h } = size();
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = p.fov;
    const d = p.P / Math.tan(THREE.MathUtils.degToRad(p.fov) / 2);
    camera.position.set(target.x + d * Math.sin(p.theta) * Math.sin(p.phi), target.y + d * Math.cos(p.theta), target.z + d * Math.sin(p.theta) * Math.cos(p.phi));
    camera.up.set(0, 1, 0);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    request();
  }
  function poseNow() {
    const o = camera.position.clone().sub(target), d = o.length();
    return { theta: Math.acos(Math.min(1, o.y / d)), phi: Math.atan2(o.x, o.z), fov: camera.fov, P: d * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) };
  }
  const between = (a, b, k) => {
    let dphi = b.phi - a.phi;
    dphi = Math.atan2(Math.sin(dphi), Math.cos(dphi));  // the short way round
    return { theta: a.theta + (b.theta - a.theta) * k, phi: a.phi + dphi * k, fov: a.fov + (b.fov - a.fov) * k, P: a.P + (b.P - a.P) * k };
  };
  // the playing view as the default, with the reader's room to turn and zoom round it
  function frame() {
    atTop = false;
    apply(playPose());
    controls.enabled = true;
    const polar = Math.PI / 2 - ELEV, az = azimuth();
    controls.minDistance = home * 0.7;
    controls.maxDistance = home * 1.35;
    controls.minPolarAngle = Math.max(0.05, polar - 0.3);
    controls.maxPolarAngle = Math.min(1.25, polar + 0.35);
    controls.minAzimuthAngle = az - 0.6;
    controls.maxAzimuthAngle = az + 0.6;
    controls.update();
    turned = false;
    request();
  }
  // a resize (a turned phone, the box shown again) keeps whichever view is up: the top-down match, or the playing view
  // (refitted unless the reader turned it); a flight carries on to where it was going
  new ResizeObserver(() => {
    if (flying) return;
    if (atTop) apply(topPose());
    else if (!turned) frame();
    else apply(poseNow());
  }).observe(el);

  // --- drawing on demand ----------------------------------------------------------------------------------------------
  let raf = 0, shown = false, turned = false, flying = false, atTop = false;
  const onScreen = () => { const r = el.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight; };
  const live = () => shown && document.visibilityState === "visible" && onScreen();
  function request() { if (!raf && live()) raf = requestAnimationFrame(tick); }
  new IntersectionObserver(() => request()).observe(el);  // back on screen: draw what changed meanwhile
  document.addEventListener("visibilitychange", request);
  const anims = [];
  function tick(now) {
    raf = 0;
    for (let i = anims.length - 1; i >= 0; i--) if (anims[i](now)) anims.splice(i, 1);
    renderer.render(scene, camera);
    if (anims.length) request();
  }
  controls.addEventListener("change", () => { if (press) press.turned = true; if (!flying) turned = true; request(); });

  // --- a tap --------------------------------------------------------------------------------------------------------
  let press = null, pieces = [];
  const ray = new THREE.Raycaster();
  canvas.addEventListener("pointerdown", e => { press = { id: e.pointerId, x: e.clientX, y: e.clientY, turned: false }; });
  canvas.addEventListener("pointercancel", () => { press = null; });
  canvas.addEventListener("pointerup", e => {
    const p = press;
    press = null;
    if (!p || flying || p.id !== e.pointerId || p.turned || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) return;
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera);
    const hit = tapPoint(ray.ray.origin, ray.ray.direction, pieces);
    if (hit) onTap(hit.x, hit.y);
  });

  // --- the pieces -----------------------------------------------------------------------------------------------------
  const objs = new Map();  // uid -> {obj, x, y}
  const ease = t => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
  function slide(o, from, to, lift) {
    if (reduced) { o.position.set(to.x, to.y, to.z); return; }
    const t0 = performance.now();
    anims.push(now => {
      const k = Math.min(1, (now - t0) / MOVE_MS), e = ease(k);
      o.position.set(from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e + lift * Math.sin(Math.PI * k), from.z + (to.z - from.z) * e);
      return k >= 1;
    });
  }
  function leave(o) {  // a captured piece rises and shrinks away
    if (reduced) { board.remove(o); return; }
    const t0 = performance.now(), y0 = o.position.y;
    anims.push(now => {
      const k = Math.min(1, (now - t0) / (MOVE_MS * 0.8));
      o.position.y = y0 + 0.02 * ease(k);
      o.scale.setScalar(Math.max(0.001, 1 - ease(k)));
      if (k >= 1) board.remove(o);
      return k >= 1;
    });
  }
  function placePieces(list, chosen) {
    pieces = list.map(p => ({ x: p.x, y: p.y }));
    const seen = new Set();
    for (const p of list) {
      seen.add(p.uid);
      const w = toWorld(p.x, p.y), y = PIECE_Y + (chosen && chosen.x === p.x && chosen.y === p.y ? CHOSEN_LIFT : 0);
      let rec = objs.get(p.uid);
      if (!rec) {  // a new game, or a piece a take-back returns
        const o = source[`${p.side}-${MODEL[p.kind] || p.kind}`].clone(true);
        o.rotation.y = p.side === "red" ? 0 : Math.PI;
        o.position.set(w.x, y, w.z);
        scene.add(o);
        objs.set(p.uid, rec = { obj: o, x: p.x, y: p.y });
        continue;
      }
      if (rec.x !== p.x || rec.y !== p.y) slide(rec.obj, rec.obj.position.clone(), { x: w.x, y, z: w.z }, LIFT);
      else rec.obj.position.y = y;
      rec.x = p.x;
      rec.y = p.y;
    }
    for (const [uid, rec] of objs) if (!seen.has(uid)) { objs.delete(uid); scene.remove(rec.obj); board.add(rec.obj); leave(rec.obj); }
  }

  // --- the marks ------------------------------------------------------------------------------------------------------
  const marks = new THREE.Group(), focusMark = new THREE.Group();
  scene.add(marks, focusMark);
  const mat = {};
  for (const [k, c] of Object.entries({ bronze: BRONZE, cream: CREAM, dark: DARK, white: WHITE })) {
    mat[k] = new THREE.MeshBasicMaterial({ color: c, toneMapped: false, depthWrite: false, side: THREE.DoubleSide });
  }
  const geo = new Map();
  const shape = (keyName, make) => { if (!geo.has(keyName)) geo.set(keyName, make()); return geo.get(keyName); };
  const flat = g => g.rotateX(-Math.PI / 2);
  const ring = (a, b) => shape(`r${a},${b}`, () => flat(new THREE.RingGeometry(a / 1000, b / 1000, 48)));
  const disc = r => shape(`d${r}`, () => flat(new THREE.CircleGeometry(r / 1000, 48)));
  const bar = (w, h) => shape(`b${w},${h}`, () => flat(new THREE.PlaneGeometry(w / 1000, h / 1000)));
  // one flat piece of a mark at a point (or a world place), turned `turn` radians about the vertical; `lay` lifts the
  // light layer over the dark one
  function put(group, g, m, x, z, { y = FACE, lay = 0, turn = 0, dx = 0, dz = 0 } = {}) {
    const mesh = new THREE.Mesh(g, mat[m]);
    mesh.position.set(x + dx, y + 0.0003 + lay * 0.0002, z + dz);
    mesh.rotation.y = turn;
    mesh.renderOrder = 1 + lay;
    group.add(mesh);
    return mesh;
  }
  const at = (p, f) => { const w = toWorld(p.x, p.y); f(w.x, w.z); };
  // a bar from (x0, z0) to (x1, z1), `w` mm wide
  function stroke(group, x0, z0, x1, z1, w, m, opts = {}) {
    const len = Math.hypot(x1 - x0, z1 - z0) * 1000;
    const mesh = put(group, bar(Math.round(len * 10) / 10, w), m, (x0 + x1) / 2, (z0 + z1) / 2, opts);
    mesh.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
    return mesh;
  }
  function corners(group, x, z, r, len, w, m, lay) {  // four L-shaped corners round a point
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      stroke(group, x + sx * r, z + sz * r, x + sx * (r - len), z + sz * r, w, m, { lay });
      stroke(group, x + sx * r, z + sz * r, x + sx * r, z + sz * (r - len), w, m, { lay });
    }
  }
  function arrowMark(from, to, dashed) {
    const a = toWorld(from.x, from.y), b = toWorld(to.x, to.y), len = Math.hypot(b.x - a.x, b.z - a.z);
    const ux = (b.x - a.x) / len, uz = (b.z - a.z) / len, head = 0.008, stop = 0.008;
    const ex = b.x - ux * (stop + head), ez = b.z - uz * (stop + head);
    const parts = dashed ? Math.max(1, Math.floor((len - stop - head) / 0.009)) : 1;
    for (let i = 0; i < parts; i++) {
      const s0 = dashed ? i * 0.009 : 0, s1 = dashed ? Math.min(i * 0.009 + 0.0055, len - stop - head) : len - stop - head;
      stroke(marks, a.x + ux * s0, a.z + uz * s0, a.x + ux * s1, a.z + uz * s1, 5.2, "dark", { lay: 0 });
      stroke(marks, a.x + ux * s0, a.z + uz * s0, a.x + ux * s1, a.z + uz * s1, 3.2, "bronze", { lay: 1 });
    }
    // the head: a triangle, dark then bronze
    for (const [m, grow, lay] of [["dark", 1.5, 0], ["bronze", 0, 1]]) {
      const hw = (0.0055 + grow / 1000), hl = head + grow / 1000;
      const tri = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(ex - uz * hw, 0, ez + ux * hw), new THREE.Vector3(ex + ux * hl, 0, ez + uz * hl), new THREE.Vector3(ex + uz * hw, 0, ez - ux * hw)]);
      put(marks, tri, m, 0, 0, { lay });
    }
    at(to, (x, z) => { put(marks, ring(6.5, 10.2), "dark", x, z); put(marks, ring(7.3, 9.4), "bronze", x, z, { lay: 1 }); });
  }

  function drawMarks(s) {
    for (const c of marks.children) if (c.geometry && !geo.has([...geo].find(([, g]) => g === c.geometry)?.[0])) c.geometry.dispose();
    marks.clear();
    if (s.last) {
      at(s.last.from, (x, z) => { put(marks, disc(4.4), "dark", x, z); put(marks, disc(3.2), "bronze", x, z, { lay: 1 }); });
      at(s.last, (x, z) => { corners(marks, x, z, 0.0135, 0.006, 3.0, "dark", 0); corners(marks, x, z, 0.0135, 0.006, 1.6, "cream", 1); });
    }
    if (s.check) {
      at(s.check, (x, z) => {
        put(marks, ring(14.8, 18.8), "dark", x, z);
        put(marks, ring(15.6, 18.0), "cream", x, z, { lay: 1 });
        for (let i = 0; i < 8; i++) {
          const a = i * Math.PI / 4, c = Math.cos(a), sn = Math.sin(a);
          stroke(marks, x + c * 0.0188, z + sn * 0.0188, x + c * 0.0232, z + sn * 0.0232, 3.0, "dark", { lay: 0 });
          stroke(marks, x + c * 0.0185, z + sn * 0.0185, x + c * 0.0228, z + sn * 0.0228, 1.6, "cream", { lay: 1 });
        }
      });
    }
    if (s.selected) {
      at(s.selected, (x, z) => { put(marks, disc(15.2), "dark", x, z); put(marks, disc(14.0), "bronze", x, z, { lay: 1 }); });
    }
    if (s.arrow) arrowMark(s.arrow.from, s.arrow, s.arrow.why === "better");
    for (const m of s.moves) {
      at(m, (x, z) => {
        if (m.capture) { put(marks, ring(11.8, 17.2), "dark", x, z); put(marks, ring(12.6, 16.4), "cream", x, z, { lay: 1 }); }
        else { put(marks, ring(2.6, 7.0), "dark", x, z); put(marks, ring(3.4, 6.2), "bronze", x, z, { lay: 1 }); }
      });
    }
    for (const c of s.crosses) {
      at(c, (x, z) => {
        const y = c.onPiece ? PIECE_TOP : FACE, r = c.onPiece ? 8 : 6.5, arm = r * 0.7 / 1000;
        put(marks, disc(r), "dark", x, z, { y });
        for (const turn of [Math.PI / 4, -Math.PI / 4]) {
          stroke(marks, x - Math.cos(turn) * arm, z - Math.sin(turn) * arm, x + Math.cos(turn) * arm, z + Math.sin(turn) * arm, 1.8, "cream", { y, lay: 1 });
        }
      });
    }
  }

  function setFocus(p) {
    focusMark.clear();
    if (p) at(p, (x, z) => { corners(focusMark, x, z, 0.0128, 0.0256, 3.4, "dark", 2); corners(focusMark, x, z, 0.0128, 0.0256, 2.0, "white", 3); });
    request();
  }

  // fly the camera from where it is to a pose over ms, eased; resolves when it's there. The reader can't turn the view
  // meanwhile, and a tap is held.
  // (The controls stay off until the playing view is reached: their limits would pull the top-down view back into them.)
  function fly(to, ms) {
    controls.enabled = false;
    if (!live()) { apply(to); return Promise.resolve(); }  // nobody would see it move
    const from = poseNow();
    flying = true;
    return new Promise(done => {
      const t0 = performance.now();
      anims.push(now => {
        const k = Math.min(1, (now - t0) / ms);
        apply(between(from, to, ease(k)));
        if (k >= 1) { flying = false; done(); }
        return k >= 1;
      });
      request();
    });
  }

  const api = {
    /** Everything the board shows, as play.js's marks() gives it. */
    draw(s) {
      if (s.you !== side) { side = s.you; if (!flying) frame(); }
      placePieces(s.pieces, s.selected);
      drawMarks(s);
      request();
    },
    focus: setFocus,
    /** Back to the default view. */
    home() { if (!flying) frame(); },
    /** Show or hide the canvas (the page fades it). */
    show(on) {
      shown = on;
      if (on) request();
    },
    canvas,
    /** The camera straight above the board, matching the 2D board point for point; or at the playing view. */
    pose(name) { if (name === "top") { atTop = true; controls.enabled = false; apply(topPose()); } else frame(); },
    /** Fly to "top" or "play" over ms. */
    fly: (name, ms) => { atTop = false; return fly(name === "top" ? topPose() : playPose(), ms).then(() => { if (name === "play") frame(); else atTop = true; }); },
    /** Where the point (x, y) on the face is drawn, in the page's pixels (for checking the match with the 2D board). */
    project(x, y) {
      camera.updateMatrixWorld();
      const w = toWorld(x, y), v = new THREE.Vector3(w.x, FACE, w.z).project(camera), r = canvas.getBoundingClientRect();
      return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height };
    },
    /** Render a frame now (after the page changes what's shown). */
    render() { request(); },
  };
  el.view3d = api;  // the page's transitions and its checks reach the board through its element
  return api;
}

/** Whether this browser can draw WebGL at all. */
export function webgl() {
  try {
    const c = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
  } catch (e) {
    return false;
  }
}
