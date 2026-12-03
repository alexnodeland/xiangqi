// docs/js/board-ui.js: the one way the site's boards let a reader handle a piece (Alex, 2026-12-03: "represent that
// standardization in some more central way so that we can reuse it across the website"): a piece's moves and how the
// others answer it, its card and the hold that opens it, the hint's pulse; used by Play, the pieces chapter's boards to
// try and the strategy board, and found nowhere else. `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

// board-ui.js reads the page as it loads (through try-moves.js): a bare stand-in is enough to draw
globalThis.window ??= globalThis;
globalThis.document ??= { documentElement: { dataset: {} } };
globalThis.matchMedia ??= () => ({ matches: false });
const UI = await import("../docs/js/board-ui.js");
const { tipBoard } = await import("../docs/js/lessons.js");
const { analyse, opening, other, pieceAt, play } = await import("../docs/js/moves.js");

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const DATA = JSON.parse(read("docs/data/set.json"));
const GUIDE = JSON.parse(read("docs/data/move-guide.json"));
const LESSONS = JSON.parse(read("data/lessons.json"));
const count = (s, re) => (s.match(re) || []).length;

test("the strategy board shows a piece's moves as Play shows a piece looked at, and how the others answer it", () => {
  // "Give your cannon a screen": the black horse on its home point, the red cannon's aim through its screen
  const b = tipBoard(LESSONS.tips.find(t => t.id === "screen")), q = { x: 1, y: 0 };
  const v = UI.lookView(b.pos, q);
  assert.deepEqual([v.piece.side, v.piece.kind], ["black", "horse"]);
  const moves = analyse(b.pos, q.x, q.y).moves;
  assert.equal(count(v.lo, /class="look"/g), 1, "a dashed halo");
  assert.equal(count(v.lo, /class="lk"/g) + count(v.hi, /class="sight"/g), moves.length, "a ring or a sight for each move");
  assert.equal(count(v.lo, /class="lk"/g), moves.filter(m => !m.capture).length);
  // the red cannon could take it (through its screen); the black chariot beside it guards it
  assert.deepEqual(v.reactions.attackers.map(p => [p.side, p.kind, p.x, p.y]), [["red", "cannon", 1, 7]]);
  assert.deepEqual(v.reactions.guards.map(p => [p.side, p.kind, p.x, p.y]), [["black", "chariot", 0, 0]]);
  assert.equal(count(v.lo, /class="bu-atr"/g), 1, "the attacker ringed");
  assert.equal(count(v.lo, /class="bu-at"/g), 1, "and its arrow, from further than the next point");
  assert.equal(count(v.lo, /class="bu-gd"/g), 1, "the guard ringed");
  // under the board: its name as the card's button, its moves, the legend, and the answers in words for a screen reader
  assert.match(v.line, /^<button type="button" class="bu-name" aria-haspopup="dialog" aria-expanded="false">/);
  assert.match(v.line, /<b>Black horse<\/b>/);
  assert.match(v.line, / · 2 moves</);
  assert.match(v.line, /<span class="sr">Red cannon could take it\.<\/span>/);
  assert.match(v.line, /<span class="sr">Guarded by black chariot\.<\/span>/);
  // no piece there, nothing shown
  assert.equal(UI.lookView(b.pos, { x: 4, y: 4 }), null);
});

test("every answer the strategy board draws is the rules': who could take a piece, and who could take back", () => {
  let said = 0;
  const boards = LESSONS.tips.map(t => tipBoard(t).pos).concat([opening()]);
  for (const pos of boards) {
    for (const p of pos) {
      const r = UI.reactions(pos, p.x, p.y);
      for (const a of r.attackers) {
        assert.equal(a.side, other(p.side));
        assert.ok(analyse(pos, a.x, a.y).moves.some(m => m.x === p.x && m.y === p.y && m.capture), `${a.kind} takes ${p.kind}`);
      }
      // a guard could take back: were the piece the other side's, the guard could capture there
      const turned = pos.map(o => (o === p ? { ...o, side: other(o.side) } : o));
      for (const g of r.guards) {
        assert.equal(g.side, p.side);
        assert.ok(analyse(turned, g.x, g.y).moves.some(m => m.x === p.x && m.y === p.y && m.capture), `${g.kind} guards ${p.kind}`);
      }
      if (p.kind === "general") assert.deepEqual(r.guards, [], "a general is never guarded: taking it ends the game");
      // and the marks: a ring for each, an arrow only from further than the next point
      const lo = UI.reactionMarks(r, p);
      assert.equal(count(lo, /class="bu-atr"/g), r.attackers.length);
      assert.equal(count(lo, /class="bu-gd"/g), r.guards.length);
      assert.equal(count(lo, /class="bu-at"/g), r.attackers.filter(a => Math.abs(a.x - p.x) + Math.abs(a.y - p.y) > 1).length);
      said += r.attackers.length + r.guards.length;
    }
  }
  assert.ok(said > 40, `only ${said} answers across the boards`);
  // a soldier face to face with one: ringed, no arrow (there is no room for one)
  const pos = [{ side: "red", kind: "general", x: 4, y: 9 }, { side: "black", kind: "general", x: 3, y: 0 },
    { side: "red", kind: "soldier", x: 4, y: 4 }, { side: "black", kind: "soldier", x: 4, y: 3 }];
  const r = UI.reactions(pos, 4, 4);
  assert.deepEqual(r.attackers.map(a => a.kind), ["soldier"]);
  assert.equal(count(UI.reactionMarks(r, { x: 4, y: 4 }), /class="bu-at"/g), 0);
});

test("the strategy board: hover shows a piece, a tap keeps it, a tap off or Escape lets it go, a new position keeps one still there", () => {
  const none = { hover: null, pinned: null }, a = { x: 1, y: 0 }, b = { x: 7, y: 0 };
  assert.deepEqual(UI.looking(none, { type: "hover", q: a }), { hover: a, pinned: null });
  assert.deepEqual(UI.looking({ hover: a, pinned: null }, { type: "hover", q: null }), none, "the mouse leaves the board");
  const kept = UI.looking(none, { type: "pin", q: a });
  assert.deepEqual(kept, { hover: null, pinned: a });
  assert.deepEqual(UI.looking(kept, { type: "pin", q: { ...a } }), none, "a tap on it again lets it go");
  assert.deepEqual(UI.looking(kept, { type: "pin", q: b }), { hover: null, pinned: b }, "a tap on another keeps that one");
  assert.deepEqual(UI.looking({ hover: b, pinned: a }, { type: "off" }), none, "a tap off the pieces, or Escape");
  // an opening stepped on: the kept piece stays while it stands where it stood, and goes once it has moved
  const from = opening(), cannon = from.find(p => p.side === "red" && p.kind === "cannon" && p.x === 7);
  const to = play(from, cannon, 4, 7), horse = { x: 1, y: 9 };
  assert.deepEqual(UI.looking({ hover: null, pinned: horse }, { type: "pos", from, to }), { hover: null, pinned: horse });
  assert.deepEqual(UI.looking({ hover: null, pinned: { x: 7, y: 7 } }, { type: "pos", from, to }), none);
  // the lesson's position never changes: nothing in the strategy board's wiring moves a piece
  const ui = read("docs/js/board-ui.js"), wire = ui.slice(ui.indexOf("export function inspect("));
  assert.doesNotMatch(wire, /(?<![.\w])(play|move)\(/);
});

test("the strategy board opens a piece's card through the shared module, as Play does, its character the character card", () => {
  const black = UI.pieceCard({ side: "black", kind: "horse" }, DATA, GUIDE), red = UI.pieceCard({ side: "red", kind: "elephant" }, DATA, GUIDE);
  assert.equal(black.title, "Black horse");
  assert.match(black.html, /<button type="button" class="xc pc-char" lang="zh-Hant" aria-haspopup="dialog" aria-expanded="false" data-c="馬" data-side="black" data-kind="horse">/);
  assert.match(black.html, /<svg class="mg" /, "the lid's diagram");
  assert.match(black.html, /<a class="adv-link" href="learn-pieces\.html#horse">The horse in the guide<\/a>/);
  assert.match(black.html, /<button type="button" class="adv-x" aria-label="Close">/);
  assert.ok(black.said.startsWith("Black horse, 馬. ") && black.said.endsWith(DATA.pieces.find(p => p.id === "horse").rule));
  assert.match(red.html, /data-c="相" data-side="red" data-kind="elephant"/);
  // the strategy board: a hold (board-ui.js holds()), i or Shift+Enter, or the name under the board opens the card, in a
  // popover of its own; its words load with the first card opened
  const ui = read("docs/js/board-ui.js"), wire = ui.slice(ui.indexOf("export function inspect("));
  assert.match(wire, /const openCard = \(q, from\) => \{ const p = pieceAt\(pos, q\.x, q\.y\); if \(p\) popCard\(p, field, from \|\| btn\(q\), load\); \};/);
  assert.match(wire, /const hold = holds\(field, \{ ok: \(x, y\) => !!pieceAt\(pos, x, y\), at: centerOf, card: \(x, y\) => openCard\(\{ x, y \}\) \}\);/);
  assert.match(wire, /if \(cardKey\(e\)\) \{ e\.preventDefault\(\); openCard\(xy\(b\), b\); return; \}/);
  assert.match(wire, /name\.addEventListener\("click", e => \{ const b = e\.target\.closest\("\.bu-name"\), q = shown\(\); if \(b && q\) openCard\(q, b\); \}\);/);
  // the keyboard on a piece hears its line: its moves, and who could take it and who guards it, in words
  assert.match(wire, /if \(!name\.id\) name\.id = "bu-line";/);
  assert.match(wire, /aria-describedby="\$\{name\.id\}" aria-label=/);
  const pop = ui.slice(ui.indexOf("export async function popCard("), ui.indexOf("// --- a board whose pieces are looked at"));
  assert.match(pop, /const k = pieceCard\(p, d\.data, d\.guide\);/);
  // its Escape comes after the character card's (charcard.js, loaded first) and before the page's
  assert.match(pop, /addEventListener\("keydown", e => \{ if \(e\.key === "Escape" && pop && !pop\.hidden\) \{ e\.preventDefault\(\); e\.stopImmediatePropagation\(\); closePop\(\); \} \}, true\);/);
  assert.match(pop, /!\(e\.target\.closest && e\.target\.closest\("#xq-cc, button\.xc"\)\)/, "a tap in the character card leaves the card open");
  // lessons-ui.js hands each position it draws to the shared module, and loads the cards' guide only when one opens
  const ls = read("docs/js/lessons-ui.js");
  // (only on the strategy board's page: Reading a move, which runs the same module, never loads it)
  assert.match(ls, /\nif \(sb\) import\("\.\/board-ui\.js\?v=[0-9a-f]{10}"\)\.then\(m => \{\n  pieces = m\.inspect\(sb\.querySelector\("\.sb-field"\)/);
  assert.doesNotMatch(ls, /^import [^\n]*board-ui/m);
  assert.match(ls, /s\.setAttribute\("aria-label", label\);\n  drawn = b\.pos;\n  if \(pieces\) pieces\.set\(b\.pos\);\n\}/);
  assert.match(ls, /  if \(drawn\) pieces\.set\(drawn\);\n/, "a position drawn before it loaded is handed over");
  assert.match(ls, /load: \(\) => \(guide \|\| \(guide = json\("move-guide\.json"\)/);
  // the board keeps its pieces' buttons and the hold's ring as it draws each position (only its <svg> is drawn again)
  assert.doesNotMatch(ls.slice(ls.indexOf("function sbDraw("), ls.indexOf("let lessons = null")), /field\.innerHTML =/);
  // and the page: no role on the field (its buttons would be hidden in an image), the name's place under the board
  const html = read("docs/learn-strategy.html");
  assert.match(html, /<div class="try-board"><div class="try-field sb-field"><\/div><\/div>\n\s*<p class="sb-cap" aria-live="polite"><\/p>\n\s*<div class="sb-pc" hidden><\/div>/);
});

test("board-ui.js is the only place a handled piece is drawn, held, carded or answered", () => {
  // everything a reader sees when they handle a piece: the lid's symbols for its moves, the looking set, the lines of
  // the answers, the hint's point and its pulse, the hold's ring and timer, the card's markup, the board to try
  const SIGNS = [/class="(look|lk|sight|sel|hto|hto-p)[" ]/, /hold-ring/, /class="xc pc-char"/, /class="pc-head"/, /class="bu-/,
    /const SAY = \{/, /(?<!function )\bpress\(\w+, ev?\)/, /setTimeout\([^;]*\bHOLD\)/, /function mount\(/, /\breachable\(/, /\bm\.capture\) hi \+= (on\()?MARK\.target/];
  const sources = readdirSync(new URL("../docs/js", import.meta.url)).filter(f => f.endsWith(".js") && f !== "board-ui.js" && f !== "moves.js")
    .map(f => [`docs/js/${f}`, read(`docs/js/${f}`)])
    .concat(readdirSync(new URL("../docs", import.meta.url)).filter(f => f.endsWith(".html"))
      .map(f => [`docs/${f}`, [...read(`docs/${f}`).matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join("\n")]));
  const hits = [];
  for (const [f, src] of sources) for (const re of SIGNS) if (re.test(src)) hits.push(`${f}: ${re}`);
  assert.deepEqual(hits, []);
  const ui = read("docs/js/board-ui.js");
  for (const re of SIGNS.filter(r => !/hto|bu-|const SAY|press|HOLD|reachable/.test(String(r)))) assert.match(ui, re, "board-ui.js has " + re);
  // and every board that lets a piece be handled does it through it
  const play = read("docs/js/play.js");
  assert.match(play, /^import \{ INFO_ICON, cardKey, hintMarks, holds, list, moveMarks, movesOf, pieceCard, stackOf \} from "\.\/board-ui\.js\?v=[0-9a-f]{10}";$/m);
  assert.match(play, /if \(s\.selected\) \{ const m = moveMarks\(s, \(x, y\) => \[vx\(x\), vy\(y\)\]\); lo \+= m\.lo; hi \+= m\.hi; \}/);
  assert.match(play, /const a = l && !inspect \? movesOf\(pos, selected\.x, selected\.y, \["check", "face"\]\) : null;/);
  assert.match(read("docs/learn-pieces.html"), /if \(B\) B\.mount\(card\.querySelector\("\.pw-slot"\), id\);/);
  assert.match(read("docs/js/play3d.js"), /^import \{ pulse \} from "\.\/board-ui\.js\?v=[0-9a-f]{10}";$/m);
  // a board to try draws its piece's marks as the others do
  assert.match(ui.slice(ui.indexOf("export function mount("), ui.indexOf("export function nearest(")), /const me = pos\[0\], s = movesOf\(pos, me\.x, me\.y\), m = moveMarks\(s\);/);
});

test("a piece's marks: the lid's symbols for a lifted piece or a board to try, the looking set for one looked at", () => {
  const pos = opening(), cannon = pos.find(p => p.side === "red" && p.kind === "cannon" && p.x === 7);
  const s = UI.movesOf(pos, cannon.x, cannon.y);
  const lifted = UI.moveMarks({ selected: cannon, ...s }), looked = UI.moveMarks({ selected: cannon, inspect: true, ...s });
  assert.equal(count(lifted.lo, /class="mv"/g), s.moves.filter(m => !m.capture).length);
  assert.equal(count(lifted.hi, /class="cap"/g), s.moves.filter(m => m.capture).length);
  assert.equal(count(lifted.lo, /class="sel"/g), 1);
  assert.equal(count(looked.lo, /class="lk"/g), s.moves.filter(m => !m.capture).length);
  assert.equal(count(looked.hi, /class="sight"/g), s.moves.filter(m => m.capture).length);
  assert.doesNotMatch(looked.lo + looked.hi, /class="(mv|cap|sel)"/);
  // black at the bottom: the marks turn with the board
  const turned = UI.moveMarks({ selected: cannon, ...s }, (x, y) => [8 - x, 9 - y]);
  assert.match(turned.lo, /<g class="sel" transform="translate\(160 318\)">/);
  // a board to try marks the blocked points and the pieces in the way too; Play's crosses are only the rules' (check,
  // the generals facing)
  const horse = UI.movesOf(pos, 1, 9);
  assert.ok(horse.crosses.length === 0 || horse.crosses.every(c => typeof c.onPiece === "boolean"));
  const leg = [{ side: "red", kind: "horse", x: 4, y: 5 }, { side: "red", kind: "soldier", x: 4, y: 4 },
    { side: "red", kind: "general", x: 4, y: 9 }, { side: "black", kind: "general", x: 3, y: 0 }];
  assert.equal(UI.movesOf(leg, 4, 5).crosses.length, 2, "the two moves past its leg");
  assert.equal(UI.movesOf(leg, 4, 5, ["check", "face"]).crosses.length, 0);
});

test("a hint's point pulses while the hint is up, and stands still with reduced motion", () => {
  const empty = UI.hintMarks({ x: 2, y: 7, onPiece: false }, undefined, 2000), take = UI.hintMarks({ x: 2, y: 2, onPiece: true }, undefined, 2000);
  assert.match(empty.lo, /<circle class="hto-p" cx="260" cy="818" r="30" style="animation-delay:-400ms"\/><circle class="hto" /);
  assert.match(take.hi, /<circle class="hto ring" [^>]*\/><circle class="hto-p ring" [^>]*style="animation-delay:-400ms"\/>/);
  assert.equal(empty.hi + take.lo, "");
  // its phase is the clock's, so a board drawn again carries on the pulse rather than starting it over
  for (const t of [0, 799, 1600, 4321]) assert.match(UI.hintMarks({ x: 0, y: 0 }, undefined, t).lo, new RegExp(`animation-delay:-${Math.round(t % UI.PULSE)}ms`));
  // the 3D board's pulse: it grows and fades over each PULSE ms; with reduced motion, the same at every moment
  const at = t => UI.pulse(t, false, 1.9), still = t => UI.pulse(t, true, 1.9);
  assert.deepEqual(at(0), { scale: 1, opacity: 0.9 });
  assert.ok(at(UI.PULSE * 0.5).scale > 1.7 && at(UI.PULSE * 0.5).opacity < 0.5);
  assert.ok(at(UI.PULSE - 1).opacity < 0.01);
  assert.deepEqual(at(UI.PULSE + 100), at(100), "it repeats");
  for (const t of [0, 300, 900, 5000]) assert.deepEqual(still(t), still(0));
  // the 2D board: play.css animates the ring for PULSE ms, and under reduced motion takes the animation away, leaving
  // the still emphasis the 3D board shows (the same scale and opacity)
  const css = read("docs/css/play.css");
  const rule = css.match(/\.play-field \.hto-p\{([^}]*)\}/)[1], ring = css.match(/\.play-field \.hto-p\.ring\{([^}]*)\}/)[1];
  assert.match(rule, new RegExp(`animation:hto-grow ${UI.PULSE / 1000}s cubic-bezier\\(\\.33,1,\\.68,1\\) infinite,hto-fade ${UI.PULSE / 1000}s linear infinite`));
  assert.match(css, /@keyframes hto-grow\{from\{transform:scale\(1\)\}to\{transform:scale\(var\(--hto-s\)\)\}\}/);
  assert.match(css, new RegExp(`@keyframes hto-fade\\{from\\{opacity:${String(at(0).opacity).replace("0.", "\\.")}\\}to\\{opacity:0\\}\\}`));
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)\{\.play-field \.hto-p\{animation:none\}\}/);
  const num = (s, re) => +s.match(re)[1];
  assert.equal(num(rule, /--hto-s:([\d.]+)/), 1.9);
  assert.equal(num(rule, /transform:scale\(([\d.]+)\)/), +still(0).scale.toFixed(3));
  assert.equal(num(rule, /opacity:([\d.]+)/), still(0).opacity);
  assert.equal(num(ring, /transform:scale\(([\d.]+)\)/), +UI.pulse(0, true, num(ring, /--hto-s:([\d.]+)/)).scale.toFixed(3));
  // Play draws it, and the 3D board pulses its own, re-arming its timer only without reduced motion
  assert.match(read("docs/js/play.js"), /const m = hintMarks\(s\.hintTo, \(x, y\) => \[vx\(x\), vy\(y\)\], performance\.now\(\)\);/);
  const p3 = read("docs/js/play3d.js");
  assert.match(p3, /pulsing\(put\(marks, s\.hintTo\.onPiece \? ring\(17\.8, 19\.8\) : ring\(10\.2, 12\.2\), "pulse", x, z, \{ lay: 1 \}\), s\.hintTo\.onPiece \? 1\.35 : 1\.9\);/);
  assert.match(p3, /const k = pulse\(performance\.now\(\), reduced, top\);/);
  assert.match(p3, /if \(!reduced\) pulseTimer = setTimeout\(step, live\(\) \? 33 : 400\);/);
  assert.match(p3, /if \(!mesh\.parent\) return;/, "it stops when the hint goes and the marks are cleared");
});
