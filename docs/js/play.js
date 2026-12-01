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
import { analyse, capture, current, fromIccs, iccs, inCheck, legal, move, notation, opening, other, outcome, pieceAt, takeBack, toMove } from "./moves.js?v=b5fda53e1f";
import { EN, LANG, MARK, NAME, NUM, REDUCE, ROOT, SVG, X, Y, arrow, cap, esc, fill, grid, t, top } from "./try-moves.js?v=ddf135441f";
import { ideasOfChoice } from "./advise.js?v=ce99ab5fdc";
import * as advisor from "./advisor.js?v=fd8ccf7a50";

const HANS = LANG === "zh-Hans";
const ZH_LANG = HANS ? "zh-Hans" : "zh-Hant";
const $ = id => document.getElementById(id);
const field = $("field"), setup = $("setup"), playing = $("playing"), statusEl = $("status"), movesEl = $("moves");
const hintBtn = $("hint"), backBtn = $("back"), newBtn = $("new"), who = $("who");
const HOME_ICON = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9.5L10 4l7 5.5"/><path d="M5 8.5V16h10V8.5"/></svg>';
const THINK_MIN = 450;    // ms: the computer's move appears no sooner, so the reader sees it arrive
const BLUNDER = 60;       // in the engine's units (a horse is about 90): a move that gives away this much gets a note

// the words of the move record, in the page's script; the pieces' characters come from data/set.json
const WORDS = HANS
  ? { forward: "进", back: "退", across: "平", front: "前", middle: "中", rear: "后" }
  : { forward: "進", back: "退", across: "平", front: "前", middle: "中", rear: "後" };
let W = null, DATA = null;

// --- the game's state ---------------------------------------------------------------------------------------------
// every piece carries a uid through the game (moves.js keeps whatever else a piece holds), so a moved piece slides
const fresh = () => ({ positions: [opening().map((p, i) => ({ ...p, uid: i }))], moves: [] });
let game = fresh(), you = "red", level = "learning", started = false;
let selected = null;     // {x, y} of the reader's piece whose moves are shown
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

/** The move record's words, once data/set.json is in. */
function words() {
  if (W || !DATA) return W;
  const pieces = { red: {}, black: {} };
  for (const p of DATA.pieces) for (const side of ["red", "black"]) pieces[side][p.id] = HANS ? p[side].simp : p[side].trad;
  W = { pieces, files: { red: [..."一二三四五六七八九"], black: [..."123456789"] }, count: [..."一二三四五"], ...WORDS };
  return W;
}
const written = (ply, m) => (words() ? notation(game.positions[ply], m, W) : iccs(m));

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
      arrows: line.moves.slice(0, line.step).map((m, i) => ({ from: m.from, x: m.x, y: m.y, why: "line", n: i + 1 })) };
  }
  const pos = current(game), side = toMove(game), a = selected ? analyse(pos, selected.x, selected.y) : null;
  const g = started && inCheck(pos, side) ? pos.find(p => p.side === side && p.kind === "general") : null;
  return {
    you, pieces: pos, selected,
    moves: a ? a.moves.map(m => ({ x: m.x, y: m.y, capture: !!m.capture })) : [],
    crosses: a ? a.blocked.filter(b => b.why === "check" || b.why === "face").map(b => ({ x: b.x, y: b.y, onPiece: !!pieceAt(pos, b.x, b.y) })) : [],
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
  if (s.selected) {
    lo += `<g class="sel" ${at(s.selected.x, s.selected.y)}><circle class="halo" r="54"/><circle class="gap" r="47"/></g>`;
    for (const m of s.moves) if (m.capture) hi += MARK.target(vx(m.x), vy(m.y)); else lo += MARK.ring(vx(m.x), vy(m.y));
    for (const c of s.crosses) if (c.onPiece) hi += MARK.cross(vx(c.x), vy(c.y), true); else lo += MARK.cross(vx(c.x), vy(c.y), false);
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
  advisor.place();
}

// a line's numbers in 3D, laid over the model halfway along each arrow (in 2D the drawing carries them)
function numbers() {
  const box = field.querySelector(".line-nums");
  if (!line || !view3d || !field.classList.contains("is3d")) { if (box.firstChild) box.innerHTML = ""; return; }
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
  const pos = current(game), a = selected ? analyse(pos, selected.x, selected.y) : null;
  hits.setAttribute("aria-label", flip()
    ? t("The board, black at the bottom. Files count from black's right, ranks from black's side.")
    : t("The board, red at the bottom. Files count from red's right, ranks from red's side."));
  for (const b of hits.children) {
    const x = +b.dataset.x, y = +b.dataset.y, p = pieceAt(pos, x, y), here = where(x, y);
    const m = a && a.moves.find(q => q.x === x && q.y === y);
    let s = m ? (m.capture ? fill(t("Capture the {piece} on {pos}"), { piece: name(m.capture), pos: here }) : fill(t("Move to {pos}"), { pos: here }))
      : p ? cap(fill(t("{piece} on {pos}"), { piece: name(p), pos: here })) : cap(here);
    if (selected && selected.x === x && selected.y === y) s += t(", chosen");
    b.setAttribute("aria-label", s);
    b.style.left = `${X(vx(x)) / 9.2}%`;
    b.style.top = `${Y(vy(y)) / 11.36}%`;
    b.tabIndex = focusAt.x === x && focusAt.y === y ? 0 : -1;
  }
  hits.setAttribute("aria-disabled", String(!yourTurn()));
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

function choose(x, y, keyboard) {
  if (moving) return;  // the board is changing style: a tap waits for it to finish
  if (line) { endLine(); return; }  // a tap on the board brings the game back
  focusAt = { x, y };
  if (!yourTurn()) { draw(); return; }
  const pos = current(game), p = pieceAt(pos, x, y);
  if (selected && legal(game, selected.x, selected.y, x, y)) return yours(selected.x, selected.y, x, y, keyboard);
  if (p && p.side === you && !(selected && selected.x === x && selected.y === y)) {
    selected = { x, y };
    draw();
    tellChoice(p);
    teachChoice(p);
  } else {
    selected = null;
    draw();
  }
  if (keyboard) focusPoint();
}

function tellChoice(p) {
  const a = analyse(current(game), p.x, p.y), n = a.moves.length;
  const crosses = a.blocked.filter(b => b.why === "check" || b.why === "face");
  let s = cap(fill(t("{piece} on {pos}"), { piece: name(p), pos: where(p.x, p.y) })) + (EN ? ": " : "：") +
    (n === 0 ? t("it has no legal move.") : n === 1 ? t("one point it can move to.") : fill(t("{n} points it can move to."), { n }));
  if (crosses.some(b => b.why === "face")) s += " " + t("A cross: there the two generals would face each other.");
  else if (crosses.length) s += " " + t("A cross: moving there would leave your general in check.");
  say(esc(s));
}

function yours(fx, fy, x, y, keyboard) {
  const m = { from: { x: fx, y: fy }, x, y }, ply = game.moves.length, text = describe(ply, m);
  quiet();
  game = move(game, fx, fy, x, y);
  selected = null;
  shown = null;
  better = null;
  focusAt = { x, y };
  draw();
  if (keyboard) focusPoint();
  record();
  after(text, true);
}

// --- the computer's turn --------------------------------------------------------------------------------------------
function engine() {
  if (!worker) {
    worker = new Worker(new URL("./play-worker.js?v=eabbb9587f", import.meta.url));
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
function describe(ply, m) {
  const pos = game.positions[ply], p = pieceAt(pos, m.from.x, m.from.y), q = pieceAt(pos, m.x, m.y);
  const s = q ? fill(t("{piece} takes the {taken} on {pos}."), { piece: name(p), taken: name(q), pos: where(m.x, m.y) })
    : fill(t("{piece} to {pos}."), { piece: name(p), pos: where(m.x, m.y) });
  return nt(written(ply, m)) + " " + esc(cap(s));
}

const say = html => { statusEl.innerHTML = html; };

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
    html += `<p class="better">${esc(cost)}${SP}${esc(t("A better one was"))}${SP}${nt(written(better.ply, better.m))}` +
      `${EN ? " (" : "（"}${esc(fill(t("{piece} to {pos}"), { piece: name(p), pos: where(better.m.x, better.m.y) }))}${EN ? ")" : "）"}${EN ? ". " : "。"}` +
      `${esc(t("Take back to try it."))}</p>`;
  }
  if (!end) html += `<p class="turn">${side === you ? esc(t("Your move.")) : `<span class="spin" aria-hidden="true"></span>${esc(t("The computer is thinking…"))}`}</p>`;
  say(html);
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

function hinted(m) {
  selected = { x: m.from.x, y: m.from.y };
  shown = { m, why: "hint" };
  advisor.hide();
  if (line) { line = null; lineBox.hidden = true; }  // a new hint replaces a line on show
  draw();
  const why = advOn() ? advisor.explain(current(game), m) : [];
  say(`<p class="hintline">${esc(t("Hint:"))}${SP}${describe(game.moves.length, m)}` +
    (why.length ? `<span class="hintwhy">${why.map(esc).join(SP)}</span>` : "") + "</p>" +
    (advOn() ? `<button type="button" class="btn line small" id="show-line"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 15l4-4 3 3 7-7"/><path d="M12.5 7H17v4.5"/></svg>${esc(t("Show the line"))}</button>` : "") +
    `<p class="turn">${esc(t("Your move."))}</p>`);
  const b = $("show-line");
  if (b) b.addEventListener("click", () => showLine(m, b));
  controls();
}

// the moves so far, a numbered row per pair
function record() {
  let html = "";
  for (let i = 0; i < game.moves.length; i += 2) {
    const a = nt(written(i, game.moves[i])), b = game.moves[i + 1] ? nt(written(i + 1, game.moves[i + 1])) : "";
    html += `<li><span class="r">${a}</span><span class="b">${b}</span></li>`;
  }
  movesEl.innerHTML = html;
  movesEl.scrollTop = movesEl.scrollHeight;
}

// with black, the computer's first move is never taken back: there would be nothing of the reader's to undo
const floor = () => (you === "black" ? 1 : 0);

function controls() {
  hintBtn.disabled = !yourTurn();
  backBtn.disabled = game.moves.length <= floor();
  hits.setAttribute("aria-disabled", String(!yourTurn()));
}

// --- the keyboard ---------------------------------------------------------------------------------------------------
function focusPoint() {
  const b = hits.querySelector(`button[data-x="${focusAt.x}"][data-y="${focusAt.y}"]`);
  if (b) { for (const c of hits.children) c.tabIndex = c === b ? 0 : -1; b.focus({ preventScroll: true }); }
}

function onKey(e) {
  if (e.key === "Escape" && (advisor.open() || line)) { if (!advisor.open()) endLine(); return; }  // the note closes first
  const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (step) {
    e.preventDefault();
    const nx = Math.min(8, Math.max(0, vx(focusAt.x) + step[0])), ny = Math.min(9, Math.max(0, vy(focusAt.y) + step[1]));
    focusAt = { x: vx(nx), y: vy(ny) };  // the view is its own inverse
    focusPoint();
  } else if (e.key === "Escape" && selected) {
    selected = null;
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
  focusAt = { x: 4, y: flip() ? 0 : 9 };
  draw();
  showAdv();
}

function start(e) {
  e.preventDefault();
  you = setup.elements.side.value;
  level = setup.elements.level.value;
  started = true;
  $("game").classList.add("on");
  setup.hidden = true;
  playing.hidden = false;
  who.textContent = fill(t("You play {side}, against the computer at {level}."), { side: SIDE_NAME[you], level: LEVEL_NAME[level] });
  preview();
  record();
  engine().postMessage({ warm: true });  // the worker and its opening book load now, behind the reader's first move
  $("game").scrollIntoView({ block: "start", behavior: REDUCE.matches ? "auto" : "smooth" });
  focusPoint();
  if (you === "red") { say(`<p class="turn">${esc(t("Your move. Red moves first: tap one of your pieces."))}</p>`); controls(); }
  else { say(`<p class="turn"><span class="spin" aria-hidden="true"></span>${esc(t("The computer is thinking…"))}</p>`); ask("move"); }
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
  $("game").classList.remove("on");
  setup.hidden = false;
  playing.hidden = true;
  preview();
  setup.querySelector("input:checked").focus({ preventScroll: true });
}

// --- the advisor ---------------------------------------------------------------------------------------------------
// On at Learning and off at the other levels until the reader sets the switch, which is then kept.
const ADV = "xq-play-advisor";
const advBtns = [...document.querySelectorAll("[data-adv]")], ideasRow = $("ideas-row"), ideasNote = $("ideas-note");
let advChoice = null;
try { advChoice = localStorage.getItem(ADV); } catch (e) { /* private mode: by level */ }
const advOn = () => (advChoice ? advChoice === "on" : (started ? level : setup.elements.level.value) === "learning");
function showAdv() {
  advBtns.forEach(b => b.setAttribute("aria-pressed", String((b.dataset.adv === "on") === advOn())));
  ideasRow.hidden = !advOn();
}
function setAdv(v) {
  advChoice = v;
  try { localStorage.setItem(ADV, v); } catch (e) { /* private mode: not kept */ }
  showAdv();
  if (!advOn()) { advisor.hide(); return; }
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
  advisor.hide();
  if (line) { line = null; lineBox.hidden = true; }
}

// the reader's turn: the most urgent warning the engine bears out, else an idea the board shows, else nothing
function advise() {
  const n = ++adviceN, ply = game.moves.length;
  if (!advOn() || !yourTurn() || toldAt === ply) return;
  const ws = advisor.warnings(current(game), game.moves[ply - 1] || null), claims = ws.flatMap(w => w.claims);
  // the first warning whose claims the engine bears out (as many as it needs), unless it was said at the last turn
  const speak = ok => {
    if (n !== adviceN || !yourTurn() || line || !advOn() || toldAt === ply) return;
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
  ideasNote.textContent = t("Each idea will show again the next time it comes up.");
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
    advisor.hide();
    line = { ply, positions: g.positions.slice(ply), moves: ms, step: 1 };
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
    `${nt(words() ? notation(pos, m, W) : iccs(m))} ${esc(cap(s))}`;
  linePrev.disabled = line.step <= 1;
  lineNext.disabled = line.step >= line.moves.length;
  draw();
}
function endLine() {
  if (!line) return;
  const had = lineBox.contains(document.activeElement);
  line = null;
  lineBox.hidden = true;
  draw();
  if (had) { const b = $("show-line"); if (b) b.focus({ preventScroll: true }); else focusPoint(); }
}
linePrev.addEventListener("click", () => { if (line && line.step > 1) { line.step--; lineStep(); if (linePrev.disabled) lineNext.focus(); } });
lineNext.addEventListener("click", () => { if (line && line.step < line.moves.length) { line.step++; lineStep(); if (lineNext.disabled) linePrev.focus(); } });
$("line-end").addEventListener("click", endLine);
lineBox.addEventListener("keydown", e => { if (e.key === "Escape") endLine(); });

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
    loading3d = import("./play3d.js?v=70cf68cc45").then(m => m.start(box, {
      root: ROOT, reduced: REDUCE.matches, onTap: (x, y) => choose(x, y, false), onFrame: () => { numbers(); advisor.place(); },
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
// one column (the board above the panel, as on a phone): the advisor's note sits under the board, not on it
const ONE_COLUMN = matchMedia("(max-width: 900px)");
advisor.init({
  t, fill, esc, cap, en: EN, hans: HANS, name, where, you: () => you, at: pointAt, docked: () => ONE_COLUMN.matches,
  advisor: side => (words() ? W.pieces[side].advisor : side === "red" ? "仕" : "士"),
  top: side => top({ side, kind: "advisor" }),
  spacing: () => { const a = pointAt(0, 4), b = pointAt(0, 5); return Math.hypot(a.x - b.x, a.y - b.y); },
}, field, () => draw());
ONE_COLUMN.addEventListener("change", () => advisor.place());
advisor.closing(focusPoint);
preview();
try { if (localStorage.getItem(STYLE) === "3d") setStyle("3d"); } catch (e) { /* private mode: 2D */ }
setup.addEventListener("change", preview);
setup.addEventListener("submit", start);
hintBtn.addEventListener("click", () => { if (yourTurn()) { say(`<p class="turn"><span class="spin" aria-hidden="true"></span>${esc(t("Looking for a good move…"))}</p>`); ask("hint"); } });
backBtn.addEventListener("click", back);
newBtn.addEventListener("click", again);
fetch(ROOT + "data/set.json").then(r => r.json()).then(d => { DATA = d; words(); if (started) record(); }).catch(() => {});
