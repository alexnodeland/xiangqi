// The advisor on the play page (play.html, js/play.js): the reader's own advisor piece (仕 for red, 士 for black)
// speaks in one short line in the tray's context row (play.js: one thing at a time, under the board on a phone, beside
// it on a wide screen), naming no squares: while it's open the board marks the pieces it talks about (marks(): the
// piece in danger and what attacks it, the capture to make, the piece on a horse's leg and the jump it stops), on both
// boards. Why (or Read, for an idea) opens the whole note over the tray: the line with its squares, the reasons, the
// link. It never blocks the board, closes on Escape, and its whole line goes to a polite live region. What it says comes from
// advise.js (the rules); a material claim is said only when the engine agrees (play.js asks the worker). Every sentence
// goes through t() with a literal string, translated in data/i18n/zh-Hant.json "js" (tests/moves.test.mjs checks every
// one).
import { answers, checkers, emptyCannon, fork, horseCannonMate, ideaMarks, inDanger, mateThreat, winningCaptures, worth } from "./advise.js?v=a4a5029a29";
import { analyse, other } from "./moves.js?v=6cd081f23e";

// what play.js hands over: t, fill, esc, cap, en, hans, name(p), plain(p) (its kind alone: horse, 傌), where(x, y),
// you(), advisor(side) (its character), icon(side, cls) (its piece, as printed), chev (the HUD's chevron, HTML), open(kind, el, onClose)
// and close(kind) ("note": the context row; "why": the tray's view over it), announce(text) (a polite live region)
let C = null;
let note = null, shows = null, expanded = false;
let changed = () => {};

/** Set up: ctx from play.js; redraw(): draws the board again when its marks change. */
export function init(ctx, redraw) {
  C = ctx;
  changed = redraw;
}

const t = s => C.t(s);
const num = v => String(v).replace(".5", "½");
const NONE = { rings: [], squares: [], targets: [], arrows: [], crosses: [] };

// --- the note -----------------------------------------------------------------------------------------------------
/**
 * Show a note in the context row: short (one line naming no squares, for a warning) or title (HTML, for an idea), and
 * behind Why (Read, for an idea) the whole note: line (text, with its squares), more (HTML), link {href, text}. marks:
 * what the board shows while it's open ({rings, squares, targets, arrows, crosses}, with `more` for what shows once
 * the whole note is open). It replaces whatever the context row showed.
 */
export function show({ line, short = "", more = "", title = "", link = null, marks = NONE }) {
  const side = C.you(), who = C.fill(t("Your advisor, {name}"), { name: C.advisor(side) });
  const el = document.createElement("div");
  el.className = "ctx-note";
  el.innerHTML = `${C.icon(side, "ctx-top")}` +
    `<p class="ctx-text"><span class="sr">${C.esc(who)}: </span>${short ? C.esc(short) : title || C.esc(line)}</p>` +
    `<button type="button" class="ctx-more" data-k="why" aria-haspopup="dialog">${C.esc(more ? t("Why") : t("Read"))}${C.chev || ""}</button>`;
  // the note before goes first (its close clears the state), then this one is the note on show as it opens: beside a
  // wide board the desk says it whole at once (whole() is its element there, with the same ×) and asks expand() then
  if (note) C.close("note");
  note = el;
  shows = marks;
  expanded = false;
  C.open("note", el, () => { note = null; shows = null; expanded = false; C.close("why"); changed(); },  // whatever closes it, the marks go
    () => wholeEl({ line, more, title, link }, true));
  el.querySelector(".ctx-more").addEventListener("click", () => full({ line, more, title, link }));
  changed();
  C.announce((title ? el.querySelector(".ctx-text").textContent.replace(who + ": ", "") + (C.en ? ". " : "：") : "") + line);
}

/**
 * The whole of a note over the tray (and, for a note on show, the marks its reasons name): who's speaking, the title,
 * the line with its squares, the reasons, the link. Closing it goes back to the context row.
 */
export function full({ line, more = "", title = "", link = null }) {
  const el = wholeEl({ line, more, title, link }, true);
  const mine = !!note;
  C.open("why", el, () => { if (mine) { expanded = false; changed(); } });
  if (mine) { expanded = true; changed(); }  // the board shows what the reasons name
  // its × is the tray's one close (play.js closeOne)
  C.announce(el.textContent);
}
/** The whole of a note as an element, said nowhere yet: who's speaking, the title, the line, the reasons, the link,
 * and (closable) the site's ×. */
export function wholeEl({ line, more = "", title = "", link = null }, closable = false) {
  const side = C.you(), who = C.fill(t("Your advisor, {name}"), { name: C.advisor(side) });
  const el = document.createElement("aside");
  el.className = "adv";
  el.setAttribute("aria-label", who);
  el.innerHTML = `<div class="adv-head">${C.icon(side)}` +
    `<span class="adv-who">${C.esc(who)}</span>` +
    (closable ? `<button type="button" class="adv-x" data-k="close" aria-label="${C.esc(t("Close"))}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg></button>` : "") + `</div>` +
    (title ? `<p class="adv-title">${title}</p>` : "") +
    `<p class="adv-line">${C.esc(line)}</p>` +
    (more ? `<div class="adv-more">${more}</div>` : "") +
    (link ? `<a class="adv-link" href="${link.href}">${C.esc(link.text)}</a>` : "");
  return el;
}
/** The note on show is read whole (beside a wide board, where the desk says it so): the board marks what its reasons
 * name, as when its Why is opened. */
export function expand() {
  if (!note || expanded) return;
  expanded = true;
  changed();
}

/**
 * What the board marks while a note is open, or null: {rings, squares, targets, arrows, crosses}, in the guide's marks
 * plus one of the advisor's own: squares, pieces in the way; targets, pieces that can be taken; crosses, points not
 * allowed; rings (dashed), other pieces the note names. arrows carry `why`: "path" (dotted: an attack, or a move a
 * rule stops) or "capture" (the hint's arrow: a capture to make).
 */
export function marks() {
  if (!note || !shows) return null;
  const more = expanded && shows.more;
  const pick = k => [...(shows[k] || []), ...((more && more[k]) || [])];
  return { rings: pick("rings"), squares: pick("squares"), targets: pick("targets"), arrows: pick("arrows"), crosses: pick("crosses") };
}

/** Close the note (if it's up), and draw the board without its marks. */
export function hide() { if (note) C.close("note"); }
export const open = () => !!note;

// --- what it says ---------------------------------------------------------------------------------------------------
const nm = p => C.name(p);
const kind = p => C.plain(p);
const at = p => C.where(p.x, p.y);
function and(items) {
  if (!C.en) return items.join("、");
  return items.length < 3 ? items.join(" and ") : `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}
const pieces = list => and(list.map(p => C.fill(t("the {piece} on {pos}"), { piece: nm(p), pos: at(p) })));
const pt = q => ({ x: q.x, y: q.y });
const path = (from, to) => ({ from: pt(from), x: to.x, y: to.y, why: "path" });
const values = () => `<p class="adv-small">${C.esc(t("The guide counts a chariot as 9, a cannon 4½, a horse 4, an advisor or elephant 2, and a soldier 1, or 2 across the river."))}</p>`;

/**
 * What the advisor could warn about on the reader's turn, most urgent first: [{kind, x, y, avoid, line, short, more,
 * marks, claims, need}]. kind: danger, capture, check, mate or fork; line: the sentence, with its squares; short: one
 * line naming no squares, for the context row; marks: what the board shows while it's open.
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
      let line, short, more, guards = [];
      if (!d.defenders.length) {
        line = C.fill(t("Your {piece} on {pos} can be taken for nothing."), { piece: nm(p), pos: at(p) });
        short = C.fill(t("Your {piece} can be taken for nothing."), { piece: kind(p) });
        more = C.fill(t("The {attacker} on {from} can take it, and none of your pieces could take back."), { attacker: nm(a), from: at(a) });
      } else if (worth(a) < worth(p)) {
        line = C.fill(t("Your {piece} on {pos} is attacked by a piece worth less."), { piece: nm(p), pos: at(p) });
        short = C.fill(t("Your {piece} is attacked by a piece worth less."), { piece: kind(p) });
        more = C.fill(t("If the {attacker} takes it and you take back with the {defender}, you give a piece worth about {a} for one worth about {b}."),
          { attacker: nm(a), defender: nm(d.defenders[0]), a: num(worth(p)), b: num(worth(a)) });
        guards = [d.defenders[0]];
      } else {
        line = C.fill(t("Your {piece} on {pos} is attacked, and trading on that point would cost you."), { piece: nm(p), pos: at(p) });
        short = C.fill(t("Your {piece} is attacked, and a trade there would cost you."), { piece: kind(p) });
        more = C.fill(t("{attackers} can take it, and {defenders} can take back. Counting the trades through, you come out about {n} behind."),
          { attackers: C.cap(pieces(d.attackers)), defenders: pieces(d.defenders), n: num(d.loss) });
        guards = d.defenders;
      }
      // the piece in danger, a path from each piece that can take it, and (once "Why?" names them) its guards
      const marks = { ...NONE, targets: [pt(p)], arrows: d.attackers.map(q => path(q, p)), more: { rings: guards.map(pt) } };
      out.push({ kind: "danger", x: p.x, y: p.y, avoid: goes, line, short, more: `<p>${C.esc(more)}</p>${values()}`, marks,
        claims: [{ side: opp, move: { from: { x: a.x, y: a.y }, x: p.x, y: p.y }, net: d.loss }], need: 1 });
    }
    for (const w of winningCaptures(pos, you).slice(0, 3)) {
      const line = C.fill(t("Your {piece} can take the {target} on {pos}."), { piece: nm(w.piece), target: nm(w.target), pos: at(w.target) });
      const short = C.fill(t("Your {piece} can take the {target}."), { piece: kind(w.piece), target: kind(w.target) });
      const more = !w.recapturers.length
        ? t("Nothing of the computer's could take back, so it would be yours for nothing.")
        : C.fill(t("If the {recapturer} takes back, you still come out about {n} ahead."), { recapturer: nm(w.recapturers[0]), n: num(w.gain) });
      // the capturing piece, the capture, the target; and (once "Why?" names it) what could take back
      const marks = { ...NONE, rings: [pt(w.piece)], targets: [pt(w.target)], arrows: [{ ...path(w.piece, w.target), why: "capture" }],
        more: { rings: w.recapturers.slice(0, 1).map(pt) } };
      out.push({ kind: "capture", x: w.target.x, y: w.target.y, avoid: [], line, short, more: `<p>${C.esc(more)}</p>${values()}`, marks,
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
      line: C.fill(t("Check from the {piece} on {pos}."), { piece: nm(c), pos: at(c) }), short: t("Answer the check"),
      more: ways.length ? `<p>${C.esc(C.fill(t("Your move must end the check. You can {ways}."), { ways: and(ways) }))}</p>` : "" });
  } else {
    const mt = mateThreat(pos, you);
    if (mt) {
      const g = pos.find(p => p.side === you && p.kind === "general");
      out.push({ kind: "mate", x: mt.from.x, y: mt.from.y, avoid: [], claims: [], need: 0,
        marks: { ...NONE, rings: [pt(mt.piece), pt(g)], arrows: [path(mt.from, mt)] },
        line: C.fill(t("The {piece} on {pos} threatens checkmate next move."), { piece: nm(mt.piece), pos: at(mt.piece) }),
        short: C.fill(t("The computer's {piece} threatens checkmate next move."), { piece: kind(mt.piece) }),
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
        short: C.fill(n === 2 ? t("The computer's {piece} attacks two of your pieces.") : n === 3 ? t("The computer's {piece} attacks three of your pieces.")
          : t("The computer's {piece} attacks {n} of your pieces."), { piece: kind(f.piece), n }),
        more: `<p>${C.esc(C.fill(t("It can take {targets} next."), { targets: pieces(f.targets) }))}</p>` });
    }
  }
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

const card = id => `learn-pieces.html#${id}`;  // Learn's pieces, in the page's own language, beside it
const term = (id, text) => `<span class="term" data-term="${id}">${C.esc(text)}</span>`;
const guideCard = kind => ({ href: card(kind), text: {
  general: t("The general in the guide"), advisor: t("The advisor in the guide"), elephant: t("The elephant in the guide"),
  horse: t("The horse in the guide"), cannon: t("The cannon in the guide"), soldier: t("The soldier in the guide") }[kind] });
const rules = () => ({ href: card("play"), text: t("The rules in the guide") });

/** An idea's note: {title (HTML), line, link}; p: the piece it's about, if any. */
export function idea(id, p) {
  switch (id) {
    case "leg": return { title: C.esc(t("A horse's leg")), link: guideCard("horse"),
      line: t("The horse moves one point straight, then one on the diagonal. Any piece on that first point hobbles it: its leg is blocked.") };
    case "eye": return { title: C.esc(t("An elephant's eye")), link: guideCard("elephant"),
      line: t("Halfway along an elephant's move is its eye. A piece there, of either side, stops the elephant.") };
    case "river": return { title: C.esc(t("Elephants stay home")), link: guideCard("elephant"),
      line: t("An elephant never crosses the river, so the far bank is closed to it.") };
    case "palace": return { title: term("palace", t("The palace")), link: guideCard(p && p.kind === "advisor" ? "advisor" : "general"),
      line: t("The general and his advisors never leave the palace, the nine points crossed by an X.") };
    case "face": return { title: term("face-off", t("The generals may not face each other")), link: guideCard("general"),
      line: t("No move may leave the two generals eye to eye, on one file with nothing between them. A cross marks each point where a move would.") };
    case "screen": return { title: C.esc(t("The cannon's screen")), link: guideCard("cannon"),
      line: t("A cannon captures by leaping exactly one piece, of either side, onto the piece beyond. With none between, or two, it can't.") };
    case "sideways": return { title: C.esc(t("Across the river")), link: guideCard("soldier"),
      line: t("Once a soldier has crossed the river it learns to step sideways. It never steps back.") };
    case "empty": return { title: C.esc(t("A cannon facing the general")), link: guideCard("cannon"),
      line: C.fill(t("Nothing stands between the {piece} and the other general. Once any piece steps in between, the cannon gives check over it."), { piece: p ? nm(p) : "" }) };
    case "ma-hou-pao": return { title: term("ma-hou-pao", C.hans ? "马后炮" : "馬後炮"), link: { href: card("strategy"), text: t("First strategy in the guide") },
      line: t("The horse-and-cannon mate. The cannon checks over its own horse, and the general has no way out.") };
    case "perpetual": return { title: term("perpetual-check", t("Perpetual check")), link: rules(),
      line: t("No one may check forever. A side that checks on every move round the same positions must change course, or it loses.") };
    case "stalemate": return { title: term("stalemate", t("Stalemate")), link: rules(),
      line: t("A side left with no legal move on its turn loses, in check or not.") };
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
