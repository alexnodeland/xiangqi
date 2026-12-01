// The set's Blender renders in the reader's studio design. An image marked data-xq-render="<shot>" is rebuilt from the
// shot's passes (docs/renders/<shot>/, made by render/passes.py and src/passes_pack.py): for each filament slot, the
// design's colour times the diffuse light (less the metal's share), plus the glossy light at the slot's roughness
// (piecewise between passes at 0.26, 0.5 and 0.88) times its colour, tinted toward the colour by the metalness, as the
// studio's finishes; the table keeps the render's own light; an inscription the design leaves off moves into the slot
// around it; then Blender's own view transform, as a LUT. One WebGL2 context for the page, a texture upload per idle
// moment, the result kept in Cache Storage by design and shot, so another page or a later visit shows it at once.
// It crossfades over the original in place (an overlay for the fade, removed after); the image's box, alt text and
// place in the layout never change. "Show the original", or no design, puts the original back.
// Loaded only with a design of the reader's own (the page's loader), or for every visitor once RENDERS_FOR_ALL in the
// page's loader is true.
import { load, materials, parse, start as designStart, state } from "./design.js?v=992a8433d6";

const ROOT = document.documentElement.dataset.root || "";
const CACHE = "xq-renders-1";
const DIR = shot => `${ROOT}renders/${shot}/`;
const idle = window.requestIdleCallback ? fn => requestIdleCallback(fn, { timeout: 400 }) : fn => setTimeout(fn, 16);
const nextIdle = () => new Promise(ok => idle(ok));

// --- the composite -------------------------------------------------------------------------------------------------
const VS = `#version 300 es
in vec2 p; out vec2 uv; void main() { uv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5); gl_Position = vec4(p, 0, 1); }`;
const FS = `#version 300 es
precision highp float; precision highp sampler3D;
in vec2 uv; out vec4 o;
uniform sampler2D tDiff, tBg, tGl0, tGl1, tGl2, tGc0, tGc1, tGc2, tSb, tSr, tSk, tFa, tFb, tFc;
uniform sampler3D tLut; uniform float lutN, lutLo, lutHi;
uniform vec3 alb[9]; uniform float rough[9], metal[9], off[8];
uniform vec3 R;  // the glossy passes' roughnesses
vec3 dec(vec3 y) { vec3 v = y * y; return v / max(1.0 - v, vec3(1e-4)); }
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
  vec3 col = (1.0 - clamp(owned, 0.0, 1.0)) * dec(texture(tBg, uv).rgb);
  for (int i = 0; i < 9; i++) {
    float w = clamp(m[i], 0.0, 1.0), rr = clamp(rough[i], R.x, R.z);
    float t = rr <= R.y ? (rr - R.x) / (R.y - R.x) : (rr - R.y) / (R.z - R.y);
    vec3 g = rr <= R.y ? mix(g0, g1, t) : mix(g1, g2, t), gc = rr <= R.y ? mix(c0, c1, t) : mix(c1, c2, t);
    col += w * (alb[i] * diff * (1.0 - metal[i]) + g * ((1.0 - metal[i]) * gc + metal[i] * alb[i]));
  }
  o = vec4(view(col), 1.0);
}`;
const TEX = ["diff", "bg", "gloss-lo", "gloss-mid", "gloss-hi", "gcol-lo", "gcol-mid", "gcol-hi", "slots-board", "slots-red",
  "slots-black", "feat-a", "feat-b", "feat-c"];
const UNI = ["tDiff", "tBg", "tGl0", "tGl1", "tGl2", "tGc0", "tGc1", "tGc2", "tSb", "tSr", "tSk", "tFa", "tFb", "tFc"];

let gl = null, prog = null, canvas = null;
function context() {
  if (gl) return gl;
  canvas = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(1, 1) : document.createElement("canvas");
  gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true, antialias: false, premultipliedAlpha: false });
  if (!gl) throw new Error("webgl2");
  prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(prog, s);
  }
  gl.linkProgram(prog); gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  return gl;
}
// a dropped connection (a phone's network, a busy server) is tried once more before the original stays
const get = (url, tries = 2) => fetch(url).then(r => { if (!r.ok) throw new Error(url); return r; })
  .catch(e => tries > 1 ? new Promise(ok => setTimeout(ok, 500)).then(() => get(url, tries - 1)) : Promise.reject(e));
const bitmap = url => get(url).then(r => r.blob())
  .then(b => createImageBitmap(b, { premultiplyAlpha: "none", colorSpaceConversion: "none" }));

/** The shot in these materials (by slot) with these inscriptions off, as a PNG blob. */
async function composite(shot, mats, off) {
  const man = await manifest(shot);
  const [lutBmp, ...bmps] = await Promise.all([bitmap(DIR(shot) + "lut.png"), ...TEX.map(n => bitmap(`${DIR(shot)}${n}.webp`))]);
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
  g.activeTexture(g.TEXTURE0 + 14); g.bindTexture(g.TEXTURE_3D, lt);
  g.texImage3D(g.TEXTURE_3D, 0, g.RGBA8, n, n, n, 0, g.RGBA, g.UNSIGNED_BYTE, data);
  for (const p of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER]) g.texParameteri(g.TEXTURE_3D, p, g.LINEAR);
  for (const p of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T, g.TEXTURE_WRAP_R]) g.texParameteri(g.TEXTURE_3D, p, g.CLAMP_TO_EDGE);
  g.uniform1i(g.getUniformLocation(prog, "tLut"), 14);
  for (const [k, v] of [["lutN", n], ["lutLo", man.lut.lo], ["lutHi", man.lut.hi]]) g.uniform1f(g.getUniformLocation(prog, k), v);
  g.uniform3fv(g.getUniformLocation(prog, "R"), man.rough);
  const lin = h => [1, 3, 5].map(i => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const slots = ["board", "red", "black"].flatMap(gr => mats[gr]);
  g.uniform3fv(g.getUniformLocation(prog, "alb"), slots.flatMap(s => lin(s.hex)));
  g.uniform1fv(g.getUniformLocation(prog, "rough"), slots.map(s => s.roughness));
  g.uniform1fv(g.getUniformLocation(prog, "metal"), slots.map(s => s.metalness));
  g.uniform1fv(g.getUniformLocation(prog, "off"), man.features.map(f => off.has(f) ? 1 : 0));
  g.viewport(0, 0, man.w, man.h);
  g.drawArrays(g.TRIANGLES, 0, 3);
  // lossless: a lossy re-encode here costs as much as the passes' own encoding did
  const blob = canvas.convertToBlob ? await canvas.convertToBlob({ type: "image/png" }) : await new Promise(ok => canvas.toBlob(ok, "image/png"));
  for (const t of textures) g.deleteTexture(t);  // the GPU's memory goes back after each render
  return blob;
}

// --- the page ------------------------------------------------------------------------------------------------------
const shown = new Map();  // img -> {original, url}
let current = null, seq = 0;

/** Swap an image for another source with a crossfade, in place: a copy of the image fades in over it, then the image
 * itself takes the new source and the copy goes. */
function crossfade(img, url) {
  const parent = img.offsetParent;
  if (!parent || matchMedia("(prefers-reduced-motion: reduce)").matches) { img.src = url; return; }
  const cover = img.cloneNode(false);
  for (const a of ["id", "loading", "srcset", "data-xq-render"]) cover.removeAttribute(a);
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

// one composite at a time: they share the context's canvas, size and texture units
let gate = Promise.resolve();
const serial = fn => (gate = gate.then(fn, fn));
const manifests = new Map();
const manifest = shot => manifests.get(shot) || manifests.set(shot, get(DIR(shot) + "manifest.json").then(r => r.json())
  .catch(e => { manifests.delete(shot); throw e; })).get(shot);  // a failure isn't kept: the next design tries again

async function one(img, key, mats, off) {
  const shot = img.dataset.xqRender, my = seq;
  // cached by the design and by the passes' own version (their size), so passes made again are never served stale
  const v = (await manifest(shot)).bytes.total;
  const name = `${DIR(shot)}__design?${encodeURIComponent(key)}&v=${v}`;
  let blob = null;
  const cache = "caches" in window ? await caches.open(CACHE).catch(() => null) : null;
  if (cache) { const hit = await cache.match(name); if (hit) blob = await hit.blob(); }
  if (!blob) {
    blob = await serial(() => composite(shot, mats, off));
    if (cache) cache.put(name, new Response(blob, { headers: { "content-type": "image/png" } })).catch(() => {});
  }
  if (my !== seq) return;
  const was = shown.get(img);
  const url = URL.createObjectURL(blob);
  shown.set(img, { original: was ? was.original : img.getAttribute("src"), url });
  crossfade(img, url);
  if (was && was.url) setTimeout(() => URL.revokeObjectURL(was.url), 2000);
}

function restore() {
  seq++;
  for (const [img, s] of shown) { crossfade(img, s.original); setTimeout(() => URL.revokeObjectURL(s.url), 2000); }
  shown.clear();
}

let near = null, loops = null;
function show(key, mats, off) {
  seq++;
  current = { key, mats, off };
  if (near) near.disconnect();
  near = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    near.unobserve(e.target);
    const c = current;
    idle(() => one(e.target, c.key, c.mats, c.off).catch(err => console.warn("render", e.target.dataset.xqRender, err)));
  }), { rootMargin: "60% 0px" });
  document.querySelectorAll("img[data-xq-render]").forEach(img => near.observe(img));
}

/** Follow the reader's design: its renders while one of theirs is shown, the originals otherwise. forAll: the
 * studio's first theme for a reader without one too. */
export async function start({ forAll = false } = {}) {
  await designStart();
  await load();
  const update = () => {
    const custom = state.look && state.applied;
    const design = custom ? state.design : (forAll && !state.original ? parse(null, state.studio, state.catalogue) : null);
    const base = design || (forAll && !state.original ? { colours: Object.fromEntries(["board", "red", "black"].map(g => [g, [...state.studio.themes[0][g]]])), off: new Set() } : null);
    if (!base) { restore(); if (loops) loops.then(m => m.stop()); return; }
    const key = custom ? state.look.key : "first-theme";
    if (current && current.key === key && shown.size) return;
    const mats = materials(base, state.catalogue);
    show(key, mats, base.off);
    // the loops, live (js/loops.js, with three.js): only on a page that marks a video for one
    if (document.querySelector("video[data-xq-loop]")) {
      loops = loops || import("./loops.js?v=c46db3382e");
      loops.then(m => m.show({ mats, off: base.off, studio: state.studio })).catch(e => console.warn("loops", e));
    }
  };
  addEventListener("xqdesign:change", update);
  update();
}
