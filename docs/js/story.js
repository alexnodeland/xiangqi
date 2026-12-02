// The landing page as one object (DIRECTION.md, "The site is the board"): the real set (js/loops.js SHOTS.story) on a
// stage that stays on screen while the chapters' words scroll past, moving through its real states as the reader
// scrolls: the case closed on the table, opened on its hinge (Learn), the pieces set beside it and the board turned
// over and set up (Play); then, past the river, its colourway through the studio's themes (Design), a piece lifted
// aside and taken apart, which the reader can turn in hand (Build), and the set turned slowly round under the colophon.
// The story is in two halves around the river, each with a stage of its own (.story-obj); the one live set is drawn
// in whichever is on screen. The scroll is the only clock: each block names the span of the timeline it plays
// (data-t="from to"), and its place on the screen sets the set's state (loops.js stand(), a frame a hundredth of it).
// Graceful by construction: the page is whole before any of this arrives. Each stage holds a still of each of its
// states (img/story/s<n>.webp, the live renderer's own frames, src/story_posters.py), the nearest shown as the reader
// scrolls, crossfading; only the first loads with the page, the others as they near. With reduced motion, the stills
// only. On a connection that saves data or is slow (2G, 3G), the stills too; three.js and the models (about 5.6 MB)
// load only on a fast one, once the page is idle, and the live set fades in over the still of the state it opens on.
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const conn = navigator.connection;
// navigator.connection is Chromium's alone: where it's missing (Safari, Firefox) nothing says the line is slow, and the
// set still waits for an idle moment
// set still waits for an idle moment, and the page's own first downloads (the document, the first still) say how fast
// the line is: a round trip over 300 ms, or under about 2 Mbps, is a slow one
const measured = () => {
  const es = [...performance.getEntriesByType("navigation"), ...performance.getEntriesByType("resource").filter(e => /img\/story\/s0\.webp/.test(e.name))]
    .filter(e => e.transferSize > 0 && e.responseStart > 0);
  if (!es.length) return false;
  const rtt = Math.min(...es.map(e => e.responseStart - e.requestStart));
  const big = es.filter(e => e.transferSize > 15000), rate = big.length ? Math.max(...big.map(e => e.transferSize / Math.max(1, e.responseEnd - e.responseStart))) : Infinity;
  return rtt > 300 || rate < 250;  // bytes a millisecond: 250 is 2 Mbps
};
const slow = () => conn ? !!(conn.saveData || /(^|-)(2g|3g)$/.test(conn.effectiveType || "")) : measured();
const idle = window.requestIdleCallback ? fn => requestIdleCallback(fn, { timeout: 2500 }) : fn => setTimeout(fn, 600);

const stages = [...document.querySelectorAll(".story-obj")].map(el => ({
  el, story: el.closest(".story-half"),
  posters: [...el.querySelectorAll(".poster[data-at]")].map(p => ({ el: p, at: +p.dataset.at, img: p.querySelector("img") })) }));
const stage = stages[0] && stages[0].el;
const blocks = [...document.querySelectorAll(".story-half [data-t]")].map(el => ({ el, t: el.dataset.t.split(" ").map(Number) }));

// --- where the reader is: the timeline at a line near the stage's top (so a block's part of the story begins once its
// words have come up the screen, and the closed case is seen closed as it arrives) -----------------------------------
let T = 0;
const line = () => (parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--nav-h")) || 59) + stage.clientHeight * 0.2;
function timeline() {
  const mid = line();
  let t = blocks.length ? blocks[0].t[0] : 0;
  for (const { el, t: [a, b] } of blocks) {
    const q = el.getBoundingClientRect();
    if (mid < q.top) break;  // not reached yet: the last block's end holds
    t = mid >= q.bottom ? b : a + (b - a) * (mid - q.top) / Math.max(1, q.height);
  }
  return t;
}
// the half on screen: the one whose story holds that line, or else the nearer
function current() {
  const mid = line();
  let best = stages[0], d = Infinity;
  for (const s of stages) {
    const q = s.story.getBoundingClientRect(), e = mid < q.top ? q.top - mid : mid > q.bottom ? mid - q.bottom : 0;
    if (e < d) { d = e; best = s; }
  }
  return best;
}

// --- the stills: each stage's nearest state, crossfading (and only loaded as it nears) ------------------------------
function still(s, t) {
  let best = s.posters[0];
  for (const p of s.posters) if (Math.abs(p.at - t) < Math.abs(best.at - t)) best = p;
  // fetched only once its stage is within two screens: this one, and then its neighbours, so the next is in hand before
  // it's needed (src/i18n.py points data-src at ../ on the Chinese pages)
  const near = s.el.getBoundingClientRect().top < 2 * innerHeight;
  if (near) {
    const i = s.posters.indexOf(best), load = p => { if (p.img && !p.img.getAttribute("src") && p.img.dataset.src) p.img.src = p.img.dataset.src; };
    load(best);
    if (best.img.complete) s.posters.slice(Math.max(0, i - 1), i + 2).forEach(load);
    else best.img.addEventListener("load", () => s.posters.slice(Math.max(0, i - 1), i + 2).forEach(load), { once: true });
  }
  if (best === s.shown) return;
  s.shown = best;
  for (const p of s.posters) p.el.classList.toggle("on", p === best);
}

// --- the live set ------------------------------------------------------------------------------------------------------
let live = null, gen = 0, raf = 0;
// a stage on screen, or not
const seen = s => { const r = s.el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; };
// near enough to build the set for (half a screen away)
const nearby = s => { const r = s.el.getBoundingClientRect(); return r.bottom > -innerHeight / 2 && r.top < innerHeight * 1.5; };
// the half off screen gives its frame back (its still stands for it again)
const unghost = s => { if (s.ghost) { s.ghost.width = s.ghost.height = 0; s.ghost.remove(); s.ghost = null; } if (!live || live.at !== s) s.el.classList.remove("is-in"); };
const draw = () => {
  raf = 0;
  T = timeline();
  // the first stage, once stuck below the bar, lays its ground whole (before, not over the head)
  const first = stage.parentElement.parentElement, nav = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--nav-h")) || 59;
  first.classList.toggle("stuck", first.getBoundingClientRect().top <= nav + 1);
  const on = current(), any = stages.some(nearby);
  for (const s of stages) if (!live || s !== on) still(s, T);
  for (const s of stages) if (!seen(s)) unghost(s);
  sleep(any);
  if (!live) return;
  if (live.at !== on) {  // the set goes to the half on screen; the half it leaves keeps its last frame, as it was
    const was = live.at;
    if (was && seen(was)) {
      const g = was.ghost || (was.ghost = Object.assign(document.createElement("canvas"), { className: "ghost" }));
      g.setAttribute("aria-hidden", "true");
      live.l.frame(live.f || 1);  // drawn and copied in one task, while the canvas still holds it
      g.width = live.canvas.width; g.height = live.canvas.height;
      g.getContext("2d").drawImage(live.canvas, 0, 0);
      was.el.append(g);
    } else if (was) was.el.classList.remove("is-in");
    if (on.ghost) unghost(on);
    on.el.append(live.canvas);
    live.at = on;
    live.fit();
    requestAnimationFrame(() => on.el.classList.add("is-in"));
  }
  live.f = 1 + Math.round(T * 100);
  live.l.frame(live.f);
  leaders(on.el, live.l);
  // a half on screen without the set (the other side of the river) shows its frame as it is now, not its still: at the
  // river both halves are at the same state, set up for a game
  for (const s of stages) {
    if (s === on || !seen(s)) continue;
    const g = s.ghost || (s.ghost = Object.assign(document.createElement("canvas"), { className: "ghost" }));
    g.setAttribute("aria-hidden", "true");
    if (g.width !== live.canvas.width || g.height !== live.canvas.height) { g.width = live.canvas.width; g.height = live.canvas.height; }
    const x = g.getContext("2d"); x.clearRect(0, 0, g.width, g.height); x.drawImage(live.canvas, 0, 0);
    if (g.parentElement !== s.el) s.el.append(g);
    s.el.classList.add("is-in");
  }
  hand.update();
};
// the set's WebGL given back once no stage has been within half a screen for a moment (the colophon), and built again
// as one comes back: a page holds no WebGL it isn't showing (2026-12-01: iOS's web-content process was killed)
let napping = null, asleep = false;
function sleep(any) {
  if (any) {
    clearTimeout(napping); napping = null;
    if (asleep) { asleep = false; wake(); }
    return;
  }
  if (live && !napping) napping = setTimeout(() => { napping = null; if (!stages.some(nearby)) { asleep = true; letGo(); } }, 1500);
}
function letGo() {
  if (!live) return;
  gen++;
  live.l.dispose(); live.canvas.remove();
  for (const st of stages) { st.el.classList.remove("is-in"); unghost(st); }
  live = null;
}
let wake = () => {};
const ask = () => { if (stage && !raf) raf = requestAnimationFrame(draw); };  // no stage on this page: no story
addEventListener("scroll", ask, { passive: true });
addEventListener("resize", ask);

// --- the explode's leaders: hairlines from the disc and the magnet to where the print stops for them, only while the
// parts are apart (a stage's or an object's .leaders; loops.js stand() marks()) -----------------------------------
function leaders(el, l) {
  const box = el.querySelector(".leaders");
  if (!box) return;
  const m = l.marks && l.marks();
  for (const n of ["disc", "magnet"]) {
    const ld = box.querySelector(`.ld[data-for="${n}"]`), ln = box.querySelector(`line[data-for="${n}"]`);
    if (!ld || !ln) continue;
    const k = m ? Math.max(0, Math.min(1, (m.k - 0.6) / 0.4)) : 0;  // in only once the parts are well apart
    ld.style.opacity = ln.style.opacity = k.toFixed(3);
    if (!k) continue;
    const [x, y] = m[n], gap = 18, len = 44;
    ln.setAttribute("x1", (x + 4).toFixed(1)); ln.setAttribute("y1", y.toFixed(1));
    ln.setAttribute("x2", (x + gap + len).toFixed(1)); ln.setAttribute("y2", y.toFixed(1));
    ld.style.transform = `translate(${(x + gap + len + 8).toFixed(1)}px, calc(${y.toFixed(1)}px - 50%))`;
  }
}

// --- a hand on the chariot (Build): while it's held aside the reader turns it, by a sideways drag on the set (a
// vertical one still scrolls the page), by the arrow keys on Turn it over, or turns it over with that button (WCAG
// 2.5.7: nothing needs a drag). Scrolling carries the story on; turning only turns the piece --------------------------
const hand = (() => {
  const row = document.querySelector("p.hand"), btn = document.getElementById("handTurn");
  let yaw = 0, over = 0, to = [0, 0], tween = 0, held = false;
  const set = () => live && live.l.hand(yaw, over);
  const glide = () => {
    cancelAnimationFrame(tween);
    if (reduced) { [yaw, over] = to; set(); return; }
    const from = [yaw, over], t0 = performance.now();
    const step = now => {
      const k = Math.min(1, (now - t0) / 380), e = 1 - (1 - k) ** 3;
      yaw = from[0] + (to[0] - from[0]) * e; over = from[1] + (to[1] - from[1]) * e;
      set();
      if (k < 1) tween = requestAnimationFrame(step);
    };
    tween = requestAnimationFrame(step);
  };
  if (btn) {
    btn.addEventListener("click", () => { if (!held) return; to = [to[0], to[1] ? 0 : 1]; glide(); });
    btn.addEventListener("keydown", e => {
      const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (d === undefined || !held) return;
      e.preventDefault();
      to = [to[0] + d * Math.PI / 6, to[1]]; glide();
    });
  }
  let x0 = null;
  const down = e => { if (!held) return; x0 = e.clientX; e.currentTarget.setPointerCapture?.(e.pointerId); };
  const move = e => { if (x0 === null) return; to[0] += (e.clientX - x0) * 0.012; x0 = e.clientX; yaw = to[0]; set(); };
  const up = () => { x0 = null; };
  return {
    start(canvas) {
      if (row) row.hidden = false;
      canvas.addEventListener("pointerdown", down);
      canvas.addEventListener("pointermove", move);
      canvas.addEventListener("pointerup", up);
      canvas.addEventListener("pointercancel", up);
    },
    update() {
      held = T > 5.36 && T < 5.84;
      if (btn) btn.setAttribute("aria-disabled", String(!held));
      if (live) live.canvas.classList.toggle("held", held);
    },
  };
})();

// the reader's design: design.js only when one is saved (or once the studio saves one in another tab), as every page
// loads it, so it shows it and handles the note's "Show the original"; and for the live set, whose models need its
// slots, the first theme's without one. The themes the Design chapter passes through are the studio's own
const wanted = storage => {
  try {
    const s = storage.getItem("xq-studio"), l = s && JSON.parse(storage.getItem("xq-look") || "null");
    return !!s && !(l && l.v === 2 && !l.custom && l.key === s.replace(/^#/, "").split("&").filter(p => p.indexOf("view=")).join("&"));
  } catch (e) { return false; }
};
let store = null;
try { store = localStorage; } catch (e) { /* no storage: no design */ }
let started = null;
const design = () => import("./design.js?v=ca60d10b52");
const begin = () => started || (started = design().then(D => D.start().then(() => D)));
if (store && wanted(store)) begin().catch(() => {});
else if (store) {  // a design made in the studio in another tab, while this page is open
  addEventListener("storage", function first(e) {
    if (e.key === "xq-studio" && wanted(store)) { removeEventListener("storage", first); begin().catch(() => {}); }
  });
}
async function look() {
  const D = started ? await started : await design();
  await D.load();
  const { studio, catalogue } = D.state;
  const theme = th => ({ colours: Object.fromEntries(["board", "red", "black"].map(g => [g, [...th[g]]])), off: new Set() });
  const sweep = studio.themes.slice(1).map(th => D.materials(theme(th), catalogue));
  if (D.state.applied && D.state.materials) return { mats: D.state.materials, off: D.state.design.off, studio, sweep };
  return { mats: D.materials(theme(studio.themes[0]), catalogue), off: new Set(), studio, sweep };
}
// the page's shade, as the set's shadow takes it: read off a probe (a custom property resolves only where it's used)
function shadeOf(el) {
  let p = el.querySelector(".obj-shade");
  if (!p) { p = document.createElement("span"); p.className = "obj-shade"; p.setAttribute("aria-hidden", "true"); el.append(p); }
  const c = getComputedStyle(p).color, srgb = c.startsWith("color("), n = (c.match(/[\d.]+/g) || []).map(Number);
  if (n.length < 3) return undefined;
  const k = srgb ? 1 : 1 / 255;
  return [n[0] * k, n[1] * k, n[2] * k, n.length > 3 ? n[3] : 1];
}

let cells = null, resized = null;
async function build() {
  const my = gen;
  const ROOT = document.documentElement.dataset.root || "";
  cells = cells || fetch(ROOT + "renders/fold/cells.json").then(r => r.json());
  const [{ stand }, L, c] = await Promise.all([import("./loops.js?v=119d3bf5c9"), look(), cells]);
  if (my !== gen) return;
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  const l = await stand(canvas, { shot: "story", mats: L.mats, off: L.off, studio: L.studio, cells: c, sweep: L.sweep, shade: shadeOf(stage) });
  if (my !== gen) { l.dispose(); return; }
  live = { l, canvas, at: null };
  live.fit = () => { const el = (live.at || stages[0]).el; l.size(Math.max(1, el.clientWidth), Math.max(1, el.clientHeight)); };
  if (!resized) { resized = new ResizeObserver(() => { if (live) { live.fit(); live.l.frame(1 + Math.round(T * 100)); } }); resized.observe(stage); }
  hand.start(canvas);
  draw();
}
// a design changed (here, in the studio in another tab, or "Show the original"): the set again, in it
addEventListener("xqdesign:change", () => {
  if (!live) return;
  letGo();
  build().catch(() => {});
});
// the mode or the reader's colours changed: the shadow's shade with them
const reshade = () => { if (live) { const c = shadeOf(stage); if (c) { live.l.shade(c); ask(); } } };
matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", reshade);
new MutationObserver(reshade).observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme", "data-mode"] });

if (stage) {
  draw();
  if (!reduced && !slow()) {
    // once the page has settled: a first idle moment after load, then three.js, the models, the set
    const go = () => idle(() => { if (!slow() && !live) build().catch(err => { console.warn("story", err); stage.classList.add("is-still"); }); });
    wake = () => { if (!live) go(); };
    // built once the page has settled, and only with a stage near the screen (on a phone the head comes first)
    const settle = () => { if (stages.some(nearby)) go(); else asleep = true; };
    if (document.readyState === "complete") settle(); else addEventListener("load", settle, { once: true });
  }
}

// --- the set's loops standing on other pages (the Build page's explode: .obj[data-shot]) --------------------------
// Each is a loop of loops.js standing on the page (stand()), played calmly by the clock while it's the page's most
// visible one and on screen, in the reader's design (its stand-in shows until then and after: a still,
// render/objects.py's, or a drawing in the page's own colours, as the Build page's explode is); given back (its WebGL
// with it) once it leaves the screen. Held (the page's pause button: data-held and the xq:hold event), its clock stops
// and the stand-in shows. With reduced motion, or on a slow line, it stays its stand-in, but for a reader with a
// design whose stand-in is a still (the first theme's): then it comes, with reduced motion as one frame, never moving.
{
  const objs = [...document.querySelectorAll(".obj[data-shot]")];
  const KEYS = { explode: 85 };  // the stills' own frames: the chariot apart and held (render/objects.py)
  const FPS = 24;
  let on = null, made = null, tok = 0, clock = 0;
  const vis = new Map(objs.map(el => [el, 0]));
  // a stand-in drawn in the page's colours (no image: the Build page's explode) already wears the reader's design
  const designed = el => !!store && wanted(store) && !!el.querySelector(".poster img");
  const stop = () => {
    tok++; cancelAnimationFrame(clock);
    if (made) { made.ac.abort(); made.ro.disconnect(); made.l.dispose(); made.canvas.remove(); made.el.classList.remove("is-in"); made = null; }
  };
  const play = async el => {
    const my = ++tok;
    const [{ stand }, L] = await Promise.all([import("./loops.js?v=119d3bf5c9"), look()]);
    if (my !== tok) return;
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    const l = await stand(canvas, { shot: el.dataset.shot, mats: L.mats, off: L.off, studio: L.studio, shade: shadeOf(el) });
    if (my !== tok) { l.dispose(); return; }
    el.append(canvas);
    const fit = () => l.size(Math.max(1, el.clientWidth), Math.max(1, el.clientHeight));
    const ro = new ResizeObserver(fit); ro.observe(el); fit();
    const ac = new AbortController();
    made = { el, l, canvas, ro, ac };
    let f = KEYS[el.dataset.shot] || 1, f0 = f, t0 = null;
    l.frame(f); leaders(el, l);
    requestAnimationFrame(() => el.classList.add("is-in"));
    if (reduced) return;  // the one frame
    const tick = t => {
      clock = 0;
      if (my !== tok) return;
      if (el.dataset.held) { t0 = null; f0 = f; return; }  // held: the clock stops where it is (the still shows)
      if (t0 === null) t0 = t;
      f = 1 + (f0 - 1 + Math.floor((t - t0) / 1000 * FPS)) % l.frames;
      l.frame(f); leaders(el, l);
      clock = requestAnimationFrame(tick);
    };
    const run = () => { if (my === tok && !clock && !el.dataset.held) { t0 = null; f0 = f; clock = requestAnimationFrame(tick); } };
    el.addEventListener("xq:hold", run, { signal: ac.signal });
    document.addEventListener("visibilitychange", () => { t0 = null; f0 = f; }, { signal: ac.signal });  // on from where it was
    run();
  };
  const pick = () => {
    let best = null;
    for (const [el, r] of vis) if (r >= 0.1 && (!best || r > vis.get(best))) best = el;
    if (best === on) return;
    stop(); on = best;
    // on a slow line too for a reader with a design of their own: the still is the first theme's, and one piece's
    // model (about 0.6 MB with three.js) is the price of showing them theirs
    if (on) idle(() => { if (on === best && ((!slow() && !reduced) || designed(best))) play(best).catch(e => console.warn("object", best.dataset.shot, e)); });
  };
  if (objs.length && (!reduced || objs.some(designed))) {
    const io = new IntersectionObserver(es => { for (const e of es) vis.set(e.target, e.isIntersecting ? e.intersectionRatio : 0); pick(); },
      { threshold: [0, 0.1, 0.25, 0.5, 0.75, 1] });
    objs.forEach(el => io.observe(el));
    addEventListener("xqdesign:change", () => { if (on) { const el = on; stop(); on = null; vis.set(el, vis.get(el)); pick(); } });
  }
}
