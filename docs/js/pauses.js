// The two pauses, drawn from the real models (Alex, 2026-12-03: the diagram "more integrated with the actual 3D models",
// keeping "the precision of these diagrams as something like an engineering diagram"). A piece and the board, each cut
// through and drawn as an engineering drawing in cabinet oblique: the section face front-on and to scale, so the ruler
// beside it is true, what lies behind it drawn back up and to the right at half its depth; in the page's colors (the
// tokens, so it is in the reader's design and mode), every cut face hatched at 45 degrees, ink edges, nothing behind the
// section but the page's ground (Alex: no ghost of the part still to print). Each is printed up to a height: a pause
// button prints up to its pause, where the steel or the magnet waits over its open pocket; pressed again, it drops in
// and the print goes on over it, to the next pause or the top; an earlier pause goes straight back to it, never printing
// backwards. The ruler drags and keys a layer at a time, as before. When a figure first comes on screen its print stands
// face up, as it is played on, and turns over onto the bed, as it prints (with reduced motion it starts face down, and a
// press jumps). On a phone the frame is tighter, so the piece reads (the ruler's column narrower, the frame the print's
// own outline, the balloons steeper); a figure 600 px wide or more is drawn as it was.
//
// The blocks are docs/models/pauses.glb (src/cut_pauses.py: the CAD meshes cut as they lie on the bed, held to LR by
// tests/pauses.test.mjs). The measures and the pauses' words are the page's own, passed to draw(): its LR and its list
// of pauses (#lrSay), never copied here. One WebGL context draws both figures, each into its own canvas; it draws only
// when something changed, and is let go when no figure is near the screen and nothing moves (keeper(), below). If it
// can't run (no WebGL), draw() throws and the page keeps its own drawing.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";

const T = window.XQ_T || {}, t = s => T[s] || s;  // see src/i18n.py
const ROOT = document.documentElement.dataset.root || "";
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const coarse = () => matchMedia("(pointer: coarse)").matches;
const NS = "http://www.w3.org/2000/svg";
// cabinet oblique: what lies a millimeter behind the section is drawn half a millimeter back, up and to the right
const OB = { k: 0.5, a: 38 * Math.PI / 180 }, KC = OB.k * Math.cos(OB.a), KS = OB.k * Math.sin(OB.a);

// what each print shows: its blocks, its words, its numbered parts (each where the drawing's own cut shows it, from
// the height its layer is printed)
// (each part is shown once the layer its cut begins at is printed; `side` looks for its cut toward that end of the
// section, `at` places it from the page's measures)
const PRINTS = {
  piece: {
    title: () => t("A piece"), face: () => t("Printed top down, so the ruler starts at the bed."), blocks: ["piece"],
    parts: [
      { say: () => t("The top, printed first, face down on the bed"), on: "red-chariot-disc__cut", side: -1 },
      { say: () => t("The rim's inscription, inlaid in the top's color"), on: "red-chariot-text__cut", side: 1 },
      { say: () => t("The saying underneath, printed last"), on: "red-chariot-bottom__cut", side: 1 },
    ],
  },
  board: {
    title: () => t("The board"), face: () => t("Printed face down, so the ruler starts at the bed."), blocks: ["lid", "tray"],
    parts: [
      { say: () => t("The board's face, printed first, face down on the bed"), block: "lid", on: "board-field-B__cut", side: -1 },
      // the point's lines at the floor of its open pocket, a quarter of the way out along one arm (the strip runs along
      // the diagonal, so an arm runs at 45 degrees to it); gone once the disc is in
      { say: () => t("The point's lines, seen from behind"), block: "lid", at: lr => { const d = lr.board.lid.disc; return [d[2] / 4, d[2] / 4, d[0]]; }, until: "board-disc" },
      { say: () => t("The move guide inside the lid"), block: "lid", on: "board-guide__cut", side: 1 },
      // the well's floor, halfway along the part of it the strip holds
      { say: () => t("A piece's well, its character's lineage on the floor"), block: "tray", at: (lr, e) => { const w = lr.board.tray.well; return [(w[2] + e.u[1]) / 2, e.v[1] / 5, w[0]]; } },
    ],
  },
};
const NAMES = { lid: () => t("The lid"), tray: () => t("The other half") };

// --- the page's colors, read through a probe and back as pixels (color-mix() and light-dark() too) ---------------------
function tokens(host) {
  const probe = document.createElement("span"), c = document.createElement("canvas");
  probe.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
  host.append(probe);
  c.width = c.height = 1;
  const x = c.getContext("2d", { willReadFrequently: true });
  const read = name => {
    probe.style.color = `var(${name})`;
    x.clearRect(0, 0, 1, 1); x.fillStyle = getComputedStyle(probe).color; x.fillRect(0, 0, 1, 1);
    const d = x.getImageData(0, 0, 1, 1).data;
    return [d[0] / 255, d[1] / 255, d[2] / 255];
  };
  const K = Object.fromEntries(["--act", "--case", "--face", "--on-face", "--ink", "--ground", "--pz-steel", "--pz-nickel", "--drawn"].map(n => [n, read(n)]));
  probe.remove();
  const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  // the inner lines and the hatching in the darker of the drawn ink and the ground; the outline in the ink that reads on
  // the ground, so a print in a color near the ground's (a dark case in dark mode) still has its edge
  K.dark = lum(K["--drawn"]) < lum(K["--ground"]) ? K["--drawn"] : K["--ground"].map(v => v * 0.85);
  K.light = lum(K["--drawn"]) < lum(K["--ground"]) ? K["--ground"] : K["--drawn"];
  K.outline = K["--ink"];
  K.lum = lum;
  return K;
}
// which token a part is drawn in, as the page's drawings draw it: the piece's body --act, its top --on-face, its glyph
// --ink; the board's body --case, its field --face, its lines --on-face; the metals their own
function tokenOf(name) {
  if (name === "steel") return "--pz-steel";
  if (name === "magnet") return "--pz-nickel";
  if (/body/.test(name)) return name.startsWith("board") ? "--case" : "--act";
  if (/field|lineage|guide/.test(name)) return "--face";
  if (/glyph/.test(name)) return "--ink";
  return "--on-face";
}

// --- the drawing's shaders: flat fills toned a little by facing; every cut face (the section, and the layer being
// printed, which is the solid's own back faces where the layer has cut it open) the part's color hatched in screen space;
// a pass of normals and part ids from which the edges are drawn
const VS = `
#include <common>
#include <clipping_planes_pars_vertex>
varying vec3 vN;
void main() {
  #include <begin_vertex>
  #include <project_vertex>
  #include <clipping_planes_vertex>
  vN = normalize(normalMatrix * normal);
}`;
const FS = `
#include <clipping_planes_pars_fragment>
uniform vec3 base, ink, capN, L; uniform float isCut, pass, id, px;
varying vec3 vN;
void main() {
  #include <clipping_planes_fragment>
  // a cap wins over a neighbor's face on the same plane (the body's underside on the face's top)
  gl_FragDepth = gl_FragCoord.z - (gl_FrontFacing ? 0.0 : 2e-5);
  bool cap = isCut > 0.5 || !gl_FrontFacing;
  vec3 n = isCut > 0.5 ? normalize(vN) : (gl_FrontFacing ? normalize(vN) : capN);
  if (pass > 0.5) { gl_FragColor = vec4(n * 0.5 + 0.5, (id + (cap ? (gl_FrontFacing ? 64.0 : 128.0) : 0.0)) / 255.0); return; }
  vec3 c = base;
  if (cap) c = mix(base, ink, 0.26 * step(mod(gl_FragCoord.x + gl_FragCoord.y, 7.0 * px), 1.15 * px));
  else c = base * (0.45 + 0.55 * (0.55 + 0.6 * max(dot(n, L), 0.0)));
  gl_FragColor = vec4(c, 1.0);
}`;
const EDGE_FS = `
uniform sampler2D tNormal, tDepth; uniform vec2 texel; uniform vec3 ink, outline; uniform float dth;
varying vec2 vUv;
// 1 where a neighbor is another part or the ground, a fold or a step in depth (never across a cap: its depth isn't its
// own); 2 where it is the ground (the outline)
float differs(vec4 a, float da, vec2 uv) {
  vec4 b = texture2D(tNormal, uv); float db = texture2D(tDepth, uv).r;
  if (abs(a.a - b.a) > 0.5 / 255.0) return (a.a == 0.0 || b.a == 0.0) ? 2.0 : 1.0;
  if (a.a == 0.0) return 0.0;
  if (dot(a.xyz * 2.0 - 1.0, b.xyz * 2.0 - 1.0) < 0.82) return 1.0;
  if (floor(a.a * 255.0 + 0.5) < 64.0 && abs(da - db) > dth) return 1.0;
  return 0.0;
}
void main() {
  vec4 a = texture2D(tNormal, vUv); float da = texture2D(tDepth, vUv).r;
  float e = max(max(differs(a, da, vUv + vec2(texel.x, 0.0)), differs(a, da, vUv - vec2(texel.x, 0.0))),
                max(differs(a, da, vUv + vec2(0.0, texel.y)), differs(a, da, vUv - vec2(0.0, texel.y))));
  gl_FragColor = e > 1.5 ? vec4(outline, 1.0) : vec4(ink, e);
}`;
const QUAD_VS = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// the print as a timeline, p from 0 to 1: printing up to each pause, the pause (the metal over its pocket), the metal
// dropping in, on to the top
function timeline(pauses, top) {
  const seg = [];
  let z = 0;
  for (const s of pauses) { seg.push({ kind: "print", z0: z, z1: s.h, w: (s.h - z) * 0.32 }, { kind: "hold", k: s.k, w: 0.4 }, { kind: "drop", k: s.k, w: 0.45 }); z = s.h; }
  seg.push({ kind: "print", z0: z, z1: top, w: (top - z) * 0.32 + 0.15 });
  const total = seg.reduce((a, s) => a + s.w, 0);
  const at = p => {
    let r = Math.max(0, Math.min(1, p)) * total, zz = 0;
    const drop = Object.fromEntries(pauses.map(s => [s.k, -1]));  // -1 not yet, 0 over its pocket, 1 in
    for (const s of seg) {
      const f = Math.min(1, r / s.w);
      if (s.kind === "print") zz = s.z0 + (s.z1 - s.z0) * Math.max(0, f);
      else if (r > 0) drop[s.k] = s.kind === "hold" ? 0 : f;
      if (r <= s.w) break;
      r -= s.w;
    }
    return { z: zz, drop };
  };
  // where each pause holds (its metal over its pocket), as p
  const holds = Object.fromEntries(pauses.map(s => { let a = 0; for (const g of seg) { if (g.kind === "hold" && g.k === s.k) break; a += g.w; } return [s.k, (a + 0.02) / total]; }));
  // p for a height the ruler sets: on the print segment that reaches it
  const ofZ = z => { let a = 0; for (const g of seg) { if (g.kind === "print" && z <= g.z1 + 1e-6 && z >= g.z0 - 1e-6) return (a + g.w * (g.z1 > g.z0 ? (z - g.z0) / (g.z1 - g.z0) : 1)) / total; a += g.w; } return 1; };
  return { at, holds, ofZ };
}
// how a press takes the print from p to p: on, it prints there, longer the farther it goes; back, it never prints
// backwards but stands there at once, the drawing dipped out and in round the change (a cut with reduced motion)
function course(from, to, still) {
  if (to < from - 1e-6) return { back: true, dur: 0, dip: still ? 0 : 260 };
  return { back: false, dur: still ? 0 : Math.min(2600, 350 + (to - from) * 5200), dip: 0 };
}

// the figures' WebGL context, held only while it is wanted (the page draws the piece taken apart with another): made when
// a figure must be drawn; let go a while after no figure is near the screen and nothing moves, the figures keeping their
// last copies (each figure's own resources freed first, then the context lost through WEBGL_lose_context, so it holds
// nothing); restored when one comes back. Always the same canvas and context: WebKit counts a lost context as live till
// it is collected, so a fresh one each time would soon reach its cap of 16 and take the page's other. One the browser
// drops is let go too and taken back when the browser restores it; every wait has a deadline, after which the canvas is
// given up and a fresh one made, so a figure never stays stale. make(canvas) gives a renderer (on that canvas, or a new
// one) or throws; free() frees the figures' resources from it; held() says something wants it; wait(f, ms) runs f later
// and gives a way to cancel it; changed(live) hears it come and go; ready() is told when it is back without being asked
function keeper({ make, free, held, wait, idle, changed, ready }) {
  // state: "" (live, or none yet), "losing" (we lost it, its event not yet seen), "parked" (lost by us), "restoring"
  // (asked back), "dropped" (lost by the browser)
  let r = null, canvas = null, ext = null, state = "", want = false, cancel = null, deadline = null;
  const until = () => {
    deadline?.();
    deadline = wait(() => { deadline = null; if (state && state !== "parked") { canvas = ext = null; state = ""; want = false; ready(); } }, 1500);
  };
  const restore = () => { state = "restoring"; ext.restoreContext(); until(); };
  const take = c => {
    try { r = make(c); canvas = r.domElement; ext = r.getContext().getExtension("WEBGL_lose_context"); } catch (e) { r = null; canvas = ext = null; throw e; }
    changed(true);
  };
  const adopt = c => {
    c.addEventListener("webglcontextlost", e => {
      e.preventDefault();  // always: a context whose loss isn't prevented can't be restored
      if (c !== canvas) return;
      if (state === "losing") { state = "parked"; deadline?.(); deadline = null; if (want) { want = false; restore(); } return; }
      // dropped by the browser: let go, and taken back when it restores it (or, past the deadline, made afresh)
      if (r) { free(); r.dispose(); r = null; changed(false); }
      state = "dropped"; until();
    });
    c.addEventListener("webglcontextrestored", () => {
      if (c !== canvas) return;
      deadline?.(); deadline = null; state = "";
      try { take(c); } catch (e) { /* made afresh when next wanted */ }
      ready();
    });
  };
  const off = () => {
    cancel?.(); cancel = null;
    if (!r) return;
    const gone = r.getContext().isContextLost();  // dropped under us, its event still on its way
    free(); r.dispose(); r = null; changed(false);  // dispose() first: three's own listeners are gone before the context
    if (gone) { state = "dropped"; until(); } else if (ext) { state = "losing"; until(); ext.loseContext(); } else canvas = null;
  };
  return {
    get live() { return !!r; },
    get pending() { return !!state; },
    get() {
      if (r) return r;
      if (state === "parked") restore();
      else if (state === "losing") want = true;
      if (state) return null;
      take(null); adopt(canvas);
      return r;
    },
    settle() {
      if (!r || held()) { cancel?.(); cancel = null; return; }
      if (!cancel) cancel = wait(() => { cancel = null; if (!held()) off(); }, idle);
    },
  };
}

const loader = new GLTFLoader();
let blocks = null;
const model = () => blocks || (blocks = new Promise((ok, fail) => loader.load(`${ROOT}models/pauses.glb`, g => ok(g.scene), undefined, fail)));

// --- the drawing's overlay, updated in place (2026-12-03: written again as markup every frame of a move, it was a
// parse, a style for every element and a layout each frame, half the main thread while the page scrolled on a phone):
// each frame's overlay is a list of nodes (tag, attributes, text or children), laid on the svg's own; an element is made
// only where its place is new or another tag's, and an attribute or a text is written only when it changed
const N = (t, a, c) => ({ t, a, c });
function patch(parent, nodes) {
  const kids = parent.children;
  nodes.forEach((n, i) => {
    let e = kids[i];
    if (!e || e.tagName !== n.t) {
      const x = document.createElementNS(NS, n.t);
      if (e) parent.replaceChild(x, e); else parent.appendChild(x);
      e = x;
    }
    const was = e.xqA || (e.xqA = {});
    for (const k in n.a) if (was[k] !== n.a[k]) { e.setAttribute(k, n.a[k]); was[k] = n.a[k]; }
    for (const k in was) if (!(k in n.a)) { e.removeAttribute(k); delete was[k]; }
    if (Array.isArray(n.c)) patch(e, n.c);
    else {
      const c = n.c === undefined ? "" : String(n.c);
      if (e.xqC !== c) { e.xqC = c; if (/[&<]/.test(c)) e.innerHTML = c; else e.textContent = c; }  // a name may carry markup
    }
  });
  while (kids.length > nodes.length) parent.lastElementChild.remove();
}

/**
 * Draw the piece's and the board's pauses into root. lr: the page's measures (print.html's LR); say: the page's
 * pauses ({what, k, h, mm, name, words}, from its own list). Throws where WebGL can't run.
 */
export async function draw(root, { lr, say }) {
  const figs = [], near = new Set(), owed = new Set();
  let raf = 0, retry = 0, tries = 0;
  const keep = keeper({
    make(canvas) {
      const r = new THREE.WebGLRenderer({ canvas: canvas || document.createElement("canvas"), antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: false });
      r.setClearColor(0x000000, 0);
      r.localClippingEnabled = true;
      r.autoClear = false;
      // the screen's output space the same as the normals' target's: the shaders write their colors as they are (no
      // conversion chunk), so nothing drawn changes, but three.js no longer looks every part's program up again at each
      // switch between the two passes (2026-12-03: a fifth of a frame's script on a phone)
      r.outputColorSpace = THREE.LinearSRGBColorSpace;
      return r;
    },
    free: () => { for (const f of figs) f.free(); },
    held: () => near.size > 0 || !!raf || figs.some(f => f.busy()),
    wait: (f, ms) => { const id = setTimeout(f, ms); return () => clearTimeout(id); },
    idle: 2000,
    changed: live => { root.dataset.gl = live ? "on" : "off"; },
    // back without a figure asking (the browser restored it, or a deadline passed): draw what is near or owed
    ready: () => { for (const f of figs) if (near.has(f) || owed.has(f)) redraw(f); keep.settle(); },
  });
  keep.get();  // where WebGL can't run this throws, and the page keeps its list
  const src = await model();
  const meta = {};
  src.traverse(o => { if (o.userData && o.userData.u) meta[o.name] = o.userData; });
  const dpr = () => Math.min(devicePixelRatio || 1, coarse() ? 1.5 : 2);
  let K = tokens(root);
  const box = () => figs.reduce((a, f) => [Math.max(a[0], f.W), Math.max(a[1], f.H)], [1, 1]), size = new THREE.Vector2();
  // one context: each figure drawn in turn into the corner of its canvas, and copied into the figure's own. With none, a
  // figure away from the screen is owed its paint till it comes back (a change there doesn't wake one); one near it gets
  // one made, or, where none can be, keeps its copy and is tried again a little later
  function paint(f) {
    if (!f.W || !f.H) return;
    if (!keep.live && !near.has(f)) { owed.add(f); return; }
    let r = null;
    try { r = keep.get(); } catch (e) { /* tried again below */ }
    if (!r || r.getContext().isContextLost()) {
      // being restored: drawn when it's back (ready); none could be made: tried again a little later
      owed.add(f);
      if (!keep.pending && !retry && tries < 5) retry = setTimeout(() => { retry = 0; tries++; for (const g of owed) if (near.has(g)) redraw(g); }, 500 * 2 ** tries);
      return;
    }
    // sized for the larger figure (a renderer made again on the kept canvas starts at its own size and a ratio of 1)
    const gl = r.domElement, [bw, bh] = box(), p = dpr();
    if (r.getPixelRatio() !== p || r.getSize(size).x !== bw || size.y !== bh) { r.setPixelRatio(p); r.setSize(bw, bh, false); }
    r.setViewport(0, 0, f.W, f.H); r.setScissor(0, 0, f.W, f.H); r.setScissorTest(true);
    f.render(r);
    r.setScissorTest(false);
    const c = f.canvas, w = Math.round(f.W * p), h = Math.round(f.H * p);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const x = c.getContext("2d");
    x.clearRect(0, 0, w, h);
    x.drawImage(gl, 0, gl.height - h, w, h, 0, 0, w, h);
    owed.delete(f); tries = 0;
  }
  const dirty = new Set();
  const redraw = f => { dirty.add(f); if (!raf) raf = requestAnimationFrame(() => { raf = 0; for (const g of dirty) { g.frame(); paint(g); } dirty.clear(); keep.settle(); }); };
  for (const what of ["piece", "board"]) figs.push(figure(what, () => keep.settle()));
  root.classList.add("pz-on");
  // the page's colors change with the mode and the reader's design
  const recolor = () => { K = tokens(root); for (const f of figs) { f.recolor(); redraw(f); } };
  addEventListener("xqdesign:change", recolor);
  new MutationObserver(recolor).observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme"] });
  matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", recolor);
  new ResizeObserver(() => { for (const f of figs) if (f.relayout()) redraw(f); }).observe(root);
  // on screen: a figure coming back has its context restored and what it missed paid (its copy shows meanwhile). The
  // screen itself, no margin: on a phone the chapter is short enough that a margin would keep a figure near from top
  // to bottom, and the context would never go
  const seen = new IntersectionObserver(es => {
    for (const e of es) { const f = figs.find(g => g.stage === e.target); if (e.isIntersecting) near.add(f); else near.delete(f); }
    for (const f of near) if (!keep.live || owed.has(f)) redraw(f);
    keep.settle();
  });
  for (const f of figs) seen.observe(f.stage);
  for (const f of figs) { f.relayout(); redraw(f); }
  return { figures: figs, redraw };

  // --- one print's figure (settle: told when it stops moving) ------------------------------------------------------------
  function figure(what, settle) {
    const P = PRINTS[what], top = lr[what].h, stops = say.filter(s => s.what === what);
    // the metal for each pause, from the page's measures: where it lies, how big, which block, at which pockets
    const pauses = stops.map(s => {
      const M = what === "piece" ? (s.k.endsWith("disc") ? { z: lr.piece.steel, pocket: lr.piece.disc, metal: "steel", block: "piece" } : { z: lr.piece.magnet, pocket: lr.piece.mag, metal: "magnet", block: "piece" })
        : s.k.endsWith("disc") ? { z: lr.board.lid.steel, pocket: lr.board.lid.disc, metal: "steel", block: "lid" } : { z: lr.board.tray.magnet, pocket: lr.board.tray.mag, metal: "magnet", block: "tray" };
      const e = meta[M.block], rr = M.z[2];
      // the block's own pocket, at its point, which the section cuts through
      const at = [[0, 0]];
      return { ...s, ...M, r: rr, at };
    });
    const line = timeline(pauses, top);
    // the markup: its title and how it lies, the drawing, the pauses, their words, its numbered parts
    const el = document.createElement("figure");
    el.className = "pz-fig"; el.dataset.what = what;
    el.innerHTML = `<figcaption class="pz-head"><b class="pz-title">${P.title()}</b><span class="pz-face">${P.face()}</span></figcaption>` +
      (what === "board" ? `<div class="pz-where"><svg class="pz-loc" aria-hidden="true" focusable="false"></svg><p class="pz-wtext">${t("A strip of each half, cut through one point. The board prints face down, so you look down on its back, as the nozzle does.")}</p></div>` : "") +
      `<div class="pz-stage"><canvas class="pz-c" role="img" aria-label="${t("Each print cut through its middle, printed up to the height on the ruler")}"></canvas><svg class="pz-svg" aria-hidden="true" focusable="false"></svg><span class="pz-grip" aria-hidden="true"></span></div>` +
      `<div class="seg pz-stops" role="group" aria-label="${t("Pauses")}">${stops.map(s => `<button type="button" data-k="${s.k}" aria-pressed="false"><b>${s.mm}</b><span>${s.name}</span></button>`).join("")}</div>` +
      `<p class="pz-say" aria-live="polite"></p>` +
      `<ol class="pz-key">${P.parts.map((q, i) => `<li data-n="${i + 1}"><span class="pz-n" aria-hidden="true">${i + 1}</span>${q.say()}</li>`).join("")}</ol>`;
    root.append(el);
    const canvas = el.querySelector(".pz-c"), svg = el.querySelector(".pz-svg"), stage = el.querySelector(".pz-stage"), grip = el.querySelector(".pz-grip");
    const slider = document.createElement("input");
    Object.assign(slider, { type: "range", min: 0, max: top, step: 0.1, className: "pz-range" });
    slider.setAttribute("aria-label", t("Each print cut through its middle, printed up to the height on the ruler"));
    stage.before(slider);
    const stopBtns = [...el.querySelectorAll(".pz-stops button")], sayEl = el.querySelector(".pz-say");
    const keyItems = P.parts.map((q, i) => el.querySelector(`.pz-key li[data-n="${i + 1}"]`));

    // the scene: each block in its frame (u, v, print z) turned into three's (x = u, y = z, z = -v); the board's two
    // side by side on a wide screen, one over the other on a narrow one; each printed up to z by its own plane
    const scene = new THREE.Scene(), world = new THREE.Group(); scene.add(world);
    const place = {}, mats = [], capUp = new THREE.Vector3();
    let ids = 1;
    const mat = (name, cut, plane) => {
      const m = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, clipping: true, side: THREE.DoubleSide,
        uniforms: { base: { value: new THREE.Vector3() }, ink: { value: new THREE.Vector3() }, capN: { value: capUp },
          L: { value: new THREE.Vector3(-0.45, 0.75, 0.5).normalize() }, isCut: { value: cut ? 1 : 0 }, pass: { value: 0 },
          id: { value: 1 }, px: { value: 1 } } });
      if (plane) m.clippingPlanes = [plane];
      m.userData.token = tokenOf(name);
      mats.push(m);
      return m;
    };
    const partIds = new Map(), mesh = (geo, name, cut, plane) => {
      if (!partIds.has(name)) partIds.set(name, (ids++ % 60) + 1);
      const m = new THREE.Mesh(geo, mat(name, cut, plane)); m.frustumCulled = false; m.material.uniforms.id.value = partIds.get(name);
      return m;
    };
    for (const b of P.blocks) {
      const e = meta[b], holder = new THREE.Group(), turn = new THREE.Group(), inner = new THREE.Group(), g = new THREE.Group();
      g.rotation.x = -Math.PI / 2;  // (u, v, z) -> (u, z, -v)
      inner.add(g); turn.add(inner); holder.add(turn); world.add(holder);
      const plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), top);
      src.getObjectByName(b).children.forEach(o => {
        const name = o.name.replace(/__cut$/, ""), cut = o.name.endsWith("__cut");
        // the CAD meshes come without normals: smooth round a curve, sharp at a crease (30 degrees)
        if (!o.userData.creased) { o.geometry = toCreasedNormals(o.geometry, Math.PI / 6); o.userData.creased = true; }
        g.add(mesh(o.geometry, name, cut, plane));
      });
      place[b] = { e, holder, turn, inner, plane, off: [0, 0] };
    }
    // the metal: a cylinder at its measures over each pocket the block holds; the one the section crosses cut in half
    const metal = [];
    for (const s of pauses) for (const [u, v] of s.at) {
      const h = s.z[1] - s.z[0], half = v === 0, g = new THREE.Group();
      g.add(mesh(new THREE.CylinderGeometry(s.r, s.r, h, 96, 1, false, half ? Math.PI / 2 : 0, half ? Math.PI : Math.PI * 2), s.metal, false, null));
      if (half) g.add(mesh(new THREE.PlaneGeometry(2 * s.r, h), s.metal, true, null));
      g.userData = { k: s.k, u, v, y0: (s.z[0] + s.z[1]) / 2, h, lift: Math.min(s.pocket[1] - s.pocket[0] + 1.1, 3.2) };
      place[s.block].inner.add(g); metal.push(g);
    }
    const recolor = () => {
      for (const m of mats) {
        const base = K[m.userData.token];
        m.uniforms.base.value.set(...base);
        m.uniforms.ink.value.set(...(K.lum(base) < 0.3 ? K.light : K.dark));  // the hatching reads on a dark part too
      }
      quad.material.uniforms.ink.value.set(...K.dark); quad.material.uniforms.outline.value.set(...K.outline);
    };
    // the edges: a pass of normals and ids with its depth, then the ink over the color where they change
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: QUAD_VS, fragmentShader: EDGE_FS,
      depthTest: false, depthWrite: false, transparent: true, uniforms: { tNormal: { value: null }, tDepth: { value: null },
        texel: { value: new THREE.Vector2() }, ink: { value: new THREE.Vector3() }, outline: { value: new THREE.Vector3() }, dth: { value: 0.004 } } }));
    quad.frustumCulled = false;
    const qScene = new THREE.Scene(), qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); qScene.add(quad);
    let rt = null;
    recolor();

    // --- the layout: the camera, an oblique projection fitted to the blocks, the canvas's size --------------------------
    // (on a phone the frame is tighter, so the print reads: the ruler's column narrower, the frame the blocks' own
    // outline and not their boxes, and the balloons steeper, with just the room they take. RU: the ruler's u on each
    // block; TW, the thumb's width; BX and BY, a balloon's offset from its part)
    let camera = null, W = 0, H = 0, unit = 1, stack = false, phone = false, TW = 46, BX = 22, BY = 22;
    const RU = {};
    function relayout() {
      const w = stage.clientWidth;
      if (!w || w === W && camera) return false;
      W = w; phone = w < 600; stack = what === "board" && w < 700;
      let x = 0, y = 0;
      for (const b of P.blocks) {
        const e = place[b].e;
        place[b].off = stack ? [-e.u[0], y] : [x - e.u[0], 0];
        place[b].holder.position.set(place[b].off[0], place[b].off[1], 0);
        if (stack) y -= top + (e.v[1] - e.v[0]) * KS + 10 + 3.2; else x += e.u[1] - e.u[0] + 9 + (e.v[1] - e.v[0]) * KC;
      }
      // the extent: each block's corners (on a phone, its outline), and the metal over its pocket, as the projection
      // places them
      const pts = [];
      for (const b of P.blocks) {
        const { e, off } = place[b];
        if (phone) { const o = outline(b); pts.push([off[0] + o.x0, off[1]], [off[0] + o.x1, off[1] + top + KS * o.v1]); }
        else for (const u of e.u) for (const v of e.v) for (const z of [0, top]) pts.push([off[0] + u + KC * v, off[1] + z + KS * v]);
      }
      for (const g of metal) { const o = place[pauses.find(s => s.k === g.userData.k).block].off, d = g.userData; pts.push([o[0] + d.u + KC * d.v, o[1] + d.y0 + d.lift + d.h / 2 + KS * d.v]); }
      const X0 = Math.min(...pts.map(q => q[0])), X1 = Math.max(...pts.map(q => q[0])), Y0 = Math.min(...pts.map(q => q[1])), Y1 = Math.max(...pts.map(q => q[1]));
      const pad = { l: phone ? 66 : 92, r: what === "board" ? 16 : phone ? 6 : 150, t: stack ? 34 : 16, b: what === "board" || phone ? 42 : 20 };
      const cap = what === "piece" ? 40 : stack ? 16 : 22;
      unit = Math.min((W - pad.l - pad.r) / (X1 - X0), cap);  // CSS px a mm
      [TW, BX, BY] = phone ? [38, 12, 26] : [46, 22, 22];
      for (const b of P.blocks) RU[b] = place[b].e.u[0] - 16 / unit;
      if (phone) {
        // the thumb at the stage's edge, the ruler 4 px past it, then a gap to the print that keeps the pause marks (to
        // the ruler + 11 px) and each balloon on the left clear of the print and of the marks; a balloon on the right
        // inside the stage, by the scale
        const rx = TW + 4, parts = P.parts.map(q => {
          const b = q.block || P.blocks[0], [u, v] = q.at ? q.at(lr, place[b].e) : anchorOf(b, q.on, q.side);
          return { b, x: place[b].off[0] + u + KC * v, dir: u > 0 ? 1 : -1 };
        });
        let gap = 14;
        for (let i = 0; i < 6; i++) {
          pad.l = rx + gap; pad.r = 4;
          unit = Math.min((W - pad.l - pad.r) / (X1 - X0), cap);
          for (const a of parts) if (a.dir > 0) unit = Math.min(unit, (W - pad.l - BX - 11) / (a.x - X0));
          const need = Math.max(gap, ...parts.filter(a => a.dir < 0).map(a => 13 + BX + 11 - (a.x - X0) * unit));
          if (need < gap + 0.5) break;
          gap = need;
        }
        for (const b of P.blocks) RU[b] = X0 - place[b].off[0] - gap / unit;
      }
      grip.style.width = phone ? `${Math.max(44, TW + 8)}px` : "";
      H = Math.round((Y1 - Y0) * unit + pad.t + pad.b);
      const cx = X0 - pad.l / unit, cy = Y1 + pad.t / unit;
      camera = new THREE.OrthographicCamera(cx, cx + W / unit, cy, cy - H / unit, 1, 400);
      camera.position.set(0, 0, 200); camera.updateMatrixWorld(true); camera.updateProjectionMatrix();
      camera.projectionMatrix.multiply(new THREE.Matrix4().set(1, 0, -KC, -200 * KC, 0, 1, -KS, -200 * KS, 0, 0, 1, 0, 0, 0, 0, 1));
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      canvas.style.width = W + "px"; canvas.style.height = H + "px"; stage.style.height = H + "px";
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.style.width = W + "px"; svg.style.height = H + "px";
      const p = dpr(), rw = Math.round(W * p), rh = Math.round(H * p);
      rt?.dispose(); rt = new THREE.WebGLRenderTarget(rw, rh, { type: THREE.UnsignedByteType });
      rt.depthTexture = new THREE.DepthTexture(rw, rh); rt.depthTexture.type = THREE.UnsignedIntType;
      quad.material.uniforms.tNormal.value = rt.texture; quad.material.uniforms.tDepth.value = rt.depthTexture; quad.material.uniforms.texel.value.set(1 / rw, 1 / rh);
      for (const m of mats) m.uniforms.px.value = p;
      if (what === "board") locator();
      return true;
    }
    // a block's outline as the projection draws it, from its own vertices: its least and greatest x, its greatest depth
    const outlines = new Map();
    function outline(b) {
      if (!outlines.has(b)) {
        let x0 = Infinity, x1 = -Infinity, v1 = 0;
        for (const c of src.getObjectByName(b).children) {
          const p = c.geometry.attributes.position;
          for (let i = 0; i < p.count; i++) { const x = p.getX(i) + KC * p.getY(i); x0 = Math.min(x0, x); x1 = Math.max(x1, x); v1 = Math.max(v1, p.getY(i)); }
        }
        outlines.set(b, { x0, x1, v1 });
      }
      return outlines.get(b);
    }
    // a point of a block on the screen (CSS px), as the block now stands
    const v3 = new THREE.Vector3();
    const scr = (b, u, v, z) => { v3.set(u, z, -v); place[b].inner.localToWorld(v3); v3.project(camera); return [(v3.x + 1) / 2 * W, (1 - v3.y) / 2 * H]; };

    // --- the state: the height printed to, each metal's place, the turn ---------------------------------------------------
    let state = { z: top, drop: Object.fromEntries(pauses.map(s => [s.k, 1])) }, turn = 1, pNow = 1;
    const ease = x => x * x * (3 - 2 * x);
    function frame() {
      if (!camera) return;
      const { z, drop } = state;
      for (const b of P.blocks) {
        const { e, turn: tg, plane, off } = place[b];
        // the turn: about the block's own middle, in the drawing's plane, drawn in a little as it goes over so its corners
        // stay in the drawing's room
        const cu = (e.u[0] + e.u[1]) / 2, ch = top / 2, th = Math.PI * (1 - ease(turn)), k = 1 - 0.45 * Math.sin(Math.PI * ease(turn)) ** 0.6;
        tg.position.set(cu, ch, 0);
        tg.rotation.set(0, 0, th);
        tg.scale.setScalar(k);
        tg.children[0].position.set(-cu, -ch, 0);
        tg.updateMatrixWorld(true);
        plane.constant = turn < 1 ? 1e3 : off[1] + z - 1e-3;  // turning, the whole print; on the bed, up to the layer
      }
      for (const g of metal) {
        const d = turn < 1 ? 1 : drop[g.userData.k] ?? 1;
        g.visible = d >= 0;
        g.position.set(g.userData.u, g.userData.y0 + g.userData.lift * (1 - Math.max(0, d) ** 2), -g.userData.v);
      }
      overlay();
    }
    function render(r) {
      world.updateMatrixWorld(true);
      capUp.set(0, 1, 0).transformDirection(camera.matrixWorldInverse);
      world.traverse(o => { if (o.isMesh) o.material.uniforms.pass.value = 1; });
      r.setRenderTarget(rt); r.setViewport(0, 0, W, H); r.setClearColor(0x000000, 0); r.clear(); r.render(scene, camera);
      world.traverse(o => { if (o.isMesh) o.material.uniforms.pass.value = 0; });
      r.setRenderTarget(null); r.setViewport(0, 0, W, H); r.clear(); r.render(scene, camera); r.render(qScene, qCam);
    }

    // --- the overlay: the ruler and the bed, the layer and its height, the nozzle, the metal's names, the parts' numbers
    function overlay() {
      const { z, drop } = state, at = turn < 1 ? null : pauses.find(s => drop[s.k] === 0 || (drop[s.k] > 0 && drop[s.k] < 1));
      const f1 = n => (Math.round(n * 10) / 10).toFixed(1);
      const o = [];
      if (turn >= 1) {
        const rulers = stack ? P.blocks : [P.blocks[0]];
        for (const b of rulers) {
          const u = RU[b], last = stack ? b : P.blocks[P.blocks.length - 1];
          const [x0, yb] = scr(b, u, 0, 0), [, yt] = scr(b, u, 0, 9), [bx, by] = scr(last, place[last].e.u[1], 0, 0);
          const sc = [N("path", { d: `M${x0} ${yb}V${yt}` })];
          for (let i = 0; i <= 45; i++) {
            const [, py] = scr(b, u, 0, i / 5);
            sc.push(N("path", { class: i % 5 ? "mi" : "ma", d: `M${x0} ${py}h${i % 5 ? -5 : -10}` }));
            if (i % 15 === 0 && Math.abs(i / 5 - z) * unit > 16) sc.push(N("text", { x: `${x0 - 14}`, y: `${py + 4}` }, `${i / 5}`));
          }
          for (const s of pauses.filter(s => stack ? s.block === b : true)) sc.push(N("path", { class: `pz-mark${at && at.k === s.k ? " on" : ""}`, d: `M${x0 + 2} ${scr(b, u, 0, s.h)[1]}l9 -5v10z` }));
          o.push(N("g", { class: "pz-scale" }, sc), N("path", { class: "pz-bed", d: `M${x0} ${yb}H${bx + 4}` }));
          const [, ly] = scr(b, u, 0, z), [ex] = scr(last, place[last].e.u[1], 0, z);
          o.push(N("g", { class: "pz-layer" }, [N("path", { class: "ln", d: `M${x0} ${ly}H${ex}` }),
            N("rect", { class: "thumb", x: `${x0 - 4 - TW}`, y: `${ly - 12}`, width: `${TW}`, height: "24", rx: "12" }),
            N("path", { class: "grip", d: `M${x0 - 4} ${ly}l-6 -5v10z` }), N("text", { class: "pz-z", x: `${x0 - 4 - TW / 2}`, y: `${ly + 4.5}` }, f1(z))]));
        }
        // the metal's names, from each pocket on the section: out to the right of the piece (on a phone, down past the
        // bed), down past the bed under each strip, with the strip's name
        for (const s of pauses) {
          if (z <= s.pocket[0] + 0.05) continue;
          const on = at && at.k === s.k ? " on" : "", b = s.block, e = place[b].e, zz = (s.pocket[0] + s.pocket[1]) / 2, [, by] = scr(b, 0, 0, 0);
          if (what === "piece" && !phone) {
            const [ax, ay] = scr(b, s.r * 0.55, 0, zz), [rx] = scr(b, e.u[1], e.v[1], zz);
            o.push(N("path", { class: `pz-lead${on}`, d: `M${ax} ${ay}H${rx + 14}` }), N("circle", { class: `pz-dot${on}`, cx: `${ax}`, cy: `${ay}`, r: "3" }),
              N("text", { class: `pz-tag${on}`, x: `${rx + 18}`, y: `${ay + 5}` }, s.name));
          } else {
            const left = what === "piece" && s.metal === "magnet", [ax, ay] = scr(b, what === "piece" ? (left ? -0.55 : 0.6) * s.r : 0, 0, zz);
            o.push(N("path", { class: `pz-lead${on}`, d: `M${ax} ${ay}V${by + 14}` }), N("circle", { class: `pz-dot${on}`, cx: `${ax}`, cy: `${ay}`, r: "3" }),
              N("text", { class: `pz-tag${on}`, x: `${ax + (what === "piece" ? (left ? -4 : 4) : 0)}`, y: `${by + 28}`, "text-anchor": what === "piece" ? (left ? "end" : "start") : "middle" }, s.name));
          }
        }
        // each strip's name: under it at its end beside the metal's name; one over the other, over each at its ruler
        if (what === "board") for (const b of P.blocks) {
          if (stack) { const [nx] = scr(b, RU[b], 0, 0), [, ny] = scr(b, place[b].e.u[0], 0, 9); o.push(N("text", { class: "pz-lbl", x: `${nx - 4 - TW}`, y: `${ny - 14}` }, NAMES[b]())); }
          else { const [nx, ny] = scr(b, place[b].e.u[1], 0, 0); o.push(N("text", { class: "pz-lbl", x: `${nx}`, y: `${ny + 28}`, "text-anchor": "end" }, NAMES[b]())); }
        }
        // at a pause: an arrow down over each piece of metal on its way in
        if (at) for (const g of metal.filter(g => g.userData.k === at.k)) {
          const [ax, ay] = scr(at.block, g.userData.u, g.userData.v, g.userData.y0 + g.userData.lift * (1 - Math.max(0, drop[at.k]) ** 2) + g.userData.h / 2 + 0.5);
          o.push(N("path", { class: "pz-arrow", d: `M${ax} ${ay - 16}v16m-6 -6l6 6 6 -6` }));
        }
        // the nozzle on the layer while it prints (parked at a pause)
        if (!at && z > 0.01 && z < top - 0.01 && printing) {
          const b = P.blocks[what === "board" && z > pauses[0].h ? 1 : 0], e = place[b].e, ph = (z * 7.3) % 2;
          const [nx, ny] = scr(b, e.u[0] + 2 + (e.u[1] - e.u[0] - 4) * (ph < 1 ? ph : 2 - ph), (e.v[1] - e.v[0]) / 2, z), s = unit;
          o.push(N("g", { class: "pz-layer" }, [N("path", { class: "noz", d: `M${nx - 0.9 * s} ${ny - 2.1 * s}h${1.8 * s}v${s}h${-0.38 * s}l${-0.42 * s} ${0.95 * s}h${-0.2 * s}l${-0.42 * s} ${-0.95 * s}h${-0.38 * s}z` })]));
        }
        // the numbered parts, each from where the drawing's own cut shows it, once its layer is printed
        P.parts.forEach((q, i) => {
          const b = q.block || P.blocks[0], [u, v, zz, from] = q.at ? [...q.at(lr, place[b].e), q.at(lr, place[b].e)[2]] : anchorOf(b, q.on, q.side);
          const shown = z > from + 0.05 && !(q.until && drop[q.until] === 1);
          const li = keyItems[i];
          if (li && li.classList.contains("off") === shown) li.classList.toggle("off", !shown);
          if (!shown) return;
          const [ax, ay] = scr(b, u, v, Math.min(zz, z - 0.05));
          const dx = u > 0 ? BX : -BX, dy = -BY, bxp = ax + dx, byp = ay + dy;
          o.push(N("g", { class: "pz-ball" }, [N("path", { d: `M${ax} ${ay}L${bxp} ${byp}` }), N("circle", { cx: `${ax}`, cy: `${ay}`, r: "2.2" }),
            N("circle", { class: "b", cx: `${bxp}`, cy: `${byp}`, r: "9" }), N("text", { x: `${bxp}`, y: `${byp + 4}` }, `${i + 1}`)]));
        });
      }
      patch(svg, o);
      for (const b of stopBtns) { const v = String(!!at && b.dataset.k === at.k); if (b.getAttribute("aria-pressed") !== v) b.setAttribute("aria-pressed", v); }
      const words = at ? at.words : t("Choose a pause to print up to it, then choose it again to drop the steel or the magnet in.");
      if (sayEl.innerHTML !== words) sayEl.innerHTML = words;
      const zv = String(z), vt = at ? `${at.mm}: ${at.name}` : `${f1(z)} / ${f1(top)}`;
      if (slider.value !== zv) slider.value = z;
      if (slider.getAttribute("aria-valuetext") !== vt) slider.setAttribute("aria-valuetext", vt);
    }
    // a part's place on the section, from the block's own cut: the cut triangle farthest toward its side, at the middle of
    // the cut's height; and the height its layer begins at
    const anchors = new Map();
    function anchorOf(b, name, side) {
      const key = b + name;
      if (!anchors.has(key)) {
        const o = src.getObjectByName(b).children.find(c => c.name === name);
        let best = [0, 0, 0, 0], far = -Infinity, z0 = Infinity, z1 = -Infinity;
        if (o) {
          const p = o.geometry.attributes.position, idx = o.geometry.index, n = idx ? idx.count : p.count, tris = [];
          for (let i = 0; i < n; i += 3) {
            let u = 0, v = 0, z = 0;
            for (let k = 0; k < 3; k++) { const j = idx ? idx.getX(i + k) : i + k; u += p.getX(j) / 3; v += p.getY(j) / 3; z += p.getZ(j) / 3; z0 = Math.min(z0, p.getZ(j)); z1 = Math.max(z1, p.getZ(j)); }
            if (Math.abs(v) < 1e-3) tris.push([u, z]);  // on the section only
          }
          const mid = (z0 + z1) / 2;
          for (const [u, z] of tris) { const f = side * u - Math.abs(z - mid) * 2; if (f > far) { far = f; best = [u, 0, z, z0]; } }
        }
        anchors.set(key, best);
      }
      return anchors.get(key);
    }

    // --- the board's locator: its printed face (data/board-face.svg) with each strip's footprint on it --------------------
    let faceDefs = null;
    async function locator() {
      const loc = el.querySelector(".pz-loc");
      if (!faceDefs) faceDefs = fetch(`${ROOT}data/board-face.svg`).then(x => x.text()).then(s => new DOMParser().parseFromString(s, "image/svg+xml").querySelector("defs"));
      const defs = await faceDefs;
      loc.setAttribute("viewBox", "-11250 -12300 22500 24600");
      let o = `<defs>${defs.innerHTML}</defs><g transform="scale(1 -1)"><rect class="lo-case" x="-11250" y="-12300" width="22500" height="24600" rx="300"/><use href="#field" class="lo-f"/><use href="#lines" class="lo-l"/>`;
      for (const b of P.blocks) {
        const e = meta[b], [ax, ay] = e.at, d = [Math.SQRT1_2, -Math.SQRT1_2], n = [-Math.SQRT1_2, -Math.SQRT1_2];
        const pt = (u, v) => `${(ax + u * d[0] + v * n[0]) * 100} ${(ay + u * d[1] + v * n[1]) * 100}`;
        o += `<path class="lo-x" d="M${pt(e.u[0], 0)}L${pt(e.u[1], 0)}L${pt(e.u[1], e.v[1])}L${pt(e.u[0], e.v[1])}Z"/>`;
      }
      loc.innerHTML = o + "</g>";
      loc.querySelectorAll("#field path, #lines path").forEach(p => p.removeAttribute("class"));
    }

    // its resources freed from the context that goes (made again in the next, from the same objects)
    const free = () => {
      for (const o of [scene, qScene]) o.traverse(m => { if (m.isMesh) { m.geometry.dispose(); m.material.dispose(); } });
      rt?.dispose();
    };
    const api = { el, canvas, stage, frame, render, relayout, recolor, free, get W() { return W; }, get H() { return H; },
      busy: () => !!anim || turning || dragging, setZ: z => setZ(z), play: p => play(p), state: () => ({ ...state, turn }), holds: line.holds };
    // --- the hand: a pause button plays the print up to it, again drops the metal in and plays on; an earlier one goes
    // straight back to it (course() above); the ruler sets the height directly (a finger on its column, a mouse
    // anywhere, the keys a layer at a time)
    let anim = 0, printing = false;
    const setP = p => { pNow = p; state = line.at(p); redraw(api); };
    const stop = () => { cancelAnimationFrame(anim); anim = 0; printing = false; stage.style.opacity = ""; };
    function play(to) {
      stop();
      const from = pNow, { back, dur, dip } = course(from, to, reduced);
      if (back) {
        // back: the print stands at its earlier height at once, the drawing dipped out and in round the change
        if (!dip) { setP(to); return; }
        const t0 = performance.now();
        const step = now => {
          const k = Math.min(1, (now - t0) / dip);
          if (k >= 0.5 && pNow !== to) setP(to);
          stage.style.opacity = k < 1 ? Math.abs(1 - 2 * k) : "";
          anim = k < 1 ? requestAnimationFrame(step) : 0;
          if (!anim) settle();
        };
        anim = requestAnimationFrame(step);
        return;
      }
      const t0 = performance.now();
      printing = true;
      const step = now => { const k = dur ? Math.min(1, (now - t0) / dur) : 1; setP(from + (to - from) * k); if (k < 1) anim = requestAnimationFrame(step); else { anim = 0; printing = false; redraw(api); } };
      anim = requestAnimationFrame(step);
    }
    el.querySelector(".pz-stops").addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b || turning) return;
      if (opening) { skip(); if (b.dataset.k === first) return; }  // pressed before its turn: face down, at once
      const hold = line.holds[b.dataset.k];
      play(Math.abs(pNow - hold) < 1e-3 ? (Object.values(line.holds).find(p => p > hold + 1e-3) ?? 1) : hold);
    });
    const setZ = z => {
      stop();
      z = Math.round(Math.max(0, Math.min(top, z)) * 10) / 10;
      const s = pauses.find(s => Math.abs(z - s.h) < 0.05);
      pNow = s ? line.holds[s.k] : line.ofZ(z);
      const drop = Object.fromEntries(pauses.map(q => [q.k, z > q.h + 0.05 ? 1 : Math.abs(z - q.h) < 0.05 ? 0 : -1]));
      state = { z, drop }; redraw(api);
    };
    slider.addEventListener("input", () => { if (turning) return; if (opening) skip(); setZ(Number(slider.value)); });
    const fromY = ey => {
      const r0 = stage.getBoundingClientRect(), b = P.blocks.find(b => !stack || scr(b, 0, 0, 0)[1] >= ey - r0.top - 4) || P.blocks[0];
      const [, y0] = scr(b, 0, 0, 0), [, y9] = scr(b, 0, 0, 9);
      return (ey - r0.top - y0) / (y9 - y0) * 9;
    };
    let dragging = false;
    stage.addEventListener("pointerdown", e => {
      if (turning || e.pointerType === "touch" && !e.target.closest(".pz-grip")) return;
      if (opening) skip();
      dragging = true; stage.setPointerCapture(e.pointerId); setZ(fromY(e.clientY));
    });
    stage.addEventListener("pointermove", e => { if (dragging) setZ(fromY(e.clientY)); });
    for (const k of ["pointerup", "pointercancel"]) stage.addEventListener(k, () => { dragging = false; settle(); });

    // --- the opening: face up, as it is played on, turned over onto the bed, as it prints; then the print taken back to
    // its first pause. Once, when it first comes on screen; with reduced motion it starts at the first pause
    const first = pauses[0].k;
    let opening = !reduced, turning = false, io = null;
    // (a press, or the slider, before the turn has played: none, face down at the first pause)
    const skip = () => { io?.disconnect(); opening = false; turn = 1; canvas.style.opacity = 1; setP(line.holds[first]); };
    if (reduced) { turn = 1; setP(line.holds[first]); } else {
      turn = 0;
      // when most of it is on screen, or it fills most of a short window
      io = new IntersectionObserver(es => {
        if (!es.some(x => x.isIntersecting && (x.intersectionRatio > 0.6 || x.intersectionRect.height > x.rootBounds.height * 0.5))) return;
        io.disconnect(); turning = true;
        // turned over (1.3 s), held, then the print begins again from the bed: the finished print fades, and it prints up
        // to its first pause
        const t0 = performance.now(), T1 = 1300, T2 = 1700, T3 = 1900;
        state = { z: top, drop: Object.fromEntries(pauses.map(s => [s.k, 1])) };
        const step = now => {
          const k = now - t0;
          turn = Math.min(1, k / T1);
          canvas.style.opacity = k < T2 ? 1 : Math.max(0, 1 - (k - T2) / (T3 - T2));
          redraw(api);
          if (k < T3) { requestAnimationFrame(step); return; }
          setP(0); canvas.style.opacity = 1; opening = turning = false; play(line.holds[first]);
        };
        requestAnimationFrame(step);
      }, { threshold: [0, 0.25, 0.5, 0.6, 0.75, 1] });
      io.observe(stage);
    }
    return api;
  }
}
