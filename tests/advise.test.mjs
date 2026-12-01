// docs/js/advise.js, the advisor's reading of a position: each claim on real positions, where it holds and where it
// doesn't. `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import test from "node:test";
import { answers, capturesOn, ideaMarks, checkers, effects, emptyCannon, exchange, fork, horseCannonMate, ideasOfChoice, inDanger, mateThreat,
  winningCaptures, worth } from "../docs/js/advise.js";
import { analyse, fromIccs, opening, play } from "../docs/js/moves.js";

const R = (kind, x, y) => ({ side: "red", kind, x, y }), B = (kind, x, y) => ({ side: "black", kind, x, y });
const kings = [R("general", 3, 9), B("general", 5, 0)];  // off each other's files
const at = (list, x, y) => list.find(p => p.x === x && p.y === y);
const kinds = list => list.map(p => `${p.side} ${p.kind}`).sort();

test("what a piece is worth, as the guide counts it", () => {
  assert.equal(worth(R("chariot", 0, 9)), 9);
  assert.equal(worth(R("cannon", 1, 7)), 4.5);
  assert.equal(worth(R("soldier", 0, 6)), 1);
  assert.equal(worth(R("soldier", 0, 4)), 2, "across the river");
  assert.equal(worth(B("soldier", 0, 5)), 2, "black's across at y 5");
});

test("a piece nothing guards is in danger; a piece guarded well enough isn't", () => {
  // a black chariot looks down file 2 at a red horse, and nothing red can take back
  const bare = [...kings, R("horse", 2, 7), B("chariot", 2, 2)];
  const d = inDanger(bare, "red");
  assert.equal(d.length, 1);
  assert.equal(d[0].piece.kind, "horse");
  assert.deepEqual(kinds(d[0].attackers), ["black chariot"]);
  assert.deepEqual(d[0].defenders, []);
  assert.equal(d[0].loss, 4);
  // a red chariot behind it on the file takes back: a chariot for a horse doesn't pay, so it's safe
  const guarded = [...bare, R("chariot", 2, 9)];
  assert.equal(exchange(guarded, 2, 7, "black"), 0);
  assert.deepEqual(inDanger(guarded, "red"), []);
});

test("a piece attacked by a cheaper one is in danger even when guarded", () => {
  // a black horse attacks a red chariot that a red horse guards: chariot for horse costs red 5
  const pos = [...kings, R("chariot", 2, 5), R("horse", 0, 6), B("horse", 3, 3)];
  const d = inDanger(pos, "red");
  assert.equal(d.length, 1);
  assert.deepEqual(kinds(d[0].attackers), ["black horse"]);
  assert.deepEqual(kinds(d[0].defenders), ["red horse"]);
  assert.equal(d[0].loss, 5);
  // with the horse's leg blocked, it can't
  assert.deepEqual(inDanger([...pos, R("soldier", 3, 4)], "red"), []);
});

test("the cannon attacks only over exactly one screen", () => {
  const base = [...kings, R("horse", 4, 5), B("cannon", 4, 1)];
  assert.deepEqual(capturesOn(base, 4, 5, "black"), [], "no screen");
  const one = [...base, B("soldier", 4, 3)];
  assert.deepEqual(kinds(capturesOn(one, 4, 5, "black").map(c => c.from)), ["black cannon"]);
  assert.equal(inDanger(one, "red")[0].loss, 4);
  const two = [...one, R("soldier", 4, 4)];
  assert.deepEqual(capturesOn(two, 4, 5, "black"), [], "two screens");
});

test("a guard pinned by the generals' face-off can't take back, so the piece is in danger", () => {
  // the red soldier on e5 (across the river, so it may step sideways) is the only piece between the generals: it may
  // not step off file 4
  const g = [R("general", 4, 9), B("general", 4, 0)];
  const pos = [...g, R("soldier", 4, 4), R("horse", 5, 4), B("chariot", 8, 4)];
  const d = inDanger(pos, "red");
  assert.equal(d.length, 1);
  assert.equal(d[0].piece.kind, "horse");
  assert.deepEqual(d[0].defenders, [], "the pinned soldier doesn't count");
  // another piece on the file frees it to take back
  assert.deepEqual(inDanger([...pos, R("soldier", 4, 6)], "red"), []);
});

test("an elephant guards only through an empty eye", () => {
  // a black chariot attacks a red soldier on c5... the red elephant on a7 guards c5 through b6 when b6 is empty
  const pos = [...kings, R("soldier", 2, 5), R("elephant", 0, 7), B("chariot", 2, 1)];
  assert.deepEqual(inDanger(pos, "red").map(d => d.piece.kind), [], "chariot for soldier doesn't pay");
  assert.equal(capturesOn(play(pos, at(pos, 2, 1), 2, 5), 2, 5, "red").length, 1, "the elephant takes back");
  const blocked = [...pos, B("soldier", 1, 6)];
  assert.equal(capturesOn(play(blocked, at(blocked, 2, 1), 2, 5), 2, 5, "red").length, 0, "with its eye blocked it can't");
  assert.deepEqual(inDanger(blocked, "red").map(d => d.loss), [1]);
});

test("a capture wins material only when it's worth more than what it costs", () => {
  // a red cannon takes a black horse over a screen, and nothing black can take back
  const pos = [...kings, R("cannon", 1, 7), R("soldier", 1, 5), B("horse", 1, 2)];
  const w = winningCaptures(pos, "red");
  assert.equal(w.length, 1);
  assert.deepEqual(w[0].move, { from: { x: 1, y: 7 }, x: 1, y: 2 });
  assert.equal(w[0].gain, 4);
  assert.deepEqual(w[0].recapturers, []);
  // a chariot taking a soldier that a black horse guards: soldier for chariot loses
  const bad = [...kings, R("chariot", 2, 9), B("soldier", 2, 4), B("horse", 3, 2)];
  assert.deepEqual(winningCaptures(bad, "red"), []);
  // but a cannon taking a guarded chariot wins: 9 for 4.5
  const trade = [...kings, R("cannon", 2, 9), R("soldier", 2, 6), B("chariot", 2, 3), B("horse", 3, 1)];
  const t = winningCaptures(trade, "red");
  assert.equal(t[0].gain, 4.5);
  assert.deepEqual(kinds(t[0].recapturers), ["black horse"]);
});

test("check, a checkmate threatened next move, and a fork", () => {
  // red's chariot on a0 checks along black's back rank
  const chk = [R("general", 5, 9), R("chariot", 0, 0), B("general", 3, 0)];
  assert.deepEqual(kinds(checkers(chk, "black")), ["red chariot"]);
  assert.deepEqual(checkers([R("general", 5, 9), R("chariot", 0, 1), B("general", 3, 0)], "black"), []);
  // red threatens mate: the chariot on a5 goes to a0, and the one on rank 1 holds the general's only step
  const threat = [R("general", 5, 9), R("chariot", 0, 5), R("chariot", 8, 1), B("general", 3, 0)];
  assert.deepEqual(mateThreat(threat, "black") && { from: mateThreat(threat, "black").from, x: mateThreat(threat, "black").x, y: mateThreat(threat, "black").y },
    { from: { x: 0, y: 5 }, x: 0, y: 0 });
  // a black chariot on rank 0 that can take on a0 spoils it
  assert.equal(mateThreat([...threat, B("chariot", 1, 0)], "black"), null);
  // a red horse forks two undefended black pieces
  const k2 = [R("general", 4, 9), B("general", 5, 0)];
  const f = [...k2, R("horse", 4, 4), B("chariot", 3, 2), B("cannon", 5, 2)];
  assert.deepEqual(kinds(fork(f, 4, 4).targets), ["black cannon", "black chariot"]);
  // what each is worth taking: the chariot whole; the cannon less the horse, which black's chariot takes back
  assert.deepEqual(fork(f, 4, 4).nets.slice().sort((a, b) => a - b), [0.5, 9]);
  // when both are soldiers guarded well enough, it's no fork worth the name
  const g = [...k2, R("horse", 4, 4), B("soldier", 3, 2), B("soldier", 5, 2), B("chariot", 2, 2), B("chariot", 6, 2)];
  assert.equal(analyse(g, 4, 4).moves.filter(m => m.capture).length, 2, "it does attack both");
  assert.equal(fork(g, 4, 4), null);
});

test("the ways to answer check, each only when a legal move does it", () => {
  // a red chariot checks down file 5; black's chariot can step between, and the general can step aside
  const file = [R("general", 3, 9), B("general", 4, 0), R("chariot", 4, 5), B("chariot", 0, 3)];
  assert.deepEqual(answers(file, "black"), { general: true, take: false, block: true, screen: false });
  // the same check, and black's chariot can take the checker instead
  assert.deepEqual(answers([R("general", 3, 9), B("general", 4, 0), R("chariot", 4, 5), B("chariot", 0, 5)], "black"),
    { general: true, take: true, block: false, screen: false });
  // a red cannon checks over black's own horse: the horse stepping off the line is an answer, and isn't a block
  const screen = [R("general", 3, 9), B("general", 4, 0), R("cannon", 4, 6), B("horse", 4, 3)];
  assert.deepEqual(answers(screen, "black"), { general: true, take: false, block: false, screen: true });
  // a red horse checks; black's chariot can stand on its leg
  const leg = [R("general", 3, 9), B("general", 4, 0), R("horse", 3, 2), B("chariot", 0, 1), B("advisor", 3, 0), B("advisor", 5, 0)];
  assert.equal(checkers(leg, "black").length, 1);
  assert.equal(answers(leg, "black").block, true);
  // no check, no answers
  assert.deepEqual(answers(opening(), "red"), { general: false, take: false, block: false, screen: false });
});

test("what a move does, every part true of the move", () => {
  // 炮二平五 from the opening: no capture, no check, nothing crosses
  const o = opening(), e0 = effects(o, fromIccs("h2e2"));
  assert.equal(e0.captures, null);
  assert.equal(e0.check, false);
  assert.equal(e0.crosses, false);
  // a soldier stepping over the river
  const s = [...kings, R("soldier", 0, 5)];
  assert.equal(effects(s, fromIccs("a4a5")).crosses, true);
  // a chariot onto a file with nothing ahead of it, and a capture with check
  const c = [...kings, R("chariot", 0, 9), R("soldier", 0, 6)];
  assert.equal(effects(c, fromIccs("a0b0")).openFile, true);
  assert.equal(effects(c, fromIccs("a0a1")).openFile, false, "moving up its own file isn't moving onto one");
  const k = [R("general", 3, 9), B("general", 5, 0), R("chariot", 8, 4), B("horse", 5, 4)];
  const ek = effects(k, fromIccs("i5f5"));
  assert.equal(ek.captures.kind, "horse");
  assert.equal(ek.check, true);
  // a red piece onto a black horse's leg
  const leg = [...kings, R("soldier", 4, 4), B("horse", 4, 2)];
  const el = effects(leg, fromIccs("e5e6"));
  assert.deepEqual(el.blocks.map(b => `${b.why} ${b.piece.kind}`), ["leg horse"]);
  // guarding a piece that was hanging: the red chariot drops back behind the horse on file 2
  const guard = [...kings, R("horse", 2, 7), R("chariot", 8, 9), B("chariot", 2, 2)];
  const eg = effects(guard, fromIccs("i0c0"));
  assert.deepEqual(eg.saves.map(d => `${d.how} ${d.piece.kind}`), ["guards horse"]);
  // taking the attacker isn't guarding: the red chariot takes the black one that was on the horse
  const take = [...kings, R("horse", 2, 7), R("chariot", 8, 2), B("chariot", 2, 2)];
  assert.deepEqual(effects(take, fromIccs("i7c7")).saves.map(d => `${d.how} ${d.piece.kind}`), ["takes horse"]);
  // stepping the hanging horse away
  assert.equal(effects(guard, fromIccs("c2a3")).rescues, true);
  // a new attack: the chariot moves to look at an unguarded horse
  const att = [...kings, R("chariot", 0, 9), B("horse", 6, 3)];
  assert.deepEqual(effects(att, fromIccs("a0a6")).attacks.map(p => p.kind), ["horse"]);
  // standing in a black chariot's line to a red horse
  const line = [...kings, R("horse", 2, 7), R("soldier", 1, 4), B("chariot", 2, 2)];
  const ln = effects(line, { from: { x: 1, y: 4 }, x: 2, y: 4 });
  assert.deepEqual(ln.blocks.map(b => `${b.why} ${b.piece.kind}`), ["line chariot"]);
  assert.deepEqual(ln.saves.map(d => `${d.how} ${d.piece.kind}`), ["safe horse"], "blocking the line isn't guarding the horse");
});

test("the ideas a chosen piece shows: a horse's leg, the palace, an elephant's eye and the river, a cannon's screen", () => {
  const o = opening();
  assert.deepEqual(ideasOfChoice(o, 1, 9), ["leg"], "red's horse: the elephant beside it stands on a leg");
  assert.deepEqual(ideasOfChoice(o, 3, 9), ["palace"]);
  assert.deepEqual(ideasOfChoice(o, 1, 7), ["screen"], "red's cannon can take the horse over black's cannon");
  assert.deepEqual(ideasOfChoice([...kings, R("elephant", 2, 5), B("soldier", 3, 6)], 2, 5), ["eye", "river"]);
  assert.deepEqual(ideasOfChoice([...kings, R("soldier", 2, 4)], 2, 4), ["sideways"]);
  assert.deepEqual(ideasOfChoice([R("general", 3, 8), B("general", 4, 0)], 3, 8), ["palace", "face"]);
});

test("an empty-headed cannon, and the horse-and-cannon mate", () => {
  assert.deepEqual(emptyCannon([R("general", 3, 9), B("general", 4, 0), R("cannon", 4, 5)], "red")?.cannon, R("cannon", 4, 5));
  assert.equal(emptyCannon([R("general", 3, 9), B("general", 4, 0), R("cannon", 4, 5), B("advisor", 4, 1)], "red"), null);
  assert.equal(emptyCannon(opening(), "red"), null, "not in the opening");
  // the cannon checks over its own horse, and the horse takes away the general's two steps aside
  const mate = [R("general", 3, 9), R("cannon", 4, 6), R("horse", 4, 2), B("general", 4, 0)];
  const m = horseCannonMate(mate, "black");
  assert.ok(m && m.cannon.kind === "cannon" && m.horse.kind === "horse", JSON.stringify(m));
  // the same check with an escape isn't mate
  assert.equal(horseCannonMate([...mate.slice(0, 2), R("horse", 4, 3), B("general", 4, 0)], "black"), null);
  assert.equal(analyse(mate, 4, 0).moves.length, 0);
});

test("where an idea shows on the board: the piece in the way, the move it stops, a cannon's screen", () => {
  const o = opening();
  // red's left horse: the elephant beside it stands on its leg, so the jump to (3, 8) is stopped
  const leg = ideaMarks(o, "leg", 1, 9);
  assert.deepEqual(leg.squares, [{ x: 2, y: 9 }]);
  assert.deepEqual(leg.crosses, [{ x: 3, y: 8 }]);
  assert.deepEqual(leg.arrows, [{ from: { x: 1, y: 9 }, x: 3, y: 8 }]);
  // red's left cannon takes the black horse over black's cannon, its screen
  const screen = ideaMarks(o, "screen", 1, 7);
  assert.deepEqual(screen.squares, [{ x: 1, y: 2 }]);
  assert.deepEqual(screen.targets, [{ x: 1, y: 0 }]);
  // an elephant with a piece on one eye: that piece, and the one move it stops
  const eye = ideaMarks([...kings, R("elephant", 2, 9), R("soldier", 3, 8)], "eye", 2, 9);
  assert.deepEqual(eye.squares, [{ x: 3, y: 8 }]);
  assert.deepEqual(eye.crosses, [{ x: 4, y: 7 }]);
  // nothing marked for an empty point, and a horse with no leg blocked shows nothing
  assert.deepEqual(ideaMarks(o, "leg", 4, 5), { rings: [], squares: [], targets: [], arrows: [], crosses: [] });
  assert.deepEqual(ideaMarks([...kings, R("horse", 4, 5)], "leg", 4, 5).squares, []);
  // the face-off names both generals
  assert.deepEqual(ideaMarks(o, "face", 4, 9).rings.length, 2);
});
