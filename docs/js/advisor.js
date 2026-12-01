// The advisor on the play page (play.html, js/play.js): the reader's own advisor piece (仕 for red, 士 for black)
// speaks in a small note, and while it's open the board marks the pieces it talks about (marks(): the piece in danger
// and what attacks it, the capture to make, the piece on a horse's leg and the jump it stops), on both boards. Where
// the page is one column (a phone), the note sits under the board, pointing up at its piece's file, so the board stays
// whole; beside the board, it floats over the board near its point but never over a piece it names, and docks under
// the board when there's no such place. It never blocks the board (taps around it still play), closes on Escape or its
// ×, and its line goes to a polite live region. What it says comes from advise.js (the rules); a material claim is said
// only when the engine agrees (play.js asks the worker). Every sentence goes through t() with a literal string,
// translated in data/i18n/zh-Hant.json "js" (tests/moves.test.mjs checks every one).
import { answers, checkers, effects, emptyCannon, fork, horseCannonMate, ideaMarks, inDanger, mateThreat, winningCaptures, worth } from "./advise.js?v=ce99ab5fdc";
import { allMoves, analyse, other, pieceAt } from "./moves.js?v=b5fda53e1f";

// what play.js hands over: t, fill, esc, cap, en, hans, name(p), where(x, y), you(), advisor(side) (its character),
// top(side) (its piece top), at(x, y) (a point's centre in the page's pixels), spacing() (px between two points),
// docked() (whether the page is one column, so the note goes under the board)
let C = null;
let box = null, dock = null, live = null, note = null, anchor = null, keep = [], shows = null;
let changed = () => {};

/** Set up: ctx from play.js; board: the board's field; redraw(): draws the board again when its marks change. */
export function init(ctx, board, redraw) {
  C = ctx;
  box = board;
  changed = redraw;
  dock = document.createElement("div");
  dock.className = "adv-dock";
  live = document.createElement("p");
  live.className = "sr";
  live.setAttribute("aria-live", "polite");
  box.after(dock, live);
  document.addEventListener("keydown", e => { if (e.key === "Escape" && note) close(); });
}

const t = s => C.t(s);
const num = v => String(v).replace(".5", "½");
const NONE = { rings: [], squares: [], targets: [], arrows: [], crosses: [] };

// --- the note -----------------------------------------------------------------------------------------------------
/**
 * Show a note about the point (x, y): line (text), more (HTML behind "Why?"), title (HTML, for an idea), link {href,
 * text}; marks: what the board shows while it's open ({rings, targets, arrows, crosses}, with `more` for what shows
 * once "Why?" is open); avoid: points to keep clear when it floats. It replaces any note already up.
 */
export function show({ x, y, avoid = [], line, more = "", title = "", link = null, marks = NONE }) {
  drop();
  const side = C.you(), who = C.fill(t("Your advisor, {name}"), { name: C.advisor(side) });
  note = document.createElement("aside");
  note.className = "adv";
  note.setAttribute("aria-label", who);
  note.innerHTML = `<div class="adv-head"><img src="${C.top(side)}" alt="" width="36" height="36">` +
    `<span class="adv-who">${C.esc(who)}</span>` +
    `<button type="button" class="adv-x" aria-label="${C.esc(t("Close"))}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg></button></div>` +
    (title ? `<p class="adv-title">${title}</p>` : "") +
    `<p class="adv-line">${C.esc(line)}</p>` +
    (more ? `<button type="button" class="adv-why" aria-expanded="false">${C.esc(t("Why?"))}</button><div class="adv-more" hidden>${more}</div>` : "") +
    (link ? `<a class="adv-link" href="${link.href}">${C.esc(link.text)}</a>` : "");
  box.appendChild(note);
  note.querySelector(".adv-x").addEventListener("click", close);
  const why = note.querySelector(".adv-why");
  if (why) why.addEventListener("click", () => {
    const m = note.querySelector(".adv-more"), opening = m.hidden;
    m.hidden = !opening;
    why.setAttribute("aria-expanded", String(opening));
    changed();  // the board shows what "Why?" names, and the note finds its place again
  });
  anchor = { x, y };
  keep = avoid;
  shows = marks;
  changed();
  const said = (title ? note.querySelector(".adv-title").textContent + (C.en ? ". " : "：") : "") + line;
  live.textContent = "";
  requestAnimationFrame(() => { live.textContent = said; });
}

/**
 * What the board marks while a note is open, or null: {rings, squares, targets, arrows, crosses}, in the guide's marks
 * plus one of the advisor's own: squares, pieces in the way; targets, pieces that can be taken; crosses, points not
 * allowed; rings (dashed), other pieces the note names. arrows carry `why`: "path" (dotted: an attack, or a move a
 * rule stops) or "capture" (the hint's arrow: a capture to make).
 */
export function marks() {
  if (!note || !shows) return null;
  const why = note.querySelector(".adv-why"), more = why && why.getAttribute("aria-expanded") === "true" && shows.more;
  const pick = k => [...(shows[k] || []), ...((more && more[k]) || [])];
  return { rings: pick("rings"), squares: pick("squares"), targets: pick("targets"), arrows: pick("arrows"), crosses: pick("crosses") };
}

let onClose = () => {};
/** f(): called when the reader closes a note that had the focus, to put the focus back on the board. */
export function closing(f) { onClose = f; }
function close() {
  const had = note && note.contains(document.activeElement);
  hide();
  if (had) onClose();
}
function drop() {
  if (note) note.remove();
  note = null;
  anchor = null;
  shows = null;
}
/** Close the note, and draw the board without its marks. */
export function hide() {
  const was = !!note;
  drop();
  if (was) changed();
}
export const open = () => !!note;

// Where the note goes. On one column it docks under the board, its pointer over its piece's file. Beside the board it
// floats as near its point as it can without covering a piece it names (the point, the pieces it marks), and covering
// as few of the points to keep clear as it can; where every place covers a piece it names, it docks under the board.
// Called whenever the board is drawn (and, in 3D, at each frame).
export function place() {
  if (!note || !anchor) return;
  const b = box.getBoundingClientRect(), p = C.at(anchor.x, anchor.y), gap = C.spacing() * 0.55, pad = 6;
  const toDock = () => {
    if (note.parentNode !== dock) { const f = note.contains(document.activeElement) && document.activeElement; dock.appendChild(note); if (f) f.focus({ preventScroll: true }); }
    note.classList.add("docked");
    note.style.left = note.style.top = note.style.width = "";
    const d = dock.getBoundingClientRect();
    note.style.setProperty("--px", `${Math.round(Math.max(18, Math.min(d.width - 18, p.x - d.left)))}px`);
  };
  if (C.docked()) return toDock();
  const w = Math.min(300, b.width - 2 * pad);
  if (note.parentNode !== box) box.appendChild(note);
  note.classList.remove("docked");
  note.style.width = `${w}px`;
  const h = note.offsetHeight, px = p.x - b.left, py = p.y - b.top;
  const m = marks() || NONE;
  const named = [anchor, ...m.rings, ...m.squares, ...m.targets, ...m.arrows.map(a => a.from), ...m.arrows];
  const local = q => { const c = C.at(q.x, q.y); return { x: c.x - b.left, y: c.y - b.top }; };
  const must = named.map(local), clear = keep.map(local);
  const cx = x => Math.max(pad, Math.min(b.width - w - pad, x));
  const hits = (x, y, list) => list.filter(k => Math.hypot(Math.max(x - k.x, 0, k.x - (x + w)), Math.max(y - k.y, 0, k.y - (y + h))) < gap).length;
  let best = null, least = Infinity;
  for (const x of new Set([px - w / 2, px + gap, px - gap - w, 0, b.width].map(cx))) {
    for (let y = pad; y <= b.height - h - pad; y += 4) {
      if (hits(x, y, must)) continue;
      const score = hits(x, y, clear) * 1e5 + Math.hypot(x + w / 2 - px, y + h / 2 - py);
      if (score < least) { least = score; best = [x, y]; }
    }
  }
  if (!best) return toDock();
  note.style.left = `${Math.round(best[0])}px`;
  note.style.top = `${Math.round(best[1])}px`;
}

// --- what it says ---------------------------------------------------------------------------------------------------
const nm = p => C.name(p);
const at = p => C.where(p.x, p.y);
function and(items) {
  if (!C.en) return items.join("、");
  return items.length < 3 ? items.join(" and ") : `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}
const pieces = list => and(list.map(p => C.fill(t("the {piece} on {pos}"), { piece: nm(p), pos: at(p) })));
const pt = q => ({ x: q.x, y: q.y });
const path = (from, to) => ({ from: pt(from), x: to.x, y: to.y, why: "path" });
const values = () => `<p class="adv-small">${C.esc(t("Counting as the guide does: chariot 9, cannon 4½, horse 4, advisor and elephant 2, soldier 1, or 2 across the river."))}</p>`;

/**
 * What the advisor could warn about on the reader's turn, most urgent first: [{kind, x, y, avoid, line, more, marks,
 * claims, need}]. kind: danger, capture, check, mate or fork; marks: what the board shows while it's open.
 * claims: the material claims the engine must confirm ({side, move, net}, for play-worker.js), of which `need` must be
 * confirmed before the warning is said; none for what the rules alone show (check, a mate threat).
 * 1. a piece of the reader's the other side can take at a profit; 2. a capture that wins; 3. what the computer's last
 * move threatens: check, checkmate next move, or two pieces at once. A few of each of the first two, so one the engine
 * doesn't confirm can give way to the next.
 */
export function warnings(pos, last) {
  const you = C.you(), opp = other(you), out = [];
  const chk = checkers(pos, you);
  if (!chk.length) {
    for (const d of inDanger(pos, you).slice(0, 3)) {
      const a = d.attackers[0], p = d.piece, goes = analyse(pos, p.x, p.y).moves.map(m => ({ x: m.x, y: m.y }));
      let line, more, guards = [];
      if (!d.defenders.length) {
        line = C.fill(t("Your {piece} on {pos} can be taken for nothing."), { piece: nm(p), pos: at(p) });
        more = C.fill(t("The {attacker} on {from} can take it, and none of your pieces could take back."), { attacker: nm(a), from: at(a) });
      } else if (worth(a) < worth(p)) {
        line = C.fill(t("Your {piece} on {pos} is attacked by a piece worth less."), { piece: nm(p), pos: at(p) });
        more = C.fill(t("If the {attacker} takes it and you take back with the {defender}, you give a piece worth about {a} for one worth about {b}."),
          { attacker: nm(a), defender: nm(d.defenders[0]), a: num(worth(p)), b: num(worth(a)) });
        guards = [d.defenders[0]];
      } else {
        line = C.fill(t("Your {piece} on {pos} is attacked, and trading on that point would cost you."), { piece: nm(p), pos: at(p) });
        more = C.fill(t("{attackers} can take it, and {defenders} can take back. Counting the trades through, you come out about {n} behind."),
          { attackers: C.cap(pieces(d.attackers)), defenders: pieces(d.defenders), n: num(d.loss) });
        guards = d.defenders;
      }
      // the piece in danger, a path from each piece that can take it, and (once "Why?" names them) its guards
      const marks = { ...NONE, targets: [pt(p)], arrows: d.attackers.map(q => path(q, p)), more: { rings: guards.map(pt) } };
      out.push({ kind: "danger", x: p.x, y: p.y, avoid: goes, line, more: `<p>${C.esc(more)}</p>${values()}`, marks,
        claims: [{ side: opp, move: { from: { x: a.x, y: a.y }, x: p.x, y: p.y }, net: d.loss }], need: 1 });
    }
    for (const w of winningCaptures(pos, you).slice(0, 3)) {
      const line = C.fill(t("Your {piece} can take the {target} on {pos}."), { piece: nm(w.piece), target: nm(w.target), pos: at(w.target) });
      const more = !w.recapturers.length
        ? t("Nothing of the computer's could take back, so it would be yours for nothing.")
        : C.fill(t("If the {recapturer} takes back, you still come out about {n} ahead."), { recapturer: nm(w.recapturers[0]), n: num(w.gain) });
      // the capturing piece, the capture, the target; and (once "Why?" names it) what could take back
      const marks = { ...NONE, rings: [pt(w.piece)], targets: [pt(w.target)], arrows: [{ ...path(w.piece, w.target), why: "capture" }],
        more: { rings: w.recapturers.slice(0, 1).map(pt) } };
      out.push({ kind: "capture", x: w.target.x, y: w.target.y, avoid: [], line, more: `<p>${C.esc(more)}</p>${values()}`, marks,
        claims: [{ side: you, move: w.move, net: w.gain }], need: 1 });
    }
  }
  if (chk.length) {
    const g = pos.find(p => p.side === you && p.kind === "general"), c = chk[0], can = answers(pos, you), ways = [];
    if (can.general) ways.push(t("move your general"));
    if (can.take) ways.push(C.fill(t("take the {piece}"), { piece: nm(c) }));
    if (can.block) ways.push(t("put a piece in the way"));
    if (can.screen) ways.push(t("move the cannon's screen out of its line"));
    out.push({ kind: "check", x: c.x, y: c.y, avoid: [], claims: [], need: 0, marks: { ...NONE, arrows: chk.map(q => path(q, g)) },
      line: C.fill(t("Check from the {piece} on {pos}."), { piece: nm(c), pos: at(c) }),
      more: ways.length ? `<p>${C.esc(C.fill(t("Your move must end the check. You can {ways}."), { ways: and(ways) }))}</p>` : "" });
  } else {
    const mt = mateThreat(pos, you);
    if (mt) {
      const g = pos.find(p => p.side === you && p.kind === "general");
      out.push({ kind: "mate", x: mt.from.x, y: mt.from.y, avoid: [], claims: [], need: 0,
        marks: { ...NONE, rings: [pt(mt.piece), pt(g)], arrows: [path(mt.from, mt)] },
        line: C.fill(t("The {piece} on {pos} threatens checkmate next move."), { piece: nm(mt.piece), pos: at(mt.piece) }),
        more: `<p>${C.esc(C.fill(t("If nothing changes, it moves to {pos} and your general has no way out."), { pos: C.where(mt.x, mt.y) }))}</p>` });
    }
    // a fork: said only when the engine bears out taking at least two of the pieces it attacks
    const f = last && fork(pos, last.x, last.y);
    if (f && f.piece.side === opp) {
      const n = f.targets.length, line = n === 2 ? t("The {piece} on {pos} attacks two of your pieces at once.")
        : n === 3 ? t("The {piece} on {pos} attacks three of your pieces at once.") : t("The {piece} on {pos} attacks {n} of your pieces at once.");
      out.push({ kind: "fork", x: f.piece.x, y: f.piece.y, avoid: [],
        marks: { ...NONE, targets: f.targets.map(pt), arrows: f.targets.map(q => path(f.piece, q)) },
        claims: f.targets.map((q, i) => ({ side: opp, move: { from: { x: f.piece.x, y: f.piece.y }, x: q.x, y: q.y }, net: f.nets[i] })), need: 2,
        line: C.fill(line, { piece: nm(f.piece), pos: at(f.piece), n }),
        more: `<p>${C.esc(C.fill(t("It can take {targets} next."), { targets: pieces(f.targets) }))}</p>` });
    }
  }
  return out;
}

/** What a hinted move does, as sentences, each a rule fact about the move (advise.js effects). */
export function explain(pos, m) {
  const e = effects(pos, m), p = pieceAt(pos, m.from.x, m.from.y), out = [];
  if (e.escapes) out.push(t("It gets your general out of check."));
  const freed = e.saves.find(d => d.how === "takes");
  if (freed) out.push(C.fill(t("It takes the {piece}, which was attacking your {target}."), { piece: nm(e.captures), target: nm(freed.piece) }));
  else if (e.captures) out.push(C.fill(t("It takes the {piece}."), { piece: nm(e.captures) }));
  if (e.check) out.push(t("It gives check."));
  if (e.rescues) out.push(C.fill(t("It moves your {piece}, which was attacked, where nothing can take it."), { piece: nm(p) }));
  for (const d of e.saves.filter(q => q !== freed).slice(0, 2)) {
    out.push(C.fill(d.how === "guards" ? t("It guards your {piece}, which was attacked.") : t("After it, nothing attacks your {piece}."), { piece: nm(d.piece) }));
  }
  if (e.attacks.length) out.push(C.fill(t("It attacks {targets}."), { targets: and(e.attacks.slice(0, 2).map(q => C.fill(t("the {piece}"), { piece: nm(q) }))) }));
  for (const b of e.blocks.slice(0, 2)) {
    if (b.why === "leg") out.push(C.fill(t("It stands on the {piece}'s leg, so that horse can't jump past it."), { piece: nm(b.piece) }));
    else if (b.why === "eye") out.push(C.fill(t("It stands on the {piece}'s eye, so that elephant can't move past it."), { piece: nm(b.piece) }));
    else out.push(C.fill(t("It stands in the {piece}'s line to your {target}."), { piece: nm(b.piece), target: nm(b.from[0]) }));
  }
  if (e.openFile) out.push(t("It puts the chariot on a file with nothing ahead of it."));
  if (e.crosses) out.push(p.kind === "soldier" ? t("It crosses the river, so the soldier can step sideways from now on.") : t("It crosses the river."));
  return out;
}

// --- ideas, told once each ------------------------------------------------------------------------------------------
const SEEN = "xq-advisor-seen";
const read = () => { try { return new Set(JSON.parse(localStorage.getItem(SEEN) || "[]")); } catch (e) { return new Set(); } };
const told = new Set();  // this visit's, for a browser that keeps nothing
export const seen = id => told.has(id) || read().has(id);
export function markSeen(id) {
  told.add(id);
  try { const s = read(); s.add(id); localStorage.setItem(SEEN, JSON.stringify([...s])); } catch (e) { /* not kept */ }
}
export function resetSeen() {
  told.clear();
  try { localStorage.removeItem(SEEN); } catch (e) { /* nothing kept */ }
}

const card = id => `guide.html#${id}`;  // the guide in the page's own language, beside it
const term = (id, text) => `<span class="term" data-term="${id}">${C.esc(text)}</span>`;
const guideCard = kind => ({ href: card(kind), text: {
  general: t("The general in the guide"), advisor: t("The advisor in the guide"), elephant: t("The elephant in the guide"),
  horse: t("The horse in the guide"), cannon: t("The cannon in the guide"), soldier: t("The soldier in the guide") }[kind] });
const rules = () => ({ href: card("play"), text: t("The rules in the guide") });

/** An idea's note: {title (HTML), line, link}; p: the piece it's about, if any. */
export function idea(id, p) {
  switch (id) {
    case "leg": return { title: C.esc(t("A horse's leg")), link: guideCard("horse"),
      line: t("A horse steps one point straight, then one diagonally. A piece on that first point, of either side, stops the jump past it.") };
    case "eye": return { title: C.esc(t("An elephant's eye")), link: guideCard("elephant"),
      line: t("The point in the middle of an elephant's move is its eye. A piece there, of either side, stops that move.") };
    case "river": return { title: C.esc(t("Elephants stay home")), link: guideCard("elephant"),
      line: t("An elephant never crosses the river, so it has no move to the far bank.") };
    case "palace": return { title: term("palace", t("The palace")), link: guideCard(p && p.kind === "advisor" ? "advisor" : "general"),
      line: t("The general and the advisors never leave the palace, the box of nine points with the X.") };
    case "face": return { title: term("face-off", t("The generals may not face each other")), link: guideCard("general"),
      line: t("No move may leave the two generals on one file with nothing between them. A cross marks a point where they would.") };
    case "screen": return { title: C.esc(t("The cannon's screen")), link: guideCard("cannon"),
      line: t("A cannon captures by jumping exactly one piece, of either side, onto the piece behind it. With none or two between, it can't.") };
    case "sideways": return { title: C.esc(t("Across the river")), link: guideCard("soldier"),
      line: t("Once a soldier has crossed the river it may step sideways as well as forward. It never steps back.") };
    case "empty": return { title: C.esc(t("A cannon facing the general")), link: guideCard("cannon"),
      line: C.fill(t("Nothing stands between the {piece} and the other general. Once any piece steps in between, the cannon gives check over it."), { piece: p ? nm(p) : "" }) };
    case "ma-hou-pao": return { title: term("ma-hou-pao", C.hans ? "马后炮" : "馬後炮"), link: { href: card("strategy"), text: t("First strategy in the guide") },
      line: t("The horse-and-cannon mate: the cannon checks over its own horse, and the general has no way out.") };
    case "perpetual": return { title: term("perpetual-check", t("Perpetual check")), link: rules(),
      line: t("Checking on every move round the same positions is forbidden. The side giving the checks must change course, or it loses.") };
    case "stalemate": return { title: term("stalemate", t("Stalemate")), link: rules(),
      line: t("A side with no legal move on its turn loses, even when it isn't in check.") };
    default: return null;
  }
}

/** An idea's marks on the board now (advise.js ideaMarks), its paths dotted. */
export function ideaOn(pos, id, x, y) {
  const m = ideaMarks(pos, id, x, y);
  return { ...m, arrows: m.arrows.map(a => ({ ...a, why: "path" })) };
}

/** Ideas the board shows now, for the once-only notes: [{id, x, y, piece}]. */
export function ideasOnBoard(pos, you) {
  const out = [];
  for (const s of [you, other(you)]) {
    const m = horseCannonMate(pos, s);
    if (m) out.push({ id: "ma-hou-pao", x: m.cannon.x, y: m.cannon.y, piece: m.cannon });
  }
  for (const s of [other(you), you]) {
    const e = emptyCannon(pos, s);
    if (e) out.push({ id: "empty", x: e.cannon.x, y: e.cannon.y, piece: e.cannon });
  }
  return out;
}
