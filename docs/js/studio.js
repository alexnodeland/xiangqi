// The model studio: look at the board, the full set or any piece; colour the set in Bambu Lab PLA; leave
// inscriptions off. Everything it knows comes from two files src/i18n.py copies into docs/data/:
//   studio.json     which mesh prints in which filament slot, what each checkbox changes, and the themes
//   bambu-pla.json  Bambu's own colour table (name in three scripts, product line and code, hex)
// A colour is a catalogue colour's product code ("10802"), or a custom "#rrggbb": several catalogue colours share a
// hex (Jade White and Ivory White are both #FFFFFF), so the code is what names it.
// The design lives in the page's hash, so a link reproduces it, and in localStorage, where design.js keeps it with its
// resolved look for the rest of the site. window.XQStudio.design() hands it to the 3MF download, and the window gets
// an "xqstudio:change" event whenever it changes.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { save as keep } from "./design.js?v=68579c4db5";
import { icon } from "./piece.js?v=dc8c1fb9e9";

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
// the Chinese pages live one directory down and carry their strings (src/i18n.py), as for js/viewer.js
const ROOT = document.documentElement.dataset.root || "";
const LANG = window.XQ_LANG || "en";
const T = window.XQ_T || {};
const t = s => T[s] || s;
const zh = (o, f) => (LANG === "zh-Hans" && o[f + "_zh_hans"]) || (LANG === "zh-Hant" && o[f + "_zh"]) || o[f];
const SP = LANG === "en" ? " " : "";
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const $ = id => document.getElementById(id);

const GROUPS = ["board", "red", "black"];
const SIDES = ["red", "black"];
const KINDS = ["chariot", "horse", "elephant", "advisor", "general", "canon", "soldier"];
const IDS = { chariot: "chariot", horse: "horse", elephant: "elephant", advisor: "advisor", general: "general", canon: "cannon", soldier: "soldier" };
const PIECES = SIDES.flatMap(s => KINDS.map(k => `${s}-${k}`));
const STORE = "xq-studio";
// how each line's plastic catches the light: [roughness, metalness]; a custom colour prints like PLA Basic
const FINISH = { "PLA Basic": [0.5, 0], "PLA Matte": [0.88, 0], "PLA Silk": [0.3, 0.3], "PLA Silk+": [0.26, 0.35],
  "PLA Metal": [0.36, 0.55], "PLA Wood": [0.82, 0], "PLA Marble": [0.68, 0], "PLA Sparkle": [0.42, 0.2], "PLA Galaxy": [0.42, 0.2] };
// Bambu lists its whites as #FFFFFF and its blacks as #000000; no plastic is that pure, so the 3D view softens them
// (the catalogue value is what the design and the download carry)
const SOFT = { "#FFFFFF": "#F1EEE8", "#000000": "#1E1D1C" };

// --- data and the design --------------------------------------------------------------------------------------
let studio = null, lines = [], setData = null, catalogue = null;
const byCode = new Map();
let design = null;  // { colours: { board: [slot 1, 2, 3], red: [...], black: [...] }, off: Set of feature ids }
let view = "board";
const lastOf = { red: "red-general", black: "black-general" };
let lastSide = "red";
let active = { group: "board", slot: 2 };  // the slot the palette colours
let browsing = "PLA Basic";  // the line of swatches on show
let ready;
const loaded = new Promise(ok => { ready = ok; });

const hexOf = c => (byCode.get(c)?.hex || c).toUpperCase();
const colourName = e => LANG === "zh-Hant" ? e.zh_hant : LANG === "zh-Hans" ? e.zh_hans : e.en;
const themeName = th => zh(th, "name");
const featureIds = () => studio.features.map(f => f.id);
const noFine = line => studio.no_fine_nozzle.lines.includes(line);
const isView = v => v === "board" || v === "set" || PIECES.includes(v);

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
  return { colours, off, view: isView(p.get("view")) ? p.get("view") : null };
}

function save() {
  const h = encode();
  history.replaceState(null, "", "#" + h);
  keep(h, studio, catalogue);  // localStorage STORE, and the look the other pages show (private mode: the hash holds it)
  // the language switch carries the design to the same page in the other script
  document.querySelectorAll(".langs a[hreflang]").forEach(a => { a.setAttribute("href", a.getAttribute("href").split("#")[0] + "#" + h); });
  window.dispatchEvent(new CustomEvent("xqstudio:change", { detail: api.design() }));
}

// what the 3MF download reads: { colours: { board: {1: "#RRGGBB", 2, 3}, red, black }, features: { side: true, ... },
// names: { board: {1: {en, zh_hans, zh_hant, line, code} or null for a custom colour, ...}, ... } }
const api = {
  ready: loaded,
  design() {
    if (!design) return null;
    const per = f => Object.fromEntries(GROUPS.map(g => [g, Object.fromEntries(design.colours[g].map((c, i) => [i + 1, f(c)]))]));
    return {
      colours: per(hexOf),
      features: Object.fromEntries(featureIds().map(id => [id, !design.off.has(id)])),
      names: per(c => { const e = byCode.get(c); return e ? { en: e.en, zh_hans: e.zh_hans, zh_hant: e.zh_hant, line: e.line, code: e.code } : null; }),
    };
  },
};
window.XQStudio = api;

// --- the stage --------------------------------------------------------------------------------------------------
const stageEl = $("stage");
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.NeutralToneMapping;  // keeps a filament's hue and lightness close to its swatch
renderer.toneMappingExposure = 1.0;
renderer.domElement.setAttribute("role", "img");
stageEl.prepend(renderer.domElement);
const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
// lit so a filament facing up renders close to its swatch: Matte Scarlet Red's top reads #E83D3D against #DE4343
scene.environmentIntensity = 0.6;
const key = new THREE.DirectionalLight(0xffffff, 0.8);
key.position.set(1, 2, 1.5);
scene.add(key);
const camera = new THREE.PerspectiveCamera(30, 1, 0.001, 50);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = !reduced;
controls.enablePan = false;
// OrbitControls claims every touch (touch-action: none), which traps a phone's scroll on the view: vertical swipes
// scroll the page, sideways drags and pinches turn and zoom (the turn-over button shows the undersides)
renderer.domElement.style.touchAction = "pan-y";
let dirty = true, moved = false;
controls.addEventListener("start", () => { moved = true; });
const fit = () => {
  const w = stageEl.clientWidth, h = stageEl.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  if (!moved && framed) reframe();  // a turned phone or a resized window: fit the model again, unless it was moved
  dirty = true;
};
new ResizeObserver(fit).observe(stageEl);

// Look at obj from `elev` radians above the horizontal (from the +z side), as close as fits its box at this aspect:
// each corner of the box sets a least distance, through whichever of the frustum's sides it would cross first.
// The strip along the stage's foot (the hint and the turn-over button) is left clear: the model fits in the area
// above it, and the camera looks a little below the model to centre it there.
const FOOT = 54;
function frame(obj, elev, pad = 1.06) {
  const box = new THREE.Box3().setFromObject(obj);
  const c = box.getCenter(new THREE.Vector3());
  const back = new THREE.Vector3(0, Math.sin(elev), Math.cos(elev));  // from the target toward the camera
  const right = new THREE.Vector3(1, 0, 0), up = new THREE.Vector3().crossVectors(back, right);
  const foot = Math.min(0.3, FOOT / Math.max(1, stageEl.clientHeight));
  const t0 = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2), tv = t0 * (1 - foot), th = t0 * camera.aspect;
  let dist = 0;
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    const p = new THREE.Vector3(x, y, z).sub(c);
    const along = p.dot(back);
    dist = Math.max(dist, along + Math.abs(p.dot(right)) * pad / th, along + Math.abs(p.dot(up)) * pad / tv);
  }
  const size = box.getSize(new THREE.Vector3()).length();
  c.addScaledVector(up, -t0 * foot * dist);
  controls.target.copy(c);
  camera.position.copy(c).addScaledVector(back, dist);
  camera.near = size / 100;
  camera.far = size * 20;
  camera.updateProjectionMatrix();
  controls.minDistance = dist * 0.35;
  controls.maxDistance = dist * 2.2;
  controls.update();
  dirty = true;
}
// the camera for each kind of model: a piece seen from above its rim, the board and the set from higher
const ELEV = { piece: 0.62, board: 0.85, set: 0.92 };
function reframe() {
  const kind = framed, turns = [pieceHolder.rotation.x, boardHolder.rotation.z];
  pieceHolder.rotation.x = 0;  // framed as if upright, so turning over keeps the camera
  boardHolder.rotation.z = 0;
  const holder = { piece: pieceHolder, board: boardHolder, set: setHolder }[kind];
  frame(holder, ELEV[kind], kind === "piece" ? 1.25 : 1.04);
  [pieceHolder.rotation.x, boardHolder.rotation.z] = turns;
}

const draco = new DRACOLoader().setDecoderPath("https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/");
const loader = new GLTFLoader().setDRACOLoader(draco);
const sources = new Map();
const source = name => {
  if (!sources.has(name)) sources.set(name, new Promise((ok, fail) => loader.load(`${ROOT}models/${name}.glb`, g => ok(g.scene), undefined, fail)));
  return sources.get(name);
};

// nine materials, one per filament slot; a mesh wears its slot's, or the one around it when its feature is left off
const mats = {};
for (const g of GROUPS) for (const s of [1, 2, 3]) mats[g + s] = new THREE.MeshStandardMaterial({ color: 0x8a8a8a, roughness: 0.5 });
function paint() {
  for (const g of GROUPS) design.colours[g].forEach((c, i) => {
    const m = mats[g + (i + 1)], e = byCode.get(c), [rough, metal] = FINISH[e?.line] || FINISH["PLA Basic"];
    m.color.set(SOFT[hexOf(c)] || hexOf(c));
    m.roughness = rough;
    m.metalness = metal;
  });
  // the picker's pieces wear the design being made, as the set does (studio.css)
  const pk = document.getElementById("picker");
  if (pk) for (const side of ["red", "black"]) ["body", "disc", "glyph"].forEach((role, i) => {
    const c = design.colours[side][i];
    pk.style.setProperty(`--xq-${side}-${role}`, SOFT[hexOf(c)] || hexOf(c));
  });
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
    // a board.glb from before the face's text was split by feature: its one text mesh keeps the lines' colour
    if (slot === null && /^board-text-[AB]$/.test(name)) slot = 3;
    roles.set(name, { group, slot, feature: studio.features.find(f => f.meshes.includes(tmpl)) || null });
  }
  return roles.get(name);
}
function dress(root) {
  root.traverse(o => {
    if (!o.isMesh) return;
    const r = role(o.name);
    if (!GROUPS.includes(r.group) || !r.slot) return;
    o.material = mats[r.group + (r.feature && design.off.has(r.feature.id) ? r.feature.off : r.slot)];
  });
  dirty = true;
}

// what's on the stage: one piece (turned over about x), the board (turned over about its long axis, half A folding
// on the hinge), or the full set (the board open, all 32 pieces on their points)
const pieceHolder = new THREE.Group(), boardHolder = new THREE.Group(), setHolder = new THREE.Group();
scene.add(pieceHolder, boardHolder, setHolder);
const pieceObjs = new Map();
let board = null, halfA = null, setBuilt = null;
let pieceTurn = false, boardTurn = false, fold = 0, framed = null;
const loadingEl = $("loading");
function busy(on) {
  if (on) {
    loadingEl.className = "loading";
    loadingEl.innerHTML = `<span class="t">${esc(t("Loading the model"))}</span>`;
  }
  loadingEl.hidden = !on;
}
function failed() {
  loadingEl.hidden = false;
  loadingEl.className = "loading failed";
  loadingEl.innerHTML = `<span>${esc(t("The 3D model didn't load. Try reloading the page."))}</span>`;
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
      p.position.set(x / 1000, 0.0125, (side === "red" ? y : -y) / 1000);  // centre 4.5 mm above the 8 mm face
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
  if (!quiet) save();
  const slow = setTimeout(() => { if (my === seq) busy(true); }, 120);  // no spinner flash for a model already loaded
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
  busy(false);
  if (framed !== kind) {  // a new kind of model gets a fresh camera; switching pieces keeps the reader's angle
    framed = kind;
    moved = false;
    reframe();
  }
  renderer.domElement.setAttribute("aria-label", stageLabel());
  dirty = true;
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
  range.style.setProperty("--fill", `${(deg / 180) * 100}%`);
  out.textContent = `${Math.round(deg)}°`;
  dirty = true;
}
let foldGoal = null;  // where the fold is easing to when the page opens the board to show something
range.addEventListener("input", () => { foldGoal = null; setFold(+range.value); });
function turn(on) {
  if (PIECES.includes(view)) pieceTurn = on;
  else if (view === "board") boardTurn = on;
  tools();
  renderer.domElement.setAttribute("aria-label", stageLabel());
  dirty = true;
}
turnBtn.addEventListener("click", () => turn(!(view === "board" ? boardTurn : pieceTurn)));

const pieceName = (side, p) => LANG === "en" ? `${side === "black" ? "Black" : "Red"} ${p.en.toLowerCase()}`
  : `${t(side === "black" ? "Black" : "Red")}${LANG === "zh-Hans" ? p[side].simp : p[side].trad}`;
const pieceOf = name => { const [side, kind] = name.split("-"); return [side, setData && setData.pieces.find(x => x.id === IDS[kind])]; };
const line2 = (side, p) => `${esc(pieceName(side, p))}<br>${esc(t("Top:"))}${SP}${esc(zh(p[side], "top"))}`;
let ghostHTML = "";
function label() {  // the piece's name as a reading stack, as on the landing page; the board and set by name
  if (view === "set") { nowEl.innerHTML = `<span class="what solo">${esc(t("The full set, ready to play"))}</span>`; return; }
  if (view === "board") { nowEl.textContent = ""; return; }
  const [side, p] = pieceOf(view);
  if (!p) { nowEl.textContent = ""; return; }
  if (!ghostHTML) ghostHTML = setData.pieces.flatMap(q => SIDES.map(s => `<span class="ghost">${line2(s, q)}</span>`)).join("");
  const d = p[side];
  nowEl.innerHTML = `<span class="sr">${esc(d.trad)}, ${esc(d.pinyin)}, ${esc(d.jyutping)}. ${esc(pieceName(side, p))}.</span>` +
    `<span class="say" lang="zh-Hant" aria-hidden="true"><span class="c"><span class="py">${esc(d.pinyin)}</span><b>${esc(d.trad)}</b>` +
    `<span class="jp">${esc(d.jyutping)}</span></span></span><span class="what" aria-hidden="true"><span>${line2(side, p)}</span>${ghostHTML}</span>`;
}
function stageLabel() {
  if (view === "set") return t("The full set, ready to play");
  if (view === "board") return t(boardTurn ? "The board, turned over to show the trays" : "The board");
  const [side, p] = pieceOf(view);
  return p ? `${pieceName(side, p)}${pieceTurn ? (LANG === "en" ? ", " : "，") + t("underside up") : ""}` : "";
}

// --- the panel ------------------------------------------------------------------------------------------------
const picker = $("picker");
for (const side of SIDES) {
  const s = document.createElement("span");
  s.className = "side-label";
  s.textContent = t(side === "black" ? "Black" : "Red");
  picker.appendChild(s);
  for (const kind of KINDS) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.view = `${side}-${kind}`;
    b.setAttribute("aria-pressed", "false");
    b.innerHTML = icon({ side, kind });
    picker.appendChild(b);
  }
}
document.querySelectorAll("[data-view]").forEach(b => b.addEventListener("click", () => { if (view !== b.dataset.view) show(b.dataset.view); }));
function marks() {
  document.querySelectorAll("[data-view]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.view === view)));
}

const themesEl = $("themes");
function themeSVG(th) {
  const [b1, b2, b3] = th.board.map(hexOf), [r1, r2, r3] = th.red.map(hexOf), [k1, k2, k3] = th.black.map(hexOf);
  const piece = (x, y, c1, c2, c3, ch) => `<circle cx="${x}" cy="${y}" r="15.5" fill="${c1}" class="o"/><circle cx="${x}" cy="${y}" r="11.5" fill="${c2}"/>` +
    `<text x="${x}" y="${y + 0.5}" fill="${c3}">${ch}</text>`;
  return `<svg viewBox="0 0 92 58" aria-hidden="true"><rect x="1" y="2" width="54" height="54" rx="7" fill="${b1}" class="o"/>` +
    `<rect x="7.5" y="8.5" width="41" height="41" rx="2" fill="${b2}"/><path d="M7.5 22.2h41M7.5 35.8h41M21.2 8.5v41M34.8 8.5v41" stroke="${b3}" stroke-width="1.7"/>` +
    piece(64, 21, r1, r2, r3, "兵") + piece(74, 39, k1, k2, k3, "卒") + "</svg>";
}
function buildThemes() {
  themesEl.innerHTML = studio.themes.map(th => `<button type="button" class="theme" data-theme="${esc(th.id)}" aria-pressed="false">` +
    `${themeSVG(th)}<span class="tn">${esc(themeName(th))}</span></button>`).join("");
  themesEl.querySelectorAll(".theme").forEach(b => b.addEventListener("click", () => {
    design.colours = themed(b.dataset.theme);
    changed();
  }));
}

const slotsEl = $("slots"), linesEl = $("lines"), swatchesEl = $("swatches"), captionEl = $("caption"), forEl = $("paletteFor");
const anyEl = $("anyColour"), warnEl = $("nozzleWarn");
const slotBtn = (g, s) => slotsEl.querySelector(`.slot[data-group="${g}"][data-slot="${s}"]`);
const slotTitle = (g, s) => {
  const b = slotBtn(g, s);
  return `${b.closest(".sgroup").querySelector("h3").textContent} · ${b.querySelector(".t").textContent}`;
};
const describe = c => {
  const e = byCode.get(c);
  return e ? `${colourName(e)} · ${e.line}` : `${t("Custom")} · ${hexOf(c)}`;
};
const paletteEl = $("palette");
// a slot opens its palette right beneath it; tapping it again closes it
slotsEl.querySelectorAll(".slot").forEach(b => b.addEventListener("click", () => {
  const g = b.dataset.group, s = +b.dataset.slot;
  if (!paletteEl.hidden && g === active.group && s === active.slot) {
    paletteEl.hidden = true;
    slots();
    return;
  }
  const y0 = b.getBoundingClientRect().top;
  select(g, s);
  bringIntoView(g);
  // moving the palette from a slot above takes its height out from over this one: scroll so the slot stays under
  // the finger (the page turns the browser's own scroll anchoring off, so every browser does exactly this)
  const dy = b.getBoundingClientRect().top - y0;
  if (Math.abs(dy) > 1) window.scrollBy({ top: dy, behavior: "instant" });
}));
function select(g, s) {
  active = { group: g, slot: s };
  const e = byCode.get(design.colours[g][s - 1]);
  if (e) browsing = e.line;
  slotBtn(g, s).after(paletteEl);
  paletteEl.hidden = false;
  palette();
  slots();
}
function slots() {
  slotsEl.querySelectorAll(".slot").forEach(b => {
    const g = b.dataset.group, s = +b.dataset.slot, c = design.colours[g][s - 1], e = byCode.get(c);
    b.querySelector(".chip").style.background = hexOf(c);
    const warn = g !== "board" && e && noFine(e.line);
    b.querySelector(".name").innerHTML = esc(describe(c)) + (warn ? ` <span class="nw">${esc(t("no 0.2 mm profile"))}</span>` : "");
    b.setAttribute("aria-expanded", String(!paletteEl.hidden && g === active.group && s === active.slot));
  });
  const match = studio.themes.find(th => GROUPS.every(g => th[g].every((c, i) => c === design.colours[g][i])));
  themesEl.querySelectorAll(".theme").forEach(b => b.setAttribute("aria-pressed", String(!!match && b.dataset.theme === match.id)));
}
function palette() {
  const { group: g, slot: s } = active, cur = design.colours[g][s - 1];
  forEl.textContent = slotTitle(g, s);
  linesEl.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.line === browsing)));
  const list = [...byCode.values()].filter(e => e.line === browsing);
  const checked = list.some(e => e.code === cur);
  swatchesEl.innerHTML = list.map((e, i) => {
    const on = e.code === cur;
    return `<button type="button" role="radio" class="sw" data-code="${e.code}" aria-checked="${on}" tabindex="${on || (!checked && i === 0) ? 0 : -1}" ` +
      `aria-label="${esc(colourName(e))}, ${esc(e.line)}" title="${esc(colourName(e))} · ${esc(e.line)} · ${e.code}" style="--c:${e.hex}"></button>`;
  }).join("");
  caption();
  anyEl.value = hexOf(cur).toLowerCase();
  anyEl.closest(".any").classList.toggle("on", cur.startsWith("#"));
  warnEl.hidden = !(g !== "board" && (noFine(browsing) || noFine(byCode.get(cur)?.line)));
}
function caption(code) {  // the colour under the pointer or focus, else the slot's own
  const c = code || design.colours[active.group][active.slot - 1], e = byCode.get(c);
  captionEl.textContent = e ? `${colourName(e)} · ${e.line} · ${e.code}` : `${t("Custom")} · ${hexOf(c)}`;
}
function buildLines() {
  linesEl.innerHTML = lines.map(l => `<button type="button" data-line="${esc(l)}" aria-pressed="false">${esc(l.replace(/^PLA /, ""))}</button>`).join("");
  linesEl.querySelectorAll("button").forEach(b => b.addEventListener("click", () => { browsing = b.dataset.line; palette(); }));
}
swatchesEl.addEventListener("click", e => {
  const b = e.target.closest(".sw");
  if (!b) return;
  design.colours[active.group][active.slot - 1] = b.dataset.code;
  changed();
  swatchesEl.querySelector(`[data-code="${b.dataset.code}"]`)?.focus({ preventScroll: true });
});
swatchesEl.addEventListener("pointerover", e => { const b = e.target.closest(".sw"); if (b && e.pointerType === "mouse") caption(b.dataset.code); });
swatchesEl.addEventListener("pointerleave", () => caption());
swatchesEl.addEventListener("focusin", e => { const b = e.target.closest(".sw"); if (b) caption(b.dataset.code); });
swatchesEl.addEventListener("focusout", () => caption());
// one tab stop for the swatches: arrows move through them and choose, as in any radio group
swatchesEl.addEventListener("keydown", e => {
  const items = [...swatchesEl.querySelectorAll(".sw")], i = items.indexOf(document.activeElement);
  if (i < 0) return;
  const cols = Math.max(1, items.filter(x => x.offsetTop === items[0].offsetTop).length);
  const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key];
  let j = step !== undefined ? Math.min(items.length - 1, Math.max(0, i + step)) : e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : null;
  if (j === null || j === i) return;
  e.preventDefault();
  items[j].click();
});
anyEl.addEventListener("input", () => {
  design.colours[active.group][active.slot - 1] = anyEl.value.toLowerCase();
  changed({ quiet: true });
});
anyEl.addEventListener("change", () => changed());

// a feature's checkbox, and bringing what it changes into view
document.querySelectorAll("[data-feature]").forEach(box => box.addEventListener("change", () => {
  const f = studio.features.find(x => x.id === box.dataset.feature);
  if (box.checked) design.off.delete(f.id); else design.off.add(f.id);
  dress(scene);
  changed();
  reveal(f);
}));
function reveal(f) {
  const kind = PIECES.includes(view) ? "piece" : view;
  if (f.model === "piece") {
    if (kind === "piece") { if (f.where === "under" && !pieceTurn) turn(true); return; }
    if (kind === "set" && f.where === "rim") return;
    pieceTurn = f.where === "under";
    show(lastOf[lastSide]);
  } else if (f.where === "under") {
    foldGoal = 0;  // both trays in view: the board open, turned over
    boardTurn = true;
    if (kind === "board") turn(true); else show("board");
  } else if (kind === "piece") {
    foldGoal = 0;
    boardTurn = false;
    show("board");
  } else if (kind === "board") {
    foldGoal = 0;
    if (boardTurn) turn(false);
  }
}
function bringIntoView(g) {  // a slot of the pieces brings a piece of that side; the board's, the board
  const kind = PIECES.includes(view) ? "piece" : view;
  if (kind === "set") return;
  if (g === "board" && kind === "piece") show("board");
  else if (g !== "board" && kind === "board") show(lastOf[g]);
  else if (g !== "board" && kind === "piece" && !view.startsWith(g + "-")) show(`${g}-${view.split("-")[1]}`);
}

function changed({ quiet = false } = {}) {
  const e = byCode.get(design.colours[active.group][active.slot - 1]);
  if (e) browsing = e.line;  // a theme can move the open slot to another line
  paint();
  slots();
  palette();
  if (!quiet) save();
}
function apply(d) {
  design = { colours: d.colours, off: d.off };
  const e = byCode.get(design.colours[active.group][active.slot - 1]);
  if (e) browsing = e.line;
  document.querySelectorAll("[data-feature]").forEach(b => { b.checked = !design.off.has(b.dataset.feature); });
  paint();
  dress(scene);
  slots();
  palette();
}

$("reset").addEventListener("click", () => {
  apply({ colours: themed(studio.themes[0].id), off: new Set() });
  save();
});
const copied = $("copied");
let copiedT = 0;
$("copyLink").addEventListener("click", async () => {
  save();
  let msg = t("Link copied");
  try { await navigator.clipboard.writeText(location.href); } catch (e) { msg = t("Copy the address from your browser's address bar."); }
  copied.textContent = msg;
  clearTimeout(copiedT);
  copiedT = setTimeout(() => { copied.textContent = ""; }, 4000);
});
addEventListener("hashchange", () => {  // a link to another design pasted into this tab
  const d = decode(location.hash);
  if (!d) return;
  apply(d);
  if (d.view && d.view !== view) show(d.view); else save();
});

// --- start --------------------------------------------------------------------------------------------------------
Promise.all([
  fetch(ROOT + "data/studio.json").then(r => r.json()),
  fetch(ROOT + "data/bambu-pla.json").then(r => r.json()),
  fetch(ROOT + "data/set.json").then(r => r.json()).catch(() => null),
]).then(([s, cat, d]) => {
  studio = s;
  setData = d;
  catalogue = cat;
  lines = cat.lines;
  for (const e of cat.colours) byCode.set(e.code, e);
  let stored = null;
  try { stored = localStorage.getItem(STORE); } catch (e) { /* none */ }
  const start = decode(location.hash) || decode(stored) || { colours: themed(studio.themes[0].id), off: new Set(), view: null };
  buildThemes();
  buildLines();
  apply(start);
  ready();
  if (setData) {
    picker.querySelectorAll("button").forEach(b => {
      const [side, p] = pieceOf(b.dataset.view);
      if (p) { b.setAttribute("aria-label", pieceName(side, p)); b.title = pieceName(side, p); }
    });
  }
  show(start.view || "board");
}).catch(() => failed());

(function tick() {
  requestAnimationFrame(tick);
  const k = reduced ? 1 : 0.12;  // the turn eases toward its target, or jumps there for reduced motion
  for (const [obj, axis, target] of [[pieceHolder, "x", pieceTurn ? Math.PI : 0], [boardHolder, "z", boardTurn ? Math.PI : 0]]) {
    const d = target - obj.rotation[axis];
    if (Math.abs(d) > 1e-4) { obj.rotation[axis] = Math.abs(d) < 1e-3 ? target : obj.rotation[axis] + d * k; dirty = true; }
  }
  if (foldGoal !== null) {
    const d = foldGoal - fold;
    if (Math.abs(d) < 0.5 || reduced) { setFold(foldGoal); foldGoal = null; } else setFold(fold + d * 0.12);
  }
  if (controls.update() || dirty) {
    renderer.render(scene, camera);
    dirty = false;
  }
})();
