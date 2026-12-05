// The model studio: look at the board, the full set or any piece; color the set in Bambu Lab PLA; leave
// inscriptions off. Everything it knows comes from two files src/i18n.py copies into docs/data/:
//   studio.json     which mesh prints in which filament slot, what each checkbox changes, and the themes
//   bambu-pla.json  Bambu's own color table (name in three scripts, product line and code, hex)
// A color is a catalog color's product code ("10802"), or a custom "#rrggbb": several catalog colors share a
// hex (Jade White and Ivory White are both #FFFFFF), so the code is what names it.
// The design lives in the page's hash, so a link reproduces it, and in localStorage, where design.js keeps it with its
// resolved look for the rest of the site; js/mydesigns.js keeps the reader's other designs beside it (My designs, by the
// link line), and which of them this is. The page itself wears the design as it is made (wear(): the look design.js
// resolves, on the root, so the whole site's chrome follows the board here first). The print files are made on the
// Build page, from the design this browser keeps (js/remake.js); the page itself ends on the way there.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import * as D from "./design.js?v=d923e2393d";
import { onChange, read, scriptOf, topsOf } from "./saved.js?v=98dd680ec6";
import { icon, MM } from "./piece.js?v=2def51342b";
import * as TS from "./tops.js?v=3d71b2372b";
import * as T3 from "./tops3d.js?v=42284e8cda";
import * as S3 from "./script3d.js?v=30ea38ce62";
import { slow } from "./line.js?v=afafc6799c";
import * as Mine from "./mydesigns.js?v=d700705c9d";

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
// the Chinese pages live one directory down and carry their strings (src/i18n.py), as for js/viewer.js
const ROOT = document.documentElement.dataset.root || "";
const LANG = window.XQ_LANG || "en";
const T = window.XQ_T || {};
const t = s => T[s] || s;
const fill = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k]);
const zh = (o, f) => (LANG === "zh-Hans" && o[f + "_zh_hans"]) || (LANG === "yue-Hant" && o[f + "_yue"]) ||
  ((LANG === "zh-Hant" || LANG === "yue-Hant") && o[f + "_zh"]) || o[f];
const SP = LANG === "en" ? " " : "";
// the readings' order, top first: Jyutping leads on the Cantonese pages (src/i18n.py sets html[data-readings])
const JP_FIRST = /^jyutping/.test(document.documentElement.dataset.readings || "");
const DOT = LANG === "en" ? " · " : "·";
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const $ = id => document.getElementById(id);

const GROUPS = ["board", "red", "black"];
const SIDES = ["red", "black"];
const KINDS = ["chariot", "horse", "elephant", "advisor", "general", "canon", "soldier"];
const IDS = { chariot: "chariot", horse: "horse", elephant: "elephant", advisor: "advisor", general: "general", canon: "cannon", soldier: "soldier" };
const PIECES = SIDES.flatMap(s => KINDS.map(k => `${s}-${k}`));
// how each line's plastic catches the light: [roughness, metalness]; a custom color prints like PLA Basic
const FINISH = { "PLA Basic": [0.5, 0], "PLA Matte": [0.88, 0], "PLA Silk": [0.3, 0.3], "PLA Silk+": [0.26, 0.35],
  "PLA Metal": [0.36, 0.55], "PLA Wood": [0.82, 0], "PLA Marble": [0.68, 0], "PLA Sparkle": [0.42, 0.2], "PLA Galaxy": [0.42, 0.2] };
// Bambu lists its whites as #FFFFFF and its blacks as #000000; no plastic is that pure, so the 3D view softens them
// (the catalog value is what the design and the download carry)
const SOFT = { "#FFFFFF": "#F1EEE8", "#000000": "#1E1D1C" };
// each line's plastic, as it prints: the rack's shelves say it, and studio.css gives its chips the same finish
const MAT = { "PLA Basic": "basic", "PLA Matte": "matte", "PLA Silk": "silk", "PLA Silk+": "silk", "PLA Metal": "metal", "PLA Wood": "wood",
  "PLA Marble": "marble", "PLA Sparkle": "sparkle", "PLA Galaxy": "sparkle" };
const LINE_SAYS = {
  "PLA Basic": "Smooth and softly shining, the everyday PLA.",
  "PLA Matte": "No shine at all. Its dry, chalky surface hides the layer lines.",
  "PLA Silk": "A glossy, silky sheen.",
  "PLA Silk+": "Silk's sheen, brighter and smoother.",
  "PLA Metal": "A soft metallic luster.",
  "PLA Wood": "Wood fibers mixed into the plastic give it a grainy, matte finish.",
  "PLA Marble": "Fine dark flecks, like stone.",
  "PLA Sparkle": "Glitter flakes that catch the light.",
  "PLA Galaxy": "Fine sparkling specks through the color.",
};

// --- data and the design --------------------------------------------------------------------------------------
let studio = null, lines = [], setData = null, catalogue = null;
const byCode = new Map();
let design = null;  // { colours: { board: [slot 1, 2, 3], red: [...], black: [...] }, off: Set of feature ids, tops: a set,
//                    script: the board's (js/facescript.js) }
const topsSet = () => (design && design.tops) || TS.DEFAULT;  // the set on the tops (js/tops.js)
const scriptNow = () => (design && design.script) || "mixed";  // the script of the board's words (js/facescript.js)
let view = "board";
const lastOf = { red: "red-general", black: "black-general" };
let lastSide = "red";
let active = { group: "board", slot: 2 };  // the part the rack colors

const hexOf = c => (byCode.get(c)?.hex || c).toUpperCase();
const shown = c => SOFT[hexOf(c)] || hexOf(c);  // a color as the set shows it
const colourName = e => LANG === "zh-Hant" || LANG === "yue-Hant" ? e.zh_hant : LANG === "zh-Hans" ? e.zh_hans : e.en;
const themeName = th => zh(th, "name");
const featureIds = () => studio.features.map(f => f.id);
const noFine = line => studio.no_fine_nozzle.lines.includes(line);
const isView = v => v === "board" || v === "set" || PIECES.includes(v);
const short = line => line.replace(/^PLA /, "");

function themed(id) {
  const th = studio.themes.find(x => x.id === id) || studio.themes[0];
  return Object.fromEntries(GROUPS.map(g => [g, [...th[g]]]));
}

function encode() {
  const p = new URLSearchParams();
  p.set("d", "1");  // the hash's version
  for (const g of GROUPS) p.set(g, design.colours[g].map(c => c.startsWith("#") ? c.slice(1).toLowerCase() : c).join("."));
  const off = featureIds().filter(id => design.off.has(id));
  if (off.length) p.set("off", off.join("."));
  if (design.tops !== TS.DEFAULT) p.set("tops", design.tops);  // the oldest set writes nothing: links stay as they were
  if (scriptNow() !== "mixed") p.set("script", scriptNow());  // nor does mixed, the released board's script
  p.set("view", view);
  return p.toString();
}

// a design from a hash (or what this browser kept); anything unreadable falls back to the set as designed
function decode(str) {
  const p = new URLSearchParams(String(str || "").replace(/^#/, ""));
  if (p.get("d") !== "1") return null;
  const base = themed(studio.themes[0].id);
  const colours = {};
  for (const g of GROUPS) {
    const v = (p.get(g) || "").split(".").map(x => byCode.has(x) ? x : /^[0-9a-f]{6}$/i.test(x) ? "#" + x.toLowerCase() : null);
    colours[g] = v.length === 3 && !v.includes(null) ? v : base[g];
  }
  const ids = featureIds();
  const off = new Set((p.get("off") || "").split(".").filter(id => ids.includes(id)));
  return { colours, off, tops: topsOf(str), script: scriptOf(str), view: isView(p.get("view")) ? p.get("view") : null };
}

// The page wears the design being made: the look design.js resolves for it (its 2D roles and, from the theme engine,
// the site's chrome: the face, the ground, the ink, the buttons), on the root as every page shows a saved design. Only
// what was put on last time is taken off; the first theme is the site's own look, so it puts on nothing.
let worn = [], wornCls = [];
function wear(text) {
  let look = null;
  try { look = D.resolve(text, studio, catalogue); } catch (e) { return; }
  const r = document.documentElement;
  for (const k of worn) r.style.removeProperty(k);
  if (wornCls.length) r.classList.remove(...wornCls);
  worn = [];
  wornCls = [];
  if (!look || !look.custom) return;
  for (const [k, v] of Object.entries(look.vars || {})) { r.style.setProperty(k, v); worn.push(k); }
  wornCls = String(look.cls || "").split(/\s+/).filter(c => c && !r.classList.contains(c));
  if (wornCls.length) r.classList.add(...wornCls);
}

function save() {
  const h = encode();
  // (marked as the studio's own address, so a tab restored later with it isn't taken for a link: js/mydesigns.js)
  history.replaceState({ xq: "own" }, "", "#" + h);
  // kept as the studio's link, its look cached for the other pages (private mode: the hash holds it), and worn here: by
  // the engine's own applyDesign() where design.js has it (the chrome, the 2D roles, and "xqdesign:change" for what is
  // drawn live), else by wear()
  if (typeof D.applyDesign === "function") D.applyDesign(h).catch(() => wear(h));
  else { D.save(h, studio, catalogue); wear(h); }
  // the language switch carries the design to the same page in the other script
  document.querySelectorAll(".langs a[hreflang]").forEach(a => { a.setAttribute("href", a.getAttribute("href").split("#")[0] + "#" + h); });
}


// --- the stage --------------------------------------------------------------------------------------------------
// The set is an object on the page (DIRECTION.md, "Objects on the substrate"): a clear canvas and no floor; only its
// shadow reaches the page, on a catcher (three's ShadowMaterial) at its lowest point, in the page's own shade. The key
// stands high at the viewer's upper left, a little behind, wherever the reader turns the set (it keeps its place
// against the camera), so the shadow falls down and right as the page's shadows do. The lighting otherwise stays the
// studio's own, which renders a filament facing up close to its swatch. (The same pattern as js/viewer.js's stage().)
const stageEl = $("stage"), studioEl = document.querySelector(".studio"), posterEl = $("poster");
let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, premultipliedAlpha: true });
} catch (e) { /* no WebGL: the poster stays, and says so */ }
const canvas = renderer ? renderer.domElement : null;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.001, 50);
// One light for every object on the site, live or rendered (js/loops.js RIG, js/viewer.js, js/play3d.js,
// render/objects.py): each light's [bearing from the camera's, height] in radians and its intensity, and the room's
const RIG = { key: [-2.45, 1.18, 0.8], fill: [0.9, 0.25, 0.28], rim: [2.6, 0.45, 0.42], room: 0.6 };
const SLAB_EDGE = 0.1;  // the share of the board's contact shade, on each side, that fades out
const key = new THREE.DirectionalLight(0xffffff, RIG.key[2]), fillLight = new THREE.DirectionalLight(0xfff1e2, RIG.fill[2]),
  rimLight = new THREE.DirectionalLight(0xffffff, RIG.rim[2]);
let controls = null, catcher = null, contact = null, blobTex = null, slabTex = null;
const shadeProbe = document.createElement("span");
shadeProbe.className = "obj-shade";
shadeProbe.setAttribute("aria-hidden", "true");
stageEl.appendChild(shadeProbe);
if (renderer) {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;  // keeps a filament's hue and lightness close to its swatch
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("tabindex", "0");
  canvas.setAttribute("aria-describedby", "stageKeys");
  stageEl.prepend(canvas);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  // lit so a filament facing up renders close to its swatch: under the shared rig, Matte Scarlet Red's top reads #EE4646
  // against #DE4343 (#E83D3D under the key and the room alone)
  scene.environmentIntensity = RIG.room;
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.radius = 14;
  key.shadow.blurSamples = 20;
  key.shadow.bias = -0.0005;
  scene.add(key, key.target, fillLight, fillLight.target, rimLight, rimLight.target);
  catcher = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
    new THREE.ShadowMaterial({ color: 0x2a1708, opacity: 0.45, transparent: true, depthWrite: false, toneMapped: false }));
  catcher.rotation.x = -Math.PI / 2;
  catcher.receiveShadow = true;
  catcher.renderOrder = -1;
  // right under the object, the room's light shut out where it touches the table (the renders' ambient occlusion): a
  // soft disc under a piece, a soft-edged slab under the board, in the same shade
  blobTex = blob();
  slabTex = slab();
  contact = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blobTex, color: 0x2a1708, transparent: true,
    opacity: 0, depthWrite: false, toneMapped: false }));
  contact.rotation.x = -Math.PI / 2;
  contact.renderOrder = -1;
  scene.add(catcher, contact);
  controls = new OrbitControls(camera, canvas);
  controls.enableDamping = !reduced;
  controls.enablePan = false;
  controls.maxPolarAngle = Math.PI / 2 - 0.1;  // never under the table: Turn it over shows the undersides
  // OrbitControls claims every touch (touch-action: none), which traps a phone's scroll on the view: vertical swipes
  // scroll the page, sideways drags and pinches turn and zoom
  canvas.style.touchAction = "pan-y";
}
let dirty = true, moved = false, live = false;
controls?.addEventListener("start", () => { moved = true; orbitGoal = null; });
// a soft round shade: full at the middle, gone at the edge (eased, so no ring shows)
function blob() {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const x = c.getContext("2d"), d = x.createImageData(128, 128);
  for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) {
    const r = Math.hypot(i - 63.5, j - 63.5) / 64, a = r >= 1 ? 0 : Math.pow(1 - r * r, 2.2);
    d.data.set([255, 255, 255, Math.round(255 * a)], 4 * (j * 128 + i));
  }
  x.putImageData(d, 0, 0);
  const tx = new THREE.CanvasTexture(c);
  tx.colorSpace = THREE.SRGBColorSpace;
  return tx;
}
// a soft-edged slab: full over the middle, easing to nothing over its last tenth on every side (the board's footprint)
function slab() {
  const n = 128, c = document.createElement("canvas"); c.width = c.height = n;
  const x = c.getContext("2d"), d = x.createImageData(n, n), ease = v => v <= 0 ? 0 : v >= 1 ? 1 : v * v * (3 - 2 * v);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const u = Math.min(i + 0.5, n - i - 0.5) / n / SLAB_EDGE, v = Math.min(j + 0.5, n - j - 0.5) / n / SLAB_EDGE;
    d.data.set([255, 255, 255, Math.round(255 * ease(u) * ease(v))], 4 * (j * n + i));
  }
  x.putImageData(d, 0, 0);
  const tx = new THREE.CanvasTexture(c);
  tx.colorSpace = THREE.SRGBColorSpace;
  return tx;
}
// the page's shade, read off the page (a custom property resolves only where it's used), for the mode and the design
let shadeA = 1;
function shade() {
  if (!catcher) return;
  const c = getComputedStyle(shadeProbe).color, srgb = c.startsWith("color("), m = c.match(/[\d.]+/g);
  if (!m || m.length < 3) return;
  const k = srgb ? 1 : 1 / 255, n = m.map(Number);
  for (const mat of [catcher.material, contact.material]) mat.color.setRGB(n[0] * k, n[1] * k, n[2] * k, THREE.SRGBColorSpace);
  shadeA = n.length > 3 ? Math.min(1, n[3]) : 1;
  catcher.material.opacity = shadeA * 0.8;
  dirty = true;
}
matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => requestAnimationFrame(shade));
new MutationObserver(() => requestAnimationFrame(shade)).observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme", "data-mode"] });

// where the table is: the shown model's lowest point, as wide as its shadow can fall (refreshed as it turns or folds)
const floorBox = new THREE.Box3(), floorSize = new THREE.Vector3();
let floorY = 0, reach = 0.05, settle = true;
const meshBox = new THREE.Box3(), footBox = new THREE.Box3();
function ground() {
  if (!catcher || !framed) return;
  const holder = { piece: pieceHolder, board: boardHolder, set: setHolder }[framed];
  holder.updateMatrixWorld(true);
  floorBox.setFromObject(holder);
  if (floorBox.isEmpty()) return;
  floorBox.getSize(floorSize);
  floorY = floorBox.min.y;
  reach = Math.max(floorSize.x, floorSize.z);
  catcher.position.y = floorY;
  catcher.scale.set(reach * 3, reach * 3, 1);
  contact.position.y = floorY + reach * 0.002;
  if (framed === "piece") {
    // a piece standing on its underside or its top: the disc under it
    const foot = reach * 0.62;
    contact.material.map = blobTex;
    contact.position.x = contact.position.z = 0;
    contact.scale.set(foot * 1.5, foot * 1.5, 1);
    contact.material.opacity = Math.abs(pieceHolder.rotation.x % Math.PI) < 0.02 || Math.abs(Math.abs(pieceHolder.rotation.x) - Math.PI) < 0.02 ? shadeA * 0.7 : 0;
  } else {
    // the board: what of it lies on the table (all of it open, half of it as it folds), a little wider than that
    footBox.makeEmpty();
    const tol = Math.max(0.002, floorSize.y * 0.15);
    holder.traverse(o => { if (o.isMesh && o.visible) { meshBox.setFromObject(o); if (meshBox.min.y < floorY + tol) footBox.union(meshBox); } });
    if (footBox.isEmpty()) footBox.copy(floorBox);
    const w = footBox.max.x - footBox.min.x, l = footBox.max.z - footBox.min.z, grow = 1 / (1 - 2 * SLAB_EDGE) * 0.96;
    contact.material.map = slabTex;
    contact.position.x = (footBox.min.x + footBox.max.x) / 2;
    contact.position.z = (footBox.min.z + footBox.max.z) / 2;
    contact.scale.set(w * grow, l * grow, 1);
    contact.material.opacity = shadeA * 0.55;
  }
  contact.material.needsUpdate = true;
  const c = key.shadow.camera;
  c.left = c.bottom = -reach * 1.1;
  c.right = c.top = reach * 1.1;
  c.near = reach * 0.2;
  c.far = reach * 8;
  c.updateProjectionMatrix();
}
// the key keeps its place against the camera: its bearing from the camera's, at its height, aimed at the table's middle
const kx = new THREE.Vector3();
function aimKey() {
  if (!controls) return;
  const tg = controls.target, o = kx.copy(camera.position).sub(tg);
  const az = Math.atan2(o.x, o.z) + RIG.key[0], el = RIG.key[1], d = reach * 4;
  key.position.set(tg.x + d * Math.cos(el) * Math.sin(az), floorY + d * Math.sin(el), tg.z + d * Math.cos(el) * Math.cos(az));
  key.target.position.set(tg.x, floorY, tg.z);
  // the fill from the camera's right, low; the rim from behind on the right, a little above the object
  const base = Math.atan2(o.x, o.z);
  for (const [l, [a, e]] of [[fillLight, RIG.fill], [rimLight, RIG.rim]]) {
    l.position.set(tg.x + d * Math.cos(e) * Math.sin(base + a), tg.y + d * Math.sin(e), tg.z + d * Math.cos(e) * Math.cos(base + a));
    l.target.position.copy(tg);
  }
}

const fit = () => {
  if (!renderer) return;
  const w = stageEl.clientWidth, h = stageEl.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  if (framed) reframe(moved);  // a turned phone, a resized window or the docked strip: fit the model again, keeping its angle if turned
  dirty = true;
};
new ResizeObserver(fit).observe(stageEl);

// Look at obj along `back` (from the target toward the camera), as close as fits its box at this aspect: each corner
// of the box sets a least distance, through whichever of the frustum's sides it would cross first. The strip along the
// stage's foot (the hint and the turning buttons) is left clear: the model fits in the area above it.
const FOOT = 54;
function fitFor(obj, back, pad = 1.06) {
  const box = new THREE.Box3().setFromObject(obj);
  const c = box.getCenter(new THREE.Vector3());
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), back).normalize();
  if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
  const up = new THREE.Vector3().crossVectors(back, right);
  const docked = studioEl.classList.contains("docked");
  const foot = docked ? 0.2 : Math.min(0.3, FOOT / Math.max(1, stageEl.clientHeight));
  const t0 = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2), tv = t0 * (1 - foot), th = t0 * camera.aspect;
  let dist = 0;
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    const p = new THREE.Vector3(x, y, z).sub(c);
    const along = p.dot(back);
    dist = Math.max(dist, along + Math.abs(p.dot(right)) * pad / th, along + Math.abs(p.dot(up)) * pad / tv);
  }
  c.addScaledVector(up, -t0 * foot * dist);
  return { target: c, dist, size: box.getSize(new THREE.Vector3()).length() };
}
function limits(dist, size) {
  camera.near = size / 100;
  camera.far = size * 20;
  camera.updateProjectionMatrix();
  controls.minDistance = dist * 0.35;
  controls.maxDistance = dist * 2.2;
}
function frame(obj, back, pad) {
  const { target, dist, size } = fitFor(obj, back, pad);
  controls.target.copy(target);
  camera.position.copy(target).addScaledVector(back, dist);
  limits(dist, size);
  controls.update();
  dirty = true;
}
// the camera for each kind of model: a piece seen from above its rim, the board and the set from higher; a piece has
// room round it, as an object on a table
const ELEV = { piece: 0.62, board: 0.85, set: 0.92 };
const PAD = { piece: 1.5, board: 1.04, set: 1.04 };
const holderOf = kind => ({ piece: pieceHolder, board: boardHolder, set: setHolder }[kind]);
function reframe(keepAngle = false) {
  if (!controls) return;
  const kind = framed, turns = [pieceHolder.rotation.x, boardHolder.rotation.z];
  pieceHolder.rotation.x = 0;  // framed as if upright, so turning over keeps the camera
  boardHolder.rotation.z = 0;
  const back = keepAngle ? camera.position.clone().sub(controls.target).normalize() : new THREE.Vector3(0, Math.sin(ELEV[kind]), Math.cos(ELEV[kind]));
  frame(holderOf(kind), back, PAD[kind]);
  [pieceHolder.rotation.x, boardHolder.rotation.z] = turns;
  ground();
}

// turning without a drag (WCAG 2.5.7): the buttons and the arrow keys move the camera round the set a step at a time,
// fitting it to the frame again at each angle so nothing turns out of view
const STEP = THREE.MathUtils.degToRad(15), TILT = THREE.MathUtils.degToRad(10);
const sph = new THREE.Spherical();
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));  // an angle as the shortest way round
let orbitGoal = null;
function orbit(dTheta, dPhi) {
  if (!live) return;
  sph.setFromVector3(camera.position.clone().sub(controls.target));
  const base = orbitGoal || { theta: sph.theta, phi: sph.phi };
  const theta = base.theta + dTheta, phi = Math.min(controls.maxPolarAngle, Math.max(0.12, base.phi + dPhi));
  const back = new THREE.Vector3().setFromSpherical(new THREE.Spherical(1, phi, theta));
  const { target, dist, size } = fitFor(holderOf(framed), back, PAD[framed]);
  limits(dist, size);
  orbitGoal = { theta, phi, dist, target };
  moved = true;
  if (reduced) stepOrbit(1);
  dirty = true;
}
function stepOrbit(k) {
  if (!orbitGoal) return;
  const g = orbitGoal;
  sph.setFromVector3(camera.position.clone().sub(controls.target));
  const dt = wrap(g.theta - sph.theta), dp = g.phi - sph.phi, dr = g.dist - sph.radius, dc = controls.target.distanceTo(g.target);
  if (k >= 1 || (Math.abs(dt) < 1e-3 && Math.abs(dp) < 1e-3 && Math.abs(dr) < g.dist * 1e-3 && dc < g.dist * 1e-3)) {
    sph.set(g.dist, g.phi, g.theta);
    controls.target.copy(g.target);
    orbitGoal = null;
  } else {
    sph.set(sph.radius + dr * k, sph.phi + dp * k, sph.theta + dt * k);
    controls.target.lerp(g.target, k);
  }
  camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(sph));
  camera.lookAt(controls.target);
  dirty = true;
}
function zoom(f) {
  if (!live) return;
  orbitGoal = null;
  const o = camera.position.clone().sub(controls.target);
  const d = Math.min(controls.maxDistance, Math.max(controls.minDistance, o.length() * f));
  camera.position.copy(controls.target).add(o.setLength(d));
  moved = true;
  dirty = true;
}
$("turnLeft").addEventListener("click", () => orbit(STEP * 2, 0));
$("turnRight").addEventListener("click", () => orbit(-STEP * 2, 0));
canvas?.addEventListener("keydown", e => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const act = { ArrowLeft: () => orbit(STEP, 0), ArrowRight: () => orbit(-STEP, 0), ArrowUp: () => orbit(0, -TILT), ArrowDown: () => orbit(0, TILT),
    Home: () => { orbitGoal = null; moved = false; reframe(); }, "+": () => zoom(0.88), "=": () => zoom(0.88), "-": () => zoom(1.14),
    PageUp: () => zoom(0.88), PageDown: () => zoom(1.14) }[e.key];
  if (!act) return;
  e.preventDefault();
  act();
});

const draco = new DRACOLoader().setDecoderPath("https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/");
const loader = new GLTFLoader().setDRACOLoader(draco);
const sources = new Map(), progress = new Map();
const source = name => {
  if (!sources.has(name)) {
    progress.set(name, 0);
    sources.set(name, new Promise((ok, fail) => loader.load(`${ROOT}models/${name}.glb`, g => { progress.set(name, 1); tellLoad(); ok(g.scene); },
      e => { if (e.lengthComputable && e.total) { progress.set(name, Math.min(0.99, e.loaded / e.total)); tellLoad(); } }, fail)));
  }
  return sources.get(name);
};

// nine materials, one per filament slot; a mesh wears its slot's, or the one around it when its feature is left off
const mats = {};
for (const g of GROUPS) for (const s of [1, 2, 3]) mats[g + s] = new THREE.MeshStandardMaterial({ color: 0x8a8a8a, roughness: 0.5 });
function paint() {
  const root = document.documentElement.style;
  for (const g of GROUPS) design.colours[g].forEach((c, i) => {
    const m = mats[g + (i + 1)], e = byCode.get(c), [rough, metal] = FINISH[e?.line] || FINISH["PLA Basic"];
    m.color.set(shown(c));
    m.roughness = rough;
    m.metalness = metal;
    // the page's own drawings of the set (the poster, the parts, the pieces) wear the design being made
    root.setProperty(`--sd-${g}-${i + 1}`, shown(c));
  });
  posterEl.querySelectorAll("[data-feature]").forEach(u => u.classList.toggle("off", design.off.has(u.dataset.feature)));
  posterWords();
  dirty = true;
}
const roles = new Map();
function role(name) {  // { group, slot, feature } of a mesh, from its name (render/export_glb.py names each after its STL)
  if (!roles.has(name)) {
    const group = name.startsWith("board-") ? "board" : name.split("-")[0];
    const model = group === "board" ? "board" : "piece";
    const tmpl = model === "piece" ? name.replace(/^(red|black)-[a-z]+-/, "{side}-{kind}-") : name;
    let slot = null;
    for (const [s, list] of Object.entries(studio.slots[model])) if (list.includes(tmpl)) slot = +s;
    // a board.glb from before the face's text was split by feature: its one text mesh keeps the lines' color
    if (slot === null && /^board-text-[AB]$/.test(name)) slot = 3;
    roles.set(name, { group, slot, feature: studio.features.find(f => f.meshes.includes(tmpl)) || null });
  }
  return roles.get(name);
}
function dress(root) {
  root.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true;
    const r = role(o.name);
    if (!GROUPS.includes(r.group) || !r.slot) return;
    o.material = mats[r.group + (r.feature && design.off.has(r.feature.id) ? r.feature.off : r.slot)];
  });
  retop(root);
  rescript(root);
  dirty = true;
}

// --- the script of the board's words: the river, the palace and the talk of the script chosen (js/script3d.js, which
// Play's 3D board and the set standing on the other pages share), the field around them with them; mixed, the released
// board's, fetches nothing
function rescript(root) {
  if (!studio || !design) return;
  const s = scriptNow();
  S3.prepare(s, studio).then(apply => {
    if (scriptNow() !== s) return;
    if (apply(root)) dirty = true;
    // what the stage's board wears now, for the checks (src/design_check.py): its script, and how many of its parts
    if (board) {
      let n = 0;
      board.traverse(o => { if (o.isMesh && /^board-(field|river|palace|talk)-[AB]$/.test(o.name) && S3.scriptOfMesh(o) === (s === "mixed" ? null : s)) n++; });
      Object.assign(stageEl.dataset, { script: s, scripted: n });
    }
  }).catch(() => {});
}

// --- the characters on the tops: the set chosen (js/tops.js), its forms fetched only once a piece shown needs one -----
// (js/tops3d.js, which Play's 3D board and the set standing on the other pages share): every top under a root in the
// chosen set, a piece whose top the set changes taking its form's glyph and disc, the rest their own; once the forms the
// root needs are in, all of them at once
function retop(root) {
  if (!studio || !design) return;
  const set = topsSet();
  T3.prepare(set, studio, root).then(apply => { if (topsSet() === set && apply(root)) dirty = true; }).catch(() => {});
}

// what's on the stage: one piece (turned over about x), the board (turned over about its long axis, half A folding
// on the hinge), or the full set (the board open, all 32 pieces on their points)
const pieceHolder = new THREE.Group(), boardHolder = new THREE.Group(), setHolder = new THREE.Group();
scene.add(pieceHolder, boardHolder, setHolder);
const pieceObjs = new Map();
let board = null, halfA = null, setBuilt = null;
let pieceTurn = false, boardTurn = false, fold = 0, framed = null;
const loadingEl = $("loading");
let waitingFor = [];
// what's loading, honestly: its name and how much of it has come
function tellLoad() {
  if (loadingEl.hidden || loadingEl.classList.contains("failed") || !waitingFor.length) return;
  const f = waitingFor.reduce((a, n) => a + (progress.get(n) || 0), 0) / waitingFor.length;
  const what = waitingFor.length > 1 ? "Loading the full set" : waitingFor[0] === "board" ? "Loading the board" : "Loading the piece";
  loadingEl.innerHTML = `<span>${esc(f > 0 ? fill(t(what + ": {p}%"), { p: Math.round(f * 100) }) : t(what))}</span>`;
}
function busy(on, names = []) {
  waitingFor = names;
  if (on) {
    loadingEl.className = "loading";
    loadingEl.hidden = false;
    tellLoad();
  } else loadingEl.hidden = true;
  stageEl.classList.toggle("is-in", !on && live);
}
// On a slow line (js/line.js) the model waits until the reader asks for it: the printed face stands for it, in their
// colors, and the colors work on it straight away (2026-12-03: 2.4 MB of models came first on a slow phone line, and its
// main thread was half a second busy with them)
let askedFor = !slow();
function offer() {
  waitingFor = [];
  loadingEl.hidden = false;
  loadingEl.className = "loading ask";
  if (!loadingEl.querySelector("button")) {
    loadingEl.innerHTML = `<button type="button" class="btn dark">${esc(t("Load the model"))}</button>`;
    loadingEl.querySelector("button").addEventListener("click", () => { askedFor = true; show(view, { quiet: true }); }, { once: true });
  }
  stageEl.classList.remove("is-in");
  controlsLive(false);
}
function failed() {
  waitingFor = [];
  loadingEl.hidden = false;
  loadingEl.className = "loading failed";
  loadingEl.innerHTML = `<span>${esc(t("The 3D model didn't load. Try reloading the page."))}</span>`;
  stageEl.classList.remove("is-in");
  controlsLive(false);
}
// the turning controls work only on a model that has come; until then they say so by being off
function controlsLive(on) {
  live = on;
  for (const b of [$("turnLeft"), $("turnRight"), turnBtn]) b.disabled = !on;
  range.disabled = !on;
}
async function getBoard() {
  if (!board) {
    board = await source("board");
    halfA = board.getObjectByName("halfA");
  }
  return board;
}
async function getPiece(name) {
  if (!pieceObjs.has(name)) pieceObjs.set(name, (await source(name)).clone(true));
  return pieceObjs.get(name);
}
// the starting position, as render/animate.py lays it out (mm): red's back rank on half A, black's turned round
const BACK = ["chariot", "horse", "elephant", "advisor", "general", "advisor", "elephant", "horse", "chariot"];
const FILES = [-4, -3, -2, -1, 0, 1, 2, 3, 4].map(i => 23 * i);
const SPOTS = [...FILES.map((x, i) => [x, 103.5, BACK[i]]), [-69, 57.5, "canon"], [69, 57.5, "canon"],
  ...FILES.filter((_, i) => i % 2 === 0).map(x => [x, 34.5, "soldier"])];
async function buildSet() {
  const b = await getBoard();
  const srcs = await Promise.all(PIECES.map(source));
  const group = new THREE.Group();
  for (const side of SIDES) {
    for (const [x, y, kind] of SPOTS) {
      const p = srcs[PIECES.indexOf(`${side}-${kind}`)].clone(true);
      p.position.set(x / 1000, 0.0125, (side === "red" ? y : -y) / 1000);  // center 4.5 mm above the 8 mm face
      p.rotation.y = side === "red" ? 0 : Math.PI;
      group.add(p);
    }
  }
  return { b, group };
}

let seq = 0;
async function show(v, { quiet = false } = {}) {
  view = v;
  const my = ++seq;
  const kind = PIECES.includes(v) ? "piece" : v;
  if (kind === "piece") { lastSide = v.split("-")[0]; lastOf[lastSide] = v; }
  marks();
  tools();
  label();
  drawPoster();
  if (!quiet) save();
  if (!renderer) { failed(); return; }
  if (!askedFor) { offer(); return; }
  const names = kind === "piece" ? [v] : kind === "board" ? ["board"] : ["board", ...PIECES];
  const have = names.every(n => progress.get(n) === 1);
  const slow = setTimeout(() => { if (my === seq) { stageEl.classList.remove("is-in"); busy(true, names); } }, have ? 120 : 0);
  try {
    if (kind === "piece") {
      const obj = await getPiece(v);
      if (my !== seq) return;
      pieceHolder.clear();
      pieceHolder.add(obj);
    } else if (kind === "board") {
      const b = await getBoard();
      if (my !== seq) return;
      boardHolder.add(b);  // (back from the full set, if it was there)
      if (halfA) halfA.rotation.x = THREE.MathUtils.degToRad(fold);
    } else {
      if (!setBuilt) setBuilt = buildSet();
      const { b, group } = await setBuilt;
      if (my !== seq) return;
      if (halfA) halfA.rotation.x = 0;
      setHolder.clear();
      setHolder.add(b, group);
    }
  } catch (e) {
    clearTimeout(slow);
    if (my === seq) failed();
    return;
  }
  clearTimeout(slow);
  pieceHolder.visible = kind === "piece";
  boardHolder.visible = kind === "board";
  setHolder.visible = kind === "set";
  dress(scene);
  controlsLive(true);
  busy(false);
  if (framed !== kind) {  // a new kind of model gets a fresh camera; switching pieces keeps the reader's angle
    framed = kind;
    moved = false;
    orbitGoal = null;
    reframe();
  }
  ground();
  canvas.setAttribute("aria-label", stageLabel());
  dirty = true;
}

// until the model comes (and if it never does): the printed face, from the sheet every 2D board on the site draws
// (try-moves.js grid()), in the design's colors, or the piece as printed; the colors work on it straight away
const BODY = { x: 112.5, y: 123 };  // the open board's half-extents, mm (try-moves.js BODY)
const VIEW = { x: 460 - BODY.x * MM, y: 568 - BODY.y * MM, w: 2 * BODY.x * MM, h: 2 * BODY.y * MM };
const miniBoard = () => `<svg class="mini" viewBox="0 0 56 56" aria-hidden="true"><rect class="body o" x="1" y="1" width="54" height="54" rx="7"/>` +
  `<rect class="face" x="7.5" y="7.5" width="41" height="41" rx="2"/><path class="ln" stroke-width="1.7" d="M7.5 21.2h41M7.5 34.8h41M21.2 7.5v41M34.8 7.5v41"/></svg>`;
// the board's poster is the page's own (studio.html, so it shows from the first paint); a piece's is drawn here
const posterBoard = posterEl.innerHTML;
let posterKind = "board";
function drawPoster() {
  const kind = PIECES.includes(view) ? view : "board", key = kind === "board" ? kind : `${kind} ${topsSet()}`;
  if (key === posterKind) return;
  posterKind = key;
  if (kind !== "board") {
    const [side, k] = kind.split("-");
    posterEl.innerHTML = icon({ side, kind: k, tops: topsSet() });
    return;
  }
  posterEl.innerHTML = posterBoard;
  if (design) posterEl.querySelectorAll("[data-feature]").forEach(u => u.classList.toggle("off", design.off.has(u.dataset.feature)));
  posterWords();
}
// the poster's words in the script chosen: the script's own sheet (data/board-face-<id>.svg, its hash in studio.json),
// the released face's for mixed, as every 2D board takes them (try-moves.js faceHref())
const WORDS = ["river", "palace", "talk"];
function posterWords() {
  const s = scriptNow(), v = studio && studio.scripts && studio.scripts.sheets && studio.scripts.sheets[s];
  posterEl.querySelectorAll("use").forEach(u => {
    const part = u.getAttribute("class").split(" ")[0];
    if (!WORDS.includes(part)) return;
    const href = s === "mixed" ? `${ROOT}data/board-face.svg#${part}` : `${ROOT}data/board-face-${s}.svg${v ? "?v=" + v : ""}#${part}`;
    if (u.getAttribute("href") !== href) u.setAttribute("href", href);
  });
}

// --- the controls under the stage ---------------------------------------------------------------------------------
const nowEl = $("now"), foldEl = $("fold"), turnBtn = $("turnBtn"), range = $("foldRange"), out = $("foldOut");
function tools() {
  const kind = PIECES.includes(view) ? "piece" : view;
  foldEl.hidden = kind !== "board";
  nowEl.hidden = kind === "board";
  turnBtn.hidden = kind === "set";
  const turned = kind === "board" ? boardTurn : pieceTurn;
  turnBtn.querySelector(".t").textContent = t(turned ? "Turn it back" : "Turn it over");
  turnBtn.setAttribute("aria-pressed", String(turned));
}
function setFold(deg) {
  fold = deg;
  if (halfA && view === "board") halfA.rotation.x = THREE.MathUtils.degToRad(deg);
  range.value = String(Math.round(deg));
  out.textContent = `${Math.round(deg)}°`;
  settle = true;
  dirty = true;
}
let foldGoal = null;  // where the fold is easing to when the page opens the board to show something
range.addEventListener("input", () => { foldGoal = null; setFold(+range.value); });
function turn(on) {
  if (PIECES.includes(view)) pieceTurn = on;
  else if (view === "board") boardTurn = on;
  tools();
  canvas?.setAttribute("aria-label", stageLabel());
  settle = true;
  dirty = true;
}
turnBtn.addEventListener("click", () => turn(!(view === "board" ? boardTurn : pieceTurn)));

const pieceName = (side, p) => LANG === "en" ? `${side === "black" ? "Black" : "Red"} ${p.en.toLowerCase()}`
  : `${t(side === "black" ? "Black" : "Red")}${LANG === "zh-Hans" ? p[side].simp : p[side].trad}`;
const pieceOf = name => { const [side, kind] = name.split("-"); return [side, setData && setData.pieces.find(x => x.id === IDS[kind])]; };
// what a piece's top carries: the set's own words for the oldest set (data/set.json), else its script and character
const SCRIPT = { oracle: t("oracle-bone"), bronze: t("bronze"), seal: t("seal"), modern: t("regular-script") };
function topOf(side, p, set = topsSet()) {
  if (set === TS.DEFAULT || !studio) return zh(p[side], "top");
  const [char, script] = studio.tops.sets[set][`${side}-${p.id === "cannon" ? "canon" : p.id}`];
  return SCRIPT[script] + SP + char;
}
const line2 = (side, p, set) => `${esc(pieceName(side, p))}<br>${esc(t("Top:"))}${SP}${esc(topOf(side, p, set))}`;
let ghostHTML = "";
function label() {  // the piece's name as a reading stack, as on the landing page; the board and set by name
  if (view === "set") { nowEl.innerHTML = `<span class="what solo">${esc(t("The full set, ready to play"))}</span>`; return; }
  if (view === "board") { nowEl.textContent = ""; return; }
  const [side, p] = pieceOf(view);
  if (!p) { nowEl.textContent = ""; return; }
  // every piece's lines, in the oldest set and the one chosen, hold the box at its widest, so it never jumps or wraps
  if (!ghostHTML) {
    ghostHTML = [...new Set([TS.DEFAULT, topsSet()])].flatMap(set => setData.pieces.flatMap(q => SIDES.map(s =>
      `<span class="ghost">${line2(s, q, set)}</span>`))).join("");
  }
  const d = p[side];
  const rd = JP_FIRST ? `${esc(d.jyutping)}, ${esc(d.pinyin)}` : `${esc(d.pinyin)}, ${esc(d.jyutping)}`;
  nowEl.innerHTML = `<span class="sr">${esc(d.trad)}, ${rd}. ${esc(pieceName(side, p))}.</span>` +
    `<span class="say" lang="zh-Hant" aria-hidden="true"><span class="c"><span class="py">${esc(d.pinyin)}</span><b>${esc(d.trad)}</b>` +
    `<span class="jp">${esc(d.jyutping)}</span></span></span><span class="what" aria-hidden="true"><span>${line2(side, p)}</span>${ghostHTML}</span>`;
}
function stageLabel() {
  if (view === "set") return t("The full set, ready to play");
  if (view === "board") return t(boardTurn ? "The board, turned over to show the trays" : "The board");
  const [side, p] = pieceOf(view);
  return p ? `${pieceName(side, p)}${pieceTurn ? (LANG === "en" ? ", " : "，") + t("underside up") : ""}` : "";
}

// --- one tab stop per choice: arrows move along it and choose, as in any radio group --------------------------
// Left and right step through the options in order; up and down go to the nearest option in the row above or below,
// wherever the layout has wrapped them; Home and End to the ends.
function radios(group, items, pick) {
  group.addEventListener("keydown", e => {
    const list = items(), i = list.indexOf(document.activeElement);
    if (i < 0 || e.altKey || e.ctrlKey || e.metaKey) return;
    let j = null;
    if (e.key === "ArrowRight") j = Math.min(list.length - 1, i + 1);
    else if (e.key === "ArrowLeft") j = Math.max(0, i - 1);
    else if (e.key === "Home") j = 0;
    else if (e.key === "End") j = list.length - 1;
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const r = list.map(el => el.getBoundingClientRect()), c = r[i], cx = c.left + c.width / 2, down = e.key === "ArrowDown";
      let best = null;
      r.forEach((b, k) => {
        const dy = down ? b.top - c.bottom : c.top - b.bottom;
        if (k === i || dy < -c.height / 2) return;
        const score = Math.max(0, dy) * 1000 + Math.abs(b.left + b.width / 2 - cx);
        if (!best || score < best[0]) best = [score, k];
      });
      if (best) j = best[1];
    } else return;
    e.preventDefault();
    if (j === null || j === i) return;
    pick(list[j]);
    list[j].focus({ preventScroll: false });
  });
}
function rove(list, on) {  // the checked one is the tab stop (or the first, when none is)
  const any = list.some(on);
  list.forEach((el, i) => { el.tabIndex = on(el) || (!any && i === 0) ? 0 : -1; });
}

// --- what to look at: the board, the full set, or a piece by its top ------------------------------------------------
const picker = $("picker"), viewsEl = $("views");
for (const side of SIDES) {
  const s = document.createElement("span");
  s.className = "side-label";
  s.textContent = t(side === "black" ? "Black" : "Red");
  s.setAttribute("aria-hidden", "true");
  picker.appendChild(s);
  for (const kind of KINDS) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "pm";
    b.dataset.view = `${side}-${kind}`;
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", "false");
    picker.appendChild(b);
  }
}
// each piece by its top, in the set chosen for the tops
function drawPicker() {
  picker.querySelectorAll("button[data-view]").forEach(b => {
    const [side, kind] = b.dataset.view.split("-");
    if (b.dataset.tops !== topsSet()) { b.innerHTML = icon({ side, kind, tops: topsSet() }); b.dataset.tops = topsSet(); }
  });
}
drawPicker();
document.querySelectorAll("[data-view]").forEach(b => b.addEventListener("click", () => { if (view !== b.dataset.view) show(b.dataset.view); }));
const pickerItems = () => [...picker.querySelectorAll("button")], viewItems = () => [...viewsEl.querySelectorAll("button")];
radios(picker, pickerItems, b => { if (view !== b.dataset.view) show(b.dataset.view); });
radios(viewsEl, viewItems, b => { if (view !== b.dataset.view) show(b.dataset.view); });
function marks() {
  document.querySelectorAll("[data-view]").forEach(b => b.setAttribute("aria-checked", String(b.dataset.view === view)));
  const on = b => b.getAttribute("aria-checked") === "true";
  rove(pickerItems(), on);
  rove(viewItems(), on);
}

// --- themes: one picture choice, the chosen one in position marks -------------------------------------------------
const themesEl = $("themes");
function themeSVG(th) {
  const [b1, b2, b3] = th.board.map(hexOf), [r1, r2, r3] = th.red.map(hexOf), [k1, k2, k3] = th.black.map(hexOf);
  const piece = (x, y, c1, c2, c3, ch) => `<circle cx="${x}" cy="${y}" r="15.5" fill="${c1}" class="o"/><circle cx="${x}" cy="${y}" r="11.5" fill="${c2}"/>` +
    `<text x="${x}" y="${y + 0.5}" fill="${c3}">${ch}</text>`;
  return `<svg viewBox="0 0 92 58" aria-hidden="true"><rect x="1" y="2" width="54" height="54" rx="7" fill="${b1}" class="o"/>` +
    `<rect x="7.5" y="8.5" width="41" height="41" rx="2" fill="${b2}"/><path d="M7.5 22.2h41M7.5 35.8h41M21.2 8.5v41M34.8 8.5v41" stroke="${b3}" stroke-width="1.7"/>` +
    piece(64, 21, r1, r2, r3, "兵") + piece(74, 39, k1, k2, k3, "卒") + "</svg>";
}
const themeItems = () => [...themesEl.querySelectorAll(".theme")];
function buildThemes() {
  themesEl.innerHTML = studio.themes.map(th => `<button type="button" class="theme pm" role="radio" data-theme="${esc(th.id)}" aria-checked="false">` +
    `${themeSVG(th)}<span class="tn">${esc(themeName(th))}</span></button>`).join("");
  // a theme is another whole design: the one you were on (one of yours, or Custom) is left as it was (js/mydesigns.js)
  // (with unsaved changes to one of yours, the page asks first: Save, Discard or Cancel)
  const pick = b => {
    if (D.themeOf(design, studio) === b.dataset.theme) return;
    Mine.guard(() => {
      Mine.leaving();
      design.colours = themed(b.dataset.theme);
      changed();
    });
  };
  themeItems().forEach(b => b.addEventListener("click", () => pick(b)));
  radios(themesEl, themeItems, pick);
}

// --- the nine parts: choose one, then its filament ----------------------------------------------------------------
const slotsEl = $("slots"), swatchesEl = $("swatches"), captionEl = $("caption"), forEl = $("paletteFor");
const anyEl = $("anyColour"), warnEl = $("nozzleWarn"), hintEl = $("slotHint"), rackSpool = $("rackSpool");
const slotItems = () => [...slotsEl.querySelectorAll(".slot")];
const slotBtn = (g, s) => slotsEl.querySelector(`.slot[data-group="${g}"][data-slot="${s}"]`);
const groupName = g => slotsEl.querySelector(`.prow[data-row="${g}"] .pname`).textContent;
const partName = (g, s) => slotBtn(g, s).querySelector(".pt").textContent;
const slotHint = (g, s) => document.querySelector(`.slothints [data-for="${g === "board" ? "board" : "piece"}-${s}"]`)?.textContent || "";
const describe = c => {
  const e = byCode.get(c);
  return e ? `${colourName(e)}${DOT}${e.line}` : `${t("Custom")}${DOT}${hexOf(c)}`;
};
// a spool of filament, seen from the side: the filament wound between its two flanges (--c)
const SPOOL = '<svg viewBox="0 0 40 40" aria-hidden="true"><rect class="fil" x="9" y="8" width="22" height="24" rx="1.5"/>' +
  '<path class="wd" d="M9 13.5h22M9 18.5h22M9 23.5h22M9 28.5h22"/><rect class="fl" x="4.5" y="3" width="5.5" height="34" rx="2"/>' +
  '<rect class="fl" x="30" y="3" width="5.5" height="34" rx="2"/></svg>';
const spool = (el, c) => { if (!el.firstChild) el.innerHTML = SPOOL; el.style.setProperty("--c", c); };
slotItems().forEach(b => {
  b.classList.add("pm");
  b.addEventListener("click", () => pickSlot(b));
});
radios(slotsEl, slotItems, b => pickSlot(b, true));
function pickSlot(b, byKey = false) {
  const g = b.dataset.group, s = +b.dataset.slot;
  const y0 = b.getBoundingClientRect().top;
  select(g, s);
  bringIntoView(g, s);
  if (byKey) return;
  // keep the tapped part under the finger, whatever moved above it
  const dy = b.getBoundingClientRect().top - y0;
  if (Math.abs(dy) > 1) window.scrollBy({ top: dy, behavior: "instant" });
}
function select(g, s) {
  active = { group: g, slot: s };
  follow();
  slots();
  palette();
}
function slots() {
  slotItems().forEach(b => {
    const g = b.dataset.group, s = +b.dataset.slot, c = design.colours[g][s - 1], e = byCode.get(c);
    spool(b.querySelector(".spool"), shown(c));
    const warn = g !== "board" && e && noFine(e.line);
    b.querySelector(".name").innerHTML = esc(e ? colourName(e) : `${t("Custom")} ${hexOf(c)}`) + (e ? `<br>${esc(short(e.line))}` : "") +
      (warn ? ` <span class="nw">${esc(t("no 0.2 mm profile"))}</span>` : "");
    b.setAttribute("aria-label", `${groupName(g)}${DOT}${partName(g, s)}: ${describe(c)}`);
    b.setAttribute("aria-checked", String(g === active.group && s === active.slot));
  });
  rove(slotItems(), b => b.getAttribute("aria-checked") === "true");
  const match = studio.themes.find(th => GROUPS.every(g => th[g].every((c, i) => c === design.colours[g][i])));
  themeItems().forEach(b => b.setAttribute("aria-checked", String(!!match && b.dataset.theme === match.id)));
  rove(themeItems(), b => b.getAttribute("aria-checked") === "true");
  // the objects beside the parts, in the design
  partFigs();
}

// the rack: Bambu's catalog a line at a time (the line's tab, what its plastic is like, its colors), opened at the
// chosen part's own line; every shelf is built once, and only the one on show is in the way of a hand or a key
const linesEl = $("lines");
let browsing = "PLA Basic";
function follow() {  // the line of the chosen part's color, where it has one (a custom color keeps the line on show)
  const e = byCode.get(design.colours[active.group][active.slot - 1]);
  if (e) browsing = e.line;
}
function buildRack() {
  linesEl.innerHTML = lines.map(l => `<button type="button" role="radio" data-line="${esc(l)}" aria-checked="false">${esc(short(l))}</button>`).join("");
  swatchesEl.innerHTML = lines.map(l => `<div class="shelf" data-line="${esc(l)}" data-mat="${MAT[l] || "basic"}" hidden>` +
    `<p class="mat">${esc(t(LINE_SAYS[l] || ""))}<span class="nw" hidden>${esc(t("no 0.2 mm profile"))}</span></p><div class="sws">` +
    [...byCode.values()].filter(e => e.line === l).map(e => `<button type="button" role="radio" class="sw pm" data-code="${e.code}" aria-checked="false" tabindex="-1" ` +
      `aria-label="${esc(colourName(e))}, ${esc(e.line)}" title="${esc(colourName(e))}${DOT}${esc(e.line)}${DOT}${e.code}" style="--c:${e.hex}"></button>`).join("") +
    "</div></div>").join("");
  const pick = b => { browsing = b.dataset.line; palette(); };
  lineItems().forEach(b => b.addEventListener("click", () => pick(b)));
  radios(linesEl, lineItems, pick);
}
const lineItems = () => [...linesEl.querySelectorAll("button")];
const swItems = () => [...swatchesEl.querySelectorAll(".shelf:not([hidden]) .sw")];
function palette() {
  const { group: g, slot: s } = active, cur = design.colours[g][s - 1], e = byCode.get(cur);
  forEl.innerHTML = `${esc(groupName(g))}${DOT}${esc(partName(g, s))} <span class="cn">${esc(describe(cur))}</span>`;
  hintEl.textContent = slotHint(g, s);
  spool(rackSpool, shown(cur));
  lineItems().forEach(b => b.setAttribute("aria-checked", String(b.dataset.line === browsing)));
  rove(lineItems(), b => b.getAttribute("aria-checked") === "true");
  const pieces = g !== "board";
  swatchesEl.querySelectorAll(".shelf").forEach(sh => {
    sh.hidden = sh.dataset.line !== browsing;
    sh.querySelector(".nw").hidden = !(pieces && noFine(sh.dataset.line));
  });
  swatchesEl.querySelectorAll(".sw").forEach(b => b.setAttribute("aria-checked", String(b.dataset.code === cur)));
  swatchesEl.querySelectorAll(".shelf[hidden] .sw").forEach(b => { b.tabIndex = -1; });
  rove(swItems(), b => b.getAttribute("aria-checked") === "true");
  caption();
  anyEl.value = hexOf(cur).toLowerCase();
  const custom = cur.startsWith("#");
  anyEl.closest(".any").classList.toggle("on", custom);
  spool($("anySpool"), custom ? shown(cur) : "transparent");
  warnEl.hidden = !(pieces && e && noFine(e.line));
}
function caption(code) {  // the color under the pointer or focus, else the part's own
  const c = code || design.colours[active.group][active.slot - 1], e = byCode.get(c);
  captionEl.textContent = e ? `${colourName(e)}${DOT}${e.line}${DOT}${e.code}` : `${t("Custom")}${DOT}${hexOf(c)}`;
}
function pickColour(code) {
  design.colours[active.group][active.slot - 1] = code;
  changed();
}
swatchesEl.addEventListener("click", e => {
  const b = e.target.closest(".sw");
  if (!b) return;
  pickColour(b.dataset.code);
  b.focus({ preventScroll: true });
});
radios(swatchesEl, swItems, b => pickColour(b.dataset.code));
swatchesEl.addEventListener("pointerover", e => { const b = e.target.closest(".sw"); if (b && e.pointerType === "mouse") caption(b.dataset.code); });
swatchesEl.addEventListener("pointerleave", () => caption());
swatchesEl.addEventListener("focusin", e => { const b = e.target.closest(".sw"); if (b) caption(b.dataset.code); });
swatchesEl.addEventListener("focusout", () => caption());
anyEl.addEventListener("input", () => {
  design.colours[active.group][active.slot - 1] = anyEl.value.toLowerCase();
  changed({ quiet: true });
  wear(encode());
});
anyEl.addEventListener("change", () => changed());

// --- the characters on the tops: one radio group (native radios, so the arrows move along it) --------------------------
const topsRadios = [...document.querySelectorAll('input[name="tops"]')];
// everything drawn from the set: the radios, the pieces under the stage, a piece's poster and line, the parts, the stage
function topsShown() {
  topsRadios.forEach(r => { r.checked = r.value === topsSet(); });
  drawPicker();
  ghostHTML = "";
  label();
  drawPoster();
  partFigs();
}
topsRadios.forEach(r => r.addEventListener("change", () => {
  if (!r.checked || !design) return;
  design.tops = TS.setOf(r.value);
  topsShown();
  dress(scene);
  save();
  showTops();
}));
// a set's tops in view: a piece standing top up (the last one looked at), unless the full set is on the stage
function showTops(always = false) {
  const kind = PIECES.includes(view) ? "piece" : view;
  if (kind === "piece") { if (pieceTurn) turn(false); return; }
  if (kind === "set" && !always) return;
  pieceTurn = false;
  show(lastOf[lastSide]);
}

// --- the script of the board's words: one radio group, as the tops' ------------------------------------------------------
const scriptRadios = [...document.querySelectorAll('input[name="script"]')];
function scriptShown() {
  scriptRadios.forEach(r => { r.checked = r.value === scriptNow(); });
  posterWords();
}
scriptRadios.forEach(r => r.addEventListener("change", () => {
  if (!r.checked || !design) return;
  design.script = scriptOf("d=1&script=" + r.value);
  scriptShown();
  dress(scene);
  save();
  reveal(studio.features.find(f => f.id === "river"));
}));

// a feature's checkbox, and bringing what it changes into view
document.querySelectorAll("input[data-feature]").forEach(box => box.addEventListener("change", () => {
  const f = studio.features.find(x => x.id === box.dataset.feature);
  if (box.checked) design.off.delete(f.id); else design.off.add(f.id);
  dress(scene);
  changed();
  reveal(f);
}));
document.querySelectorAll("[data-see]").forEach(b => b.addEventListener("click", () => {
  const f = studio.features.find(x => x.id === b.dataset.see);
  if (f) reveal(f, true);
  else if (b.dataset.see === "tops") showTops(true);
  else if (b.dataset.see === "script") reveal(studio.features.find(x => x.id === "river"), true);
  if (studioEl.classList.contains("docked")) return;
  if (stageEl.getBoundingClientRect().bottom < 0) $("dockspace").scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
}));
function reveal(f, always = false) {
  const kind = PIECES.includes(view) ? "piece" : view;
  if (f.model === "piece") {
    if (kind === "piece") { if (f.where === "under" && !pieceTurn) turn(true); else if (always && f.where !== "under" && pieceTurn) turn(false); return; }
    if (kind === "set" && f.where === "rim" && !always) return;
    pieceTurn = f.where === "under";
    show(lastOf[lastSide]);
  } else if (f.where === "under") {
    foldGoal = 0;  // both trays in view: the board open, turned over
    boardTurn = true;
    if (kind === "board") turn(true); else show("board");
  } else if (kind === "piece" || kind === "set") {
    foldGoal = 0;
    boardTurn = false;
    show("board");
  } else if (kind === "board") {
    foldGoal = 0;
    if (boardTurn) turn(false);
  }
}
function bringIntoView(g) {  // a part of the pieces brings a piece of that side; the board's, the board
  const kind = PIECES.includes(view) ? "piece" : view;
  if (kind === "set") return;
  if (g === "board" && kind === "piece") show("board");
  else if (g !== "board" && kind === "board") show(lastOf[g]);
  else if (g !== "board" && kind === "piece" && !view.startsWith(g + "-")) show(`${g}-${view.split("-")[1]}`);
}

// --- the objects beside the parts: a little board, and each side's general with the tops the design carries ----------
function partFigs() {
  document.querySelectorAll(".prow").forEach(row => {
    const fig = row.querySelector(".pfig"), g = row.dataset.row;
    if (!fig.firstChild || (g !== "board" && fig.dataset.tops !== topsSet())) {
      fig.innerHTML = g === "board" ? miniBoard() : icon({ side: g, kind: "general", tops: topsSet() });
      fig.dataset.tops = topsSet();
    }
  });
}

// --- a phone: the stage docks as a strip under the bar once it has scrolled past, until the controls end ------------
const phone = matchMedia("(max-width: 859px) and (min-height: 561px)");
const dockspace = $("dockspace"), panelEl = $("panel");
let docked = false, dockRaf = 0;
function setDock(on) {
  if (on === docked) return;
  docked = on;
  studioEl.classList.toggle("docked", on);
  const h = on ? Math.round(Math.min(168, Math.max(120, innerHeight * 0.2))) : 0;
  document.documentElement.style.setProperty("--dock-h", h + "px");
  if (on) stageEl.style.setProperty("--dock-h", h + "px"); else stageEl.style.removeProperty("--dock-h");
}
function dockCheck() {
  dockRaf = 0;
  if (!phone.matches) { setDock(false); return; }
  const nav = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--nav-h")) || 59;
  const sp = dockspace.getBoundingClientRect(), end = panelEl.getBoundingClientRect();
  setDock(sp.bottom < nav + 4 && end.bottom > nav + 260);
}
addEventListener("scroll", () => { if (!dockRaf) dockRaf = requestAnimationFrame(dockCheck); }, { passive: true });
addEventListener("resize", () => { if (!dockRaf) dockRaf = requestAnimationFrame(dockCheck); });
$("undock").addEventListener("click", () => {
  dockspace.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  canvas?.focus({ preventScroll: true });
});

function changed({ quiet = false } = {}) {
  follow();
  paint();
  slots();
  palette();
  if (!quiet) save();
}
function apply(d) {
  design = { colours: d.colours, off: d.off, tops: TS.setOf(d.tops), script: d.script || "mixed" };
  follow();
  document.querySelectorAll("input[data-feature]").forEach(b => { b.checked = !design.off.has(b.dataset.feature); });
  topsShown();
  scriptShown();
  paint();
  dress(scene);
  slots();
  palette();
}

// the line's few words for a moment (the link copied, a design kept), in the sentence's place
const copied = $("copied");
let copiedT = 0;
function status(msg, ms = 4000) {
  copied.textContent = msg;
  clearTimeout(copiedT);
  copiedT = setTimeout(() => { copied.textContent = ""; }, ms);
}
$("copyLink").addEventListener("click", async () => {
  save();
  let msg = t("Link copied");
  try { await navigator.clipboard.writeText(location.href); } catch (e) { msg = t("Copy the address from your browser's address bar."); }
  status(msg);
});
// the same design kept elsewhere: the bar's colorway switch on this page (design.js tells the window), or the studio
// in another tab (the store tells this one); the studio takes it up, keeping what it shows
function adopt() {
  if (!studio || !design) return;
  const stored = read().text;  // js/saved.js, the store's one reader
  if (!stored || D.keyOf(stored) === D.keyOf(encode())) return;
  const d = decode(stored);
  if (!d) return;
  apply(d);
  save();
}
addEventListener("xqdesign:change", adopt);
onChange(e => { if (e.key !== "xq-look") adopt(); });
addEventListener("hashchange", async e => {  // a link to another design pasted into this tab
  let d = decode(location.hash);
  if (!d) return;
  // (a link's, from the address bar: My designs keeps the reader's and shows the link's, unsaved unless it is one of
  // theirs; the bar's colorway on this page sends one of its own, untrusted, which is a change like any other. The cog
  // of the design you're on is that design as shown, its unsaved changes and all, never its saved text over them)
  if (e.isTrusted && studio && Mine.cogOnShown(location.hash)) d = decode(read().text) || d;
  else if (e.isTrusted && studio && D.keyOf(location.hash) !== D.keyOf(read().text || "")) await Mine.arriving(location.hash.slice(1));
  apply(d);
  if (d.view && d.view !== view) show(d.view); else save();
});

// --- start --------------------------------------------------------------------------------------------------------
$("anySpool").innerHTML = SPOOL.replace("</svg>", '<path class="plus" d="M20 15v10M15 20h10"/></svg>');
Promise.all([
  fetch(ROOT + "data/studio.json").then(r => r.json()),
  fetch(ROOT + "data/bambu-pla.json").then(r => r.json()),
  fetch(ROOT + "data/set.json").then(r => r.json()).catch(() => null),
]).then(async ([s, cat, d]) => {
  studio = s;
  setData = d;
  catalogue = cat;
  lines = cat.lines;
  for (const e of cat.colours) byCode.set(e.code, e);
  buildThemes();
  buildRack();
  Mine.start({ studio, catalogue, t, fill, esc, themeName, status });
  // a design in the address: a link (someone's, or the reader's own from elsewhere), which My designs takes in before the
  // first save (js/mydesigns.js arriving()); or this tab's own address, restored, whose design the site may since have
  // changed (another tab chose another of the reader's designs): the site's then, never the old one written back
  // (and the cog of the design you're on, from the look chip: that design as shown, its unsaved changes and all)
  const own = (history.state && history.state.xq === "own") || Mine.cogOnShown(location.hash);
  const linked = !!decode(location.hash) && D.keyOf(location.hash) !== D.keyOf(read().text || "");
  if (linked && !own) await Mine.arriving(location.hash.slice(1));
  const stored = read().text;
  const start = (linked && own && stored ? null : decode(location.hash)) || decode(stored) ||
    { colours: themed(studio.themes[0].id), off: new Set(), view: null };
  apply(start);
  studioEl.classList.add("ready");
  panelEl.removeAttribute("aria-busy");
  for (const el of [panelEl, document.querySelector(".look"), $("keep")]) el.inert = false;
  if (setData) {
    picker.querySelectorAll("button").forEach(b => {
      const [side, p] = pieceOf(b.dataset.view);
      if (p) { b.setAttribute("aria-label", pieceName(side, p)); b.title = pieceName(side, p); }
    });
  }
  shade();
  show(start.view || "board");
  dockCheck();
}).catch(() => failed());

(function tick() {
  requestAnimationFrame(tick);
  if (!renderer) return;
  const k = reduced ? 1 : 0.12;  // the turn eases toward its target, or jumps there for reduced motion
  for (const [obj, axis, target] of [[pieceHolder, "x", pieceTurn ? Math.PI : 0], [boardHolder, "z", boardTurn ? Math.PI : 0]]) {
    const d = target - obj.rotation[axis];
    if (Math.abs(d) > 1e-4) { obj.rotation[axis] = Math.abs(d) < 1e-3 ? target : obj.rotation[axis] + d * k; dirty = true; settle = true; }
  }
  if (foldGoal !== null) {
    const d = foldGoal - fold;
    if (Math.abs(d) < 0.5 || reduced) { setFold(foldGoal); foldGoal = null; } else setFold(fold + d * 0.12);
  }
  if (orbitGoal) stepOrbit(reduced ? 1 : 0.2);
  if (settle) { ground(); settle = false; }
  const changedView = controls.update();
  if (changedView || dirty) {
    aimKey();
    renderer.render(scene, camera);
    dirty = false;
  }
})();
