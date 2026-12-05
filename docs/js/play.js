// "Play the computer" (play.html): a whole game against the computer on the guide's board.
// - The rules are moves.js's: the board shows only legal moves (none into check, none that leave the generals facing),
//   with the lid guide's symbols, and the game ends on checkmate, stalemate (a loss in xiangqi), a third repetition
//   or bare armies (outcome()).
// - The computer is XQWLight, in a Web Worker (play-worker.js), started only when the reader starts a game. Every move
//   it sends back is checked against moves.js before it is played. Take back and New game while it thinks stop the
//   worker outright, so a late answer can never land on a changed board.
// - The board is drawn with try-moves.js's grid, pieces and marks; with black, it turns round so black is at the bottom.
//   It lies on the page as an object: its pieces are discs with a soft shadow (one blurred layer under them all), a
//   move glides, and a capture lifts the taken piece off the board onto its pile beside it (taken()), as on a table:
//   what the computer has taken by its side of the board, what the reader has taken by theirs. The piles are worked
//   out from the position on show, so a take-back, a line or a replay shows the table as it stood.
// - A tap on any piece before a game starts it (with the side and level chosen, Red and Learning until changed) and
//   shows that piece's moves: there is no dead board. At the end a card of the board's face lies over the board: who
//   won, how, Play again, and the review.
// - The page is one screen (play.css): the board and a compact strip. Everything else is summoned and closes the same
//   way (the site's ×, Escape, a tap elsewhere, the focus back to what opened it): the choices (setupOpen()), the
//   score sheet (openList()), the marks, the cards, the notes, the review (the tray's views) and the ending.
// - Or in 3D (play3d.js, the studio's model in the reader's studio colors), chosen with the 2D / 3D switch and kept in
//   localStorage "xq-play-style". Nothing of the 3D board loads until it's chosen. Both draw the same marks() and send
//   taps to the same choose(); the hidden button grid stays the keyboard's and the screen reader's board in both. The
//   switch is a short camera move between a top-down 3D view that matches the 2D board point for point and the
//   playing view, with a crossfade at the 2D end; with reduced motion, only a short crossfade.
// - The advisor (advisor.js, on with the Advisor switch: at Learning unless the reader has chosen, kept in localStorage
//   "xq-play-advisor"): on the reader's turn at most one note on the board, about a piece in danger, a capture that
//   wins, or what the computer's last move threatens; a hint that says what its move does, with the engine's line to
//   step through; and each rule or pattern explained once, the first time it comes up. A material claim is said only
//   when the engine confirms it (play-worker.js "confirm"); where the two disagree, it says nothing.
// - The tray is a HUD of two rows: the turn row (whose move, the last move as a chip that reads it out) and the context
//   row (one thing at a time, at most two short lines: a piece's moves, a hint, the advisor's note, check, the review's
//   verdict on the reader's last move, the result). The board does the pointing, so squares in words and the long
//   sentences go to the visually hidden live region; the detail is one tap away (the read-out, a card, Why).
// - The review (review.js, in a worker of its own): with the advisor on, each of the reader's moves against the
//   computer's own choice, its symbol in the list and its comment in the move's read-out; at the end, Review the game.
// - Full screen (play.html?full; the app from the Home Screen): the same game laid out for the screen alone, with the
//   browser's whole screen where it has one to give (below, "full screen").
// Every sentence this writes goes through t() with a literal string, translated in data/i18n/zh-Hant.json "js"
// (tests/moves.test.mjs checks every one).
import { analyse, current, fromIccs, iccs, inCheck, legal, move, notation, notationParts, opening, other, outcome, pieceAt, takeBack, toMove } from "./moves.js?v=6cd081f23e";
import { EN, LANG, MARK, NAME, NUM, REDUCE, ROOT, SVG, VIEWBOX, X, Y, arrow, cap, esc, fill, grid, icon, pct, piece, t } from "./try-moves.js?v=f77ecae503";
import { closing, deskState, focusAfter, fullAddress, fullWay, hinted as hintedState, homeTip, keeper, look, readings, tap, trayClose as stackClose, trayOpen as stackOpen, wordsFor } from "./play-state.js?v=8be5e99e9e";
import { ideasOfChoice } from "./advise.js?v=a4a5029a29";
import * as advisor from "./advisor.js?v=5eb6b8b78f";
import * as review from "./review.js?v=2abdf63a7b";
import { hook } from "./charcard.js?v=8eedcb9df0";
// a piece handled, as on every board (its moves, its card, the hold): board-ui.js
import { INFO_ICON, cardKey, hintMarks, holds, list, moveMarks, movesOf, pieceCard, stackOf } from "./board-ui.js?v=7f252e7fbd";

const HANS = LANG === "zh-Hans", YUE = LANG === "yue-Hant";
const ZH_LANG = HANS ? "zh-Hans" : "zh-Hant";
const $ = id => document.getElementById(id);
const stageEl = $("game");
const field = $("field"), setup = $("setup"), playing = $("playing"), movesEl = $("moves");
const hintBtn = $("hint"), backBtn = $("back"), newBtn = $("new"), who = $("who");
const HOME_ICON = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9.5L10 4l7 5.5"/><path d="M5 8.5V16h10V8.5"/></svg>';
const THINK_MIN = 450;    // ms: the computer's move appears no sooner, so the reader sees it arrive

let W = null, DATA = null, GUIDE = null;  // data/set.json and data/move-guide.json, for the record's words and the cards

// --- the game's state ---------------------------------------------------------------------------------------------
// every piece carries a uid through the game (moves.js keeps whatever else a piece holds), so a moved piece slides
const fresh = () => ({ positions: [opening().map((p, i) => ({ ...p, uid: i }))], moves: [] });
let game = fresh(), you = "red", level = "learning", started = false;
let selected = null;     // {x, y} of the piece whose moves are shown: the reader's, or the computer's to look at
let shown = null;        // an arrow on the board: {m, why: "hint" | "better"}
let untouched = false;   // the piece shown is a hint's, not yet tapped: the reader's first tap on it picks it up
let line = null;         // a line on show, instead of the game: {ply, positions, moves, step, replay?, review?, back?}
let better = null;       // after a move the review calls an inaccuracy or worse: {ply, m}, the computer's choice there
let worker = null, pending = null, asked = 0;
let focusAt = { x: 4, y: 9 };  // the point the keyboard is on

const flip = () => you === "black";
const vx = x => (flip() ? 8 - x : x), vy = y => (flip() ? 9 - y : y);
const over = () => outcome(game);
const yourTurn = () => started && !pending && !over() && toMove(game) === you;

// a point as the reader names it: files from their own right, ranks from their own side
function where(x, y) {
  const f = flip() ? x + 1 : 9 - x, r = flip() ? y + 1 : 10 - y;
  return fill(t("file {f}, rank {r}"), EN ? { f, r } : { f: NUM[f - 1], r: NUM[r - 1] });
}
const name = p => NAME[p.side][p.kind];
const SIDE_NAME = { red: t("Red"), black: t("Black") };
const LEVEL_NAME = { learning: t("Learning"), casual: t("Casual"), stronger: t("Stronger") };
const nt = s => `<span class="nt" lang="${ZH_LANG}">${esc(s)}</span>`;
const SP = EN ? " " : "";  // between a label and what follows it: a space in English, none in Chinese

/** The move record's words in the page's script (data/set.json notation and the pieces' characters), once it's in. */
function words() {
  if (W || !DATA) return W;
  W = wordsFor(DATA, HANS);
  return W;
}

// A move as the record writes it (炮二平五), as one tappable unit wherever it's shown: the status, the hint, the
// mistake note, the line player and the list. A tap opens its breakdown in the tray (readout()). ply: where it stands
// in the game, for "See the board then"; null for a move not played (a hint, a better move, a line's).
const MOVES = new Map();
let movesN = 0;
function ntm(pos, m, ply = null) {
  if (!words()) return nt(iccs(m));
  const id = ++movesN;
  MOVES.set(id, { pos, m, ply });
  if (MOVES.size > 4000) MOVES.delete(MOVES.keys().next().value);
  return `<button type="button" class="nt" lang="${ZH_LANG}" data-mv="${id}">${esc(notation(pos, m, W))}</button>`;
}
document.addEventListener("click", e => {
  const b = e.target.closest && e.target.closest(".nt[data-mv]");
  const r = b && MOVES.get(+b.dataset.mv);
  if (r) readout(r, b);
});

// --- drawing --------------------------------------------------------------------------------------------------------
let svg, under, pcs, overEl, hits;
const at = (x, y) => `transform="translate(${X(vx(x))} ${Y(vy(y))})"`;

// the pieces' shadow, as the renders' key light (upper left) casts it: a tight contact shadow and a soft one further
// out, down and to the right, both in the page's own shade (play.css .sh1, .sh2), under the whole layer of pieces at
// once: one blur for thirty-two pieces, not thirty-two
const SHADOW = '<filter id="pc-sh" x="-10%" y="-10%" width="125%" height="125%" color-interpolation-filters="sRGB">' +
  '<feGaussianBlur in="SourceAlpha" stdDeviation="2.2" result="b1"/><feOffset in="b1" dx="1.5" dy="3" result="o1"/>' +
  '<feFlood class="sh1"/><feComposite in2="o1" operator="in" result="s1"/>' +
  '<feGaussianBlur in="SourceAlpha" stdDeviation="8" result="b2"/><feOffset in="b2" dx="7" dy="12" result="o2"/>' +
  '<feFlood class="sh2"/><feComposite in2="o2" operator="in" result="s2"/>' +
  '<feMerge><feMergeNode in="s2"/><feMergeNode in="s1"/><feMergeNode in="SourceGraphic"/></feMerge></filter>';
function build() {
  field.innerHTML = `<svg viewBox="${VIEWBOX}" aria-hidden="true" focusable="false"><defs>${SHADOW}</defs>${grid()}</svg>` +
    `<div class="play3d" hidden></div><div class="try-hits play-hits" role="group"></div>` +
    `<p class="load3d" hidden></p><div class="line-nums" aria-hidden="true"></div>` +
    `<button type="button" class="view-home" hidden aria-label="${esc(t("Back to the starting view"))}">${HOME_ICON}</button>`;
  svg = field.querySelector("svg");
  [under, pcs, overEl] = ["g.under", "g.pcs", "g.over"].map(s => svg.querySelector(s));
  pcs.setAttribute("filter", "url(#pc-sh)");
  hits = field.querySelector(".play-hits");
  let html = "";
  for (let y = 0; y <= 9; y++) for (let x = 0; x <= 8; x++) html += `<button type="button" tabindex="-1" data-x="${x}" data-y="${y}"></button>`;
  hits.innerHTML = html;
  hits.addEventListener("click", onTap);
  hits.addEventListener("keydown", onKey);
  // a press on a piece held still: its card (board-ui.js holds()); the long press's own callout, selection and menu are off
  hits.addEventListener("pointerdown", e => { if (e.button === 0) { const b = nearest(e); if (b) hold.down(+b.dataset.x, +b.dataset.y, e); } });
  hits.addEventListener("pointermove", e => hold.move(e));
  hits.addEventListener("pointerup", () => hold.up());
  for (const ev of ["pointercancel", "pointerleave"]) hits.addEventListener(ev, () => hold.cancel());
  field.addEventListener("contextmenu", e => e.preventDefault());
  // in 3D the buttons stay the keyboard's board, and the point it's on shows on the model
  hits.addEventListener("focusin", e => { const b = e.target.closest("button"); if (view3d) view3d.focus(b ? { x: +b.dataset.x, y: +b.dataset.y } : null); });
  hits.addEventListener("focusout", () => { if (view3d) view3d.focus(null); });
  field.querySelector(".view-home").addEventListener("click", () => view3d && view3d.home());
}

const pieceEl = p => {
  const g = document.createElementNS(SVG, "g");
  g.setAttribute("class", "pc");
  g.dataset.uid = p.uid;
  g.innerHTML = piece(p);
  return g;
};
const place = (g, p) => { g.style.transform = `translate(${X(vx(p.x))}px, ${Y(vy(p.y))}px)`; };

// What the board shows, for both boards to draw: the pieces and every mark. During a hint's line (showLine) the board
// shows that line's position at its step, with its moves as numbered arrows, and nothing of the live game's marks.
function marks() {
  if (line) {
    return { you, pieces: line.positions[line.step], selected: null, moves: [], crosses: [], last: null, check: null, adv: null,
      arrows: line.replay ? (line.step ? [{ ...line.moves[line.step - 1], why: "line" }] : [])  // a replay: the move just made
        : line.moves.slice(0, line.step).map((m, i) => ({ from: m.from, x: m.x, y: m.y, why: "line", n: i + 1 })) };
  }
  const pos = current(game), side = toMove(game), l = selected ? look(pos, selected.x, selected.y) : null;
  // a piece to look at: the computer's, or the reader's own when it isn't their move (its moves drawn hollow and dashed)
  const inspect = !!l && (l.piece.side !== you || !yourTurn());
  const a = l && !inspect ? movesOf(pos, selected.x, selected.y, ["check", "face"]) : null;
  const g = started && inCheck(pos, side) ? pos.find(p => p.side === side && p.kind === "general") : null;
  const ready = l && shown && shown.why === "hint" && selected.x === shown.m.from.x && selected.y === shown.m.from.y;
  return {
    you, pieces: pos, selected: l ? selected : null, inspect,
    moves: l ? l.moves.map(m => ({ x: m.x, y: m.y, capture: !!m.capture })) : [],
    crosses: a ? a.crosses : [],
    // the hint's point while its piece is shown: one tap plays it
    hintTo: ready ? { x: shown.m.x, y: shown.m.y, onPiece: !!pieceAt(pos, shown.m.x, shown.m.y) } : null,
    last: game.moves[game.moves.length - 1] || null,
    check: g ? { x: g.x, y: g.y } : null,
    arrows: shown ? [{ from: shown.m.from, x: shown.m.x, y: shown.m.y, why: shown.why }] : [],
    adv: advisor.marks(),  // while the advisor's note is open: the pieces it talks about
  };
}

function draw() {
  const s = marks();
  if (view3d) view3d.draw(s);
  // black at the bottom: the printed face turns round with the points, as the board does for a player on its far side
  const face = svg.querySelector(".face");
  if (flip()) face.setAttribute("transform", "rotate(180 460 568)"); else face.removeAttribute("transform");
  // the pieces: a moved one slides, a captured one fades, one taken back reappears
  const have = new Map([...pcs.querySelectorAll(".pc:not(.gone)")].map(g => [+g.dataset.uid, g]));
  for (const p of s.pieces) {
    let g = have.get(p.uid);
    if (!g) { g = pieceEl(p); place(g, p); pcs.appendChild(g); }
    place(g, p);
    have.delete(p.uid);
  }
  // a capture in the game (one move on from what was drawn): the taken piece lifts off onto its pile; anything else
  // that goes (a take-back, a line, a replay) just fades
  const moved = !line && started && game.moves.length === drawn + 1, gone = [...have.values()];
  drawn = line ? drawn : game.moves.length;
  const lifts = [];
  for (const g of gone) {
    if (moved && !REDUCE.matches) { lifts.push(lift(g)); continue; }
    g.classList.add("gone");
    setTimeout(() => g.remove(), REDUCE.matches ? 0 : 260);
  }
  taken(s.pieces);
  lifts.forEach(f => f && f());
  // the marks: the lid guide's symbols for the chosen piece, the last move, check, and arrows for a hint or its line
  let lo = "", hi = "";
  if (s.last) {
    lo += `<circle class="lf" cx="${X(vx(s.last.from.x))}" cy="${Y(vy(s.last.from.y))}" r="11"/>`;
    hi += `<path class="lt" ${at(s.last.x, s.last.y)} d="M-56 -30v-26h26M30 -56h26v26M56 30v26h-26M-30 56h-26v-26"/>`;
  }
  if (s.check) {
    hi += `<g class="chk" ${at(s.check.x, s.check.y)}><circle r="58"/><path d="M0 -58v-14M0 58v14M-58 0h-14M58 0h14M-41 -41l-10 -10M41 -41l10 -10M41 41l10 10M-41 41l-10 10"/></g>`;
  }
  // the piece shown: lifted, a halo and the lid's symbols; only looked at, a dashed halo, hollow rings and sights
  if (s.selected) { const m = moveMarks(s, (x, y) => [vx(x), vy(y)]); lo += m.lo; hi += m.hi; }
  if (s.hintTo) {  // the hint's point, in the arrow's bronze, pulsing while the hint is up
    const m = hintMarks(s.hintTo, (x, y) => [vx(x), vy(y)], performance.now());
    lo += m.lo; hi += m.hi;
  }
  // the advisor's marks: pieces in the way (the guide's square), pieces that can be taken, points not allowed, and the
  // other pieces it names (a dashed ring); its paths are dotted arrows
  const adv = s.adv;
  if (adv) {
    for (const r of adv.rings) lo += `<circle class="advring" cx="${X(vx(r.x))}" cy="${Y(vy(r.y))}" r="53"/>`;
    for (const q of adv.squares) hi += MARK.square(vx(q.x), vy(q.y));
    for (const q of adv.targets) hi += MARK.target(vx(q.x), vy(q.y));
    for (const c of adv.crosses) {
      if (pieceAt(s.pieces, c.x, c.y)) hi += MARK.cross(vx(c.x), vy(c.y), true); else lo += MARK.cross(vx(c.x), vy(c.y), false);
    }
  }
  for (const r of [...s.arrows, ...(adv ? adv.arrows : [])]) {  // under the pieces, from the piece's center, so even a one-point move shows
    const k = 2.5, a = [X(vx(r.from.x)) / k, Y(vy(r.from.y)) / k], b = [X(vx(r.x)) / k, Y(vy(r.y)) / k];
    lo += `<g class="hint ${r.why}" transform="scale(${k})">${arrow([a, b], 0, 11)}</g>` +
      (r.why === "path" ? "" : `<circle class="hd" cx="${X(vx(r.x))}" cy="${Y(vy(r.y))}" r="30"/>`);
    if (r.n) {  // its number, partway along, over the pieces
      const nx = a[0] * k + (b[0] - a[0]) * k * 0.5, ny = a[1] * k + (b[1] - a[1]) * k * 0.5;
      hi += `<g class="num" transform="translate(${Math.round(nx)} ${Math.round(ny)})"><circle r="25"/><text>${r.n}</text></g>`;
    }
  }
  under.innerHTML = lo;
  overEl.innerHTML = hi;
  label();
  numbers();
}

// a line's numbers in 3D, laid over the model halfway along each arrow (in 2D the drawing carries them)
function numbers() {
  const box = field.querySelector(".line-nums");
  if (!line || line.replay || !view3d || !field.classList.contains("is3d")) { if (box.firstChild) box.innerHTML = ""; return; }
  const r = field.getBoundingClientRect();
  box.innerHTML = line.moves.slice(0, line.step).map((m, i) => {
    const a = view3d.project(m.from.x, m.from.y), b = view3d.project(m.x, m.y);
    return `<span style="left:${Math.round((a.x + b.x) / 2 - r.left)}px;top:${Math.round((a.y + b.y) / 2 - r.top)}px">${i + 1}</span>`;
  }).join("");
}

// --- the pieces each side has taken, beside the board as on a table ---------------------------------------------------
// what the computer has taken lies by its side of the board (the top), what the reader has taken by theirs, each
// group the most valuable first, every piece turned a little as it was put down (by its uid, so it stays put)
const START = fresh().positions[0];
const ORDER_K = ["chariot", "horse", "cannon", "elephant", "advisor", "soldier", "general"];
const takenThem = $("taken-them"), takenMine = $("taken-mine");
let drawn = 0;  // the game's moves when the board was last drawn from it: one more, and what went was a capture
function taken(pieces) {
  const on = new Set(pieces.map(p => p.uid)), off = START.filter(p => !on.has(p.uid));
  for (const [el, side] of [[takenThem, you], [takenMine, other(you)]]) {
    const ps = off.filter(p => p.side === side).sort((a, b) => ORDER_K.indexOf(a.kind) - ORDER_K.indexOf(b.kind) || a.uid - b.uid);
    const key = ps.map(p => p.uid).join(" ");
    if (el.dataset.key === key) continue;
    el.dataset.key = key;
    el.hidden = !ps.length;
    el.innerHTML = ps.map(p => `<span class="tk" data-uid="${p.uid}" style="--tk-r:${(p.uid * 47) % 41 - 20}deg">${icon(p)}</span>`).join("");
    const names = list(ps.map(p => plain(p)));
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", ps.length ? fill(side === you ? t("The computer has taken your {pieces}.") : t("You have taken the computer's {pieces}."), { pieces: names }) : "");
  }
}
// A taken piece lifts off its point and comes down on its pile: a copy of it flies from where it stood (on whichever
// board is showing) to its place in the pile, which shows once it has landed. Returns the flight, to start once the
// pile is drawn (null when there is nothing to fly).
function lift(g) {
  const uid = +g.dataset.uid, p = START.find(q => q.uid === uid), r = g.getBoundingClientRect();
  const at = game.positions[game.positions.length - 2].find(q => q.uid === uid);
  g.remove();
  if (!p || !at || !r.width) return null;
  const c = pointAt(at.x, at.y), size = r.width;
  return () => {
    const slot = document.querySelector(`.taken .tk[data-uid="${uid}"]`);
    if (!slot) return;
    const to = slot.getBoundingClientRect(), k = to.width / size, turn = getComputedStyle(slot).getPropertyValue("--tk-r") || "0deg";
    const fly = document.createElement("span");
    fly.className = "flyer";
    fly.innerHTML = icon(p);
    Object.assign(fly.style, { left: `${c.x - size / 2}px`, top: `${c.y - size / 2}px`, width: `${size}px`, height: `${size}px` });
    document.body.appendChild(fly);
    slot.classList.add("landing");
    const dx = to.left + to.width / 2 - c.x, dy = to.top + to.height / 2 - c.y;
    const a = fly.animate([
      { transform: "translate(0, 0) scale(1) rotate(0deg)" },
      { transform: "translate(-3px, -10px) scale(1.14) rotate(0deg)", offset: 0.26 },
      { transform: `translate(${dx}px, ${dy}px) scale(${k}) rotate(${turn.trim()})` },
    ], { duration: 680, easing: "cubic-bezier(.33, 0, .2, 1)" });
    const done = () => { fly.remove(); slot.classList.remove("landing"); };
    a.onfinish = done;
    a.oncancel = done;
  };
}

// a point's center in the page's pixels, on whichever board is showing
function pointAt(x, y) {
  if (view3d && field.classList.contains("is3d")) return view3d.project(x, y);
  const r = field.getBoundingClientRect();
  const q = pct(X(vx(x)), Y(vy(y)));
  return { x: r.left + r.width * q.left / 100, y: r.top + r.height * q.top / 100 };
}

// what each point says to a screen reader and the keyboard: the piece on it, or what the chosen piece can do there
function label() {
  const pos = current(game), l = selected ? look(pos, selected.x, selected.y) : null;
  const inspect = !!l && (l.piece.side !== you || !yourTurn()), a = l && { moves: l.moves };
  hits.setAttribute("aria-label", flip()
    ? t("The board, black at the bottom. Files count from black's right, ranks from black's side.")
    : t("The board, red at the bottom. Files count from red's right, ranks from red's side."));
  for (const b of hits.children) {
    const x = +b.dataset.x, y = +b.dataset.y, p = pieceAt(pos, x, y), here = where(x, y);
    const m = a && a.moves.find(q => q.x === x && q.y === y);
    let s = m && inspect ? (m.capture ? cap(fill(t("{piece} on {pos}, which it could take"), { piece: name(m.capture), pos: here })) : cap(fill(t("{pos}, where it could move"), { pos: here })))
      : m ? (m.capture ? fill(t("Capture the {piece} on {pos}"), { piece: name(m.capture), pos: here }) : fill(t("Move to {pos}"), { pos: here }))
      : p ? cap(fill(t("{piece} on {pos}"), { piece: name(p), pos: here })) : cap(here);
    if (selected && selected.x === x && selected.y === y) s += t(", chosen");
    b.setAttribute("aria-label", s);
    const q = pct(X(vx(x)), Y(vy(y)));
    b.style.left = `${q.left}%`;
    b.style.top = `${q.top}%`;
    b.tabIndex = focusAt.x === x && focusAt.y === y ? 0 : -1;
  }
  // before a game the board is live too: a tap on a piece starts the game
  hits.setAttribute("aria-disabled", "false");
}

// --- the reader's turn ----------------------------------------------------------------------------------------------
function onTap(e) {
  if (hold.swallowed()) return;  // the end of a hold, which opened a card: not a tap
  let b = e.target.closest("button");
  if (!b) { if (e.detail > 0) offPoint(); return; }
  // a tap or click (detail > 0; the keyboard's is 0): points can sit closer than a fingertip on a phone, so the target
  // whose point is nearest wins
  if (e.detail > 0) {
    let best = Infinity;
    for (const c of hits.children) {
      const r = c.getBoundingClientRect(), d = Math.hypot(r.left + r.width / 2 - e.clientX, r.top + r.height / 2 - e.clientY);
      if (d < best) { best = d; b = c; }
    }
  }
  choose(+b.dataset.x, +b.dataset.y, e.detail === 0);
}

// A tap (play-state.js tap()): on any piece, it's lifted and its moves shown; on one of the reader's own points, the
// move, when it's their turn; on the lifted piece again, or anywhere else, it's put down (Escape puts it down too,
// once nothing else is open: closeOne()). The piece's character card opens from its name in the context row.
function choose(x, y, keyboard) {
  if (moving) return;  // the board is changing style: a tap waits for it to finish
  if (line) { if (view && view.kind === "readout") closeOne(); else endLine(); return; }  // a tap brings the line, or the game, back
  // a tap on an empty point, not one the shown piece can move to, closes the view on show (a move's read-out back to
  // what it was opened from, the hint's whole view to its row); the piece shown stays, and its point is still one tap
  if (view && started && !pieceAt(current(game), x, y) &&
      !(selected && legal(game, selected.x, selected.y, x, y))) { closeOne(); return; }
  focusAt = { x, y };
  // before a game, a tap on a piece starts it (the side and level as chosen) and shows that piece; nothing else does
  if (!started) {
    if (!pieceAt(current(game), x, y)) { draw(); if (keyboard) focusPoint(); return; }
    start(null);
    return choose(x, y, keyboard);
  }
  const pos = current(game), was = selected, hint = hintUp();
  const r = tap({ sel: selected && pieceAt(pos, selected.x, selected.y) ? selected : null, hint: hint && untouched }, x, y,
    { pos, you, canMove: yourTurn(), legal: (a, b, c, d) => !!legal(game, a, b, c, d) });
  if (r.play) return yours(r.play.from.x, r.play.from.y, r.play.x, r.play.y, keyboard);
  selected = r.sel;
  untouched = false;
  if (hint && !selected) shown = null;  // a hint's piece put down takes the hint with it
  trayClose(null, true);  // the most recent wins: a tap on the board closes what was shown
  advisor.hide();
  flash = null;
  draw();
  const p = selected && pieceAt(pos, selected.x, selected.y);
  if (p && !(was && was.x === p.x && was.y === p.y)) {
    tellChoice(p);
    if (p.side === you && yourTurn()) teachChoice(p);
  }
  render();
  if (keyboard) focusPoint();
}

// A press held on a piece (board-ui.js holds(): HOLD ms, still to within a few px) opens the piece's card, either
// side's, lifted or not, and does nothing else: no lift, no put down, no move (Alex, 2026-12-02: "maybe press and hold
// gives the piece card"). While it's held a ring fills round the piece; let go sooner and it's the tap it always was.
// In 3D the model reports its presses the same way (play3d.js onPress).
const hold = holds(field, {
  ok: (x, y) => started && !moving && !line && !!pieceAt(current(game), x, y),
  at: (x, y) => pointAt(x, y),
  card: (x, y) => { const p = pieceAt(current(game), x, y); if (p) openCard(p); },
});
// the point button nearest a pointer (points can sit closer than a fingertip), or null off the board's points
function nearest(e) {
  if (!e.target.closest("button")) return null;
  let best = Infinity, b = null;
  for (const c of hits.children) {
    const r = c.getBoundingClientRect(), d = Math.hypot(r.left + r.width / 2 - e.clientX, r.top + r.height / 2 - e.clientY);
    if (d < best) { best = d; b = c; }
  }
  return b;
}

// A tap on the board off its points (between four of them, by the river, on the frame; in 3D anywhere off the points,
// play3d.js onTap with none): as a tap on an empty point that isn't one of the lifted piece's moves, so the view on show
// closes first, and else the piece is put down. It never plays or lifts anything (Alex, 2026-12-02: a tap between the
// points did nothing, so a lifted piece couldn't be put down there).
function offPoint() {
  if (moving || !started) return;
  if (line) { if (view && view.kind === "readout") closeOne(); else endLine(); return; }
  if (view) { closeOne(); return; }
  if (!selected) return;
  if (hintUp()) shown = null;
  selected = null;
  untouched = false;
  advisor.hide();
  flash = null;
  draw();
  render();
}

// what a shown piece can do, in words, for the live region (the context row shows it short: ctxPiece())
function tellChoice(p) {
  const l = look(current(game), p.x, p.y), n = l.moves.length, mine = p.side === you;
  let s = cap(fill(t("{piece} on {pos}"), { piece: name(p), pos: where(p.x, p.y) })) + (EN ? ": " : "：");
  if (!mine && l.threats.length) {
    const targets = list(l.threats.map(q => fill(t("your {piece} on {pos}"), { piece: plain(q), pos: where(q.x, q.y) })));
    s += n === 1 ? fill(t("one point it can move to, and it attacks {targets}."), { targets }) : fill(t("{n} points it can move to, and it attacks {targets}."), { n, targets });
  } else {
    s += n === 0 ? t("it has no legal move.") : n === 1 ? t("one point it can move to.") : fill(t("{n} points it can move to."), { n });
  }
  if (mine && yourTurn()) {
    const crosses = analyse(current(game), p.x, p.y).blocked.filter(b => b.why === "check" || b.why === "face");
    if (crosses.some(b => b.why === "face")) s += " " + t("A cross: there the two generals would face each other.");
    else if (crosses.length) s += " " + t("A cross: moving there would leave your general in check.");
  } else if (mine && !over()) s += " " + t("You can move it on your turn.");
  if (!mine && !cues.enemy) { cues.enemy = true; keepCues(); }
  announce(s);
}
// a piece's plain name for the reader's own pieces: "horse" in English, its own character (傌, 馬) in Chinese
const KIND_EN = { general: "general", advisor: "advisor", elephant: "elephant", horse: "horse", chariot: "chariot", cannon: "cannon", soldier: "soldier" };
const plain = q => (EN || !words() ? KIND_EN[q.kind] : W.pieces[q.side][q.kind]);

// --- the piece card -------------------------------------------------------------------------------------------------
// what the piece is and how it moves: its top, its name and character with readings, what the top shows, the lid's
// move diagram, the saying where the guide has one, the rule, and a link to its card in the guide (board-ui.js
// pieceCard(), the card every board opens), laid in the tray.
function openCard(p) {
  if (!p) return;
  if (!DATA || !GUIDE) { say(t("The pieces didn't load. Try reloading the page.")); return; }
  const c = pieceCard(p, DATA, GUIDE);
  const el = document.createElement("aside");
  el.className = "adv pcard";
  el.setAttribute("aria-label", c.title);
  el.innerHTML = c.html;
  trayOpen("card", el, null, { x: p.x, y: p.y });
  announce(c.said);
  if (!cues.card) { cues.card = true; keepCues(); }
  render();
}

// --- the tray: under the board on a phone, beside it on a wide screen, in a box of a fixed height, so the board never
// moves. Its home is the context row (the HUD, below); a piece's card, a move's read-out, a line, the whole of a hint
// or a note lie over it, the most recent winning, and closing one goes home. One taller than the box opens as a sheet
// over what's below the board, and one taller than that grows up over the board: a popover never scrolls inside itself
// (fitTray). ----------------------------------------------------------------------------------------------------------
const trayEl = $("tray"), trayHome = $("tray-home"), trayView = $("tray-view");
let view = null;  // {kind, el, onClose, at} on show over the home view
let views = [];   // the stack it tops (play-state.js trayOpen): a view a move was read out over comes back when it closes
const trayKind = () => (view ? view.kind : "home");
const hintUp = () => shown && shown.why === "hint" && selected && selected.x === shown.m.from.x && selected.y === shown.m.from.y && yourTurn();
// onClose(byReader): byReader is false when another view takes its place or the board changes
// at: the point a view is about (a card's piece, a read-out move's destination), for the short-phone sheet below
// over: open over the view on show (a move read out from a notation inside it), which comes back when this one closes
function trayOpen(kind, el, onClose = null, at = null, over = false) {
  const v = { kind, el, onClose, at }, r = stackOpen(views, v, over);
  for (const d of r.dropped) if (d.onClose) d.onClose(false);
  views = r.stack;
  show(v);
}
// The page's one disclosure model (play.css, at its top): what explains something brief (a piece's card, a move read
// out, a hint's why, the advisor's whole note) is a popover grown from the context-row line it explains, over it; a
// panel (the board's marks, a line or the review, like the choices and the score sheet) is a sheet in the panels' one
// style. Nothing opens inline, and the board never moves.
const POP = new Set(["card", "readout", "hintwhy", "why"]);
function show(v) {
  view = v;
  $("game").classList.add("viewing");
  renderEnding();  // (the ending steps aside for a view)
  trayView.dataset.kind = v.kind;
  // (beside a wide board every view lies in the desk, in its flow: neither a popover nor a panel)
  trayView.classList.toggle("is-pop", POP.has(v.kind) && !WIDE.matches);
  trayView.classList.toggle("is-panel", !POP.has(v.kind) && !WIDE.matches);
  trayView.classList.remove("sheet", "over-board", "on-top");
  trayView.removeAttribute("style");
  trayView.replaceChildren(v.el);
  trayView.hidden = false;
  trayView.scrollTop = 0;
  trayHome.setAttribute("aria-hidden", "true");
  fitTray();
  if (WIDE.matches) renderCtx();  // the desk's state: a view, or the review over the whole column
}
/**
 * Close the view of `kind` (any, if null). `back`: the reader closed it (onClose is told), and the view it was opened
 * over comes back, or home; otherwise every view goes (another takes the tray, or the board changed).
 */
function trayClose(kind = null, back = true) {
  if (!view || (kind && view.kind !== kind)) return;
  const had = trayView.contains(document.activeElement), r = stackClose(views, back);
  views = r.stack;
  view = null;
  for (const c of r.closed) if (c.onClose) c.onClose(back);
  if (r.back) {
    show(r.back);
    if (had) { const b = trayView.querySelector("button:not([disabled])"); if (b) b.focus({ preventScroll: true }); }
    return;
  }
  trayView.replaceChildren();
  trayView.hidden = true;
  $("game").classList.remove("viewing");
  renderEnding();
  trayView.classList.remove("sheet", "over-board", "on-top");
  trayView.removeAttribute("style");
  trayHome.removeAttribute("aria-hidden");
  if (WIDE.matches) renderCtx();  // the desk at home again: what the context row would say, whole
  const lost = !document.activeElement || document.activeElement === document.body;  // (not where a view's close sent it)
  if (had && !view && lost) { const b = hudCtx.querySelector("button"); if (b) b.focus({ preventScroll: true }); else focusPoint(); }
}
// One close, whatever asks for it (a view's ×, Escape, a tap on an empty point or off the panel): the view on show
// goes, back to the one under it or home (a line, back where it came from); at home, the advisor's note goes, or the
// hint's own row (the hint goes, and the status shows), or else the piece lifted is put down; and Escape (byKey), with
// none of those, takes the page out of a full layout that has no screen of its own to leave (in real full screen the
// browser's Escape leaves it, and fullscreenchange the layout; the app has no other layout). True when something
// closed.
function closeOne(byKey = false) {
  const full = byKey && fullNow() && !APP && !screenEl() && !ending();
  const what = closing({ top: view && view.kind, note: advisor.open(), hint: hintUp(), piece: started && !!selected, full });
  if (what === "line") endLine();
  else if (what === "view") trayClose();
  else if (what === "note") {
    advisor.hide();
    if (!document.activeElement || document.activeElement === document.body) focusTo("hint");  // (its × went with it)
  }
  else if (what === "hint") {
    shown = null; selected = null; draw(); render();
    // its row went with its ×, or Escape left the focus nowhere: to the Hint button, or the next control still there
    if (!document.activeElement || document.activeElement === document.body) focusTo("hint");
  } else if (what === "piece") {
    selected = null; draw(); render();
    if (!document.activeElement || document.activeElement === document.body) focusPoint();
  } else if (what === "full") fullLeave();
  return !!what;
}
// focus, when what held it has closed (play-state.js focusAfter): a control by its id, or the board's point
function focusTo(closed, opener = null) {
  const id = focusAfter(closed, i => { const b = $(i); return !!b && !b.disabled && !!b.offsetParent; }, opener);
  if (id === "board") focusPoint(); else $(id).focus({ preventScroll: true });
}
// every view's × is the tray's one close
trayView.addEventListener("click", e => { if (e.target.closest(".adv-x")) closeOne(); });
// a tap off the panel (and off the board, which has its own) closes the view on show; not a tap on a word's card, the
// menu, or on what the tap itself took away
document.addEventListener("click", e => {
  if (!view || !document.contains(e.target) || trayEl.contains(e.target) || field.contains(e.target)) return;
  if (e.target.closest("#termcard, .gmenu, #menu-btn, #key-btn, #ending, #setup-btn, #setup-pop, #scrim, #moves-btn, #record, .nt[data-mv], #hint, #line-prev, #line-next")) return;
  closeOne();
});
// a view taller than the tray opens over what's below it in the stage, as far as the stage's bottom (or the window's,
// whichever comes first: never over the page below the stage), and scrolls
// (never over Hint, Take back and Moves while a hint or a hint's line is up: those stay in reach; the rest, which close
// with their ×, may open over them, as far as the window's bottom)
// On a short phone the tray has room for a line or two, so a piece's card and a move's read-out open as a sheet over
// the half of the board that the piece (or the move's destination) isn't on: the piece and its moves stay in view, the
// board itself never moves, and a tap on the board's other half closes it (or plays, on one of the reader's points).
const SHORT = matchMedia("(max-width: 900px) and (orientation: portrait) and (max-height: 700px)");
const WIDE = matchMedia("(min-width: 901px) and (min-height: 521px), (min-width: 1101px)");
function fitTray() {
  if (!view) return;
  if (WIDE.matches) {  // beside a wide board a view lies in the desk, in its flow
    trayView.classList.remove("over-board", "on-top", "sheet", "is-pop", "is-panel");
    trayView.removeAttribute("style");
    return;
  }
  // a panel: beside a wide board over the column's middle, the context row staying; on a phone a sheet from the bottom
  if (!POP.has(view.kind)) {
    trayView.classList.remove("over-board", "on-top", "sheet");
    trayView.removeAttribute("style");
    trayHome.removeAttribute("aria-hidden");
    return;
  }
  if (WIDE.matches) {  // a popover beside a wide board grows up from the line it explains, over it
    trayView.classList.remove("over-board", "on-top", "sheet");
    trayView.removeAttribute("style");
    return;
  }
  // a popover never scrolls inside itself (Alex, 2026-12-02: "that little section is scrollable in there… it follows
  // our single non-scroll view philosophy"): it shows the whole of what it says, between the bar's foot (ceil) and the
  // stage's (floor), over the board where it must. Its height is what it holds (need)
  const ceil = (fullNow() ? stageEl : document.querySelector(".site-nav")).getBoundingClientRect()[fullNow() ? "top" : "bottom"] + 6;
  const floor = Math.min(innerHeight, $("game").getBoundingClientRect().bottom) - 8;
  const whole = () => { trayView.style.maxHeight = "none"; return trayView.scrollHeight; };
  if (view.at && (view.kind === "card" || view.kind === "readout") && SHORT.matches && field.closest(".game.on")) {
    // a short phone: over the half of the board the piece isn't on; one taller than that half grows away from the
    // piece, past the board's edge to the bar's or the stage's foot, and only then over the piece's half
    const f = field.getBoundingClientRect(), p = pointAt(view.at.x, view.at.y), lower = p.y > f.top + f.height / 2;
    trayView.classList.add("over-board", "sheet");
    trayHome.removeAttribute("aria-hidden");  // the status stays in the tray, under the board
    trayView.classList.toggle("on-top", lower);
    Object.assign(trayView.style, { position: "fixed", left: `${Math.round(f.left)}px`, width: `${Math.round(f.width)}px`,
      top: "0px", height: "auto", minHeight: `${Math.round(f.height / 2)}px` });
    const need = whole(), mid = f.top + f.height / 2;
    let top = lower ? Math.max(ceil, mid - need) : mid;
    if (lower && top + need > mid) top = Math.max(ceil, Math.min(top, floor - need));
    if (!lower && top + need > floor) top = Math.max(ceil, floor - need);
    Object.assign(trayView.style, { top: `${Math.round(top)}px`, maxHeight: `${Math.round(floor - top)}px` });
    return;
  }
  trayView.classList.remove("over-board", "on-top");
  trayView.removeAttribute("style");
  trayHome.setAttribute("aria-hidden", "true");
  // a view runs down from the context row as far as the stage's bottom, over Hint and Take back if it must: the context
  // row is too small to hold one, and each has its own way back (×, Play it, Back). One taller than that grows up over
  // the board from the stage's foot
  const t = trayEl.getBoundingClientRect();
  let need = whole(), left = t.left, width = t.width;
  if (t.top + need <= floor) {
    trayView.style.maxHeight = `${Math.round(Math.max(trayEl.offsetHeight, floor - t.top))}px`;
    trayView.classList.toggle("sheet", need > trayEl.offsetHeight + 1);
    return;
  }
  if (need > floor - ceil) {  // taller than the whole column (a phone on its side): as wide as the stage, which makes it shorter
    const g = $("game").getBoundingClientRect();
    left = g.left; width = g.width;
    Object.assign(trayView.style, { position: "fixed", left: `${Math.round(left)}px`, width: `${Math.round(width)}px` });
    need = whole();
  }
  const top = Math.max(ceil, floor - need);
  trayView.classList.add("over-board", "sheet");
  Object.assign(trayView.style, { position: "fixed", left: `${Math.round(left)}px`, width: `${Math.round(width)}px`,
    top: `${Math.round(top)}px`, minHeight: "0", maxHeight: `${Math.round(floor - top)}px` });
}
addEventListener("resize", fitTray);
addEventListener("scroll", fitTray, { passive: true });
// Escape is the same one close: the view on show, else the note, else the hint (a word's open card, the menu and the
// list's sheet take their own Escape first)
// (so this listens first, before they have closed theirs)
document.addEventListener("keydown", e => {
  if (e.key !== "Escape" || e.defaultPrevented) return;
  const tc = document.getElementById("termcard");
  if ((tc && !tc.hidden) || !$("menu").hidden || $("record").classList.contains("open") || !$("setup-pop").hidden) return;
  if (!$("full-tip").hidden) { tipClose(); return; }
  closeOne(true);
}, true);
// the live region: everything said in one frame goes as one announcement, so none is cut off by the next
const liveEl = $("tray-live");
let saying = [];
function announce(text) {
  if (!text) return;
  saying.push(text);
  if (saying.length > 1) return;
  requestAnimationFrame(() => {
    const all = saying.join(" ");
    saying = [];
    liveEl.textContent = "";
    requestAnimationFrame(() => { liveEl.textContent = all; });
  });
}

// --- first-time cues: a few, once each, kept in localStorage "xq-play-cues" --------------------------------------
const CUES = "xq-play-cues";
const cues = (() => { try { return JSON.parse(localStorage.getItem(CUES)) || {}; } catch (e) { return {}; } })();
function keepCues() { try { localStorage.setItem(CUES, JSON.stringify(cues)); } catch (e) { /* not kept */ } }

function yours(fx, fy, x, y, keyboard) {
  const m = { from: { x: fx, y: fy }, x, y }, ply = game.moves.length, text = spoken(ply, m);
  quiet();
  game = move(game, fx, fy, x, y);
  selected = null;
  shown = null;
  better = null;
  flash = null;
  focusAt = { x, y };
  draw();
  if (keyboard) focusPoint();
  record();
  after(text, true);
  reviewOn();
}

// --- the computer's turn --------------------------------------------------------------------------------------------
// The engine's worker, js/play-worker.js: started as a blob: worker that imports it, never from its own address. A
// worker started from its own address belongs to the service worker whose scope holds that address, and js/ is outside
// a Chinese page's (zh-hant/, …: sw.js): WebKit then asked the network for the engine, so offline there was none. A
// blob: worker belongs to this page's service worker, which serves the engine and XQWLight from its copy; XQ_HERE is
// the address the engine's own imports are relative to. (`just offline-check --engine webkit`)
function startEngine() {
  const here = new URL("./play-worker.js?v=5580ce44dd", import.meta.url).href;
  const boot = `self.XQ_HERE = ${JSON.stringify(here)}; importScripts(self.XQ_HERE);`;
  return new Worker(URL.createObjectURL(new Blob([boot], { type: "text/javascript" })));
}

function engine() {
  if (!worker) {
    worker = startEngine();
    worker.onmessage = e => (typeof e.data.id === "string" ? aside(e.data) : answered(e.data));
    worker.onerror = () => failed();
  }
  return worker;
}

function ask(kind) {
  pending = { id: ++asked, kind, since: performance.now(), at: kind === "hint" ? hintKey() : null };
  const level_ = kind === "hint" ? "hint" : level;
  engine().postMessage({ id: pending.id, moves: game.moves.map(iccs), level: level_ });
  field.setAttribute("aria-busy", "true");
  controls();
  renderTurn();
}

// stop whatever the computer is thinking about: its answer would belong to another board
function stop() {
  if (worker && pending) { worker.terminate(); worker = null; asides.clear(); }
  pending = null;
  field.removeAttribute("aria-busy");
  renderTurn();
}

// the advisor's questions to the engine ("confirm", "line"), beside the game's: string ids, answered in order
const asides = new Map();
let asideN = 0;
function askAside(q, done) {
  const id = `a${++asideN}`;
  asides.set(id, done);
  engine().postMessage({ ...q, id });
}
function aside(a) {
  const done = asides.get(a.id);
  asides.delete(a.id);
  if (done) done(a);
}

function answered(a) {
  if (!pending || a.id !== pending.id) return;  // stale: asked about a board that has since changed
  const kind = pending.kind, at = pending.at, wait = Math.max(0, (kind === "move" ? THINK_MIN : 0) - (performance.now() - pending.since));
  setTimeout(() => {
    if (!pending || a.id !== pending.id) return;
    pending = null;
    field.removeAttribute("aria-busy");
    const m = a.move && fromIccs(a.move);
    if (a.error || !m || !legal(game, m.from.x, m.from.y, m.x, m.y)) return failed();  // never play what moves.js forbids
    if (kind === "hint") { hints.set(at, m); return hinted(m); }
    const ply = game.moves.length, text = spoken(ply, m);
    quiet();
    game = move(game, m.from.x, m.from.y, m.x, m.y);
    shown = null;
    selected = null;  // the board has changed under whatever was being looked at
    flash = null;
    draw();
    record();
    after(text, false);
  }, wait);
}

function failed() {
  stop();
  controls();
  say(t("The computer couldn't answer. Take your move back and try again, or start a new game."));
}

// --- what's said of a move ------------------------------------------------------------------------------------------
/** "炮二平五 Red cannon to file 5, rank 3." for the move m from the position before ply, for the live region. */
function spoken(ply, m) {
  const pos = game.positions[ply];
  return `${words() ? notation(pos, m, W) : iccs(m)} ${plainly(pos, m)}`;
}
// "Red cannon to file 5, rank 3.": where a move goes, in the reader's own numbering
function plainly(pos, m) {
  const p = pieceAt(pos, m.from.x, m.from.y), q = pieceAt(pos, m.x, m.y);
  return cap(q ? fill(t("{piece} takes the {taken} on {pos}."), { piece: name(p), taken: name(q), pos: where(m.x, m.y) })
    : fill(t("{piece} to {pos}."), { piece: name(p), pos: where(m.x, m.y) }));
}

// a passing word in the context row (taken back, the computer couldn't answer, a cue), gone at the next change; said too
function say(text) { flash = esc(text); render(); announce(text); }

// the 將軍 stack, with its readings, from the site's marks
function checkMark() {
  const m = DATA && DATA.site_marks.find(s => s.text === "將軍");
  if (!m) return "";
  const chars = HANS ? "将军" : m.text;
  return `<span class="say chk-say" lang="${ZH_LANG}" aria-hidden="true">` + [...chars].map((c, i) =>
    `<span class="c"><span class="py">${esc(m.pinyin[i])}</span><b>${esc(c)}</b><span class="jp">${esc(m.jyutping[i])}</span></span>`).join("") + "</span>";
}

function after(text, byYou) {
  const end = over(), side = toMove(game), said = [text];
  if (end) said.push(resultLine(end));
  else if (inCheck(current(game), side)) {
    said.push(`${t("Check!")} ${side === you ? t("Your general is under attack: your move must get it out of check.") : t("You're attacking the computer's general.")}`);
  }
  if (!end) said.push(side === you ? t("Your move.") : t("The computer is thinking…"));
  // once, near the start of a first game: the computer's pieces can be looked at too
  if (!end && side === you && !cues.enemy && !cues.told && !selected) {
    cues.told = true;
    keepCues();
    flash = esc(t("Lift one of the computer's pieces, too, to see how it moves."));
    said.push(t("Choose one of the computer's pieces to see how it moves."));
  }
  if (!byYou) said.push(verdictLine());
  render();
  announce(said.filter(Boolean).join(" "));
  controls();
  if (!end && side !== you) ask("move");
  if (end) { teachEnd(end); summarise(); }
  else if (side === you) advise();
}

// how the game ended: the result's word with its readings (from data/set.json), and the sentence for the live region. A
// word both languages say (將死, 困斃, 長將) is one stack; the draw, which Mandarin calls 和棋 and Cantonese 打和, is the
// site's lines (terms.js window.XQ_LINES, from the table talk's "draw"): each language its word and reading, Cantonese's
// first on the Cantonese pages
const RESULT = {
  checkmate: { term: "checkmate", trad: "將死", simp: "将死", py: ["jiāng", "sǐ"], jp: ["zoeng1", "sei2"] },
  stalemate: { term: "stalemate", glossary: "stalemate" },
  perpetual: { term: "perpetual-check", glossary: "perpetual-check" },
  repetition: { term: "draw", talk: "draw" },
  material: { term: "draw", talk: "draw" },
};
// {term, chars: what a screen reader says for it, mark: its stack or its lines, hidden from a screen reader}
function resultTerm(end) {
  const r = RESULT[end.why], L = window.XQ_LINES;
  if (r.talk) {
    const x = DATA && DATA.talk.find(t => t.en === r.talk);
    if (!x || !L) return { term: r.term, chars: "", mark: "" };
    const said = L.words(x);
    return { term: r.term, chars: (L.JP_FIRST ? said.reverse() : said).join(", "),
      mark: L.talk(x, { cls: "res-lines" }).replace(/^<div /, '<div aria-hidden="true" ') };
  }
  const g = r.glossary && DATA && DATA.glossary.find(x => x.id === r.glossary);
  const chars = g ? (HANS ? g.simp : g.trad) : HANS ? r.simp : r.trad;
  return { term: r.term, chars, mark: stackOf(chars, g ? g.pinyin : r.py, g ? g.jyutping : r.jp) };
}
function resultLine(end) {
  const won = end.winner === you;
  return {
    checkmate: won ? t("Checkmate: the computer's general has no way out. You win.") : t("Checkmate: your general has no way out. The computer wins."),
    stalemate: won ? t("Stalemate: the computer has no legal move, and in xiangqi that loses. You win.")
      : t("Stalemate: you have no legal move, and in xiangqi that loses. The computer wins."),
    perpetual: won ? t("Perpetual check: the computer checked on every move round the same positions, which is forbidden. You win.")
      : t("Perpetual check: you checked on every move round the same positions, which is forbidden. The computer wins."),
    repetition: t("A draw: the same position has come round three times."),
    material: t("A draw: neither side has a piece left that can cross the river, so neither can checkmate."),
  }[end.why];
}

// A hint arrives with its piece already shown and its point marked in the arrow's bronze: one tap on the point, or
// Play it, plays it. Whatever was shown before (another piece, a card, a note) gives way. Before this, a hint showed
// the piece chosen but said nothing of it, and a tap on the piece itself (the natural way to pick it up) put it down
// again, so taking a hint cost three taps. In the context row: Play it, the move, and (with the advisor) what it's for
// in a line, from review.js with its material facts confirmed by the engine; Why opens the whole of it, with the line.
function hinted(m) {
  selected = hintedState({ sel: selected }, m).sel;
  untouched = true;
  shown = { m, why: "hint" };
  if (line) { line = null; }  // a new hint replaces a line on show
  trayClose(null, false);
  advisor.hide();
  flash = null;
  draw();
  hintWhy();
  render();
  controls();
  announce(`${t("Hint:")} ${spoken(game.moves.length, m)} ${t("Choose the marked point to play it.")}`);
}
// what the hint is for (review.js purposeOf, its claims confirmed by the game's engine, idle on the reader's turn), kept
// on the hint: {purpose}, null while it's worked out
function hintWhy() {
  const s = shown;
  if (!s || s.why !== "hint" || !advOn() || s.asked) return;
  s.asked = true;
  const moves = game.moves.map(iccs);
  review.confirm(review.purposeOf(game, s.m, openings()), askEngine, moves, [...moves, iccs(s.m)])
    .then(p => { s.purpose = p; }, () => { s.purpose = null; })
    .then(() => { if (shown === s) { render(); if (view && view.kind === "hintwhy") hintFull(); } });
}
const playHint = keyboard => {
  const m = shown && shown.why === "hint" && shown.m;
  if (m && yourTurn() && legal(game, m.from.x, m.from.y, m.x, m.y)) yours(m.from.x, m.from.y, m.x, m.y, keyboard);
};
// the whole of the hint over the tray: Play it first, the move, all it's for, and (with the advisor) Show the line
function hintFull() {
  if (!hintUp()) return;
  const m = shown.m, why = advOn() && shown.purpose ? review.why(shown.purpose, sayer(), 3) : "";
  const el = document.createElement("div");
  el.className = "hintview";
  el.innerHTML = `<div class="hinttop"><button type="button" class="btn solid small" id="play-hint"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 4l10 6-10 6z" fill="currentColor"/></svg>${esc(t("Play it"))}</button>` +
    `<p class="hintline">${esc(t("Hint:"))}${SP}${ntm(current(game), m)}</p>` +
    `<button type="button" class="adv-x" aria-label="${esc(t("Close"))}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg></button></div>` +
    (why ? `<p class="hintwhy">${why}</p>` : "") +
    (advOn() ? `<div class="hintbtns"><button type="button" class="btn ghost small" id="show-line"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 15l4-4 3 3 7-7"/><path d="M12.5 7H17v4.5"/></svg>${esc(t("Show the line"))}</button></div>` : "");
  trayOpen("hintwhy", el);
  el.querySelector("#play-hint").addEventListener("click", e => playHint(e.detail === 0));
  const b = el.querySelector("#show-line");
  if (b) b.addEventListener("click", () => showLine(m, b));
  announce(`${t("Hint:")} ${spoken(game.moves.length, m)} ${el.querySelector(".hintwhy") ? el.querySelector(".hintwhy").textContent : ""}`);
}

// A score sheet: number | red | black, each move's four characters in columns of one width (piece, file, direction,
// number), so its patterns scan down the list, and a narrow column after each for the review's verdict. The newest
// move has a bronze outline; the one being read, its own fill. A tap reads a move out: on a phone, where the list is a
// sheet, in a row that opens under it (one at a time, so the reader can go down the list); beside the board, in the
// tray, the row staying marked.
function cell(i) {
  const m = game.moves[i];
  if (!m) return `<span class="mv"></span><span class="vs"></span>`;
  const pos = game.positions[i], text = words() ? notation(pos, m, W) : iccs(m), latest = i === game.moves.length - 1 ? " latest" : "";
  if (!words()) return `<span class="mv${latest}">${nt(text)}</span><span class="vs"></span>`;
  const id = ++movesN;
  MOVES.set(id, { pos, m, ply: i });
  return `<span class="mv${latest}" data-ply="${i}"><button type="button" class="nt sheet-nt" lang="${ZH_LANG}" data-mv="${id}" aria-label="${esc(text)}">` +
    [...text].map(c => `<span class="ch" aria-hidden="true">${esc(c)}</span>`).join("") + `</button></span><span class="vs" data-ply="${i}"></span>`;
}
function record() {
  let html = `<li class="mhead" aria-hidden="true"><span class="n"></span><span>${esc(SIDE_NAME.red)}</span><span></span><span>${esc(SIDE_NAME.black)}</span><span></span></li>`;
  for (let i = 0; i < game.moves.length; i += 2) html += `<li class="mrow"><span class="n">${i / 2 + 1}</span>${cell(i)}${cell(i + 1)}</li>`;
  movesEl.innerHTML = html;
  stampAll();
  movesEl.scrollTop = movesEl.scrollHeight;
  requestAnimationFrame(() => { movesEl.scrollTop = movesEl.scrollHeight; latestJump(); });  // once the stage has its size
  $("mtip").hidden = !!cues.read || !game.moves.length;
  latestJump();
  keep();
}
// "Latest move": back to the end of the list when the reader has scrolled away from it
const latestBtn = $("latest-btn");
function latestJump() { latestBtn.hidden = movesEl.scrollHeight - movesEl.scrollTop - movesEl.clientHeight < 40; }
movesEl.addEventListener("scroll", latestJump, { passive: true });
// beside a wide board the sheet gives way as the desk under it grows: at its end (the latest move) it stays there
// (a scroll the resize itself causes, at a height the observer hasn't seen yet, isn't the reader's)
let sheetEnd = true, sheetH = 0;
movesEl.addEventListener("scroll", () => {
  if (movesEl.clientHeight === sheetH) sheetEnd = movesEl.scrollHeight - movesEl.scrollTop - movesEl.clientHeight < 8;
}, { passive: true });
new ResizeObserver(() => {
  sheetH = movesEl.clientHeight;
  if (sheetEnd && !movesEl.querySelector(".reading")) movesEl.scrollTop = movesEl.scrollHeight;
  latestJump();
}).observe(movesEl);
latestBtn.addEventListener("click", () => { movesEl.scrollTo({ top: movesEl.scrollHeight, behavior: REDUCE.matches ? "auto" : "smooth" }); });
// the row being read
function reading(ply) {
  movesEl.querySelectorAll(".mv.reading").forEach(e => e.classList.remove("reading"));
  if (ply != null) { const c = movesEl.querySelector(`.mv[data-ply="${ply}"]`); if (c) c.classList.add("reading"); }
}

// --- a move read out: its characters with readings, what each says, and where it went, in the tray -----------------
const SIDE_COUNT = {
  from: { red: t("file {n} by red's count (your file {m})"), black: t("file {n} by black's count (your file {m})") },
  to: { red: t("to file {n} by red's count (your file {m})"), black: t("to file {n} by black's count (your file {m})") },
};
const WHICH = { front: t("the front one on that file"), middle: t("the middle one on that file"), rear: t("the rear one on that file") };
const ACT = { forward: t("forward"), back: t("back"), across: t("across") };
function gloss(np, p) {
  // a file the mover counts from its own right, as the reader counts it from theirs; in Chinese a file is named in
  // Chinese numerals (二路), as where() names it and as the record writes it
  const fn = n => (EN ? n : NUM[n - 1]);
  const mine = np.side === you, yours = n => { const x = np.side === "red" ? 9 - n : n - 1; return fn(flip() ? x + 1 : 9 - x); };
  return np.parts.map(q => {
    // the piece's character opens its character card (js/charcard.js): the side and kind are the move's own
    const ch = q.role === "piece" && p ? hook(q.text, p.side, p.kind) : `<b lang="${ZH_LANG}">${esc(q.text)}</b>`;
    let say;
    if (q.role === "piece") say = name(p);
    else if (q.role === "from") say = mine ? fill(t("file {n} (counted from your right)"), { n: fn(q.n) }) : fill(SIDE_COUNT.from[np.side], { n: fn(q.n), m: yours(q.n) });
    else if (q.role === "which") say = q.word ? WHICH[q.word] : fill(t("soldier number {n}, counting front to back along the shared files from the mover's right"), { n: q.n });
    else if (q.role === "act") say = ACT[q.act];
    else if (q.means === "steps") say = q.n === 1 ? t("one point") : fill(t("{n} points"), { n: q.n });
    else say = mine ? fill(t("to file {n}"), { n: fn(q.n) }) : fill(SIDE_COUNT.to[np.side], { n: fn(q.n), m: yours(q.n) });
    return `<span class="gi">${ch}${EN ? " " : "："}${esc(say)}</span>`;
  }).join(`<span class="dot" aria-hidden="true"> · </span>`);
}
// A move read out, as an element (said nowhere yet): its characters with readings, what each says, where it went, and
// for the reader's own move reviewed, its comment and its lines. inSheet: under its row in a phone's list; closable:
// with the site's × (not where the desk says it as its own: the last move, the verdict); back: where a line opened from
// it comes back to (by default this read-out again, or the phone's list with it open)
function readoutEl({ pos, m, ply }, { inSheet = false, closable = true, back = null } = {}) {
  const np = notationParts(pos, m, W), r = readings(np, DATA), p = pieceAt(pos, m.from.x, m.from.y), text = notation(pos, m, W);
  // the reader's own move, reviewed (with the advisor on, or once the game is over): its comment, and its lines
  const rv = ply != null && ply % 2 === firstOf(you) && symbolsOn() && game.moves[ply] && iccs(game.moves[ply]) === iccs(m) ? reviewOf(ply) : null;
  const btn = inSheet ? "line" : "ghost";
  const el = document.createElement("div");
  el.className = "readout" + (inSheet ? " inline" : "");
  el.innerHTML = `<div class="ro-head"><span class="sr">${esc(text)}</span>${stackOf(text, r.map(c => c.py), r.map(c => c.jp))}` +
    (closable ? `<button type="button" class="adv-x" aria-label="${esc(t("Close"))}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg></button>` : "") + `</div>` +
    `<p class="ro-gloss">${gloss(np, p)}</p><p class="ro-plain">${esc(plainly(pos, m))}</p>` +
    (rv ? `<p class="ro-comment">${review.comment(rv, game, sayer(!inSheet))}</p>` : "") +
    `<div class="ro-btns">` +
    (ply != null ? `<button type="button" class="btn ${btn} small ro-see">${esc(t("See the board then"))}</button>` : "") +
    (rv && rv.punish ? `<button type="button" class="btn ${btn} small ro-punish">${esc(t("See the line"))}</button>` : "") +
    (rv && rv.best && notable(rv) ? `<button type="button" class="btn ${btn} small ro-better">${esc(t("See the better move"))}</button>` : "") + `</div>`;
  // a line opened from here comes back here: to this read-out, or (in the list's sheet) to the list with it open
  const here = back || { label: t("Back to the move"), go: () => (inSheet ? openList() : readout({ pos, m, ply })) };
  const on = (sel, f) => { const b = el.querySelector(sel); if (b) b.addEventListener("click", () => { closeList(); f(); }); };
  on(".ro-see", () => replay(ply, here));
  on(".ro-punish", () => punishLine(rv, game, here));
  on(".ro-better", () => betterLine(rv, game, here));
  return { el, text, rv };
}
// from: the tapped notation button, when there was one. On a phone the list is a sheet over the game, and its rows read
// out where they are, under the row; beside a wide board the list is the panel's score sheet and a row reads out in the
// desk under it, the row marked (Alex, 2026-12-03: the read-out had opened under the list, where it couldn't be read)
function readout({ pos, m, ply }, from = null) {
  if (!words()) return;
  const inList = from && movesEl.contains(from), inSheet = inList && !WIDE.matches;
  if (inList && !cues.read) { cues.read = true; keepCues(); $("mtip").hidden = true; }
  const { el, text, rv } = readoutEl({ pos, m, ply }, { inSheet });
  announce(`${text}. ${el.querySelector(".ro-gloss").textContent} ${plainly(pos, m)}${rv ? " " + el.querySelector(".ro-comment").textContent : ""}`);
  if (inSheet) {  // a row that opens under the tapped one; a second tap on it, or another row, closes it
    const row = from.closest("li"), open = movesEl.querySelector(".ro-row"), same = open && open.previousElementSibling === row && open.dataset.ply === String(ply);
    if (open) open.remove();
    reading(null);
    if (same) return;
    const li = document.createElement("li");
    li.className = "ro-row";
    li.dataset.ply = String(ply);
    li.appendChild(el);
    row.after(li);
    reading(ply);
    el.querySelector(".adv-x").addEventListener("click", () => { li.remove(); reading(null); from.focus({ preventScroll: true }); });
    li.scrollIntoView({ block: "nearest", behavior: REDUCE.matches ? "auto" : "smooth" });
    return;
  }
  // read out from a notation inside the view on show (the hint's, a note's, a line's, the review's): it opens over that
  // view, which comes back when it closes; from the status, the hint's row or the list, it closes to them
  // (closed from inside, a row's read-out gives the focus back to the row)
  trayOpen("readout", el, byReader => { reading(null); if (byReader && inList && from.isConnected && trayView.contains(document.activeElement)) from.focus({ preventScroll: true }); },
    { x: m.x, y: m.y }, !!from && trayView.contains(from));
  if (inList) {  // beside a wide board: the row being read stays in view as the desk grows under the sheet
    reading(ply);
    requestAnimationFrame(() => { if (from.isConnected) from.scrollIntoView({ block: "nearest" }); });
  }
}
// the game as it stood after move `ply`, with the line player's buttons to step through it
function replay(ply, back = null) {
  openLine({ replay: true, positions: game.positions, moves: game.moves, step: ply + 1, back });
}

// with black, the computer's first move is never taken back: there would be nothing of the reader's to undo
const floor = () => (you === "black" ? 1 : 0);

function controls() {
  hintBtn.disabled = !yourTurn();
  backBtn.disabled = game.moves.length <= floor();
  hits.setAttribute("aria-disabled", String(!started));
}

// --- the keyboard ---------------------------------------------------------------------------------------------------
function focusPoint() {
  const b = hits.querySelector(`button[data-x="${focusAt.x}"][data-y="${focusAt.y}"]`);
  if (b) { for (const c of hits.children) c.tabIndex = c === b ? 0 : -1; b.focus({ preventScroll: true }); }
}

function onKey(e) {
  if (e.key === "Escape" && view && view.kind !== "hint") return;  // the tray's view closes first (its own listener)
  // the keyboard's hold: i (or Shift+Enter) on a piece opens its card, as holding it does
  if (cardKey(e) && started) {
    const b = e.target.closest("button"), p = b && pieceAt(current(game), +b.dataset.x, +b.dataset.y);
    if (p) { e.preventDefault(); openCard(p); }
    return;
  }
  const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (step) {
    e.preventDefault();
    const nx = Math.min(8, Math.max(0, vx(focusAt.x) + step[0])), ny = Math.min(9, Math.max(0, vy(focusAt.y) + step[1]));
    focusAt = { x: vx(nx), y: vy(ny) };  // the view is its own inverse
    focusPoint();
  } else if (e.key === "Escape" && selected && !view && !advisor.open()) {
    selected = null;
    render();
    draw();
    focusPoint();
  }
}

// --- starting, taking back, starting again --------------------------------------------------------------------------
function preview() {  // before a game: the opening, turned to the side the reader has chosen
  you = setup.elements.side.value;
  whoNow();
  game = fresh();
  selected = shown = better = null;
  quiet();
  flash = null;
  render();
  focusAt = { x: 4, y: flip() ? 0 : 9 };
  draw();
  showAdv();
}

// A game on: the strip's before-a-game rows (the lede, the choices' control, Start) give way to the game's, in the same
// places, so the board never moves (see play.css).
function start(e, kept = null) {
  if (e) e.preventDefault();
  setupClose(false);
  you = setup.elements.side.value;
  level = setup.elements.level.value;
  started = true;
  gameN++;
  verdict = flash = reviewing = null;
  reviewProg = "";
  $("game").classList.add("on");
  $("play").classList.add("gamemode");
  $("lede").hidden = true;
  $("pre-act").hidden = true;
  playing.hidden = false;
  newBtn.hidden = false;
  preview();
  showAdv();
  // a game kept for this tab (a change of language reloads the page): its moves again, as far as they're legal
  if (kept) for (const s of kept) { const m = fromIccs(s); if (!m || !legal(game, m.from.x, m.from.y, m.x, m.y)) break; game = move(game, m.from.x, m.from.y, m.x, m.y); }
  draw();
  record();
  engine().postMessage({ warm: true });  // the worker and its opening book load now, behind the reader's first move
  toStage();
  focusPoint();
  if (kept && game.moves.length) { after(spoken(game.moves.length - 1, game.moves[game.moves.length - 1]), toMove(game) !== you); reviewOn(); return; }
  if (you === "red") { flash = esc(t("Red moves first.")); render(); announce(t("Your move. Red moves first: choose one of your pieces.")); controls(); }
  else { render(); announce(t("The computer is thinking…")); ask("move"); }
}
// the stage's top at the top of the window, under the site's bar
function toStage() {
  const bar = document.querySelector(".site-nav"), top = $("game").getBoundingClientRect().top + scrollY - (bar ? bar.offsetHeight : 0);
  window.scrollTo({ top: Math.max(0, top), behavior: "instant" });
}

function back() {
  if (game.moves.length <= floor()) return;
  // while the computer thinks, the last move is the reader's; otherwise their move and the computer's answer
  const n = pending && pending.kind === "move" ? 1 : toMove(game) === you ? 2 : 1;
  stop();
  quiet();
  game = takeBack(game, Math.min(n, game.moves.length - floor()));
  selected = shown = null;
  if (better && better.ply === game.moves.length && toMove(game) === you) {
    shown = { m: better.m, why: "better" };
    selected = { x: better.m.from.x, y: better.m.from.y };
  }
  draw();
  record();
  say(shown ? t("Taken back. The arrow shows the better move.") : t("Taken back."));
  better = null;
  controls();
  if (!over() && toMove(game) !== you) after("", false);  // never left waiting with the computer to move
  else advise();
}

// New game (the menu's): back to before a game, the choices open, the focus on the side chosen
function again() {
  stop();
  started = false;
  forget();
  closeMenu();
  closeList();
  trayClose(null, false);
  $("game").classList.remove("on", "ended");
  $("play").classList.remove("gamemode");
  $("lede").hidden = false;
  $("pre-act").hidden = false;
  playing.hidden = true;
  newBtn.hidden = true;
  preview();
  window.scrollTo({ top: 0, behavior: "instant" });
  setupOpen();
}
// Play again (the ending's): the same side and level, a new game at once, the focus on the board
function playAgain() {
  stop();
  forget();
  closeMenu();
  closeList();
  start(null);
}

// --- the choices (side, level, board, advisor), behind one control before a game: a popover beside the board on a wide
// screen, a sheet from the bottom with a scrim on a phone; the site's ×, Escape, a tap off it (the scrim) close it and
// the focus goes back to the control. Changing a choice redraws the board before the game (preview), never during one.
const setupBtn = $("setup-btn"), setupPop = $("setup-pop"), scrim = $("scrim");
function whoNow() {
  const side = setup.elements.side.value, lv = setup.elements.level.value;
  who.textContent = fill(t("{side} · {level}"), { side: SIDE_NAME[side], level: LEVEL_NAME[lv] });
  setupBtn.title = fill(t("You play {side}, against the computer at {level}."), { side: SIDE_NAME[side], level: LEVEL_NAME[lv] });
  $("setup-disc").className = `disc ${side}`;
}
function setupOpen() {
  setupPop.hidden = false;
  scrim.hidden = false;
  setupBtn.setAttribute("aria-expanded", "true");
  const c = setup.querySelector("input:checked");
  if (c) c.focus({ preventScroll: true });
}
// back: the focus to the control that opened it (not when a game starting takes it to the board)
function setupClose(back = true) {
  if (setupPop.hidden) return;
  const had = setupPop.contains(document.activeElement);
  setupPop.hidden = true;
  scrim.hidden = true;
  setupBtn.setAttribute("aria-expanded", "false");
  if (back && had) focusTo("setup");
}
setupBtn.addEventListener("click", () => (setupPop.hidden ? setupOpen() : setupClose()));
$("setup-x").addEventListener("click", () => setupClose());
scrim.addEventListener("click", () => setupClose());
document.addEventListener("keydown", e => { if (e.key === "Escape" && !setupPop.hidden) { e.preventDefault(); setupClose(); } });
document.addEventListener("pointerdown", e => {
  if (!setupPop.hidden && !setupPop.contains(e.target) && !setupBtn.contains(e.target) && !scrim.contains(e.target)) setupClose(false);
});
$("start").addEventListener("click", () => start(null));

// --- the game kept for this tab: a change of language (the bar's switch) loads the other page, which picks it up; in the
// app from the Home Screen, kept for good, so closing the app and opening it again finds the game (play-state.js keeper())
const KEEP = "xq-play-game";
const APP = document.documentElement.hasAttribute("data-app");  // (the head script's, decided once at load)
const store = () => window[keeper(APP)];
function keep() {
  if (!started) return;
  try { store().setItem(KEEP, JSON.stringify({ you, level, moves: game.moves.map(iccs) })); } catch (e) { /* not kept */ }
}
function forget() { try { store().removeItem(KEEP); } catch (e) { /* nothing kept */ } }
function kept() {
  try {
    const k = JSON.parse(store().getItem(KEEP));
    if (k && ["red", "black"].includes(k.you) && ["learning", "casual", "stronger"].includes(k.level) && Array.isArray(k.moves)) return k;
  } catch (e) { /* nothing kept */ }
  return null;
}

// --- the stage's menu (⋯) and the score sheet ---------------------------------------------------------------------
const menuBtn = $("menu-btn"), menuEl = $("menu"), recordEl = $("record"), movesBtn = $("moves-btn");
function closeMenu() { menuEl.hidden = true; menuBtn.setAttribute("aria-expanded", "false"); }
menuBtn.addEventListener("click", () => {
  const opening = menuEl.hidden;
  menuEl.hidden = !opening;
  menuBtn.setAttribute("aria-expanded", String(opening));
  // never past the screen's foot (a phone on its side): what doesn't fit scrolls inside the menu, never the page; in the
  // full layout the stage's foot, above the screen's own inset there (a home indicator)
  const foot = fullNow() ? stageEl.getBoundingClientRect().bottom : innerHeight;
  if (opening) menuEl.style.maxHeight = `${Math.max(160, foot - menuEl.getBoundingClientRect().top - 8)}px`;
  if (opening) { const f = menuEl.querySelector(".style button, .mi"); if (f) f.focus({ preventScroll: true }); }
});
// its ×, as the tray's: closes it, and the focus goes back to ⋯
menuEl.querySelector(".adv-x").addEventListener("click", () => { closeMenu(); focusTo("menu"); });
document.addEventListener("pointerdown", e => { if (!menuEl.hidden && !e.target.closest(".gmenu")) closeMenu(); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && !menuEl.hidden) { closeMenu(); focusTo("menu"); } });
menuEl.addEventListener("click", e => { if (e.target.closest(".mi")) closeMenu(); });
// and when the keyboard's focus leaves it (Tab past its last item, Shift+Tab before its first)
menuEl.closest(".gmenu").addEventListener("focusout", e => { if (!menuEl.hidden && e.relatedTarget && !e.target.closest(".gmenu").contains(e.relatedTarget)) closeMenu(); });
// How to read a move and About the computer are plain links at the menu's foot (Learn's Reading a move, the engine's
// notice on the Sources page): the game is kept for the tab (KEEP), so it is there to come back to
// the board's marks, in their four families (the page keeps them, hidden, below the stage): from the ? beside the
// board, which puts them away again, or from the menu
function openKey() {
  if (view && view.kind === "key") { trayClose("key"); return; }
  const el = document.createElement("div");
  el.className = "helpview keyview";
  el.innerHTML = `<button type="button" class="adv-x" aria-label="${esc(t("Close"))}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg></button>` +
    `<p class="kv-h">${esc(t("The board's marks"))}</p><div class="try-key play-key">${$("play-key").innerHTML}</div>`;
  trayOpen("key", el, () => $("key-btn").setAttribute("aria-expanded", "false"));
  $("key-btn").setAttribute("aria-expanded", "true");
}
$("show-key").addEventListener("click", openKey);
$("key-btn").addEventListener("click", openKey);
// the score sheet: a sheet from the bottom on a phone; beside a wide board it is always there, at the panel's top, so
// opening it (the ending's Moves) goes to its latest move
function openList() {
  if (WIDE.matches) {
    const now = movesEl.querySelector(".latest .sheet-nt") || [...movesEl.querySelectorAll(".sheet-nt")].pop();
    if (now) { now.scrollIntoView({ block: "nearest" }); now.focus({ preventScroll: true }); }
    return;
  }
  recordEl.classList.add("open");
  movesBtn.setAttribute("aria-expanded", "true");
  const now = recordEl.querySelector(".latest");
  if (now) now.scrollIntoView({ block: "nearest" });
  $("record-x").focus({ preventScroll: true });
}
function closeList() {
  if (!recordEl.classList.contains("open")) return;
  recordEl.classList.remove("open");
  movesBtn.setAttribute("aria-expanded", "false");
}
// the list's opener (Moves, the ending's, the menu's How to read a move) gets the focus back when its × or Escape closes it
let listOpener = null;
movesBtn.addEventListener("click", () => {
  if (recordEl.classList.contains("open")) closeList(); else { listOpener = movesBtn.id; openList(); }
});
$("record-x").addEventListener("click", () => { closeList(); focusTo("list", listOpener); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && recordEl.classList.contains("open")) { closeList(); focusTo("list", listOpener); } });
// a tap off it closes the sheet on a phone, where it lies over the game; beside a wide board it stays while you play
document.addEventListener("pointerdown", e => {
  if (WIDE.matches || !recordEl.classList.contains("open") || recordEl.contains(e.target) || e.target.closest("#moves-btn, #end-moves, .gmenu")) return;
  closeList();
});

// --- full screen, and the app from the Home Screen (Alex, 2026-12-04: "a full screen mode for play… optimized for both
// desktop and mobile", "a different URL… so that I can use the add to home screen button to treat it sort of like a
// little web app"). The address is the mode: play.html?full lays Play out for the screen alone (play.css
// :root[data-full]: no bar, colophon or lede, the board as large as the screen allows, its controls kept, the screen's
// safe areas respected); the head script marks the root before the first paint (data-full, data-app: attributes, as
// design.js owns the root's xq- classes). Full screen (the round button among the tools; beside a wide board at the
// column's top right) asks the browser for the whole screen where it has the Fullscreen API (desktop browsers, Android,
// an iPad; webkit's prefixed one too) and lays the page out once the screen is the page's: fullscreenchange keeps the
// two in step, whichever way the screen is left (the button, Escape, the browser's own way out). An iPhone's Safari
// gives a page no full screen, so there the layout alone, and once a line on adding Play to the Home Screen
// (play-state.js homeTip()). Either way the address follows (history.replaceState: ?full on, off when left), so a
// reload or Add to Home Screen keeps the mode. Opened from the Home Screen (data-app) Play is always full, with no
// button and no way back to a browser's layout, and keeps its game for good (keeper()); the rest of the site opens
// inside the app too (the manifest's scope is the language's directory), so its own Design page dresses it. Going in or
// out is one move of the board from where it lay to where it lies (a view transition, where the browser has them: the
// board grows, the bar lifts away, the rest crossfades; with reduced motion a short dissolve), and in 3D the model is
// drawn at its new size before that frame is shown.
const fullNow = () => document.documentElement.hasAttribute("data-full");
let fullWant = fullNow();  // the layout asked for, which a view transition lays out a frame or two later
const SCREEN = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
const screenEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
const ending = () => !$("ending").hidden;
const fullBtns = [...document.querySelectorAll(".full-btn")];
const tipEl = $("full-tip");
// the browser's color for its bars (Android's toolbar, an app's status bar) is the page's ground in the full layout,
// in the reader's design and mode as the page shows it (the head's static brown, the site's, everywhere else)
const themeMeta = document.querySelector('meta[name="theme-color"]'), THEME = themeMeta ? themeMeta.content : "";
function themeColor() {
  if (!themeMeta) return;
  const c = fullNow() ? getComputedStyle(document.body).backgroundColor : THEME;
  if (c && themeMeta.content !== c) themeMeta.content = c;
}
new MutationObserver(themeColor).observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme", "data-full"] });
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", themeColor);
addEventListener("xqdesign:change", themeColor);
// one move from the layout as it was to the layout as it is (startViewTransition), or the change at once
function morph(change) {
  const root = document.documentElement;
  if (!document.startViewTransition || document.visibilityState !== "visible") { change(); return Promise.resolve(); }
  root.setAttribute("data-morph", REDUCE.matches ? "still" : "");
  let vt;
  try { vt = document.startViewTransition(change); } catch (e) { root.removeAttribute("data-morph"); change(); return Promise.resolve(); }
  vt.ready.catch(() => {});  // (skipped, by a hidden tab or another transition: the change is made all the same)
  return vt.finished.catch(() => {}).then(() => root.removeAttribute("data-morph"));
}
function setFull(on) {
  if (on === fullWant) return;
  fullWant = on;
  if (!on) tipClose(false);
  morph(() => {
    document.documentElement.toggleAttribute("data-full", on);
    fullBtns.forEach(b => b.setAttribute("aria-pressed", String(on)));
    themeColor();
    if (!APP) history.replaceState(history.state, "", fullAddress(location.pathname, location.search, location.hash, on));
    if (view) fitTray();
    if (on) tipOpen();
  }).then(() => { if (view) fitTray(); });
}
function screenAsk() {
  const r = document.documentElement, f = r.requestFullscreen || r.webkitRequestFullscreen;
  try { const p = f.call(r); return p && p.then ? p : Promise.resolve(); } catch (e) { return Promise.reject(e); }
}
function fullEnter() {
  if (APP || fullWant) return;
  if (fullWay({ app: APP, api: SCREEN }) === "screen") {
    // the layout follows the screen (fullscreenchange); refused (no gesture, a frame that may not), the layout alone
    screenAsk().then(() => { if (screenEl()) setFull(true); }, () => setFull(true));
    return;
  }
  setFull(true);
}
function fullLeave() {
  if (APP || !fullWant) return;
  if (screenEl()) {
    const f = document.exitFullscreen || document.webkitExitFullscreen;
    try { const p = f.call(document); if (p && p.catch) p.catch(() => setFull(false)); } catch (e) { setFull(false); }
    return;  // (the layout follows on fullscreenchange)
  }
  setFull(false);
}
function screenChanged() { if (!APP) setFull(!!screenEl()); }
document.addEventListener("fullscreenchange", screenChanged);
document.addEventListener("webkitfullscreenchange", screenChanged);
fullBtns.forEach(b => b.addEventListener("click", () => (fullWant ? fullLeave() : fullEnter())));
// the Home Screen tip: a line in the page, once (localStorage "xq-play-cues" home), closed as everything is closed
function tipOpen() {
  if (!fullNow() || !homeTip({ app: APP, api: SCREEN, addable: "standalone" in navigator, seen: !!cues.home })) return;
  tipEl.hidden = false;
}
function tipClose(back = true) {
  if (tipEl.hidden) return;
  const had = tipEl.contains(document.activeElement);
  tipEl.hidden = true;
  cues.home = true;
  keepCues();
  if (back && had) { const b = fullBtns.find(x => x.offsetParent); if (b) b.focus({ preventScroll: true }); }
}
tipEl.querySelector(".adv-x").addEventListener("click", () => tipClose());
document.addEventListener("pointerdown", e => { if (!tipEl.hidden && !tipEl.contains(e.target)) tipClose(false); });
fullBtns.forEach(b => b.setAttribute("aria-pressed", String(fullNow())));
themeColor();
tipOpen();

// --- the advisor ---------------------------------------------------------------------------------------------------
// On at Learning and off at the other levels until the reader sets the switch, which is then kept.
const ADV = "xq-play-advisor";
const advBtns = [...document.querySelectorAll("[data-adv]")];
let advChoice = null;
try { advChoice = localStorage.getItem(ADV); } catch (e) { /* private mode: by level */ }
const advOn = () => (advChoice ? advChoice === "on" : (started ? level : setup.elements.level.value) === "learning");
function showAdv() {
  advBtns.forEach(b => b.setAttribute("aria-pressed", String((b.dataset.adv === "on") === advOn())));
  $("ideas-again").hidden = !advOn() || !started;
}
function setAdv(v) {
  advChoice = v;
  try { localStorage.setItem(ADV, v); } catch (e) { /* private mode: not kept */ }
  showAdv();
  stampAll();
  if (!advOn()) { advisor.hide(); better = null; if (view && view.kind === "hintwhy") trayClose("hintwhy"); render(); return; }
  reviewOn();
  hintWhy();
  render();
  if (yourTurn()) advise();
}
advBtns.forEach(b => b.addEventListener("click", () => setAdv(b.dataset.adv)));

let adviceN = 0;         // which turn's advice an answer from the engine belongs to
let toldAt = -1;         // the ply at whose turn the advisor last spoke unasked: once a turn at most
let ideaAt = -1;         // the ply at whose turn an idea was last told on choosing a piece
let warned = null;       // the last warning said, {ply, line}: the same one isn't said again at the next turn

// before the board changes: the note goes, a line on show goes, and answers still on their way are dropped
function quiet() {
  adviceN++;
  line = null;
  trayClose(null, false);  // the card, read-out or line goes, the note too, and the board's marks with them
  advisor.hide();
}

// the reader's turn: the most urgent warning the engine bears out, else an idea the board shows, else nothing
function advise() {
  const n = ++adviceN, ply = game.moves.length;
  if (!advOn() || !yourTurn() || toldAt === ply) return;
  // check has its own badge in the context row (its How says the ways out), so the advisor doesn't say it again
  const ws = advisor.warnings(current(game), game.moves[ply - 1] || null).filter(w => w.kind !== "check"), claims = ws.flatMap(w => w.claims);
  // the first warning whose claims the engine bears out (as many as it needs), unless it was said at the last turn
  const speak = ok => {
    if (n !== adviceN || !yourTurn() || line || !advOn() || toldAt === ply) return;
    if (view || hintUp()) return;  // the reader opened something (a card, a hint) meanwhile: it stays
    const again = w => warned && warned.ply === ply - 2 && warned.line === w.line;
    // A warning takes the context row from the review's verdict on the reader's last move (the warning is about the
    // move to make now, and the board marks it; the verdict comes back when it's closed, and stays in the list and the
    // move's read-out). An idea waits while a verdict or check is up: it's told the next time it comes up.
    const w = ws.find(w => w.claims.filter(c => ok.get(c)).length >= w.need && !again(w));
    if (w) { toldAt = ply; warned = { ply, line: w.line }; advisor.show(w); } else if (!verdictNow() && !inCheck(current(game), you)) teachBoard();
  };
  if (!claims.length) return speak(new Map());
  askAside({ type: "confirm", moves: game.moves.map(iccs), claims: claims.map(c => ({ side: c.side, move: iccs(c.move), net: c.net })) },
    a => speak(new Map(claims.map((c, i) => [c, !!(a.confirmed && a.confirmed[i])]))));
}

function teach(id, x, y, p, avoid) {
  const it = advisor.idea(id, p);
  if (!it) return;
  advisor.markSeen(id);
  advisor.show({ x, y, avoid, title: it.title, line: it.line, link: it.link, marks: advisor.ideaOn(current(game), id, x, y) });
}
// a rule the chosen piece's moves show (a blocked leg, the palace, a cannon's screen...), the first time it does
function teachChoice(p) {
  const ply = game.moves.length;
  if (!advOn() || advisor.open() || ideaAt === ply) return;
  const pos = current(game), id = ideasOfChoice(pos, p.x, p.y).find(i => !advisor.seen(i));
  if (!id) return;
  ideaAt = ply;
  teach(id, p.x, p.y, p, analyse(pos, p.x, p.y).moves.map(m => ({ x: m.x, y: m.y })));
}
// a pattern on the board (a cannon with nothing before the general, the horse-and-cannon mate)
function teachBoard() {
  const ply = game.moves.length;
  if (!advOn() || advisor.open() || toldAt === ply) return;
  const i = advisor.ideasOnBoard(current(game), you).find(q => !advisor.seen(q.id));
  if (i) { toldAt = ply; teach(i.id, i.x, i.y, i.piece, []); }
}
// how the game ended, when it ended by a rule a beginner may not know
function teachEnd(end) {
  if (!advOn()) return;
  const id = { stalemate: "stalemate", perpetual: "perpetual" }[end.why];
  if (id && !advisor.seen(id)) {
    const loser = end.winner === you ? other(you) : you, g = current(game).find(p => p.side === loser && p.kind === "general");
    if (g) teach(id, g.x, g.y, null, []);
  } else teachBoard();
}

$("ideas-again").addEventListener("click", () => {
  advisor.resetSeen();
  ideaAt = -1;
  say(t("Each idea will show again the next time it comes up."));
});

// --- a line on the board: a hint's (the engine's expected next moves), the game as it stood (replay), a weaker move's
// punishing line or the computer's choice and what follows (from a read-out or the review), or the review's own steps
// through the reader's moves. Back goes where it was opened from, and says so. -------------------------------------------
const lineBox = $("linebox"), lineHead = $("linehead"), lineText = $("linestep"), linePrev = $("line-prev"), lineNext = $("line-next");
const lineEnd = $("line-end");
function openLine(l) {
  trayOpen(l.review ? "review" : "line", lineBox, () => { if (line === l) { line = null; draw(); if (l.review) reading(null); } });
  line = l;
  lineBox.hidden = false;
  lineEnd.querySelector(".t").textContent = l.back ? l.back.label : t("Back to the game");
  lineStep();
}
function showLine(m, btn) {
  const ply = game.moves.length;
  btn.disabled = true;
  askAside({ type: "line", moves: game.moves.map(iccs), first: iccs(m), plies: 5 }, a => {
    btn.disabled = false;
    if (game.moves.length !== ply || !yourTurn()) return;
    // every move is proved legal here before it's shown; the line stops at the first that isn't
    let g = game;
    const ms = [];
    for (const s of a.line || []) {
      const q = fromIccs(s);
      if (!q || !legal(g, q.from.x, q.from.y, q.x, q.y)) break;
      g = move(g, q.from.x, q.from.y, q.x, q.y);
      ms.push(q);
      if (outcome(g)) break;
    }
    if (ms.length < 3 && !outcome(g)) { btn.hidden = true; return; }
    openLine({ ply, positions: g.positions.slice(ply), moves: ms, step: 1 });
    linePrev.focus({ preventScroll: true });
    if (linePrev.disabled) lineNext.focus({ preventScroll: true });
  });
}
// moves (objects) from the game g0, each proved legal before it's shown, as a line; back: where Back returns
function lineFrom(g0, list, back) {
  let g = g0;
  const ms = [];
  for (const q of list) {
    if (!q || !legal(g, q.from.x, q.from.y, q.x, q.y)) break;
    g = move(g, q.from.x, q.from.y, q.x, q.y);
    ms.push(q);
    if (outcome(g)) break;
  }
  if (!ms.length) return;
  openLine({ ply: g0.moves.length, positions: g.positions.slice(g0.moves.length), moves: ms, step: 1, back });
}
// what the engine expects after a weaker move (review.js punish(): already checked against the rules)
function punishLine(r, g, back) { lineFrom(upTo(g, r.ply), r.punish.moves, back); }
// the computer's choice in its place, and the replies it expects (play-worker.js "line", each move proved here)
function betterLine(r, g, back) {
  const pre = { positions: g.positions.slice(0, r.ply + 1), moves: g.moves.slice(0, r.ply) };
  askReview({ type: "line", moves: pre.moves.map(iccs), first: iccs(r.best.move), plies: 5 })
    .then(a => lineFrom(pre, (a && a.line && a.line.length ? a.line.map(fromIccs) : [r.best.move]), back));
}
function lineStep() {
  if (line.review) return reviewText();
  lineHead.hidden = true;
  const i = line.step - 1, m = line.moves[i], pos = line.positions[i];
  const p = pieceAt(pos, m.from.x, m.from.y), q = pieceAt(pos, m.x, m.y), here = where(m.x, m.y);
  const s = q ? fill(t("{piece} takes the {taken} on {pos}."), { piece: name(p), taken: name(q), pos: here }) : fill(t("{piece} to {pos}."), { piece: name(p), pos: here });
  lineText.innerHTML = `<p><b>${esc(fill(t("Move {n} of {all}"), { n: line.step, all: line.moves.length }))}</b>${SP}` +
    `${ntm(pos, m, line.replay ? line.step - 1 : null)} ${esc(cap(s))}</p>`;
  linePrev.disabled = line.step <= 1;
  lineNext.disabled = line.step >= line.moves.length;
  draw();
}
function endLine() {
  if (!line) return;
  const b = line.back;
  trayClose(null, !b);  // home: to the hint, one tap from playing it, when the line was a hint's
  if (b) b.go();
}
linePrev.addEventListener("click", () => {
  if (!line) return;
  if (line.review) { if (reviewing.i > 0) reviewStep(reviewing.i - 1); } else if (line.step > 1) { line.step--; lineStep(); }
  if (linePrev.disabled) lineNext.focus();
});
lineNext.addEventListener("click", () => {
  if (!line) return;
  if (line.review) { if (reviewing.i < reviewing.rs.length - 1) reviewStep(reviewing.i + 1); } else if (line.step < line.moves.length) { line.step++; lineStep(); }
  if (lineNext.disabled) linePrev.focus();
});
lineEnd.addEventListener("click", endLine);

// --- the review: each of the reader's moves against the computer's own choice --------------------------------------
// review.js says what a move was for and how it compares with what the computer would have played, by a deterministic
// search 5 moves deep, in a worker of its own so it never holds up the computer's move or a hint. With the advisor on,
// each of the reader's moves is reviewed as the game goes: its verdict's symbol in the list ("!" best, none for good,
// "?!", "?", "??"), its comment in the move's read-out, and after an inaccuracy or worse its verdict in the context
// row, Take back then showing the computer's choice as the dashed arrow. At the end, Review the game reviews whatever
// is left (the advisor on or off) and steps through the reader's moves with their comments.
let reviewer = null, reviewN = 0, gameN = 0;
let verdict = null;      // the context row's verdict on the reader's last move: {key, r}
let reviewing = null;    // the game reviewed at its end: {g, rs, sum, i}
let reviewProg = "";     // how far Review the game has got
const reviewAsks = new Map(), reviewCache = new Map(), reviewed = new Map();  // reviewed: a move list's key -> its review
function askReview(msg) {
  if (!reviewer) {
    reviewer = startEngine();
    reviewer.onmessage = e => { const done = reviewAsks.get(e.data.id); reviewAsks.delete(e.data.id); if (done) done(e.data); };
    // a worker that fails answers every question still open with an error, so nothing waits on it for ever
    reviewer.onerror = () => {
      const open = [...reviewAsks.values()];
      reviewAsks.clear();
      reviewer.terminate();
      reviewer = null;
      open.forEach(done => done({ error: "the review's worker failed" }));
    };
  }
  return new Promise(done => { const id = `r${++reviewN}`; reviewAsks.set(id, done); reviewer.postMessage({ ...msg, id }); });
}
// the game's own engine, idle on the reader's turn: a hint's purpose is confirmed there
const askEngine = q => new Promise(done => askAside(q, done));
const openings = () => (DATA ? DATA.openings : []);
const keyOf = (g, ply) => g.moves.slice(0, ply + 1).map(iccs).join(" ") + "@" + review.DEPTH;
const upTo = (g, ply) => ({ positions: g.positions.slice(0, ply + 2), moves: g.moves.slice(0, ply + 1) });
const reviewOf = ply => (ply < game.moves.length ? reviewed.get(keyOf(game, ply)) || null : null);
const firstOf = side => (side === "red" ? 0 : 1);
const notable = r => r.verdict === "inaccuracy" || r.verdict === "mistake" || r.verdict === "blunder";
const symbolsOn = () => advOn() || !!over();
// what the review's sentences need from the page (review.js C): HTML, every word escaped and each move tappable
// (tappable false in the list's sheet, where a tap would close the row it sits in); plainC: text, for the live region
const sayer = (tappable = true) => ({ t: s => esc(t(s)), fill, en: EN, hans: HANS, yue: YUE, name: p => esc(name(p)), where: (x, y) => esc(where(x, y)),
  written: (pos, m) => (tappable ? ntm(pos, m) : nt(words() ? notation(pos, m, W) : iccs(m))) });
const plainC = () => ({ t, fill, en: EN, hans: HANS, yue: YUE, name, where, written: (pos, m) => (words() ? notation(pos, m, W) : iccs(m)) });

// every one of the side's moves in g, reviewed in order (review.js reviewGame, through its promise cache, so none is
// searched twice); each lands as it comes. each(n): after the nth.
async function reviewAll(g, side, each = null) {
  const out = [], n = gameN;
  for (let ply = firstOf(side); ply < g.moves.length; ply += 2) {
    const k = keyOf(g, ply);
    let r = reviewed.get(k);
    if (!r) {
      const rs = await review.reviewGame(upTo(g, ply), side, askReview, { openings: openings(), cache: reviewCache });
      r = rs[rs.length - 1];
      reviewed.set(k, r);
      if (n === gameN) landed(r, k);
    }
    out.push(r);
    if (each) each(out.length);
  }
  return out;
}
// with the advisor on, the reader's moves are reviewed as the game goes
function reviewOn() {
  if (started && advOn()) reviewAll(game, you).catch(() => { /* tried again after the next move */ });
}
// A review that has come in: its symbol in the list, and for the reader's last move (an inaccuracy or worse) the
// verdict in the context row and the computer's choice for Take back. Taken back before it came: the arrow now.
function landed(r, k) {
  if (r.ply < game.moves.length && keyOf(game, r.ply) === k) {
    stamp(r.ply);
    const n = game.moves.length - r.ply;
    if (!advOn() || over() || n > 2 || !notable(r)) return;
    if (r.best) better = { ply: r.ply, m: r.best.move };
    verdict = { key: k, r };
    renderCtx();
    announce(verdictLine());
    if (yourTurn() && !advisor.open() && !view) advise();
    return;
  }
  const before = k.split("@")[0].split(" ").slice(0, -1).join(" ");
  if (game.moves.length === r.ply && game.moves.map(iccs).join(" ") === before && yourTurn() && advOn() && notable(r) && r.best && !shown && !view) {
    shown = { m: r.best.move, why: "better" };
    selected = { x: r.best.move.from.x, y: r.best.move.from.y };
    draw();
    say(t("Taken back. The arrow shows the better move."));
  }
}
// the verdict the context row shows now: the reader's last move, still in the game, the advisor on
function verdictNow() {
  if (!verdict || !advOn() || over()) return null;
  const r = verdict.r, n = game.moves.length - r.ply;
  return n >= 1 && n <= 2 && keyOf(game, r.ply) === verdict.key ? r : null;
}
// the verdict as the live region says it, with the computer's honesty about how far it looked
function verdictLine() {
  const r = verdictNow();
  if (!r) return "";
  const C = plainC();
  return `${review.verdictWord(r.verdict, C)} ${r.best ? review.better({ ...r, punish: null, best: { ...r.best, purpose: null } }, game, C) : ""}`.trim();
}
// a move's verdict symbol in the list (only the reader's, with the advisor on or once the game is over)
function stamp(ply) {
  const el = movesEl.querySelector(`.vs[data-ply="${ply}"]`), r = reviewOf(ply);
  if (!el) return;
  el.innerHTML = r && symbolsOn() && r.symbol ? `<span aria-hidden="true">${esc(r.symbol)}</span><span class="sr">${esc(review.verdictWord(r.verdict, plainC()))}</span>` : "";
}
function stampAll() { movesEl.querySelectorAll(".vs[data-ply]").forEach(e => stamp(+e.dataset.ply)); }

// --- the game reviewed, at its end: the counts, then each of the reader's moves on the board with its comment ---------
// at: the review's move to open at (a mark of the strip, a flagged move's number), else the first
async function reviewTheGame(at = null) {
  const g = game, side = you, n = gameN;
  if (reviewing && reviewing.g === g) { reviewStep(at != null ? at : reviewing.i); return; }
  const all = Math.ceil((g.moves.length - firstOf(side)) / 2);
  if (!all) return;
  const tell = k => { reviewProg = fill(t("Reviewing your moves: {n} of {all}…"), { n: k, all }); if (n === gameN) { renderCtx(); renderEnding(); } };
  tell(0);
  let rs = null;
  try { rs = await reviewAll(g, side, tell); } catch (e) { rs = null; }
  if (n !== gameN || game !== g) return;
  reviewProg = rs ? "" : t("The review couldn't be finished. Try again.");
  stampAll();
  renderCtx();
  renderEnding();
  if (!rs) return;
  reviewing = { g, rs, sum: review.summaryCounts(review.summary(rs), sayer()), i: 0 };  // the counts where they show; the sentence is said
  announce(review.summaryLine(review.summary(rs), plainC()));
  reviewStep(at != null ? Math.min(at, rs.length - 1) : 0);
}
const reviewAt = i => reviewTheGame(i);
function reviewStep(i) {
  const v = reviewing, r = v.rs[i];
  v.i = i;
  const l = { replay: true, review: true, positions: v.g.positions, moves: v.g.moves, step: r.ply + 1 };
  if (line && line.review && view && view.kind === "review") { line = l; lineStep(); } else openLine(l);
  reading(r.ply);
}
function reviewText() {
  const v = reviewing, r = v.rs[v.i], C = sayer(), pos = v.g.positions[r.ply], f = document.activeElement;
  const refocus = f && lineHead.contains(f) && f.dataset.rv != null ? f.className.split(" ")[0] : null;
  // On a phone the counts and the move stay at the top of the view, Previous / Next / Back at its foot, the comment
  // between. Beside a wide board the review takes the whole column (play.css): the strip of every move at its head, a
  // tap on one its review; the flagged moves under it; the move under review at its foot with its readings and its
  // comment, over the steps (Alex, 2026-12-03: "another mode of that side panel… takes proper advantage of the size")
  const all = v.rs.length, text = words() ? notation(pos, r.move, W) : iccs(r.move);
  const flagged = v.rs.map((q, i) => (notable(q) ? `<li><button type="button" class="rv-mo${i === v.i ? " rv-on" : ""}" data-rv="${i}"${i === v.i ? ' aria-current="step"' : ""}>` +
    `<span class="rv-mn">${review.moveNumber(q.ply)}</span>${gsIco(review.SHAPES[q.verdict])}` +
    `<span class="rv-mt" lang="${ZH_LANG}">${esc(words() ? notation(v.g.positions[q.ply], q.move, W) : iccs(q.move))}</span>` +
    `<span class="rv-ms" aria-hidden="true">${esc(q.symbol)}</span><span class="rv-mw">${esc(VERDICT_WORD[q.verdict])}</span></button></li>` : "")).join("");
  lineHead.innerHTML = `<p class="rv-sum">${v.sum}</p><p class="rv-move"><b>${esc(yourMove(v.i, all))}</b>${SP}` +
    `${ntm(pos, r.move, r.ply)}${r.symbol ? ` <b class="rv-sym">${esc(r.symbol)}</b>` : ""}</p>` +
    `<div class="rv-nav">${scorecard(v.rs, v.i)}${countsOf(v.rs, false)}</div>` + (flagged ? `<ol class="rv-moments">${flagged}</ol>` : "");
  lineHead.hidden = false;
  let big = "";
  if (words()) {
    const rd = readings(notationParts(pos, r.move, W), DATA), id = ++movesN;
    MOVES.set(id, { pos, m: r.move, ply: r.ply });
    big = `<div class="rv-now"><p class="rv-kick">${esc(yourMove(v.i, all))}</p><div class="rv-big">` +
      `<button type="button" class="nt desk-move" lang="${ZH_LANG}" data-mv="${id}" aria-label="${esc(text)}">${stackOf(text, rd.map(c => c.py), rd.map(c => c.jp))}</button>` +
      (r.symbol ? `<b class="rv-sym" aria-hidden="true">${esc(r.symbol)}</b>` : "") + `</div></div>`;
  }
  lineText.innerHTML = big + `<p class="rv-comment">${review.comment(r, v.g, C)}</p>` +
    (r.punish || (r.best && notable(r)) ? `<div class="rv-btns">` +
      (r.punish ? `<button type="button" class="btn ghost small rv-punish">${esc(t("See the line"))}</button>` : "") +
      (r.best && notable(r) ? `<button type="button" class="btn ghost small rv-better">${esc(t("See the better move"))}</button>` : "") + `</div>` : "");
  const back = { label: t("Back to the review"), go: () => reviewStep(v.i) };
  const b1 = lineText.querySelector(".rv-punish"), b2 = lineText.querySelector(".rv-better");
  if (b1) b1.addEventListener("click", () => punishLine(r, v.g, back));
  if (b2) b2.addEventListener("click", () => betterLine(r, v.g, back));
  linePrev.disabled = v.i <= 0;
  lineNext.disabled = v.i >= v.rs.length - 1;
  trayView.scrollTop = 0;
  // the move under review in view in the strip and the flagged moves, and the focus kept on the strip where it was
  for (const sel of [".gs-card .gs-cur", ".rv-moments .rv-on"]) {
    const c = lineHead.querySelector(sel), box = c && c.closest(".gs-card, .rv-moments");
    if (c && box.scrollHeight > box.clientHeight) box.scrollTop = c.offsetTop - box.offsetTop - (box.clientHeight - c.offsetHeight) / 2;
  }
  if (refocus) { const b = lineHead.querySelector(`.${refocus}[data-rv="${v.i}"]`); if (b) b.focus({ preventScroll: true }); }
  draw();
}
// a move of the strip or of the flagged moves: its review
lineHead.addEventListener("click", e => { const b = e.target.closest("[data-rv]"); if (b && reviewing) reviewStep(+b.dataset.rv); });

// --- the HUD: the tray's two rows -----------------------------------------------------------------------------------
// The turn row: whose move, as a disc in that side's color (a spinner while the computer thinks; the result at the
// end), and the last move as a chip that reads it out. The context row: one thing at a time, at most two short lines,
// worked out from the game's state each time (ctxState()), so check, the verdict and the result come back once a piece
// is put down or a note closed. The board does the pointing: what names squares, and every long sentence, goes to the
// live region instead.
const hudTurn = $("hud-turn"), hudCtx = $("hud-ctx");
let ctxNote = null;  // the advisor's note in the context row: {el, onClose}
let flash = null;    // a passing word (HTML): taken back, the computer couldn't answer, a cue; gone at the next change
const CHEV = '<svg class="chev" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.5 4.5L13 10l-5.5 5.5"/></svg>';
const PLAY_ICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 4l10 6-10 6z" fill="currentColor"/></svg>';
function render() { renderTurn(); renderCtx(); renderEnding(); }
function renderTurn() {
  if (!started) { hudTurn.innerHTML = ""; return; }
  const end = over(), side = toMove(game), n = game.moves.length, busy = !end && (pending || side !== you);
  // a short phone has the turn row beside 2D / 3D and the menu: there, the shorter words where they differ
  const [text, brief] = end ? (end.winner === you ? [t("You win")] : end.winner ? [t("The computer wins"), t("Computer wins")] : [t("A draw")])
    : pending && pending.kind === "hint" ? [t("Looking for a good move…"), t("Thinking…")] : busy ? [t("Computer thinking…"), t("Thinking…")] : [t("Your move")];
  const mark = busy ? '<span class="spin" aria-hidden="true"></span>' : `<span class="disc ${end ? end.winner || "none" : side}" aria-hidden="true"></span>`;
  let chip = "";
  if (n) {
    const pos = game.positions[n - 1], m = game.moves[n - 1], w = words() ? notation(pos, m, W) : iccs(m), id = ++movesN;
    MOVES.set(id, { pos, m, ply: n - 1 });
    chip = `<button type="button" class="nt chip" lang="${ZH_LANG}" data-mv="${id}" aria-label="${esc(fill(t("Last move: {move}. Read it out."), { move: w }))}">${esc(w)}${CHEV}</button>`;
  }
  const words_ = brief && brief !== text ? `<span class="tl">${esc(text)}</span><span class="ts">${esc(brief)}</span>` : esc(text);
  hudTurn.innerHTML = `<span class="turn-who">${mark}<span class="turn-text">${words_}</span></span>${chip}`;
}
function ctxState() {
  if (!started) return null;
  if (ctxNote) return { kind: "note" };
  if (hintUp()) return { kind: "hint" };
  if (flash) return { kind: "flash" };
  const pos = current(game), p = selected && pieceAt(pos, selected.x, selected.y);
  if (p) return { kind: "piece", p };
  const end = over();
  if (end) return endShut === game ? { kind: "result", end } : null;  // (while the ending's card is up, it says it)
  if (inCheck(pos, toMove(game))) return { kind: "check", side: toMove(game) };
  const r = verdictNow();
  return r ? { kind: "verdict", r } : null;
}
function renderCtx() {
  const a = document.activeElement, k = a && hudCtx.contains(a) ? a.dataset.k : null, st = ctxState();
  hudCtx.dataset.state = st ? st.kind : "";
  if (WIDE.matches) { renderDesk(st, k); return; }
  delete hudCtx.dataset.key;
  if (st && st.kind === "note") { if (hudCtx.firstChild !== ctxNote.el || hudCtx.childNodes.length !== 1) hudCtx.replaceChildren(ctxNote.el); }
  else hudCtx.innerHTML = st ? CTX[st.kind](st) : "";
  if (k) { const b = hudCtx.querySelector(`[data-k="${k}"]`); if (b) b.focus({ preventScroll: true }); }
}
const CLOSE_X = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg>';
const VERDICT_WORD = { inaccuracy: t("Inaccuracy"), mistake: t("Mistake"), blunder: t("Blunder") };
const CTX = {
  flash: () => `<p class="ctx-text ctx-flash">${flash}</p>`,
  // [top] Black chariot · 12 moves / attacks your [top] horse
  piece: ({ p }) => {
    const pos = current(game), l = look(pos, p.x, p.y), n = l.moves.length, mine = p.side === you;
    // the piece's name is a button to its card (the one a hold opens; its character there opens the character card,
    // js/charcard.js), with a quiet ⓘ; its top beside it opens the same (play.css .ctx-pc). The row stays under the card
    let head = `<button type="button" class="ctx-pc" data-k="card" lang="${EN ? "en" : ZH_LANG}" aria-haspopup="dialog" data-side="${p.side}" data-kind="${p.kind}">` +
      `<b>${esc(cap(name(p)))}</b>${INFO_ICON}</button> · ${esc(n === 0 ? t("no moves") : n === 1 ? t("1 move") : fill(t("{n} moves"), { n }))}`;
    if (mine && yourTurn()) {
      const x = analyse(pos, p.x, p.y).blocked.filter(b => b.why === "check" || b.why === "face").length;
      if (x) head += ` · ${esc(fill(t("{n} not allowed"), { n: x }))}`;
    }
    let sub = "";
    if (!mine && l.threats.length) {
      const few = l.threats.length <= 2;  // three or more: their tops alone (their names stay for the screen reader)
      const items = l.threats.map(q => `<span class="tgt">${icon(q, "", "ctx-mini")}` +
        `<span${few ? "" : ' class="sr"'}>${esc(plain(q))}</span></span>`);
      sub = fill(esc(t("attacks your {pieces}")), { pieces: list(items) });
    }
    return `${icon(p, "", "ctx-top")}<div class="ctx-body"><p class="ctx-text">${head}</p>` +
      (sub ? `<p class="ctx-sub">${sub}</p>` : "") + "</div>";
  },
  // [▶ Play it] 傌二進三 · Why ▸ / what it's for, in a line
  hint: () => {
    const m = shown.m, why = advOn() && shown.purpose ? review.why(shown.purpose, sayer(false), 1) : "";
    return `<div class="ctx-body"><p class="ctx-text ctx-hint"><button type="button" class="btn dark small play-hint" data-k="play">${PLAY_ICON}${esc(t("Play it"))}</button>` +
      `${ntm(current(game), m)}${advOn() ? `<button type="button" class="ctx-more" data-k="hintwhy">${esc(t("Why"))}${CHEV}</button>` : ""}</p>` +
      `<p class="ctx-sub"><span class="ctx-why">${why || esc(t("Tap the marked point to play it."))}</span></p></div>` +
      `<button type="button" class="adv-x" data-k="close" aria-label="${esc(t("Close the hint"))}">${CLOSE_X}</button>`;
  },
  // 將軍 (with its readings) / Answer the check · How ▸
  check: ({ side }) => {
    const mine = side === you;
    return `<span class="term ctx-badge" data-term="check" tabindex="0"><span class="sr">將軍</span>${checkMark()}</span>` +
      `<div class="ctx-body"><p class="ctx-text"><b>${esc(mine ? t("Answer the check") : t("Check on the computer's general"))}</b></p>` +
      (mine && advOn() ? `<p class="ctx-sub"><button type="button" class="ctx-more" data-k="checkwhy">${esc(t("How"))}${CHEV}</button></p>` : "") + "</div>";
  },
  // [?!] Inaccuracy · better 相七進五 ▸, the whole row a button to the move's read-out
  verdict: ({ r }) => {
    const pre = game.positions[r.ply], b = r.best ? `<span class="nt" lang="${ZH_LANG}">${esc(words() ? notation(pre, r.best.move, W) : iccs(r.best.move))}</span>` : "";
    return `<button type="button" class="ctx-verdict" data-k="verdict"><span class="sym">${esc(r.symbol)}</span>` +
      `<span class="ctx-text"><b>${esc(VERDICT_WORD[r.verdict])}</b>${b ? ` · ${fill(esc(t("better {move}")), { move: b })}` : ""}</span>${CHEV}</button>`;
  },
  // 將死 (with its readings) / Review the game ▸
  result: ({ end }) => {
    const r = resultTerm(end);
    return `<span class="term ctx-badge" data-term="${r.term}" tabindex="0"><span class="sr">${esc(r.chars)}</span>${r.mark}</span>` +
      `<div class="ctx-body"><p class="ctx-text ctx-end"><button type="button" class="btn dark small" data-k="again" id="ctx-again">${AGAIN_ICON}${esc(t("Play again"))}</button>` +
      `<button type="button" class="btn line small" data-k="review" id="review-game">${esc(t("Review the game"))}</button></p>` +
      (reviewProg ? `<p class="ctx-sub">${esc(reviewProg)}</p>` : "") + "</div>";
  },
};
hudCtx.addEventListener("click", e => {
  // the piece's top opens its character card, as its name does (one button for the keyboard: the name)
  if (e.target.closest(".ctx-top")) { const n = hudCtx.querySelector("button.ctx-pc"); if (n) n.click(); return; }
  if (e.target.closest("button.ctx-pc")) { const p = selected && pieceAt(current(game), selected.x, selected.y); if (p) openCard(p); return; }
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.rv != null) { reviewAt(+b.dataset.rv); return; }  // a move of the result's strip: the review there
  const k = b.dataset.k;
  if (k === "play") playHint(e.detail === 0);
  else if (k === "line") { if (hintUp()) showLine(shown.m, b); }
  else if (k === "hintwhy") hintFull();
  else if (k === "close") closeOne();
  else if (k === "review") reviewTheGame();
  else if (k === "again") playAgain();
  else if (k === "verdict") { const r = verdictNow(); if (r) readout({ pos: game.positions[r.ply], m: r.move, ply: r.ply }); }
  else if (k === "checkwhy") {
    const w = advisor.warnings(current(game), game.moves[game.moves.length - 1] || null).find(q => q.kind === "check");
    if (w) advisor.full(w);
  }
});
let noteN = 0;
function noteOpen(el, onClose, whole = null) {
  if (ctxNote) noteClose();
  ctxNote = { el, onClose, whole, id: ++noteN };
  renderCtx();
}
function noteClose() {
  const n = ctxNote;
  if (!n) return;
  ctxNote = null;
  if (n.onClose) n.onClose();
  renderCtx();
}

// --- the desk beside a wide board (play.css): under the score sheet, the one thing the context row says in a line on a
// phone, said whole (play-state.js deskState()): the advisor's whole note, the hint with its move's readings, Play it and
// the line, a piece looked at, check and its way out, the verdict as the move read out with its comment, the result
// with the game as a strip; with nothing to say, the last move read out. The tray's views lie in it, over this, one at a
// time. It's drawn again only when what it says changes (a key, as the ending's card), so a focus or an open character
// card on it holds.
const desk = html => { const d = document.createElement("div"); d.className = "desk-home"; d.innerHTML = html; return d; };
const toGame = { label: t("Back to the game"), go: () => {} };  // a line opened from the desk comes back to the game
function lastRead() {
  const n = game.moves.length;
  if (!words()) return desk("");  // (the record's words not in yet)
  return readoutEl({ pos: game.positions[n - 1], m: game.moves[n - 1], ply: n - 1 }, { closable: false, back: toGame }).el;
}
const DESK = {
  pre: () => desk(`<p class="desk-lede">${esc($("lede").textContent)}</p>`),
  start: () => desk(`<p class="desk-lede">${esc($("lede").textContent)}</p>`),
  rest: () => lastRead(),
  flash: () => desk(`<p class="desk-flash">${flash}</p>`),
  note: () => {
    advisor.expand();  // the board marks what its reasons name, as when its Why is opened
    if (!ctxNote.whole) return ctxNote.el;
    if (!ctxNote.wholeEl) ctxNote.wholeEl = ctxNote.whole();
    return ctxNote.wholeEl;
  },
  // Hint, the move with its readings (a tap reads it out), what it's for, Play it and Show the line, the hint's ×
  hint: () => {
    if (!words()) return desk("");
    const m = shown.m, pos = current(game), text = notation(pos, m, W), r = readings(notationParts(pos, m, W), DATA), id = ++movesN;
    MOVES.set(id, { pos, m, ply: null });
    const why = advOn() && shown.purpose ? review.why(shown.purpose, sayer(), 3) : esc(t("Tap the marked point to play it."));
    return desk(`<div class="desk-hint"><div class="desk-top"><p class="desk-kick">${esc(hintBtn.querySelector(".t").textContent)}</p>` +
      `<button type="button" class="adv-x" data-k="close" aria-label="${esc(t("Close the hint"))}">${CLOSE_X}</button></div>` +
      `<button type="button" class="nt desk-move" lang="${ZH_LANG}" data-mv="${id}" aria-label="${esc(text)}">${stackOf(text, r.map(c => c.py), r.map(c => c.jp))}</button>` +
      `<p class="hintwhy">${why}</p><div class="hintbtns"><button type="button" class="btn solid small" data-k="play">${PLAY_ICON}${esc(t("Play it"))}</button>` +
      (advOn() ? `<button type="button" class="btn ghost small" data-k="line">${esc(t("Show the line"))}</button>` : "") + `</div></div>`);
  },
  piece: st => desk(`<div class="desk-piece">${CTX.piece(st)}</div><p class="desk-hold">${esc($("play-key").querySelector(".kf-hold").textContent)}</p>`),
  // 將軍, what to do, and (the reader's general, with the advisor on) the advisor's whole How
  check: ({ side }) => {
    const mine = side === you, el = desk(`<div class="desk-check"><span class="term ctx-badge" data-term="check" tabindex="0"><span class="sr">將軍</span>${checkMark()}</span>` +
      `<p class="desk-h">${esc(mine ? t("Answer the check") : t("Check on the computer's general"))}</p></div>`);
    const w = mine && advOn() && advisor.warnings(current(game), game.moves[game.moves.length - 1] || null).find(q => q.kind === "check");
    if (w) el.appendChild(advisor.wholeEl(w));
    return el;
  },
  verdict: ({ r }) => !words() ? desk("") : readoutEl({ pos: game.positions[r.ply], m: r.move, ply: r.ply }, { closable: false, back: toGame }).el,
  // the result, Play again and Review the game, and the game as a strip, each move a way into its review
  result: st => {
    const rs = endReviews(), el = desk(CTX.result(st));
    el.classList.add("desk-result");
    if (rs) el.insertAdjacentHTML("beforeend", scorecard(rs) + countsOf(rs, false));
    return el;
  },
};
function deskKey(d, st) {
  const n = game.moves.length, rs = endReviews();
  switch (d) {
    case "rest": { const r = reviewOf(n - 1); return `rest|${n}|${r ? r.verdict : ""}|${symbolsOn()}`; }
    case "note": return `note|${ctxNote.id}`;
    case "hint": return `hint|${iccs(shown.m)}|${shown.purpose ? 1 : 0}|${advOn()}`;
    case "flash": return `flash|${flash}`;
    case "piece": return `piece|${st.p.x},${st.p.y}|${n}|${yourTurn()}`;
    case "check": return `check|${n}|${st.side}|${advOn()}`;
    case "verdict": return `verdict|${verdict.key}|${symbolsOn()}`;
    case "result": return `result|${n}|${reviewProg}|${rs ? rs.length : 0}`;
    default: return d;
  }
}
function renderDesk(st, k) {
  const d = deskState({ top: view && view.kind, ctx: st && st.kind, started, moves: game.moves.length });
  stageEl.dataset.desk = d;
  const home = d === "view" || d === "review" ? deskState({ ctx: st && st.kind, started, moves: game.moves.length }) : d;
  const key = deskKey(home, st);
  if (hudCtx.dataset.key === key && hudCtx.firstChild) return;
  const had = hudCtx.contains(document.activeElement);
  hudCtx.dataset.key = key;
  hudCtx.replaceChildren(DESK[home](st));
  // the focus held in the desk stays there as it says something else: on the same control, else its first (a close
  // leaves it to what closed: closeOne() sends it to Hint, or the next control still there)
  if (had && k !== "close" && !hudCtx.contains(document.activeElement)) {
    const b = (k && hudCtx.querySelector(`[data-k="${k}"]`)) || hudCtx.querySelector("button");
    if (b && !trayHome.hasAttribute("aria-hidden")) b.focus({ preventScroll: true }); else if (!view) focusPoint();
  }
}

// --- the end of a game: the head's slab again, the result as its mark ------------------------------------------------
// Who won (the heading), how (one line), how the reader played (the review's counts, once it has them: at once with the
// advisor on, whose review ran as the game went), Play again (the same side and level, at once) and Review the game;
// Take back stays, quietly. It stands where the context row and the buttons were, so nothing lies over the board, and
// steps aside while a view (the review, a move read out) is on show.
const endEl = $("ending");
let summed = null;  // the reviews of a finished game's moves, for its counts and its strip: {g, rs}
const REVIEW_ICON = '<svg class="rv-ico" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5"/><path d="M12.6 12.6L17 17"/></svg>';
const MOVES_ICON = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M7 5h10M7 10h10M7 15h10M3 5h.5M3 10h.5M3 15h.5"/></svg>';
const BACK_ICON = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 5L3 10l5 5"/><path d="M3.5 10H12a5 5 0 0 1 0 10h-1"/></svg>';
const AGAIN_ICON = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 8.5A6 6 0 1 1 5 13.5"/><path d="M4 4v4.5h4.5"/></svg>';
function howLine(end) {
  const won = end.winner === you;
  return {
    checkmate: won ? t("The computer's general is in check with no way out.") : t("Your general is in check with no way out."),
    stalemate: won ? t("The computer has no legal move, and in xiangqi that loses.") : t("You have no legal move, and in xiangqi that loses."),
    perpetual: won ? t("The computer checked on every move round the same positions, which is forbidden.")
      : t("You checked on every move round the same positions, which is forbidden."),
    repetition: t("The same position has come round three times."),
    material: t("Neither side has a piece left that can cross the river, so neither can checkmate."),
  }[end.why];
}
let endShut = null;  // the game whose ending card the reader closed (the context row keeps its result)
function renderEnding() {
  const end = started && over();
  $("game").classList.toggle("ended", !!end);
  if (!end || view || endShut === game) { endEl.hidden = true; return; }
  const rs = endReviews();
  const key = [game.moves.length, end.why, end.winner, reviewProg, rs ? rs.length : 0].join("|");
  if (endEl.dataset.key === key && !endEl.hidden) return;
  const a = document.activeElement, had = a && endEl.contains(a) ? a.id : null;
  endEl.dataset.key = key;
  const r = resultTerm(end), head = end.winner ? (end.winner === you ? t("You win.") : t("The computer wins.")) : t("A draw.");
  // (no rubbing: the card is all words and buttons, and a rubbing lies under none of them)
  endEl.innerHTML = `<button type="button" class="adv-x end-x" id="end-x" aria-label="${esc(t("Close"))}">${CLOSE_X}</button>` +
    // (the mark is the result's word with its readings, not a term card: a card opened by a resting mouse would lie
    // over Play again)
    `<div class="end-mark"><span class="sr">${esc(r.chars)}</span>${r.mark}</div>` +
    `<div class="end-words"><h2 class="end-h">${esc(head)}</h2><p class="end-how">${esc(howLine(end))}</p>` +
    (!rs && reviewProg ? `<p class="end-sum">${esc(reviewProg)}</p>` : "") + `</div>` +
    // how the reader played, as a strip of every move and its counts, the flagged moves a tap from their review (on a
    // phone held on its side or a short one, as the counts were, the card leaves it to Review)
    (rs ? `<div class="end-sum end-strip">${ribbon(rs)}${countsOf(rs, true)}</div>` : "") +
    `<div class="end-btns"><button type="button" class="btn solid" id="play-again">${AGAIN_ICON}<span>${esc(t("Play again"))}</span></button>` +
    `<button type="button" class="btn ghost" id="end-review" aria-label="${esc(t("Review the game"))}">${REVIEW_ICON}<span class="rv-t" aria-hidden="true">${esc(t("Review"))}</span></button>` +
    `<button type="button" class="btn ghost end-ico" id="end-moves" aria-controls="record" aria-expanded="false" aria-label="${esc(t("Moves"))}" title="${esc(t("Moves"))}">${MOVES_ICON}</button>` +
    `<button type="button" class="btn ghost end-ico" id="end-back" aria-label="${esc(t("Take back"))}" title="${esc(t("Take back"))}"${game.moves.length > floor() ? "" : " disabled"}>${BACK_ICON}</button></div>`;
  endEl.hidden = false;
  if (had && $(had)) $(had).focus({ preventScroll: true });
}
endEl.addEventListener("click", e => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.rv != null) reviewAt(+b.dataset.rv);
  else if (b.id === "play-again") playAgain();
  else if (b.id === "end-x") endClose();
  else if (b.id === "end-review") reviewTheGame();
  else if (b.id === "end-back") { back(); focusTo("hint"); }
  else if (b.id === "end-moves") { listOpener = b.id; openList(); }
});
function endClose() { endShut = game; renderEnding(); renderCtx(); focusTo("end"); }
document.addEventListener("keydown", e => {
  if (e.key !== "Escape" || e.defaultPrevented || endEl.hidden || view || !menuEl.hidden || recordEl.classList.contains("open") || !setupPop.hidden) return;
  const tc = document.getElementById("termcard");
  if (tc && !tc.hidden) return;
  endClose();
});
// the reviews of the finished game's moves (with the advisor on, as the game went; else once Review the game has run)
const endReviews = () => (summed && summed.g === game ? summed.rs : reviewing && reviewing.g === game ? reviewing.rs : null);
// The game as a strip (review.js strip(), counts()): each mark's shape is its verdict, never its hue. A mark as drawn:
const GS = {
  dot: '<circle cx="10" cy="10" r="3.2" class="gs-soft"/>',
  disc: '<circle cx="10" cy="10" r="6" class="gs-fill"/>',
  dash: '<path d="M5.5 10h9" class="gs-dash"/>',
  ring: '<circle cx="10" cy="10" r="5.4" class="gs-edge"/>',
  half: '<circle cx="10" cy="10" r="5.4" class="gs-edge"/><path d="M10 4.6a5.4 5.4 0 0 0 0 10.8z" class="gs-fill"/>',
  diamond: '<path d="M10 2.6l7.4 7.4-7.4 7.4-7.4-7.4z" class="gs-fill"/>',
};
const gsIco = shape => `<svg class="gs-ico gs-${shape}" viewBox="0 0 20 20" aria-hidden="true" focusable="false">${GS[shape]}</svg>`;
const yourMove = (i, all) => fill(t("Your move {n} of {all}"), { n: i + 1, all });
// the ribbon (the ending's card): every move in a line or two, a picture of the game (the counts say it in words): 20
// to a line, and past 40 moves two lines of up to 30, smaller, so a long game keeps the card whole on a phone
function ribbon(rs) {
  const st = review.strip(rs), per = st.length > 40 ? Math.ceil(st.length / Math.ceil(st.length / 30)) : Math.ceil(st.length / Math.ceil(st.length / 20));
  let h = '<div class="gs-ribbon" aria-hidden="true">';
  for (let i = 0; i < st.length; i += per) h += `<span class="gs-rrow">${st.slice(i, i + per).map(m => gsIco(m.shape)).join("")}</span>`;
  return h + "</div>";
}
// the counts, each beside the shapes it counts; numbers: the flagged moves after their count, each a button to its
// review, the quiet counts (best or good, inaccuracies, no choice) flowing first and each flagged count a line of its own
function countsOf(rs, numbers) {
  const C = sayer(), all = rs.length, cs = review.counts(review.summary(rs));
  const order = numbers ? [...cs.filter(c => !c.plies.length), ...cs.filter(c => c.plies.length)] : cs;
  return `<ul class="gs-counts${numbers ? " gs-with-n" : ""}">` + order.map(c => {
    const w = review.countWords(c, C).replace(String(c.n), `<b>${c.n}</b>`);
    const ns = numbers && c.plies.length ? `<span class="gs-nums">${c.plies.map(ply => { const i = rs.findIndex(r => r.ply === ply);
      return `<button type="button" class="gs-num" data-rv="${i}" aria-label="${esc(yourMove(i, all))}">${review.moveNumber(ply)}</button>`; }).join("")}</span>` : "";
    return `<li class="gs-${c.kind}${ns ? " gs-flag" : ""}"><span class="gs-shapes">${c.shapes.map(gsIco).join("")}</span><span class="gs-w">${w}</span>${ns}</li>`;
  }).join("") + "</ul>";
}
// the scorecard (the desk's result, the review's head): rows of ten, each move a button to its review, the list's
// symbol under a flagged one; cur: the move under review, ringed
function scorecard(rs, cur = -1) {
  const st = review.strip(rs), all = st.length, C = plainC();
  let h = `<div class="gs-card" role="group" aria-label="${esc(t("Moves"))}">`;
  for (let i = 0; i < all; i += 10) {
    h += `<div class="gs-row"><span class="gs-rn" aria-hidden="true">${st[i].n}</span>`;
    for (let j = i; j < Math.min(i + 10, all); j++) {
      const m = st[j], flag = m.verdict !== "best" && m.symbol;
      h += `<button type="button" class="gs-mark${j === cur ? " gs-cur" : ""}" data-rv="${j}"${j === cur ? ' aria-current="step"' : ""} ` +
        `aria-label="${esc(`${yourMove(j, all)}. ${review.verdictWord(m.verdict, C)}`)}">${gsIco(m.shape)}<span class="gs-sym" aria-hidden="true">${flag ? esc(m.symbol) : ""}</span></button>`;
    }
    h += "</div>";
  }
  return h + "</div>";
}
// with the advisor on, the reader's moves were reviewed as the game went: their counts come to the ending at once
function summarise() {
  const g = game;
  if (!advOn()) return;
  reviewAll(g, you).then(rs => {
    if (game !== g || !rs.length) return;
    summed = { g, rs };
    renderEnding();
  }).catch(() => { /* Review the game tries again */ });
}

// --- 2D or 3D ----------------------------------------------------------------------------------------------------------
const STYLE = "xq-play-style", FADE = 260, FLY = 560, PLAIN = 200;  // ms: the crossfade, the camera's move, both for reduced motion
const styleBtns = [...document.querySelectorAll("[data-style]")], styleNote = $("style-note");
let style = "2d", view3d = null, loading3d = null, moving = false;
function remember(v) { try { localStorage.setItem(STYLE, v); } catch (e) { /* private mode: not kept */ } }
function pressed(v) { styleBtns.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.style === v))); }

// one opacity animation, eased, resolved at its end
const fadeTo = (el, to, ms) => new Promise(done => {
  const from = +getComputedStyle(el).opacity, t0 = performance.now();
  const step = now => {
    const k = Math.min(1, (now - t0) / ms);
    el.style.opacity = String(from + (to - from) * (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2));
    if (k < 1) requestAnimationFrame(step); else done();
  };
  if (ms <= 0) { el.style.opacity = String(to); done(); } else requestAnimationFrame(step);
});

// the 3D board's files arrive while the 2D board stays in play, with how far along they are on it
function load3d() {
  if (!loading3d) {
    const note = field.querySelector(".load3d");
    note.hidden = false;
    note.textContent = t("Loading the 3D board…");
    const box = field.querySelector(".play3d");
    loading3d = import("./play3d.js?v=83d05e6b63").then(m => m.start(box, {
      root: ROOT, reduced: REDUCE.matches, onFrame: numbers,
      onTap: (x, y) => { if (hold.swallowed()) return; if (x == null) offPoint(); else choose(x, y, false); },
      onPress: (x, y, e) => { if (x != null) hold.down(x, y, e); },
      onPressMove: e => hold.move(e),
      onPressEnd: up => (up ? hold.up() : hold.cancel()),
      onProgress: f => { note.textContent = fill(t("Loading the 3D board: {p}%"), { p: Math.round(f * 100) }); },
    })).then(v => {
      view3d = v; v.draw(marks()); note.hidden = true;
      kept3d();  // its files handed to the worker, for a board this page loaded before the worker was there
      return v;
    }, e => { note.hidden = true; loading3d = null; throw e; });
  }
  return loading3d;
}

async function to3d() {
  let v;
  try { v = await load3d(); } catch (e) {
    const noGL = e && e.message === "webgl";
    styleNote.textContent = noGL ? t("This browser can't draw the 3D board, so it stays 2D.") : t("The 3D board didn't load, so it stays 2D.");
    styleNote.hidden = false;
    style = "2d";
    pressed("2d");
    if (navigator.onLine !== false) remember("2d");  // (offline, its files not kept yet: 3D again once the line is back)
    return;
  }
  if (style !== "3d") return;  // switched back while it loaded
  const box = field.querySelector(".play3d"), svgEl = field.querySelector("svg");
  moving = true;
  box.hidden = false;
  box.style.opacity = "0";
  v.show(true);
  field.classList.add("is3d");
  if (REDUCE.matches) {
    v.pose("play");
    await fadeTo(box, 1, PLAIN);
    svgEl.style.opacity = "0";
  } else {
    // the illustration lifts into the model: the 2D board fades from over the matching top-down view, then the camera
    // tilts and comes down to the playing view
    v.pose("top");
    box.style.opacity = "1";
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));  // the top-down frame is drawn
    await fadeTo(svgEl, 0, FADE);
    await v.fly("play", FLY);
  }
  field.querySelector(".view-home").hidden = false;
  moving = false;
  settle();
}

async function to2d() {
  if (!view3d || !field.classList.contains("is3d")) return;
  const box = field.querySelector(".play3d"), svgEl = field.querySelector("svg");
  moving = true;
  field.querySelector(".view-home").hidden = true;
  if (REDUCE.matches) {
    svgEl.style.opacity = "1";
    await fadeTo(box, 0, PLAIN);
  } else {
    await view3d.fly("top", FLY);
    await fadeTo(svgEl, 1, FADE);
    box.style.opacity = "0";
  }
  field.classList.remove("is3d");
  box.hidden = true;
  view3d.show(false);
  moving = false;
  settle();
}

// a switch pressed during a transition is applied once it ends
function settle() {
  const is3d = field.classList.contains("is3d");
  if (style === "3d" && !is3d) to3d();
  else if (style === "2d" && is3d) to2d();
}

function setStyle(v) {
  if (v === style) return;
  style = v;
  pressed(v);  // the switch shows the choice at once
  remember(v);
  styleNote.hidden = true;
  if (!moving) settle();
}
styleBtns.forEach(b => b.addEventListener("click", () => {
  setStyle(b.dataset.style);
  if (b.closest("#menu")) { closeMenu(); focusTo("menu"); }  // chosen from the menu (a narrow phone's): it closes, so the board shows
}));

// beside a wide board the choices are laid out in the panel (play.css), a group rather than a dialog; crossing the
// breakpoint (a window resized, a tablet turned) lays the tray and the desk out afresh
function wideNow() {
  setupPop.setAttribute("role", WIDE.matches ? "group" : "dialog");
  if (!WIDE.matches) delete stageEl.dataset.desk;
  delete hudCtx.dataset.key;
  if (view) show(view);
  render();
}
WIDE.addEventListener("change", wideNow);

build();
advisor.init({
  t, fill, esc, cap, en: EN, hans: HANS, name, plain, where, you: () => you, announce, chev: CHEV,
  advisor: side => (words() ? W.pieces[side].advisor : side === "red" ? "仕" : "士"),
  icon: (side, cls) => icon({ side, kind: "advisor" }, "", cls),
  open: (kind, el, onClose, whole) => (kind === "note" ? noteOpen(el, onClose, whole) : trayOpen(kind, el, onClose)),
  close: kind => (kind === "note" ? noteClose() : trayClose(kind)),
}, () => draw());
preview();
wideNow();
try { if (localStorage.getItem(STYLE) === "3d") setStyle("3d"); } catch (e) { /* private mode: 2D */ }
// a choice before a game redraws the board (the choices are only to hand then: New game comes back to them)
setup.addEventListener("change", () => { if (!started) preview(); else whoNow(); });
setup.addEventListener("submit", start);
newBtn.hidden = true;
// a hint asked again for the same position is the same hint: the engine's search has a little randomness, so it is kept
// for the position (the moves that led to it) rather than asked again
const hints = new Map();
const hintKey = () => game.moves.map(iccs).join(" ");
hintBtn.addEventListener("click", () => {
  if (!yourTurn()) return;
  const seen = hints.get(hintKey());
  if (seen) { hinted(seen); return; }
  announce(t("Looking for a good move…"));
  ask("hint");
});
backBtn.addEventListener("click", back);
newBtn.addEventListener("click", again);
// a game this tab was playing (before a change of language) carries on, once the record's words are in and the page's
// deferred scripts have run (a drawn game's mark is terms.js's lines)
const parsed = new Promise(r => document.readyState === "loading" ? addEventListener("DOMContentLoaded", r, { once: true }) : r());
fetch(ROOT + "data/set.json").then(r => r.json()).then(d => {
  DATA = d;
  words();
  return parsed;
}).then(() => {
  const k = !started && kept();
  if (k) {
    setup.elements.side.value = k.you;
    setup.elements.level.value = k.level;
    start(null, k.moves);
  } else if (started) record();
}).catch(() => {});
fetch(ROOT + "data/move-guide.json").then(r => r.json()).then(g => { GUIDE = g; }).catch(() => {});

// --- offline (js/offline.js; the worker, sw.js beside this page): Play's files kept on this device, so the app and a
// tab that has been here play without a connection. The worker is registered once the page has loaded, never in the
// first paint's path; a new build is loaded only with no game on (busy), never mid-game.
const offline = () => import("./offline.js?v=5dc338d4ce");
function kept3d() { offline().then(m => m.seen()).catch(() => {}); }
const register = () => setTimeout(() => offline().then(m => m.start({ busy: () => started })).catch(() => {}), 0);
if (document.readyState === "complete") register(); else addEventListener("load", register, { once: true });
