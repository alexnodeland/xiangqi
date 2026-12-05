// The landing page as one object (DIRECTION.md, "The site is the board"): the real set (js/loops.js SHOTS.story) on a
// stage that stays on screen while the chapters' words scroll past, moving through its real states as the reader
// scrolls: the case closed on the table, opened on its hinge (Learn), the pieces set beside it and the board turned
// over and set up (Play); then, past the river, its colorway through the studio's themes (Design), a piece lifted
// aside and taken apart, which the reader can turn in hand (Build), and the set turned slowly round under the colophon.
// The story is in two halves around the river, each with a stage of its own (.story-obj); the one live set is drawn
// in whichever is on screen. The scroll is the only clock: each block names the span of the timeline it plays
// (data-t="from to", or "from to to" in parts) and plays it while its words are held on the screen (loops.js stand(),
// a frame a hundredth of it, from the light models, docs/models/lite); a frame is drawn only when something in it
// changed.
// Graceful by construction: the page is whole before any of this arrives. Each stage holds a still of each of its
// states (img/story/s<n>.webp, the live renderer's own frames, src/story_posters.py), the nearest shown as the reader
// scrolls, crossfading; only the first loads with the page, the others as they near. With reduced motion, the stills
// only. On a connection that saves data or is slow (2G, 3G), the stills too; three.js and the models (about 3 MB)
// load only on a fast one, once the page is idle, and the live set fades in over the still of the state it opens on.
// The live set is in the reader's design: its colors, the inscriptions it leaves off, the characters on its tops
// (js/piece.js readerSet(), js/tops3d.js) and the script on the board's face (js/saved.js readerScript(),
// js/script3d.js), and is built again whenever any of them changes.
import { inSet, onChange, readerScript, readerSet, wanted } from "./saved.js?v=98dd680ec6";

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const conn = navigator.connection;
// navigator.connection is Chromium's alone: where it's missing (Safari, Firefox) nothing says the line is slow, and the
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
const blocks = [...document.querySelectorAll(".story-half [data-t]")].map(el => ({ el, t: el.dataset.t.split(" ").map(Number),
  pace: (el.dataset.pace || "").split(" ").filter(Boolean).map(Number), words: el.querySelector(".ch-words") }));

// --- where the reader is. Nothing here reads the layout as the page scrolls (DIRECTION.md, "Performance": a frame is
// a few sums on scrollY): the story's geometry is measured once, and again only when its boxes change size (fonts
// in, a phone turned, the hand's row shown), into G, in the document's coordinates. Each block plays its part of the
// timeline while its words are held on the screen (sticky): from the moment they're held to the moment they're let
// go, so the words, their button and the set are on the screen together for the whole of it; between two blocks the
// set holds while one's words leave and the next's come. A block in parts (Build: the chariot taken apart, then the
// set turned slowly round) shares its held scroll among them by its data-pace, so its words stay on the screen to the
// story's end and the colophon comes as the set's last turn does (Alex, 2026-12-02: the close was an empty page under
// the stage; on a phone the turn plays on through the close, as the set comes down over the colophon: closing()); and
// the story's last part ends by the page's foot at the latest, or a screen taller than the colophon would never see it
// end. Words that aren't held (no style sheet) play as they pass a line a fifth of the stage down.
// Before the first, the lead: from the moment the case comes into sight under the head to the moment the first words
// are held, the set comes round and begins to open, so the story moves as soon as there's anything of it to see -----
const LEAD = 0.4;  // the part of the timeline the lead plays (the case shut, then its lid lifting)
let T = 0, G = null, tallest = 0;
// the Design chapter's note ("Shown in your studio colors"), which is true of the set except while it sweeps through
// the studio's other colorways: there it steps aside (Alex's phone, 2026-12-02: Ink and jade on the board over it).
// The span of T it is away for is the live set's (build(), from loops.js SWEEP)
const swept = document.querySelector("#design .xq-note");
let sweepSpan = null;
const docBox = (el, y) => { const r = el.getBoundingClientRect(); return { top: r.top + y, bottom: r.bottom + y }; };
function measure() {
  const y = scrollY, vh = innerHeight;
  tallest = Math.max(tallest, vh);
  const nav = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--nav-h")) || 59;
  const halves = stages.map(s => { const b = docBox(s.story, y); return { top: b.top, bottom: b.bottom, h: s.el.clientHeight }; });
  // the page's foot as the tallest window yet would reach it (a phone's toolbar gone)
  const line = nav + halves[0].h * 0.2, foot = document.documentElement.scrollHeight - tallest;
  const spans = [];
  let end = null;  // the last block's box, in the document (a phone's close starts as its words' last line leaves)
  blocks.forEach(({ el, t, pace, words }, i) => {
    // and never past the moment its half's stage is let go (its foot meets the half's): the set plays only while it's held
    const h = halves[stages.findIndex(s => s.story.contains(el))] || halves[0], gone = h.bottom - h.h - nav;
    const cs = words && getComputedStyle(words);
    let y0, y1;
    if (cs && cs.position === "sticky" && cs.display !== "contents") {
      // held from when its top meets its sticky line to when its box's foot pushes it on
      const box = docBox(words.parentElement, y), top = parseFloat(cs.top) || 0;
      y0 = box.top - top; y1 = Math.min(gone, box.bottom - words.offsetHeight - top);
      if (i === blocks.length - 1) end = box;
    } else {
      const box = docBox(el, y);
      y0 = box.top - line; y1 = Math.min(gone, box.bottom - line);
    }
    if (i === blocks.length - 1) y1 = Math.min(y1, foot);
    y1 = Math.max(y0 + 1, y1);
    const w = t.slice(1).map((_, k) => pace[k] || 1), all = w.reduce((m, n) => m + n, 0);
    let at = y0;
    w.forEach((n, k) => {
      const to = k === w.length - 1 ? y1 : at + (y1 - y0) * n / all;
      spans.push({ a: t[k], b: t[k + 1], y0: at, y1: to });
      at = to;
    });
  });
  // on a phone the set's last turn goes on past the words, through the close, and ends as the colophon lands (the page's
  // foot as the tallest window yet reaches it); its parts' shares of the held scroll stay as they were
  const over = phone() && end && spans.length && foot > spans[spans.length - 1].y1;
  if (over) spans[spans.length - 1].y1 = foot;
  // the lead: from the case's first sight (a quarter of the first stage in from its top, where it rests under
  // the head) to the first words held
  const first = spans[0], seen0 = halves[0].top + halves[0].h * 0.25 - vh;
  const lead = first && first.y0 > Math.max(0, seen0) + 1 ? { y0: Math.max(0, seen0), y1: first.y0, a: first.a, b: first.a + LEAD } : null;
  if (lead) first.a = lead.b;
  const close = closing(spans, halves, nav, foot, y, over && end);
  // the story's end: the set at rest (centered over the colophon where it closes), from where it is the reader's (hand)
  G = { vh, nav, line, halves, spans, lead, close, rest: close ? close.y1 : foot };
}
// --- the close (Alex, 2026-12-02: on a wide screen the board at the foot "should be centered at least"; on a phone "make
// the bottom of the home screen more similar to what happens on the desktop"). On a wide screen the set has turned its
// last turn beside Build's words; as they leave, it moves from its six files to the middle of the page's content, and
// from its place on the screen to the middle of what's left between the bar and the colophon at the page's foot, made
// small enough to fit there, so the page closes on it. On a phone (the stage over the words: below 1024 px, but for a
// phone on its side, where the words stand beside it) Build's words leave under the stage's fade as every chapter's do,
// and as their last line dissolves the set comes down from the stage to rest in the middle of the room between the bar
// and the colophon, still turning (the orbit ends at the foot), grown up to GROW where the room allows and the board
// keeps the page's margins: its drawing, not its square, in the middle (at the story's end the set lies REST of its
// square below the square's middle, the live set's T 7 and its still s7 alike). Measured with the rest, from offsets (a
// box moved by a transform reports the same ones), and played as a transform on the last stage: a sum and a style a
// frame. With reduced motion it stays where it stands on a wide screen; on a phone it doesn't travel, it dissolves out
// of the stage and back in at its rest
const wide = matchMedia("(min-width: 1024px)");
const narrow = matchMedia("(max-width: 1023px)"), onSide = matchMedia("(max-height: 500px) and (orientation: landscape)");
const phone = () => narrow.matches && !onSide.matches;  // site.css's story on a phone, the stage over the words
const GROW = 1.3, REST = 0.07, SET_W = 0.94;  // the set at rest: 7 % of its square below the middle, 94 % of it wide
let moved = null, quiet = null;
// the stage's fade (site.css --fade), as a probe reads it
function fadeOf(st) {
  const p = document.createElement("i");
  p.style.cssText = "position:absolute;width:0;height:var(--fade,0px)";
  st.append(p);
  const f = p.offsetHeight;
  p.remove();
  return f;
}
function closing(spans, halves, nav, foot, y, end) {
  const i = stages.length - 1, s = stages[i], el = s && s.el, last = spans[spans.length - 1];
  if (!el || !last || !(wide.matches ? !reduced && foot > last.y1 + 1 : end)) return null;
  const stageBox = el.offsetParent && el.offsetParent.getBoundingClientRect(), wrap = el.parentElement.getBoundingClientRect();
  if (!stageBox) return null;
  const h = halves[i], at = Math.min(Math.max(h.top, foot + nav), h.bottom - h.h) - foot;  // the stage's top at the foot
  // what's under the set at the foot: the colophon, or the row of the reader's controls over it (.hands)
  const f = document.querySelector(".hands") || document.querySelector(".site-foot");
  const under = Math.min(tallest, f ? f.getBoundingClientRect().top + y - foot - (f.matches(".hands") ? 8 : 0) : tallest);
  const w = el.offsetWidth, ht = el.offsetHeight, room = under - nav;
  const dx = (wrap.left + wrap.right) / 2 - (stageBox.left + el.offsetLeft + w / 2);
  if (wide.matches) return { el, y0: last.y1, y1: foot, k: -1, dx,
    dy: (nav + under) / 2 - (at + el.offsetTop + ht / 2),
    s: Math.min(1, room / Math.min(w, ht)) };  // the square the camera keeps whole, in the room left
  // a phone: from the moment Build's last 40 px of words reach the stage's foot, to dissolve in its fade (the set's
  // drawing, its front well inside the stage, passes the stage's foot only once they have) to the foot
  const side = Math.min(w, ht), grow = Math.min(GROW, w / (SET_W * side), room / side);
  const gone = end.bottom - (nav + h.h) - 40;
  // and from the moment they lie wholly under the stage's ground (which lets taps through) none of theirs takes a tap,
  // or a touch in the air over the set would follow a link no one can see; the keys and the reading order keep them
  const words = blocks[blocks.length - 1].words, hide = end.bottom - (nav + h.h - fadeOf(el.offsetParent));
  return { el, y0: Math.min(gone, foot - 1), y1: foot, k: -1, dx, phone: true, dissolve: reduced, words, hide,
    dy: (nav + under) / 2 - (at + el.offsetTop + ht / 2 + REST * side * grow), s: grow };
}
function closeAt(y) {
  const c = G.close;
  if (!c) {
    if (moved) { moved.style.transform = moved.style.opacity = ""; moved = null; }
    if (quiet) { quiet.style.pointerEvents = ""; quiet = null; }
    return;
  }
  const off = !!c.words && y > c.hide;
  if (off !== (quiet === c.words)) { c.words.style.pointerEvents = off ? "none" : ""; quiet = off ? c.words : null; }
  // eased in and out; on a phone eased out only: the set comes down at once into the room the words have left, and
  // slows as it lands over the colophon
  const u = Math.max(0, Math.min(1, (y - c.y0) / (c.y1 - c.y0))), k = c.phone ? 1 - (1 - u) * (1 - u) : u * u * (3 - 2 * u);
  // a window shorter than the tallest yet scrolls on past the foot, and the colophon comes higher: the set keeps to the
  // middle of what's left (a phone's)
  const past = c.phone ? Math.max(0, y - c.y1) : 0;
  if (k === c.k && past === c.past) return;
  c.k = k; c.past = past; moved = c.el;
  // reduced motion: no travel; the set fades out of the stage and comes back at its rest (the scroll is the clock)
  const m = c.dissolve ? (k < 0.5 ? 0 : 1) : k;
  if (c.dissolve) c.el.style.opacity = Math.abs(2 * k - 1).toFixed(3);
  c.el.style.transform = m || past ? `translate(${(c.dx * m).toFixed(1)}px, ${(c.dy * m - past / 2).toFixed(1)}px) scale(${(1 + (c.s - 1) * m).toFixed(4)})` : "";
}
function timeline(y) {
  const { spans, lead } = G;
  if (!spans.length) return 0;
  if (lead && y < lead.y1) return lead.a + (lead.b - lead.a) * Math.max(0, (y - lead.y0) / (lead.y1 - lead.y0));
  let t = lead ? lead.b : spans[0].a;
  for (const s of spans) {
    if (y < s.y0) break;  // not reached yet: the last one's end holds
    t = y >= s.y1 ? s.b : s.a + (s.b - s.a) * (y - s.y0) / (s.y1 - s.y0);
  }
  return t;
}
// a stage's box on the screen (its top and foot, in the viewport): sticky at the bar's foot within its half
const stageAt = (i, y) => { const h = G.halves[i], top = Math.min(Math.max(h.top, y + G.nav), h.bottom - h.h) - y; return [top, top + h.h]; };
// the half on screen: the one whose story holds the line, or else the nearer
function current(y) {
  const mid = y + G.line;
  let best = stages[0], d = Infinity;
  stages.forEach((s, i) => { const h = G.halves[i], e = mid < h.top ? h.top - mid : mid > h.bottom ? mid - h.bottom : 0; if (e < d) { d = e; best = s; } });
  return best;
}
// a stage on screen, or not; near enough to build the set for (half a screen away); near enough to fetch its stills
const seen = (s, y) => { const [a, b] = stageAt(stages.indexOf(s), y); return b > 0 && a < G.vh; };
const nearby = (s, y) => { const [a, b] = stageAt(stages.indexOf(s), y); return b > -G.vh / 2 && a < G.vh * 1.5; };

// --- the stills: each stage's nearest state, crossfading (and only loaded as it nears) ------------------------------
// Each still in the reader's set of tops, where it is drawn in it (data-sets: src/story_posters.py --tops draws the
// live renderer's stills again in each set, img/story/<set>/, img/obj/<set>/; the case shut shows no top, and has none)
const inSetOf = (src, img) => inSet(src, img.dataset.sets, readerSet());
// every still given its source already (the Build page's stand-ins have theirs in the markup) to the set now, from the
// one it is drawn from (data-src, or its first source); one in the reader's design (a blob, js/renders.js) is redrawn
// there
function retopStills() {
  for (const img of document.querySelectorAll("img[data-sets]")) {
    const base = img.dataset.base || (img.dataset.base = img.dataset.src || img.getAttribute("src") || ""), now = img.getAttribute("src");
    if (!base || !now || now.startsWith("blob:")) continue;
    const want = inSetOf(base, img);
    if (now !== want) img.src = want;
  }
}
retopStills();
addEventListener("xqtops:change", retopStills);
function still(s, t, y) {
  let best = s.posters[0];
  for (const p of s.posters) if (Math.abs(p.at - t) < Math.abs(best.at - t)) best = p;
  // fetched only once its stage is within two screens: this one, and then its neighbors, so the next is in hand before
  // it's needed (src/i18n.py points data-src at ../ on the Chinese pages)
  if (stageAt(stages.indexOf(s), y)[0] < 2 * G.vh) {
    const i = s.posters.indexOf(best), load = p => { if (p.img && !p.img.getAttribute("src") && p.img.dataset.src) p.img.src = inSetOf(p.img.dataset.src, p.img); };
    load(best);
    if (best.img.complete) s.posters.slice(Math.max(0, i - 1), i + 2).forEach(load);
    else best.img.addEventListener("load", () => s.posters.slice(Math.max(0, i - 1), i + 2).forEach(load), { once: true });
  }
  if (best === s.shown) return;
  s.shown = best;
  for (const p of s.posters) p.el.classList.toggle("on", p === best);
}

// --- the live set ------------------------------------------------------------------------------------------------------
// A frame is drawn only when what it shows changed (the timeline's place, the box, the shade, the hand): after the
// scroll stops, nothing more is drawn until the next input
let live = null, gen = 0, raf = 0;
// the half off screen gives its frame back (its still stands for it again)
const unghost = s => { if (s.ghost) { s.ghost.width = s.ghost.height = 0; s.ghost.remove(); s.ghost = null; } if (!live || live.at !== s) s.el.classList.remove("is-in"); };
const draw = () => {
  raf = 0;
  if (!G) measure();
  const y = scrollY;
  T = timeline(y);
  closeAt(y);
  const on = current(y), any = stages.some(s => nearby(s, y));
  for (const s of stages) if (!live || s !== on) still(s, T, y);
  for (const s of stages) if (!seen(s, y)) unghost(s);
  sleep(any);
  if (!live) return;
  if (live.at !== on) {  // the set goes to the half on screen; the half it leaves keeps its last frame, as it was
    const was = live.at;
    if (was && seen(was, y)) {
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
    live.fit(1);
    live.f = null;
    requestAnimationFrame(() => on.el.classList.add("is-in"));
  }
  // a phone's close grows the set (up to 1.3x): from its start it is drawn at that size, as sharp as it was in the
  // stage, and back at its own a quarter of a screen before it (one resize each way, never one a frame)
  const c = G.close, grow = c && c.phone && live.at.el === c.el && y > c.y0 - (live.k > 1 ? G.vh / 4 : 0) ? c.s : 1;
  if (grow !== live.k) { live.fit(grow); live.f = null; }
  const f = 1 + T * 100;
  if (f !== live.f) {  // the timeline's own place, never rounded to a frame: a scroll of a few pixels moves the set
    live.f = f;
    live.l.frame(f);
    leaders(on.el, live.l);
    // a half on screen without the set (the other side of the river) shows its frame as it is now, not its still: at the
    // river both halves are at the same state, set up for a game
    for (const s of stages) {
      if (s === on || !seen(s, y)) continue;
      const g = s.ghost || (s.ghost = Object.assign(document.createElement("canvas"), { className: "ghost" }));
      g.setAttribute("aria-hidden", "true");
      if (g.width !== live.canvas.width || g.height !== live.canvas.height) { g.width = live.canvas.width; g.height = live.canvas.height; }
      const x = g.getContext("2d"); x.clearRect(0, 0, g.width, g.height); x.drawImage(live.canvas, 0, 0);
      if (g.parentElement !== s.el) s.el.append(g);
      s.el.classList.add("is-in");
    }
  }
  hand.update(y);
  if (swept && sweepSpan) swept.classList.toggle("away", T > sweepSpan[0] && T < sweepSpan[1]);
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
  if (live && !napping) napping = setTimeout(() => { napping = null; if (!G) measure(); if (!stages.some(s => nearby(s, scrollY))) { asleep = true; letGo(); } }, 1500);
}
function letGo() {
  if (!live) return;
  gen++;
  live.l.dispose(); live.canvas.remove();
  for (const st of stages) { st.el.classList.remove("is-in"); unghost(st); }
  live = null;
  if (swept) swept.classList.remove("away");  // the stills are in the reader's colors, or the note's own
}
let wake = () => {};
const ask = () => { if (stage && !raf) raf = requestAnimationFrame(draw); };  // no stage on this page: no story
addEventListener("scroll", ask, { passive: true });
// the geometry again once a box of the story changes size (a font in, the words' hand row shown, a turned phone); the
// window's height alone (a phone's toolbar) moves no box, as the story is laid out in svh, but a window taller than
// any yet moves the page's foot (the story's last part ends by it)
const remeasure = () => { G = null; ask(); };
addEventListener("resize", () => { if (G) { G.vh = innerHeight; if (innerHeight > tallest) G = null; } ask(); }, { passive: true });
if (stage) {
  const ro = new ResizeObserver(remeasure);
  stages.forEach(s => ro.observe(s.story));
  blocks.forEach(b => b.words && ro.observe(b.words));
  const main = document.querySelector("main");
  if (main) ro.observe(main);  // anything above the story that grows or shrinks moves it
}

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

// --- a hand on the set. Two holds, one machinery: the chariot held aside in Build's part, and the whole set at the
// story's end (Alex, 2026-12-02: "when you're scrolled all the way to the bottom, the model then becomes manipulable…
// and when you start to scroll back up, it swings back into the correct position and locks into the animations for
// everything above"). Each is a pose (turned, over, closer) the reader moves: a sideways drag (with a little run-on as
// it's let go), the buttons (Turn it over; at the end the row of round ones under the set), the arrow keys on them, and
// at the end a pinch, or the wheel or a trackpad's pinch with ctrl or ⌘ (a plain wheel scrolls the page). A vertical
// swipe on the set always scrolls the page (touch-action: pan-y): only a pinch or a sideways drag is the set's. The end's
// pose eases home (about 350 ms) the moment the reader scrolls up from the foot, and the scroll has the set again; back
// at the foot it is theirs again. WCAG 2.5.7: nothing needs a drag ---------------------------------------------------
const hand = (() => {
  const row = document.querySelector("p.hand"), btn = document.getElementById("handTurn");
  const box = document.querySelector(".hands");
  const Z = [0.7, 2.2];  // how far out and in the end's set is seen (closer, its square's soft edge cuts the board)
  const pose = whole => ({ yaw: 0, over: 0, zoom: 1, to: [0, 0, 1], whole, tw: 0 });
  const piece = pose(false), all = pose(true);
  let mode = null, spin = 0, cued = false, cueOff = 0;  // mode: "piece" while the chariot is held aside, "set" at the end
  const now = () => mode === "piece" ? piece : mode === "set" ? all : null;
  const apply = p => live && live.l.hand(p.yaw, p.over, p.zoom, p.whole);
  const near = z => Math.max(Z[0], Math.min(Z[1], z));
  const glide = (p, ms = 380) => {
    cancelAnimationFrame(p.tw); cancelAnimationFrame(spin);
    if (reduced) { [p.yaw, p.over, p.zoom] = p.to; apply(p); return; }
    const from = [p.yaw, p.over, p.zoom], t0 = performance.now();
    const step = t => {
      const k = Math.min(1, (t - t0) / ms), e = 1 - (1 - k) ** 3;
      p.yaw = from[0] + (p.to[0] - from[0]) * e; p.over = from[1] + (p.to[1] - from[1]) * e; p.zoom = from[2] + (p.to[2] - from[2]) * e;
      apply(p);
      if (k < 1) p.tw = requestAnimationFrame(step);
    };
    p.tw = requestAnimationFrame(step);
  };
  // home: the story's own pose, the shorter way round
  const home = () => {
    const a = ((all.yaw % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
    all.yaw = a; all.to = [0, 0, 1]; glide(all, 350);
  };
  const touched = () => { if (box && box.classList.contains("cue")) { clearTimeout(cueOff); box.classList.remove("cue"); } };
  const act = {
    left: p => { p.to[0] -= Math.PI / 6; glide(p); }, right: p => { p.to[0] += Math.PI / 6; glide(p); },
    over: p => { p.to[1] = p.to[1] ? 0 : 1; glide(p, p.whole ? 560 : 380); },
    in: p => { p.to[2] = near(p.to[2] * 1.25); glide(p, 220); }, out: p => { p.to[2] = near(p.to[2] / 1.25); glide(p, 220); },
    home: () => home(),
  };
  const keys = { ArrowLeft: "left", ArrowRight: "right" };
  if (btn) {
    btn.addEventListener("click", () => { if (mode === "piece") act.over(piece); });
    btn.addEventListener("keydown", e => { const k = keys[e.key]; if (!k || mode !== "piece") return; e.preventDefault(); act[k](piece); });
  }
  if (box) {
    box.addEventListener("click", e => { const b = e.target.closest("[data-act]"); if (b && mode === "set") { touched(); act[b.dataset.act](all); } });
    box.addEventListener("keydown", e => { const k = keys[e.key]; if (!k || mode !== "set" || !e.target.closest("[data-act]")) return; e.preventDefault(); touched(); act[k](all); });
  }
  // a sideways drag turns it, and runs on a little as it's let go (slowing over about half a second)
  const ptrs = new Set();
  let x0 = null, v = 0, tl = 0;
  const down = e => {
    if (!now()) return;
    ptrs.add(e.pointerId);
    if (ptrs.size > 1) { x0 = null; return; }  // two fingers: a pinch
    cancelAnimationFrame(spin); x0 = e.clientX; v = 0; tl = e.timeStamp;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) { /* a pointer already gone */ }
  };
  const move = e => {
    const p = now();
    if (x0 === null || !p) return;
    const d = (e.clientX - x0) * 0.012, dt = Math.max(1, e.timeStamp - tl);
    x0 = e.clientX; tl = e.timeStamp; v = 0.7 * d / dt + 0.3 * v;
    cancelAnimationFrame(p.tw); p.yaw += d; p.to[0] = p.yaw; apply(p); touched();
  };
  const up = e => {
    ptrs.delete(e.pointerId);
    const p = now();
    if (x0 === null) return;
    x0 = null;
    if (!p || reduced || e.type === "pointercancel" || e.timeStamp - tl > 80 || Math.abs(v) < 4e-4) return;
    let last = performance.now(), w = v;
    const step = t => {
      const dt = t - last; last = t; w *= Math.exp(-dt / 170);
      if (now() !== p || Math.abs(w) < 2e-5) return;
      p.yaw += w * dt; p.to[0] = p.yaw; apply(p);
      spin = requestAnimationFrame(step);
    };
    spin = requestAnimationFrame(step);
  };
  // a pinch (touch: two fingers on the set; Safari's own gesture events too), or the wheel with ctrl or ⌘ (a trackpad's
  // pinch, and Firefox's): closer or further, within Z; nothing else stops the page's own scroll
  let pinch = null, g0 = 1;
  const span = ts => Math.hypot(ts[0].clientX - ts[1].clientX, ts[0].clientY - ts[1].clientY) || 1;
  const zoomTo = z => { cancelAnimationFrame(all.tw); all.zoom = all.to[2] = near(z); apply(all); touched(); };
  const tstart = e => { if (mode !== "set" || e.touches.length !== 2) return; e.preventDefault(); pinch = { d: span(e.touches), z: all.zoom }; x0 = null; };
  const tmove = e => { if (!pinch || e.touches.length !== 2) return; e.preventDefault(); zoomTo(pinch.z * span(e.touches) / pinch.d); };
  const tend = e => { if (e.touches.length < 2) pinch = null; };
  const gstart = e => { if (mode !== "set") return; e.preventDefault(); g0 = all.zoom; };
  const gchange = e => { if (mode !== "set") return; e.preventDefault(); if (!pinch) zoomTo(g0 * e.scale); };
  const wheel = e => {
    if (mode !== "set" || !(e.ctrlKey || e.metaKey)) return;
    e.preventDefault(); zoomTo(all.zoom * Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.06 : 0.01)));
  };
  return {
    start(canvas) {
      if (row) row.hidden = false;
      canvas.addEventListener("pointerdown", down);
      canvas.addEventListener("pointermove", move);
      canvas.addEventListener("pointerup", up);
      canvas.addEventListener("pointercancel", up);
      const active = { passive: false };  // only while the canvas takes events at all (held): otherwise taps pass it by
      canvas.addEventListener("touchstart", tstart, active);
      canvas.addEventListener("touchmove", tmove, active);
      canvas.addEventListener("touchend", tend);
      canvas.addEventListener("touchcancel", tend);
      canvas.addEventListener("gesturestart", gstart, active);
      canvas.addEventListener("gesturechange", gchange, active);
      canvas.addEventListener("wheel", wheel, active);
    },
    /** Who holds the set at y: the chariot's window of the timeline, or the story's end (the set at rest, centered). */
    update(y) {
      const was = mode;
      mode = !live ? null : T > 5.36 && T < 5.84 ? "piece" : G && y >= G.rest - 6 ? "set" : null;
      if (btn) btn.setAttribute("aria-disabled", String(mode !== "piece"));
      if (live) live.canvas.classList.toggle("held", !!mode);
      if (was === mode) return;
      if (was === "set") home();  // scrolled up from the foot: back to the story's pose, and the scroll has it again
      if (box) {
        box.classList.toggle("on", mode === "set");
        if (mode === "set" && !cued) { cued = true; box.classList.add("cue"); cueOff = setTimeout(touched, 6000); }
        if (mode !== "set" && box.contains(document.activeElement)) document.activeElement.blur();
      }
    },
  };
})();

// the reader's design: design.js only when one is saved (or once the studio saves one in another tab), as every page
// loads it, so it shows it and handles the note's "Show the original"; and for the live set, whose models need its
// slots, the first theme's without one. The themes the Design chapter passes through are the studio's own
// (js/saved.js reads the store, for every page)
let started = null;
const design = () => import("./design.js?v=d923e2393d");
const begin = () => started || (started = design().then(D => D.start().then(() => D)));
if (wanted()) begin().catch(() => {});
else {  // a design made in the studio in another tab, while this page is open
  const first = onChange(() => { if (wanted()) { removeEventListener("storage", first); begin().catch(() => {}); } });
}
async function look() {
  const D = started ? await started : await design();
  await D.load();
  const { studio, catalogue } = D.state;
  const theme = th => ({ colours: Object.fromEntries(["board", "red", "black"].map(g => [g, [...th[g]]])), off: new Set() });
  const sweep = studio.themes.slice(1).map(th => D.materials(theme(th), catalogue)), tops = readerSet(), script = readerScript();
  // the design's colors where they differ from the first theme's, and its inscriptions left off either way
  const first = () => D.materials(theme(studio.themes[0]), catalogue);
  if (D.state.applied && D.state.design) return { mats: D.state.materials || first(), off: D.state.design.off, studio, sweep, script, tops };
  return { mats: first(), off: new Set(), studio, sweep, script, tops };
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
// every change of the reader's design counts here: a set built while another came (another tab's, while this one was
// in the background) is built again in the newest (a change that came mid-build used to be dropped)
let designs = 0;
async function build() {
  const my = gen, mine = designs;
  const ROOT = document.documentElement.dataset.root || "";
  cells = cells || fetch(ROOT + "renders/fold/cells.json").then(r => r.json());
  const [{ stand, SWEEP }, L, c] = await Promise.all([import("./loops.js?v=ada093a2db"), look(), cells]);
  if (my !== gen) return;
  // while the set wears the studio's other colorways, from the first wipe out of the reader's own to the last back in
  sweepSpan = [SWEEP[0] + SWEEP[1] * SWEEP[2], SWEEP[0] + SWEEP[1] * (L.sweep.length + 1)];
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  const l = await stand(canvas, { shot: "story", mats: L.mats, off: L.off, studio: L.studio, cells: c, sweep: L.sweep, shade: shadeOf(stage), script: L.script, tops: L.tops });
  if (my !== gen) { l.dispose(); return; }
  live = { l, canvas, at: null, k: 1, tops: L.tops };
  Object.assign(canvas.dataset, { tops: l.tops.set, swapped: l.tops.swapped, script: l.script.script, scripted: l.script.swapped });  // what src/design_check.py reads
  if (mine !== designs) { letGo(); return build(); }
  // drawn at its box's size, or at its grown size while a phone's close has grown it (k), so it is as sharp there
  live.fit = (k = live.k) => {
    const el = (live.at || stages[0]).el;
    live.k = k; l.size(Math.max(1, el.clientWidth * k), Math.max(1, el.clientHeight * k));
  };
  if (!resized) { resized = new ResizeObserver(() => { if (live) { live.fit(); live.f = null; ask(); } }); resized.observe(stage); }
  hand.start(canvas);
  draw();
}
// a design changed (here, in the studio in another tab, or "Show the original"): the set again, in it
addEventListener("xqdesign:change", () => {
  designs++;
  if (!live) return;  // (none yet, or one on its way, which sees the change when it's in)
  letGo();
  build().catch(() => {});
});
// the set on its tops changed alone (js/piece.js; with a design's colors, xqdesign:change has built it again already)
addEventListener("xqtops:change", () => {
  if (live && live.tops === readerSet()) return;
  designs++;
  if (!live) return;
  letGo();
  build().catch(() => {});
});
// the mode or the reader's colors changed: the shadow's shade with them
const reshade = () => { if (live) { const c = shadeOf(stage); if (c) { live.l.shade(c); live.f = null; ask(); } } };
matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", reshade);
new MutationObserver(reshade).observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme", "data-mode"] });

// a reader's design the stills can't be shown in here (no WebGL2; the renders refused): a still that has had its source
// (still() gives it one as its stage nears) for eight seconds with its stage on screen, and is still not in the design
// (js/renders.js's blob), is shown as it is, in the set's own colors, as the Build page's are; a still that never had
// its source is never marked, so it stays gray until it is in the design. The word saying so lies on the stage, and
// site.css shows it only while the still on show is one shown as it is (never over a recolored one, nor the live set)
if (stage && wanted() && "IntersectionObserver" in window) {
  const T = window.XQ_T || {}, t = s => T[s] || s;  // see src/i18n.py
  const timers = new Map(), shown = new Set();
  const mark = (el, img) => {
    timers.delete(img);
    if (!shown.has(el) || img.src.startsWith("blob:")) return;
    img.dataset.ownColours = "";
    if (!el.querySelector(":scope > .own-c")) el.insertAdjacentHTML("beforeend", `<span class="own-c">${t("In the set's own colors")}</span>`);
  };
  const arm = el => el.querySelectorAll(".poster img[data-render]").forEach(img => {
    if (timers.has(img) || !img.getAttribute("src") || img.src.startsWith("blob:") || "ownColours" in img.dataset) return;
    timers.set(img, setTimeout(() => mark(el, img), 8000));
  });
  const disarm = el => el.querySelectorAll(".poster img[data-render]").forEach(img => { clearTimeout(timers.get(img)); timers.delete(img); });
  const own = new IntersectionObserver(es => es.forEach(({ target: el, isIntersecting: on }) => {
    if (on) { shown.add(el); arm(el); } else { shown.delete(el); disarm(el); }
  }));
  stages.forEach(s => {
    own.observe(s.el);
    // a still given its source (or its recolored blob) while its stage is on screen: its eight seconds start then
    new MutationObserver(() => { if (shown.has(s.el)) arm(s.el); }).observe(s.el, { subtree: true, attributes: true, attributeFilter: ["src"] });
  });
}

if (stage) {
  draw();
  if (!reduced && !slow()) {
    // once the page has settled: a first idle moment after load, then three.js, the models, the set
    const go = () => idle(() => { if (!slow() && !live) build().catch(err => { console.warn("story", err); stage.classList.add("is-still"); }); });
    wake = () => { if (!live) go(); };
    // built once the page has settled, and only with a stage near the screen (on a phone the head comes first)
    const settle = () => { if (!G) measure(); if (stages.some(s => nearby(s, scrollY))) go(); else asleep = true; };
    if (document.readyState === "complete") settle(); else addEventListener("load", settle, { once: true });
  }
}

// --- the set's loops standing on other pages (the Build page's explode, fold, flyover and settling set: .obj[data-shot])
// Each is a loop of loops.js standing on the page (stand()), played calmly by the clock while it's the page's most
// visible one and on screen, in the reader's design (its stand-in shows until then and after: a still of the frame it
// starts from, src/story_posters.py's, which js/renders.js shows in the reader's design; or a drawing in the page's own
// colors, as the Build page's explode is); given back (its WebGL with it) once it leaves the screen, and only one at a
// time. Held (the page's pause button: data-held and the xq:hold event), its clock stops and the stand-in shows. With
// reduced motion, or on a slow line, it stays its stand-in, but for a reader with a design whose stand-in is a still
// nothing recolors (the first theme's): then it comes, with reduced motion as one frame, never moving. And it plays on
// demand there: each one this won't move by itself is marked data-ask, which js/pause.js shows as its button, held
// (Play the loop), from the first; played, it comes and moves until it is held again, as a video's play button did.
{
  const objs = [...document.querySelectorAll(".obj[data-shot]")];
  // the stills' own frames: the chariot apart and held (render/objects.py); the lid upright, the board set up, the
  // pieces settling (src/story_posters.py LOOPS)
  const KEYS = { explode: 85, fold: 50, flyover: 1, assemble: 85 };
  const FPS = 24;
  let on = null, made = null, tok = 0, clock = 0, again = () => {};
  const vis = new Map(objs.map(el => [el, 0]));
  // a stand-in drawn in the page's colors (no image: the Build page's explode) already wears the reader's design
  // (a still js/renders.js recolors, data-render, is in the reader's design too, from its passes)
  // (none for a set of tops other than the oldest, or a script on the board's face other than mixed, which only the
  // live object shows: js/piece.js, js/tops3d.js, js/script3d.js)
  const designed = el => ((wanted() && !!el.querySelector(".poster img:not([data-render])")) ||
    ((readerSet() !== "oldest" || readerScript() !== "mixed") && !!el.querySelector(".poster img")));
  // what moves by itself, and what the reader has asked to (its button played: an xq:hold that lets go)
  const auto = el => (!slow() && !reduced) || designed(el);
  const asked = new Set();
  const can = el => auto(el) || asked.has(el);
  // the one the reader last asked to move has the turn while it is on screen (the flyover and the settling set lie side
  // by side: pressing one plays that one)
  let want = null;
  objs.forEach(el => {
    if (!auto(el)) el.dataset.ask = "";
    el.addEventListener("xq:hold", e => {
      if (e.detail && !e.detail.held && el.dataset.ask !== undefined) { asked.add(el); want = el; pick(); }
    });
  });
  const stop = () => {
    tok++; cancelAnimationFrame(clock); clock = 0;  // or the next one's clock would never start
    if (made) { made.ac.abort(); made.ro.disconnect(); made.l.dispose(); made.canvas.remove(); made.el.classList.remove("is-in"); made = null; }
  };
  const play = async el => {
    const my = ++tok, mine = designs;
    const fold = el.dataset.shot === "fold";  // its pieces in their wells (the cells), as the story's
    if (fold) cells = cells || fetch((document.documentElement.dataset.root || "") + "renders/fold/cells.json").then(r => r.json())
      .catch(e => { cells = null; throw e; });
    const [{ stand }, L, c] = await Promise.all([import("./loops.js?v=ada093a2db"), look(), fold ? cells : null]);
    if (my !== tok) return;
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    const l = await stand(canvas, { shot: el.dataset.shot, mats: L.mats, off: L.off, studio: L.studio, cells: c, shade: shadeOf(el), script: L.script, tops: L.tops });
    if (my !== tok) { l.dispose(); return; }
    el.append(canvas);
    const fit = () => l.size(Math.max(1, el.clientWidth), Math.max(1, el.clientHeight));
    const ro = new ResizeObserver(fit); ro.observe(el); fit();
    const ac = new AbortController();
    made = { el, l, canvas, ro, ac, tops: L.tops };
    Object.assign(canvas.dataset, { tops: l.tops.set, swapped: l.tops.swapped, script: l.script.script, scripted: l.script.swapped });  // what src/design_check.py reads
    if (mine !== designs) { again(); return; }  // a design that came while it was built: again, in that one
    let f = KEYS[el.dataset.shot] || 1, f0 = f, t0 = null;
    l.frame(f); leaders(el, l);
    requestAnimationFrame(() => el.classList.add("is-in"));
    if (reduced && !asked.has(el)) return;  // the one frame (but for a reader who asked it to move)
    let played = 0;
    const tick = t => {
      clock = 0;
      if (my !== tok) return;
      if (el.dataset.held) { t0 = null; f0 = f; return; }  // held: the clock stops where it is (the still shows)
      if (t0 === null) t0 = t;
      const was = f;
      f = 1 + (f0 - 1 + Math.floor((t - t0) / 1000 * FPS)) % l.frames;
      l.frame(f); leaders(el, l);
      played += (f - was + l.frames) % l.frames;
      if (played >= l.frames) {  // a whole loop: its turn may pass to another as visible
        played = 0; turns.set(el, (turns.get(el) || 0) + 1);
        pick();
        if (my !== tok) return;
      }
      clock = requestAnimationFrame(tick);
    };
    const run = () => { if (my === tok && !clock && !el.dataset.held) { t0 = null; f0 = f; clock = requestAnimationFrame(tick); } };
    el.addEventListener("xq:hold", run, { signal: ac.signal });
    document.addEventListener("visibilitychange", () => { t0 = null; f0 = f; }, { signal: ac.signal });  // on from where it was
    run();
  };
  // the most visible plays; loops as visible as each other (the Build page's flyover and settling set, side by side)
  // take turns, a whole loop each: the one that has played fewer, then the first
  const turns = new Map();
  const pick = () => {
    let best = want && vis.get(want) >= 0.1 ? want : null;
    const most = Math.max(0, ...[...vis].filter(([el]) => can(el)).map(([, r]) => r));
    if (!best) for (const [el, r] of vis) {
      if (!can(el) || r < 0.1 || r < most - 0.01) continue;
      if (!best || (turns.get(el) || 0) < (turns.get(best) || 0)) best = el;
    }
    if (best === on) return;
    stop(); on = best;
    // on a slow line too for a reader with a design of their own: the still is the first theme's, and one piece's
    // model (about 0.6 MB with three.js) is the price of showing them theirs
    if (on) idle(() => { if (on === best && can(best)) play(best).catch(e => console.warn("object", best.dataset.shot, e)); });
  };
  if (objs.length) {
    const io = new IntersectionObserver(es => { for (const e of es) vis.set(e.target, e.isIntersecting ? e.intersectionRatio : 0); pick(); },
      { threshold: [0, 0.1, 0.25, 0.5, 0.75, 1] });
    objs.forEach(el => io.observe(el));
    again = () => { if (on) { const el = on; stop(); on = null; vis.set(el, vis.get(el)); pick(); } };
    addEventListener("xqdesign:change", again);
    addEventListener("xqtops:change", () => { if (made && made.tops !== readerSet()) again(); });
  }
}
