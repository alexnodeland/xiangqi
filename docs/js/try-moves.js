// The "how it moves" part of each piece card in the guide (guide.html #pieces), built by the page's own script once
// the data has loaded:
// - diagram(spec): the piece's move diagram from the lid's move guide (data/move-guide.json, which src/guide.py inlays
//   in the lid), drawn with the board's symbols;
// - mount(el, kind): a board to try the piece on. Red's piece of that kind stands where its own rule shows (SCENARIOS
//   in moves.js); the board marks, with the symbols of the move guide inside the lid, every point it can move to, the
//   points it can't reach and the pieces in the way, and the pieces it can capture. Tap a ring and it moves there;
//   only that piece moves. The line beside the board says what this position shows (explain() in moves.js), never
//   the rule, which the card states above it.
// The line and the Start again button are written at once; the board itself is drawn when it nears the screen.
// The play page (play.js) draws its board with the same grid, pieces and symbols, so this exports them.
// Every sentence and name this writes goes through t() with a literal string, translated in data/i18n/zh-Hant.json
// "js" (tests/moves.test.mjs checks every one).
import { SCENARIOS, analyse, explain, pieceAt, play, reachable } from "./moves.js?v=5b13de99b0";

export const ROOT = document.documentElement.dataset.root || "";
export const LANG = window.XQ_LANG || "en", EN = LANG === "en";
const T = window.XQ_T || {};
export const t = s => T[s] || s;
export const fill = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k]);
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const cap = s => (EN ? s[0].toUpperCase() + s.slice(1) : s);
export const SVG = "http://www.w3.org/2000/svg";
export const REDUCE = matchMedia("(prefers-reduced-motion: reduce)");

// The reader's studio design (js/design.js) colours every board this draws: custom properties on the root (guide.css
// falls back to the site's own colours) and filters for the piece tops. Its cached look goes on now, before any board
// is drawn: the guide's and the play page's heads have done it already, and this does it for a page without. The module
// itself, which reads the design afresh, follows the studio in another tab and runs the note's switch, loads only
// when a design of the reader's own is saved, so a reader without one loads nothing more.
/** The cached look of a saved design, applied to the root as the inline script in a page's head does. */
export function lookNow(storage, root, win) {
  let s, l, o;
  try { s = storage.getItem("xq-studio"); l = s && JSON.parse(storage.getItem("xq-look") || "null"); o = storage.getItem("xq-original"); } catch (e) { return null; }
  if (!l || l.v !== 1 || !l.custom || l.key !== s.replace(/^#/, "").split("&").filter(p => p.indexOf("view=")).join("&")) return null;
  if (!root.classList.contains("xq-saved")) {
    root.className += " xq-saved " + (o ? "xq-orig" : l.cls);
    if (!o) for (const k in l.vars) root.style.setProperty(k, l.vars[k]);
  }
  if (!o && l.defs && !win.document.getElementById("xq-defs")) win.document.body.insertAdjacentHTML("afterbegin", l.defs);
  return l;
}
export // whether a saved design needs design.js: any but one whose cached look is the site's own (the studio saves its first
// theme the moment it opens, so a reader who has only looked at the studio has that one saved, and loads nothing more)
const wanted = storage => {
  try {
    const s = storage.getItem("xq-studio"), l = s && JSON.parse(storage.getItem("xq-look") || "null");
    return !!s && !(l && l.v === 1 && !l.custom && l.key === s.replace(/^#/, "").split("&").filter(p => p.indexOf("view=")).join("&"));
  } catch (e) { return false; }
};
let store = null;
try { store = localStorage; } catch (e) { /* no storage: no design */ }
const withDesign = () => import("./design.js?v=8c2b629210").then(m => m.start()).catch(() => {});
if (store && wanted(store)) {
  lookNow(store, document.documentElement, window);
  withDesign();
} else if (store && window.addEventListener) {  // a design made in the studio in another tab, while this page is open
  window.addEventListener("storage", function first(e) {
    if (e.key === "xq-studio" && wanted(store)) { removeEventListener("storage", first); withDesign(); }
  });
}

export const NAME = {
  red: { general: t("red general"), advisor: t("red advisor"), elephant: t("red elephant"), horse: t("red horse"),
         chariot: t("red chariot"), cannon: t("red cannon"), soldier: t("red soldier") },
  black: { general: t("black general"), advisor: t("black advisor"), elephant: t("black elephant"), horse: t("black horse"),
           chariot: t("black chariot"), cannon: t("black cannon"), soldier: t("black soldier") },
};
// a point as the reader names it: files from red's right (as on the board), ranks from red's side
export const NUM = "一二三四五六七八九十";
const where = (x, y) => fill(t("file {f}, rank {r}"), EN ? { f: 9 - x, r: 10 - y } : { f: NUM[8 - x], r: NUM[9 - y] });

// what a position shows, by explain()'s keys
const SAY = {
  face: t("It can't step onto the black general's file: with nothing between them, the two generals would face each other."),
  corner: t("From a corner of the palace, its only move is back to the centre."),
  centre: t("From the centre, it can reach all four corners."),
  open: t("Nothing is on its eyes here, so every move is open."),
  eye: t("A piece on one of its eyes blocks the move past it."),
  bank: t("On the river bank, its two moves across the river aren't allowed."),
  free: t("Nothing stands next to it, so no move is blocked."),
  leg: t("The piece next to it blocks the two moves past it."),
  legs: t("The pieces next to it block the moves past them."),
  clear: t("Its lines are clear to the edges of the board."),
  own: t("Its own piece is in the way, so it stops short of it."),
  take: t("It can capture the first black piece in its line, but can't go past it."),
  nothing: t("Nothing to capture from here."),
  jump: t("It can jump the piece in the square, its screen, to capture the one behind."),
  home: t("It hasn't crossed the river yet, so it can only step forward."),
  across: t("It's across the river now, so it can step sideways too."),
  end: t("At the far edge of the board, the soldier can only step sideways."),
};
const line = keys => keys.map(k => SAY[k]).join(EN ? " " : "");

// --- the move diagram ----------------------------------------------------------------------------------------
// data/move-guide.json's points are [i, j], j from the bottom rank up; here 40 units a point (the palace's 60, as on
// the lid), and the symbols are the board's own at the size of the key above the cards
const MARK_AT = {
  piece: '<circle class="me" r="13"/><circle class="gap" r="10"/><circle class="pr" r="8.5"/>',
  ring: '<circle class="mv" r="7"/>',
  block: '<circle class="pb" r="8.5"/><rect class="way" x="-12" y="-12" width="24" height="24" rx="3"/>',
  x: '<circle class="ko" r="10"/><path class="no" d="M-4.5 -4.5l9 9M4.5 -4.5l-9 9"/>',
  target: '<circle class="pb" r="8.5"/><circle class="cap" r="13.5"/>',
};
const END = { piece: 17, ring: 12 };  // an arrow leaves the piece's edge and stops short of a ring, as on the lid
const r1 = v => Math.round(v * 10) / 10;
const d = pts => "M" + pts.map(q => q.map(r1).join(" ")).join("L");

export function arrow(pts, s0, s1) {
  const p = pts.map(q => [...q]), n = p.length;
  const unit = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const d0 = unit(p[0], p[1]), d1 = unit(p[n - 2], p[n - 1]), H = 9, W = 5.5;
  p[0] = [p[0][0] + d0[0] * s0, p[0][1] + d0[1] * s0];
  const tip = [p[n - 1][0] - d1[0] * s1, p[n - 1][1] - d1[1] * s1], base = [tip[0] - d1[0] * H, tip[1] - d1[1] * H];
  p[n - 1] = [tip[0] - d1[0] * H * 0.9, tip[1] - d1[1] * H * 0.9];
  const head = [[base[0] - d1[1] * W, base[1] + d1[0] * W], tip, [base[0] + d1[1] * W, base[1] - d1[0] * W]];
  return `<path class="ar" d="${d(p)}"/><path class="ah" d="${d(head)}Z"/>`;
}

// the river, as on the lid: two wavy lines
function river(y, x0, x1, pt) {
  const wave = yy => d(Array.from({ length: 61 }, (_, k) => {
    const x = x0 + (x1 - x0) * k / 60;
    return [x, yy + 0.09 * pt * Math.sin(2 * Math.PI * (x - x0) / (0.6 * pt))];
  }));
  return wave(y - 0.2 * pt) + wave(y + 0.2 * pt);
}

/** The move diagram for one piece of data/move-guide.json, as an SVG string. */
export function diagram(spec) {
  const [n, m] = spec.grid, PT = spec.palace ? 60 : 40, M = 24;
  const X = i => i * PT, Y = j => (m - 1 - j) * PT, w = (n - 1) * PT, h = (m - 1) * PT;
  const above = spec.river_above ? 0.72 * PT + 8 : 0;
  let rv = "", cut = null;
  if (spec.river_between != null) {  // between two ranks: no file line crosses it
    const y = (Y(spec.river_between) + Y(spec.river_between + 1)) / 2;
    rv = river(y, -0.3 * PT, w + 0.3 * PT, PT);
    cut = [y - 0.38 * PT, y + 0.38 * PT];
  } else if (spec.river_above) {
    rv = river(-0.72 * PT, -0.3 * PT, w + 0.3 * PT, PT);
  }
  let g = "";
  for (let j = 0; j < m; j++) g += `M0 ${Y(j)}H${w}`;
  for (let i = 0; i < n; i++) g += cut ? `M${X(i)} 0V${r1(cut[0])}M${X(i)} ${r1(cut[1])}V${h}` : `M${X(i)} 0V${h}`;
  if (spec.palace) g += `M0 0L${w} ${h}M${w} 0L0 ${h}`;
  let arrows = "";
  for (const a of spec.arrows || []) arrows += arrow(a.path.map(([i, j]) => [X(i), Y(j)]), END[a.from] || 0, END[a.to] || 0);
  if (spec.jump) {  // the cannon's capture: an arc over its screen to the target, bowing right
    const [a, b] = [spec.jump.from, spec.jump.to].map(([i, j]) => [X(i), Y(j)]);
    const c = [(a[0] + b[0]) / 2 + spec.jump.bow * PT, (a[1] + b[1]) / 2];
    arrows += arrow(Array.from({ length: 40 }, (_, k) => {
      const s = 0.12 + 0.74 * k / 39, u = 1 - s;
      return [u * u * a[0] + 2 * u * s * c[0] + s * s * b[0], u * u * a[1] + 2 * u * s * c[1] + s * s * b[1]];
    }), 0, 0);
  }
  const vb = [-M, -M - above, w + 2 * M, h + 2 * M + above];
  return `<svg class="mg" viewBox="${vb.map(r1).join(" ")}" style="--w:${r1(vb[2])}" aria-hidden="true" focusable="false">` +
    `<rect class="kb" x="${vb[0]}" y="${r1(vb[1])}" width="${vb[2]}" height="${r1(vb[3])}" rx="14"/>` +
    `<path class="gl" d="${g}"/>${rv ? `<path class="rv" d="${rv}"/>` : ""}${arrows}` +
    spec.marks.map(([k, i, j]) => `<g transform="translate(${X(i)} ${Y(j)})">${MARK_AT[k]}</g>`).join("") + "</svg>";
}

// --- the board -------------------------------------------------------------------------------------------------
// The board seen from above, edge to edge, as the 3D board is: 100 units between points (the printed pitch, 23 mm),
// the face's centre at (460, 568), red at the bottom, and the box the whole open board, body and all (src/board.py
// BX, BY; board3d.js BOARD), so the play page's 3D board seen from straight above in the same box matches it point
// for point. Inside it the body, the field and the printed face: the face is data/board-face.svg, the print's own
// outlines (src/face_web.py, from src/boardface.py's out/board/face.json), drawn once and used by every board.
export const X = i => 60 + 100 * i, Y = j => 118 + 100 * j;
export const MM = 100 / 23;  // units a millimetre
export const BODY = { x: 112.5, y: 123 };  // the open board's half-extents, mm
export const VIEW = { x: 460 - BODY.x * MM, y: 568 - BODY.y * MM, w: 2 * BODY.x * MM, h: 2 * BODY.y * MM };
export const VIEWBOX = `${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`;
/** Where a place in the drawing's units lies in its box, as percentages of the box's width and height. */
export const pct = (x, y) => ({ left: (x - VIEW.x) / VIEW.w * 100, top: (y - VIEW.y) / VIEW.h * 100 });
// the face's parts, each printed in slot 3 and each one the studio can leave out (data/studio.json features, by the
// same ids), and the sheet that holds them; src/i18n.py stamps its address with its contents' hash
export const FACE = ["lines", "river", "palace", "numbers", "talk"];
export const SHEET = `${ROOT}data/board-face.svg?v=a104e233fb`;
const FILE = { cannon: "canon" };
export const top = p => `${ROOT}img/tops/${p.side}-${FILE[p.kind] || p.kind}.png`;
// A piece seen from above, as printed (src/pieces.py): its top's disc, the recess 17.84 mm across; the glyph inlaid
// in it, drawn from the print's own outlines (data/tops.svg, src/face_web.py); and its rim, the body's band out to the
// piece's edge, 21.4 mm across. Each is its slot's colour (guide.css, site.css): the 3D board's pieces from straight
// above, and the same in every browser (an image recoloured by a filter drew washed out in WebKit below its own size).
const r2 = v => Math.round(v * 100) / 100;
export const PIECE = { r: r2(10.704 * MM), disc: r2(8.918 * MM) };
export const TOPS = `${ROOT}data/tops.svg?v=301083f295`;
/** A top's id in data/tops.svg (and its image's name in img/tops/): red-chariot, black-canon, … */
export const topId = p => `${p.side}-${FILE[p.kind] || p.kind}`;
/** A piece's rim: its body's band, from the top's disc to the piece's edge (guide.css .rim, stroke-width the band). */
export const rim = (p, cx = 0, cy = 0) => `<circle class="rim ${p.side}" cx="${cx}" cy="${cy}" r="${r2((PIECE.r + PIECE.disc) / 2)}"/>`;
/** A piece at (cx, cy) in a board's units: its disc, its glyph and its rim. */
export const piece = (p, cx = 0, cy = 0) => `<circle class="disc ${p.side}" cx="${cx}" cy="${cy}" r="${PIECE.disc}"/>` +
  `<use class="glyph ${p.side}" href="${TOPS}#${topId(p)}" transform="matrix(${MM / 100} 0 0 ${-MM / 100} ${cx} ${cy})"/>${rim(p, cx, cy)}`;
/**
 * The board, as the inside of an <svg viewBox="VIEWBOX">: the body (slot 1), the field (slot 2) and the printed face
 * (slot 3), then empty layers for marks under the pieces, the pieces and marks over them. The face is in the sheet's
 * millimetres, y up; `turned` turns it round for black at the bottom.
 */
export const grid = (turned = false) => {
  const k = MM / 100, face = ["field", ...FACE].map(f => `<use class="${f}" href="${SHEET}#${f}"/>`).join("");
  return `<rect class="body" x="${VIEW.x}" y="${VIEW.y}" width="${VIEW.w}" height="${VIEW.h}" rx="${0.8 * MM}"/>
<g class="face"${turned ? ' transform="rotate(180 460 568)"' : ""}><g transform="matrix(${k} 0 0 ${-k} 460 568)">${face}</g></g>
<g class="under"></g><g class="pcs"></g><g class="over"></g>`;
};
// the lid's symbols: a ring where it can go, a cross where it can't, a square round a piece in the way, a ring round
// a piece it can capture, and the piece itself on a bronze disc
const at = (x, y) => `transform="translate(${X(x)} ${Y(y)})"`;
export const MARK = {
  ring: (x, y) => `<circle class="mv" cx="${X(x)}" cy="${Y(y)}" r="17"/>`,
  // on a dark disc, so it never reads as a crossing of the board's lines (the palace's diagonals cross in an X)
  cross: (x, y, onPiece) => `<g class="no${onPiece ? " on" : ""}" ${at(x, y)}><circle class="ko" r="${onPiece ? 25 : 23}"/><path d="M-11 -11L11 11M11 -11L-11 11"/></g>`,
  square: (x, y) => `<rect class="way" x="${X(x) - 51}" y="${Y(y) - 51}" width="102" height="102" rx="12"/>`,
  target: (x, y) => `<circle class="cap" cx="${X(x)}" cy="${Y(y)}" r="52"/>`,
};
export const RESET = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 8.5A6 6 0 1 1 5 13.5"/><path d="M4 4v4.5h4.5"/></svg>';

// a board is drawn as it nears the screen, or when the keyboard reaches its card; until then its field keeps the
// board's place, so nothing moves when it appears
const waiting = new Map();
const near = "IntersectionObserver" in window ? new IntersectionObserver(es => es.forEach(e => {
  if (e.isIntersecting && waiting.has(e.target)) waiting.get(e.target)();
}), { rootMargin: "1000px 0px" }) : null;
let made = 0;

/** A board for red's piece of this kind, added to el: the board, the line that explains it, and Start again. */
export function mount(el, kind) {
  const start = SCENARIOS[kind], uid = ++made;
  // every line the board can give, from every point the piece can reach: each is laid under the shown one, unseen, so
  // the card's height never changes with it
  const lines = [...new Set(reachable(start).map(pos => line(explain(kind, analyse(pos, pos[0].x, pos[0].y)))))];
  el.insertAdjacentHTML("beforeend", `<div class="try-board"><div class="try-field"></div></div>
<div class="try-say"><p class="try-line try-now"></p>${lines.map(s => `<p class="try-line ghost" aria-hidden="true">${esc(s)}</p>`).join("")}</div>
<button type="button" class="btn line try-reset">${RESET}<span>${esc(t("Start again"))}</span></button>`);
  const field = el.querySelector(".try-field"), now = el.querySelector(".try-now"), reset = el.querySelector(".try-reset");
  let pos = start.map((p, i) => ({ ...p, uid: i })), svg = null, hits, under, over, pcs;

  // the line beside the board, and what a screen reader hears: what just happened, then the line
  const tell = news => {
    const me = pos[0];
    now.innerHTML = (news ? `<span class="sr">${esc(news)}${EN ? " " : ""}</span>` : "") + esc(line(explain(kind, analyse(pos, me.x, me.y))));
  };
  // the piece's <g> moves with a CSS transform, so a move slides (guide.css stops it for reduced motion)
  const place = (g, p) => { g.style.transform = `translate(${X(p.x)}px, ${Y(p.y)}px)`; };
  const pieceEl = p => {
    const g = document.createElementNS(SVG, "g");
    g.setAttribute("class", p.uid === 0 ? "pc me" : "pc");
    g.dataset.uid = p.uid;
    // the piece as printed, in the design's colours (guide.css)
    const img = piece(p);
    g.innerHTML = p.uid === 0 ? `<circle class="halo" r="57.5"/><circle class="gap" r="50.5"/>${img}` : img;
    place(g, p);
    return g;
  };

  function draw(focusFirst) {
    const me = pos[0], a = analyse(pos, me.x, me.y);
    let lo = "", hi = "";
    for (const m of a.moves) if (m.capture) hi += MARK.target(m.x, m.y); else lo += MARK.ring(m.x, m.y);
    for (const b of a.blocked) if (pieceAt(pos, b.x, b.y)) hi += MARK.cross(b.x, b.y, true); else lo += MARK.cross(b.x, b.y, false);
    for (const w of a.inWay) hi += MARK.square(w.x, w.y);
    under.innerHTML = lo;
    over.innerHTML = hi;
    // the pieces: the moved one slides, a captured one fades, then goes
    for (const g of pcs.querySelectorAll(".pc")) {
      const p = pos.find(q => q.uid === +g.dataset.uid);
      if (p) place(g, p);
      else if (!g.classList.contains("gone")) { g.classList.add("gone"); setTimeout(() => g.remove(), REDUCE.matches ? 0 : 260); }
    }
    svg.setAttribute("aria-label", t("The board, red at the bottom. Files count from red's right, ranks from red's side.") + " " +
      pos.map(p => cap(fill(t("{piece} on {pos}"), { piece: NAME[p.side][p.kind], pos: where(p.x, p.y) }))).join(EN ? "; " : "；") + (EN ? "." : "。"));
    // one button per destination, in reading order: a fingertip wide even where the points are closer than that
    const order = [...a.moves].sort((m, n) => m.y - n.y || m.x - n.x);
    const spot = m => { const q = pct(X(m.x), Y(m.y)); return `left:${q.left}%;top:${q.top}%`; };
    hits.innerHTML = order.map(m => `<button type="button" data-x="${m.x}" data-y="${m.y}" style="${spot(m)}" aria-label="${esc(m.capture
      ? fill(t("Capture the {piece} on {pos}"), { piece: NAME[m.capture.side][m.capture.kind], pos: where(m.x, m.y) })
      : fill(t("Move to {pos}"), { pos: where(m.x, m.y) }))}"></button>`).join("");
    if (focusFirst) (hits.querySelector("button") || reset).focus({ preventScroll: true });
  }

  function setUp() {  // every piece back where it started
    pos = start.map((p, i) => ({ ...p, uid: i }));
    pcs.innerHTML = "";
    for (const p of [...pos].reverse()) pcs.appendChild(pieceEl(p));  // the moving piece last, so it slides over the rest
    draw(false);
  }

  function build() {
    if (svg) return;
    waiting.delete(field);
    if (near) near.unobserve(field);
    for (const a of ["tabindex", "role", "aria-label"]) field.removeAttribute(a);
    field.innerHTML = `<svg viewBox="${VIEWBOX}" role="img">${grid()}</svg><div class="try-hits"></div>`;
    svg = field.querySelector("svg");
    hits = field.querySelector(".try-hits");
    [under, over, pcs] = ["g.under", "g.over", "g.pcs"].map(s => svg.querySelector(s));
    setUp();
    hits.addEventListener("click", e => {
      let b = e.target.closest("button");
      if (!b) return;
      // a tap or click (detail > 0; the keyboard's is 0): on a small phone the points are closer than a fingertip, so
      // neighbouring targets overlap, and the one whose point is nearest wins
      if (e.detail > 0) {
        let best = Infinity;
        for (const c of hits.querySelectorAll("button")) {
          const r = c.getBoundingClientRect(), dist = Math.hypot(r.left + r.width / 2 - e.clientX, r.top + r.height / 2 - e.clientY);
          if (dist < best) { best = dist; b = c; }
        }
      }
      const x = +b.dataset.x, y = +b.dataset.y, taken = pieceAt(pos, x, y);
      pos = play(pos, pos[0], x, y);
      draw(e.detail === 0);  // from the keyboard (no pointer: detail 0), focus goes on to the new rings
      tell(taken ? fill(t("Captured the {piece}."), { piece: NAME[taken.side][taken.kind] }) : fill(t("Moved to {pos}."), { pos: where(x, y) }));
    });
  }

  reset.addEventListener("click", () => {
    if (svg) setUp(); else build();
    tell(t("Back to the start."));
  });
  tell();
  now.setAttribute("aria-live", "polite");  // only after the first line, so loading the page announces nothing
  if (near) {
    waiting.set(field, build);
    near.observe(field);
    // the keyboard can arrive before the board is drawn: until then the field itself takes the focus, draws the board
    // and hands the focus to its first point
    field.tabIndex = 0;
    field.setAttribute("role", "group");
    field.setAttribute("aria-label", t("The board, red at the bottom. Files count from red's right, ranks from red's side."));
    field.addEventListener("focus", () => { build(); (hits.querySelector("button") || reset).focus(); }, { once: true });
    el.addEventListener("focusin", build);  // Start again, reached from below
  } else build();
}
