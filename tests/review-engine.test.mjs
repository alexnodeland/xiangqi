// The review against the engine (docs/js/review.js and play-worker.js "review"): the worker's numbers are the same every
// time and name a piece given away; the verdict margins hold between depth 5 (the review's) and depth 7; and across
// random and self-play games every fact the review says survives an independent audit. A threat a defensive fact names
// must have existed before the move, and one an attacking fact names must exist after it, by the engine's own board and
// a deeper search (depth 7, half the claim, as tests/advise-engine.test.mjs audits the advisor one ply past its
// confirmation) than the depths 3 to 6 that confirmed it. `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { CONFIRM_DEPTHS, DEPTH, MARGINS, comment, confirm, purpose, reviewGame, reviewMove, verdict, why } from "../docs/js/review.js";
import { fromIccs, iccs, legal, move, newGame, notation, outcome, pieceAt } from "../docs/js/moves.js";

const WORKER = new URL("../docs/js/play-worker.js", import.meta.url);
const run = url => vm.runInThisContext(readFileSync(url, "utf8"), { filename: url.pathname });
globalThis.self = globalThis;
globalThis.importScripts = (...files) => files.forEach(f => run(new URL(f, WORKER)));
globalThis.postMessage = () => {};
run(WORKER);
const W = name => vm.runInThisContext(name);
const answer = W("xqAnswer"), gain = W("xqGain"), replay = W("xqReplay"), as = W("xqAs"), xqMove = W("xqMove"), legalOf = W("xqLegal");
const toIccs = W("xqIccs"), score = W("xqScore");
const ask = async m => answer({ ...m, id: 1 });
const seeded = seed => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const DATA = JSON.parse(readFileSync(new URL("../data/set.json", import.meta.url), "utf8"));
const fromList = list => list.reduce((g, s) => { const m = fromIccs(s); return move(g, m.from.x, m.from.y, m.x, m.y); }, newGame());
const WORDS = { pieces: { red: {}, black: {} }, files: { red: [..."一二三四五六七八九"], black: [..."一二三四五六七八九"] }, count: [..."一二三四五"],
  forward: "進", back: "退", across: "平", front: "前", middle: "中", rear: "後" };
for (const p of DATA.pieces) for (const s of ["red", "black"]) WORDS.pieces[s][p.id] = p[s].trad;
const EN = { t: s => s, fill: (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k]), en: true, hans: false, name: p => `${p.side} ${p.kind}`,
  where: (x, y) => `file ${9 - x}, rank ${10 - y}`, written: (pos, m) => notation(pos, m, WORDS) };
const strip = r => { const { ms, ...rest } = r; return rest; };

test("the worker's review: the same numbers every time, the engine's own choice is best, a piece given away is named", async () => {
  // red's chariot steps behind its own cannon to h0, where black's cannon takes it
  const list = ["h0g2", "h9g7", "i0h0"];
  const a = answer({ id: 1, type: "review", moves: list, ply: 2 }).review, b = answer({ id: 2, type: "review", moves: list, ply: 2 }).review;
  assert.deepEqual(strip(a), strip(b), "deterministic");
  assert.equal(a.depth, DEPTH);
  assert.notEqual(a.best, "i0h0");
  const v = verdict(a);
  assert.equal(v.verdict, "blunder", JSON.stringify(a));
  assert.ok(v.loss >= MARGINS.blunder);
  // the line behind its score, every move legal by moves.js
  let g = fromList(list);
  for (const s of a.line) { const m = fromIccs(s); assert.ok(legal(g, m.from.x, m.from.y, m.x, m.y), s); g = move(g, m.from.x, m.from.y, m.x, m.y); }
  assert.equal(a.line[0], "h7h0", "black's cannon takes the chariot");
  // the engine's own move there is best
  assert.equal(verdict(answer({ id: 3, type: "review", moves: [...list.slice(0, 2), a.best], ply: 2 }).review).verdict, "best");
  // 炮二平五 gives nothing away
  assert.ok(["best", "good"].includes(verdict(answer({ id: 4, type: "review", moves: ["h2e2"], ply: 0 }).review).verdict));
  // a move the rules forbid is an error, not a review
  assert.match(answer({ id: 5, type: "review", moves: ["h2h8"], ply: 0 }).error, /illegal/);
  // the whole review: the line explains the loss, and the sentence says what it costs
  const g3 = fromList(list), r = await reviewMove(g3, 2, ask, { openings: DATA.openings });
  assert.ok(r.punish && r.punish.piece.piece.kind === "chariot", JSON.stringify(r.punish));
  assert.match(comment(r, g3, EN), /Looking 5 moves ahead, the computer would rather play .*After 砲八進七 傌三退二, you have given your red chariot on file 2, rank 1 for the black cannon\./);
  // a horse left to black's cannon: lost for nothing
  const h = fromList(["a0a1"]), rh = await reviewMove(h, 0, ask, { openings: DATA.openings });
  assert.ok(["mistake", "blunder"].includes(rh.verdict), rh.verdict);
  assert.match(comment(rh, h, EN), /your red horse on file 8, rank 1 is lost\./);
});

// a seeded game of mixed play with no opening book (the book draws on Math.random): Learning, greedy (the best one ply
// deep), and random moves
function selfPlay(rnd, plies) {
  const played = [];
  for (let ply = 0; ply < plies; ply++) {
    const pos = replay(played), moves = legalOf(pos);
    if (!moves.length) break;
    const r = rnd();
    const mv = r < 0.3 ? toIccs(moves[Math.floor(rnd() * moves.length)]) : r < 0.6 ? toIccs(score(pos, 1)[0].mv) : answer({ id: 0, moves: played, level: "learning" }, rnd).move;
    played.push(mv);
    if (outcome(fromList(played))) break;
  }
  return played;
}

test("the verdict margins hold one search deeper: depth 5 against depth 7 on a seeded sample", () => {
  const rnd = seeded(31), WIN = 9800, rows = [];
  const loss = r => (r.best === r.move ? 0 : Math.max(0, r.bestScore - r.score));
  for (let n = 0; n < 6; n++) {
    const played = selfPlay(rnd, 70);
    for (let ply = 3 + n % 4; ply < played.length; ply += 6) {
      const pos = replay(played.slice(0, ply)), moves = legalOf(pos);
      // the move played, or a random legal one in its place
      const m = n % 2 ? played[ply] : toIccs(moves[Math.floor(rnd() * moves.length)]);
      const list = [...played.slice(0, ply), m];
      const a = answer({ id: 0, type: "review", moves: list, ply, depth: 5 }).review, b = answer({ id: 0, type: "review", moves: list, ply, depth: 7 }).review;
      if ([a, b].some(r => Math.abs(r.score) > WIN || Math.abs(r.bestScore) > WIN) || a.legal < 2) continue;
      rows.push({ a, b, five: verdict(a).verdict, seven: verdict(b).verdict, la: loss(a), lb: loss(b) });
    }
  }
  const worse = rows.filter(r => r.la >= MARGINS.inaccuracy), held = worse.filter(r => r.lb >= MARGINS.good);
  const same = rows.filter(r => (r.five === "best" ? "good" : r.five) === (r.seven === "best" ? "good" : r.seven));
  const ms = rows.map(r => r.a.ms);
  const tally = { moves: rows.length, calledInaccuracyOrWorse: worse.length, stillWorseThanGoodAt7: held.length, sameVerdict: same.length,
    msDepth5: { mean: Math.round(ms.reduce((x, y) => x + y, 0) / ms.length), max: Math.max(...ms) } };
  console.log("review calibration (depth 5 vs 7):", JSON.stringify(tally));
  assert.ok(rows.length >= 50 && worse.length >= 15, JSON.stringify(tally));
  // the stated confidence: an inaccuracy or worse at depth 5 is still worse than good at depth 7 (99% on the full run)
  assert.ok(held.length >= 0.9 * worse.length, JSON.stringify(tally));
  assert.ok(same.length >= 0.75 * rows.length, JSON.stringify(tally));
});

// --- the cross-check --------------------------------------------------------------------------------------------------
// Each fact the review says, audited independently of review.js and advise.js: by the engine's own board (check,
// checkmate, the moves a piece has) and by a search one ply deeper than the deepest confirming one (CONFIRM_DEPTHS),
// which must find at least half of the claimed gain (10 units a claimed point).
const AUDIT = Math.max(...CONFIRM_DEPTHS) + 1;
const half = (moves, c) => gain(moves, c, AUDIT) >= c.net * 10;
function audit(f, s, game, ply, before, after) {
  const m = game.moves[ply], mover = pieceAt(game.positions[ply], m.from.x, m.from.y).side, opp = mover === "red" ? "black" : "red";
  const claims = s.claims.filter(c => s.facts[c.fact] === f).map(c => ({ side: c.side, move: iccs(c.move), net: c.net, at: c.at }));
  const mates = (list, side, mv) => { const p = as(list, side); return p.legalMove(xqMove(mv)) && p.makeMove(xqMove(mv)) && p.isMate() && p.inCheck(); };
  const reach = (list, side, x, y) => { const p = as(list, side), sq = xqMove(iccs({ from: { x, y }, x, y })) & 255; return legalOf(p).filter(v => (v & 255) === sq).length; };
  switch (f.type) {
    // defense: the threat was there before the move
    case "escape": return replay(before).inCheck();
    case "mate-stop": {
      if (!mates(before, opp, iccs({ from: f.piece, x: f.to.x, y: f.to.y }))) return false;
      const p = replay(after);  // and no move of the other side's checkmates now
      return !legalOf(p).some(v => { p.makeMove(v); const end = p.isMate() && p.inCheck(); p.undoMakeMove(); return end; });
    }
    case "save": case "fork-stop": case "wins": return claims.filter(c => half(c.at === "before" ? before : after, c)).length >= f.need;
    // attack: the threat is there after the move
    case "mate": return replay(after).isMate();
    case "check": return replay(after).inCheck();
    case "mate-threat": return mates(after, mover, iccs({ from: f.piece, x: f.to.x, y: f.to.y }));
    case "fork": case "attack": return claims.filter(c => half(after, c)).length >= f.need;
    case "cannon-line": {
      const pos = game.positions[ply + 1], g = pos.find(q => q.side === opp && q.kind === "general");
      const n = pos.filter(q => q.x === g.x && q.y > Math.min(g.y, m.y) && q.y < Math.max(g.y, m.y)).length;
      return m.x === g.x && n === f.between && replay(after).inCheck() === false;
    }
    case "takes": return !!pieceAt(game.positions[ply], m.x, m.y);
    case "develops": case "mobility":
      return reach(before, mover, m.from.x, m.from.y) === f.before && (replay(after).inCheck() || reach(after, mover, m.x, m.y) === f.after);
    case "crosses": return (mover === "red" ? m.from.y >= 5 && m.y <= 4 : m.from.y <= 4 && m.y >= 5);
    default: return null;  // rule facts with no engine side (opening, connects, the pairs, open-file, blocks): review.test.mjs
  }
}

test("every fact the review says names a threat that was really there (defense) or really is (attack), audited deeper", async () => {
  const rnd = seeded(47), tally = { moves: 0, made: 0, confirmed: 0, silenced: 0, refuted: 0, ruleOnly: 0, byType: {} };
  const refuted = [];
  for (let n = 0; n < 10; n++) {
    const played = selfPlay(rnd, 64), game = fromList(played);
    for (let ply = n % 2; ply < played.length; ply += 2) {
      const before = played.slice(0, ply), after = played.slice(0, ply + 1);
      const p = purpose(game, ply, DATA.openings), s = await confirm(p, ask, before, after);
      tally.moves++;
      tally.made += p.facts.length;
      tally.confirmed += s.facts.length;
      tally.silenced += p.facts.length - s.facts.length;
      for (const f of s.facts) {
        const t = (tally.byType[f.type] ||= { said: 0, refuted: 0 });
        t.said++;
        const ok = audit(f, s, game, ply, before, after);
        if (ok === null) { tally.ruleOnly++; continue; }
        if (!ok) { tally.refuted++; t.refuted++; refuted.push(`${played.slice(0, ply + 1).join(" ")}: ${f.type} ${why({ kind: "x", facts: [f] }, EN)}`); }
      }
    }
  }
  console.log("review cross-check:", JSON.stringify(tally));
  assert.ok(tally.moves > 250 && tally.confirmed > 150, JSON.stringify(tally));
  for (const t of ["save", "attack", "check", "takes"]) assert.ok((tally.byType[t] || { said: 0 }).said >= 5, `too few ${t}: ${JSON.stringify(tally.byType)}`);
  assert.deepEqual(refuted, []);
});

test("a whole game reviewed once per move, and how long it takes: purpose() on the page, the worker's review of a move", async () => {
  const played = selfPlay(seeded(5), 60), game = fromList(played), ms = [], work = [];
  for (let ply = 0; ply < played.length; ply++) {
    const t0 = performance.now();
    purpose(game, ply, DATA.openings);
    ms.push(performance.now() - t0);
    if (ply % 3 === 0) work.push((await reviewMove(game, ply, ask, { openings: DATA.openings })).ms);
  }
  // the whole game, with the moves already reviewed in the cache: only the rest are asked for, each once
  const cache = new Map(), asked = [];
  const counting = m => { if (m.type === "review") asked.push(m.ply); return ask(m); };
  const first = await reviewGame({ positions: game.positions.slice(0, 11), moves: game.moves.slice(0, 10) }, "red", counting, { openings: DATA.openings, cache });
  const [all] = await Promise.all([reviewGame(game, "red", counting, { openings: DATA.openings, cache }), reviewGame(game, "red", counting, { openings: DATA.openings, cache })]);
  assert.equal(first.length, 5);
  assert.equal(all.length, Math.ceil(played.length / 2));
  assert.deepEqual(asked, [...new Set(asked)], "no move searched twice");
  assert.equal(asked.length, all.length);
  const stat = a => ({ mean: +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1), max: +Math.max(...a).toFixed(1) });
  const t = { purposeMs: stat(ms), workerReviewMs: stat(work), moves: ms.length };
  console.log("review timings (node, unthrottled):", JSON.stringify(t));
  assert.ok(t.purposeMs.mean < 50 && t.workerReviewMs.mean < 500, JSON.stringify(t));
});
