// The two live models on the landing page: a piece you can turn over, and a board you can fold.
// Models are Draco-compressed glTF made by render/export_glb.py from the same STLs as the print files.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { icon } from "./piece.js?v=dc8c1fb9e9";

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
// The Chinese pages live one directory down and carry their strings (src/i18n.py): ROOT finds the shared files,
// t() translates what this script writes, and zh() picks a data field's translation.
const ROOT = document.documentElement.dataset.root || "";
const LANG = window.XQ_LANG || "en";
const T = window.XQ_T || {};
const t = s => T[s] || s;
const zh = (o, f) => (LANG === "zh-Hans" && o[f + "_zh_hans"]) || (LANG === "zh-Hant" && o[f + "_zh"]) || o[f];
const SP = LANG === "en" ? " " : "";  // Chinese runs words together, and its colon is full width
const draco = new DRACOLoader().setDecoderPath("https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/");
const loader = new GLTFLoader().setDRACOLoader(draco);
const cache = new Map();
const load = url => {
  if (!cache.has(url)) cache.set(url, new Promise((ok, fail) => loader.load(url, g => ok(g.scene), undefined, fail)));
  return cache.get(url).then(s => s.clone(true));
};

// The reader's studio design (js/design.js), when one is saved: the models wear its colours, one material per filament
// slot with the finish of its Bambu line, lit as the studio lights them, and leave off its inscriptions as the studio
// does (each prints in the slot around it). Without one, or with "Show the original", or a design that keeps the
// first theme's colours, they wear the studio's first theme (FIRST), as every 2D board and the play page's 3D board
// show the set, lit the same way. The module loads only when a design of the reader's own is saved.
// whether a saved design needs design.js: any but one whose cached look is the site's own (the studio saves its first
// theme the moment it opens, so a reader who has only looked at the studio has that one saved, and loads nothing more)
const wanted = storage => {
  try {
    const s = storage.getItem("xq-studio"), l = s && JSON.parse(storage.getItem("xq-look") || "null");
    return !!s && !(l && l.v === 1 && !l.custom && l.key === s.replace(/^#/, "").split("&").filter(p => p.indexOf("view=")).join("&"));
  } catch (e) { return false; }
};
let store = null;
try { store = localStorage; } catch (e) { /* no storage: no design */ }
let D = null, look = null;  // design.js, and its state once read
const OWN = new WeakMap(), slotMats = {}, firstMats = {}, stages = [];
// The studio's first theme by slot, [hex as the site shows it, roughness, metalness] (board3d.js readDesign() without a
// design; tests/design.test.mjs holds the two equal), and each mesh's slot by its name, as the studio's slots have it
// (design.js meshSlot() for every node of every model, held the same way): what the set wears without a design.
const FIRST = { board: [["#D3B7A7", 0.88, 0], ["#6F5034", 0.5, 0], ["#F7E6DE", 0.5, 0]],
  red: [["#847D48", 0.5, 0], ["#F7E6DE", 0.5, 0], ["#1E1D1C", 0.5, 0]], black: [["#847D48", 0.5, 0], ["#1E1D1C", 0.5, 0], ["#F7E6DE", 0.5, 0]] };
const SLOTS = [[/^board-body-/, "board", 1], [/^board-(field|lineage|guide)/, "board", 2], [/^board-/, "board", 3],
  [/^(red|black)-[a-z]+-body$/, "", 1], [/^(red|black)-[a-z]+-(disc|text|bottom)$/, "", 2], [/^(red|black)-[a-z]+-glyph$/, "", 3]];
const slotOf = name => { for (const [re, group, slot] of SLOTS) { const m = name.match(re); if (m) return { group: group || m[1], slot }; } return null; };
// lit as the studio lights the set, with a design or without
function light(S) {
  S.renderer.toneMapping = THREE.NeutralToneMapping;
  S.renderer.toneMappingExposure = 1;
  S.scene.environmentIntensity = 0.6;
  S.key.intensity = 0.8;
  // the form the studio's room alone leaves flat: a soft fill from the other side, low, and a faint rim from behind,
  // so a barrel turns from light to shade as matte PLA does
  S.fill.intensity = 0.28;
  S.rim.intensity = 0.42;
}
function dress(root) {
  if (!root) return;
  const designed = !!(look && look.applied && look.studio && look.design);
  const meshes = [];
  root.traverse(o => { if (o.isMesh) { if (!OWN.has(o)) OWN.set(o, o.material); o.castShadow = true; meshes.push(o); } });
  for (const o of meshes) {
    // the slot it prints in: an inscription the design leaves off prints in the slot around it
    const r = designed ? D.meshSlot(o.name, look.studio, look.design.off) : slotOf(o.name);
    if (!r) { o.material = OWN.get(o); continue; }
    const k = r.group + r.slot;
    if (designed && look.materials) {
      const m = look.materials[r.group][r.slot - 1];
      const x = slotMats[k] || (slotMats[k] = new THREE.MeshStandardMaterial());
      x.color.set(m.hex);
      x.roughness = m.roughness;
      x.metalness = m.metalness;
      o.material = x;
    } else {
      const [hex, roughness, metalness] = FIRST[r.group][r.slot - 1];
      o.material = firstMats[k] || (firstMats[k] = new THREE.MeshStandardMaterial({ color: hex, roughness, metalness }));
    }
  }
}
const withDesign = () => import("./design.js?v=68579c4db5").then(m => {
  D = m;
  const restyle = () => { look = m.state; stages.forEach(light); dress(holder); dress(boardScene); };
  addEventListener("xqdesign:change", restyle);
  return m.start().then(restyle);
}).catch(() => {});
// with a design saved, the models are shown only once it is read (their own materials never show first), and the
// picker's tops get the design's filters from the head's script before they are drawn
let designed = Promise.resolve();
if (store && wanted(store)) {
  designed = withDesign();
  if (window.XQ_DEFS && !document.getElementById("xq-defs")) document.body.insertAdjacentHTML("afterbegin", window.XQ_DEFS);
} else if (store) {  // a design made in the studio in another tab, while this page is open
  addEventListener("storage", function first(e) {
    if (e.key === "xq-studio" && wanted(store)) { removeEventListener("storage", first); withDesign(); }
  });
}

// --- an object on the page (DIRECTION.md, "Objects on the substrate"): a clear canvas, no backdrop and no floor; only
// the object's shadow reaches the page, on a catcher (three's ShadowMaterial) at its foot, in the page's own warm shade
// (--obj-shade, site.css's objects block: light-dark, so it follows the mode and the reader's design). The key light
// stands high at the viewer's upper left, a little behind the object, whichever way the reader turns it (it keeps its
// place against the camera, not the world), so the shadow always falls toward the lower right, softly, as the page's
// own shadows do; the environment (the studio's room) still lights it from all round, the floor's bounce included.
const KEY = { az: -2.45, elev: 1.18 };  // radians: the key's bearing from the camera's (0 = the camera's own side), height
function shade(S) {
  const probe = S.probe;
  if (!probe) return;
  // rgb(r g b / a) or rgba(r, g, b, a), or color(srgb r g b / a) from a color-mix()
  const c = getComputedStyle(probe).color, srgb = c.startsWith("color("), m = c.match(/[\d.]+/g);
  if (!m || m.length < 3) return;
  const k = srgb ? 1 : 1 / 255, n = m.slice(srgb ? 0 : 0).map(Number);
  for (const m of [S.catcher.material, S.contact.material]) m.color.setRGB(n[0] * k, n[1] * k, n[2] * k, THREE.SRGBColorSpace);
  S.shade = n.length > 3 ? Math.min(1, n[3]) : 1;
  S.catcher.material.opacity = S.shade * 0.8;
  S.contact.material.opacity = S.shade * (S.touch ?? 1);
}
function stage(el, { fov = 30, exposure = 1.0, shadow = {} } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, premultipliedAlpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  el.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.castShadow = true;
  const sm = shadow.map || 1024;
  key.shadow.mapSize.set(sm, sm);
  key.shadow.radius = shadow.radius || 14;
  key.shadow.blurSamples = 20;
  key.shadow.bias = -0.0005;
  scene.add(key, key.target);
  const fill = new THREE.DirectionalLight(0xfff1e2, 0.28), rim = new THREE.DirectionalLight(0xffffff, 0.42);
  scene.add(fill, fill.target, rim, rim.target);
  // the catcher: as big as the shadow can ever reach, laid at the object's foot (place() sets its height and extent)
  const catcher = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
    new THREE.ShadowMaterial({ color: 0x2a1708, opacity: 0.5, transparent: true, depthWrite: false, toneMapped: false }));
  catcher.rotation.x = -Math.PI / 2;
  catcher.receiveShadow = true;
  catcher.renderOrder = -1;
  // and right under its foot, the room's light shut out where it touches (the renders' ambient occlusion): a soft
  // disc of the same shade, fading as the object lifts
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blob(), color: 0x2a1708, transparent: true,
    opacity: 0.5, depthWrite: false, toneMapped: false }));
  contact.rotation.x = -Math.PI / 2;
  contact.renderOrder = -1;
  scene.add(catcher, contact);
  // the page's shade, read off the page (a custom property resolves only where it's used)
  const probe = document.createElement("span");
  probe.className = "obj-shade";
  probe.setAttribute("aria-hidden", "true");
  el.appendChild(probe);
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.001, 50);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.maxPolarAngle = Math.PI / 2 - 0.12;  // never under the table
  // OrbitControls claims every touch (touch-action: none), which traps a phone's scroll on the view: let vertical swipes
  // scroll the page and keep sideways drags (and pinch) for turning
  renderer.domElement.style.touchAction = "pan-y";
  const S = { renderer, scene, camera, controls, key, fill, rim, exposure, catcher, contact, probe, reach: 0.05 };
  stages.push(S);
  light(S);
  shade(S);
  const fit = () => {
    const w = el.clientWidth, h = el.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(fit);
  ro.observe(el);
  fit();
  return S;
}
// a soft round shade: full at the middle, gone at the edge (eased, so no ring shows)
function blob() {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const x = c.getContext("2d"), d = x.createImageData(128, 128);
  for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) {
    const r = Math.hypot(i - 63.5, j - 63.5) / 64, a = r >= 1 ? 0 : Math.pow(1 - r * r, 2.2);
    d.data.set([255, 255, 255, Math.round(255 * a)], 4 * (j * 128 + i));
  }
  x.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// the key keeps its place against the camera: its bearing from the camera's, at its height, aimed at the target
const kx = new THREE.Vector3();
function aimKey(S) {
  const t = S.controls.target, o = kx.copy(S.camera.position).sub(t);
  const az = Math.atan2(o.x, o.z) + KEY.az, d = S.reach * 6;
  S.key.position.set(t.x + d * Math.cos(KEY.elev) * Math.sin(az), S.floor + d * Math.sin(KEY.elev), t.z + d * Math.cos(KEY.elev) * Math.cos(az));
  S.key.target.position.set(t.x, S.floor, t.z);
  // the fill from the camera's right, low; the rim from behind on the right, a little above the object
  const at = (l, a, e, dd) => { l.position.set(t.x + dd * Math.cos(e) * Math.sin(a), t.y + dd * Math.sin(e), t.z + dd * Math.cos(e) * Math.cos(a)); l.target.position.copy(t); };
  const base = Math.atan2(o.x, o.z);
  at(S.fill, base + 0.9, 0.25, d);
  at(S.rim, base + 2.6, 0.45, d);
}
/** Stand the catcher at the object's foot (y = floor), as wide as its shadow can fall (reach, the object's own size). */
function place(S, floor, reach, foot = reach) {
  S.floor = floor;
  S.reach = reach;
  S.catcher.position.y = floor;
  S.catcher.scale.set(reach * 12, reach * 12, 1);
  S.contact.position.y = floor + reach * 0.002;
  S.contact.scale.set(foot * 1.5, foot * 1.5, 1);
  S.contact.visible = foot > 0;  // a round shade suits a piece; a board that folds away from its own would leave one
  const c = S.key.shadow.camera;
  c.left = c.bottom = -reach * 1.6;
  c.right = c.top = reach * 1.6;
  c.near = reach * 0.5;
  c.far = reach * 12;
  c.updateProjectionMatrix();
}
// the page's mode or the reader's design changed: the shade with it
const reshade = () => stages.forEach(shade);
matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", reshade);
new MutationObserver(reshade).observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme", "data-mode"] });
addEventListener("xqdesign:change", () => requestAnimationFrame(reshade));

function frame(camera, controls, obj, dist = 2.2, elev = 0.45) {
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3()).length();
  const c = box.getCenter(new THREE.Vector3());
  controls.target.copy(c);
  camera.position.set(c.x, c.y + size * elev, c.z + size * dist * 0.5);
  camera.near = size / 100;
  camera.far = size * 20;
  camera.updateProjectionMatrix();
  controls.minDistance = size * 0.6;
  controls.maxDistance = size * 3;
}

// --- the piece ------------------------------------------------------------------------------------------------
const pieceEl = document.getElementById("pieceStage");
const P = stage(pieceEl, { fov: 28, exposure: 1.05, shadow: { radius: 22, map: 512 } });
P.el = pieceEl;
P.controls.autoRotate = !reduced;
P.controls.autoRotateSpeed = 1.6;
const holder = new THREE.Group();
P.scene.add(holder);
let flipTarget = 0;
const KINDS = ["chariot", "horse", "elephant", "advisor", "general", "canon", "soldier"];
const IDS = { chariot: "chariot", horse: "horse", elephant: "elephant", advisor: "advisor", general: "general", canon: "cannon", soldier: "soldier" };
let data = null;
fetch(ROOT + "data/set.json").then(r => r.json()).then(d => { data = d; label(current); relabel(); }).catch(() => {});
let current = "black-chariot";

const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// The piece's name as a reading stack (Mandarin above, Cantonese below), the way it wraps the piece's rim.
function label(name) {
  const [side, kind] = name.split("-");
  const p = data && data.pieces.find(x => x.id === IDS[kind]);
  const now = document.getElementById("pieceNow");
  if (!p) return;
  const d = p[side];
  const who = pieceName(side, p);
  now.innerHTML = `<span class="sr">${esc(d.trad)}, ${esc(d.pinyin)}, ${esc(d.jyutping)}. ${esc(who)}, ${esc(t("Top:"))}${SP}${esc(zh(d, "top"))}.</span>` +
    `<span class="say" lang="zh-Hant" aria-hidden="true"><span class="c"><span class="py">${esc(d.pinyin)}</span>` +
    `<b>${esc(d.trad)}</b><span class="jp">${esc(d.jyutping)}</span></span></span>` +
    `<span class="what" aria-hidden="true"><span>${line(side, p)}</span>${ghosts()}</span>`;
}

const line = (side, p) => `${esc(pieceName(side, p))}<br>${esc(t("Top:"))}${SP}${esc(zh(p[side], "top"))}`;
// every piece's label, invisible, in the same grid cell as the shown one: the row is always as tall as the longest
// label at this width, so choosing another piece never moves what's below it
let ghostHTML = "";
function ghosts() {
  if (!ghostHTML && data) {
    ghostHTML = data.pieces.flatMap(p => ["red", "black"].map(side => `<span class="ghost">${line(side, p)}</span>`)).join("");
  }
  return ghostHTML;
}

// "Black chariot" in English; 黑方 車 in Chinese, in the page's script
function pieceName(side, p) {
  const Side = side === "black" ? "Black" : "Red";
  if (LANG === "en") return `${Side} ${p.en.toLowerCase()}`;
  return `${t(Side)}${LANG === "zh-Hans" ? p[side].simp : p[side].trad}`;
}
function relabel() {
  document.querySelectorAll("#picker button").forEach(b => {
    const [side, kind] = b.dataset.name.split("-");
    const p = data.pieces.find(x => x.id === IDS[kind]);
    const name = pieceName(side, p);
    b.setAttribute("aria-label", name);
    b.title = name;
  });
}

async function show(name) {
  current = name;
  document.querySelectorAll("#picker button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.name === name)));
  label(name);
  const [obj] = await Promise.all([load(`${ROOT}models/${name}.glb`), designed]);
  holder.clear();
  dress(obj);
  holder.add(obj);
  holder.rotation.set(flipTarget, 0, 0);
  holder.position.y = 0;
  // the piece stands on the table by its underside (or its top, turned over): the catcher at its foot
  const box = new THREE.Box3().setFromObject(obj), size = box.getSize(new THREE.Vector3());
  turnR = Math.max(size.x, size.z) / 2;
  turnH = size.y / 2;
  if (!show.framed) place(P, box.min.y, Math.max(size.x, size.z), Math.max(size.x, size.z) * 0.62);
  document.getElementById("pieceLoading")?.remove();
  P.el.classList.add("is-in");
  if (!show.framed) { frame(P.camera, P.controls, holder, 3.65, 1.22); show.framed = true; }
}
// turning it over is a hand's: the piece lifts just clear of the table as it turns, and lands on its other face
let turnR = 0, turnH = 0;
const lift = a => turnR * Math.abs(Math.sin(a)) + turnH * Math.abs(Math.cos(a)) - turnH;

const picker = document.getElementById("picker");
for (const side of ["black", "red"]) {
  const label = document.createElement("span");
  label.className = "side-label";
  label.textContent = t(side === "black" ? "Black" : "Red");
  picker.appendChild(label);
  for (const kind of KINDS) {
    const b = document.createElement("button");
    const name = `${side === "black" ? "Black" : "Red"} ${IDS[kind]}`;
    b.type = "button";
    b.dataset.name = `${side}-${kind}`;
    b.setAttribute("aria-label", name);
    b.title = name;
    b.innerHTML = icon({ side, kind });
    b.addEventListener("click", () => show(b.dataset.name));
    picker.appendChild(b);
  }
}
document.getElementById("flipBtn").addEventListener("click", e => {
  flipTarget = flipTarget ? 0 : Math.PI;
  e.currentTarget.querySelector(".t").textContent = t(flipTarget ? "Turn it back" : "Turn it over");  // keeps the icon
});
const failed = id => {  // the spinner stops and says so; the renders further down still show the set
  const el = document.getElementById(id);
  if (el) { el.classList.add("failed"); el.innerHTML = `<span>${esc(t("The 3D model didn't load. The pictures below show it."))}</span>`; }
};
show(current).catch(() => failed("pieceLoading"));

// --- the board --------------------------------------------------------------------------------------------
const boardEl = document.getElementById("boardStage");
const range = document.getElementById("foldRange"), out = document.getElementById("foldOut");
let B = null, halfB = null, boardScene = null, auto = !reduced, t0 = performance.now();
// the case closes as it does on a table (render/animate.py's fold): the open board turned over, its trays up, and half
// B folding over half A about the hinge; A never leaves the table
const setFold = deg => {
  if (halfB) halfB.rotation.x = -THREE.MathUtils.degToRad(deg);
  range.value = String(Math.round(deg));
  range.style.setProperty("--fill", `${(deg / 180) * 100}%`);  // the track fills behind the bronze handle
  out.textContent = `${Math.round(deg)}°`;
};
range.addEventListener("input", () => { auto = false; setFold(+range.value); });
new IntersectionObserver((entries, io) => {
  if (!entries.some(e => e.isIntersecting)) return;
  io.disconnect();
  B = stage(boardEl, { fov: 32, exposure: 1.0 });
  B.controls.addEventListener("start", () => { auto = false; });
  loader.load(ROOT + "models/board.glb", g => designed.then(() => {
    const s = g.scene;
    halfB = s.getObjectByName("halfB");
    s.rotation.z = Math.PI;  // turned over about its long axis: the trays up, the faces on the table
    boardScene = s;
    dress(s);
    B.scene.add(s);
    const box = new THREE.Box3().setFromObject(s), size = box.getSize(new THREE.Vector3());
    place(B, box.min.y, Math.max(size.x, size.z), 0);
    frame(B.camera, B.controls, s, 2.0, 1.0);
    document.getElementById("boardLoading")?.remove();
    boardEl.classList.add("is-in");
  }), undefined, () => failed("boardLoading"));
}, { rootMargin: "100% 0px" }).observe(boardEl);  // a screen ahead, so it has come before the reader has

// the board folded on a table: half A swings under half B (the faces are the case's outside), so a hand lifts the
// board as it closes it; drawn so, its lowest point is always on the table, never through it
const bb = new THREE.Box3();
function rest(obj, floor) {
  obj.updateMatrixWorld(true);
  bb.setFromObject(obj);
  obj.position.y += floor - bb.min.y;
}

// --- one loop drives both -------------------------------------------------------------------------------
(function tick(now) {
  requestAnimationFrame(tick);
  holder.rotation.x += (flipTarget - holder.rotation.x) * 0.08;
  holder.position.y = lift(holder.rotation.x);
  if (P.shade !== undefined) { P.touch = Math.max(0, 1 - holder.position.y / (turnH || 1)); P.contact.material.opacity = P.shade * P.touch; }
  P.controls.update();
  if (P.floor !== undefined) aimKey(P);
  P.renderer.render(P.scene, P.camera);
  if (B) {
    if (auto && halfB) setFold(90 - 90 * Math.cos(((now - t0) / 1000) * 0.6));
    if (boardScene && B.floor !== undefined) rest(boardScene, B.floor);
    B.controls.update();
    if (B.floor !== undefined) aimKey(B);
    B.renderer.render(B.scene, B.camera);
  }
})(performance.now());
