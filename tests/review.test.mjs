// docs/js/review.js, the review's reading of a move: each fact about what a move is for, on real positions, where it
// holds and where it doesn't; the verdict from the engine's numbers; the punishing line; and the sentences.
// `node --test "tests/*.test.mjs"`. The engine's side (the worker's "review", the calibration and the cross-check) is in
// tests/review-engine.test.mjs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { MARGINS, OPENING_PLIES, SHAPES, SYMBOLS, asPlayed, comment, countWords, counts, fact, openingOf, punish, purpose, purposeOf, settle, strip, summary, summaryCounts, summaryLine,
  told, verdict, why } from "../docs/js/review.js";
import { analyse, fromIccs, move, newGame, notation, pieceAt, play } from "../docs/js/moves.js";

const R = (kind, x, y) => ({ side: "red", kind, x, y }), B = (kind, x, y) => ({ side: "black", kind, x, y });
const kings = [R("general", 3, 9), B("general", 5, 0)];  // off each other's files
const DATA = JSON.parse(readFileSync(new URL("../data/set.json", import.meta.url), "utf8"));
const OPENINGS = DATA.openings;

// a one-move game from a position: the move must be legal there, by moves.js
function one(pos, fx, fy, x, y, ply = 0) {
  const p = pieceAt(pos, fx, fy);
  assert.ok(p && analyse(pos, fx, fy).moves.some(q => q.x === x && q.y === y), `illegal test move ${fx},${fy} to ${x},${y}`);
  const m = { from: { x: fx, y: fy }, x, y };
  const positions = Array(ply).fill(pos);
  return { game: { positions: [...positions, pos, play(pos, p, x, y)], moves: [...Array(ply).fill(m), m] }, ply };
}
const P = (pos, fx, fy, x, y, ply = 0) => { const g = one(pos, fx, fy, x, y, ply); return purpose(g.game, g.ply, OPENINGS); };
const types = p => p.facts.map(f => f.type);
const has = (p, type, more = {}) => p.facts.some(f => f.type === type && Object.entries(more).every(([k, v]) => f[k] === v));
const fromList = list => list.reduce((g, s) => { const m = fromIccs(s); return move(g, m.from.x, m.from.y, m.x, m.y); }, newGame());

// --- defense ----------------------------------------------------------------------------------------------------------
test("defense: getting out of check, by each of the four ways, and none when there was no check", () => {
  // a black chariot checks down file 4; red answers by stepping aside, blocking, or taking it
  const chk = [R("general", 4, 9), B("general", 3, 0), B("chariot", 4, 4)];
  const general = P(chk, 4, 9, 5, 9);
  assert.equal(general.kind, "defence");
  assert.ok(has(general, "escape", { how: "general" }));
  assert.ok(has(P([...chk, R("chariot", 0, 6)], 0, 6, 4, 6), "escape", { how: "block" }));
  const take = P([...chk, R("chariot", 0, 4)], 0, 4, 4, 4);
  assert.ok(has(take, "escape", { how: "take" }));
  assert.ok(types(take).includes("takes") && !told(take.facts).some(f => f.type === "takes"), "the capture isn't told twice");
  // a black cannon checks over red's own horse: the horse stepping off the file ends it
  const screen = [R("general", 4, 9), B("general", 3, 0), B("cannon", 4, 4), R("horse", 4, 6)];
  assert.ok(has(P(screen, 4, 6, 2, 7), "escape", { how: "screen" }));
  // no check, no escape
  assert.ok(!types(P([...kings, R("chariot", 0, 9)], 0, 9, 0, 8)).includes("escape"));
});

test("defense: a checkmate threatened next move, stopped; and not when the move leaves it", () => {
  // red threatens 車 to a0, checkmate (the chariot on rank 1 holds the general's step up); black's horse takes the chariot
  const threat = [R("general", 5, 9), R("chariot", 0, 5), R("chariot", 8, 1), B("general", 3, 0), B("horse", 1, 3), B("soldier", 8, 3)];
  const stop = P(threat, 1, 3, 0, 5);
  assert.equal(stop.kind, "defence");
  assert.ok(has(stop, "mate-stop"));
  assert.deepEqual(stop.facts.find(f => f.type === "mate-stop").to, { x: 0, y: 0 });
  // a soldier step elsewhere leaves it
  assert.ok(!types(P(threat, 8, 3, 8, 4)).includes("mate-stop"));
});

test("defense: a piece the other side could take at a profit, saved by moving, taking, guarding or blocking", () => {
  // a black chariot looks down file 2 at a red horse, and nothing red can take back
  const bare = [...kings, R("horse", 2, 7), B("chariot", 2, 2)];
  const moves = P(bare, 2, 7, 0, 8);
  assert.equal(moves.kind, "defence");
  assert.ok(has(moves, "save", { how: "moves" }));
  // the claim behind it: black's chariot takes the horse and comes out 4 ahead, in the position before
  assert.deepEqual(moves.claims.map(c => [c.at, c.side, c.net]), [["before", "black", 4]]);
  // a move elsewhere saves nothing, and neither does the horse stepping where a black soldier takes it for profit
  assert.ok(!types(P([...bare, B("soldier", 0, 5)], 2, 7, 0, 6)).includes("save"), "the soldier takes it, and the trade pays black");
  assert.ok(!types(P([...bare, R("soldier", 0, 6)], 0, 6, 0, 5)).includes("save"), "a soldier step elsewhere saves nothing");
  // taking the attacker, with a horse the chariot doesn't attack
  const takes = P([...bare, R("horse", 3, 4)], 3, 4, 2, 2);
  assert.ok(has(takes, "save", { how: "takes" }));
  assert.ok(!told(takes.facts).some(f => f.type === "takes"), "told once, as taking the attacker");
  // and when the engine silences the save, the plain capture is still said
  const silenced = settle(takes, takes.claims.map(() => false));
  assert.deepEqual(told(silenced.facts).map(f => f.type), ["takes"]);
  assert.equal(silenced.kind, "capture");
  // a chariot that attacked the horse and a red chariot too, taken: one piece that attacked two at once
  assert.ok(has(P([...bare, R("chariot", 8, 2)], 8, 2, 2, 2), "fork-stop"));
  // guarding it: the red chariot comes to the point behind the horse on file 2
  assert.ok(has(P([...bare, R("chariot", 8, 8)], 8, 8, 2, 8), "save", { how: "guards" }));
  // standing in the line: a red soldier across the river steps between
  const block = P([...bare, R("soldier", 1, 4)], 1, 4, 2, 4);
  assert.ok(has(block, "save", { how: "safe" }));
  // a guarded point: the horse goes where a black horse attacks it but red's chariot takes back, an even trade
  const guarded = [...kings, R("horse", 2, 7), R("chariot", 0, 9), B("chariot", 2, 2), B("horse", 1, 4)];
  const g = P(guarded, 2, 7, 0, 6);
  assert.ok(has(g, "save", { how: "moves-guarded" }), JSON.stringify(types(g)));
});

test("defense: taking a piece that attacked two at once", () => {
  // a red horse on e5 attacks black's chariot and cannon; black's chariot on rank 4 takes it
  const f = [R("general", 4, 9), B("general", 5, 0), R("horse", 4, 4), B("chariot", 3, 2), B("cannon", 5, 2), B("chariot", 8, 4)];
  const p = P(f, 8, 4, 4, 4);
  assert.equal(p.kind, "defence");
  assert.ok(has(p, "fork-stop"));
  assert.equal(p.facts.find(f => f.type === "fork-stop").need, 2);
  assert.ok(!told(p.facts).some(f => f.type === "save" && f.how === "takes"), "the two pieces aren't saved one by one again");
  // the same capture with only one piece attacked is no fork
  assert.ok(!types(P(f.filter(q => q.kind !== "cannon"), 8, 4, 4, 4)).includes("fork-stop"));
});

// --- captures and checkmate -------------------------------------------------------------------------------------------
test("a capture, and whether it wins material", () => {
  // a red cannon takes a black horse over a screen, and nothing black can take back
  const free = P([...kings, R("cannon", 1, 7), R("soldier", 1, 5), B("horse", 1, 2)], 1, 7, 1, 2);
  assert.equal(free.kind, "capture");
  assert.ok(has(free, "takes") && has(free, "wins", { net: 4, free: true }));
  // a chariot taking a soldier that a black horse guards: it takes, but doesn't win
  const bad = P([...kings, R("chariot", 2, 9), B("soldier", 2, 4), B("horse", 3, 2)], 2, 9, 2, 4);
  assert.ok(has(bad, "takes") && !types(bad).includes("wins"));
});

test("checkmate and stalemate", () => {
  const threat = [R("general", 5, 9), R("chariot", 0, 5), R("chariot", 8, 1), B("general", 3, 0)];
  const mate = P(threat, 0, 5, 0, 0);
  assert.equal(mate.kind, "mate");
  assert.ok(has(mate, "mate", { stalemate: false }));
  assert.ok(!types(mate).includes("check"), "told as checkmate, not as check");
  const stale = P([R("general", 4, 9), R("chariot", 0, 5), B("general", 3, 0)], 0, 5, 0, 1);
  assert.ok(has(stale, "mate", { stalemate: true }));
  // a check that isn't mate
  assert.ok(!types(P([...kings, R("chariot", 8, 4)], 8, 4, 5, 4)).includes("mate"));
});

// --- attack -----------------------------------------------------------------------------------------------------------
test("attack: check, and a check uncovered by moving out of the way", () => {
  const plain = P([...kings, R("chariot", 8, 4)], 8, 4, 5, 4);
  assert.equal(plain.kind, "attack");
  assert.ok(has(plain, "check", { discovered: false }));
  // a red horse steps off file 5 and the chariot behind it gives check
  const disc = P([...kings, R("chariot", 5, 8), R("horse", 5, 5)], 5, 5, 3, 6);
  assert.ok(has(disc, "check", { discovered: true }));
  assert.equal(disc.facts.find(f => f.type === "check").by[0].kind, "chariot");
  assert.ok(!types(P([...kings, R("chariot", 8, 4)], 8, 4, 7, 4)).includes("check"));
});

test("attack: a checkmate threatened next move, only when the move makes the threat", () => {
  // the chariot on a3 can't reach rank 0 past its own soldier; one file over, it can, and that would be mate
  const pos = [R("general", 5, 9), R("chariot", 0, 6), R("soldier", 0, 3), R("chariot", 8, 1), B("general", 3, 0)];
  const p = P(pos, 0, 6, 1, 6);
  assert.ok(has(p, "mate-threat"), JSON.stringify(types(p)));
  assert.deepEqual(p.facts.find(f => f.type === "mate-threat").to, { x: 1, y: 0 });
  assert.ok(!types(P(pos, 0, 6, 0, 7)).includes("mate-threat"), "a step back threatens nothing");
});

test("attack: two pieces at once, a piece with nothing guarding it, a piece attacked by a cheaper one", () => {
  // the red horse jumps to e5, where it attacks black's chariot and cannon
  const f = [R("general", 4, 9), B("general", 5, 0), R("horse", 2, 5), B("chariot", 3, 2), B("cannon", 5, 2)];
  const fk = P(f, 2, 5, 4, 4);
  assert.equal(fk.kind, "attack");
  assert.ok(has(fk, "fork"));
  assert.deepEqual(fk.claims.map(c => [c.at, c.side]), [["after", "red"], ["after", "red"]]);
  assert.ok(!types(fk).includes("attack"), "the two targets are the fork's, not attacks of their own");
  // an unguarded horse, attacked from along rank 3
  const free = P([...kings, R("chariot", 0, 9), B("horse", 6, 3)], 0, 9, 0, 3);
  assert.ok(has(free, "attack", { free: true }));
  // a black chariot guarded by its horse, attacked by a red horse: worth less, so the trade still pays
  const cheap = P([...kings, R("horse", 6, 7), B("chariot", 4, 3), B("horse", 2, 2)], 6, 7, 5, 5);
  assert.ok(has(cheap, "attack", { cheaper: true, free: false, loss: 5 }));
  // a discovered attack: the red horse steps off file 1 and the chariot behind it attacks the black cannon
  const disc = P([...kings, R("chariot", 0, 9), R("horse", 0, 7), B("cannon", 0, 2)], 0, 7, 2, 6);
  assert.ok(has(disc, "attack", { discovered: true, free: true }), JSON.stringify(types(disc)));
  assert.match(fact(disc.facts.find(f => f.type === "attack"), EN), /^It lets your red chariot attack the black cannon/);
  assert.ok(has(free, "attack", { discovered: false }));
  // a horse that attacks one piece is no fork: the attack is told on its own
  const single = P([...kings, R("horse", 2, 5), B("chariot", 5, 2)], 2, 5, 4, 4);
  assert.ok(!types(single).includes("fork") && has(single, "attack"));
  // a fork that already stood before the move isn't a new one: the chariot slides from a fork of horse and cannon to a
  // fork of horse and the other cannon; only the newly attacked cannon is told
  const kept = P([...kings, R("chariot", 0, 5), B("horse", 0, 2), B("cannon", 6, 5), B("cannon", 6, 3)], 0, 5, 0, 3);
  assert.ok(!types(kept).includes("fork"), JSON.stringify(types(kept)));
  assert.deepEqual(kept.facts.filter(f => f.type === "attack").map(f => [f.target.x, f.target.y]), [[6, 3]]);
  // a black horse its chariot guards, attacked by a red horse with a red chariot behind: neither free nor cheaper, but
  // trading on that point costs black
  const trade = P([...kings, R("chariot", 2, 6), R("horse", 4, 7), B("horse", 2, 3), B("chariot", 2, 0)], 4, 7, 3, 5);
  const ta = trade.facts.find(f => f.type === "attack" && f.target.kind === "horse");
  assert.ok(ta && !ta.free && !ta.cheaper && ta.loss === 4, JSON.stringify(trade.facts.map(f => f.type)));
  assert.match(fact(ta, EN), /, and trading on that point would cost the other side\.$/);
  // not a new threat: the horse was already attacked before the chariot moved along its rank
  assert.ok(!types(P([...kings, R("chariot", 0, 3), B("horse", 6, 3)], 0, 3, 1, 3)).includes("attack"));
});

test("attack: a cannon brought onto the other general's file, with nothing or two pieces between", () => {
  const two = P(newGame().positions[0], 7, 7, 4, 7, 2);  // 炮二平五, after the first move: not the opening
  assert.ok(has(two, "cannon-line", { between: 2 }));
  assert.ok(!told(P(newGame().positions[0], 7, 7, 4, 7).facts).some(f => f.type === "cannon-line"), "as the first move, 當頭炮 says it");
  const empty = P([R("general", 3, 9), B("general", 4, 0), R("cannon", 6, 5)], 6, 5, 4, 5);
  assert.ok(has(empty, "cannon-line", { between: 0 }));
  // one between is check, not a line; and a cannon that doesn't reach the file has none
  assert.ok(!types(P([R("general", 3, 9), B("general", 4, 0), R("cannon", 6, 5), B("soldier", 4, 3)], 6, 5, 4, 5)).includes("cannon-line"));
  assert.ok(!types(P(newGame().positions[0], 7, 7, 7, 5)).includes("cannon-line"));
});

// --- openings and development -----------------------------------------------------------------------------------------
test("a named opening, only from data/set.json and only at its moment", () => {
  // every opening the review can name is in data/set.json
  for (const trad of ["當頭炮", "仙人指路", "飛象局", "屏風馬"]) assert.ok(OPENINGS.some(o => o.trad === trad), trad);
  const first = s => { const g = fromList([s]); return openingOf(g, 0, OPENINGS); };
  assert.equal(first("h2e2").trad, "當頭炮");
  assert.equal(first("b2e2").trad, "當頭炮");
  assert.equal(first("g3g4").trad, "仙人指路");
  assert.equal(first("c3c4").trad, "仙人指路");
  assert.equal(first("g0e2").trad, "飛象局");
  assert.equal(first("c0e2").trad, "飛象局");
  assert.equal(first("e3e4"), null, "the middle soldier isn't 仙人指路");
  assert.equal(first("h0g2"), null);
  // 炮二平五 later in the game isn't the opening
  assert.equal(openingOf(fromList(["h0g2", "h9g7", "b2e2"]), 2, OPENINGS), null);
  // 屏風馬: named on the move that brings out black's second horse, in either order, not on the first
  const screen = fromList(["h2e2", "h9g7", "h0g2", "b9c7"]);
  assert.equal(openingOf(screen, 1, OPENINGS), null);
  assert.equal(openingOf(screen, 3, OPENINGS).trad, "屏風馬");
  assert.equal(openingOf(fromList(["h2e2", "b9c7", "h0g2", "h9g7"]), 3, OPENINGS).trad, "屏風馬");
  assert.equal(openingOf(fromList(["h2e2", "h9i7", "h0g2", "b9c7"]), 3, OPENINGS), null, "one horse to the edge");
  // black's own central cannon has no name in set.json: nothing said
  assert.equal(openingOf(fromList(["h2e2", "h7e7"]), 1, OPENINGS), null);
  // without the data, no name at all
  assert.equal(openingOf(fromList(["h2e2"]), 0, []), null);
  const p = purpose(fromList(["h2e2"]), 0, OPENINGS);
  assert.equal(p.kind, "opening");
  assert.equal(p.facts[0].opening.trad, "當頭炮");
});

test("development: off the starting point to a point that reaches more, only in the opening", () => {
  const g = fromList(["i0i1"]);  // 俥一進一
  const p = purpose(g, 0, OPENINGS);
  assert.equal(p.kind, "development");
  const d = p.facts.find(f => f.type === "develops");
  assert.deepEqual([d.before, d.after], [2, 10]);
  // the same chariot move after the opening is measured as mobility instead
  const late = one(newGame().positions[0], 8, 9, 8, 8, OPENING_PLIES);
  const pl = purpose(late.game, late.ply, OPENINGS);
  assert.ok(!types(pl).includes("develops") && has(pl, "mobility"));
  // a cannon that reached 12 points and reaches 13 isn't brought out (炮二平四)
  assert.ok(!types(purpose(fromList(["h2f2"]), 0, OPENINGS)).includes("develops"));
  // a horse already out isn't developed again
  const g2 = fromList(["h0g2", "h9g7", "g2e1"]);
  assert.ok(!types(purpose(g2, 2, OPENINGS)).includes("develops"));
});

test("development: the two chariots connected; position: the elephants and the advisors guarding each other", () => {
  const conn = P([...kings, R("chariot", 0, 8), R("chariot", 8, 9)], 8, 9, 8, 8);
  assert.ok(has(conn, "connects"));
  assert.ok(!types(P([...kings, R("chariot", 0, 8), R("chariot", 8, 9), R("horse", 4, 8)], 8, 9, 8, 8)).includes("connects"), "a piece between");
  const el = P([...kings, R("elephant", 2, 9), R("elephant", 6, 9)], 6, 9, 4, 7);
  assert.ok(has(el, "elephants"));
  assert.ok(!types(P([...kings, R("elephant", 2, 9), R("elephant", 6, 9), R("soldier", 3, 8)], 6, 9, 4, 7)).includes("elephants"), "the eye between them taken");
  const adv = [R("general", 4, 9), B("general", 3, 0), R("advisor", 3, 9), R("advisor", 5, 9)];
  assert.ok(has(P(adv, 5, 9, 4, 8), "advisors"));
  assert.ok(!types(P([...adv.slice(0, 2), R("advisor", 3, 9), R("advisor", 4, 8)], 4, 8, 5, 7)).includes("advisors"), "moving apart");
});

test("position: more points to reach, the river crossed, an open file, a piece in the way", () => {
  const late = [...kings, R("chariot", 0, 9), R("horse", 1, 9), R("soldier", 0, 6)];
  const mob = P(late, 0, 9, 0, 7, OPENING_PLIES);
  assert.ok(has(mob, "mobility"), JSON.stringify(types(mob)));
  const cr = P([...kings, R("soldier", 0, 5)], 0, 5, 0, 4);
  assert.ok(has(cr, "crosses"));
  assert.ok(!types(P([...kings, R("soldier", 0, 6)], 0, 6, 0, 5)).includes("crosses"));
  assert.ok(has(P([...kings, R("chariot", 0, 9), R("soldier", 0, 6)], 0, 9, 1, 9), "open-file"));
  assert.ok(!types(P([...kings, R("chariot", 0, 9), R("soldier", 0, 6)], 0, 9, 0, 8)).includes("open-file"));
  const leg = P([...kings, R("soldier", 4, 4), B("horse", 4, 2)], 4, 4, 4, 3);
  assert.ok(has(leg, "blocks", { why: "leg" }));
  // onto a black elephant's eye, and not beside it
  const eye = P([...kings, R("chariot", 3, 4), B("elephant", 2, 0)], 3, 4, 3, 1);
  assert.ok(has(eye, "blocks", { why: "eye" }));
  assert.match(fact(eye.facts.find(f => f.type === "blocks"), EN), /black elephant's eye/);
  assert.ok(!types(P([...kings, R("chariot", 3, 4), B("elephant", 2, 0)], 3, 4, 3, 2)).includes("blocks"));
  // into a black chariot's line to a red horse
  const line = P([...kings, R("horse", 2, 7), R("soldier", 1, 4), B("chariot", 2, 2)], 1, 4, 2, 4);
  assert.ok(has(line, "blocks", { why: "line" }));
  assert.match(fact(line.facts.find(f => f.type === "blocks"), EN), /^It stands in the black chariot's line to your red horse\.$/);
  // a soldier crossing the river reaches two more points: crossing is told, the two points aren't
  const two = P([...kings, R("soldier", 2, 5)], 2, 5, 2, 4, OPENING_PLIES);
  assert.ok(has(two, "crosses") && !types(two).includes("mobility"));
  assert.ok(!types(P([...kings, R("soldier", 2, 4), B("horse", 4, 2)], 2, 4, 2, 3)).includes("blocks"));
});

test("nothing true and interesting: say nothing", () => {
  // the edge soldier's first step: no threat before or after, no new reach, no name
  const p = purpose(fromList(["i3i4"]), 0, OPENINGS);
  assert.equal(p.kind, null);
  assert.equal(why(p, EN), "");
  // and black's horse after 當頭炮 guards the central soldier the cannon could take: that is said (once confirmed)
  const h = purpose(fromList(["h2e2", "h9g7"]), 1, OPENINGS);
  assert.ok(has(h, "save", { how: "guards" }));
});

test("settle: a fact stands only when the engine confirms as many of its claims as it needs", () => {
  const f = [R("general", 4, 9), B("general", 5, 0), R("horse", 2, 5), B("chariot", 3, 2), B("cannon", 5, 2)];
  const fk = P(f, 2, 5, 4, 4);
  const i = fk.facts.findIndex(q => q.type === "fork");
  const mask = v => fk.claims.map(c => (c.fact === i ? v.shift() : true));
  assert.ok(types(settle(fk, mask([true, true]))).includes("fork"));
  assert.ok(!types(settle(fk, mask([true, false]))).includes("fork"), "one of two isn't enough");
  // with nothing left, the kind follows what remains
  const free = P([...kings, R("chariot", 0, 9), B("horse", 6, 3)], 0, 9, 0, 3);
  const s = settle(free, free.claims.map(() => false));
  assert.ok(!types(s).includes("attack"));
  assert.notEqual(s.kind, "attack");
});

// --- the verdict ------------------------------------------------------------------------------------------------------
const rv = (o = {}) => ({ move: "a0a1", best: "b0c2", legal: 30, score: 0, bestScore: 0, end: { played: null, best: null }, ...o });
test("the verdict: by the margins, and by forced ends", () => {
  assert.equal(verdict(rv({ move: "b0c2" })).verdict, "best");
  assert.equal(verdict(rv({ move: "b0c2" })).symbol, "!");
  assert.equal(verdict(rv({ legal: 1 })).verdict, "only");
  const at = loss => verdict(rv({ bestScore: loss })).verdict;
  assert.equal(at(0), "good");
  assert.equal(at(MARGINS.inaccuracy - 1), "good", "below the confidence margin: still good");
  assert.equal(at(MARGINS.inaccuracy), "inaccuracy");
  assert.equal(at(MARGINS.mistake), "mistake");
  assert.equal(at(MARGINS.blunder), "blunder");
  assert.equal(verdict(rv({ score: 30, bestScore: 10 })).loss, 0, "never below 0");
  assert.equal(verdict(rv({ bestScore: 80 })).points, 4);
  // a forced win kept, missed, or walked into a forced loss
  const win = { win: true, mate: 5 }, lose = { win: false, mate: 4 };
  assert.equal(verdict(rv({ score: 9990, bestScore: 9995, end: { played: win, best: win } })).verdict, "good");
  assert.equal(verdict(rv({ score: 400, bestScore: 9995, end: { played: null, best: win } })).verdict, "mistake");
  assert.equal(verdict(rv({ score: 50, bestScore: 9995, end: { played: null, best: win } })).verdict, "blunder");
  assert.equal(verdict(rv({ score: -9996, bestScore: 20, end: { played: lose, best: null } })).verdict, "blunder");
  assert.equal(verdict(rv({ score: -9996, bestScore: -9990, end: { played: lose, best: { win: false, mate: 10 } } })).verdict, "good", "lost anyway");
  assert.deepEqual([verdict(rv({ score: -9996, bestScore: 20, end: { played: lose, best: null } })).loss, verdict(rv({ score: 50, bestScore: 9995, end: { played: null, best: win } })).points],
    [null, null], "no loss in units across a forced end");
  assert.equal(verdict(rv({ score: -9990, bestScore: -9990, end: { played: lose, best: lose } })).verdict, "good");
  // the symbols carry the verdict, never a color
  assert.deepEqual(SYMBOLS, { best: "!", good: "", inaccuracy: "?!", mistake: "?", blunder: "??", only: "" });
});

// --- the punishing line -----------------------------------------------------------------------------------------------
test("the punishing line: said only when its material matches the engine's loss, and only as far as the rules allow", () => {
  // red's chariot steps behind its cannon to h0; black's cannon takes it and red's horse takes back: a chariot for a cannon
  const g = fromList(["h0g2", "h9g7", "i0h0"]);
  const r = rv({ move: "i0h0", best: "i0i1", score: -100, bestScore: 19, line: ["h7h0", "g2h0", "i9h9", "b0c2"] });
  const pu = punish(g, 2, r);
  assert.equal(pu.moves.length, 4);
  assert.equal(pu.piece.piece.kind, "chariot");
  assert.deepEqual(pu.gained.map(q => q.piece.kind), ["cannon"]);
  assert.equal(pu.net, 4.5);
  assert.equal(pu.explains, true);
  // the same line against a far bigger loss doesn't explain it
  assert.equal(punish(g, 2, rv({ ...r, bestScore: 400 })).explains, false);
  // a line that breaks the rules stops where it does (b0b1? a horse can't), and one move is not a line
  assert.equal(punish(g, 2, rv({ ...r, line: ["h7h0", "b0b1"] })).moves.length, 1);
  assert.equal(punish(g, 2, rv({ ...r, line: ["h7h0", "b0b1"] })).explains, false);
});

// --- the sentences ----------------------------------------------------------------------------------------------------
const WORDS = { pieces: { red: {}, black: {} }, files: { red: [..."一二三四五六七八九"], black: [..."一二三四五六七八九"] }, count: [..."一二三四五"],
  forward: "進", back: "退", across: "平", front: "前", middle: "中", rear: "後" };
for (const p of DATA.pieces) for (const s of ["red", "black"]) WORDS.pieces[s][p.id] = p[s].trad;
const fill = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k]);
const EN = { t: s => s, fill, en: true, hans: false, name: p => `${p.side} ${p.kind}`, where: (x, y) => `file ${9 - x}, rank ${10 - y}`,
  written: (pos, m) => notation(pos, m, WORDS) };
const ZH_JS = JSON.parse(readFileSync(new URL("../data/i18n/zh-Hant.json", import.meta.url), "utf8")).js;
const ZH = { ...EN, t: s => { assert.ok(s in ZH_JS, "untranslated: " + s); return ZH_JS[s]; }, en: false };

test("the sentences: plain, kind, no exclamation marks, every one translated", () => {
  const p = purpose(fromList(["h2e2"]), 0, OPENINGS);
  assert.match(why(p, EN), /^A named opening\. It opens with 當頭炮 \(dāng tóu pào\)\./);
  assert.doesNotMatch(why(p, EN), /two pieces between them/, "the gloss already says where the cannon aims");
  // every fact sentence, in both languages, from the positions above
  const all = [
    P([R("general", 4, 9), B("general", 3, 0), B("chariot", 4, 4)], 4, 9, 5, 9),
    P([...kings, R("horse", 2, 7), B("chariot", 2, 2)], 2, 7, 0, 8),
    P([...kings, R("cannon", 1, 7), R("soldier", 1, 5), B("horse", 1, 2)], 1, 7, 1, 2),
    P([R("general", 4, 9), B("general", 5, 0), R("horse", 2, 5), B("chariot", 3, 2), B("cannon", 5, 2)], 2, 5, 4, 4),
    P([...kings, R("chariot", 0, 8), R("chariot", 8, 9)], 8, 9, 8, 8),
    purpose(fromList(["i0i1"]), 0, OPENINGS),
  ];
  for (const q of all) {
    for (const f of q.facts) {
      const en = fact(f, EN), zh = fact(f, ZH);
      assert.ok(en && zh, f.type);
      assert.ok(!/!/.test(en) && !/！/.test(zh), en);
    }
  }
  // a comment on a weaker move: the verdict, then the computer's preference, honestly attributed
  const g = fromList(["h0g2", "h9g7", "i0h0"]);
  const r = { ply: 2, side: "red", move: g.moves[2], ...verdict(rv({ move: "i0h0", best: "i0i1", score: -100, bestScore: 19 })), depth: 5,
    purpose: purpose(g, 2, OPENINGS), best: { move: fromIccs("i0i1"), purpose: purposeOf({ positions: g.positions.slice(0, 3), moves: g.moves.slice(0, 2) }, fromIccs("i0i1"), OPENINGS) },
    punish: punish(g, 2, rv({ move: "i0h0", best: "i0i1", score: -100, bestScore: 19, line: ["h7h0", "g2h0", "i9h9", "b0c2"] })) };
  const c = comment(r, g, EN);
  assert.match(c, /^A blunder \(\?\?\)\./);
  assert.match(c, /would rather play 俥一進一\. It brings the red chariot out/, "the alternative's facts follow the sentence that names it");
  assert.match(c, /Looking 5 moves ahead, the computer would rather play 俥一進一\./);
  assert.match(c, /yours gives up about 6 points/);
  assert.match(c, /After 砲八進七 傌三退二, you have given your red chariot on file 2, rank 1 for the black cannon\./);
  assert.ok(comment(r, g, ZH).length > 10);
});

// The hint once played 炮八平五 and explained it with the gloss's 炮二平五 (UX audit P2): a named opening's sentence
// names the move on the board, in every script, and never the mirror its gloss was written for.
test("a named opening's sentence names the move played, never its mirror", () => {
  const HANS_WORDS = { ...WORDS, pieces: { red: {}, black: {} }, forward: "进", rear: "后" };
  for (const p of DATA.pieces) for (const s of ["red", "black"]) HANS_WORDS.pieces[s][p.id] = p[s].simp;
  const HANS = { ...ZH, hans: true, written: (pos, m) => notation(pos, m, HANS_WORDS) };
  const SCRIPTS = [["English", EN, WORDS], ["Traditional", ZH, WORDS], ["Simplified", HANS, HANS_WORDS]];
  // the openings as the pages read them (docs/data/set.json: src/i18n.py adds each gloss's Simplified twin)
  const SERVED = JSON.parse(readFileSync(new URL("../docs/data/set.json", import.meta.url), "utf8")).openings;
  // each of red's named first moves, from both sides, and black's screen horses named on the second, in either order
  const cases = [["h2e2"], ["b2e2"], ["g3g4"], ["c3c4"], ["g0e2"], ["c0e2"], ["h2e2", "h9g7", "h0g2", "b9c7"], ["h2e2", "b9c7", "h0g2", "h9g7"]];
  for (const list of cases) {
    const g = fromList(list), ply = list.length - 1, f = purpose(g, ply, SERVED).facts.find(q => q.type === "opening");
    assert.ok(f, `${list.join(" ")} is a named opening`);
    for (const [script, C, w] of SCRIPTS) {
      const said = fact(f, C), played = notation(g.positions[ply], g.moves[ply], w);
      assert.ok(said.includes(played), `${script}, ${list.join(" ")}: "${said}" doesn't name ${played}`);
    }
  }
  // 當頭炮's gloss writes out one move only: from the other side its mirror never shows, as a hint or as a review
  for (const [script, C, w] of SCRIPTS) {
    const start = newGame(), left = fromIccs("b2e2"), right = fromIccs("h2e2");
    const l = why(purposeOf(start, left, SERVED), C), r = why(purposeOf(start, right, SERVED), C);
    const L = notation(start.positions[0], left, w), Rn = notation(start.positions[0], right, w);
    assert.ok(l.includes(L) && !l.includes(Rn), `${script}: ${l}`);
    assert.ok(r.includes(Rn) && !r.includes(L), `${script}: ${r}`);
  }
  // a gloss with no move in it, or one that names the move played, is the data's own words
  assert.equal(asPlayed("A quiet start.", "三進五"), "A quiet start.");
  assert.equal(asPlayed("相三進五或相七進五", "七進五"), "相三進五或相七進五");
  assert.equal(asPlayed("炮二平五，炮在中路", "八平五"), "炮八平五，炮在中路");
  assert.equal(asPlayed("兵三進一", "七進一"), "兵七進一", "a soldier's count of steps doesn't mirror, its file does");
});

test("the end of a game in one line", () => {
  const rs = [["good", 0], ["best", 2], ["inaccuracy", 4], ["blunder", 6], ["mistake", 8], ["good", 10], ["inaccuracy", 12]]
    .map(([v, ply]) => ({ verdict: v, ply }));
  const s = summary(rs);
  assert.equal(summaryLine(s, EN), "Of your 7 moves, 3 were good or better; the rest were 2 inaccuracies, a mistake (move 5), and a blunder (move 4).");
  assert.ok(summaryLine(s, ZH).length > 5);
  assert.equal(summaryLine(summary([{ verdict: "best", ply: 1 }]), EN), "Your one move was good or better.");
  assert.equal(summaryLine(summary([{ verdict: "blunder", ply: 1 }]), EN), "Your one move was a blunder.");
  const of = list => summary(list.map(([v, ply]) => ({ verdict: v, ply })));
  assert.equal(summaryLine(of([["good", 0], ["best", 2], ["good", 4]]), EN), "All 3 of your moves were good or better.");
  assert.equal(summaryLine(of([["good", 0], ["mistake", 2]]), EN), "Of your 2 moves, 1 was good or better; the other was a mistake (move 2).");
  assert.equal(summaryLine(of([["only", 0], ["blunder", 2], ["blunder", 4]]), EN), "Your 3 moves were 2 blunders (moves 2, 3) and a forced move.");
  for (const x of [of([["best", 1]]), of([["good", 0], ["mistake", 2]]), of([["only", 0], ["blunder", 2]])]) assert.ok(summaryLine(x, ZH).length > 5);
  // where they show (the ending's card, the review's head) the counts stay alone, so neither grows a line; the sentence is said
  assert.equal(summaryCounts(s, EN), "7 moves: 3 best or good, 2 inaccuracies, 1 mistake (move 5), 1 blunder (move 4).");
  assert.equal(summaryCounts(summary([{ verdict: "best", ply: 1 }]), EN), "1 move: 1 best or good.");
  assert.ok(summaryCounts(s, ZH).length > 5);
});

// Alex, 2026-12-03, of the ending's counts: "This notice at the end of the game can be made more visual and easier to
// scan… it's just a blob of text right now." The game as a strip, its quality by shape and fill, never hue (he is
// red-green colorblind), and the counts as the same sentences one at a time
test("the game as a strip: one mark per move in order, each verdict its own shape; the counts as the summary says them", () => {
  const rs = [["good", 0], ["best", 2], ["only", 4], ["inaccuracy", 6], ["mistake", 8], ["blunder", 10], ["good", 12]].map(([verdict, ply]) => ({ verdict, ply }));
  const st = strip(rs);
  assert.deepEqual(st.map(m => m.n), [1, 2, 3, 4, 5, 6, 7], "the move record's numbers, in order");
  assert.deepEqual(st.map(m => m.shape), ["dot", "disc", "dash", "ring", "half", "diamond", "dot"]);
  assert.deepEqual(st.map(m => m.symbol), ["", "!", "", "?!", "?", "??", ""], "the list's own symbols");
  // six verdicts, six shapes: none shares one
  assert.equal(new Set(Object.values(SHAPES)).size, Object.keys(SHAPES).length);
  for (const v of [...Object.keys(SYMBOLS)]) assert.ok(SHAPES[v], v);
  // black's moves are numbered as the record numbers them
  assert.deepEqual(strip([{ verdict: "good", ply: 1 }, { verdict: "blunder", ply: 3 }]).map(m => m.n), [1, 2]);
  // the counts: best and good together (with both their shapes), none at nought, the flagged moves' plies kept
  const s = summary(rs), c = counts(s);
  assert.deepEqual(c.map(x => [x.kind, x.n]), [["good", 3], ["inaccuracy", 1], ["mistake", 1], ["blunder", 1], ["only", 1]]);
  assert.deepEqual(c[0].shapes, ["disc", "dot"], "best or good shows the large disc and the small dot");
  assert.deepEqual(c.find(x => x.kind === "blunder").plies, [10]);
  assert.deepEqual(counts(summary([{ verdict: "good", ply: 0 }])).map(x => x.kind), ["good"]);
  // each count in words is the summary's own phrase, singular and plural, in both languages
  const words = c.map(x => countWords(x, EN));
  assert.deepEqual(words, ["3 best or good", "1 inaccuracy", "1 mistake", "1 blunder", "1 with no choice"]);
  const many = counts(summary([["blunder", 0], ["blunder", 2], ["mistake", 4], ["mistake", 6], ["inaccuracy", 8], ["inaccuracy", 10], ["only", 12], ["only", 14]].map(([verdict, ply]) => ({ verdict, ply }))));
  assert.deepEqual(many.map(x => countWords(x, EN)), ["2 inaccuracies", "2 mistakes", "2 blunders", "2 with no choice"]);
  for (const x of [...c, ...many]) assert.ok(summaryCounts(summary(rs), EN).includes(countWords(c[0], EN)) && countWords(x, ZH).length > 1);
});
