// The set's Blender renders in the reader's studio design. A picture marked data-render="<shot>" is rebuilt from the
// shot's passes (docs/renders/<shot>/, made by render/passes.py and src/passes_pack.py): for each filament slot, the
// design's color times the diffuse light (less the metal's share), plus the glossy light at the slot's roughness
// (piecewise between passes at 0.26, 0.5 and 0.88) times its color, tinted toward the color by the metalness, as the
// studio's finishes; the table keeps the render's own light; an inscription the design leaves off moves into the slot
// around it; then Blender's own view transform, as a LUT (and, for a shot the site lays on a flat color, the render's
// coverage laid on it). One WebGL2 context for the page, a texture upload per idle moment, the result kept in Cache
// Storage by design and shot, so another page or a later visit shows it at once.
// A picture crossfades in place (an overlay for the fade, removed after): its box, alt text and place in the layout
// never change. A loop marked data-render="<loop>" shows the still of its key frame as its poster, its video held back
// (nothing downloads or plays), and a live loop (js/loops.js) takes over from it in the reader's colors.
// "Show the original" (the note beside the pictures), or no design, puts every original back, the videos with them. Loaded by js/terms.js, only with a design of the
// reader's own, or for every visitor once RENDERS_FOR_ALL there is true.
import { load, materials, parse, start as designStart, state } from "./design.js?v=d923e2393d";
import { inSet, readerScript, readerSet } from "./saved.js?v=98dd680ec6";

const ROOT = document.documentElement.dataset.root || "";
const CACHE = "xq-renders-2";  // (2: a hot shot exposed and seen as the site's objects are: exposure() below)
const DIR = shot => `${ROOT}renders/${shot}/`;
const T = window.XQ_T || {}, t = s => T[s] || s;
const idle = window.requestIdleCallback ? fn => requestIdleCallback(fn, { timeout: 400 }) : fn => setTimeout(fn, 16);
const nextIdle = () => new Promise(ok => idle(ok));

// --- the composite -------------------------------------------------------------------------------------------------
const VS = `#version 300 es
in vec2 p; out vec2 uv; void main() { uv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5); gl_Position = vec4(p, 0, 1); }`;
const FS = `#version 300 es
precision highp float; precision highp sampler3D;
in vec2 uv; out vec4 o;
uniform sampler2D tDiff, tBg, tGl0, tGl1, tGl2, tGc0, tGc1, tGc2, tSb, tSr, tSk, tFa, tFb, tFc, tAlpha;
uniform sampler3D tLut; uniform float lutN, lutLo, lutHi;
uniform vec3 alb[9]; uniform float rough[9], metal[9], off[8];
uniform vec3 R;  // the glossy passes' roughnesses
uniform vec4 flatColour;  // the flat color a shot is laid on (display values; a = 1), or none (a = 0): not "flat", which
                          // GLSL ES 3.00 reserves (an interpolation qualifier), and the shader wouldn't compile
uniform float keepAlpha;  // a shot that stands on the page (render/objects.py's): its coverage kept as the picture's alpha
uniform float neutral, gain;  // a hot shot (exposure()): three.js's NeutralToneMapping of its light times gain, for its LUT
vec3 dec(vec3 y) { vec3 v = y * y; return v / max(1.0 - v, vec3(1e-4)); }
vec3 neutralTM(vec3 c) {  // three.js's (Khronos PBR Neutral), then sRGB
  float x = min(c.r, min(c.g, c.b)), off = x < 0.08 ? x - 6.25 * x * x : 0.04;
  c -= off;
  float peak = max(c.r, max(c.g, c.b));
  if (peak >= 0.76) {
    float d = 0.24, np = 1.0 - d * d / (peak + d - 0.76);
    c *= np / peak;
    c = mix(c, vec3(np), 1.0 - 1.0 / (0.15 * (peak - np) + 1.0));
  }
  c = clamp(c, 0.0, 1.0);
  return mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}
// a pixel's light as shown: the slots' light (own: how much of the pixel they own) and the rest's (the drawing's own:
// the table, the steel), each divided by k (a coverage the light is premultiplied by, or 1); a hot shot's slots are
// exposed and seen through NeutralToneMapping, its table and the rest through its own view, as the original shows them
vec3 view(vec3 x);
vec3 shown(vec3 slotsL, float own, vec3 restL, float k) {
  vec3 s = slotsL / k, b = restL / k;
  if (neutral < 0.5) return view(s + b);
  float w = clamp(own / k, 0.0, 1.0);
  vec3 bv = w < 0.999 ? view(b / max(1.0 - w, 1e-4)) : vec3(0.0), sv = w > 0.001 ? neutralTM(max(s / max(w, 1e-4), vec3(0.0)) * gain) : vec3(0.0);
  return mix(bv, sv, w);
}
vec3 view(vec3 x) {
  x = max(x, vec3(0.0));
  float x1 = exp2(lutLo + (lutHi - lutLo) / (lutN - 1.0));
  vec3 s = (log2(max(x, vec3(x1))) - lutLo) / (lutHi - lutLo) * (lutN - 1.0);
  s = clamp(mix(s, x / x1, vec3(lessThan(x, vec3(x1)))), 0.0, lutN - 1.0);
  return texture(tLut, (s + 0.5) / lutN).rgb;
}
void main() {
  vec3 diff = dec(texture(tDiff, uv).rgb);
  vec3 g0 = dec(texture(tGl0, uv).rgb), g1 = dec(texture(tGl1, uv).rgb), g2 = dec(texture(tGl2, uv).rgb);
  vec3 c0 = dec(texture(tGc0, uv).rgb), c1 = dec(texture(tGc1, uv).rgb), c2 = dec(texture(tGc2, uv).rgb);
  vec3 b = texture(tSb, uv).rgb, r = texture(tSr, uv).rgb, k = texture(tSk, uv).rgb;
  float m[9] = float[9](b.r, b.g, b.b, r.r, r.g, r.b, k.r, k.g, k.b);
  float owned = 0.0; for (int i = 0; i < 9; i++) owned += m[i];
  vec3 fa = texture(tFa, uv).rgb, fb = texture(tFb, uv).rgb, fc = texture(tFc, uv).rgb;
  float f[8] = float[8](fa.r, fa.g, fa.b, fb.r, fb.g, fb.b, fc.r, fc.g);
  // inscriptions left off print in the slot around them: side and saying (a piece's slot 2 into its slot 1, on
  // whichever side owns the pixel), river, palace, numbers and talk (the board's 3 into 2), lineage and guide (2 into 1)
  float wr = m[4] / max(m[4] + m[7], 1e-6);
  for (int i = 0; i < 2; i++) { float c = f[i] * off[i]; m[4] -= c * wr; m[3] += c * wr; m[7] -= c * (1.0 - wr); m[6] += c * (1.0 - wr); }
  for (int i = 2; i < 6; i++) { float c = f[i] * off[i]; m[2] -= c; m[1] += c; }
  for (int i = 6; i < 8; i++) { float c = f[i] * off[i]; m[1] -= c; m[0] += c; }
  vec3 rest = (1.0 - clamp(owned, 0.0, 1.0)) * dec(texture(tBg, uv).rgb), col = vec3(0.0);
  for (int i = 0; i < 9; i++) {
    float w = clamp(m[i], 0.0, 1.0), rr = clamp(rough[i], R.x, R.z);
    float t = rr <= R.y ? (rr - R.x) / (R.y - R.x) : (rr - R.y) / (R.z - R.y);
    vec3 g = rr <= R.y ? mix(g0, g1, t) : mix(g1, g2, t), gc = rr <= R.y ? mix(c0, c1, t) : mix(c1, c2, t);
    col += w * (alb[i] * diff * (1.0 - metal[i]) + g * ((1.0 - metal[i]) * gc + metal[i] * alb[i]));
  }
  float own = clamp(owned, 0.0, 1.0);
  if (flatColour.a > 0.5) {  // the render's coverage (its light premultiplied by it), laid on the color as the site does
    float a = clamp(texture(tAlpha, uv).r, 0.0, 1.0);
    o = vec4(shown(col, own, rest, max(a, 1e-4)) * a + flatColour.rgb * (1.0 - a), 1.0);
  } else if (keepAlpha > 0.5) {  // an object on the page: its own light, unpremultiplied, and its coverage
    float a = clamp(texture(tAlpha, uv).r, 0.0, 1.0);
    o = a < 0.002 ? vec4(0.0) : vec4(shown(col, own, rest, a), a);
  } else o = vec4(shown(col, own, rest, 1.0), 1.0);
}`;
const TEX = ["diff", "bg", "gloss-lo", "gloss-mid", "gloss-hi", "gcol-lo", "gcol-mid", "gcol-hi", "slots-board", "slots-red",
  "slots-black", "feat-a", "feat-b", "feat-c"];
const UNI = ["tDiff", "tBg", "tGl0", "tGl1", "tGl2", "tGc0", "tGc1", "tGc2", "tSb", "tSr", "tSk", "tFa", "tFb", "tFc", "tAlpha"];
const LUT_UNIT = 15;

let gl = null, prog = null, canvas = null;
// the context is kept only once its program has compiled and linked: a shader that fails leaves every original, and
// never a half-built context that would draw nothing into the next render
function context() {
  if (gl) return gl;
  const c = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(1, 1) : document.createElement("canvas");
  const g = c.getContext("webgl2", { preserveDrawingBuffer: true, antialias: false, premultipliedAlpha: false });
  if (!g) throw new Error("webgl2");
  const p = g.createProgram();
  for (const [type, src] of [[g.VERTEX_SHADER, VS], [g.FRAGMENT_SHADER, FS]]) {
    const s = g.createShader(type); g.shaderSource(s, src); g.compileShader(s);
    if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s));
    g.attachShader(p, s);
  }
  g.linkProgram(p);
  if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(p));
  g.useProgram(p);
  const buf = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, buf);
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
  const loc = g.getAttribLocation(p, "p"); g.enableVertexAttribArray(loc); g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0);
  [canvas, gl, prog] = [c, g, p];
  return gl;
}
// a dropped connection (a phone's network, a busy server) is tried once more before the original stays
const get = (url, tries = 2) => fetch(url).then(r => { if (!r.ok) throw new Error(url); return r; })
  .catch(e => tries > 1 ? new Promise(ok => setTimeout(ok, 500)).then(() => get(url, tries - 1)) : Promise.reject(e));
const bitmap = url => get(url).then(r => r.blob())
  .then(b => createImageBitmap(b, { premultiplyAlpha: "none", colorSpaceConversion: "none" }));
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

/** The shot in these materials (by slot) with these inscriptions off, as a PNG blob. */
// set: the reader's set of tops, for a still drawn in it too (data-sets: src/story_posters.py --tops), whose two masks of
// the pieces' slots are that set's (the glyph's and the disc's shapes); every light pass is the oldest's, the tops lying
// flush in the same plane
const SET_MASKS = ["slots-red", "slots-black"];
// A shot lit far brighter than the site's objects: render_board.py's and render_pieces.py's studio, whose diffuse light
// is five to seven times a white surface's (render/objects.py's, and the live renderer's, about one). Through Blender's
// view such light lifts every filament toward white, and a saturated or dark one washes out: Cinnabar's red case a pale
// coral and its charcoal a mid gray, beside the live loop's cinnabar and charcoal (Alex, 2026-12-04: "This should be
// cinnabar, this looks jumbled"). Such a shot is shown as the site's objects are, through three.js's NeutralToneMapping,
// exposed so the median surface the slots own is lit as white is (its albedo is its filament's color). Returns that
// gain, or 0 for a shot lit as the objects are (its median diffuse light under HOT), which keeps its own view. Read
// from the passes themselves, at a quarter of their size.
const HOT = 2;
function exposure(diff, masks) {
  const w = Math.max(1, diff.width >> 2), h = Math.max(1, diff.height >> 2), c = new OffscreenCanvas(w, h);
  const x = c.getContext("2d", { willReadFrequently: true });
  const read = b => { x.clearRect(0, 0, w, h); x.drawImage(b, 0, 0, w, h); return x.getImageData(0, 0, w, h).data; };
  const d = read(diff), m = masks.map(read), lit = [];
  for (let i = 0; i < d.length; i += 4) {
    let own = 0;
    for (const k of m) own += k[i] + k[i + 1] + k[i + 2];
    if (own < 0.9 * 255) continue;
    const v = Math.max(d[i], d[i + 1], d[i + 2]) / 255, y = v * v;  // the passes' encoding: sqrt(x / (1 + x))
    lit.push(y / Math.max(1 - y, 1e-4));
  }
  if (lit.length < 100) return 0;
  lit.sort((a, b) => a - b);
  const median = lit[lit.length >> 1];
  return median > HOT ? 1 / median : 0;
}
async function composite(shot, mats, off, set = null) {
  const man = await manifest(shot);
  const names = man.flat || man.alpha ? [...TEX, "alpha"] : TEX;
  const file = n => `${DIR(shot)}${set && SET_MASKS.includes(n) ? set + "/" : ""}${n}.webp`;
  const [lutBmp, ...bmps] = await Promise.all([bitmap(DIR(shot) + "lut.png"), ...names.map(n => bitmap(file(n)))]);
  const hot = exposure(bmps[names.indexOf("diff")], ["slots-board", "slots-red", "slots-black"].map(n => bmps[names.indexOf(n)]));
  const g = context();
  canvas.width = man.w; canvas.height = man.h;
  const textures = [];
  for (let i = 0; i < bmps.length; i++) {  // one upload per idle moment: no long task on a slow phone
    await nextIdle();
    const t = g.createTexture(); textures.push(t);
    g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, t);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, bmps[i]);
    for (const p of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER]) g.texParameteri(g.TEXTURE_2D, p, g.NEAREST);
    for (const p of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T]) g.texParameteri(g.TEXTURE_2D, p, g.CLAMP_TO_EDGE);
    g.uniform1i(g.getUniformLocation(prog, UNI[i]), i);
    bmps[i].close();
  }
  await nextIdle();
  // the LUT: N*N wide by N tall, rows bottom-up (Blender's), as a 3D texture
  const n = man.lut.n, c2 = new OffscreenCanvas(lutBmp.width, lutBmp.height), x2 = c2.getContext("2d");
  x2.drawImage(lutBmp, 0, 0);
  const px = x2.getImageData(0, 0, lutBmp.width, lutBmp.height).data, data = new Uint8Array(n * n * n * 4);
  for (let b = 0; b < n; b++) for (let gg = 0; gg < n; gg++) for (let r = 0; r < n; r++) {
    const s = ((n - 1 - b) * lutBmp.width + gg * n + r) * 4, d = (r + n * (gg + n * b)) * 4;
    data[d] = px[s]; data[d + 1] = px[s + 1]; data[d + 2] = px[s + 2]; data[d + 3] = 255;
  }
  const lt = g.createTexture(); textures.push(lt);
  g.activeTexture(g.TEXTURE0 + LUT_UNIT); g.bindTexture(g.TEXTURE_3D, lt);
  g.texImage3D(g.TEXTURE_3D, 0, g.RGBA8, n, n, n, 0, g.RGBA, g.UNSIGNED_BYTE, data);
  for (const p of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER]) g.texParameteri(g.TEXTURE_3D, p, g.LINEAR);
  for (const p of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T, g.TEXTURE_WRAP_R]) g.texParameteri(g.TEXTURE_3D, p, g.CLAMP_TO_EDGE);
  g.uniform1i(g.getUniformLocation(prog, "tLut"), LUT_UNIT);
  for (const [k, v] of [["lutN", n], ["lutLo", man.lut.lo], ["lutHi", man.lut.hi]]) g.uniform1f(g.getUniformLocation(prog, k), v);
  g.uniform3fv(g.getUniformLocation(prog, "R"), man.rough);
  g.uniform4fv(g.getUniformLocation(prog, "flatColour"), man.flat ? [...hex(man.flat), 1] : [0, 0, 0, 0]);
  g.uniform1f(g.getUniformLocation(prog, "keepAlpha"), man.alpha ? 1 : 0);
  g.uniform1f(g.getUniformLocation(prog, "neutral"), hot ? 1 : 0);
  g.uniform1f(g.getUniformLocation(prog, "gain"), hot || 1);
  if (!man.flat && !man.alpha) g.uniform1i(g.getUniformLocation(prog, "tAlpha"), 0);
  const lin = h => hex(h).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const slots = ["board", "red", "black"].flatMap(gr => mats[gr]);
  g.uniform3fv(g.getUniformLocation(prog, "alb"), slots.flatMap(s => lin(s.hex)));
  g.uniform1fv(g.getUniformLocation(prog, "rough"), slots.map(s => s.roughness));
  g.uniform1fv(g.getUniformLocation(prog, "metal"), slots.map(s => s.metalness));
  g.uniform1fv(g.getUniformLocation(prog, "off"), man.features.map(f => off.has(f) ? 1 : 0));
  g.viewport(0, 0, man.w, man.h);
  g.drawArrays(g.TRIANGLES, 0, 3);
  // a render that drew nothing (a lost context, a driver's refusal) is never shown: every pixel the shader writes is
  // opaque, so a transparent one means it didn't run (an object's: a pixel it covers wholly, the manifest's probe)
  const probe = new Uint8Array(4 * 3);
  const at = man.alpha ? Array(3).fill([man.probe[0], man.h - 1 - man.probe[1]]) : [[man.w >> 1, man.h >> 1], [2, 2], [man.w - 3, man.h - 3]];
  for (const [i, [x, y]] of at.entries()) g.readPixels(x, y, 1, 1, g.RGBA, g.UNSIGNED_BYTE, probe.subarray(4 * i, 4 * i + 4));
  const err = g.getError();
  if (err || probe[3] !== 255 || probe[7] !== 255 || probe[11] !== 255) {
    for (const t of textures) g.deleteTexture(t);
    throw new Error(`the composite drew nothing (${err || "transparent"})`);
  }
  // lossless: a lossy re-encode here costs as much as the passes' own encoding did
  const blob = canvas.convertToBlob ? await canvas.convertToBlob({ type: "image/png" }) : await new Promise(ok => canvas.toBlob(ok, "image/png"));
  for (const t of textures) g.deleteTexture(t);  // the GPU's memory goes back after each render
  return blob;
}

// --- the pictures --------------------------------------------------------------------------------------------------
const shown = new Map();  // img -> {original, url}
let current = null, seq = 0;

/** Swap an image for another source with a crossfade, in place: a copy of the image fades in over it, then the image
 * itself takes the new source and the copy goes. */
function crossfade(img, url) {
  const parent = img.offsetParent;
  if (!parent || matchMedia("(prefers-reduced-motion: reduce)").matches) { img.src = url; return; }
  const cover = img.cloneNode(false);
  for (const a of ["id", "loading", "srcset", "data-render"]) cover.removeAttribute(a);
  cover.alt = "";
  cover.setAttribute("aria-hidden", "true");
  const r = img.getBoundingClientRect(), pr = parent.getBoundingClientRect();
  Object.assign(cover.style, { position: "absolute", left: `${r.left - pr.left + parent.scrollLeft - parent.clientLeft}px`,
    top: `${r.top - pr.top + parent.scrollTop - parent.clientTop}px`, width: `${r.width}px`, height: `${r.height}px`, margin: "0",
    opacity: "0", transition: "opacity .45s ease", pointerEvents: "none" });
  cover.src = url;
  cover.onload = () => {
    img.after(cover);
    cover.getBoundingClientRect();  // its opacity 0 computed first, or the change to 1 runs no transition
    cover.style.opacity = "1";
    let done = false;
    const finish = () => { if (done) return; done = true; img.src = url; img.decode().catch(() => {}).then(() => cover.remove()); };
    cover.addEventListener("transitionend", finish, { once: true });
    setTimeout(finish, 700);
  };
}

// --- the loops -----------------------------------------------------------------------------------------------------
// A loop's video (or its <source>s) gives up its src while the still stands for it, so nothing downloads or plays;
// js/terms.js does the same as the page loads, before any of this has arrived.
const SRC = v => [v, ...v.querySelectorAll("source")];
export function hold(v) {
  let held = false;
  for (const el of SRC(v)) if (el.hasAttribute("src")) { el.dataset.src = el.getAttribute("src"); el.removeAttribute("src"); held = true; }
  if (held) v.load();
}
export function release(v) {
  let back = false;
  for (const el of SRC(v)) if (el.dataset.src) { el.setAttribute("src", el.dataset.src); delete el.dataset.src; back = true; }
  if (back) v.load();
}
const loopsShown = new Map();  // video -> {poster, dataPoster, controls, url}
// the loops played live over their still (js/loops.js, three.js and the set's models, loaded only as such a loop nears
// the screen; js/terms.js gives the page three.js's import map for them); the others stay stills. The fold, the flyover
// and the settling set aren't videos any more: they stand on the Build page (.obj[data-shot], js/story.js), their
// stills recolored here as any other (obj-<loop>). Nor the explode: loops.js's is the piece as printed now (story.js
// stands it), and the video's, animate.py's earlier one, would turn into it as it went live
export const LIVE = new Set(["anatomy-side"]);
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
let loops = null;
const liveLoops = () => loops || (loops = import("./loops.js?v=ada093a2db").catch(e => { loops = null; throw e; }));  // not kept if it fails

function still(v, url) {
  let s = loopsShown.get(v);
  if (!s) {
    s = { poster: v.dataset.poster || v.getAttribute("poster") || "", dataPoster: v.dataset.poster, controls: v.controls };
    loopsShown.set(v, s);
  } else if (s.url) setTimeout(() => URL.revokeObjectURL(s.url), 2000);
  s.url = url;
  if (v.dataset.poster) v.dataset.poster = url;  // the page's own loader sets the poster from it as the loop nears
  hold(v); v.controls = false; v.poster = url;  // no controls on a video held back: there is nothing to play
}

function unstill(v, s) {
  if (s.dataPoster !== undefined) v.dataset.poster = s.dataPoster;
  v.poster = s.poster; v.controls = s.controls;
  release(v);
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches && v.hasAttribute("autoplay")) v.play().catch(() => {});
  setTimeout(() => URL.revokeObjectURL(s.url), 2000);
}

// --- the note ------------------------------------------------------------------------------------------------------
// "Shown in your studio colors. Change them · Show the original": the guide's own note (its markup, its translation),
// put beside the page's first pictures when the first render shows, unless their section has a note of its own: in
// that picture's figure, below its caption; after a grid of pictures (the guide's piece views); or in the picture's
// own box. design.js shows it only with a design and handles its buttons, as on every page.
const NOTE = '<span class="xq-now">Shown in your studio colors. <a href="studio.html">Change them</a> · <button type="button" class="xq-toggle">Show the original</button></span><span class="xq-was">Shown in the original colors. <button type="button" class="xq-toggle">Show your studio colors</button></span>';
function note() {
  // the first picture of the set the page shows (not a download's thumbnail, whose list item is about its file)
  const marked = [...document.querySelectorAll("[data-render]")].filter(el => !el.closest(".story-obj"));  // the story's stage: no room for one
  const first = marked.find(el => el.closest("figure, .anat")) || marked.find(el => !el.closest("li"));
  if (!first || document.querySelector(".xq-note[data-render-note]")) return;
  const section = first.closest("section");
  if (section && section.querySelector(".xq-note")) return;
  const p = document.createElement("p");
  p.className = "xq-note";
  p.dataset.renderNote = "";
  p.innerHTML = t(NOTE);
  const figure = first.closest("figure"), grid = first.closest(".anat");
  if (figure) figure.append(p);
  else if (grid) grid.after(p);
  else first.parentElement.append(p);
}

// --- the page ------------------------------------------------------------------------------------------------------
// one composite at a time: they share the context's canvas, size and texture units
let gate = Promise.resolve(), queued = 0;
// and the context given back once none is waiting: a page holds as few WebGL contexts as it can (iOS's web-content
// process is killed with several); the next render makes it again
const serial = fn => {
  queued++;
  const done = () => { if (--queued === 0 && gl) { gl.getExtension("WEBGL_lose_context")?.loseContext(); gl = prog = canvas = null; } };
  return (gate = gate.then(fn, fn)).finally(done);
};
const manifests = new Map();
const manifest = shot => manifests.get(shot) || manifests.set(shot, get(DIR(shot) + "manifest.json").then(r => r.json())
  .catch(e => { manifests.delete(shot); throw e; })).get(shot);  // a failure isn't kept: the next design tries again

// a still with a top in sight, for a reader whose design picks another set (or its board's face, data-face, for one whose
// design picks a script other than mixed): js/standins.js draws it again in that set and script (unless it couldn't:
// then it is recolored here as it is)
const standing = el => !!el.dataset.stand && !("ownTops" in el.dataset) &&
  ((readerSet() !== "oldest" && !("topless" in el.dataset) && !("sets" in el.dataset)) ||
  (readerScript() !== "mixed" && "face" in el.dataset));
async function one(el, key, mats, off) {
  if (standing(el)) return;
  const shot = el.dataset.render, my = seq, now = readerSet();
  const set = now !== "oldest" && (el.dataset.sets || "").split(" ").includes(now) ? now : null;
  // cached by the design (and the set on its tops, for a still drawn in it) and by the passes' own version (their size),
  // so passes made again are never served stale
  const man = await manifest(shot), v = man.bytes.total;
  const name = `${DIR(shot)}__design?${encodeURIComponent(key)}${set ? "&tops=" + set : ""}&v=${v}`;
  let blob = null;
  const cache = "caches" in window ? await caches.open(CACHE).catch(() => null) : null;
  if (cache) { const hit = await cache.match(name); if (hit) blob = await hit.blob(); }
  if (!blob) {
    blob = await serial(() => composite(shot, mats, off, set));
    if (cache) cache.put(name, new Response(blob, { headers: { "content-type": "image/png" } })).catch(() => {});
  }
  if (my !== seq || standing(el)) return;  // (a stand-in's now)
  const url = URL.createObjectURL(blob);
  note();
  if (el.tagName === "VIDEO") {
    still(el, url);
    if (LIVE.has(shot) && !reduced()) {  // then live, from the still's own frame
      const tops = readerSet();  // its tops in the reader's set (js/saved.js)
      liveLoops().then(m => { if (my === seq) return m.take(el, { mats, off, studio: state.studio, key: man.key || 1, tops }); })
        .catch(e => console.warn("loop", shot, e));
    }
    return;
  }
  const was = shown.get(el);
  shown.set(el, { original: was ? was.original : el.getAttribute("src"), url, key });
  crossfade(el, url);
  if (was && was.url) setTimeout(() => URL.revokeObjectURL(was.url), 2000);
}

let near = null;
// the pictures near the screen, made one at a time, the one the reader sees first: on screen, nearest the middle; then
// the rest of what's near; last what's never seen at its size (the Build page's viewer's stills, a pixel square)
const pending = new Set(), urgent = new Set();
let pumping = false;
const rank = el => {
  if (urgent.has(el)) return -1;
  const r = el.getBoundingClientRect(), seen = r.width > 2 && r.height > 2, d = Math.abs((r.top + r.bottom) / 2 - innerHeight / 2);
  return (seen ? 0 : 2e6) + (r.bottom > 0 && r.top < innerHeight ? 0 : 1e6) + d;
};
async function pump() {
  if (pumping) return;
  pumping = true;
  while (pending.size && current) {
    await nextIdle();
    const c = current;
    if (!c || !pending.size) break;
    let el = null, best = Infinity;
    for (const p of pending) { const k = rank(p); if (k < best) { best = k; el = p; } }
    pending.delete(el); urgent.delete(el);
    await one(el, c.key, c.mats, c.off).catch(err => {
      console.warn("render", el.dataset.render, err);
      if (el.tagName === "VIDEO" && !loopsShown.has(el)) release(el);  // the original, then
    });
  }
  pumping = false;
}

function restore() {
  seq++;
  if (loops) loops.then(m => m.stop()).catch(() => {});
  if (near) near.disconnect();
  current = null;
  pending.clear();
  // (a still drawn in each set of tops goes back to its picture in the set shown now: js/saved.js inSet())
  for (const [img, s] of shown) { crossfade(img, inSet(img.dataset.base || s.original, img.dataset.sets, readerSet())); setTimeout(() => URL.revokeObjectURL(s.url), 2000); }
  shown.clear();
  for (const [v, s] of loopsShown) unstill(v, s);
  loopsShown.clear();
  document.querySelectorAll("video[data-render]").forEach(release);  // a loop not reached yet was held too
}

function show(key, mats, off) {
  seq++;
  if (loops) loops.then(m => m.stop()).catch(() => {});  // the live loops are built again, in the new design
  current = { key, mats, off };
  if (near) near.disconnect();
  pending.clear();
  near = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    near.unobserve(e.target);
    pending.add(e.target);
    pump();
  }), { rootMargin: "60% 0px" });
  document.querySelectorAll("img[data-render], video[data-render]").forEach(el => {
    if (el.tagName === "VIDEO" && !loopsShown.has(el)) hold(el);
    if (el.tagName === "IMG" && !el.getAttribute("src")) wanted(el); else near.observe(el);
  });
}
// the picture viewer (build-case.html) asks for the still it shows and the ones beside it: made next, wherever they lie
// (its stills stand out of sight at the chapter's foot, and a reader opening it from the chapter's head saw them gray)
document.addEventListener("xq:want", e => {
  const el = e.target, s = shown.get(el);
  if (!current || !el.matches || !el.matches("img[data-render]") || (s && s.key === current.key)) return;  // (made, or fading in)
  urgent.add(el); pending.add(el); pump();
});
// a still the page hasn't asked for yet (the landing page's story keeps each state's still in data-src until its stage
// nears that state: js/story.js): recolored only once the page gives it its source, so a stage of stills stacked in one
// box isn't rebuilt all at once
const asked = new WeakSet();
function wanted(img) {
  if (asked.has(img)) return;
  asked.add(img);
  const mo = new MutationObserver(() => {
    if (!img.getAttribute("src")) return;
    mo.disconnect(); asked.delete(img);
    if (near && current) near.observe(img);
  });
  mo.observe(img, { attributes: true, attributeFilter: ["src"] });
}

/** Follow the reader's design: its renders while one of theirs is shown, the originals otherwise. forAll: the
 * studio's first theme for a reader without one too. */
export async function start({ forAll = false } = {}) {
  if ("caches" in window) caches.delete("xq-renders-1").catch(() => {});  // the composites before a hot shot's exposure
  await designStart();
  await load();
  const update = () => {
    const custom = state.look && state.applied;
    const design = custom ? state.design : (forAll && !state.original ? parse(null, state.studio, state.catalogue) : null);
    const base = design || (forAll && !state.original ? { colours: Object.fromEntries(["board", "red", "black"].map(g => [g, [...state.studio.themes[0][g]]])), off: new Set() } : null);
    if (!base) { restore(); return; }
    // (a still is the same picture whatever the set on the tops, which only a live loop shows: xqtops:change, below)
    const key = custom ? state.look.key.replace(/(^|&)tops=[^&]*/, "") : "first-theme";
    if (current && current.key === key) return;
    show(key, materials(base, state.catalogue), base.off);
  };
  addEventListener("xqdesign:change", update);
  // the reader's set of tops changed (js/piece.js): the live loops again, in it (the stills come from the cache as they were)
  addEventListener("xqtops:change", () => { if (current) show(current.key, current.mats, current.off); });
  update();
}
