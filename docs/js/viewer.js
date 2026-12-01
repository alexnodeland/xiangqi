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
}
function dress(root) {
  if (!root) return;
  const designed = !!(look && look.applied && look.studio && look.design);
  const meshes = [];
  root.traverse(o => { if (o.isMesh) { if (!OWN.has(o)) OWN.set(o, o.material); meshes.push(o); } });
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
const withDesign = () => import("./design.js?v=ee6ea18431").then(m => {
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

function stage(el, { fov = 30, exposure = 1.0 } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = exposure;
  el.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(1, 2, 1.5);
  scene.add(key);
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.001, 50);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.enablePan = false;
  // OrbitControls claims every touch (touch-action: none), which traps a phone's scroll on the view: let vertical swipes
  // scroll the page and keep sideways drags (and pinch) for turning
  renderer.domElement.style.touchAction = "pan-y";
  const S = { renderer, scene, camera, controls, key, exposure };
  stages.push(S);
  light(S);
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
const P = stage(pieceEl, { fov: 28, exposure: 1.05 });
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
  document.getElementById("pieceLoading")?.remove();
  if (!show.framed) { frame(P.camera, P.controls, holder, 3.4, 1.15); show.framed = true; }
}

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
let B = null, halfA = null, boardScene = null, auto = !reduced, t0 = performance.now();
const setFold = deg => {
  if (halfA) halfA.rotation.x = THREE.MathUtils.degToRad(deg);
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
    halfA = s.getObjectByName("halfA");
    boardScene = s;
    dress(s);
    B.scene.add(s);
    frame(B.camera, B.controls, s, 1.5, 0.75);
    document.getElementById("boardLoading")?.remove();
  }), undefined, () => failed("boardLoading"));
}, { rootMargin: "100% 0px" }).observe(boardEl);  // a screen ahead, so it has come before the reader has

// --- one loop drives both -------------------------------------------------------------------------------
(function tick(now) {
  requestAnimationFrame(tick);
  holder.rotation.x += (flipTarget - holder.rotation.x) * 0.08;
  P.controls.update();
  P.renderer.render(P.scene, P.camera);
  if (B) {
    if (auto && halfA) setFold(90 - 90 * Math.cos(((now - t0) / 1000) * 0.6));
    B.controls.update();
    B.renderer.render(B.scene, B.camera);
  }
})(performance.now());
