// The advisor's material claims against the engine (docs/js/advise.js and play-worker.js): across random and self-play
// games, the advisor says a claim only when the engine confirms it at depths 3, 4 and 5 (xqConfirm, which the page
// asks through the worker's "confirm" message); none it says is false by that search, nor by a deeper one at depth 6.
// `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { fork, inDanger, winningCaptures } from "../docs/js/advise.js";
import { allMoves, current, fromIccs, iccs, inCheck, move, newGame, outcome, toMove } from "../docs/js/moves.js";

const WORKER = new URL("../docs/js/play-worker.js", import.meta.url);
const run = url => vm.runInThisContext(readFileSync(url, "utf8"), { filename: url.pathname });
globalThis.self = globalThis;
globalThis.importScripts = (...files) => files.forEach(f => run(new URL(f, WORKER)));
globalThis.postMessage = () => {};
run(WORKER);
const answer = vm.runInThisContext("xqAnswer"), gain = vm.runInThisContext("xqGain");
const seeded = seed => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const other = s => (s === "red" ? "black" : "red");

// the claims the advisor's warnings rest on, for the side to move: its pieces the other side can take at a profit, its
// captures that win, and the captures a fork by the other side's last move offers; each as {side (the one taking), move,
// net}
function claims(g) {
  const pos = current(g), side = toMove(g), out = [];
  if (inCheck(pos, side)) return out;
  for (const d of inDanger(pos, side)) {
    out.push({ side: other(side), move: iccs({ from: d.attackers[0], x: d.piece.x, y: d.piece.y }), net: d.loss, what: "in danger" });
  }
  for (const w of winningCaptures(pos, side)) out.push({ side, move: iccs(w.move), net: w.gain, what: "wins" });
  const last = g.moves[g.moves.length - 1], f = last && fork(pos, last.x, last.y);
  if (f && f.piece.side !== side) f.targets.forEach((q, i) => out.push({ side: other(side), move: iccs({ from: f.piece, x: q.x, y: q.y }), net: f.nets[i], what: "fork" }));
  return out;
}

test("every material claim the advisor says is confirmed by the engine at depths 3, 4 and 5, and holds at depth 6", () => {
  const rnd = seeded(23), tally = { positions: 0, claims: 0, said: 0, silenced: 0, falseAt3to5: 0, notAgainAt6: 0 };
  for (let n = 0; n < 16; n++) {
    let g = newGame();
    const played = [];
    for (let ply = 0; ply < 70 && !outcome(g); ply++) {
      if (ply % 3 === 0) {
        const cs = claims(g);
        tally.positions++;
        if (cs.length) {
          // what the page asks the worker, by the message it sends
          const said = answer({ id: ply, type: "confirm", moves: played, claims: cs }).confirmed;
          tally.claims += cs.length;
          cs.forEach((c, i) => {
            if (!said[i]) { tally.silenced++; return; }
            tally.said++;
            // false by the stated search: the engine at depth 3, 4 or 5 doesn't find the gain the advisor counts
            if ([3, 4, 5].some(d => gain(played, c, d) < c.net * 20)) tally.falseAt3to5++;
            // and one ply deeper, at a plain half of the claim
            if (gain(played, c, 6) < c.net * 10) tally.notAgainAt6++;
          });
        }
      }
      const a = rnd() < 0.3 ? null : answer({ id: ply, moves: played, level: "learning" }, rnd);
      const legal = allMoves(current(g), toMove(g));
      const m = a && a.move ? fromIccs(a.move) : (q => ({ from: q.from, x: q.x, y: q.y }))(legal[Math.floor(rnd() * legal.length)]);
      g = move(g, m.from.x, m.from.y, m.x, m.y);
      played.push(iccs(m));
    }
  }
  console.log("advisor cross-check:", JSON.stringify(tally));
  assert.ok(tally.claims > 300 && tally.said > 80, JSON.stringify(tally));
  assert.equal(tally.falseAt3to5, 0, "a claim the stated search doesn't confirm");
  assert.equal(tally.notAgainAt6, 0, "a claim the search at depth 6 doesn't bear out");
});
