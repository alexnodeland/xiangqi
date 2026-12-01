// "Play the computer" (play.html): a whole game against the computer on the guide's board.
// - The rules are moves.js's: the board shows only legal moves (none into check, none that leave the generals facing),
//   with the lid guide's symbols, and the game ends on checkmate, stalemate (a loss in xiangqi), a third repetition
//   or bare armies (outcome()).
// - The computer is XQWLight, in a Web Worker (play-worker.js), started only when the reader starts a game. Every move
//   it sends back is checked against moves.js before it is played. Take back and New game while it thinks stop the
//   worker outright, so a late answer can never land on a changed board.
// - The board is drawn with try-moves.js's grid, pieces and marks; with black, it turns round so black is at the bottom.
// - Or in 3D (play3d.js, the studio's model in the reader's studio colours), chosen with the 2D / 3D switch and kept in
//   localStorage "xq-play-style". Nothing of the 3D board loads until it's chosen. Both draw the same marks() and send
//   taps to the same choose(); the hidden button grid stays the keyboard's and the screen reader's board in both. The
//   switch is a short camera move between a top-down 3D view that matches the 2D board point for point and the
//   playing view, with a crossfade at the 2D end; with reduced motion, only a short crossfade.
// - The advisor (advisor.js, on with the Advisor switch: at Learning unless the reader has chosen, kept in localStorage
//   "xq-play-advisor"): on the reader's turn at most one note on the board, about a piece in danger, a capture that
//   wins, or what the computer's last move threatens; a hint that says what its move does, with the engine's line to
//   step through; and each rule or pattern explained once, the first time it comes up. A material claim is said only
//   when the engine confirms it (play-worker.js "confirm"); where the two disagree, it says nothing.
// Every sentence this writes goes through t() with a literal string, translated in data/i18n/zh-Hant.json "js"
// (tests/moves.test.mjs checks every one).
import { analyse, capture, current, fromIccs, iccs, inCheck, legal, move, notation, notationParts, opening, other, outcome, pieceAt, takeBack, toMove } from "./moves.js?v=38ec2cebbd";
import { EN, LANG, MARK, NAME, NUM, REDUCE, ROOT, SVG, X, Y, arrow, cap, diagram, esc, fill, grid, t, top } from "./try-moves.js?v=ad6fed33c7";
import { card as cardOf, hinted as hintedState, look, readings, tap, wordsFor } from "./play-state.js?v=0f32963716";
import { ideasOfChoice } from "./advise.js?v=07d6167c33";
import * as advisor from "./advisor.js?v=7c66740b98";

const HANS = LANG === "zh-Hans";
const ZH_LANG = HANS ? "zh-Hans" : "zh-Hant";
const $ = id => document.getElementById(id);
const field = $("field"), setup = $("setup"), playing = $("playing"), statusEl = $("status"), movesEl = $("moves");
const hintBtn = $("hint"), backBtn = $("back"), newBtn = $("new"), who = $("who");
const SIGHT = "M-62 -62l20 20M62 -62l-20 20M62 62l-20 -20M-62 62l20 -20";  // four ticks round a piece the shown one could take
const HOME_ICON = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9.5L10 4l7 5.5"/><path d="M5 8.5V16h10V8.5"/></svg>';
const THINK_MIN = 450;    // ms: the computer's move appears no sooner, so the reader sees it arrive
const BLUNDER = 60;       // in the engine's units (a horse is about 90): a move that gives away this much gets a note

let W = null, DATA = null, GUIDE = null;  // data/set.json and data/move-guide.json, for the record's words and the cards

// --- the game's state ---------------------------------------------------------------------------------------------
// every piece carries a uid through the game (moves.js keeps whatever else a piece holds), so a moved piece slides
const fresh = () => ({ positions: [opening().map((p, i) => ({ ...p, uid: i }))], moves: [] });
let game = fresh(), you = "red", level = "learning", started = false;
let selected = null;     // {x, y} of the piece whose moves are shown: the reader's, or the computer's to look at
let shown = null;        // an arrow on the board: {m, why: "hint" | "better"}
let line = null;         // a hint's line on show, instead of the game: {ply, positions, moves, step}
let better = null;       // after a move that gave too much away: {ply, m, cost} for the position before it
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

function build() {
  field.innerHTML = `<svg viewBox="0 0 920 1136" aria-hidden="true" focusable="false">${grid("play-puck")}</svg>` +
    `<div class="play3d" hidden></div><div class="try-hits play-hits" role="group"></div>` +
    `<p class="load3d" hidden></p><div class="line-nums" aria-hidden="true"></div>` +
    `<button type="button" class="view-home" hidden aria-label="${esc(t("Back to the starting view"))}">${HOME_ICON}</button>`;
  svg = field.querySelector("svg");
  [under, pcs, overEl] = ["g.under", "g.pcs", "g.over"].map(s => svg.querySelector(s));
  hits = field.querySelector(".play-hits");
  let html = "";
  for (let y = 0; y <= 9; y++) for (let x = 0; x <= 8; x++) html += `<button type="button" tabindex="-1" data-x="${x}" data-y="${y}"></button>`;
  hits.innerHTML = html;
  hits.addEventListener("click", onTap);
  hits.addEventListener("keydown", onKey);
  // in 3D the buttons stay the keyboard's board, and the point it's on shows on the model
  hits.addEventListener("focusin", e => { const b = e.target.closest("button"); if (view3d) view3d.focus(b ? { x: +b.dataset.x, y: +b.dataset.y } : null); });
  hits.addEventListener("focusout", () => { if (view3d) view3d.focus(null); });
  field.querySelector(".view-home").addEventListener("click", () => view3d && view3d.home());
}

const pieceEl = p => {
  const g = document.createElementNS(SVG, "g");
  g.setAttribute("class", "pc");
  g.dataset.uid = p.uid;
  g.innerHTML = `<image href="${top(p)}" x="-43" y="-43" width="86" height="86" clip-path="url(#play-puck)"/>`;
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
  const a = l && !inspect ? analyse(pos, selected.x, selected.y) : null;
  const g = started && inCheck(pos, side) ? pos.find(p => p.side === side && p.kind === "general") : null;
  const ready = l && shown && shown.why === "hint" && selected.x === shown.m.from.x && selected.y === shown.m.from.y;
  return {
    you, pieces: pos, selected: l ? selected : null, inspect,
    moves: l ? l.moves.map(m => ({ x: m.x, y: m.y, capture: !!m.capture })) : [],
    crosses: a ? a.blocked.filter(b => b.why === "check" || b.why === "face").map(b => ({ x: b.x, y: b.y, onPiece: !!pieceAt(pos, b.x, b.y) })) : [],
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
  // the pieces: a moved one slides, a captured one fades, one taken back reappears
  const have = new Map([...pcs.querySelectorAll(".pc:not(.gone)")].map(g => [+g.dataset.uid, g]));
  for (const p of s.pieces) {
    let g = have.get(p.uid);
    if (!g) { g = pieceEl(p); place(g, p); pcs.appendChild(g); }
    place(g, p);
    have.delete(p.uid);
  }
  for (const g of have.values()) { g.classList.add("gone"); setTimeout(() => g.remove(), REDUCE.matches ? 0 : 260); }
  // the marks: the lid guide's symbols for the chosen piece, the last move, check, and arrows for a hint or its line
  let lo = "", hi = "";
  if (s.last) {
    lo += `<circle class="lf" cx="${X(vx(s.last.from.x))}" cy="${Y(vy(s.last.from.y))}" r="11"/>`;
    hi += `<path class="lt" ${at(s.last.x, s.last.y)} d="M-56 -30v-26h26M30 -56h26v26M56 30v26h-26M-30 56h-26v-26"/>`;
  }
  if (s.check) {
    hi += `<g class="chk" ${at(s.check.x, s.check.y)}><circle r="58"/><path d="M0 -58v-14M0 58v14M-58 0h-14M58 0h14M-41 -41l-10 -10M41 -41l10 -10M41 41l10 10M-41 41l-10 10"/></g>`;
  }
  if (s.selected && s.inspect) {  // a piece to look at: a dashed halo, hollow dashed rings, and sights on what it could take
    lo += `<circle class="look" cx="${X(vx(s.selected.x))}" cy="${Y(vy(s.selected.y))}" r="53"/>`;
    for (const m of s.moves) {
      if (m.capture) hi += `<g class="sight" ${at(m.x, m.y)}><path class="sd" d="${SIGHT}"/><path class="sc" d="${SIGHT}"/></g>`;
      else lo += `<circle class="lk" cx="${X(vx(m.x))}" cy="${Y(vy(m.y))}" r="17"/>`;
    }
  } else if (s.selected) {
    lo += `<g class="sel" ${at(s.selected.x, s.selected.y)}><circle class="halo" r="54"/><circle class="gap" r="47"/></g>`;
    for (const m of s.moves) if (m.capture) hi += MARK.target(vx(m.x), vy(m.y)); else lo += MARK.ring(vx(m.x), vy(m.y));
    for (const c of s.crosses) if (c.onPiece) hi += MARK.cross(vx(c.x), vy(c.y), true); else lo += MARK.cross(vx(c.x), vy(c.y), false);
  }
  if (s.hintTo) {  // the hint's point, in the arrow's bronze: a filled disc, or a wide ring round a piece to take
    if (s.hintTo.onPiece) hi += `<circle class="hto ring" cx="${X(vx(s.hintTo.x))}" cy="${Y(vy(s.hintTo.y))}" r="60"/>`;
    else lo += `<circle class="hto" cx="${X(vx(s.hintTo.x))}" cy="${Y(vy(s.hintTo.y))}" r="21"/>`;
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
  for (const r of [...s.arrows, ...(adv ? adv.arrows : [])]) {  // under the pieces, from the piece's centre, so even a one-point move shows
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

// a point's centre in the page's pixels, on whichever board is showing
function pointAt(x, y) {
  if (view3d && field.classList.contains("is3d")) return view3d.project(x, y);
  const r = field.getBoundingClientRect();
  return { x: r.left + r.width * X(vx(x)) / 920, y: r.top + r.height * Y(vy(y)) / 1136 };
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
    b.style.left = `${X(vx(x)) / 9.2}%`;
    b.style.top = `${Y(vy(y)) / 11.36}%`;
    b.tabIndex = focusAt.x === x && focusAt.y === y ? 0 : -1;
  }
  hits.setAttribute("aria-disabled", String(!started));  // any piece can be looked at once a game is on
}

// --- the reader's turn ----------------------------------------------------------------------------------------------
function onTap(e) {
  let b = e.target.closest("button");
  if (!b) return;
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

// A tap (play-state.js tap()): on any piece, its moves; on the same piece again, its card (the moves stay); on one of the
// reader's own points, the move, when it's their turn; anywhere else, nothing shown.
function choose(x, y, keyboard) {
  if (moving) return;  // the board is changing style: a tap waits for it to finish
  if (line) { endLine(); return; }  // a tap on the board brings the game back
  focusAt = { x, y };
  if (!started) { draw(); return; }
  const pos = current(game), was = selected;
  const r = tap({ sel: selected && pieceAt(pos, selected.x, selected.y) ? selected : null, card: trayKind() === "card" }, x, y,
    { pos, you, canMove: yourTurn(), legal: (a, b, c, d) => !!legal(game, a, b, c, d) });
  if (r.play) return yours(r.play.from.x, r.play.from.y, r.play.x, r.play.y, keyboard);
  selected = r.sel;
  if (!r.card) trayClose(null, true);  // the most recent wins: a tap on the board closes what the tray showed
  draw();
  const p = selected && pieceAt(pos, selected.x, selected.y);
  if (r.card) openCard(p);
  else if (p && !(was && was.x === p.x && was.y === p.y)) {
    tellChoice(p);
    if (p.side === you && yourTurn()) teachChoice(p);
  } else if (!p) seen("");
  if (keyboard) focusPoint();
}

// what a shown piece can do, in words, on the line under the status: its points, and what it could take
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
  // the first few times, a cue for the card (one cue at a time, and none once the reader has opened a card)
  if (!cues.card && (cues.chose || 0) < 3) { s += " " + t("Tap it again to see what this piece is."); cues.chose = (cues.chose || 0) + 1; keepCues(); }
  if (!mine && !cues.enemy) { cues.enemy = true; keepCues(); }
  seen(esc(s));
}
// a piece's plain name for the reader's own pieces: "horse" in English, its own character (傌, 馬) in Chinese
const KIND_EN = { general: "general", advisor: "advisor", elephant: "elephant", horse: "horse", chariot: "chariot", cannon: "cannon", soldier: "soldier" };
const plain = q => (EN || !words() ? KIND_EN[q.kind] : W.pieces[q.side][q.kind]);
const list = items => (EN ? (items.length < 3 ? items.join(" and ") : `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`) : items.join("、"));
const seenEl = $("seen");
const seen = html => { seenEl.innerHTML = html; fitHome(); };

// --- the piece card -------------------------------------------------------------------------------------------------
// what the piece is and how it moves: its top, its name and character with readings, what the top shows, the lid's
// move diagram, the saying where the guide has one, the rule, and a link to its card in the guide. Every word comes
// from data/set.json and data/move-guide.json (play-state.js card()).
const GUIDE_LINK = { general: t("The general in the guide"), advisor: t("The advisor in the guide"), elephant: t("The elephant in the guide"),
  horse: t("The horse in the guide"), chariot: t("The chariot in the guide"), cannon: t("The cannon in the guide"), soldier: t("The soldier in the guide") };
const PAGE_LANG = EN ? "en" : HANS ? "zh-Hans" : "zh-Hant";
const stackOf = (text, py, jp) => `<span class="say" lang="${ZH_LANG}" aria-hidden="true">` + [...text].map((c, i) =>
  `<span class="c"><span class="py">${esc(py[i] || "")}</span><b>${esc(c)}</b><span class="jp">${esc(jp[i] || "")}</span></span>`).join("") + "</span>";
function openCard(p) {
  if (!p) return;
  if (!DATA || !GUIDE) { seen(esc(t("The pieces didn't load. Try reloading the page."))); return; }
  const c = cardOf(DATA, GUIDE, p.side, p.kind, PAGE_LANG), title = cap(name(p)), end = EN ? "." : "。";
  const html = `<div class="pc-head"><img class="pc-top" src="${top(p)}" alt="${esc(c.top)}" width="88" height="88">` +
    `<div class="pc-name"><b>${esc(title)}</b><span class="sr">${esc(c.char)}</span>${stackOf(c.char, [c.pinyin], [c.jyutping])}</div>` +
    `<button type="button" class="adv-x" aria-label="${esc(t("Close"))}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg></button></div>` +
    `<p class="pc-story"><b>${esc(t("Top:"))}${SP}${esc(c.top)}${end}</b>${SP}${esc(c.story)}</p>` +
    `<div class="pc-move">${c.guide ? diagram(c.guide) : ""}<div class="pc-how">` +
    (c.saying ? `<p class="pc-say"><span class="sr">${esc(c.saying.text)}</span>${stackOf(c.saying.text, c.saying.pinyin, c.saying.jyutping)}<span class="pc-gloss">${esc(c.saying.def)}</span></p>` : "") +
    `<p class="pc-rule">${esc(c.rule)}</p></div></div>` +
    `<a class="adv-link" href="guide.html#${c.id}">${esc(GUIDE_LINK[c.id])}</a>`;
  const el = document.createElement("aside");
  el.className = "adv pcard";
  el.setAttribute("aria-label", title);
  el.innerHTML = html;
  el.querySelector(".adv-x").addEventListener("click", () => trayClose("card"));
  trayOpen("card", el, null, { x: p.x, y: p.y });
  announce(`${title}, ${c.char}${end} ${c.rule}`);
  if (!cues.card) { cues.card = true; keepCues(); }
  seen("");
}
// a tap anywhere off the board and off the tray closes the card
document.addEventListener("pointerdown", e => {
  if (trayKind() === "card" && !trayEl.contains(e.target) && !field.contains(e.target)) trayClose("card");
});

// --- the tray: under the board on a phone, beside it on a wide screen; one thing at a time, in a box of a fixed
// height, so the board never moves. The status (with what a tapped piece can do) is its home; a hint, an advisor's
// note, a piece's card or a hint's line takes its place, the most recent winning, and closing one goes home (to the
// hint, while one is up and its piece shown). One taller than the box opens as a sheet over what's below the board,
// never over the board, and scrolls. -----------------------------------------------------------------------------------
const trayEl = $("tray"), trayHome = $("tray-home"), trayView = $("tray-view");
let view = null;  // {kind, el, onClose} on show over the home view
const trayKind = () => (view ? view.kind : "home");
const hintUp = () => shown && shown.why === "hint" && selected && selected.x === shown.m.from.x && selected.y === shown.m.from.y && yourTurn();
// at: the point a view is about (a card's piece, a read-out move's destination), for the short-phone sheet below
function trayOpen(kind, el, onClose = null, at = null) {
  trayClose(null, false);
  view = { kind, el, onClose, at };
  trayView.replaceChildren(el);
  trayView.hidden = false;
  trayHome.setAttribute("aria-hidden", "true");
  fitTray();
}
/** Close the view of `kind` (any, if null); back home, or to the hint when `back` and one is up. */
function trayClose(kind = null, back = true) {
  if (!view || (kind && view.kind !== kind)) return;
  const v = view, had = trayView.contains(document.activeElement);
  view = null;
  trayView.replaceChildren();
  trayView.hidden = true;
  trayView.classList.remove("sheet", "over-board");
  trayView.removeAttribute("style");
  trayHome.removeAttribute("aria-hidden");
  if (v.onClose) v.onClose();
  if (back && v.kind !== "hint" && hintUp()) hintView();
  if (had) { const b = trayView.querySelector("button"); if (b) b.focus({ preventScroll: true }); else focusPoint(); }
}
// a view taller than the tray opens over what's below it, as far as the window's bottom, and scrolls
// (never over Hint, Take back and Moves while a hint or a hint's line is up: those stay in reach; the rest, which close
// with their ×, may open over them, as far as the window's bottom)
// On a short phone the tray has room for a line or two, so a piece's card and a move's read-out open as a sheet over
// the half of the board that the piece (or the move's destination) isn't on: the piece and its moves stay in view, the
// board itself never moves, and a tap on the board's other half closes it (or plays, on one of the reader's points).
const SHORT = matchMedia("(max-width: 900px) and (orientation: portrait) and (max-height: 700px)");
function fitTray() {
  if (!view) return;
  if (view.at && (view.kind === "card" || view.kind === "readout") && SHORT.matches && field.closest(".game.on")) {
    const f = field.getBoundingClientRect(), p = pointAt(view.at.x, view.at.y), lower = p.y > f.top + f.height / 2;
    trayView.classList.add("over-board", "sheet");
    trayHome.removeAttribute("aria-hidden");  // the status stays in the tray, under the board
    trayView.classList.toggle("on-top", lower);
    Object.assign(trayView.style, { position: "fixed", left: `${Math.round(f.left)}px`, width: `${Math.round(f.width)}px`,
      top: `${Math.round(lower ? f.top : f.top + f.height / 2)}px`, height: `${Math.round(f.height / 2)}px`, minHeight: "0", maxHeight: "none" });
    return;
  }
  trayView.classList.remove("over-board", "on-top");
  trayView.removeAttribute("style");
  trayHome.setAttribute("aria-hidden", "true");
  const top = trayEl.getBoundingClientRect().top, act = document.querySelector(".controls").getBoundingClientRect();
  const floor = (view.kind === "hint" || view.kind === "line") && act.top > top ? act.top - 6 : innerHeight - 8;
  const room = Math.max(trayEl.offsetHeight, floor - top);
  trayView.style.maxHeight = `${Math.round(room)}px`;
  trayView.classList.toggle("sheet", trayView.scrollHeight > trayEl.offsetHeight + 1);
}
addEventListener("resize", fitTray);
addEventListener("scroll", fitTray, { passive: true });
// Escape closes what's over the home view (the line player has its own: back to the game)
document.addEventListener("keydown", e => {
  if (e.key !== "Escape" || !view || view.kind === "hint") return;
  if (view.kind === "line") endLine(); else trayClose();
});
const liveEl = $("tray-live");
function announce(text) { liveEl.textContent = ""; requestAnimationFrame(() => { liveEl.textContent = text; }); }

// --- first-time cues: a few, once each, kept in localStorage "xq-play-cues" --------------------------------------
const CUES = "xq-play-cues";
const cues = (() => { try { return JSON.parse(localStorage.getItem(CUES)) || {}; } catch (e) { return {}; } })();
function keepCues() { try { localStorage.setItem(CUES, JSON.stringify(cues)); } catch (e) { /* not kept */ } }

function yours(fx, fy, x, y, keyboard) {
  const m = { from: { x: fx, y: fy }, x, y }, ply = game.moves.length, text = describe(ply, m);
  quiet();
  game = move(game, fx, fy, x, y);
  selected = null;
  shown = null;
  better = null;
  seen("");
  focusAt = { x, y };
  draw();
  if (keyboard) focusPoint();
  record();
  after(text, true);
}

// --- the computer's turn --------------------------------------------------------------------------------------------
function engine() {
  if (!worker) {
    worker = new Worker(new URL("./play-worker.js?v=f2869827a7", import.meta.url));
    worker.onmessage = e => (typeof e.data.id === "string" ? aside(e.data) : answered(e.data));
    worker.onerror = () => failed();
  }
  return worker;
}

function ask(kind) {
  pending = { id: ++asked, kind, since: performance.now() };
  const level_ = kind === "hint" ? "hint" : level;
  engine().postMessage({ id: pending.id, moves: game.moves.map(iccs), level: level_, review: kind === "move" && game.moves.length > 0 });
  field.setAttribute("aria-busy", "true");
  controls();
}

// stop whatever the computer is thinking about: its answer would belong to another board
function stop() {
  if (worker && pending) { worker.terminate(); worker = null; asides.clear(); }
  pending = null;
  field.removeAttribute("aria-busy");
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
  const kind = pending.kind, wait = Math.max(0, (kind === "move" ? THINK_MIN : 0) - (performance.now() - pending.since));
  setTimeout(() => {
    if (!pending || a.id !== pending.id) return;
    pending = null;
    field.removeAttribute("aria-busy");
    const m = a.move && fromIccs(a.move);
    if (a.error || !m || !legal(game, m.from.x, m.from.y, m.x, m.y)) return failed();  // never play what moves.js forbids
    if (kind === "hint") return hinted(m);
    const ply = game.moves.length, text = describe(ply, m), mine = game.moves.length - 1;
    if (a.review && a.review.loss >= BLUNDER && mine >= 0) {
      const b = fromIccs(a.review.best);
      if (b && legal(takeBack(game, 1), b.from.x, b.from.y, b.x, b.y)) better = { ply: mine, m: b, cost: costOf(a.review.cost) };
    }
    quiet();
    game = move(game, m.from.x, m.from.y, m.x, m.y);
    shown = null;
    if (selected) { selected = null; seen(""); }  // the board has changed under whatever was being looked at
    draw();
    record();
    after(text, false);
  }, wait);
}

// what a mistake cost, as the engine tells it ({kind: "hanging" | "trade", reply}), said only when the rules bear it out:
// the reply must take one of the reader's pieces, and the reader must be able to take the taker back exactly when the
// engine calls it a trade. Anything else gets the plain sentence.
function costOf(c) {
  const r = c && fromIccs(c.reply), cap = r && capture(current(game), r, you);
  return cap && cap.back === (c.kind === "trade") ? cap : null;
}

function failed() {
  stop();
  controls();
  say(esc(t("The computer couldn't answer. Take your move back and try again, or start a new game.")));
}

// --- what the status line says --------------------------------------------------------------------------------------
/** "炮二平五 Red cannon to file 5, rank 3." for the move m from the position before ply. */
function describe(ply, m, played = true) {
  const pos = game.positions[ply];
  return ntm(pos, m, played ? ply : null) + " " + esc(plainly(pos, m));
}
// "Red cannon to file 5, rank 3.": where a move goes, in the reader's own numbering
function plainly(pos, m) {
  const p = pieceAt(pos, m.from.x, m.from.y), q = pieceAt(pos, m.x, m.y);
  return cap(q ? fill(t("{piece} takes the {taken} on {pos}."), { piece: name(p), taken: name(q), pos: where(m.x, m.y) })
    : fill(t("{piece} to {pos}."), { piece: name(p), pos: where(m.x, m.y) }));
}

const say = html => { statusEl.innerHTML = html; fitHome(); };

// the 將軍 stack, with its readings, from the site's marks
function checkMark() {
  const m = DATA && DATA.site_marks.find(s => s.text === "將軍");
  if (!m) return "";
  const chars = HANS ? "将军" : m.text;
  return `<span class="say chk-say" lang="${ZH_LANG}" aria-hidden="true">` + [...chars].map((c, i) =>
    `<span class="c"><span class="py">${esc(m.pinyin[i])}</span><b>${esc(c)}</b><span class="jp">${esc(m.jyutping[i])}</span></span>`).join("") + "</span>";
}

function after(text, byYou) {
  const end = over(), side = toMove(game);
  let html = `<p class="last">${text}</p>`;
  if (end) {
    html += result(end);
  } else if (inCheck(current(game), side)) {
    html += `<p class="check">${checkMark()}<span><b><span class="term" data-term="check">${esc(t("Check!"))}</span></b> ` +
      esc(side === you ? t("Your general is under attack: your move must get it out of check.") : t("You're attacking the computer's general.")) + "</span></p>";
  }
  if (!end && better && !byYou) {
    const pre = game.positions[better.ply], p = pieceAt(pre, better.m.from.x, better.m.from.y);
    const c = better.cost, at = c && { pos: where(c.x, c.y), piece: NAME[you][c.piece], taker: NAME[other(you)][c.by] };
    const cost = !c ? t("That move gave away more than it had to.")
      : c.back ? fill(t("That let the computer trade its {taker} for your {piece} on {pos}."), at)
      : fill(t("That left your {piece} to be taken on {pos}."), at);
    html += `<p class="better">${esc(cost)}${SP}${esc(t("A better one was"))}${SP}${ntm(game.positions[better.ply], better.m)}` +
      `${EN ? " (" : "（"}${esc(fill(t("{piece} to {pos}"), { piece: name(p), pos: where(better.m.x, better.m.y) }))}${EN ? ")" : "）"}${EN ? ". " : "。"}` +
      `${esc(t("Take back to try it."))}</p>`;
  }
  if (!end) html += `<p class="turn">${side === you ? esc(t("Your move.")) : `<span class="spin" aria-hidden="true"></span>${esc(t("The computer is thinking…"))}`}</p>`;
  say(html);
  // once, near the start of a first game: the computer's pieces can be looked at too
  if (!end && side === you && !cues.enemy && !cues.told && !selected) { cues.told = true; keepCues(); seen(esc(t("Tap one of the computer's pieces to see how it moves."))); }
  controls();
  if (!end && side !== you) ask("move");
  if (end) teachEnd(end);
  else if (side === you) advise();
}

function result(end) {
  const won = end.winner === you, lost = end.winner && !won;
  const term = { checkmate: ["checkmate", HANS ? "将死" : "將死"], stalemate: ["stalemate", HANS ? "困毙" : "困斃"],
    perpetual: ["perpetual-check", HANS ? "长将" : "長將"], repetition: ["draw", "和棋"], material: ["draw", "和棋"] }[end.why];
  const why = {
    checkmate: won ? t("Checkmate: the computer's general has no way out. You win.") : t("Checkmate: your general has no way out. The computer wins."),
    stalemate: won ? t("Stalemate: the computer has no legal move, and in xiangqi that loses. You win.")
      : t("Stalemate: you have no legal move, and in xiangqi that loses. The computer wins."),
    perpetual: won ? t("Perpetual check: the computer checked on every move round the same positions, which is forbidden. You win.")
      : t("Perpetual check: you checked on every move round the same positions, which is forbidden. The computer wins."),
    repetition: t("A draw: the same position has come round three times."),
    material: t("A draw: neither side has a piece left that can cross the river, so neither can checkmate."),
  }[end.why];
  return `<div class="result ${won ? "won" : lost ? "lost" : "drawn"}"><span class="term big" data-term="${term[0]}" lang="${ZH_LANG}">${term[1]}</span>` +
    `<p>${esc(why)}</p></div>`;
}

// A hint arrives with its piece already shown and its point marked in the arrow's bronze: one tap on the point, or
// Play it, plays it. Whatever was shown before (another piece, a card, a note) gives way. Before this, a hint showed
// the piece chosen but said nothing of it, and a tap on the piece itself (the natural way to pick it up) put it down
// again, so taking a hint cost three taps.
function hinted(m) {
  selected = hintedState({ sel: selected, card: trayKind() === "card" }, m).sel;
  shown = { m, why: "hint" };
  if (line) { line = null; }  // a new hint replaces a line on show
  trayClose(null, false);
  seen("");
  draw();
  say(`<p class="turn">${esc(t("Your move."))}</p>`);
  hintView();
  controls();
}
// the hint in the tray: what it is and does, Play it, and (with the advisor) Show the line
function hintView() {
  const m = shown.m, why = advOn() ? advisor.explain(current(game), m) : [];
  const el = document.createElement("div");
  el.className = "hintview";
  // Play it first, so it shows in the smallest tray without scrolling
  el.innerHTML = `<div class="hinttop"><button type="button" class="btn solid small" id="play-hint"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 4l10 6-10 6z" fill="currentColor"/></svg>${esc(t("Play it"))}</button>` +
    `<p class="hintline">${esc(t("Hint:"))}${SP}${describe(game.moves.length, m, false)}</p></div>` +
    (why.length ? `<p class="hintwhy">${why.map(esc).join(SP)}</p>` : "") +
    (advOn() ? `<div class="hintbtns"><button type="button" class="btn ghost small" id="show-line"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 15l4-4 3 3 7-7"/><path d="M12.5 7H17v4.5"/></svg>${esc(t("Show the line"))}</button></div>` : "") +
    `<p class="hintnext">${esc(t("Tap the marked point, or Play it."))}</p>`;
  trayOpen("hint", el);
  el.querySelector("#play-hint").addEventListener("click", e => {
    if (yourTurn() && shown && shown.m === m && legal(game, m.from.x, m.from.y, m.x, m.y)) yours(m.from.x, m.from.y, m.x, m.y, e.detail === 0);
  });
  const b = el.querySelector("#show-line");
  if (b) b.addEventListener("click", () => showLine(m, b));
  announce(el.querySelector(".hintline").textContent);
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
  movesEl.scrollTop = movesEl.scrollHeight;
  requestAnimationFrame(() => { movesEl.scrollTop = movesEl.scrollHeight; latestJump(); });  // once the stage has its size
  $("mtip").hidden = !!cues.read || !game.moves.length;
  latestJump();
  strip();
  keep();
}
// "Latest move": back to the end of the list when the reader has scrolled away from it
const latestBtn = $("latest-btn");
function latestJump() { latestBtn.hidden = movesEl.scrollHeight - movesEl.scrollTop - movesEl.clientHeight < 40; }
movesEl.addEventListener("scroll", latestJump, { passive: true });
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
  // a file the mover counts from its own right, as the reader counts it from theirs
  const mine = np.side === you, yours = n => { const x = np.side === "red" ? 9 - n : n - 1; return flip() ? x + 1 : 9 - x; };
  return np.parts.map(q => {
    const ch = `<b lang="${ZH_LANG}">${esc(q.text)}</b>`;
    let say;
    if (q.role === "piece") say = name(p);
    else if (q.role === "from") say = mine ? fill(t("file {n} (counted from your right)"), { n: q.n }) : fill(SIDE_COUNT.from[np.side], { n: q.n, m: yours(q.n) });
    else if (q.role === "which") say = q.word ? WHICH[q.word] : fill(t("soldier number {n}, counting front to back along the shared files from the mover's right"), { n: q.n });
    else if (q.role === "act") say = ACT[q.act];
    else if (q.means === "steps") say = q.n === 1 ? t("one point") : fill(t("{n} points"), { n: q.n });
    else say = mine ? fill(t("to file {n}"), { n: q.n }) : fill(SIDE_COUNT.to[np.side], { n: q.n, m: yours(q.n) });
    return `<span class="gi">${ch}${EN ? " " : "："}${esc(say)}</span>`;
  }).join(`<span class="dot" aria-hidden="true"> · </span>`);
}
// from: the tapped notation button, when there was one (the list's rows read out where they are)
function readout({ pos, m, ply }, from = null) {
  if (!words()) return;
  const inList = from && movesEl.contains(from), inSheet = inList && getComputedStyle(recordEl).position === "fixed";
  if (inList && !cues.read) { cues.read = true; keepCues(); $("mtip").hidden = true; }
  const np = notationParts(pos, m, W), r = readings(np, DATA), p = pieceAt(pos, m.from.x, m.from.y), text = notation(pos, m, W);
  const el = document.createElement("div");
  el.className = "readout" + (inSheet ? " inline" : "");
  el.innerHTML = `<div class="ro-head"><span class="sr">${esc(text)}</span>${stackOf(text, r.map(c => c.py), r.map(c => c.jp))}` +
    `<button type="button" class="adv-x" aria-label="${esc(t("Close"))}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg></button></div>` +
    `<p class="ro-gloss">${gloss(np, p)}</p><p class="ro-plain">${esc(plainly(pos, m))}</p>` +
    (ply != null ? `<button type="button" class="btn ${inSheet ? "line" : "ghost"} small ro-see">${esc(t("See the board then"))}</button>` : "");
  const see = el.querySelector(".ro-see");
  if (see) see.addEventListener("click", () => { closeList(); replay(ply); });
  announce(`${text}. ${el.querySelector(".ro-gloss").textContent} ${plainly(pos, m)}`);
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
  el.querySelector(".adv-x").addEventListener("click", () => trayClose("readout"));
  trayOpen("readout", el, () => reading(null), { x: m.x, y: m.y });
  if (inList) reading(ply);
}
// the game as it stood after move `ply`, with the line player's buttons to step through it
function replay(ply) {
  line = { replay: true, positions: game.positions, moves: game.moves, step: ply + 1 };
  trayOpen("line", lineBox, () => { if (line) { line = null; draw(); } });
  lineBox.hidden = false;
  lineStep();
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
  const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (step) {
    e.preventDefault();
    const nx = Math.min(8, Math.max(0, vx(focusAt.x) + step[0])), ny = Math.min(9, Math.max(0, vy(focusAt.y) + step[1]));
    focusAt = { x: vx(nx), y: vy(ny) };  // the view is its own inverse
    focusPoint();
  } else if (e.key === "Escape" && selected) {
    selected = null;
    seen("");
    draw();
    focusPoint();
  }
}

// --- starting, taking back, starting again --------------------------------------------------------------------------
function preview() {  // before a game: the opening, turned to the side the reader has chosen
  you = setup.elements.side.value;
  game = fresh();
  selected = shown = better = null;
  quiet();
  seen("");
  focusAt = { x: 4, y: flip() ? 0 : 9 };
  draw();
  showAdv();
}

// A game on is the page's stage: one screen below the site's bar (see play.css), the setup's heading and words gone.
function start(e, kept = null) {
  if (e) e.preventDefault();
  you = setup.elements.side.value;
  level = setup.elements.level.value;
  started = true;
  $("game").classList.add("on");
  $("play").classList.add("gamemode");
  setup.hidden = true;
  playing.hidden = false;
  who.textContent = fill(t("{side} · {level}"), { side: SIDE_NAME[you], level: LEVEL_NAME[level] });
  who.title = fill(t("You play {side}, against the computer at {level}."), { side: SIDE_NAME[you], level: LEVEL_NAME[level] });
  preview();
  // a game kept for this tab (a change of language reloads the page): its moves again, as far as they're legal
  if (kept) for (const s of kept) { const m = fromIccs(s); if (!m || !legal(game, m.from.x, m.from.y, m.x, m.y)) break; game = move(game, m.from.x, m.from.y, m.x, m.y); }
  draw();
  record();
  engine().postMessage({ warm: true });  // the worker and its opening book load now, behind the reader's first move
  toStage();
  focusPoint();
  if (kept && game.moves.length) { after(describe(game.moves.length - 1, game.moves[game.moves.length - 1]), toMove(game) !== you); return; }
  if (you === "red") { say(`<p class="turn">${esc(t("Your move. Red moves first: tap one of your pieces."))}</p>`); controls(); }
  else { say(`<p class="turn"><span class="spin" aria-hidden="true"></span>${esc(t("The computer is thinking…"))}</p>`); ask("move"); }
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
  seen("");
  if (better && better.ply === game.moves.length && toMove(game) === you) {
    shown = { m: better.m, why: "better" };
    selected = { x: better.m.from.x, y: better.m.from.y };
  }
  draw();
  record();
  const html = shown ? `<p class="hintline">${esc(t("Taken back. The arrow shows the better move."))}</p>` : `<p class="last">${esc(t("Taken back."))}</p>`;
  say(html + `<p class="turn">${esc(t("Your move."))}</p>`);
  better = null;
  controls();
  if (!over() && toMove(game) !== you) after("", false);  // never left waiting with the computer to move
  else advise();
}

function again() {
  stop();
  started = false;
  forget();
  closeMenu();
  closeList();
  $("game").classList.remove("on");
  $("play").classList.remove("gamemode");
  setup.hidden = false;
  playing.hidden = true;
  preview();
  window.scrollTo({ top: 0, behavior: "instant" });
  setup.querySelector("input:checked").focus({ preventScroll: true });
}

// --- the game kept for this tab: a change of language (the bar's switch) loads the other page, which picks it up ------
const KEEP = "xq-play-game";
function keep() {
  if (!started) return;
  try { sessionStorage.setItem(KEEP, JSON.stringify({ you, level, moves: game.moves.map(iccs) })); } catch (e) { /* not kept */ }
}
function forget() { try { sessionStorage.removeItem(KEEP); } catch (e) { /* nothing kept */ } }
function kept() {
  try {
    const k = JSON.parse(sessionStorage.getItem(KEEP));
    if (k && ["red", "black"].includes(k.you) && ["learning", "casual", "stronger"].includes(k.level) && Array.isArray(k.moves)) return k;
  } catch (e) { /* nothing kept */ }
  return null;
}

// --- the stage's menu (⋯), the strip of the last moves, and the list as a sheet on a phone -------------------------
const menuBtn = $("menu-btn"), menuEl = $("menu"), recordEl = $("record"), stripEl = $("strip"), movesBtn = $("moves-btn");
function closeMenu() { menuEl.hidden = true; menuBtn.setAttribute("aria-expanded", "false"); }
menuBtn.addEventListener("click", () => {
  const opening = menuEl.hidden;
  menuEl.hidden = !opening;
  menuBtn.setAttribute("aria-expanded", String(opening));
  if (opening) { const f = menuEl.querySelector("button"); if (f) f.focus({ preventScroll: true }); }
});
document.addEventListener("pointerdown", e => { if (!menuEl.hidden && !e.target.closest(".gmenu")) closeMenu(); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && !menuEl.hidden) { closeMenu(); menuBtn.focus(); } });
menuEl.addEventListener("click", e => { if (e.target.closest(".mi")) closeMenu(); });
// "How to read a move" and "The board's marks" open in the tray, from the page's own words below the stage
$("how-read").addEventListener("click", () => {
  const el = document.createElement("div");
  el.className = "helpview";
  el.innerHTML = `<button type="button" class="adv-x" aria-label="${esc(t("Close"))}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg></button>` +
    `<p>${document.querySelector(".play-note").innerHTML}</p>`;
  el.querySelector(".adv-x").addEventListener("click", () => trayClose());
  trayOpen("help", el);
});
$("show-key").addEventListener("click", () => {
  const el = document.createElement("div");
  el.className = "helpview keyview";
  el.innerHTML = `<button type="button" class="adv-x" aria-label="${esc(t("Close"))}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg></button>` +
    `<div class="try-key play-key">${document.querySelector(".play-key").innerHTML}</div>`;
  el.querySelector(".adv-x").addEventListener("click", () => trayClose());
  trayOpen("help", el);
});
// on a phone the list is a sheet from the bottom, opened from the strip or Moves
const sheetMode = matchMedia("(max-width: 900px) and (orientation: portrait)");
function openList() {
  recordEl.classList.add("open");
  [stripEl, movesBtn].forEach(b => b.setAttribute("aria-expanded", "true"));
  const now = recordEl.querySelector(".latest");
  if (now) now.scrollIntoView({ block: "nearest" });
  $("record-x").focus({ preventScroll: true });
}
function closeList() {
  if (!recordEl.classList.contains("open")) return;
  recordEl.classList.remove("open");
  [stripEl, movesBtn].forEach(b => b.setAttribute("aria-expanded", "false"));
}
[stripEl, movesBtn].forEach(b => b.addEventListener("click", () => (recordEl.classList.contains("open") ? closeList() : openList())));
$("record-x").addEventListener("click", () => { closeList(); movesBtn.focus({ preventScroll: true }); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && recordEl.classList.contains("open")) closeList(); });
document.addEventListener("pointerdown", e => {
  if (recordEl.classList.contains("open") && !recordEl.contains(e.target) && !e.target.closest("#strip, #moves-btn")) closeList();
});
// the strip: the last two rows of the record, in one line; Moves carries the last move where the strip has no room
function strip() {
  if (!words()) return;
  const from = Math.max(0, game.moves.length - (game.moves.length % 2 ? 3 : 4)), parts = [];
  for (let i = from; i < game.moves.length; i++) {
    parts.push((i % 2 === 0 ? `<span class="sn">${i / 2 + 1}.</span>` : "") + `<span class="sm${i === game.moves.length - 1 ? " latest" : ""}" lang="${ZH_LANG}">${esc(notation(game.positions[i], game.moves[i], W))}</span>`);
  }
  stripEl.innerHTML = parts.length ? parts.join(" ") : `<span class="sn">${esc(t("No moves yet"))}</span>`;
  stripEl.setAttribute("aria-label", fill(t("Moves: {n}. Open the list."), { n: game.moves.length }));
  const last = game.moves.length ? notation(game.positions[game.moves.length - 1], game.moves[game.moves.length - 1], W) : "";
  $("mlast").textContent = last;
  $("mlast").setAttribute("lang", ZH_LANG);
}

// --- the tray's home, when it holds more than its box shows (a short screen): a "more" opens it as a sheet --------
const moreBtn = document.createElement("button");
moreBtn.type = "button";
moreBtn.className = "tray-more";
moreBtn.hidden = true;
moreBtn.textContent = t("More");
moreBtn.addEventListener("click", () => {
  const open = !trayHome.classList.contains("expanded");
  trayHome.classList.toggle("expanded", open);
  moreBtn.textContent = open ? t("Less") : t("More");
  if (open) trayHome.style.maxHeight = `${Math.round(Math.max(trayEl.offsetHeight, innerHeight - trayEl.getBoundingClientRect().top - 8))}px`;
});
function fitHome() {
  trayHome.classList.remove("expanded");
  trayHome.style.maxHeight = "";
  moreBtn.textContent = t("More");
  moreBtn.hidden = trayHome.scrollHeight <= trayHome.clientHeight + 2;
}

// --- the advisor ---------------------------------------------------------------------------------------------------
// On at Learning and off at the other levels until the reader sets the switch, which is then kept.
const ADV = "xq-play-advisor";
const advBtns = [...document.querySelectorAll("[data-adv]")];
let advChoice = null;
try { advChoice = localStorage.getItem(ADV); } catch (e) { /* private mode: by level */ }
const advOn = () => (advChoice ? advChoice === "on" : (started ? level : setup.elements.level.value) === "learning");
function showAdv() {
  advBtns.forEach(b => b.setAttribute("aria-pressed", String((b.dataset.adv === "on") === advOn())));
  $("ideas-again").hidden = !advOn();
}
function setAdv(v) {
  advChoice = v;
  try { localStorage.setItem(ADV, v); } catch (e) { /* private mode: not kept */ }
  showAdv();
  if (!advOn()) { advisor.hide(); if (trayKind() === "hint") hintView(); return; }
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
  trayClose(null, false);  // the note, card, hint or line goes, and the board's marks with it
}

// the reader's turn: the most urgent warning the engine bears out, else an idea the board shows, else nothing
function advise() {
  const n = ++adviceN, ply = game.moves.length;
  if (!advOn() || !yourTurn() || toldAt === ply) return;
  const ws = advisor.warnings(current(game), game.moves[ply - 1] || null), claims = ws.flatMap(w => w.claims);
  // the first warning whose claims the engine bears out (as many as it needs), unless it was said at the last turn
  const speak = ok => {
    if (n !== adviceN || !yourTurn() || line || !advOn() || toldAt === ply) return;
    if (view && view.kind !== "note") return;  // the reader opened something (a card, a hint) meanwhile: it stays
    const again = w => warned && warned.ply === ply - 2 && warned.line === w.line;
    // the status's mistake note may already name this piece and this danger ("That left your horse to be taken")
    const named = better && better.cost, told = w => w.kind === "danger" && named && named.x === w.x && named.y === w.y;
    const w = ws.find(w => w.claims.filter(c => ok.get(c)).length >= w.need && !again(w) && !told(w));
    if (w) { toldAt = ply; warned = { ply, line: w.line }; advisor.show(w); } else teachBoard();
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
  seen(esc(t("Each idea will show again the next time it comes up.")));
});

// --- a hint's line: the engine's expected next moves, stepped through on the board -----------------------------------
const lineBox = $("linebox"), lineText = $("linestep"), linePrev = $("line-prev"), lineNext = $("line-next");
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
    line = { ply, positions: g.positions.slice(ply), moves: ms, step: 1 };
    trayOpen("line", lineBox, () => { if (line) { line = null; draw(); } });
    lineBox.hidden = false;
    lineStep();
    linePrev.focus({ preventScroll: true });
    if (linePrev.disabled) lineNext.focus({ preventScroll: true });
  });
}
function lineStep() {
  const i = line.step - 1, m = line.moves[i], pos = line.positions[i];
  const p = pieceAt(pos, m.from.x, m.from.y), q = pieceAt(pos, m.x, m.y), here = where(m.x, m.y);
  const s = q ? fill(t("{piece} takes the {taken} on {pos}."), { piece: name(p), taken: name(q), pos: here }) : fill(t("{piece} to {pos}."), { piece: name(p), pos: here });
  lineText.innerHTML = `<b>${esc(fill(t("Move {n} of {all}:"), { n: line.step, all: line.moves.length }))}</b>${SP}` +
    `${ntm(pos, m, line.replay ? line.step - 1 : null)} ${esc(cap(s))}`;
  linePrev.disabled = line.step <= 1;
  lineNext.disabled = line.step >= line.moves.length;
  draw();
}
function endLine() {
  if (!line) return;
  line = null;
  draw();
  trayClose("line");  // back to the hint, one tap from playing it
}
linePrev.addEventListener("click", () => { if (line && line.step > 1) { line.step--; lineStep(); if (linePrev.disabled) lineNext.focus(); } });
lineNext.addEventListener("click", () => { if (line && line.step < line.moves.length) { line.step++; lineStep(); if (lineNext.disabled) linePrev.focus(); } });
$("line-end").addEventListener("click", endLine);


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
    loading3d = import("./play3d.js?v=c803cf4ee7").then(m => m.start(box, {
      root: ROOT, reduced: REDUCE.matches, onTap: (x, y) => choose(x, y, false), onFrame: numbers,
      onProgress: f => { note.textContent = fill(t("Loading the 3D board: {p}%"), { p: Math.round(f * 100) }); },
    })).then(v => { view3d = v; v.draw(marks()); note.hidden = true; return v; }, e => { note.hidden = true; loading3d = null; throw e; });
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
    remember("2d");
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
styleBtns.forEach(b => b.addEventListener("click", () => setStyle(b.dataset.style)));

build();
advisor.init({
  t, fill, esc, cap, en: EN, hans: HANS, name, where, you: () => you, announce,
  advisor: side => (words() ? W.pieces[side].advisor : side === "red" ? "仕" : "士"),
  top: side => top({ side, kind: "advisor" }),
  open: (kind, el, onClose) => trayOpen(kind, el, onClose), close: kind => trayClose(kind),
}, () => draw());
preview();
try { if (localStorage.getItem(STYLE) === "3d") setStyle("3d"); } catch (e) { /* private mode: 2D */ }
setup.addEventListener("change", preview);
setup.addEventListener("submit", start);
hintBtn.addEventListener("click", () => { if (yourTurn()) { say(`<p class="turn"><span class="spin" aria-hidden="true"></span>${esc(t("Looking for a good move…"))}</p>`); ask("hint"); } });
backBtn.addEventListener("click", back);
newBtn.addEventListener("click", again);
trayEl.appendChild(moreBtn);
addEventListener("resize", fitHome);
// a game this tab was playing (before a change of language) carries on, once the record's words are in
fetch(ROOT + "data/set.json").then(r => r.json()).then(d => {
  DATA = d;
  words();
  const k = !started && kept();
  if (k) {
    setup.elements.side.value = k.you;
    setup.elements.level.value = k.level;
    start(null, k.moves);
  } else if (started) record();
}).catch(() => {});
fetch(ROOT + "data/move-guide.json").then(r => r.json()).then(g => { GUIDE = g; }).catch(() => {});
