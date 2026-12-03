// The play page's computer opponent: docs/js/play-worker.js, run here as the browser runs it (a classic script that
// loads the vendored XQWLight with importScripts), against the rules in docs/js/moves.js. `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { allMoves, capture, current, fen, fromIccs, iccs, inCheck, legal, move, newGame, outcome, toMove } from "../docs/js/moves.js";

// the worker's world: importScripts reads files beside it, and its globals land on this one
const WORKER = new URL("../docs/js/play-worker.js", import.meta.url);
const run = url => vm.runInThisContext(readFileSync(url, "utf8"), { filename: url.pathname });
globalThis.self = globalThis;
globalThis.importScripts = (...files) => files.forEach(f => run(new URL(f, WORKER)));
globalThis.postMessage = () => {};
run(WORKER);
const W = name => vm.runInThisContext(name);
const answer = W("xqAnswer"), replay = W("xqReplay"), legalOf = W("xqLegal"), toIccs = W("xqIccs"), LEVELS = W("XQ_LEVELS");

// a seeded random, so a failure can be run again
const seeded = seed => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const engineMoves = moves => legalOf(replay(moves)).map(toIccs).sort();
const ourMoves = g => allMoves(current(g), toMove(g)).map(m => iccs({ from: m.from, x: m.x, y: m.y })).sort();

test("the engine reads our coordinates as we do: the opening and 炮二平五 in its own FEN", () => {
  assert.equal(replay([]).toFen(), "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w");
  assert.equal(replay(["h2e2"]).toFen(), "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C2C4/9/RNBAKABNR b");
  assert.deepEqual(engineMoves([]), ourMoves(newGame()));
  assert.equal(engineMoves([]).length, 44);
  assert.throws(() => replay(["h2h8"]), /illegal/);  // the cannon can't stop past its screen
  assert.throws(() => replay(["d0c1"]), /illegal/, "the advisor stays in the palace");
  assert.equal(replay(["d0e1"]).toFen().split(" ")[1], "b");
});

test("the engine and moves.js agree on every legal move, check and the end, through 40 random games", () => {
  const rnd = seeded(7);
  let positions = 0, checks = 0, ends = 0;
  for (let n = 0; n < 40; n++) {
    let g = newGame();
    const played = [];
    for (let ply = 0; ply < 160; ply++) {
      const ours = ourMoves(g), pos = replay(played);
      assert.deepEqual(engineMoves(played), ours, `game ${n}, after ${played.join(" ")}`);
      assert.equal(pos.toFen(), fen(current(g), toMove(g)));
      assert.equal(pos.inCheck(), inCheck(current(g), toMove(g)), `check, game ${n} ply ${ply}`);
      assert.equal(pos.isMate(), ours.length === 0, `no move left, game ${n} ply ${ply}`);
      positions++;
      if (pos.inCheck()) checks++;
      if (!ours.length || outcome(g)) { ends++; break; }
      // mostly captures when there are any, so games reach their ends
      const caps = allMoves(current(g), toMove(g)).filter(m => m.capture);
      const pick = caps.length && rnd() < 0.7 ? caps[Math.floor(rnd() * caps.length)] : null;
      const s = pick ? iccs({ from: pick.from, x: pick.x, y: pick.y }) : ours[Math.floor(rnd() * ours.length)];
      const m = fromIccs(s);
      g = move(g, m.from.x, m.from.y, m.x, m.y);
      played.push(s);
    }
  }
  assert.ok(positions > 2000 && checks > 50 && ends > 10, `${positions} positions, ${checks} checks, ${ends} ends`);
});

test("checkmate and stalemate look the same to the engine: no move at all", () => {
  // the positions in moves.test.mjs, given to the engine by FEN
  const at = f => { const p = new (W("Position"))(); p.fromFen(f); return p; };
  const red = (kind, x, y) => ({ side: "red", kind, x, y }), black = (kind, x, y) => ({ side: "black", kind, x, y });
  const cases = {
    checkmate: [red("general", 5, 9), red("chariot", 0, 0), red("chariot", 8, 1), black("general", 3, 0)],
    stalemate: [red("general", 4, 9), red("chariot", 0, 1), black("general", 3, 0)],
  };
  for (const [why, pos] of Object.entries(cases)) {
    const p = at(fen(pos, "black"));
    assert.equal(p.isMate(), true, why);
    assert.equal(p.inCheck(), why === "checkmate", why);
    assert.deepEqual(outcome({ positions: [pos], moves: [{}] }), { winner: "red", why });
  }
});

test("every level answers with a legal move, and a finished game with none", () => {
  for (const level of Object.keys(LEVELS)) {
    const a = answer({ id: 1, moves: ["h2e2", "h7e7"], level });
    assert.equal(a.id, 1);
    assert.ok(a.move && engineMoves(["h2e2", "h7e7"]).includes(a.move), `${level}: ${JSON.stringify(a)}`);
  }
  assert.deepEqual(answer({ id: 2, moves: ["h2h8"], level: "casual" }), { id: 2, error: "illegal move h2h8" });
  assert.match(answer({ id: 3, moves: [], level: "nonsense" }).error, /no level/);
  // the page warms the worker as a game starts: the opening book loads, and nothing is answered
  const posted = [];
  globalThis.postMessage = m => posted.push(m);
  self.onmessage({ data: { warm: true } });
  assert.deepEqual(posted, []);
  assert.equal(typeof W("BOOK_DAT"), "object");
  self.onmessage({ data: { id: 9, moves: [], level: "learning" } });
  assert.equal(posted.length, 1);
  assert.equal(posted[0].id, 9);
  globalThis.postMessage = () => {};
});

test("the review finds a piece given away, and names a better move; Casual takes it", () => {
  // both horses out, then red's chariot steps onto h0, behind its own cannon: black's cannon jumps it and takes it
  const blunder = ["h0g2", "h9g7", "i0h0"];
  const a = answer({ id: 1, moves: blunder, level: "casual", review: true });
  assert.ok(a.review && a.review.loss >= 100, JSON.stringify(a));
  assert.notEqual(a.review.best, "i0h0");
  assert.equal(a.move, "h7h0", "the chariot is taken");
  // the classic first move gives nothing away
  const calm = answer({ id: 2, moves: ["h2e2"], level: "casual", review: true });
  assert.ok(calm.review.loss < 30, JSON.stringify(calm.review));
  assert.equal(answer({ id: 3, moves: [], level: "casual", review: true }).review, null, "nothing to review yet");
});

// the position after a list of moves, by moves.js
const after = list => current(list.reduce((g, s) => { const m = fromIccs(s); return move(g, m.from.x, m.from.y, m.x, m.y); }, newGame()));

test("after a mistake, the note names what it left to be taken only when one capture explains it, and the rules agree", () => {
  // a piece left hanging: red's chariot steps up and leaves the horse on b0 to black's cannon, jumping red's own
  const hang = answer({ id: 1, moves: ["a0a1"], level: "casual", review: true }).review;
  assert.ok(hang.loss >= 60, JSON.stringify(hang));
  assert.deepEqual(hang.cost, { kind: "hanging", reply: "b7b0" });
  assert.deepEqual(capture(after(["a0a1"]), fromIccs("b7b0"), "red"), { piece: "horse", by: "cannon", x: 1, y: 9, back: false });
  // a bad exchange: the chariot on h0 is covered (the horse on g2 can take back), but a chariot for a cannon loses
  const line = ["h0g2", "h9g7", "i0h0"], trade = answer({ id: 2, moves: line, level: "casual", review: true }).review;
  assert.ok(trade.loss >= 60, JSON.stringify(trade));
  assert.deepEqual(trade.cost, { kind: "trade", reply: "h7h0" });
  assert.deepEqual(capture(after(line), fromIccs("h7h0"), "red"), { piece: "chariot", by: "cannon", x: 7, y: 9, back: true });
  // the cost lies further on, so the plain sentence: a quiet chariot move that threatens more (from self-play), and a
  // checkmate next move
  const quiet = ("h0i2 c6c5 h2d2 b9c7 f0e1 a9a7 d2h2 c7e8 h2h6 h9g7 b0c2 e8d6 e1d2 b7b8 h6h0 b8f8 b2a2 a7d7 c0e2 h7h3 " +
    "a0b0 h3e3 e2g4 f8e8 e0f0").split(" ");
  const mate = ("b2d2 h7e7 b0a2 a9a8 h2e2 a8d8 a0b0 b9c7 d0e1 d8d6 d2c2 d6d4 e1f2 b7b4 c2c6 i9i8 c3c4 i8b8 h0i2 e7e3 " +
    "f0e1 c7a8 c4c5 b8d8 c5d5 d8d5 b0a0").split(" ");
  for (const [what, list] of [["quiet threat", quiet], ["mate", mate]]) {
    const r = answer({ id: 3, moves: list, level: "casual", review: true }).review;
    assert.ok(r.loss >= 60, what + " " + JSON.stringify(r));
    assert.equal(r.cost, null, what);
  }
  // nothing to say after a sound move
  assert.equal(answer({ id: 4, moves: ["h2e2"], level: "casual", review: true }).review.cost, null);
});

// a game between two levels, every move checked against moves.js; the result, or null if it went too long
function playGame(redLevel, blackLevel, rnd, plies = 200) {
  let g = newGame();
  const played = [];
  for (let i = 0; i < plies; i++) {
    const end = outcome(g);
    if (end) return end;
    const side = toMove(g), level = side === "red" ? redLevel : blackLevel;
    const a = typeof level === "function" ? { move: level(played, rnd) } : answer({ id: i, moves: played, level }, rnd);
    const m = fromIccs(a.move);
    assert.ok(m && legal(g, m.from.x, m.from.y, m.x, m.y), `${level} played ${a.move} after ${played.join(" ")}`);
    g = move(g, m.from.x, m.from.y, m.x, m.y);
    played.push(a.move);
  }
  return { winner: null, why: "long" };
}

// a stand-in for a beginner who has learned to take what's left hanging and not to hang their own: the best move one
// ply deep (and through the captures after it), with no slips
const greedy = (played, rnd) => {
  const scored = W("xqScore")(replay(played), 1), best = scored[0].vl, top = scored.filter(s => s.vl === best);
  return toIccs(top[Math.floor(rnd() * top.length)].mv);
};

const tally = (a, b, n, rnd) => {
  const t = { [typeof a === "string" ? a : "a"]: 0, [typeof b === "string" ? b : "b"]: 0, draw: 0 }, [ka, kb] = Object.keys(t);
  for (let i = 0; i < n; i++) {
    const aRed = i % 2 === 0, r = aRed ? playGame(a, b, rnd) : playGame(b, a, rnd);
    t[r.winner === null ? "draw" : (r.winner === "red") === aRed ? ka : kb]++;
  }
  return t;
};

test("Learning makes mistakes a beginner can punish, and still plays: it beats a player who moves at random", () => {
  const rnd = seeded(11);
  // a beginner who takes what's left hanging and keeps their pieces covered wins (38 of 40 when calibrated; one who
  // also plays a quarter of their moves at random still won 31 of 40)
  const beginner = tally(greedy, "learning", 10, rnd);
  assert.ok(beginner.a >= 8, JSON.stringify(beginner));
  // a player who moves at random loses (20 of 20 when calibrated)
  const random = (played, r) => { const l = legalOf(replay(played)); return toIccs(l[Math.floor(r() * l.length)]); };
  const t = tally("learning", random, 6, rnd);
  assert.ok(t.learning >= 5, JSON.stringify(t));
});

test("Casual beats Learning", () => {
  const t = tally("casual", "learning", 4, seeded(5));
  assert.ok(t.casual >= 3, JSON.stringify(t));
});

test("a hint is steady: in the book's positions it names the book's best-weighted move, however the dice fall", () => {
  const real = Math.random;
  try {
    for (const moves of [[], ["h2e2"], ["h2e2", "h9g7"]]) {
      const hints = new Set(), draws = new Set();
      for (let s = 1; s <= 12; s++) {
        Math.random = seeded(s);
        hints.add(answer({ id: s, moves, level: "hint" }).move);
        Math.random = seeded(100 + s);
        draws.add(answer({ id: s, moves, level: "casual" }).move);
      }
      assert.equal(hints.size, 1, `one hint after ${moves.join(" ") || "the start"}: ${[...hints]}`);
      assert.ok(draws.size > 1, `the book itself offers several moves after ${moves.join(" ") || "the start"}`);
    }
  } finally { Math.random = real; }
});
