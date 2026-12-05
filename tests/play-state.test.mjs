// docs/js/play-state.js: what a tap on the play page's board does, where any piece can go, and what a piece's card
// says. `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { FULL, HOLD, SLOP, card, closing, deskState, focusAfter, fullAddress, fullAsked, fullWay, hinted, homeTip, installed, keeper, look, press, readings, tap, trayClose, trayOpen, wordsFor } from "../docs/js/play-state.js";
import { allMoves, current, legal, move, newGame, notation, notationParts, opening, outcome, pieceAt, takeBack, toMove } from "../docs/js/moves.js";

const DATA = JSON.parse(readFileSync(new URL("../docs/data/set.json", import.meta.url), "utf8"));
const GUIDE = JSON.parse(readFileSync(new URL("../docs/data/move-guide.json", import.meta.url), "utf8"));
const seeded = seed => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const key = m => `${m.x},${m.y}`;

test("any piece's moves are the ones moves.js allows its side, as if it were that side's turn", () => {
  const rnd = seeded(7);
  let checked = 0;
  for (let n = 0; n < 12; n++) {
    let g = newGame();
    for (let ply = 0; ply < 60 && !outcome(g); ply++) {
      const pos = current(g);
      for (const p of pos) {
        const l = look(pos, p.x, p.y);
        const legalNow = allMoves(pos, p.side).filter(m => m.from.x === p.x && m.from.y === p.y);
        assert.deepEqual(l.moves.map(key).sort(), legalNow.map(key).sort(), `${p.side} ${p.kind} at ${p.x},${p.y}`);
        assert.deepEqual(l.threats.map(key).sort(), legalNow.filter(m => m.capture).map(m => key(m.capture)).sort());
        assert.ok(l.threats.every(q => q.side !== p.side));
        checked++;
      }
      const ms = allMoves(pos, toMove(g)), m = ms[Math.floor(rnd() * ms.length)];
      g = move(g, m.from.x, m.from.y, m.x, m.y);
    }
  }
  assert.ok(checked > 10000, String(checked));
  assert.equal(look(opening(), 4, 5), null, "an empty point shows nothing");
});

// the state machine, on the opening: red's left chariot (0, 9), its point (0, 8), black's left chariot (0, 0)
const env = (g, canMove = true) => ({ pos: current(g), you: "red", canMove, legal: (a, b, c, d) => !!legal(g, a, b, c, d) });
const none = { sel: null, hint: false };

test("taps: lift a piece, put it down by tapping it again or any other point; a move plays", () => {
  const g = newGame(), e = env(g), down = { sel: null, hint: false, play: null };
  const one = tap(none, 0, 9, e);
  assert.deepEqual(one, { sel: { x: 0, y: 9 }, hint: false, play: null }, "the first tap lifts the piece and shows its moves");
  assert.deepEqual(tap(one, 0, 9, e), down, "a tap on it again puts it down (Alex, 2026-12-02)");
  assert.deepEqual(tap(tap(one, 0, 9, e), 0, 9, e), one, "and the next lifts it again");
  assert.deepEqual(tap(one, 4, 5, e), down, "an empty point that isn't one of its moves puts it down");
  assert.deepEqual(tap(one, 4, 4, e), down);
  assert.deepEqual(tap(one, 0, 8, e).play, { from: { x: 0, y: 9 }, x: 0, y: 8 }, "one of its points plays");
  assert.deepEqual(tap(one, 1, 9, e), { sel: { x: 1, y: 9 }, hint: false, play: null }, "another of yours lifts that one");
});

test("a tap off the points (between them, on the frame, or off the 3D model's points) puts a lifted piece down", () => {
  // play.js: the button grid has gaps between its points' buttons; a tap there reaches the grid itself, not a button
  const play = readFileSync(new URL("../docs/js/play.js", import.meta.url), "utf8");
  const play3d = readFileSync(new URL("../docs/js/play3d.js", import.meta.url), "utf8");
  assert.match(play, /let b = e\.target\.closest\("button"\);\n  if \(!b\) \{ if \(e\.detail > 0\) offPoint\(\); return; \}/);
  assert.match(play3d, /onTap\(hit \? hit\.x : null, hit \? hit\.y : null\);/, "the model says a tap on no point too");
  assert.match(play, /onTap: \(x, y\) => \{ if \(hold\.swallowed\(\)\) return; if \(x == null\) offPoint\(\); else choose\(x, y, false\); \}/);
  // and offPoint() only closes or puts down: it never plays or lifts
  const off = play.slice(play.indexOf("function offPoint()"), play.indexOf("function tellChoice("));
  assert.doesNotMatch(off, /yours\(|tap\(|selected = \{/);
  assert.match(off, /if \(view\) \{ closeOne\(\); return; \}\n  if \(!selected\) return;/);
});

test("a press held on a piece opens its card and does nothing else; let go sooner, it's a tap; moved, it's no hold", () => {
  const run = evs => { let st = null; return evs.map(ev => { const r = press(st, ev); st = r.state; return r.act; }); };
  const down = (piece = true) => ({ type: "down", x: 1, y: 9, piece, at: [100, 500], t: 0 });
  assert.equal(HOLD, 450);
  // held still for the hold: the ring, then the card, and the tap that follows it is swallowed (no lift, no move)
  assert.deepEqual(run([down(), { type: "move", at: [103, 504] }, { type: "time", t: HOLD }, { type: "up" }]), ["ring", null, "card", "swallow"]);
  // let go sooner: the tap it always was (it lifts or puts down: tap())
  assert.deepEqual(run([down(), { type: "time", t: HOLD - 200 }, { type: "up" }]), ["ring", null, "tap"]);
  assert.deepEqual(run([down(), { type: "up" }]), ["ring", "tap"]);
  // the finger moves more than a few px: the hold is off, and it never opens the card
  assert.deepEqual(run([down(), { type: "move", at: [100 + SLOP + 1, 500] }, { type: "time", t: HOLD }, { type: "up" }]), ["ring", "drop", null, "tap"]);
  // lost (a scroll took it): off, and once the card is open, the end is swallowed whatever ends it
  assert.deepEqual(run([down(), { type: "cancel" }]), ["ring", "drop"]);
  assert.deepEqual(run([down(), { type: "time", t: HOLD }, { type: "cancel" }]), ["ring", "card", "swallow"]);
  // a moving finger after the card opened changes nothing
  assert.deepEqual(run([down(), { type: "time", t: HOLD }, { type: "move", at: [300, 300] }, { type: "up" }]), ["ring", "card", null, "swallow"]);
  // a press on an empty point is no hold at all: its tap goes on
  assert.deepEqual(run([down(false), { type: "time", t: HOLD }, { type: "up" }]), [null, null, "tap"]);
  // the hold is every board's (board-ui.js holds()): the card opens and nothing else; the tap after a hold is
  // swallowed, on the board and the model alike
  const play = readFileSync(new URL("../docs/js/play.js", import.meta.url), "utf8");
  const ui = readFileSync(new URL("../docs/js/board-ui.js", import.meta.url), "utf8");
  const ctl = ui.slice(ui.indexOf("export function holds("), ui.indexOf("  // the tap that ends a hold"));
  assert.match(ctl, /const r = press\(st, e\), was = st;/, "play-state.js press() decides");
  assert.match(ctl, /\} else if \(r\.act === "card"\) \{\n      ring\(\)\.hidden = true;\n      open\(was\.x, was\.y\);\n    \}/);
  assert.match(ctl, /timer = setTimeout\(\(\) => ev\(\{ type: "time", t: performance\.now\(\) \}\), HOLD\);/);
  assert.doesNotMatch(ctl, /selected =|yours\(|choose\(|tap\(/, "a hold never lifts, puts down or plays");
  assert.match(ui, /document\.addEventListener\("click", e => \{ if \(swallowed\(\)\) \{ e\.stopPropagation\(\); e\.preventDefault\(\); \} \}, true\);/,
    "the click that ends a hold is caught wherever it lands (the card may open under the finger)");
  // Play's: a hold on a piece while a game is on opens that piece's card, and only that
  const wire = play.slice(play.indexOf("const hold = holds(field, {"), play.indexOf("});", play.indexOf("const hold = holds(field, {")));
  assert.match(wire, /ok: \(x, y\) => started && !moving && !line && !!pieceAt\(current\(game\), x, y\),/);
  assert.match(wire, /card: \(x, y\) => \{ const p = pieceAt\(current\(game\), x, y\); if \(p\) openCard\(p\); \},/);
  assert.doesNotMatch(wire, /selected =|yours\(|choose\(|tap\(/, "a hold never lifts, puts down or plays");
  assert.match(play, /function onTap\(e\) \{\n  if \(hold\.swallowed\(\)\) return;/);
  assert.match(play, /hits\.addEventListener\("pointerdown", e => \{ if \(e\.button === 0\) \{ const b = nearest\(e\); if \(b\) hold\.down\(\+b\.dataset\.x, \+b\.dataset\.y, e\); \} \}\);/);
  assert.match(play, /onPress: \(x, y, e\) => \{ if \(x != null\) hold\.down\(x, y, e\); \}/);
  // the keyboard's hold: i or Shift+Enter on a piece
  assert.match(ui, /export const cardKey = e => \(e\.key === "i" \|\| e\.key === "I" \|\| \(e\.key === "Enter" && e\.shiftKey\)\) && !e\.metaKey && !e\.ctrlKey && !e\.altKey;/);
  assert.match(play, /if \(cardKey\(e\) && started\) \{/);
  // and the board takes the long press as its own: no callout, no selection
  assert.match(readFileSync(new URL("../docs/css/play.css", import.meta.url), "utf8"), /\.play-field\{-webkit-touch-callout:none;-webkit-user-select:none;user-select:none\}/);
});

test("taps on the computer's pieces: shown at any time, never played", () => {
  const g = newGame();
  for (const canMove of [true, false]) {
    const e = env(g, canMove), black = tap(none, 0, 0, e);
    assert.deepEqual(black, { sel: { x: 0, y: 0 }, hint: false, play: null }, "black's chariot shows its moves");
    assert.deepEqual(tap(black, 0, 0, e), { sel: null, hint: false, play: null }, "and a tap on it again puts it down");
    // one of its points: (0, 1) is empty, so it's put down; nothing is played for it
    assert.deepEqual(tap(black, 0, 1, e), { sel: null, hint: false, play: null });
    // a point where one of yours stands selects yours
    assert.deepEqual(tap(black, 0, 6, e), { sel: { x: 0, y: 6 }, hint: false, play: null });
  }
  // the reader's own piece when it isn't their turn: shown, but a tap on its point plays nothing
  const own = tap(none, 0, 9, env(g, false));
  assert.equal(tap(own, 0, 8, env(g, false)).play, null);
});

test("a hint is one tap away: its point plays it, and nothing stale stands in the way", () => {
  let g = move(newGame(), 7, 7, 4, 7);  // 炮二平五
  g = move(g, 7, 0, 6, 2);              // 馬八進七
  const m = { from: { x: 1, y: 9 }, x: 2, y: 7 };  // 傌八進七, as a hint
  assert.ok(legal(g, 1, 9, 2, 7), "the hint is legal, so Play it can play it");
  // hint, then its point: played
  const h = hinted(none, m);
  assert.deepEqual(tap(h, 2, 7, env(g)).play, { from: m.from, x: 2, y: 7 });
  // hint during another selection: the hint's piece replaces it
  const before = tap(none, 0, 6, env(g));
  assert.deepEqual(hinted(before, m).sel, m.from);
  // hint, then another piece, then the hinted point: not playable from that piece, so the view clears
  const other = tap(h, 0, 6, env(g));
  assert.deepEqual(other.sel, { x: 0, y: 6 });
  assert.deepEqual(tap(other, 2, 7, env(g)), { sel: null, hint: false, play: null });
  // hint, then a tap on its piece: the reader picks it up (it stays, the hint still one tap away); a second puts it down
  const c = tap(h, 1, 9, env(g));
  assert.deepEqual(c, { sel: m.from, hint: false, play: null });
  assert.deepEqual(tap(c, 2, 7, env(g)).play, { from: m.from, x: 2, y: 7 });
  assert.deepEqual(tap(c, 1, 9, env(g)), { sel: null, hint: false, play: null });
  // hint, then Take back: the view starts again empty, so the old point plays nothing
  const back = takeBack(g, 2);
  assert.equal(pieceAt(current(back), 1, 9).kind, "horse");
  assert.equal(tap(none, 2, 7, env(back)).play, null);
});

test("each card says what data/set.json says of that piece and side, in each language", () => {
  const zh = (o, f, l) => (l === "zh-Hans" && o[f + "_zh_hans"]) || (l === "yue-Hant" && o[f + "_yue"]) ||
    ((l === "zh-Hant" || l === "yue-Hant") && o[f + "_zh"]) || o[f];
  for (const p of DATA.pieces) for (const side of ["red", "black"]) for (const lang of ["en", "zh-Hant", "zh-Hans", "yue-Hant"]) {
    const c = card(DATA, GUIDE, side, p.id, lang), d = p[side], what = `${side} ${p.id} ${lang}`;
    assert.equal(c.char, lang === "zh-Hans" ? d.simp : d.trad, what);
    assert.equal(c.pinyin, d.pinyin, what);
    assert.equal(c.jyutping, d.jyutping, what);
    assert.equal(c.top, zh(d, "top", lang), what);
    assert.ok(zh(d, "story", lang).startsWith(c.story) && c.story.length > 10, what);
    assert.equal(c.rule, zh(p, "rule", lang), what);
    assert.equal(c.guide.id, p.id, what);
    assert.equal(!!c.saying, p.id === "horse" || p.id === "elephant", what);
  }
  // the sides differ where the set does: 俥 and 車, 帥 and 將, 兵 and 卒
  assert.deepEqual(["chariot", "general", "soldier"].map(k => [card(DATA, GUIDE, "red", k, "en").char, card(DATA, GUIDE, "black", k, "en").char]),
    [["俥", "車"], ["帥", "將"], ["兵", "卒"]]);
  assert.equal(card(DATA, GUIDE, "black", "horse", "en").saying.text, "馬走日");
  assert.equal(card(DATA, GUIDE, "red", "elephant", "zh-Hans").saying.text, "象走田");
});

test("every move reads out: one pinyin and one Jyutping a character, in both scripts, and the last number's meaning", () => {
  const rnd = seeded(31), syll = /^[a-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü]+$/, jyut = /^[a-z]+[1-6]$/;
  let moves = 0;
  const seenRoles = new Set();
  for (let n = 0; n < 24; n++) {
    let g = newGame();
    for (let ply = 0; ply < 120 && !outcome(g); ply++) {
      const pos = current(g), ms = allMoves(pos, toMove(g)), m = ms[Math.floor(rnd() * ms.length)];
      const mv = { from: { x: m.from.x, y: m.from.y }, x: m.x, y: m.y };
      for (const hans of [false, true]) {
        const W = wordsFor(DATA, hans), np = notationParts(pos, mv, W), text = notation(pos, mv, W);
        const r = readings(np, DATA);
        assert.equal(r.map(c => c.ch).join(""), text, "every character, in order");
        assert.equal(text.length, 4, text);
        assert.ok(!/[0-9]/.test(text), `both sides write their files in Chinese numerals: ${text}`);
        for (const c of r) { assert.ok(syll.test(c.py), `${c.ch} ${c.py}`); assert.ok(jyut.test(c.jp), `${c.ch} ${c.jp}`); }
        const piece = r.find(c => c.role === "piece"), side = DATA.pieces.find(p => p.id === np.kind)[np.side];
        assert.deepEqual([piece.py, piece.jp], [side.pinyin, side.jyutping], "a piece reads as its side's entry");
        // the last number: a file for any 平 and for the diagonal movers, else the points moved
        const to = np.parts.find(q => q.role === "to"), act = np.parts.find(q => q.role === "act").act;
        const diagonal = ["horse", "elephant", "advisor"].includes(np.kind);
        assert.equal(to.means, act === "across" || diagonal ? "file" : "steps", text);
        const file = np.side === "red" ? 9 - mv.x : mv.x + 1, ranks = Math.abs(mv.y - mv.from.y);
        assert.equal(to.n, to.means === "file" ? file : ranks, text);
        np.parts.forEach(q => seenRoles.add(q.role + (q.word ? ":" + q.word : "")));
      }
      g = move(g, m.from.x, m.from.y, m.x, m.y);
      moves++;
    }
  }
  assert.ok(moves > 1500, String(moves));
  for (const role of ["piece", "from", "act", "to", "which:front", "which:rear"]) assert.ok(seenRoles.has(role), role);
  // 車 and 將 read as the piece, not as a dictionary's first reading (chē, jiāng)
  const W = wordsFor(DATA, false), chariot = readings(notationParts(opening(), { from: { x: 0, y: 0 }, x: 0, y: 1 }, W), DATA);
  assert.deepEqual([chariot[0].ch, chariot[0].py, chariot[0].jp], ["車", "jū", "geoi1"]);
  assert.deepEqual([chariot[1].ch, chariot[1].py], ["一", "yī"], "black's files in Chinese numerals, as red's: 車一進一");
  // a figure, as many books write black's files, still reads as its number
  assert.deepEqual(readings({ side: "black", kind: "chariot", parts: [{ role: "from", text: "9" }] }, DATA).map(c => c.py), ["jiǔ"]);
});

test("the tray closes one step at a time: a read-out to the view it came from, the hint's view to its row, the row to the status, then the piece", () => {
  // a small model of the play page's tray: its stack of views, the hint up or not, and what one close (×, Escape, a
  // tap off the panel) does, as play.js closeOne() does it
  const page = { stack: [], hint: false, note: false, said: [] };
  const top = () => (page.stack.length ? page.stack[page.stack.length - 1].kind : null);
  const open = (kind, over = false) => { const r = trayOpen(page.stack, { kind }, over); r.dropped.forEach(v => page.said.push(`${v.kind} replaced`)); page.stack = r.stack; };
  const close = () => {
    const what = closing({ top: top(), note: page.note, hint: page.hint });
    if (what === "view" || what === "line") { const r = trayClose(page.stack, true); page.stack = r.stack; r.closed.forEach(v => page.said.push(`${v.kind} closed`)); }
    else if (what === "note") page.note = false;
    else if (what === "hint") page.hint = false;
    return what;
  };
  const shows = () => top() || (page.note ? "note" : page.hint ? "hint" : "status");
  // a hint: its row; Why opens its whole view; its move, read out from the notation inside it, opens over it
  page.hint = true;
  assert.equal(shows(), "hint");
  open("hintwhy");
  open("readout", true);
  assert.deepEqual(page.stack.map(v => v.kind), ["hintwhy", "readout"]);
  // close: back to the hint's whole view, Play it still there; close: the hint's row; close: the status
  assert.equal(close(), "view"); assert.equal(shows(), "hintwhy");
  assert.equal(close(), "view"); assert.equal(shows(), "hint");
  assert.equal(close(), "hint"); assert.equal(shows(), "status");
  assert.equal(close(), null, "nothing left to close");
  // a read-out opened from the status (or the hint's row, or the list) closes to it
  open("readout"); assert.equal(close(), "view"); assert.equal(shows(), "status");
  // a line: its read-out goes back to it, and its own close is the line's (back where it came from)
  open("line"); open("readout", true);
  assert.equal(close(), "view"); assert.equal(shows(), "line");
  assert.equal(closing({ top: "line" }), "line");
  assert.equal(closing({ top: "review" }), "line");
  // another view taking the tray (or the board changing) replaces the whole stack, each told it was replaced
  open("readout", true); page.said = [];
  open("card");
  assert.deepEqual(page.stack.map(v => v.kind), ["card"]);
  assert.deepEqual(page.said, ["readout replaced", "line replaced"]);
  const all = trayClose([{ kind: "a" }, { kind: "b" }], false);
  assert.deepEqual([all.stack, all.closed.map(v => v.kind), all.back], [[], ["b", "a"], null]);
  // with nothing open over it, a close takes the advisor's note before the hint, and puts a lifted piece down last
  assert.equal(closing({ note: true, hint: true }), "note");
  assert.equal(closing({ hint: true, piece: true }), "hint");
  assert.equal(closing({ top: "readout", piece: true }), "view");
  assert.equal(closing({ note: true, piece: true }), "note");
  assert.equal(closing({ piece: true }), "piece", "Escape with nothing else open puts the piece down");
  assert.equal(closing({}), null);
});

test("closing gives the focus back: the hint to Hint, the Moves sheet to what opened it, the menu to its ⋯", () => {
  const all = () => true, only = (...ids) => id => ids.includes(id);
  // the hint: Hint, or (gone or disabled) Take back, then Moves, then the board
  assert.equal(focusAfter("hint", all), "hint");
  assert.equal(focusAfter("hint", only("back", "moves-btn")), "back");
  assert.equal(focusAfter("hint", only("moves-btn")), "moves-btn");
  assert.equal(focusAfter("hint", only()), "board");
  // the Moves sheet: whichever opened it, the strip or Moves, else Moves, else the strip
  assert.equal(focusAfter("list", all, "strip"), "strip");
  assert.equal(focusAfter("list", all, "moves-btn"), "moves-btn");
  assert.equal(focusAfter("list", only("moves-btn"), "strip"), "moves-btn");
  assert.equal(focusAfter("list", only("strip"), null), "strip");
  // the menu: its ⋯
  assert.equal(focusAfter("menu", all), "menu-btn");
  // the choices: the control that opens them, else Start; the ending's card: Play again in the context row, else Review
  assert.equal(focusAfter("setup", all), "setup-btn");
  assert.equal(focusAfter("setup", only("start")), "start");
  assert.equal(focusAfter("end", all), "ctx-again");
  assert.equal(focusAfter("end", only("review-game")), "review-game");
  assert.equal(focusAfter("end", () => false), "board");
  // and play.js sends each of them there: the hint's × and Escape, the sheet's × and Escape, the menu's × and Escape
  const play = readFileSync(new URL("../docs/js/play.js", import.meta.url), "utf8");
  assert.match(play, /else if \(what === "hint"\) \{[^]*?focusTo\("hint"\)/);
  assert.match(play, /\$\("record-x"\)\.addEventListener\("click", \(\) => \{ closeList\(\); focusTo\("list", listOpener\); \}\)/);
  assert.match(play, /e\.key === "Escape" && recordEl\.classList\.contains\("open"\)\) \{ closeList\(\); focusTo\("list", listOpener\); \}/);
  assert.match(play, /menuEl\.querySelector\("\.adv-x"\)\.addEventListener\("click", \(\) => \{ closeMenu\(\); focusTo\("menu"\); \}\)/);
  assert.match(play, /e\.key === "Escape" && !menuEl\.hidden\) \{ closeMenu\(\); focusTo\("menu"\); \}/);
  // the menu's × is the site's, drawn as every other
  const html = readFileSync(new URL("../docs/play.html", import.meta.url), "utf8");
  assert.match(html, /<div class="menu" id="menu" hidden>\s*<button type="button" class="adv-x menu-x" aria-label="Close"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5\.5 5\.5l9 9M14\.5 5\.5l-9 9"\/><\/svg><\/button>/);
});

// Beside a wide board the score sheet stays and the desk under it says whole whatever is up (Alex, 2026-12-03: "the
// windows overlap and I can't read the explanation"): a view on show first, else the context row's one thing, else the
// last move read out; the review takes the whole column
test("the desk says one thing at a time: the view on show, else what the context row says, else the last move", () => {
  assert.equal(deskState({}), "pre", "before a game: what to do");
  assert.equal(deskState({ started: true }), "start", "a game on, no move yet");
  assert.equal(deskState({ started: true, moves: 7 }), "rest", "nothing to say: the last move, read out");
  for (const k of ["note", "hint", "flash", "piece", "result", "check", "verdict"]) {
    assert.equal(deskState({ started: true, moves: 7, ctx: k }), k, `the context row's ${k}, said whole`);
  }
  // a view on show (a card, a move read out, the marks, a line) wins over the row's state, which comes back when it closes
  for (const v of ["card", "readout", "key", "line", "hintwhy", "why"]) {
    assert.equal(deskState({ started: true, moves: 7, ctx: "hint", top: v }), "view", v);
  }
  assert.equal(deskState({ started: true, moves: 40, ctx: "result", top: "review" }), "review", "the review takes the whole column");
  // before a game nothing of a game's is said
  assert.equal(deskState({ started: false, moves: 0, ctx: null }), "pre");
});

// The desk says the advisor's note whole at once, so the board must mark what its reasons name at once (advisor.js
// expand(), which the desk calls while the note opens): the note is the one on show before it opens, or expand() found
// none and the marks of the reasons never came (found in review, 2026-12-03)
test("the advisor's note said whole in the desk marks its reasons on the board at once", async () => {
  const el = () => ({ className: "", innerHTML: "", setAttribute() {}, querySelector: () => ({ addEventListener() {}, textContent: "" }) });
  globalThis.document ??= {};
  const created = globalThis.document.createElement;
  globalThis.document.createElement = el;
  try {
    const advisor = await import("../docs/js/advisor.js");
    const NONE = { rings: [], squares: [], targets: [], arrows: [], crosses: [] };
    let opened = 0;
    advisor.init({ t: s => s, fill: (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k]), esc: s => s, en: true, you: () => "red", advisor: () => "仕",
      icon: () => "", announce() {}, close: () => {},
      // the desk beside a wide board: the note's whole element, and its marks expanded, while it opens
      open: (kind, _el, _onClose, whole) => { if (kind === "note") { opened++; whole(); advisor.expand(); } } }, () => {});
    advisor.show({ line: "Your soldier can be taken.", short: "Your soldier", marks: { ...NONE, targets: [{ x: 4, y: 6 }], more: { rings: [{ x: 3, y: 9 }] } } });
    assert.equal(opened, 1);
    assert.deepEqual(advisor.marks().rings, [{ x: 3, y: 9 }], "the reasons' piece is ringed as the note opens");
    assert.deepEqual(advisor.marks().targets, [{ x: 4, y: 6 }]);
    // a second note replaces the first, which closes first; it too is marked whole at once
    advisor.show({ line: "Your horse can be taken.", marks: { ...NONE, targets: [{ x: 1, y: 7 }], more: { rings: [{ x: 2, y: 9 }] } } });
    assert.deepEqual(advisor.marks().rings, [{ x: 2, y: 9 }]);
  } finally {
    globalThis.document.createElement = created;
  }
});

// --- full screen, and the app from the Home Screen (Alex, 2026-12-04) ---------------------------------------------------
test("the address is the mode: ?full asks for the full layout, with a value or none, among other parts", () => {
  for (const q of ["?full", "full", "?full=1", "?a=1&full", "?full&a=1", "?a&full=&b"]) assert.equal(fullAsked(q), true, q);
  for (const q of ["", "?", "?fully", "?a=full", "?xfull", "?a=1", null, undefined]) assert.equal(fullAsked(q), false, String(q));
  assert.equal(FULL, "full");
});

test("going full writes ?full into the address and coming back takes it out, the rest of the address as it was", () => {
  assert.equal(fullAddress("/play.html", "", "", true), "/play.html?full");
  assert.equal(fullAddress("/play.html", "?full", "", false), "/play.html");
  assert.equal(fullAddress("/zh-hans/play.html", "?a=1", "#x", true), "/zh-hans/play.html?a=1&full#x");
  assert.equal(fullAddress("/yue/play.html", "?full=1&a=1", "#x", false), "/yue/play.html?a=1#x");
  // once only, and a round trip gives the address back
  assert.equal(fullAddress("/play.html", "?full", "", true), "/play.html?full");
  for (const q of ["", "?a=1", "?a=1&b=2"]) {
    const on = fullAddress("/play.html", q, "#h", true), u = new URL(on, "https://x.test");
    assert.ok(fullAsked(u.search), on);
    assert.equal(fullAddress(u.pathname, u.search, u.hash, false), "/play.html" + q + "#h");
  }
});

test("play.html's head script marks the full layout by the same rule as fullAsked(), and the app by installed()", () => {
  const html = readFileSync(new URL("../docs/play.html", import.meta.url), "utf8");
  const script = html.match(/<script id="xq-full">([\s\S]*?)<\/script>/)[1];
  const run = (search, standalone = false, display = false) => {
    const classes = new Set(), values = {};
    const document = { documentElement: { setAttribute: (c, v) => { classes.add(c); values[c] = v; }, classList: { add: c => classes.add(c) } } };
    classes.values_ = values;
    const navigator = { standalone }, location = { search };
    const matchMedia = q => ({ matches: display && /display-mode: standalone/.test(q) });
    new Function("document", "navigator", "location", "matchMedia", script)(document, navigator, location, matchMedia);
    return classes;
  };
  for (const q of ["", "?full", "?full=1", "?a=1&full", "?fully", "?a=full", "?xfull", "?a&full=&b"]) {
    assert.equal(run(q).has("data-full"), fullAsked(q), q);
    assert.equal(run(q).has("data-app"), false, q);
  }
  for (const [s, d] of [[true, false], [false, true]]) {
    const c = run("", s, d);
    assert.ok(c.has("data-app") && c.has("data-full"), `${s} ${d}`);
    // (iOS's app is "ios": its page starts under a blurred band the CSS keeps the stage clear of)
    assert.equal(c.values_["data-app"], s ? "ios" : "", `${s} ${d}`);
    assert.equal(installed({ standalone: s, display: d }), true);
  }
  assert.equal(installed({}), false);
  // (before the first paint: in the head, before any stylesheet)
  assert.ok(html.indexOf('id="xq-full"') < html.indexOf('rel="stylesheet"'));
});

test("the game is kept for the tab in a browser and for good in the app, through the same play-state code", () => {
  assert.equal(keeper(false), "sessionStorage");
  assert.equal(keeper(true), "localStorage");
  const js = readFileSync(new URL("../docs/js/play.js", import.meta.url), "utf8");
  const keepCode = js.slice(js.indexOf("const KEEP = "), js.indexOf("// --- the stage's menu"));
  assert.match(keepCode, /const store = \(\) => window\[keeper\(APP\)\];/);
  assert.doesNotMatch(keepCode, /sessionStorage|localStorage/, "keep(), forget() and kept() go through store()");
  assert.equal((keepCode.match(/store\(\)\./g) || []).length, 3);
});

test("the way in: the screen where the Fullscreen API is, the layout alone on an iPhone, none in the app", () => {
  assert.equal(fullWay({ app: true, api: true }), "app");
  assert.equal(fullWay({ app: true, api: false }), "app");
  assert.equal(fullWay({ api: true }), "screen");
  assert.equal(fullWay({ api: false }), "layout");
  // the Home Screen tip: once, where Safari can add the page and gives it no full screen
  assert.equal(homeTip({ addable: true }), true);
  assert.equal(homeTip({ addable: true, seen: true }), false);
  assert.equal(homeTip({ addable: true, api: true }), false);
  assert.equal(homeTip({ addable: true, app: true }), false);
  assert.equal(homeTip({ addable: false }), false);
});

test("Escape closes one thing at a time, and only with nothing else open leaves the full layout; a tap never does", () => {
  const all = { top: "card", note: true, hint: true, piece: true, full: true };
  const order = [];
  const st = { ...all };
  for (;;) {
    const w = closing(st);
    if (!w) break;
    order.push(w);
    if (w === "view") st.top = null; else if (w === "full") st.full = false; else st[w] = false;
  }
  assert.deepEqual(order, ["view", "note", "hint", "piece", "full"]);
  assert.equal(closing({ full: false }), null);  // (play.js asks with full only for Escape: closeOne(true))
  const js = readFileSync(new URL("../docs/js/play.js", import.meta.url), "utf8");
  assert.equal((js.match(/closeOne\(true\)/g) || []).length, 1, "only Escape's listener asks to leave");
  assert.match(js, /const full = byKey && fullNow\(\) && !APP && !screenEl\(\) && !ending\(\);/);
});
