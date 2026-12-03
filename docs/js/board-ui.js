// The one way the site's boards let a reader handle a piece (Alex, 2026-12-03: "hover over pieces on the board to see
// where they can move similar to the playing board… get a little card for each of the pieces into this board as well…
// represent that standardization in some more central way so that we can reuse it across the website"). Play
// (play.js), the pieces chapter's boards to try (mount(), below) and the strategy board (lessons-ui.js, inspect()) all
// draw and answer through this module; try-moves.js keeps the board itself (the grid, the pieces, the lid's symbols).
// - movesOf() and moveMarks(): what a piece can do in a position (moves.js analyse(): as if it were its side's turn)
//   and how the board marks it, with the symbols of the lid's move guide: a ring where it can go, a ring round a piece
//   it can capture, a cross where a rule stops it, a square round a piece in the way. A piece only looked at, not
//   lifted to play, wears the looking set instead: a dashed halo, hollow dashed rings, sights on what it could take.
// - reactions() and reactionMarks(): how the other pieces answer it. The other side's pieces that could take it are
//   ringed in cream dots and send a dotted arrow at it (the advisor's way of drawing an attack); its own side's that
//   guard it (that could take back on its point) are ringed in bronze.
// - pieceCard(): the piece's card: its top, its name and character with readings, what the top shows, the lid's
//   diagram, the saying, the rule and the way to its page, every word from data/set.json and data/move-guide.json
//   (play-state.js card()). Its character is a .xc, which opens the character card (charcard.js).
// - holds() and cardKey(): the hold. A press held still on a piece for HOLD ms opens its card (play-state.js press()),
//   a quiet ring filling round it meanwhile; let go sooner and it is the tap it always was. i or Shift+Enter is the
//   keyboard's hold.
// Each board keeps its own rules for a tap: Play lifts, puts down and plays; a board to try moves its one piece; the
// strategy board never changes the lesson's position.
// Every sentence and name goes through t() with a literal string, translated in data/i18n/zh-Hant.json "js"
// (tests/moves.test.mjs checks every one).
import { SCENARIOS, analyse, explain, other, pieceAt, play, reachable } from "./moves.js?v=6cd081f23e";
import { HOLD, card, press } from "./play-state.js?v=74c7dbb76f";
import { capturesOn } from "./advise.js?v=a4a5029a29";
import { EN, LANG, MARK, NAME, NUM, REDUCE, RESET, SVG, VIEWBOX, X, Y, arrow, cap, diagram, esc, fill, grid, icon, pct, piece, t } from "./try-moves.js?v=46d64e189b";

const ZH_LANG = LANG === "zh-Hans" ? "zh-Hans" : "zh-Hant";
const PAGE_LANG = EN ? "en" : LANG === "zh-Hans" ? "zh-Hans" : LANG === "yue-Hant" ? "yue-Hant" : "zh-Hant";
const SP = EN ? " " : "";  // between a label and what follows it: a space in English, none in Chinese
// a point as the reader names it on a board with red at the bottom: files from red's right, ranks from red's side
const where = (x, y) => fill(t("file {f}, rank {r}"), EN ? { f: 9 - x, r: 10 - y } : { f: NUM[8 - x], r: NUM[9 - y] });

// --- a piece's moves ---------------------------------------------------------------------------------------------------
/**
 * What the piece on (x, y) can do in pos, as if it were its side's turn: {moves: [{x, y, capture}], crosses: [{x, y,
 * onPiece}], inWay: [{x, y}]}. why: the reasons a blocked point is crossed (analyse()'s: "leg", "eye", "river", "palace",
 * "check", "face", …), or null for every one.
 */
export function movesOf(pos, x, y, why = null) {
  const a = analyse(pos, x, y);
  return {
    moves: a.moves.map(m => ({ x: m.x, y: m.y, capture: !!m.capture })),
    crosses: a.blocked.filter(b => !why || why.includes(b.why)).map(b => ({ x: b.x, y: b.y, onPiece: !!pieceAt(pos, b.x, b.y) })),
    inWay: a.inWay.map(w => ({ x: w.x, y: w.y })),
  };
}

const SIGHT = "M-62 -62l20 20M62 -62l-20 20M62 62l-20 -20M-62 62l20 -20";  // four ticks round a piece the shown one could take
/**
 * The marks for a piece shown, as {lo, hi}: the markup for the layer under the pieces and the one over them. s:
 * {selected: {x, y} | null (its halo; a board that draws its piece's own leaves it out), inspect (only looked at: the
 * looking set), moves, crosses, inWay} (movesOf()). v(x, y): where a point is drawn, [x, y] (turned round for black at
 * the bottom).
 */
export function moveMarks(s, v = (x, y) => [x, y]) {
  let lo = "", hi = "";
  const at = (x, y) => { const [a, b] = v(x, y); return `transform="translate(${X(a)} ${Y(b)})"`; };
  const on = (f, q, ...r) => { const [a, b] = v(q.x, q.y); return f(a, b, ...r); };
  if (s.selected && s.inspect) {  // a piece to look at: a dashed halo, hollow dashed rings, and sights on what it could take
    lo += on((a, b) => `<circle class="look" cx="${X(a)}" cy="${Y(b)}" r="53"/>`, s.selected);
    for (const m of s.moves) {
      if (m.capture) hi += `<g class="sight" ${at(m.x, m.y)}><path class="sd" d="${SIGHT}"/><path class="sc" d="${SIGHT}"/></g>`;
      else lo += on((a, b) => `<circle class="lk" cx="${X(a)}" cy="${Y(b)}" r="17"/>`, m);
    }
    return { lo, hi };
  }
  if (s.selected) lo += `<g class="sel" ${at(s.selected.x, s.selected.y)}><circle class="halo" r="57.5"/><circle class="gap" r="50.5"/></g>`;
  for (const m of s.moves) if (m.capture) hi += on(MARK.target, m); else lo += on(MARK.ring, m);
  for (const c of s.crosses || []) if (c.onPiece) hi += on(MARK.cross, c, true); else lo += on(MARK.cross, c, false);
  for (const w of s.inWay || []) hi += on(MARK.square, w);
  return { lo, hi };
}

// --- how the other pieces answer it ----------------------------------------------------------------------------------
/**
 * How the others answer the piece on (x, y): {attackers, guards}. attackers: the other side's pieces that could take it
 * now; guards: its own side's that could take back on its point, were one of the other side's to stand there. A general
 * has no guards (taking it ends the game). advise.js capturesOn(), so the rules decide every one, the cheapest first.
 */
export function reactions(pos, x, y) {
  const p = pieceAt(pos, x, y);
  if (!p) return { attackers: [], guards: [] };
  const attackers = capturesOn(pos, x, y, other(p.side)).map(c => c.from);
  if (p.kind === "general") return { attackers, guards: [] };
  const turned = pos.map(q => (q === p ? { ...q, side: other(q.side) } : q));
  return { attackers, guards: capturesOn(turned, x, y, p.side).map(c => pos.find(q => q.x === c.from.x && q.y === c.from.y)) };
}
/**
 * The marks of reactions(), under the pieces: a ring of cream dots round each piece that could take the shown one, with
 * a dotted arrow from it to the shown one's rim where there is room for one (not from the next point), and a bronze
 * ring round each that guards it. Each over a dark line of its own, so it reads across the board's lines. to: the
 * shown piece; v: as moveMarks()'s.
 */
export function reactionMarks(r, to, v = (x, y) => [x, y]) {
  const k = 2.5, [tx, ty] = v(to.x, to.y), end = [X(tx) / k, Y(ty) / k];
  const ring = (cls, q) => { const [a, b] = v(q.x, q.y); return `<g class="${cls}"><circle class="bk" cx="${X(a)}" cy="${Y(b)}" r="58"/><circle cx="${X(a)}" cy="${Y(b)}" r="58"/></g>`; };
  let lo = "";
  for (const q of r.guards) lo += ring("bu-gd", q);
  for (const q of r.attackers) {
    const [a, b] = v(q.x, q.y);
    if (Math.abs(q.x - to.x) + Math.abs(q.y - to.y) > 1) {
      const ar = arrow([[X(a) / k, Y(b) / k], end], 25, 21);
      lo += `<g class="bu-at" transform="scale(${k})"><g class="bk">${ar}</g>${ar}</g>`;
    }
    lo += ring("bu-atr", q);
  }
  return lo;
}

// --- the piece's card ------------------------------------------------------------------------------------------------
const GUIDE_LINK = { general: t("The general in the guide"), advisor: t("The advisor in the guide"), elephant: t("The elephant in the guide"),
  horse: t("The horse in the guide"), chariot: t("The chariot in the guide"), cannon: t("The cannon in the guide"), soldier: t("The soldier in the guide") };
/** Characters as a reading stack: each with its pinyin above and its Jyutping below (the page's style orders them). */
export const stackOf = (text, py, jp) => `<span class="say" lang="${ZH_LANG}" aria-hidden="true">` + [...text].map((c, i) =>
  `<span class="c"><span class="py">${esc(py[i] || "")}</span><b>${esc(c)}</b><span class="jp">${esc(jp[i] || "")}</span></span>`).join("") + "</span>";
/**
 * The card of piece p ({side, kind}), as the inside of its box (Play's tray, the strategy board's popover): {html,
 * title, said}, said being what a screen reader hears as it opens. data: data/set.json; guide: data/move-guide.json.
 */
export function pieceCard(p, data, guide) {
  const c = card(data, guide, p.side, p.kind, PAGE_LANG), title = cap(NAME[p.side][p.kind]), end = EN ? "." : "。";
  const html = `<div class="pc-head">${icon(p, c.top, "pc-top")}` +
    `<div class="pc-name"><b>${esc(title)}</b><button type="button" class="xc pc-char" lang="${ZH_LANG}" aria-haspopup="dialog" aria-expanded="false" data-c="${esc(c.char)}" data-side="${p.side}" data-kind="${p.kind}">` +
    `<span class="sr">${esc(c.char)}</span>${stackOf(c.char, [c.pinyin], [c.jyutping])}</button></div>` +
    `<button type="button" class="adv-x" aria-label="${esc(t("Close"))}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg></button></div>` +
    `<p class="pc-story"><b>${esc(t("Top:"))}${SP}${esc(c.top)}${end}</b>${SP}${esc(c.story)}</p>` +
    `<div class="pc-move">${c.guide ? diagram(c.guide) : ""}<div class="pc-how">` +
    (c.saying ? `<p class="pc-say"><span class="sr">${esc(c.saying.text)}</span>${stackOf(c.saying.text, c.saying.pinyin, c.saying.jyutping)}<span class="pc-gloss">${esc(c.saying.def)}</span></p>` : "") +
    `<p class="pc-rule">${esc(c.rule)}</p></div></div>` +
    `<a class="adv-link" href="learn-pieces.html#${c.id}">${esc(GUIDE_LINK[c.id])}</a>`;
  return { html, title, said: `${title}, ${c.char}${end} ${c.rule}` };
}

// --- the hold ----------------------------------------------------------------------------------------------------------
/** The keyboard's hold on a piece: i, or Shift+Enter. */
export const cardKey = e => (e.key === "i" || e.key === "I" || (e.key === "Enter" && e.shiftKey)) && !e.metaKey && !e.ctrlKey && !e.altKey;
const RING = `<div class="hold-ring" hidden aria-hidden="true"><svg viewBox="0 0 40 40"><circle class="hr-bg" cx="20" cy="20" r="18"/>` +
  `<circle class="hr-fg" cx="20" cy="20" r="18" pathLength="100"/></svg></div>`;
/**
 * A board's hold (Alex, 2026-12-02: "I didn't want to lose the piece card… maybe press and hold gives the piece card").
 * field: the board's box, where the ring is laid; ok(x, y): a hold may begin there (a piece stands on it and the board
 * takes presses now); at(x, y): the point's center in the page's pixels; card(x, y): open its card, which is all a hold
 * does (it never lifts, puts down or plays). The board passes on its presses (down(x, y, e), move(e), up(), cancel())
 * and asks swallowed() at the tap that ends one: true once, after a hold. The click that ends a hold is caught wherever
 * it lands (the card may open under the finger, and a tap on the page round it would close it).
 */
export function holds(field, { ok, at, card: open }) {
  let st = null, timer = 0, swallow = 0;
  const ring = () => field.querySelector(".hold-ring") || (field.insertAdjacentHTML("beforeend", RING), field.querySelector(".hold-ring"));
  function ev(e) {
    const r = press(st, e), was = st;
    st = r.state;
    if (r.act === "ring") {
      const q = at(e.x, e.y), f = field.getBoundingClientRect(), el = ring(), d = f.width * 0.1;
      Object.assign(el.style, { left: `${q.x - f.left}px`, top: `${q.y - f.top}px`, width: `${d}px`, height: `${d}px`, "--hold": `${HOLD}ms` });
      el.hidden = false;
      el.classList.remove("filling"); void el.offsetWidth; el.classList.add("filling");
      clearTimeout(timer);
      timer = setTimeout(() => ev({ type: "time", t: performance.now() }), HOLD);
    } else if (r.act === "card") {
      ring().hidden = true;
      open(was.x, was.y);
    } else if (r.act) {
      clearTimeout(timer);
      ring().hidden = true;
      if (r.act === "swallow") swallow = performance.now();
    }
  }
  // the tap that ends a hold, a moment after it (a click, or the 3D model's tap): not a tap
  function swallowed() {
    if (!swallow) return false;
    const late = performance.now() - swallow > 600;
    swallow = 0;
    return !late;
  }
  document.addEventListener("click", e => { if (swallowed()) { e.stopPropagation(); e.preventDefault(); } }, true);
  return {
    down: (x, y, e) => ev({ type: "down", x, y, piece: !!ok(x, y), at: [e.clientX, e.clientY], t: performance.now() }),
    move: e => ev({ type: "move", at: [e.clientX, e.clientY] }),
    up: () => ev({ type: "up" }),
    cancel: () => ev({ type: "cancel" }),
    swallowed,
  };
}

// --- the pieces chapter's board to try ---------------------------------------------------------------------------------
// what a position shows, by explain()'s keys
const SAY = {
  face: t("It can't step onto the black general's file: with nothing between them, the two generals would face each other."),
  corner: t("From a corner of the palace, its only move is back to the center."),
  centre: t("From the center, it can reach all four corners."),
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

// a board is drawn as it nears the screen, or when the keyboard reaches its card; until then its field keeps the
// board's place, so nothing moves when it appears
const waiting = new Map();
const near = "IntersectionObserver" in window ? new IntersectionObserver(es => es.forEach(e => {
  if (e.isIntersecting && waiting.has(e.target)) waiting.get(e.target)();
}), { rootMargin: "1000px 0px" }) : null;

/**
 * The pieces chapter's board to try a piece on (learn-pieces.html, each piece's card), added to el: red's piece of this
 * kind stands where its own rule shows (SCENARIOS in moves.js), and the board marks, with the symbols of the move guide
 * inside the lid, every point it can move to, the points it can't reach and the pieces in the way, and the pieces it
 * can capture. Tap a ring and it moves there; only that piece moves. The line beside the board says what this position
 * shows (explain() in moves.js), never the rule, which the card states above it. The line and Start again are written
 * at once; the board itself is drawn when it nears the screen.
 */
export function mount(el, kind) {
  const start = SCENARIOS[kind];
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
    // the piece as printed, in the design's colors (guide.css)
    const img = piece(p);
    g.innerHTML = p.uid === 0 ? `<circle class="halo" r="57.5"/><circle class="gap" r="50.5"/>${img}` : img;
    place(g, p);
    return g;
  };

  function draw(focusFirst) {
    const me = pos[0], s = movesOf(pos, me.x, me.y), m = moveMarks(s);
    under.innerHTML = m.lo;
    over.innerHTML = m.hi;
    // the pieces: the moved one slides, a captured one fades, then goes
    for (const g of pcs.querySelectorAll(".pc")) {
      const p = pos.find(q => q.uid === +g.dataset.uid);
      if (p) place(g, p);
      else if (!g.classList.contains("gone")) { g.classList.add("gone"); setTimeout(() => g.remove(), REDUCE.matches ? 0 : 260); }
    }
    svg.setAttribute("aria-label", t("The board, red at the bottom. Files count from red's right, ranks from red's side.") + " " +
      pos.map(p => cap(fill(t("{piece} on {pos}"), { piece: NAME[p.side][p.kind], pos: where(p.x, p.y) }))).join(EN ? "; " : "；") + (EN ? "." : "。"));
    // one button per destination, in reading order: a fingertip wide even where the points are closer than that
    const order = [...analyse(pos, me.x, me.y).moves].sort((a, b) => a.y - b.y || a.x - b.x);
    const spot = q => { const r = pct(X(q.x), Y(q.y)); return `left:${r.left}%;top:${r.top}%`; };
    hits.innerHTML = order.map(q => `<button type="button" data-x="${q.x}" data-y="${q.y}" style="${spot(q)}" aria-label="${esc(q.capture
      ? fill(t("Capture the {piece} on {pos}"), { piece: NAME[q.capture.side][q.capture.kind], pos: where(q.x, q.y) })
      : fill(t("Move to {pos}"), { pos: where(q.x, q.y) }))}"></button>`).join("");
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
      // neighboring targets overlap, and the one whose point is nearest wins
      if (e.detail > 0) b = nearest(hits, e) || b;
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

/** The button in `box` whose center is nearest a pointer's (points can sit closer than a fingertip), or null. */
export function nearest(box, e, sel = "button") {
  let best = Infinity, b = null;
  for (const c of box.querySelectorAll(sel)) {
    const r = c.getBoundingClientRect(), d = Math.hypot(r.left + r.width / 2 - e.clientX, r.top + r.height / 2 - e.clientY);
    if (d < best) { best = d; b = c; }
  }
  return b;
}

// --- a hint's point ------------------------------------------------------------------------------------------------
// Alex, 2026-12-03: "When I ask for a hint, the place that it's suggesting should pulse." A hint's point, in the
// arrow's bronze (a filled disc, or a wide ring round a piece to take), with a ring that swells out of it and fades,
// every PULSE ms for as long as the hint is up (play.css .hto-p; with reduced motion it stands still, a little wider
// than the mark, as board3d.js pulse() has it in 3D). Its phase is the clock's, so a board drawn again mid-pulse
// carries on where it was rather than starting over.
export const PULSE = 1600;
/**
 * The pulse at time t (ms): {scale, opacity} of the ring, from the mark's own size to `top` times it, fading as it
 * grows, eased out; with reduced motion, still, a little wider than the mark (play.css .hto-p, play3d.js).
 */
export function pulse(t, reduced = false, top = 1.9) {
  if (reduced) return { scale: 1 + (top - 1) * 0.5, opacity: 0.55 };
  const k = (((t % PULSE) + PULSE) % PULSE) / PULSE, e = 1 - (1 - k) ** 3;
  return { scale: 1 + (top - 1) * e, opacity: 0.9 * (1 - k) };
}
/** The marks for a hint's point `to` ({x, y, onPiece}), as {lo, hi}; now: the clock (performance.now()). */
export function hintMarks(to, v = (x, y) => [x, y], now = 0) {
  const [a, b] = v(to.x, to.y), cx = X(a), cy = Y(b), sync = `animation-delay:-${Math.round(now % PULSE)}ms`;
  // (the ring starts where the hint's arrow ends round the point, or round the piece to take, and grows out of it)
  if (to.onPiece) return { lo: "", hi: `<circle class="hto ring" cx="${cx}" cy="${cy}" r="60"/><circle class="hto-p ring" cx="${cx}" cy="${cy}" r="60" style="${sync}"/>` };
  return { lo: `<circle class="hto-p" cx="${cx}" cy="${cy}" r="30" style="${sync}"/><circle class="hto" cx="${cx}" cy="${cy}" r="21"/>`, hi: "" };
}

// --- the piece's card as a popover, for a board with no tray of its own -------------------------------------------------
// (Play lays its card in its tray.) Beside the board where the screen has room for it, else over the board, away from
// the piece; whole on the screen. Its ×, Escape and a tap elsewhere close it, the keyboard back on what opened it; its
// character opens the character card over it (charcard.js), whose Escape and taps come first.
let pop = null, popFrom = null;
function closePop(back = true) {
  if (!pop || pop.hidden) return;
  pop.hidden = true;
  pop.innerHTML = "";
  if (popFrom) { popFrom.setAttribute("aria-expanded", "false"); if (back && popFrom.isConnected) popFrom.focus({ preventScroll: true }); }
  popFrom = null;
}
function placePop(board, from) {
  const b = board.getBoundingClientRect(), r = from.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight, m = 8;
  const top = (parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 56) + m, bottom = innerHeight - m;
  const fitsX = x => x >= m && x + w <= innerWidth - m, fitsY = y => y >= top && y + h <= bottom;
  const midY = Math.min(Math.max(r.top + r.height / 2 - h / 2, top), bottom - h);
  const midX = Math.min(Math.max(b.left + b.width / 2 - w / 2, m), innerWidth - w - m);
  const lower = r.top + r.height / 2 > b.top + b.height / 2;
  const at = [[b.left - w - 16, midY], [b.right + 16, midY], [midX, lower ? b.top + m : b.bottom - h - m],
    [midX, r.bottom + m], [midX, r.top - h - m]].find(([x, y]) => fitsX(x) && fitsY(y)) || [midX, Math.max(top, Math.min(r.bottom + m, bottom - h))];
  pop.style.left = Math.round(at[0]) + "px";
  pop.style.top = Math.round(at[1]) + "px";
}
/** Open piece p's card by the board `board`, from the control `from`; load(): {data, guide}, as pieceCard() reads them. */
export async function popCard(p, board, from, load) {
  if (popFrom === from && pop && !pop.hidden) { closePop(); return; }
  closePop(false);
  const d = await load().catch(() => null);
  if (!d) return;
  if (!pop) {
    pop = document.createElement("aside");
    pop.className = "pcard bu-pop";
    pop.hidden = true;
    pop.setAttribute("role", "dialog");
    pop.addEventListener("click", e => { if (e.target.closest(".adv-x")) closePop(); });
    document.body.appendChild(pop);
    // its Escape comes before the page's (Escape there leaves an opening's line), after the character card's
    addEventListener("keydown", e => { if (e.key === "Escape" && pop && !pop.hidden) { e.preventDefault(); e.stopImmediatePropagation(); closePop(); } }, true);
    addEventListener("pointerdown", e => {
      if (pop && !pop.hidden && !pop.contains(e.target) && !(e.target.closest && e.target.closest("#xq-cc, button.xc"))) closePop(false);
    }, true);
    addEventListener("resize", () => { if (popFrom && !pop.hidden) placePop(pop.board, popFrom); });
  }
  const k = pieceCard(p, d.data, d.guide);
  pop.innerHTML = k.html;
  pop.setAttribute("aria-label", k.title);
  pop.board = board;
  popFrom = from;
  from.setAttribute("aria-expanded", "true");
  pop.hidden = false;
  placePop(board, from);
  pop.querySelector(".adv-x").focus({ preventScroll: true });
}

// --- a board whose pieces are looked at, never moved: the strategy board -------------------------------------------------
export const INFO_ICON = '<svg class="ctx-i" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.5"/><path d="M10 9v4.6M10 6.4v.2"/></svg>';
// the legend's two marks, drawn small as on the board
const KEY = {
  at: '<svg class="bu-k-at" viewBox="0 0 34 16" aria-hidden="true"><circle cx="8" cy="8" r="6.2"/><path class="ar" d="M17 8H26"/><path class="ah" d="M25.5 4.5l7 3.5-7 3.5z"/></svg>',
  gd: '<svg class="bu-k-gd" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.2"/></svg>',
};
/** Names in a list, as a sentence says them: "a, b, and c" in English, 「a、b、c」 in Chinese. */
export const list = items => (EN ? (items.length < 3 ? items.join(" and ") : `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`) : items.join("、"));
/**
 * What the strategy board shows, as a state: {hover, pinned}, each a point or null (the piece shown is hover, else
 * pinned). ev: {type: "hover", q} (the mouse or the keyboard on a piece, q null when it leaves), {type: "pin", q} (a tap
 * or a click: keeps it, or lets it go if it was kept), {type: "off"} (a tap off the pieces, or Escape: nothing shown),
 * or {type: "pos", from, to} (the lesson drew another position: a piece shown stays shown where the same piece still
 * stands).
 */
export function looking(st, ev) {
  const same = (a, b) => !!a && !!b && a.x === b.x && a.y === b.y;
  if (ev.type === "hover") return { ...st, hover: ev.q || null };
  if (ev.type === "pin") return { ...st, pinned: same(ev.q, st.pinned) ? null : ev.q };
  if (ev.type === "off") return { hover: null, pinned: null };
  if (ev.type === "pos") {
    const keep = q => { const a = q && pieceAt(ev.from, q.x, q.y), b = q && pieceAt(ev.to, q.x, q.y); return a && b && a.side === b.side && a.kind === b.kind ? q : null; };
    return { hover: keep(st.hover), pinned: keep(st.pinned) };
  }
  return st;
}
/**
 * The piece on q in pos, looked at: {lo, hi} (its marks, under and over the pieces: the looking set and how the others
 * answer it) and line (the markup that names it under the board: its top, its name as a button to its card, its moves
 * and a legend for the lines, with what a screen reader hears of them). null where no piece stands.
 */
export function lookView(pos, q) {
  const p = q && pieceAt(pos, q.x, q.y);
  if (!p) return null;
  const mv = movesOf(pos, q.x, q.y, []), m = moveMarks({ selected: q, inspect: true, ...mv }), r = reactions(pos, q.x, q.y), n = mv.moves.length;
  const who = ps => list(ps.map(o => NAME[o.side][o.kind]));
  const line = `<button type="button" class="bu-name" aria-haspopup="dialog" aria-expanded="false">${icon(p, "", "bu-top")}<b>${esc(cap(NAME[p.side][p.kind]))}</b>${INFO_ICON}</button>` +
    `<span class="bu-n"> · ${esc(n === 0 ? t("no moves") : n === 1 ? t("1 move") : fill(t("{n} moves"), { n }))}</span><span class="bu-keys">` +
    (r.attackers.length ? `<span class="bu-k">${KEY.at}<span aria-hidden="true">${esc(t("could take it"))}</span><span class="sr">${esc(cap(fill(t("{pieces} could take it."), { pieces: who(r.attackers) })))}</span></span>` : "") +
    (r.guards.length ? `<span class="bu-k">${KEY.gd}<span aria-hidden="true">${esc(t("guards it"))}</span><span class="sr">${esc(fill(t("Guarded by {pieces}."), { pieces: who(r.guards) }))}</span></span>` : "") + "</span>";
  return { lo: reactionMarks(r, q) + m.lo, hi: m.hi, line, piece: p, reactions: r, moves: mv.moves };
}

/**
 * The strategy board's pieces (lessons-ui.js): the mouse over a piece, or the keyboard on it, shows where it can go
 * from the lesson's position, as Play shows a piece looked at, and how the others answer it (reactions()); a tap or a
 * click keeps it shown (a tap on it again, a tap off the pieces or Escape lets it go). A hold, i or Shift+Enter, or
 * its name under the board opens its card. The lesson's own marks stay, the piece's lying over them, and the
 * lesson's position never changes. field: the board's box, its <svg> drawn by the page with grid(); name: the line
 * under the board that names the piece shown; box: what the pointer may roam over and keep the piece shown (the board
 * and its name); load(): {data, guide} for the card. Returns {set(pos)}, which the page calls each time it draws a
 * position.
 */
export function inspect(field, { name, box, load }) {
  const hits = document.createElement("div");
  hits.className = "bu-hits";
  hits.setAttribute("role", "group");
  hits.setAttribute("aria-label", t("The pieces on the board"));
  field.appendChild(hits);
  // each piece's button is described by the line under the board, so the keyboard hears its moves and its answers
  if (!name.id) name.id = "bu-line";
  let pos = [], st = { hover: null, pinned: null }, focusAt = null;
  const shown = () => st.hover || st.pinned, same = (a, b) => !!a && !!b && a.x === b.x && a.y === b.y;
  const btn = q => q && hits.querySelector(`.bu-pc[data-x="${q.x}"][data-y="${q.y}"]`);
  const xy = b => ({ x: +b.dataset.x, y: +b.dataset.y });
  const centerOf = (x, y) => { const r = field.getBoundingClientRect(), q = pct(X(x), Y(y)); return { x: r.left + r.width * q.left / 100, y: r.top + r.height * q.top / 100 }; };
  const openCard = (q, from) => { const p = pieceAt(pos, q.x, q.y); if (p) popCard(p, field, from || btn(q), load); };
  const hold = holds(field, { ok: (x, y) => !!pieceAt(pos, x, y), at: centerOf, card: (x, y) => openCard({ x, y }) });

  function draw() {
    const s = field.querySelector("svg"), q = shown();
    if (!s) return;
    if (!s.querySelector(".bu-lo")) {  // the piece's marks over the lesson's: under the pieces, and over them under the lesson's numbers
      s.querySelector(".under").insertAdjacentHTML("afterend", '<g class="bu-lo"></g>');
      s.querySelector(".pcs").insertAdjacentHTML("afterend", '<g class="bu-hi"></g>');
    }
    const lo = s.querySelector(".bu-lo"), hi = s.querySelector(".bu-hi"), v = lookView(pos, q);
    field.classList.toggle("bu-on", !!v);
    for (const b of hits.children) b.setAttribute("aria-pressed", String(same(xy(b), st.pinned)));
    lo.innerHTML = v ? v.lo : "";
    hi.innerHTML = v ? v.hi : "";
    name.innerHTML = v ? v.line : "";
    name.hidden = !v;
  }
  const show = ev => { st = looking(st, ev); draw(); };
  // a new position: the piece shown stays shown if it still stands where it stood
  function set(next) {
    st = looking(st, { type: "pos", from: pos, to: next });
    pos = next;
    const order = [...pos].sort((a, b) => a.y - b.y || a.x - b.x);
    if (!focusAt || !pieceAt(pos, focusAt.x, focusAt.y)) focusAt = order[0] ? { x: order[0].x, y: order[0].y } : null;
    hits.innerHTML = order.map(p => { const c = pct(X(p.x), Y(p.y));
      return `<button type="button" class="bu-pc" data-x="${p.x}" data-y="${p.y}" style="left:${c.left}%;top:${c.top}%" tabindex="${same(p, focusAt) ? 0 : -1}" ` +
        `aria-pressed="false" aria-describedby="${name.id}" aria-label="${esc(cap(fill(t("{piece} on {pos}"), { piece: NAME[p.side][p.kind], pos: where(p.x, p.y) })))}"></button>`; }).join("");
    draw();
  }

  // the mouse: over a piece shows it, and it stays while the pointer is on the board or its name; a press held still
  // opens its card; a click keeps it (or lets it go)
  hits.addEventListener("pointerover", e => { const b = e.pointerType === "mouse" && e.target.closest(".bu-pc"); if (b && !same(xy(b), st.hover)) show({ type: "hover", q: xy(b) }); });
  // (the piece's card, or its character's, opening over the pointer keeps it: they are about it)
  const inCard = el => !!(el && el.closest && el.closest(".bu-pop, #xq-cc"));
  box.addEventListener("pointerleave", e => { if (e.pointerType === "mouse" && st.hover && !inCard(e.relatedTarget)) show({ type: "hover", q: null }); });
  hits.addEventListener("pointerdown", e => { if (e.button === 0 && e.target.closest(".bu-pc")) { const b = nearest(hits, e, ".bu-pc"); if (b) hold.down(+b.dataset.x, +b.dataset.y, e); } });
  hits.addEventListener("pointermove", e => hold.move(e));
  hits.addEventListener("pointerup", () => hold.up());
  for (const ev of ["pointercancel", "pointerleave"]) hits.addEventListener(ev, () => hold.cancel());
  field.addEventListener("contextmenu", e => { if (e.target.closest(".bu-pc")) e.preventDefault(); });
  hits.addEventListener("click", e => {
    let b = e.target.closest(".bu-pc");
    if (!b) return;
    if (e.detail > 0) b = nearest(hits, e, ".bu-pc") || b;  // on a phone the pieces sit closer than a fingertip
    focusAt = xy(b);
    show({ type: "pin", q: xy(b) });
  });
  // a tap on the board off the pieces lets the piece kept go
  field.addEventListener("click", e => { if (!e.target.closest(".bu-pc") && st.pinned) show({ type: "off" }); });
  // the keyboard: one stop for the pieces, the arrow keys to the nearest piece that way, Enter or Space to keep it
  // shown, i or Shift+Enter for its card, Escape to let it go
  hits.addEventListener("focusin", e => { const b = e.target.closest(".bu-pc"); if (b && b.matches(":focus-visible")) { focusAt = xy(b); show({ type: "hover", q: xy(b) }); } });
  // (the keyboard leaving the board lets its piece go; not while the pointer is over the board, nor into the card)
  box.addEventListener("focusout", e => {
    const to = e.relatedTarget;
    if (st.hover && !box.contains(to) && !inCard(to) && !box.matches(":hover")) show({ type: "hover", q: null });
  });
  hits.addEventListener("keydown", e => {
    const b = e.target.closest(".bu-pc");
    if (!b) return;
    if (cardKey(e)) { e.preventDefault(); openCard(xy(b), b); return; }
    if (e.key === "Escape" && shown()) { e.preventDefault(); e.stopPropagation(); show({ type: "off" }); return; }
    const d = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
    if (!d) return;
    e.preventDefault();
    const at = xy(b);
    let best = null, bd = Infinity;
    for (const c of hits.children) {
      const di = +c.dataset.x - at.x, dj = +c.dataset.y - at.y, along = di * d[0] + dj * d[1], off = Math.abs(di * d[1]) + Math.abs(dj * d[0]);
      if (along > 0 && along + 2.5 * off < bd) { bd = along + 2.5 * off; best = c; }
    }
    if (best) { b.tabIndex = -1; best.tabIndex = 0; best.focus(); }
  });
  name.addEventListener("click", e => { const b = e.target.closest(".bu-name"), q = shown(); if (b && q) openCard(q, b); });
  return { set };
}
