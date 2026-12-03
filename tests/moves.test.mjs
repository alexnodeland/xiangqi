// docs/js/moves.js, the move rules behind the board on each of the guide's piece cards: `node --test "tests/*.test.mjs"`.
// Points are {x, y}: x 0–8 left to right as red sees the board, y 0 at black's back rank to 9 at red's.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { KINDS, SCENARIOS, allMoves, analyse, capture, current, explain, facing, fen, fromIccs, iccs, inCheck, legal, move, newGame, notation,
  opening, outcome, play, reachable, takeBack, toMove } from "../docs/js/moves.js";

const R = (kind, x, y) => ({ side: "red", kind, x, y }), B = (kind, x, y) => ({ side: "black", kind, x, y });
const pts = list => list.map(m => `${m.x},${m.y}`).sort();
const to = (pos, x, y) => pts(analyse(pos, x, y).moves);
const why = (pos, x, y, reason) => pts(analyse(pos, x, y).blocked.filter(b => b.why === reason));

test("the general steps one point straight and stays in his palace", () => {
  assert.deepEqual(to([R("general", 4, 8)], 4, 8), pts([{ x: 4, y: 7 }, { x: 4, y: 9 }, { x: 3, y: 8 }, { x: 5, y: 8 }]));
  assert.deepEqual(to([R("general", 3, 7)], 3, 7), ["3,8", "4,7"]);
  assert.deepEqual(why([R("general", 3, 7)], 3, 7, "palace"), ["2,7", "3,6"]);
  // black's palace is at the top
  assert.deepEqual(to([B("general", 5, 2)], 5, 2), ["4,2", "5,1"]);
  assert.deepEqual(why([B("general", 5, 2)], 5, 2, "palace"), ["5,3", "6,2"]);
});

test("the advisor steps one point diagonally and stays in the palace", () => {
  assert.deepEqual(to([R("advisor", 4, 8)], 4, 8), ["3,7", "3,9", "5,7", "5,9"]);
  assert.deepEqual(to([R("advisor", 3, 9)], 3, 9), ["4,8"]);
  assert.deepEqual(why([R("advisor", 5, 7)], 5, 7, "palace"), ["4,6", "6,6", "6,8"]);
  assert.deepEqual(to([B("advisor", 3, 0)], 3, 0), ["4,1"]);
  assert.deepEqual(why([B("advisor", 4, 1)], 4, 1, "palace"), []);
});

test("the elephant moves two points diagonally, unless its eye is blocked, and never crosses the river", () => {
  assert.deepEqual(to([R("elephant", 4, 7)], 4, 7), ["2,5", "2,9", "6,5", "6,9"]);
  // on its own bank: the two moves over the river are not allowed
  assert.deepEqual(to([R("elephant", 2, 5)], 2, 5), ["0,7", "4,7"]);
  assert.deepEqual(why([R("elephant", 2, 5)], 2, 5, "river"), ["0,3", "4,3"]);
  // a piece of either side on the eye blocks the move through it, and only that one
  for (const eye of [R("soldier", 3, 6), B("soldier", 3, 6)]) {
    const pos = [R("elephant", 4, 7), eye];
    assert.deepEqual(to(pos, 4, 7), ["2,9", "6,5", "6,9"]);
    const b = analyse(pos, 4, 7).blocked;
    assert.deepEqual(b, [{ x: 2, y: 5, why: "eye", by: { x: 3, y: 6 } }]);
    assert.deepEqual(analyse(pos, 4, 7).inWay, [{ x: 3, y: 6, why: "eye" }]);
  }
  // a piece beside it, not on the diagonal, blocks nothing
  assert.deepEqual(to([R("elephant", 4, 7), R("soldier", 4, 6)], 4, 7), ["2,5", "2,9", "6,5", "6,9"]);
  // black's elephant stays on black's half
  assert.deepEqual(to([B("elephant", 2, 4)], 2, 4), ["0,2", "4,2"]);
  assert.deepEqual(why([B("elephant", 2, 4)], 2, 4, "river"), ["0,6", "4,6"]);
});

test("the horse moves one straight and one diagonally, and a piece on its leg blocks only the moves past it", () => {
  const open = to([R("horse", 4, 5)], 4, 5);
  assert.deepEqual(open, ["2,4", "2,6", "3,3", "3,7", "5,3", "5,7", "6,4", "6,6"]);
  for (const leg of [R("soldier", 4, 4), B("soldier", 4, 4)]) {
    const pos = [R("horse", 4, 5), leg], a = analyse(pos, 4, 5);
    assert.deepEqual(pts(a.moves), ["2,4", "2,6", "3,7", "5,7", "6,4", "6,6"]);
    assert.deepEqual(pts(a.blocked), ["3,3", "5,3"]);
    assert.ok(a.blocked.every(b => b.why === "leg" && b.by.x === 4 && b.by.y === 4));
    assert.deepEqual(a.inWay, [{ x: 4, y: 4, why: "leg" }]);
  }
  // pieces on the diagonals touch no leg
  const ring = [[3, 4], [5, 4], [3, 6], [5, 6]].map(([x, y]) => B("soldier", x, y));
  assert.deepEqual(to([R("horse", 4, 5), ...ring], 4, 5), open);
  // in a corner: two moves, and a leg there blocks one each
  assert.deepEqual(to([R("horse", 0, 9)], 0, 9), ["1,7", "2,8"]);
  assert.deepEqual(to([R("horse", 0, 9), R("chariot", 1, 9)], 0, 9), ["1,7"]);
});

test("the chariot slides until a piece is in the way, and captures the first enemy it meets", () => {
  const pos = [R("chariot", 1, 5), R("soldier", 6, 5), B("cannon", 1, 2), B("horse", 1, 0)];
  const a = analyse(pos, 1, 5);
  assert.deepEqual(pts(a.moves), ["0,5", "1,2", "1,3", "1,4", "1,6", "1,7", "1,8", "1,9", "2,5", "3,5", "4,5", "5,5"]);
  assert.deepEqual(a.moves.filter(m => m.capture).map(m => m.capture.kind), ["cannon"]);
  // past its own soldier, and past the cannon it captures (so not the horse behind it either)
  assert.deepEqual(pts(a.blocked), ["1,0", "1,1", "7,5", "8,5"]);
  assert.ok(a.blocked.every(b => b.why === "line"));
  assert.deepEqual(a.blocked.find(b => b.x === 8).by, { x: 6, y: 5 });
  assert.deepEqual(a.inWay, [{ x: 6, y: 5, why: "own" }]);
});

test("the cannon moves like the chariot but captures only by jumping exactly one screen", () => {
  // over the screen to the first piece behind it
  const pos = [R("cannon", 1, 7), B("cannon", 1, 2), B("horse", 1, 0)];
  const a = analyse(pos, 1, 7);
  assert.deepEqual(a.moves.filter(m => m.capture).map(m => `${m.x},${m.y}`), ["1,0"]);
  assert.ok(!a.moves.some(m => m.x === 1 && m.y <= 2 && !m.capture));  // nothing at or past the screen but the capture
  assert.deepEqual(pts(a.blocked), ["1,1"]);
  assert.deepEqual(a.inWay, [{ x: 1, y: 2, why: "screen" }]);
  assert.equal(a.moves.length, 4 + 1 + 7 + 2 + 1);  // up to the screen, left, right, down, and the capture
  // an enemy right in its line with nothing between: not a capture, it's the screen
  assert.deepEqual(analyse([R("cannon", 4, 7), B("horse", 4, 6)], 4, 7).moves.filter(m => m.capture), []);
  // two pieces between: no capture (it takes the soldier right behind the screen, never the chariot past it)
  const two = analyse([R("cannon", 4, 7), B("horse", 4, 5), B("soldier", 4, 4), B("chariot", 4, 2)], 4, 7);
  assert.deepEqual(two.moves.filter(m => m.capture).map(m => m.capture.kind), ["soldier"]);
  assert.deepEqual(why([R("cannon", 4, 7), B("horse", 4, 5), B("soldier", 4, 4), B("chariot", 4, 2)], 4, 7, "line"),
    ["4,0", "4,1", "4,2", "4,3"]);
  // its own piece behind the screen is not taken, and stops the line
  const own = analyse([R("cannon", 4, 7), B("horse", 4, 5), R("soldier", 4, 3), B("chariot", 4, 1)], 4, 7);
  assert.deepEqual(own.moves.filter(m => m.capture), []);
  assert.deepEqual(pts(own.blocked), ["4,0", "4,1", "4,2", "4,3", "4,4"]);
  // either side's piece is a screen
  assert.deepEqual(analyse([R("cannon", 4, 7), R("horse", 4, 5), B("chariot", 4, 1)], 4, 7)
    .moves.filter(m => m.capture).map(m => m.capture.kind), ["chariot"]);
});

test("the soldier steps forward; across the river also sideways; never back", () => {
  // red on its own bank (y 5) hasn't crossed yet
  const home = analyse([R("soldier", 2, 5)], 2, 5);
  assert.deepEqual(pts(home.moves), ["2,4"]);
  assert.deepEqual(why([R("soldier", 2, 5)], 2, 5, "sideways"), ["1,5", "3,5"]);
  assert.deepEqual(why([R("soldier", 2, 5)], 2, 5, "back"), ["2,6"]);
  // across: forward or sideways
  assert.deepEqual(to([R("soldier", 2, 4)], 2, 4), ["1,4", "2,3", "3,4"]);
  assert.deepEqual(why([R("soldier", 2, 4)], 2, 4, "back"), ["2,5"]);
  // on the far edge: sideways only
  assert.deepEqual(to([R("soldier", 0, 0)], 0, 0), ["1,0"]);
  // black goes the other way: across at y 5
  assert.deepEqual(to([B("soldier", 4, 4)], 4, 4), ["4,5"]);
  assert.deepEqual(to([B("soldier", 4, 5)], 4, 5), ["3,5", "4,6", "5,5"]);
  assert.deepEqual(why([B("soldier", 4, 5)], 4, 5, "back"), ["4,4"]);
});

test("every piece captures only the other side", () => {
  for (const kind of KINDS) {
    const at = { general: [4, 8], advisor: [4, 8], elephant: [4, 7], horse: [4, 5], chariot: [4, 5], cannon: [4, 5], soldier: [4, 4] }[kind];
    const me = R(kind, ...at);
    const shape = analyse([me], ...at);
    const reach = [...shape.moves, ...shape.blocked.filter(b => b.why === "line")];
    // put a piece of its own side on every point it could reach: it may move to none of them
    const own = [me, ...reach.map(m => R("soldier", m.x, m.y))];
    assert.deepEqual(analyse(own, ...at).moves.filter(m => m.capture && m.capture.side === "red"), [], kind);
    assert.ok(!analyse(own, ...at).moves.some(m => own.some(q => q !== me && q.x === m.x && q.y === m.y)), kind);
    // and black ones there: whatever it lands on is a capture of a black piece
    const theirs = [me, ...shape.moves.map(m => B("soldier", m.x, m.y))];
    assert.ok(analyse(theirs, ...at).moves.every(m => !m.capture || m.capture.side === "black"), kind);
  }
});

test("the generals may not face each other on an open file", () => {
  assert.ok(facing([R("general", 4, 9), B("general", 4, 0)]));
  assert.ok(!facing([R("general", 4, 9), B("general", 4, 0), R("soldier", 4, 6)]));
  assert.ok(!facing([R("general", 3, 9), B("general", 4, 0)]));
  // the general can't step onto the black general's open file
  const g = [R("general", 3, 8), B("general", 4, 0)];
  assert.deepEqual(to(g, 3, 8), ["3,7", "3,9"]);
  assert.deepEqual(why(g, 3, 8, "face"), ["4,8"]);
  assert.deepEqual(why(g, 3, 8, "palace"), ["2,8"]);
  // with a piece between them on that file, he can
  assert.deepEqual(to([...g, B("soldier", 4, 3)], 3, 8), ["3,7", "3,9", "4,8"]);
  // the only piece between them can move along the file but not off it
  const pin = [R("general", 4, 9), B("general", 4, 0), R("chariot", 4, 5)];
  const c = analyse(pin, 4, 5);
  assert.ok(c.moves.length > 0 && c.moves.every(m => m.x === 4), pts(c.moves).join(" "));
  assert.equal(c.blocked.filter(b => b.why === "face").length, 8);  // all eight points off the file
});

test("no move may leave its own general to be captured", () => {
  // a black chariot down file 3: the general can't step onto it
  const pos = [R("general", 4, 9), B("chariot", 3, 2)];
  assert.deepEqual(why(pos, 4, 9, "check"), ["3,9"]);
  assert.ok(inCheck([R("general", 3, 9), B("chariot", 3, 2)], "red"));
  assert.ok(!inCheck(pos, "red"));
});

test("moving a piece takes what was on the point and leaves the rest", () => {
  const pos = [R("chariot", 1, 5), B("cannon", 1, 2), R("soldier", 6, 5)];
  const after = play(pos, pos[0], 1, 2);
  assert.deepEqual(after, [R("chariot", 1, 2), R("soldier", 6, 5)]);
  assert.equal(pos.length, 3);  // the position it was given is unchanged
});

test("the opening position: red has 44 moves", () => {
  // chariots 2 + 2, horses 2 + 2, elephants 2 + 2, advisors 1 + 1, general 1, cannons 12 + 12, soldiers 5
  const pos = opening();
  assert.equal(pos.length, 32);
  const by = {};
  for (const m of allMoves(pos, "red")) by[m.from.kind] = (by[m.from.kind] || 0) + 1;
  assert.deepEqual(by, { chariot: 4, horse: 4, elephant: 4, advisor: 2, general: 1, cannon: 24, soldier: 5 });
  assert.equal(allMoves(pos, "black").length, 44);  // and black, the mirror image
});

test("each scenario starts with its own rule showing", () => {
  const start = kind => { const pos = SCENARIOS[kind]; return { pos, a: analyse(pos, pos[0].x, pos[0].y) }; };
  for (const kind of KINDS) {
    const { pos, a } = start(kind);
    assert.equal(pos[0].side, "red", kind);
    assert.equal(pos[0].kind, kind, kind);
    assert.ok(a.moves.length > 0, kind + " can move");
    assert.equal(new Set(pos.map(p => `${p.x},${p.y}`)).size, pos.length, kind + ": one piece per point");
    assert.ok(!inCheck(pos, "red") && !inCheck(pos, "black"), kind + ": nobody in check");
  }
  const reasons = kind => new Set(start(kind).a.blocked.map(b => b.why));
  assert.ok(reasons("general").has("palace") && reasons("general").has("face"));
  assert.ok(reasons("advisor").has("palace"));
  assert.deepEqual(start("advisor").a.moves.map(m => `${m.x},${m.y}`), ["4,8"]);
  assert.ok(reasons("elephant").has("eye") && reasons("elephant").has("river"));
  assert.ok(reasons("horse").has("leg"));
  assert.ok(start("horse").a.moves.some(m => m.capture));
  assert.ok(start("chariot").a.inWay.some(w => w.why === "own") && start("chariot").a.moves.some(m => m.capture));
  assert.ok(start("cannon").a.inWay.some(w => w.why === "screen") && start("cannon").a.moves.some(m => m.capture));
  assert.ok(reasons("soldier").has("sideways") && reasons("soldier").has("back"));
  // one step forward and the soldier is across: sideways now, and the black horse to take
  const { pos } = start("soldier");
  const across = play(pos, pos[0], 2, 4);
  assert.deepEqual(to(across, 2, 4), ["1,4", "2,3", "3,4"]);
  assert.equal(analyse(across, 2, 4).moves.find(m => m.x === 3).capture.kind, "horse");
});

// the sentences the board's line can say, by explain()'s keys (board-ui.js SAY, the board to try's; try-moves.js draws
// the board)
const TRY = ["try-moves.js", "board-ui.js"].map(f => readFileSync(new URL(`../docs/js/${f}`, import.meta.url), "utf8")).join("\n");
const SAY = new Set([...TRY.slice(TRY.indexOf("const SAY = {"), TRY.indexOf("};", TRY.indexOf("const SAY = {")))
  .matchAll(/^\s+(\w+): t\(/gm)].map(m => m[1]));

test("the line by each board explains every position its piece can reach, and only what that position shows", () => {
  assert.ok(SAY.size > 10, [...SAY].join(" "));
  const used = new Set();
  for (const kind of KINDS) {
    const all = reachable(SCENARIOS[kind]);
    assert.ok(all.length > 1, kind + " can move");
    for (const pos of all) {
      const me = pos[0], a = analyse(pos, me.x, me.y), keys = explain(kind, a), at = `${kind} on ${me.x},${me.y}`;
      assert.equal(me.kind, kind);
      assert.ok(keys.length > 0, at + ": nothing to say");
      for (const k of keys) { assert.ok(SAY.has(k), `${at}: no sentence for ${k}`); used.add(k); }
      // the sentences that count are true where they are said
      if (keys.includes("leg")) assert.equal(a.blocked.filter(b => b.why === "leg").length, 2, at);
      if (keys.includes("bank")) assert.equal(a.blocked.filter(b => b.why === "river").length, 2, at);
      if (keys.includes("corner")) assert.equal(a.moves.length, 1, at);
      if (keys.includes("centre")) assert.equal(a.moves.length, 4, at);
      if (keys.includes("jump")) assert.ok(a.inWay.some(w => w.why === "screen") && a.moves.some(m => m.capture), at);
    }
  }
  // and every sentence is said somewhere: a line no position gives is dead weight
  assert.deepEqual([...SAY].filter(k => !used.has(k)), []);
  // each card starts on the point its scenario was chosen for
  const first = kind => explain(kind, analyse(SCENARIOS[kind], SCENARIOS[kind][0].x, SCENARIOS[kind][0].y));
  assert.deepEqual(KINDS.map(first), [["face"], ["corner"], ["eye", "bank"], ["leg"], ["own", "take"], ["jump"], ["home"]]);
});

test("every string the cards and the play page write has a Traditional Chinese translation", () => {
  // try-moves.js and Learn's own scripts (the pieces' cards, the talk) pass each sentence and name they show through
  // t() as a literal; src/i18n.py hands data/i18n/zh-Hant.json's "js" to the Chinese pages, and nothing else would
  // notice one missing
  const html = ["guide.html", "learn-pieces.html", "learn-reading.html", "learn-strategy.html", "learn-talk.html"]
    .map(f => readFileSync(new URL(`../docs/${f}`, import.meta.url), "utf8")).join("\n");
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join("\n");
  // and the play page's scripts (play.js, its advisor, advisor.js, its taps and card, play-state.js, and its review,
  // review.js), which build every line of its game
  // and the Learn page's illustrated lessons (lessons-ui.js)
  const PLAY = ["play.js", "advisor.js", "play-state.js", "review.js", "lessons-ui.js"].map(f => readFileSync(new URL(`../docs/js/${f}`, import.meta.url), "utf8")).join("\n");
  const src = TRY + "\n" + inline + "\n" + PLAY;
  const js = JSON.parse(readFileSync(new URL("../data/i18n/zh-Hant.json", import.meta.url), "utf8")).js;
  const keys = [...src.matchAll(/\bt\("((?:[^"\\]|\\.)*)"\)/g)].map(m => JSON.parse(`"${m[1]}"`));
  assert.ok(keys.length > 20, `only ${keys.length} strings found`);
  assert.ok(keys.includes("Start again") && keys.includes("The pieces didn't load. Try reloading the page."), keys.join(" | "));
  assert.ok(keys.includes("Your move.") && keys.includes("Check!"), "play.js's strings are read too");
  assert.ok(keys.includes("Why") && keys.includes("Show the line"), "and the advisor's");
  assert.ok(keys.includes("A blunder (??).") && keys.includes("{n} inaccuracies"), "and the review's");
  const missing = keys.filter(k => !(k in js));
  assert.deepEqual(missing, []);
  // and every placeholder in an English template survives in its translation
  for (const k of keys) {
    const holes = s => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join(",");
    assert.equal(holes(js[k]), holes(k), k);
  }
});

// --- a whole game: the play page (play.js) -------------------------------------------------------------------------
const game = start => ({ positions: [start], moves: [] });  // red to move
const moves = (g, list) => list.reduce((g, s) => { const m = fromIccs(s); return move(g, m.from.x, m.from.y, m.x, m.y); }, g);

test("a game: red moves first, only the side to move moves, only legally, and moves can be taken back", () => {
  let g = newGame();
  assert.equal(toMove(g), "red");
  assert.equal(legal(g, 1, 0, 2, 2), null, "black's horse can't move on red's turn");
  assert.ok(legal(g, 7, 7, 7, 0), "the cannon takes the horse over the black cannon");
  assert.equal(legal(g, 7, 7, 7, 1), null, "but can't stop past its screen");
  assert.throws(() => move(g, 4, 9, 4, 7), /illegal/);
  g = move(g, 7, 7, 4, 7);  // 炮二平五
  assert.equal(toMove(g), "black");
  assert.equal(g.positions.length, 2);
  assert.ok(legal(g, 1, 0, 2, 2));
  g = move(g, 1, 0, 2, 2);
  assert.deepEqual(takeBack(g, 2), newGame());
  assert.deepEqual(takeBack(newGame(), 2), newGame());
});

test("checkmate: in check with no way out loses", () => {
  // two red chariots: one checks along black's back rank, the other holds the rank in front of it
  const pos = [R("general", 5, 9), R("chariot", 0, 0), R("chariot", 8, 1), B("general", 3, 0)];
  const g = { positions: [pos], moves: [{}] };  // black to move
  assert.equal(toMove(g), "black");
  assert.ok(inCheck(pos, "black"));
  assert.deepEqual(outcome(g), { winner: "red", why: "checkmate" });
  // the generals' face-off counts as an attack: red's general on file 4 stops black's general stepping onto it
  const face = [R("general", 4, 9), R("chariot", 0, 0), R("chariot", 8, 1), B("general", 3, 0), B("advisor", 3, 2)];
  assert.deepEqual(analyse(face, 3, 0).moves, []);
  assert.deepEqual(outcome({ positions: [face], moves: [{}] }), { winner: "red", why: "checkmate" });
  // one escape square is enough to go on
  assert.equal(outcome({ positions: [[R("general", 5, 9), R("chariot", 0, 0), B("general", 3, 0)]], moves: [{}] }), null);
});

test("stalemate: no legal move, though not in check, loses too", () => {
  // black's general isn't attacked, but every point it could step to is: rank 1 by the chariot, file 4 by the face-off
  const pos = [R("general", 4, 9), R("chariot", 0, 1), B("general", 3, 0)];
  const g = { positions: [pos], moves: [{}] };
  assert.ok(!inCheck(pos, "black"));
  assert.deepEqual(allMoves(pos, "black"), []);
  assert.deepEqual(outcome(g), { winner: "red", why: "stalemate" });
  // red to move in the same position is no stalemate
  assert.equal(outcome(game(pos)), null);
});

test("a draw when neither side has a piece that can cross the river", () => {
  const pos = [R("general", 4, 9), R("advisor", 4, 8), R("elephant", 2, 9), B("general", 3, 0), B("elephant", 6, 0)];
  assert.deepEqual(outcome(game(pos)), { winner: null, why: "material" });
  assert.equal(outcome(game([...pos, B("soldier", 0, 3)])), null);
});

test("the same position three times: a draw, unless one side checked all the way round, and then it loses", () => {
  // both horses out and back, twice: the opening stands for the third time
  const shuffle = ["b0c2", "b9c7", "c2b0", "c7b9"];
  const g = moves(newGame(), [...shuffle, ...shuffle]);
  assert.equal(outcome(moves(newGame(), [...shuffle, ...shuffle.slice(0, 3)])), null);
  assert.equal(outcome(moves(newGame(), shuffle)), null, "twice is not yet");
  assert.deepEqual(outcome(g), { winner: null, why: "repetition" });
  // red's chariot checks along rank 9, then rank 8, and the black general steps between them: perpetual check
  const pos = [R("general", 3, 9), R("chariot", 0, 1), B("general", 4, 0)];
  const cycle = ["a8a9", "e9e8", "a9a8", "e8e9"];
  const p = moves(game(pos), [...cycle, ...cycle]);
  assert.ok(p.moves.every((_, i) => i % 2 || inCheck(p.positions[i + 1], "black")), "red checked with every move");
  assert.deepEqual(outcome(p), { winner: "black", why: "perpetual" });
});

test("positions and moves in the engine's notation: FEN, and ICCS files a–i and ranks 0–9 from red's side", () => {
  const pos = opening();
  assert.equal(fen(pos, "red"), "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w");
  // red's left chariot is a0, black's right one (as black sees it) i9
  assert.deepEqual(fromIccs("a0a1"), { from: { x: 0, y: 9 }, x: 0, y: 8 });
  assert.equal(pieceKind(pos, fromIccs("a0a1").from), "red chariot");
  assert.equal(pieceKind(pos, fromIccs("i9i8").from), "black chariot");
  // 炮二平五 is h2e2, and the position after it
  const m = { from: { x: 7, y: 7 }, x: 4, y: 7 };
  assert.equal(iccs(m), "h2e2");
  assert.deepEqual(fromIccs("h2e2"), m);
  assert.deepEqual(fromIccs("H2-E2"), m);
  assert.equal(fromIccs("j2e2"), null);
  assert.equal(fen(play(pos, pieceAt(pos, 7, 7), 4, 7), "black"), "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C2C4/9/RNBAKABNR b");
  for (const q of allMoves(pos, "red")) assert.deepEqual(fromIccs(iccs({ from: q.from, x: q.x, y: q.y })), { from: { x: q.from.x, y: q.from.y }, x: q.x, y: q.y });
});
const pieceAt = (pos, x, y) => pos.find(p => p.x === x && p.y === y);
const pieceKind = (pos, at) => { const p = pieceAt(pos, at.x, at.y); return p && `${p.side} ${p.kind}`; };

// the words of the traditional notation, as the Traditional pages use them
const W = {
  pieces: {
    red: { general: "帥", advisor: "仕", elephant: "相", horse: "傌", chariot: "俥", cannon: "炮", soldier: "兵" },
    black: { general: "將", advisor: "士", elephant: "象", horse: "馬", chariot: "車", cannon: "砲", soldier: "卒" },
  },
  files: { red: [..."一二三四五六七八九"], black: [..."一二三四五六七八九"] },
  forward: "進", back: "退", across: "平", front: "前", middle: "中", rear: "後", count: [..."一二三四五"],
};
const written = (start, list) => {
  let g = game(start);
  return list.map(s => { const m = fromIccs(s), out = notation(current(g), m, W); g = move(g, m.from.x, m.from.y, m.x, m.y); return out; });
};

test("the traditional notation: xqbase.com's example game, and 前 for the front cannon (the spec writes black's files in figures, 砲8平5; the site writes both sides in Chinese numerals, 砲八平五)", () => {
  // 中国象棋电脑应用规范(二) section 3, move for move, black's figures as numerals
  assert.deepEqual(written(opening(), ["h2e2", "h7e7", "e2e6", "d9e8", "h0g2", "h9g7", "b2e2", "b9c7", "e6e4", "i9h9"]),
    ["炮二平五", "砲八平五", "炮五進四", "士四進五", "傌二進三", "馬八進七", "炮八平五", "馬二進三", "前炮退二", "車九平八"]);
});

test("the traditional notation tells pieces on one file apart", () => {
  const g = [R("general", 4, 9), B("general", 3, 0)];
  // two chariots: 前 and 後, the front one being further up the board for red and further down for black
  assert.equal(notation([...g, R("chariot", 0, 5), R("chariot", 0, 8)], fromIccs("a4a6"), W), "前俥進二");
  assert.equal(notation([...g, R("chariot", 0, 5), R("chariot", 0, 8)], fromIccs("a1b1"), W), "後俥平八");
  assert.equal(notation([...g, B("chariot", 8, 2), B("chariot", 8, 6)], fromIccs("i3i2"), W), "前車進一");
  assert.equal(notation([...g, B("chariot", 8, 2), B("chariot", 8, 6)], fromIccs("i7h7"), W), "後車平八");
  // two horses: 前 and 後, then the file it lands on
  assert.equal(notation([...g, R("horse", 2, 5), R("horse", 2, 7)], fromIccs("c2d4"), W), "後傌進六");
  // advisors and elephants never need it: only one of the two can go each way
  assert.equal(notation([...g, R("advisor", 5, 7), R("advisor", 5, 9)], fromIccs("f0e1"), W), "仕四進五");
  assert.equal(notation([...g, R("advisor", 5, 7), R("advisor", 5, 9)], fromIccs("f2e1"), W), "仕四退五");
  assert.equal(notation([...g, R("elephant", 2, 9), R("elephant", 2, 5)], fromIccs("c4e2"), W), "相七退五");
  // soldiers: two on a file are 前 and 後, three 前 中 後, four or five counted from the front
  const sol = (xs, side = "red") => xs.map(([x, y]) => ({ side, kind: "soldier", x, y }));
  assert.equal(notation([...g, ...sol([[0, 2], [0, 3]])], fromIccs("a7a8"), W), "前兵進一");
  assert.equal(notation([...g, ...sol([[0, 2], [0, 3], [0, 4]])], fromIccs("a6b6"), W), "中兵平八");
  assert.equal(notation([...g, ...sol([[0, 2], [0, 3], [0, 4]])], fromIccs("a5a6"), W), "後兵進一");
  assert.equal(notation([...g, ...sol([[0, 1], [0, 2], [0, 3], [0, 4]])], fromIccs("a6b6"), W), "三兵平八");
  // and xqbase.com's own example: four soldiers on files 四 and 六 are counted 一 to 四, file 四 first, front to back;
  // the fifth, alone on its file, is named by its file
  const four = [...g.slice(0, 1), B("general", 5, 0), ...sol([[5, 1], [5, 3], [4, 2], [3, 1], [3, 3]])];
  assert.deepEqual(["f8e8", "f6e6", "e7e8", "d8e8", "d6e6"].map(s => notation(four, fromIccs(s), W)),
    ["一兵平五", "二兵平五", "兵五進一", "三兵平五", "四兵平五"]);
  // the same for black, whose files are counted from its own right
  const mirror = four.map(p => ({ ...p, side: p.side === "red" ? "black" : "red", x: 8 - p.x, y: 9 - p.y }));
  assert.deepEqual(["d1e1", "d3e3", "e2e1", "f1e1", "f3e3"].map(s => notation(mirror, fromIccs(s), W)),
    ["一卒平五", "二卒平五", "卒五進一", "三卒平五", "四卒平五"]);
});

test("what a capture takes, and whether the taker can be taken back", () => {
  const pos = [R("general", 4, 9), R("chariot", 7, 9), R("horse", 6, 7), B("general", 3, 0), B("cannon", 7, 2), R("cannon", 7, 7)];
  // the black cannon jumps the red cannon to take the chariot; the horse can take it back
  assert.deepEqual(capture(pos, fromIccs("h7h0"), "red"), { piece: "chariot", by: "cannon", x: 7, y: 9, back: true });
  // without the horse, nothing can
  assert.equal(capture(pos.filter(p => p.kind !== "horse"), fromIccs("h7h0"), "red").back, false);
  // not a capture, not a legal move, or the mover's own piece: nothing to say
  assert.equal(capture(pos, fromIccs("h7h6"), "red"), null);
  assert.equal(capture(pos, fromIccs("h7h1"), "red"), null);
  assert.equal(capture(pos, fromIccs("h2h7"), "black"), null);
});
