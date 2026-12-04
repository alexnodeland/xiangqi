// The character card (DIRECTION.md, "Tying it together": characters come alive everywhere). A piece's character in
// running text, a move's notation or a label opens one card: the floor of its well, as Learn's piece card has it (the
// character's lineage written stroke by stroke, oracle bone to brush, from docs/data/forms.svg), its readings, and the
// way to its whole entry on Learn. One module for every page: it marks the characters (scan(): on the English pages,
// a piece's character standing alone in a sentence, or leading a move's notation, becomes a button; a page's script
// marks its own with hook()), and it owns the well floor's drawing, which Learn's piece cards use too (floor(), grow(),
// stopsOf(), lineage()). The card is a popover: its ×, Escape and a tap elsewhere close it, and the keyboard goes back
// to the character that opened it. The forms and the pieces' data load with the first card opened, never before.
import { icon } from "./piece.js?v=23684cc1ed";

const W = typeof window !== "undefined" ? window : {}, DOC = typeof document !== "undefined" && document.createElementNS ? document : null;
const T = W.XQ_T || {}, t = s => T[s] || s;
const LANG = W.XQ_LANG || "en", EN = LANG === "en", ZH = LANG === "zh-Hans" ? "zh-Hans" : "zh-Hant";
const R = (DOC && DOC.documentElement.dataset.root) || "";
// the readings' order, top first: Jyutping leads on the Cantonese pages (src/i18n.py sets html[data-readings])
const JP_FIRST = /^jyutping/.test((DOC && DOC.documentElement.dataset.readings) || "");
const REDUCE = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
const NS = "http://www.w3.org/2000/svg";
const fill = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k]);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// --- the characters: each piece's, in both scripts, with the side it names (data/set.json; tests/charcard.test.mjs holds
// this to it). In Simplified, 车 马 炮 are both sides' (the red side keeps 俥 and 傌 on the Simplified pages), so a page
// that knows the side says it
export const CHARS = {
  帥: ["general", "red"], 帅: ["general", "red"], 將: ["general", "black"], 将: ["general", "black"],
  仕: ["advisor", "red"], 士: ["advisor", "black"], 相: ["elephant", "red"], 象: ["elephant", "black"],
  俥: ["chariot", "red"], 車: ["chariot", "black"], 车: ["chariot", "black"],
  傌: ["horse", "red"], 馬: ["horse", "black"], 马: ["horse", "black"],
  炮: ["cannon", "red"], 砲: ["cannon", "black"], 兵: ["soldier", "red"], 卒: ["soldier", "black"],
};

// --- the well floor: what a piece's well shows once the piece is lifted out, its character growing up. Each stop is
// a script the floor prints (oracle bone, bronze, seal: the side's lineage sources, which are src/glyphs.py's well
// floors) and today's, the page's own kaishu
const ch = d => LANG === "zh-Hans" ? d.simp : d.trad;  // a piece's character in the page's script
const STOPS = () => [["oracle bone", t("Oracle bone"), t("1250–1050 BC")], ["bronze", t("Bronze"), t("1046–771 BC")],
  ["seal", t("Seal"), t("221 BC")]];
export const stopsOf = d => { const forms = (d.refs && d.refs.lineage) || [];
  return STOPS().map(([s, nm, dt]) => ({ script: s, nm, dt, chars: [...new Set(forms.filter(f => f.script === s).map(f => f.what))] }))
    .filter(x => x.chars.length).concat({ script: "today", nm: t("Today"), dt: t("since the 4th century"), chars: [] }); };
// a lineage's caption: the scripts it shows (oracle bone, bronze, seal), and the character when the well traces a
// part of the piece's character (仕's shows 士): built from the well's sources (src/refs.py)
// (English "Lineage of 石: oracle bone, bronze, seal"; Chinese "石的字形演變：甲骨文、金文、篆書", "木 + 目（甲骨文）")
export const lineage = d => { const forms = (d.refs && d.refs.lineage) || [];
  const chars = [...new Set(forms.map(s => s.what))], list = a => a.join(EN ? ", " : "、");
  const scripts = [...new Set(forms.map(s => t(s.script)))];
  if (chars.length === 1) return chars[0] === d.trad ? list(scripts)
    : fill(t("Lineage of {c}: {scripts}"), { c: chars[0], scripts: list(scripts) });
  const by = new Map(); for (const s of forms) by.set(s.script, (by.get(s.script) || []).concat(s.what));
  return list([...by].map(([sc, cs]) => EN ? `${t(sc)} ${[...new Set(cs)].join(" + ")}` : `${[...new Set(cs)].join(" + ")}（${t(sc)}）`)); };
/** A well floor, as markup: the floor (a loupe) with the lifted piece beside it, a stop for each script, and its
 * caption (note: a footnote after it, Learn's). The forms are written in by grow(). */
export const floor = (d, side, kind, note = "") => { const st = stopsOf(d), last = st.length - 1;
  return `<figure class="lw" data-side="${side}"><div class="lw-floor"><div class="loupe">` +
    `<svg class="lw-art" viewBox="0 0 2000 2000" role="img" aria-label="${esc(ch(d))}: ${esc(lineage(d))}"><circle class="lw-fl" cx="1000" cy="1000" r="1000"/>` +
    `<g class="lw-forms"></g><text class="lw-kai" x="1000" y="1000" lang="${ZH}">${esc(ch(d))}</text></svg></div>` +
    `<span class="lw-piece" aria-hidden="true">${icon({ side, kind })}</span></div>` +
    `<div class="lw-stops" role="radiogroup" aria-label="${esc(fill(t("The forms of {c}"), { c: ch(d) }))}">` +
    st.map((s, i) => `<button type="button" role="radio" class="ls pm" aria-checked="${i === last}" tabindex="${i === last ? 0 : -1}">` +
      `<span class="nm">${esc(s.nm)}</span><span class="dt">${esc(s.dt)}</span></button>`).join("") +
    `</div><figcaption>${esc(lineage(d))}${note}</figcaption></figure>`; };

// the forms: src/forms.py's (docs/data/forms.svg, stamped by src/i18n.py), fetched once, with the first floor written
let sheet = null, runs = 0;
export const forms = () => sheet || (sheet = fetch(R + "data/forms.svg?v=9bb28f69c1").then(r => r.ok ? r.text() : Promise.reject())
  .then(text => {
    const doc = new DOMParser().parseFromString(text, "image/svg+xml"), by = new Map();
    const hold = document.createElementNS(NS, "svg");
    hold.setAttribute("width", "0"); hold.setAttribute("height", "0"); hold.setAttribute("aria-hidden", "true");
    hold.style.position = "absolute";
    const defs = hold.appendChild(document.createElementNS(NS, "defs"));
    for (const el of doc.querySelectorAll('path[data-use="well"]')) {
      defs.appendChild(document.importNode(el, true));
      const strokes = doc.querySelector(`[id="${el.id}-strokes"]`), key = el.getAttribute("data-char") + "|" + el.getAttribute("data-script");
      by.set(key, (by.get(key) || []).concat({ id: el.id, strokes }));
    }
    document.body.appendChild(hold);
    return by;
  }).catch(() => null));
const SCRIPT = { "oracle bone": "oracle", bronze: "bronze", seal: "seal" };
// a pen piece's length from its own path data (a point, then straight steps: src/face_web.py line_path), never asked of
// a path the browser isn't drawing
const lenOf = d => { const n = d.match(/-?\d+(\.\d+)?/g).map(Number); let l = 0; for (let i = 2; i + 1 < n.length; i += 2) l += Math.hypot(n[i], n[i + 1]); return l || 1; };

/** The well floor written: one value draws everything, v from -1 (nothing yet) to the last stop (today), as the landing
 * page's 象 grows up: between two stops the next form is written in, stroke after stroke (src/strokes.py: each stroke's
 * pen runs along its center line, clipped to its own part of the form, so a stroke half written is the first half of
 * that stroke; a stroke's time follows its length, with a lift between), while the one before recedes, and today's
 * kaishu, which has no strokes here, comes in by its tone. Without the forms the floor shows today's character. A floor
 * written again (another piece, another card) stops the writing before it. */
export function grow(fig, d) {
  const run = ++runs, st = stopsOf(d), N = st.length - 1;
  fig.dataset.run = run;
  const live = () => +fig.dataset.run === run && fig.isConnected;
  const art = fig.querySelector(".lw-art"), host = art.querySelector(".lw-forms"), kai = art.querySelector(".lw-kai");
  const stops = [...fig.querySelectorAll(".ls")], group = fig.querySelector(".lw-stops");
  let v = N, at = N, raf = 0, layers = [], pens = [];
  const choose = i => { at = i; stops.forEach((s, k) => { s.setAttribute("aria-checked", String(k === i)); s.tabIndex = k === i ? 0 : -1; }); };
  // how much of stop i is written (0..1): its strokes in order, each by its time; or its tone where it has no pen
  const write = (i, r) => {
    const p = pens[i];
    if (!p) return;
    if (r >= 1) { if (p.drawn !== 1) { layers[i].removeAttribute("mask"); p.drawn = 1; } return; }
    if (p.drawn === 1 || p.drawn === null) layers[i].setAttribute("mask", `url(#${p.id})`);
    p.drawn = r;
    const now = r * p.ms;
    p.strokes.forEach((s, k) => {
      const [a, dur] = p.span[k], u = Math.max(0, Math.min(1, (now - a) / dur)), state = u <= 0 ? 0 : u >= 1 ? 2 : 1;
      if (state !== s.state) { s.state = state; s.done.style.display = state === 2 ? "" : "none"; s.g.style.display = state === 1 ? "" : "none"; }
      if (state !== 1) return;
      const at = u * s.len;
      for (const q of s.pieces) {
        const shown = Math.max(0, Math.min(q.len, at - q.from));
        q.p.setAttribute("stroke-dashoffset", (q.len + 1 - shown).toFixed(1));
        q.p.style.visibility = shown > 0 ? "" : "hidden";  // a piece not begun shows no round end
      }
    });
  };
  const draw = x => {
    v = Math.max(-1, Math.min(N, x));
    const i = Math.ceil(v), f = 1 - (i - v);  // stop i is being written, f of the way; stop i-1 recedes
    layers.forEach((el, k) => {
      let o = 0;
      if (k === i) o = pens[k] ? 1 : f;
      else if (k === i - 1 && f < 1) o = f < 0.4 ? 1 - 0.9 * f / 0.4 : 0.1 * (1 - (f - 0.4) / 0.6);
      el.style.opacity = o.toFixed(3);
    });
    if (i >= 0) write(i, f);
    if (i >= 1) write(i - 1, 1);
    const near = Math.round(v);
    if (v >= 0 && Math.abs(v - near) < 0.02 && near !== at) choose(near);
  };
  const ease = u => u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
  const glide = (to, ms = 420) => {
    cancelAnimationFrame(raf);
    if (REDUCE.matches || !layers.length) { draw(to); choose(to); return; }
    const from = v, t0 = performance.now();
    const step = now => { if (!live()) return;
      const u = Math.min(1, (now - t0) / ms);
      draw(from + (to - from) * ease(u));
      if (u < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  };
  // the stops: a tap, or the arrow keys between them
  stops.forEach((s, i) => s.addEventListener("click", () => { choose(i); glide(i); }));
  group.addEventListener("keydown", e => {
    const i = { ArrowLeft: at - 1, ArrowUp: at - 1, ArrowRight: at + 1, ArrowDown: at + 1, Home: 0, End: N }[e.key];
    if (i === undefined) return;
    e.preventDefault();
    const k = Math.max(0, Math.min(N, i));
    choose(k); stops[k].focus(); glide(k);
  });
  // a tap on the floor writes it again
  let play = () => {};
  art.addEventListener("click", () => { if (layers.length && !REDUCE.matches) play(); });
  forms().then(by => {
    if (!live() || !by) return;
    // a layer per stop: its forms (red's elephant: 木 and 目 together, each already in its place), and today's kaishu
    layers = st.map((s, i) => {
      if (i === N) return kai;
      const g = host.appendChild(document.createElementNS(NS, "g")), found = s.chars.length > 1 ? s.chars : [s.chars[0]];
      const parts = found.flatMap(c => by.get(c + "|" + SCRIPT[s.script]) || []);
      for (const f of parts) { const u = g.appendChild(document.createElementNS(NS, "use")); u.setAttribute("href", "#" + f.id); }
      g.dataset.parts = parts.length;
      // its pen: a mask holding, for each stroke (red's elephant: 木's, then 目's), its region, shown once the stroke is
      // whole, and its pen pieces in a group clipped to the region, shown while it is being written
      if (REDUCE.matches || !parts.length || parts.some(f => !f.strokes)) { pens[i] = null; return g; }
      const mk = (tag, attrs, parent) => { const e = parent.appendChild(document.createElementNS(NS, tag)); Object.entries(attrs).forEach(([a, b]) => e.setAttribute(a, b)); return e; };
      const m = mk("mask", { id: `lw-pen-${run}-${i}`, maskUnits: "userSpaceOnUse", x: 0, y: 0, width: 2000, height: 2000 }, art);
      const strokes = [];
      for (const q of parts.flatMap(f => [...f.strokes.children])) {
        if (q.classList.contains("r")) {
          const c = mk("clipPath", { id: `lw-c-${run}-${i}-${strokes.length}` }, art);
          mk("path", { d: q.getAttribute("d"), "clip-rule": "evenodd" }, c);
          const done = mk("path", { d: q.getAttribute("d"), fill: "#fff", "fill-rule": "evenodd" }, m);
          const pg = mk("g", { "clip-path": `url(#${c.id})`, fill: "none", stroke: "#fff", "stroke-linecap": "round", "stroke-linejoin": "round" }, m);
          done.style.display = pg.style.display = "none";
          strokes.push({ done, g: pg, pieces: [], len: 0, state: 0 });
        } else if (strokes.length) {
          const s = strokes[strokes.length - 1], pp = mk("path", { d: q.getAttribute("d"), "stroke-width": q.dataset.w }, s.g);
          const len = lenOf(q.getAttribute("d"));
          pp.setAttribute("stroke-dasharray", `${len + 1} ${len + 1}`);
          s.pieces.push({ p: pp, from: s.len, len });
          s.len += len;
        }
      }
      // a stroke's time follows its length (a short one still takes MIN), with a lift between; the form takes longer
      // the more strokes it has
      const n = strokes.length, ms = Math.max(1000, Math.min(2300, 400 + 130 * n)), lift = 50, MIN = 100;
      const total = strokes.reduce((a, s) => a + s.len, 0), durs = strokes.map(s => Math.max(MIN, s.len * (ms - lift * (n - 1)) / (total || 1)));
      const k = (ms - lift * (n - 1)) / durs.reduce((a, b) => a + b, 0);
      let t0 = 0;
      const span = durs.map(dd => { const sp = [t0, dd * k]; t0 += dd * k + lift; return sp; });
      pens[i] = { id: m.id, strokes, span, ms, drawn: null };
      return g;
    });
    fig.classList.add("drawn");
    // hooks for the site's own checks: stop the writing and draw v = x; where each stroke of stop i ends
    fig.xqWrite = x => { cancelAnimationFrame(raf); draw(x); };
    fig.xqEnds = i => pens[i] ? pens[i].span.map(([a, dd]) => (a + dd) / pens[i].ms) : [];
    // the writing, once: each script written in (its own time, by its strokes) and held (0.45 s, the first longer), then
    // today's character
    play = () => {
      cancelAnimationFrame(raf);
      const keys = [[0, -1]];
      let t0 = 120;
      for (let i = 0; i <= N; i++) { t0 += i === N ? 520 : pens[i] ? pens[i].ms : 650; keys.push([t0, i]); t0 += i === 0 ? 700 : 420; if (i < N) keys.push([t0, i]); }
      const start = performance.now();
      const step = now => { if (!live()) return;
        const u = now - start;
        let k = 1;
        while (k < keys.length - 1 && keys[k][0] <= u) k++;
        const [ta, va] = keys[k - 1], [tb, vb] = keys[k];
        draw(va + (vb - va) * Math.max(0, Math.min(1, (u - ta) / (tb - ta || 1))));
        if (u < keys[keys.length - 1][0]) raf = requestAnimationFrame(step); else choose(N);
      };
      draw(-1);
      raf = requestAnimationFrame(step);
    };
    if (REDUCE.matches) draw(N); else play();
  });
}

// --- the characters marked: a button for each, in the sentence's own type --------------------------------------------
const HAN = /[\u3400-\u9fff\uf900-\ufaff]/;
const MOVE = /^[前中後后]?.[一二三四五六七八九\uff11-\uff19]?[進退平进]/;  // a move's notation: its piece leads, or follows 前 中 後
const SKIP = "a,button,select,textarea,input,label,summary,[role=button],[role=radio],[role=tab],[tabindex],.term,.say,svg,script,style,code," +
  "h1,h2,h3,h4,[aria-hidden=true],.sr,.rail,.lw,.cc,.xc,.tip,.opening,.site-nav,.site-foot,[data-cc=off]";
/** A piece's character as a button: the side and kind where the page knows them (Simplified 车 马 炮 are both sides'). */
export const hook = (c, side, kind) => { const [k0, s0] = CHARS[c] || [];
  return `<button type="button" class="xc" lang="${EN ? "zh-Hant" : ZH}" aria-haspopup="dialog" aria-expanded="false" data-c="${esc(c)}" data-side="${side || s0}" data-kind="${kind || k0}">${esc(c)}</button>`; };
/** A sentence of the data set into an English page (its HTML, escaped), each run of characters in it in its own lang:
 * so the run keeps whole (guide.css keeps keep-all to the runs: on a whole paragraph WebKit breaks an English word after
 * its apostrophe). A Chinese page is Chinese throughout, and gets its sentence back as it is. */
export const zhRuns = html => EN ? html.replace(/[\u3400-\u9fff\uf900-\ufaff]{2,}/g, r => `<span lang="zh-Hant">${r}</span>`) : html;
/** Mark the pieces' characters in a page's sentences (the English pages: in Chinese prose a lone 馬 or 將 is a word of
 * the sentence, not the piece): a character standing alone among the English, or leading a move's notation (馬八進七).
 * Every one, the character a place is about too (a piece's own card names both sides: Alex, 2026-12-02, "Why is this one
 * missing underline?"). */
export function scan(root) {
  if (!EN || !DOC || !root) return;
  const walk = DOC.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n =>
    HAN.test(n.data) && !(n.parentElement && n.parentElement.closest(SKIP)) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT });
  const nodes = [];
  while (walk.nextNode()) nodes.push(walk.currentNode);
  for (const n of nodes) {
    const parts = n.data.split(/([\u3400-\u9fff\uf900-\ufaff]+)/);
    let html = "", hit = false;
    for (const p of parts) {
      if (!p) continue;
      const lone = [...p].length === 1 && CHARS[p];
      const move = !lone && MOVE.test(p) && [...p].length === 4 && [...p].findIndex(c => CHARS[c]) <= 1 ? [...p].findIndex(c => CHARS[c]) : -1;
      if (lone) { html += hook(p); hit = true; }
      else if (move >= 0) { const cs = [...p]; html += esc(cs.slice(0, move).join("")) + hook(cs[move]) + esc(cs.slice(move + 1).join("")); hit = true; }
      else html += esc(p);
    }
    if (hit) { const span = DOC.createElement("span"); span.innerHTML = html; n.replaceWith(...span.childNodes); }
  }
}

// --- the card --------------------------------------------------------------------------------------------------------
const XICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg>';
let data = null, card = null, opener = null;
const pieces = () => data || (data = fetch(R + "data/set.json").then(r => r.json()).then(D => D.pieces).catch(() => { data = null; return null; }));
const SIDE = () => ({ red: t("Red"), black: t("Black") });
const nameOf = (p, side) => EN ? `${SIDE()[side]} ${p.en.toLowerCase()}` : `${SIDE()[side]}${ch(p[side])}`;
// the character as Pleco, the dictionary app, sets an entry: large, the other script beside it where it differs
// ([将]), then a line for each language, its name, its reading and its own Hear it button (js/terms.js, window.XQ_HEAR:
// the device's voice; Mandarin is given the simplified form, Cantonese the traditional)
const other = d => { const o = LANG === "zh-Hans" ? d.trad : d.simp; return !o || o === ch(d) ? "" :
  `<span class="tc-dash" lang="${LANG === "zh-Hans" ? "zh-Hant" : "zh-Hans"}" title="${esc(t(LANG === "zh-Hans" ? "traditional" : "simplified"))}">[${esc(o)}]</span>`; };
const reading = (k, r, said, d) => `<div class="tc-reading"><span class="tc-label">${esc(t(k === "cmn" ? "Mandarin" : "Cantonese"))}</span>` +
  `<span class="tc-rd">${esc(r)}</span>${W.XQ_HEAR ? W.XQ_HEAR.button(k, said, ch(d), r) : ""}</div>`;
const readings = d => { const l = [reading("cmn", d.pinyin, d.simp, d), reading("yue", d.jyutping, d.trad, d)];
  return `<div class="tc-readings cc-readings">${(JP_FIRST ? l.reverse() : l).join("")}</div>`; };
function close(back = true) {
  if (!card || card.hidden) return;
  if (W.XQ_HEAR) W.XQ_HEAR.stop();  // what Hear it began ends with its card
  card.hidden = true;
  card.querySelector(".cc-body").innerHTML = "";  // stops the writing
  if (opener) { opener.setAttribute("aria-expanded", "false"); if (back && opener.isConnected) opener.focus({ preventScroll: true }); }
  opener = null;
}
function place(from) {
  const r = from.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight, m = 8, bar = 60;
  const x = Math.max(m, Math.min(innerWidth - w - m, r.left + r.width / 2 - w / 2));
  // under the bar where the screen has the room; on a phone on its side, where it hasn't, over the bar, whole
  const below = r.bottom + 10, above = r.top - 10 - h, top = h > innerHeight - bar - m ? m : bar;
  const y = below + h <= innerHeight - m || above < top ? Math.min(below, Math.max(top, innerHeight - h - m)) : above;
  card.style.left = Math.round(x) + "px"; card.style.top = Math.round(Math.max(m, y)) + "px";
}
async function open(btn) {
  if (opener === btn && card && !card.hidden) { close(); return; }
  close(false);
  const P = await pieces();
  if (W.XQ_HEAR) await W.XQ_HEAR.ready;  // the recordings' list, so a line knows its speaker
  const p = P && P.find(x => x.id === btn.dataset.kind), side = btn.dataset.side;
  if (!p || !p[side]) return;
  if (!card) {
    card = document.createElement("div");
    card.className = "cc"; card.id = "xq-cc"; card.hidden = true;
    card.setAttribute("role", "dialog"); card.setAttribute("aria-labelledby", "cc-h");
    card.innerHTML = `<button type="button" class="xclose" aria-label="${esc(t("Close"))}">${XICON}</button><div class="cc-body"></div>`;
    card.querySelector(".xclose").addEventListener("click", () => close());
    // a tap in the card is the card's: the panel it may lie over (the play page's tray) never sees it as a tap elsewhere
    for (const ev of ["click", "pointerdown"]) card.addEventListener(ev, e => e.stopPropagation());
    document.body.appendChild(card);
  }
  const d = p[side], name = nameOf(p, side), id = side === "red" ? p.id : "black-" + p.id;
  card.querySelector(".cc-body").innerHTML = `<div class="cc-head"><b class="cc-c" lang="${ZH}">${esc(ch(d))}</b>${other(d)}` +
    `<p class="cc-h" id="cc-h">${esc(name)}</p></div>` + readings(d) + floor(d, side, p.id) +
    `<a class="cc-link" href="learn-pieces.html#${id}">${esc(fill(t("Meet {name} on Learn"), { name: EN ? "the " + name.toLowerCase() : name }))}</a>`;
  if (W.XQ_HEAR) W.XQ_HEAR.wire(card);
  opener = btn; btn.setAttribute("aria-expanded", "true");
  card.hidden = false;
  place(btn);
  grow(card.querySelector(".lw"), d);
  card.querySelector(".xclose").focus({ preventScroll: true });
}
if (DOC && DOC.readyState !== undefined && typeof W.addEventListener === "function" && !W.__xqCharcard) {
  W.__xqCharcard = true;
  DOC.addEventListener("click", e => { const b = e.target.closest && e.target.closest("button.xc"); if (b) open(b); });
  // its Escape and its taps come first, so a panel it opened over (the play page's tray) stays open under it
  W.addEventListener("keydown", e => { if (e.key === "Escape" && card && !card.hidden) { e.preventDefault(); e.stopImmediatePropagation(); close(); } }, true);
  W.addEventListener("pointerdown", e => { if (card && !card.hidden && !card.contains(e.target) && !(e.target.closest && e.target.closest("button.xc"))) close(false); }, true);
  addEventListener("resize", () => { if (opener && card && !card.hidden) place(opener); });
  // the page's sentences are marked when the page is idle, never in its first frames
  const go = () => (W.requestIdleCallback || setTimeout)(() => scan(DOC.querySelector("main")), { timeout: 1500 });
  if (DOC.readyState === "loading") DOC.addEventListener("DOMContentLoaded", go); else go();
}
