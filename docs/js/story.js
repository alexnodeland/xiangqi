// The landing page's moving objects (DIRECTION.md, "Objects on the substrate"): each .obj[data-shot] is one of the
// set's loops standing on the page (js/loops.js stand(): the same scene and motion as the site's loops, on a clear
// canvas with only its own shadow), in the reader's studio design or, without one, the first theme.
// Graceful by construction: the page is whole before any of this arrives. Each object is a still first (render/
// objects.py, the same camera and light, its shadow in the page's own shade), and stays one with reduced motion, on a
// connection that saves data or is slow (2G, 3G), or if WebGL or a model fails. Otherwise, as the object nears the
// screen and the browser is idle, three.js and the models load and the live object fades in over its still on the
// still's own frame. It moves only while it's on screen and the tab is visible.
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const conn = navigator.connection;
// navigator.connection is Chromium's alone: where it's missing (Safari, Firefox) nothing says the line is slow, and the
// object still waits for the screen and an idle moment
const slow = () => !!conn && (conn.saveData || /(^|-)(2g|3g)$/.test(conn.effectiveType || ""));
const idle = window.requestIdleCallback ? fn => requestIdleCallback(fn, { timeout: 1500 }) : fn => setTimeout(fn, 200);
const FPS = 24;
// the stills' own frames: where each live loop starts, so it fades in without a jump (render/objects.py)
const KEY = { explode: 51 };

// the reader's design, or the first theme: the slots' materials, the inscriptions left off, and studio.json
const wanted = () => {
  try {
    const s = localStorage, d = s.getItem("xq-studio"), l = d && JSON.parse(s.getItem("xq-look") || "null");
    return !!d && !(l && l.v === 1 && !l.custom && l.key === d.replace(/^#/, "").split("&").filter(p => p.indexOf("view=")).join("&"));
  } catch (e) { return false; }
};
async function look() {
  const D = await import("./design.js?v=68579c4db5");
  await D.load();
  if (wanted()) await D.start();
  const { studio, catalogue } = D.state;
  if (D.state.applied && D.state.materials) return { mats: D.state.materials, off: D.state.design.off, studio };
  const first = { colours: Object.fromEntries(["board", "red", "black"].map(g => [g, [...studio.themes[0][g]]])), off: new Set() };
  return { mats: D.materials(first, catalogue), off: first.off, studio };
}

// the page's shade, as the live views' catchers take it: read off a probe (a custom property resolves only where used)
function shadeOf(el) {
  let p = el.querySelector(".obj-shade");
  if (!p) { p = document.createElement("span"); p.className = "obj-shade"; p.setAttribute("aria-hidden", "true"); el.append(p); }
  const c = getComputedStyle(p).color, srgb = c.startsWith("color("), n = (c.match(/[\d.]+/g) || []).map(Number);
  if (n.length < 3) return undefined;
  const k = srgb ? 1 : 1 / 255;
  return [n[0] * k, n[1] * k, n[2] * k, n.length > 3 ? n[3] : 1];
}

const objects = [...document.querySelectorAll(".obj[data-shot]")];
const live = new Map();  // el -> {l, canvas, visible, t0, f}
let raf = 0;
function tick(t) {
  raf = 0;
  if (document.hidden) return;
  let any = false;
  for (const [, s] of live) {
    if (!s.visible) { s.t0 = undefined; continue; }
    if (s.t0 === undefined) s.t0 = t - (s.f - 1) / FPS * 1000;  // on from the frame it shows
    const f = 1 + Math.floor((t - s.t0) / 1000 * FPS) % s.l.frames;
    if (f !== s.f) { s.f = f; s.l.frame(f); }
    any = true;
  }
  if (any) raf = requestAnimationFrame(tick);
}
const go = () => { if (!raf) raf = requestAnimationFrame(tick); };
document.addEventListener("visibilitychange", () => { if (!document.hidden) go(); });

let loops = null, gen = 0;
async function build(el) {
  const my = gen;
  const shot = el.dataset.shot;
  loops = loops || import("./loops.js?v=af963aff93");
  const [{ stand }, L] = await Promise.all([loops, look()]);
  if (my !== gen || live.has(el)) return;
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  const l = await stand(canvas, { shot, mats: L.mats, off: L.off, studio: L.studio, shade: shadeOf(el) });
  if (my !== gen || live.has(el)) { l.dispose(); return; }
  el.append(canvas);
  const s = { l, canvas, visible: true, f: KEY[shot] || 1 };
  live.set(el, s);
  const fit = () => l.size(Math.max(1, el.clientWidth), Math.max(1, el.clientHeight));
  fit();
  new ResizeObserver(() => { fit(); l.frame(s.f); }).observe(el);
  l.frame(s.f);
  requestAnimationFrame(() => el.classList.add("is-in"));
  seen.observe(el);
  go();
}
const seen = new IntersectionObserver(es => {
  for (const e of es) { const s = live.get(e.target); if (s) s.visible = e.isIntersecting; }
  go();
});
// a design changed (here, in the studio in another tab, or "Show the original"): every object again, in it
const again = () => {
  gen++;
  for (const [el, s] of live) { seen.unobserve(el); s.l.dispose(); s.canvas.remove(); el.classList.remove("is-in"); }
  live.clear();
  for (const el of objects) if (el.dataset.near) build(el).catch(() => {});
};
addEventListener("xqdesign:change", again);
// the mode or the reader's colours changed: the shadow's shade with them
const reshade = () => { for (const [el, s] of live) { const c = shadeOf(el); if (c) s.l.shade(c); } };
matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", reshade);
new MutationObserver(reshade).observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme", "data-mode"] });

if (!reduced && objects.length) {
  const near = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting || slow()) return;
    near.unobserve(e.target);
    e.target.dataset.near = "1";
    idle(() => build(e.target).catch(err => console.warn("object", e.target.dataset.shot, err)));
  }), { rootMargin: "50% 0px" });
  objects.forEach(el => near.observe(el));
}
