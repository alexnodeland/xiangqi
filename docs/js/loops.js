// The set's loops, live, in the reader's studio design. docs/js/renders.js gives a loop marked data-render="<loop>" the
// still of its key frame at once; as the loop nears the screen it hands it here, and the loop is played over that
// still as its motion over the set's own models (docs/models, the studio's), scripted from render/animate.py's keys and
// camera, lit as its scene, through Blender's own view transform for the shot (a LUT, docs/renders/<loop>/lut.png),
// with ambient occlusion, a soft-shadowed key light, multisampling and supersampling. It fades in on its key frame and
// plays on from there. One renderer for the page; one loop plays at a time, only while it is on screen and the tab is
// visible. With reduced motion renders.js never hands one over: the still stays.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { RectAreaLightUniformsLib } from "three/addons/lights/RectAreaLightUniformsLib.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { SMAAPass } from "three/addons/postprocessing/SMAAPass.js";
import { meshSlot } from "./design.js?v=3f0e851049";

const ROOT = document.documentElement.dataset.root || "";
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
      // the pivot's turn at frame f: 0 at 1, a whole turn at n + 1. animate.py asks for it linear, through
      // action.fcurves, which Blender 5's actions no longer have, so its keys kept Blender's ease in and out (a
      // Bezier between two keys with flat handles: smoothstep), and the site's flyover.mp4 turns that way: so does this
      const keys = [[1, 0], [this.frames + 1, 2 * Math.PI]];
      return { orbit: f => keyed(keys, f) };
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
void main() {
  vec3 x = max(texture2D(tDiffuse, vUv).rgb, vec3(0.0)) * gain;
  float x1 = exp2(lutLo + (lutHi - lutLo) / (lutN - 1.0));
  vec3 s = (log2(max(x, vec3(x1))) - lutLo) / (lutHi - lutLo) * (lutN - 1.0);
  s = clamp(mix(s, x / x1, vec3(lessThan(x, vec3(x1)))), 0.0, lutN - 1.0);
  gl_FragColor = vec4(texture(tLut, (s + 0.5) / lutN).rgb, 1.0);
}`;

/**
 * A loop drawn into a canvas: {frame(f), size(w, h), dispose()}. pixelRatio: drawn at twice the canvas's CSS size,
 * which supersamples a desktop's and matches a phone's screen. mats: the design's materials by slot ({board: [3],
 * red, black} of {hex, roughness, metalness}); off: the inscriptions left off; studio: data/studio.json.
 */
export async function loop(canvas, { shot, mats, off = new Set(), studio, cells, pixelRatio = 2, gain }) {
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
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(D.plane, D.plane), table);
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
  const camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.01, 20);
  // where the camera is at frame f: still, or on its pivot (about Blender's z at the origin), looking at its target
  const cameraAt = f => {
    const a = motion.orbit ? motion.orbit(f) : 0, c = Math.cos(a), s = Math.sin(a);
    camera.position.copy(three([loc[0] * c - loc[1] * s, loc[0] * s + loc[1] * c, loc[2]]));
    camera.lookAt(three(tgt));
  };
  cameraAt(1);
  const aim = aspect => { camera.aspect = aspect; camera.fov = 2 * Math.atan(Math.tan(Math.atan(18 / lens)) / aspect) * 180 / Math.PI; camera.updateProjectionMatrix(); };
  // the lights: the scene's area lights (Blender's P watts over a size x size square is a radiance of P / (pi A)), and
  // the key's shadow from a spot of its power
  D.lights.forEach(([p, rot, P, size], i) => {
    const l = new THREE.RectAreaLight(0xffffff, P / (Math.PI * size * size), size, size);
    l.position.set(...p); l.rotation.set(...rot.map(d => d * Math.PI / 180), "ZYX");
    root.add(l);
    if (i === 0) {
      root.updateMatrixWorld(true);
      const spot = new THREE.SpotLight(0xffffff, P / Math.PI, 0, Math.PI / 2, 1, 2);
      l.getWorldPosition(spot.position);
      spot.target.position.copy(spot.position).add(new THREE.Vector3(0, 0, -1).applyQuaternion(l.getWorldQuaternion(new THREE.Quaternion())));
      spot.castShadow = true; spot.shadow.mapSize.set(2048, 2048); spot.shadow.radius = 10; spot.shadow.blurSamples = 16;
      spot.shadow.camera.near = 0.2; spot.shadow.camera.far = 2; spot.shadow.bias = -0.0004;
      // the shadow alone: the same spot unshadowed and negative cancels it wherever it isn't shadowed, so the area
      // light itself does the shading and the spot only takes its light away where something stands in it
      const anti = spot.clone(); anti.intensity = -spot.intensity; anti.castShadow = false;
      anti.target.position.copy(spot.target.position);
      scene.add(spot, spot.target, anti, anti.target);
    }
  });
  const [wc, ws] = D.world;
  const env = new THREE.DataTexture(new Float32Array(Array(64 * 32).fill([wc[0] * ws, wc[1] * ws, wc[2] * ws, 1]).flat()), 64, 32, THREE.RGBAFormat, THREE.FloatType);
  env.mapping = THREE.EquirectangularReflectionMapping; env.colorSpace = THREE.LinearSRGBColorSpace; env.needsUpdate = true;
  scene.environment = env; scene.background = env;

  const lut = await lutFor(shot);
  let composer = null, W = 0, H = 0;
  const size = (w, h) => {
    if (w === W && h === H && composer) return;
    W = w; H = h;
    const pw = Math.round(w * pixelRatio), ph = Math.round(h * pixelRatio);
    renderer.setPixelRatio(1); renderer.setSize(pw, ph, false);
    if (composer) composer.dispose();
    composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(pw, ph, { type: THREE.HalfFloatType, samples: 4 }));
    composer.addPass(new RenderPass(scene, camera));
    const ao = new GTAOPass(scene, camera, pw, ph);
    ao.updateGtaoMaterial({ radius: 0.012, distanceExponent: 1, thickness: 0.004, scale: 1, samples: 16 });
    composer.addPass(ao);
    composer.addPass(new ShaderPass({ uniforms: { tDiffuse: { value: null }, tLut: { value: lut.tex }, lutN: { value: lut.n }, lutLo: { value: lut.lo }, lutHi: { value: lut.hi },
      gain: { value: gain ?? D.gain ?? 1 } },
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

// --- the page --------------------------------------------------------------------------------------------------------
const live = new Map();  // video -> {canvas, loop, f, visible, key, held, ro}
let playing = null, raf = 0, generation = 0, seen = null, cells = null;
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
function tick(t) {
  raf = 0;
  if (!playing || document.hidden) return;
  const s = live.get(playing);
  if (s.t0 === undefined) s.t0 = t - ((s.f || s.key) - 1) / FPS * 1000;  // on from the frame it shows
  const f = 1 + Math.floor(((t - s.t0) / 1000) * FPS) % s.loop.frames;
  if (f !== s.f) { s.f = f; s.loop.frame(f); }
  raf = requestAnimationFrame(tick);
}
function choose() {  // the most visible loop plays; the others hold their frame
  let best = null, area = 0;
  for (const [v, s] of live) if (!s.held && s.visible > area) { area = s.visible; best = v; }
  if (best !== playing) { if (playing && live.get(playing)) live.get(playing).t0 = undefined; playing = best; }
  if (playing && !raf) raf = requestAnimationFrame(tick);
}
addEventListener("visibilitychange", () => { if (!document.hidden) { for (const s of live.values()) s.t0 = undefined; choose(); } });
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
  const s = { canvas, loop: l, f: key, key, visible: 0, held: false };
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
/** While the original plays (the loop's "The original colours" button), its live loop holds and hides. */
export function hold(v, held) {
  const s = live.get(v);
  if (!s) return;
  s.held = held;
  s.canvas.style.visibility = held ? "hidden" : "";
  s.t0 = undefined;
  choose();
}
/** Every live loop goes; the stills under them stay (renders.js changes or removes those). */
export function stop() {
  generation++;
  for (const [v, s] of live) { if (seen) seen.unobserve(v); s.ro.disconnect(); s.canvas.remove(); s.loop.dispose(); }
  live.clear();
  playing = null;
}
