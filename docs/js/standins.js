// The Build pages' stand-ins (Alex, 2026-12-04: "live stand-ins"). Blender's stills of the set (render/objects.py's
// print cards, render_board.py's, render_pieces.py's and anatomy.py's pictures) carry the oldest tops. For a reader
// whose design picks another set (js/saved.js readerSet()), every one with a top in sight (data-stand="<shot>") is
// drawn again by the site's live renderer (js/loops.js stand(), the tops put on by js/tops3d.js), in the design's
// colors and with the inscriptions it leaves off, from the still's own camera and at the still's own size (loops.js
// STANDINS), into an image that takes the still's place in the same <img>: every box, loupe and the picture viewer
// frame it as they framed the still. One WebGL context for the page (loops.js stillRenderer()): the stand-ins are
// drawn one after another, each once, into an image, and the context is given back when the last is in; nothing live
// stays on the page for them (a context shared by the page's live objects flickered on Alex's iPhone, 2026-12-04).
// Each image is kept in Cache Storage by its design (colors, inscriptions off, set) and this script's version, so a
// later visit draws nothing. The turning piece (anatomy-side) is a loop: its poster is its live loop's own first frame
// (loops.js loop(), the renderer that plays it), and it plays live in the set (loops.js take()), its video held back;
// with reduced motion, the poster alone. Until its stand-in is in, a still is gray (css/build.css: never the oldest
// tops in the colors shown); one that can't be drawn (no WebGL) shows as it is. The viewer's stills (#gallery) are
// drawn as it opens on them (the xq:want event, build-case.html), the shots near the screen as they near it. Loaded by
// js/build.js only for a reader with another set: a reader with the oldest tops, no design, or "Show the original"
// loads none of this and keeps the stills.
// And the board's script (Alex, 2026-12-04: the river, the palace and the table talk in the script the reader chose;
// js/saved.js readerScript()): a still whose board face is in sight (data-face, as well as data-stand) is drawn again
// the same way for a reader whose design carries a script other than the released board's mixed, its words put on by
// js/script3d.js; one that shows the pieces alone keeps its still for a script alone.
import { inSet, keyOf, onChange, readerScript, readerSet, shownText } from "./saved.js?v=98dd680ec6";

const ROOT = document.documentElement.dataset.root || "";
const VERSION = new URL(import.meta.url).searchParams.get("v") || "0";  // (src/i18n.py stamps it: loops.js's in it)
const CACHE = "xq-standins-1";
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const els = [...document.querySelectorAll("img[data-stand], video[data-stand]")];
const isVideo = el => el.tagName === "VIDEO";
// each element's still (its own source, or a video's poster, as the page had it: js/build.js keeps it in data-base before
// js/renders.js may recolor it) and the stand-in it shows now: {base, url, key}
const kept = new Map(els.map(el => [el, { base: el.dataset.base || (isVideo(el) ? el.dataset.poster || "" : el.getAttribute("src")), url: null, key: null }]));
const loops = () => import("./loops.js?v=ada093a2db");
const design = () => import("./design.js?v=d923e2393d");

// --- the design, as the stand-ins take it: its colors (or the first theme's), the inscriptions it leaves off, its set
async function look() {
  const D = await design();
  await D.start();
  await D.load();
  const { studio, catalogue } = D.state;
  const first = () => D.materials({ colours: Object.fromEntries(["board", "red", "black"].map(g => [g, [...studio.themes[0][g]]])), off: new Set() }, catalogue);
  if (D.state.applied && D.state.design) return { mats: D.state.materials || first(), off: D.state.design.off, studio };
  return { mats: first(), off: new Set(), studio };
}
// which stills stand in now: every one with a top in sight for another set of tops, every one with the board's face in
// sight for another script (data-topless: one drawn again only for its face's words; data-sets: one drawn in each set
// already, src/story_posters.py, which stands in only for the script)
const needs = (el, n = now) => !!n && ((n.set !== "oldest" && !("topless" in el.dataset) && !("sets" in el.dataset)) ||
  (n.script !== "mixed" && "face" in el.dataset));

// --- a video held back (its sources' src kept in data-src, as js/terms.js and js/renders.js hold one), and let go
const SRC = v => [v, ...v.querySelectorAll("source")];
function hold(v) {
  let held = false;
  for (const el of SRC(v)) if (el.hasAttribute("src")) { el.dataset.src = el.getAttribute("src"); el.removeAttribute("src"); held = true; }
  if (held) v.load();
}
function release(v) {
  let back = false;
  for (const el of SRC(v)) if (el.dataset.src) { el.setAttribute("src", el.dataset.src); delete el.dataset.src; back = true; }
  if (back) v.load();
}
// the page's own recoloring (js/renders.js, a reader with colors of their own) takes the turning piece back for the oldest
const designed = () => document.documentElement.matches(".xq-saved:not(.xq-orig)");

// --- drawing ------------------------------------------------------------------------------------------------------
let renderer = null, cells = null;
const blobOf = (canvas, type, q) => new Promise((ok, no) => canvas.toBlob(b => b ? ok(b) : no(new Error("toBlob")), type, q));
/** A still's stand-in, drawn: {blob, tops: {set, swapped}}. */
async function drawStill(shot, L, set, script) {
  const M = await loops(), D = M.STANDINS[shot];
  if (/^board-(open|tray)/.test(shot)) cells = cells || fetch(ROOT + "renders/fold/cells.json").then(r => r.json()).catch(e => { cells = null; throw e; });
  renderer = renderer || M.stillRenderer();
  const canvas = renderer.domElement;
  const l = await M.stand(canvas, { shot, mats: L.mats, off: L.off, studio: L.studio, cells: cells && await cells, renderer, pixelRatio: 1, script, tops: set });
  try {
    l.size(...D.size);
    l.frame(D.key || 1);  // (a loop's still: the frame it is)
    if (renderer.getContext().isContextLost()) throw new Error("the context was lost");  // (a blank picture, never shown)
    // an object that stands on the page keeps its alpha (lossless); one on its table is a photograph
    const blob = D.alone ? await blobOf(canvas, "image/webp", 0.92).then(b => b.type === "image/webp" ? b : blobOf(canvas, "image/png"))
      : await blobOf(canvas, "image/jpeg", 0.9);
    return { blob, tops: l.tops, script: l.script };
  } finally { l.dispose(); }
}
/** The turning piece's poster: its live loop's first frame, drawn by the loop's own renderer. */
async function drawPoster(shot, L, set) {
  const M = await loops(), canvas = document.createElement("canvas");
  const l = await M.loop(canvas, { shot, mats: L.mats, off: L.off, studio: L.studio, pixelRatio: 1, tops: set });
  try {
    l.size(480, 480);
    l.frame(1);
    // (a lost context draws nothing: a blank poster is never shown)
    if (!canvas.getContext("2d").getImageData(240, 240, 1, 1).data[3]) throw new Error("the loop drew nothing");
    return { blob: await blobOf(canvas, "image/jpeg", 0.9), tops: l.tops };
  } finally { l.dispose(); }
}

// --- the page ------------------------------------------------------------------------------------------------------
let now = null, seq = 0;  // {set, key}: the stand-ins wanted now
const queue = new Set(), asked = new Set();
let pumping = false;
// the next to draw: one the viewer asked for, then on screen nearest the middle, then near it
const rank = el => {
  if (asked.has(el)) return -1;
  const r = el.getBoundingClientRect(), on = r.bottom > 0 && r.top < innerHeight && r.width > 2;
  return (on ? 0 : 1e6) + Math.abs((r.top + r.bottom) / 2 - innerHeight / 2);
};
async function pump() {
  if (pumping) return;
  pumping = true;
  try {
    while (queue.size && now) {
      let el = null, best = Infinity;
      for (const e of queue) { const k = rank(e); if (k < best) { best = k; el = e; } }
      queue.delete(el); asked.delete(el);
      await one(el).catch(err => {
        console.warn("stand-in", el.dataset.stand, err);
        el.dataset.ownTops = ""; delete el.dataset.standing;  // shown as it is: recolored, for a design's reader
        el.dispatchEvent(new CustomEvent("xq:want", { bubbles: true }));
      });
    }
  } finally {
    pumping = false;
    // the context goes back once the last is drawn (the next stand-in makes it again)
    if (renderer) { renderer.dispose(); renderer.forceContextLoss(); renderer = null; }
  }
}
// what a kept image was drawn from besides the design: this script (its stamp names loops.js's), the models (lite.json
// holds each full one's sha-256) and the forms of the sets' tops (data/studio.json's hashes)
let drawnFrom = null;
const sources = () => drawnFrom || (drawnFrom = Promise.all([fetch(ROOT + "models/lite/lite.json").then(r => r.text()), design().then(D => D.load())])
  .then(([lite, S]) => { let h = 5381; for (const c of lite + JSON.stringify(S.studio.tops.forms) + JSON.stringify((S.studio.scripts || {}).files)) h = (h * 33 + c.charCodeAt(0)) >>> 0; return `${VERSION}.${h.toString(36)}`; })
  .catch(e => { drawnFrom = null; throw e; }));
async function one(el) {
  const my = seq, { set, script, key } = now, shot = el.dataset.stand, k = kept.get(el);
  if (k.key === key || !needs(el)) return;
  const name = `${ROOT}standins/${shot}?d=${encodeURIComponent(key)}&v=${await sources()}`;
  const cache = "caches" in window ? await caches.open(CACHE).catch(() => null) : null;
  let blob = null, tops = null, words = { script: "mixed", swapped: 0 };
  const hit = cache && await cache.match(name).catch(() => null);
  if (hit) {
    blob = await hit.blob();
    tops = { set: hit.headers.get("x-tops"), swapped: +hit.headers.get("x-swapped") };
    words = { script: hit.headers.get("x-script") || "mixed", swapped: +hit.headers.get("x-scripted") || 0 };
  }
  if (!blob) {
    const L = await look();
    if (my !== seq) return;
    const got = await (isVideo(el) ? drawPoster : drawStill)(shot, L, set, script);
    ({ blob, tops } = got);
    if (got.script) words = got.script;
    if (cache) cache.put(name, new Response(blob, { headers: { "content-type": blob.type, "x-tops": tops.set, "x-swapped": String(tops.swapped),
      "x-script": words.script, "x-scripted": String(words.swapped) } })).catch(() => {});
  }
  if (my !== seq) return;  // a newer design came while this one was drawn: it is drawn again in that one
  const url = URL.createObjectURL(blob), was = k.url;
  k.url = url; k.key = key;
  Object.assign(el.dataset, { tops: tops.set, swapped: tops.swapped, script: words.script, scripted: words.swapped });  // what src/design_check.py reads
  if (isVideo(el)) {
    hold(el);
    el.dataset.poster = url; el.poster = url;
    if (!reduced) {  // then live, in the set, from the poster's own frame
      const L = await look(), M = await loops();
      if (my === seq) M.take(el, { mats: L.mats, off: L.off, studio: L.studio, key: 1, tops: set }).catch(e => console.warn("loop", shot, e));
    }
  } else {
    el.src = url;
    // (one of the viewer's, out of sight and lazy, may never decode until it is shown)
    await Promise.race([el.decode().catch(() => {}), new Promise(ok => setTimeout(ok, 1500))]);
  }
  delete el.dataset.standing;
  if (was) setTimeout(() => URL.revokeObjectURL(was), 2000);
}
function restore(el) {
  const k = kept.get(el);
  delete el.dataset.standing; delete el.dataset.tops; delete el.dataset.swapped; delete el.dataset.script; delete el.dataset.scripted;
  if (!k.url) return;
  if (isVideo(el)) {
    if (el.poster === k.url) { el.dataset.poster = k.base; el.poster = k.base; }
    if (!designed()) {  // (a reader with colors of their own: js/renders.js holds it and gives it its poster)
      release(el);
      if (el.dataset.near && !el.dataset.held && !reduced) el.play().catch(() => {});  // on screen: playing again (js/pause.js)
    }
  } else if (el.getAttribute("src") === k.url) el.src = el.dataset.sets ? inSet(k.base, el.dataset.sets, readerSet()) : k.base;
  setTimeout(() => URL.revokeObjectURL(k.url), 2000);
  k.url = k.key = null;
}
// near the screen: each stand-in as it nears it (the viewer's stills, out of sight, only as the viewer asks)
const near = new IntersectionObserver(es => es.forEach(e => {
  if (!e.isIntersecting || !now || !("standing" in e.target.dataset)) return;
  queue.add(e.target); pump();
}), { rootMargin: "60% 0px" });
function update() {
  const set = readerSet(), script = readerScript(), text = shownText();
  const key = set === "oldest" && script === "mixed" ? null : keyOf(text);
  if (now && now.key === key) return;
  seq++;
  queue.clear();
  if (!key) {
    now = null;
    loops().then(M => M.stop()).catch(() => {});  // the turning piece's live loop, in the set
    els.forEach(restore);
    return;
  }
  now = { set, script, key };
  if (els.some(el => isVideo(el) && needs(el))) loops().then(M => M.stop()).catch(() => {});
  for (const el of els) {
    if (!needs(el)) { restore(el); continue; }  // (the pieces alone, for a script alone: the still as it is)
    if (kept.get(el).key === key) continue;
    el.dataset.standing = "";  // gray until it's in (css/build.css)
    if (isVideo(el)) hold(el);  // never the oldest tops playing
    if (!el.closest("#gallery")) { near.unobserve(el); near.observe(el); }
  }
}
// the viewer asks for a still (and the ones beside it) as it shows it
document.addEventListener("xq:want", e => {
  const el = e.target;
  if (!kept.has(el) || !now || !("standing" in el.dataset)) return;
  asked.add(el); queue.add(el); pump();
});
let soon = false;
const later = () => { if (!soon) { soon = true; queueMicrotask(() => { soon = false; update(); }); } };
addEventListener("xqtops:change", later);
addEventListener("xqdesign:change", later);
onChange(later);
addEventListener("pageshow", e => { if (e.persisted) later(); });
update();
