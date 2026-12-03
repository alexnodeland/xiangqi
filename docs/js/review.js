// The review on the play page (play.html): what a move is for, how it compares with the computer's own choice, and the
// sentences that say so. Pure: no page and no engine. The engine's numbers come from play-worker.js ("review" and
// "confirm" messages) through an ask() the page supplies, so this file stays MIT and the worker GPL.
// - purpose(game, ply): one primary kind (defense, mate, capture, opening, attack, development, position) and the facts
//   behind it, each read off the rules in moves.js and advise.js. A fact about material (a piece that would have been
//   lost, a capture that wins, an attack on a piece) carries a claim the engine must confirm at depths 3, 4 and 5 before
//   it is said (settle()); where the rules and the engine disagree, the fact is dropped. Nothing here is strategy the
//   position doesn't show.
// - verdict(review): best, good, inaccuracy, mistake or blunder, from the worker's scores, with margins set above the
//   engine's own noise (MARGINS, measured by tests/review-engine.test.mjs).
// - punish(): the line the engine expects after a weaker move, checked move by move against moves.js, and what it wins,
//   said only when the line's material roughly matches the engine's loss.
// - reviewMove() and reviewGame() put the three together; why(), comment(), better() and summaryLine() say them. Every
//   sentence goes through t() with a literal string, translated in data/i18n/zh-Hant.json "js".
import { allMoves, analyse, fromIccs, iccs, inCheck, legal, move, notationParts, opening, other, outcome, pieceAt, toMove } from "./moves.js?v=6cd081f23e";
import { capturesOn, checkers, effects, exchange, fork, inDanger, mateThreat, worth } from "./advise.js?v=a4a5029a29";

// --- what a move is for ---------------------------------------------------------------------------------------------

/** The plies counted as the opening, for development (each side's first ten moves). */
export const OPENING_PLIES = 20;

// The named openings in data/set.json "openings", by their traditional name: the move that makes each, and when.
// 當頭炮 炮二平五 or 炮八平五, 仙人指路 兵三進一 or 兵七進一, 飛象局 相三進五 or 相七進五: red's first move. 屏風馬 馬八進七 and 馬二進三:
// black's two horses out to those points, named on the move that brings out the second, within black's first six moves.
export const OPENINGS = {
  當頭炮: { side: "red", ply: [0], moves: ["h2e2", "b2e2"] },
  仙人指路: { side: "red", ply: [0], moves: ["g3g4", "c3c4"] },
  飛象局: { side: "red", ply: [0], moves: ["g0e2", "c0e2"] },
  屏風馬: { side: "black", ply: [1, 3, 5, 7, 9, 11], moves: ["h9g7", "b9c7"], both: true },
};

const at = (list, x, y) => list.find(q => q.x === x && q.y === y);
const pt = q => ({ x: q.x, y: q.y });
const mv = (from, x, y) => ({ from: pt(from), x, y });
const same = (a, b) => a && b && a.x === b.x && a.y === b.y;
const general = (pos, side) => pos.find(p => p.side === side && p.kind === "general");

/** Which named opening (data/set.json "openings", by `trad`) the move at ply makes, or null. */
export function openingOf(game, ply, openings = []) {
  const m = game.moves[ply], s = iccs(m), pos = game.positions[ply], p = pieceAt(pos, m.from.x, m.from.y);
  for (const [trad, o] of Object.entries(OPENINGS)) {
    if (!p || p.side !== o.side || !o.ply.includes(ply) || !o.moves.includes(s)) continue;
    if (o.both) {  // every move of the pair, played by this side by now, and its pieces still where they went
      const mine = game.moves.slice(0, ply + 1).filter((_, i) => i % 2 === ply % 2).map(iccs);
      const after = game.positions[ply + 1];
      if (!o.moves.every(q => mine.includes(q))) continue;
      if (!o.moves.every(q => { const t = fromIccs(q), r = pieceAt(after, t.x, t.y); return r && r.side === p.side && r.kind === p.kind; })) continue;
    }
    const data = openings.find(d => d.trad === trad);
    if (data) return data;
  }
  return null;
}

// A move's file, act and file-or-count as the record writes them, in Chinese numerals and the traditional acts
// (炮八平五 → 八平五): what a named opening's gloss is checked against, whatever the script and the piece's character.
const NUMERALS = [..."一二三四五六七八九"];
const TAIL_WORDS = { pieces: { red: {}, black: {} }, files: { red: NUMERALS, black: NUMERALS }, count: NUMERALS.slice(0, 5),
  forward: "進", back: "退", across: "平", front: "前", middle: "中", rear: "後" };
export const tailOf = (pos, m) => notationParts(pos, m, TAIL_WORDS).parts.filter(q => q.role !== "piece" && q.role !== "which").map(q => q.text).join("");
// a move as a gloss writes it: a piece's character, its file, 進 退 or 平 (进 in Simplified) and a file or a count
const WRITTEN = /([^\s，、,（(：:；;。.])([一二三四五六七八九])([進进退平])([一二三四五六七八九])/g;
const DIAGONAL = new Set([..."相象仕士馬马傌"]);
/**
 * A named opening's gloss (data/set.json, which the Learn page shows too), as it reads for the move actually played,
 * `tail` (tailOf()). A gloss that writes out only the book's move (當頭炮's 炮二平五) would name another move than the
 * one on the board when the same opening is played from the other side (炮八平五): its mirror is written in its place.
 * A gloss that already names the move played, or names no move, is left as it is.
 */
export function asPlayed(gloss, tail) {
  if (!tail || !gloss) return gloss;
  const norm = s => s.replace("进", "進");
  const found = [...gloss.matchAll(WRITTEN)];
  if (!found.length || found.some(w => norm(w[2] + w[3] + w[4]) === tail)) return gloss;
  const flip = n => NUMERALS[8 - NUMERALS.indexOf(n)];  // file n from one side's right is file 10 - n from its left
  return gloss.replace(WRITTEN, (all, pc, f, act, to) => {
    const across = norm(act) === "平" || DIAGONAL.has(pc), mirror = flip(f) + norm(act) + (across ? flip(to) : to);
    return mirror === tail ? pc + tail[0] + act + tail[2] : all;
  });
}

// the pieces between (x0, y0) and (x1, y1) on one file or rank
function between(pos, a, b) {
  if (a.x === b.x) return pos.filter(q => q.x === a.x && q.y > Math.min(a.y, b.y) && q.y < Math.max(a.y, b.y));
  if (a.y === b.y) return pos.filter(q => q.y === a.y && q.x > Math.min(a.x, b.x) && q.x < Math.max(a.x, b.x));
  return null;
}

// a side's two pieces of one kind that guard each other: chariots on one line with nothing between, elephants a move
// apart over an empty eye, advisors a step apart
function paired(pos, side, kind) {
  const two = pos.filter(q => q.side === side && q.kind === kind);
  if (two.length !== 2) return false;
  const [a, b] = two, dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y);
  if (kind === "chariot") { const w = between(pos, a, b); return !!w && !w.length; }
  if (kind === "elephant") return dx === 2 && dy === 2 && !pieceAt(pos, (a.x + b.x) / 2, (a.y + b.y) / 2);
  if (kind === "advisor") return dx === 1 && dy === 1;
  return false;
}

/** Whether the piece stands on its own starting point of the opening. */
const onStart = p => opening().some(q => q.side === p.side && q.kind === p.kind && q.x === p.x && q.y === p.y);

/**
 * What the move at `ply` of `game` ({positions, moves}, moves.js) is for: {kind, facts, claims}.
 * kind: "mate" | "defense" | "capture" | "opening" | "attack" | "development" | "position" | null (nothing true and
 * interesting to say). facts: [{type, ...}], the primary kind's first; claims: the material claims behind them for the
 * engine to confirm, [{fact, at: "before" | "after", side, move: {from, x, y}, net}], `side` taking with `move` in the
 * position before or after the move and coming out `net` points ahead; a fact with `need` > 0 stands only when that
 * many of its claims are confirmed (settle()). openings: data/set.json "openings".
 *
 * The facts, each true by the rules of the positions before and after:
 * - defense (a threat that was there before the move, and what the move does about it):
 *   escape {how: general | take | block | screen, checker}: it ends a check;
 *   mate-stop {piece, to}: the other side could checkmate next move (piece to `to`) and after it can't;
 *   save {piece, how: moves | moves-guarded | takes | guards | safe, attacker, loss}: a piece the other side could
 *     take at a profit (advise.js inDanger, confirmed by the engine) isn't in danger after it;
 *   fork-stop {piece, targets}: it takes a piece that attacked two of the mover's at a profit.
 * - capture: takes {piece}; wins {piece, net, free}: and the count says it comes out net ahead (confirmed).
 * - mate {}: checkmate.
 * - attack (a threat that wasn't there before): check {by, discovered}; mate-threat {piece, to}; fork {piece, targets,
 *   nets} (confirmed); attack {target, attacker, loss, free, cheaper, discovered} (confirmed; discovered: the attacker is
 *   another piece the move lets attack); cannon-line {cannon, general, between}.
 * - opening {opening, as}: a named opening from data/set.json at its moment; `as`, the move played (tailOf()), so its
 *   gloss names that move and not its mirror (asPlayed()).
 * - development (the first OPENING_PLIES plies): develops {piece, before, after}: off its starting point, reaching more
 *   points (a quarter more, at least one: a cannon that reached 12 and reaches 13 isn't brought out); connects {}: the
 *   two chariots now guard each other.
 * - position: mobility {piece, before, after} (three more points or more); crosses {piece}; open-file {}; elephants {}
 *   and advisors {}: the pair now guard each other; blocks {why: leg | eye | line, piece, target}.
 */
export function purpose(game, ply, openings = []) {
  const pos = game.positions[ply], m = game.moves[ply], after = game.positions[ply + 1];
  const p = pieceAt(pos, m.from.x, m.from.y), side = p.side, opp = other(side), taken = pieceAt(pos, m.x, m.y);
  const moved = pieceAt(after, m.x, m.y);
  const facts = [], claims = [];
  const add = (f, cs = [], need = cs.length ? 1 : 0) => {
    const i = facts.push({ ...f, need }) - 1;
    for (const c of cs) claims.push({ fact: i, ...c });
    return f;
  };
  const wasCheck = inCheck(pos, side), givesCheck = inCheck(after, opp), e = effects(pos, m);
  const over = !allMoves(after, opp).length;  // checkmate, or stalemate (which loses in xiangqi too)
  if (over) add({ type: "mate", stalemate: !givesCheck });

  // --- defense: what was threatened before the move
  if (wasCheck) {
    const chk = checkers(pos, side), g = general(pos, side);
    const on = (c, x, y) => {  // (x, y) on a checking line, or on a checking horse's leg
      if (c.kind === "horse") return Math.abs(g.x - c.x) === 2 ? x === c.x + Math.sign(g.x - c.x) && y === c.y : y === c.y + Math.sign(g.y - c.y) && x === c.x;
      const w = between(pos, c, g);
      return !!w && (c.x === g.x ? x === g.x && y > Math.min(c.y, g.y) && y < Math.max(c.y, g.y) : y === g.y && x > Math.min(c.x, g.x) && x < Math.max(c.x, g.x));
    };
    const how = p.kind === "general" ? "general"
      : chk.length === 1 && same(taken, chk[0]) ? "take"
      : chk.some(c => on(c, m.x, m.y)) ? "block"
      : chk.some(c => c.kind === "cannon" && on(c, m.from.x, m.from.y)) ? "screen" : null;
    if (how) add({ type: "escape", how, checker: chk[0] });
  } else {
    const mt = mateThreat(pos, side);
    if (mt && !mateThreat(after, side)) add({ type: "mate-stop", piece: mt.piece, to: { x: mt.x, y: mt.y } });
    // a piece that attacked two of ours at a profit, taken
    const f = taken && fork(pos, taken.x, taken.y);
    if (f && f.targets.every(q => q.kind !== "general")) {
      add({ type: "fork-stop", piece: taken, targets: f.targets },
        f.targets.map((q, i) => ({ at: "before", side: opp, move: mv(taken, q.x, q.y), net: f.nets[i] })), 2);
    }
    const now = inDanger(after, side);
    for (const d of inDanger(pos, side).slice(0, 3)) {
      const q = d.piece, claim = [{ at: "before", side: opp, move: mv(d.attackers[0], q.x, q.y), net: d.loss }];
      if (q === p) {  // the piece in danger moves: it takes one of its attackers, or goes where it isn't in danger
        if (!at(now.map(n => n.piece), m.x, m.y)) {
          const how = taken && d.attackers.includes(taken) ? "takes" : capturesOn(after, m.x, m.y, opp).length ? "moves-guarded" : "moves";
          add({ type: "save", piece: q, how, attacker: how === "takes" ? taken : d.attackers[0], loss: d.loss }, claim);
        }
        continue;
      }
      const s = e.saves.find(n => same(n.piece, q));
      if (s) add({ type: "save", piece: q, how: s.how, attacker: d.attackers[0], loss: d.loss }, claim);
    }
  }

  // --- a capture
  if (taken) {
    add({ type: "takes", piece: taken });
    const net = worth(taken) - exchange(after, m.x, m.y, opp);
    if (net > 0 && taken.kind !== "general") {
      add({ type: "wins", piece: taken, net, free: !capturesOn(after, m.x, m.y, opp).length },
        [{ at: "before", side, move: mv(p, m.x, m.y), net }]);
    }
  }

  // --- attack: threats that weren't there before
  if (givesCheck && !over) {
    const by = checkers(after, opp);
    add({ type: "check", by, discovered: !by.some(c => same(c, m)) });
  }
  if (!givesCheck && !over) {
    const mt = mateThreat(after, opp);
    if (mt && !mateThreat(pos, opp)) add({ type: "mate-threat", piece: mt.piece, to: { x: mt.x, y: mt.y } });
    const f = fork(after, m.x, m.y), forked = [];
    if (f && f.targets.length >= 2 && f.targets.every(q => q.kind !== "general")) {
      const was = fork(pos, m.from.x, m.from.y);
      if (!was || was.targets.length < 2) {
        add({ type: "fork", piece: moved, targets: f.targets, nets: f.nets },
          f.targets.map((q, i) => ({ at: "after", side, move: mv(moved, q.x, q.y), net: f.nets[i] })), 2);
        forked.push(...f.targets);
      }
    }
    const before = inDanger(pos, opp);
    for (const d of inDanger(after, opp).filter(d => !at(before.map(e => e.piece), d.piece.x, d.piece.y) && !forked.includes(d.piece)).slice(0, 2)) {
      const a = d.attackers[0];
      add({ type: "attack", target: d.piece, attacker: a, loss: d.loss, free: !d.defenders.length, cheaper: worth(a) < worth(d.piece),
        discovered: !same(a, m) },
        [{ at: "after", side, move: mv(a, d.piece.x, d.piece.y), net: d.loss }]);
    }
    // a cannon brought onto the other general's file, with nothing or two pieces between (one would be check)
    const g = general(after, opp);
    if (moved.kind === "cannon" && g && moved.x === g.x && m.from.x !== g.x) {
      const n = between(after, moved, g).length;
      if (n === 0 || n === 2) add({ type: "cannon-line", cannon: moved, general: g, between: n });
    }
  }

  // --- a named opening, development, the position
  const o = openingOf(game, ply, openings);
  if (o) add({ type: "opening", opening: o, as: tailOf(pos, m) });
  const reach = (where, q) => analyse(where, q.x, q.y).moves.length;
  const was = reach(pos, p), now = reach(after, moved);
  if (ply < OPENING_PLIES && ["horse", "chariot", "cannon"].includes(p.kind) && onStart(p) && now - was >= Math.max(1, was / 4)) {
    add({ type: "develops", piece: moved, before: was, after: now });
  } else if (now - was >= 3) add({ type: "mobility", piece: moved, before: was, after: now });
  if (paired(after, side, "chariot") && !paired(pos, side, "chariot")) add({ type: "connects" });
  if (e.crosses) add({ type: "crosses", piece: moved });
  if (e.openFile) add({ type: "open-file" });
  for (const k of ["elephant", "advisor"]) if (paired(after, side, k) && !paired(pos, side, k)) add({ type: k === "elephant" ? "elephants" : "advisors" });
  for (const b of e.blocks.slice(0, 2)) add({ type: "blocks", why: b.why, piece: b.piece, target: b.from ? b.from[0] : null });
  return rank({ facts, claims });
}

/**
 * The facts worth saying, of those a (settled) purpose holds: none that another already says. A capture told as taking
 * an attacker, a checker or a forking piece isn't told again; a fork-stop's targets aren't saved one by one again; and
 * a named opening's gloss already says where its cannon aims. Applied after settle(), so a fact the engine silences
 * never hides one it doesn't.
 */
export function told(facts) {
  const fs = facts.find(f => f.type === "fork-stop");
  const took = facts.some(f => f.type === "fork-stop" || (f.type === "save" && f.how === "takes") || (f.type === "escape" && f.how === "take"));
  const named = facts.some(f => f.type === "opening");
  return facts.filter(f => !(f.type === "takes" && took) && !(named && f.type === "cannon-line") &&
    !(fs && f.type === "save" && f.how === "takes" && same(f.attacker, fs.piece)));
}

// the kind of each fact, and the order the kinds lead in
const KIND = { mate: "mate", escape: "defence", "mate-stop": "defence", save: "defence", "fork-stop": "defence", takes: "capture",
  wins: "capture", check: "attack", "mate-threat": "attack", fork: "attack", attack: "attack", "cannon-line": "attack",
  opening: "opening", develops: "development", connects: "development", mobility: "position", crosses: "position",
  "open-file": "position", elephants: "position", advisors: "position", blocks: "position" };
const ORDER = ["mate", "defence", "capture", "opening", "attack", "development", "position"];
export const kindOf = f => KIND[f.type];

// the primary kind (the first in ORDER with a fact) and the facts in that order, claims renumbered to match
function rank({ facts, claims }) {
  const order = facts.map((f, i) => i).sort((a, b) => ORDER.indexOf(kindOf(facts[a])) - ORDER.indexOf(kindOf(facts[b])) || a - b);
  const to = new Map(order.map((i, j) => [i, j]));
  const sorted = order.map(i => facts[i]);
  return { kind: sorted.length ? kindOf(sorted[0]) : null, facts: sorted, claims: claims.map(c => ({ ...c, fact: to.get(c.fact) })) };
}

/**
 * The purpose with only the facts the engine bears out: confirmed[i] says whether claims[i] was confirmed; a fact
 * stands when at least `need` of its claims were. The kind follows from what is left.
 */
export function settle(p, confirmed) {
  const ok = p.facts.map((f, i) => p.claims.filter((c, j) => c.fact === i && confirmed[j]).length >= f.need);
  const keep = p.facts.map((f, i) => i).filter(i => ok[i]);
  const to = new Map(keep.map((i, j) => [i, j]));
  return rank({ facts: keep.map(i => p.facts[i]), claims: p.claims.filter((c, j) => ok[c.fact] && confirmed[j]).map(c => ({ ...c, fact: to.get(c.fact) })) });
}

/** The purpose of a move the side to move could play now (a hint): purpose() of the game with it played. */
export function purposeOf(game, m, openings = []) {
  return purpose(move(game, m.from.x, m.from.y, m.x, m.y), game.moves.length, openings);
}

// --- how good a move was --------------------------------------------------------------------------------------------

/** About 20 of the engine's units to one of the guide's points (a chariot 9 is some 200, a horse 4 about 90). */
export const PER_POINT = 20;
/** The search depth the worker reviews at (play-worker.js XQ_REVIEW). */
export const DEPTH = 5;

/**
 * The margins, in the engine's units, between the verdicts: a loss under `inaccuracy` is good, from `inaccuracy` an
 * inaccuracy, from `mistake` a mistake, from `blunder` a blunder (about 1½, 2½ and 4 points: a blunder gives away about a
 * horse). Set against the engine's own noise, by reviewing the same 971 moves (self-play at every level, random moves,
 * and a random legal move beside each) at depth 5 and at depth 7:
 * - the noise: a move within 10 units of the best at depth 7 loses under 13 at depth 5 in 95 cases of 100, so `good`,
 *   20, is above it;
 * - the confidence: of moves losing 30 or more at depth 5, 99% still lose 20 or more at depth 7, and in every band from
 *   30 up at least 95% do; of those losing 20 to 29, only 78% do, so they are still called good;
 * - the verdicts agree at both depths for 91% of moves, and differ by two or more steps for 3.6%, mostly a move depth 5
 *   calls good and depth 7 sees a piece lost behind it (14 in 522): the horizon of a five-move search.
 * tests/review-engine.test.mjs holds a smaller sample to the same bounds.
 */
export const MARGINS = { good: 20, inaccuracy: 30, mistake: 50, blunder: 80 };
/** A move that misses a forced win but stays this far ahead is a mistake, not a blunder. */
export const STILL_WINNING = 200;

export const VERDICTS = ["best", "good", "inaccuracy", "mistake", "blunder"];
/** The symbols the move record shows: "!?" (interesting) isn't one the engine can judge, so it isn't used. */
export const SYMBOLS = { best: "!", good: "", inaccuracy: "?!", mistake: "?", blunder: "??", only: "" };

/** Points as the guide counts them, to the nearest half: the engine's loss / PER_POINT. */
export const points = units => Math.round(units / PER_POINT * 2) / 2;

/**
 * The verdict on a move from the worker's review ({move, best, legal, score, bestScore, end}): {verdict, symbol, loss,
 * points, decided}. verdict: best (the engine's own choice), good, inaccuracy, mistake or blunder, or "only" when it was
 * the only legal move; loss: the best move's score less the played move's, never below 0, in the engine's units, and
 * points the same in the guide's points; both null when a forced end on one side only decided it. decided: "won" (the
 * move keeps a forced win: good), "lost" (every move loses by force: good), "missed-win" (a mistake, or a blunder when
 * the move leaves less than STILL_WINNING) or "into-loss" (a blunder), when a checkmate the search sees decided it.
 */
export function verdict(r) {
  const out = (v, l = loss) => ({ verdict: v, symbol: SYMBOLS[v], loss: l, points: l === null ? null : points(l), decided });
  const end = r.end || { played: null, best: null }, P = end.played, B = end.best;
  let loss = Math.max(0, r.bestScore - r.score), decided = null;
  if (r.legal === 1) return out("only", 0);
  if (r.move === r.best) return out("best", 0);
  if (P && P.win) { decided = "won"; return out("good", 0); }
  if (B && !B.win && P && !P.win) { decided = "lost"; return out("good", 0); }  // lost whatever is played
  // a forced end on one side only: the units between a checkmate and a position are no measure, so no loss is given
  if (B && B.win) { decided = "missed-win"; return out(r.score >= STILL_WINNING ? "mistake" : "blunder", null); }
  if (P && !P.win) { decided = "into-loss"; return out("blunder", null); }
  const v = loss < MARGINS.inaccuracy ? "good" : loss < MARGINS.mistake ? "inaccuracy" : loss < MARGINS.blunder ? "mistake" : "blunder";
  return out(v);
}

// --- the line that punishes a weaker move ---------------------------------------------------------------------------

/**
 * What the engine's line after the move at `ply` does, checked against the rules: {moves, lost, won, net, piece, gained,
 * mate, explains}. moves: the line (the worker's review.line) up to the first move moves.js doesn't allow; lost / won:
 * the points the mover loses and takes along it, and in the trades the count sees at its end (advise.js exchange); net:
 * lost − won; piece: the most valuable of the mover's pieces taken in the line, {piece, at} (at: its index in moves);
 * gained: the other side's pieces the mover takes in the line, [{piece, at}]; mate: the line ends in checkmate. explains: whether this accounts for the engine's loss (net within half and one and a half times
 * its points, as the worker's cost check does), or the line checkmates the mover; only then is it said.
 */
export function punish(game, ply, review, v = verdict(review)) {
  const base = { positions: game.positions.slice(0, ply + 2), moves: game.moves.slice(0, ply + 1) };
  const side = pieceAt(game.positions[ply], game.moves[ply].from.x, game.moves[ply].from.y).side;
  let g = base, lost = 0, won = 0, piece = null;
  const moves = [], gained = [];
  for (const s of review.line || []) {
    const q = fromIccs(s), pos = g.positions[g.positions.length - 1];
    if (!q || !legal(g, q.from.x, q.from.y, q.x, q.y)) break;
    const t = pieceAt(pos, q.x, q.y);
    if (t) {
      if (t.side === side) { lost += worth(t); if (!piece || worth(t) > worth(piece.piece)) piece = { piece: t, at: moves.length }; }
      else { won += worth(t); gained.push({ piece: t, at: moves.length }); }
    }
    g = move(g, q.from.x, q.from.y, q.x, q.y);
    moves.push(q);
    if (outcome(g)) break;
  }
  const end = outcome(g), last = g.positions[g.positions.length - 1], next = toMove(g);
  const mate = !!end && end.why === "checkmate" && end.winner !== side;
  if (!end) {  // the trades still to come where the line stops, as the count sees them
    let best = 0;
    for (const t of last) if (t.side !== next && t.kind !== "general") best = Math.max(best, exchange(last, t.x, t.y, next));
    if (next === side) won += best; else lost += best;
  }
  const net = lost - won, lose = v.points;
  const explains = mate || (moves.length >= 2 && !!piece && lose >= 1 && net >= 0.5 * lose && net <= 1.5 * lose);
  return { moves, lost, won, net, piece, gained, mate, explains };
}

// --- the review of a move, and of a game ----------------------------------------------------------------------------

// the moves of a game in the engine's notation
const ICCS = game => game.moves.map(iccs);

/**
 * The depths at which the engine must find a material claim's whole gain (20 units a point) before the review says it:
 * the advisor's 3, 4 and 5, and 6. At 3 to 5 alone, 2 of 233 facts in tests/review-engine.test.mjs's games were false
 * one search deeper: a cannon that "wins" a chariot and walks into a checkmate the five-move search can't see.
 */
export const CONFIRM_DEPTHS = [3, 4, 5, 6];

/**
 * A purpose with its material claims put to the engine (play-worker.js "confirm" at CONFIRM_DEPTHS, each in the
 * position it is about) and only the facts it bears out kept: settle(). before: the game's moves in ICCS up to the
 * move; after: through it. ask(message) sends a message to the worker and resolves to its answer.
 */
export async function confirm(p, ask, before, after) {
  const send = (list, moves) => (!list.length ? Promise.resolve([])
    : ask({ type: "confirm", moves, depths: CONFIRM_DEPTHS, claims: list.map(c => ({ side: c.side, move: iccs(c.move), net: c.net })) })
      .then(r => list.map((c, i) => !!(r && r.confirmed && r.confirmed[i])), () => list.map(() => false)));
  const [b, a] = await Promise.all([send(p.claims.filter(c => c.at === "before"), before), send(p.claims.filter(c => c.at === "after"), after)]);
  let i = 0, j = 0;
  return settle(p, p.claims.map(c => (c.at === "before" ? b[i++] : a[j++])));
}

/**
 * The review of the move at `ply`: {ply, side, move, verdict, symbol, loss, points, decided, depth, purpose, best,
 * punish, engine, ms}. ask(message) sends a message to play-worker.js and resolves to its answer ("review", then
 * "confirm" for the purposes' claims); openings: data/set.json "openings". purpose: what the move is for, confirmed
 * by the engine (confirm()); best (when the move wasn't the engine's choice): {move, purpose}; punish: punish(), when
 * it explains the loss of an inaccuracy or worse, else null; engine: the worker's review as it came; ms: the worker's
 * time for its search.
 */
export async function reviewMove(game, ply, ask, { openings = [], depth = DEPTH } = {}) {
  const moves = ICCS(game).slice(0, ply + 1), before = moves.slice(0, ply), a = await ask({ type: "review", moves, ply, depth });
  if (!a || a.error || !a.review) throw new Error((a && a.error) || "no review");
  const e = a.review, v = verdict(e), m = game.moves[ply], side = pieceAt(game.positions[ply], m.from.x, m.from.y).side;
  // the engine's choice, proved legal here before anything is said about it
  const b = e.best !== e.move && fromIccs(e.best), pre = { positions: game.positions.slice(0, ply + 1), moves: game.moves.slice(0, ply) };
  const ok = b && legal(pre, b.from.x, b.from.y, b.x, b.y);
  const [mine, theirs] = await Promise.all([confirm(purpose(game, ply, openings), ask, before, moves),
    ok ? confirm(purposeOf(pre, b, openings), ask, before, [...before, e.best]) : null]);
  const pu = ["inaccuracy", "mistake", "blunder"].includes(v.verdict) ? punish(game, ply, e, v) : null;
  return { ply, side, move: m, ...v, depth: e.depth, purpose: mine, best: ok ? { move: b, purpose: theirs } : null,
    punish: pu && pu.explains ? pu : null, engine: e, ms: e.ms };
}

/**
 * Every move `side` played in `game`, reviewed: [review], in order. cache: a Map from a move list (ICCS, joined, with
 * the depth) to the review of its last move, or the promise of it, so moves reviewed while the game went on (or being
 * reviewed now) aren't searched again; the new ones are added to it. A review that fails leaves the cache, to be tried
 * again next time.
 */
export async function reviewGame(game, side, ask, { openings = [], depth = DEPTH, cache = new Map() } = {}) {
  const out = [], list = ICCS(game);
  for (let ply = side === "red" ? 0 : 1; ply < game.moves.length; ply += 2) {
    const key = list.slice(0, ply + 1).join(" ") + "@" + depth;
    if (!cache.has(key)) cache.set(key, reviewMove(game, ply, ask, { openings, depth }).catch(e => { cache.delete(key); throw e; }));
    out.push(await cache.get(key));
  }
  return out;
}

/**
 * The game as a strip (Alex, 2026-12-03: the ending's counts were "just a blob of text"): one mark per reviewed move, in
 * order, its verdict told by its shape and fill, never by hue (Alex is red-green colorblind): good a small dot, best a
 * large disc, the only legal move a dash, an inaccuracy a ring, a mistake a ring half filled, a blunder a solid diamond.
 * [{n (the move's number, moveNumber()), ply, verdict, shape, symbol (the list's own: "!", "?!", "?", "??")}].
 */
export const SHAPES = { good: "dot", best: "disc", only: "dash", inaccuracy: "ring", mistake: "half", blunder: "diamond" };
export function strip(reviews) {
  return reviews.map(r => ({ n: moveNumber(r.ply), ply: r.ply, verdict: r.verdict, shape: SHAPES[r.verdict], symbol: SYMBOLS[r.verdict] || "" }));
}
/**
 * The counts beside the strip, each with the shapes it counts: [{kind ("good": best and good together, "inaccuracy",
 * "mistake", "blunder", "only"), n, shapes, plies (the flagged moves', for a mistake or a blunder)}], none at nought.
 */
export function counts(s) {
  return [
    { kind: "good", n: s.best + s.good, shapes: ["disc", "dot"], plies: [] },
    { kind: "inaccuracy", n: s.inaccuracy, shapes: ["ring"], plies: [] },
    { kind: "mistake", n: s.mistake, shapes: ["half"], plies: s.mistakes },
    { kind: "blunder", n: s.blunder, shapes: ["diamond"], plies: s.blunders },
    { kind: "only", n: s.only, shapes: ["dash"], plies: [] },
  ].filter(c => c.n);
}
/** A count in words, as summaryCounts() says it ("3 best or good", "1 mistake"): the same sentences, one at a time. */
export function countWords(c, C) {
  const t = C.t, one = c.n === 1;
  const s = { good: one ? t("1 best or good") : t("{n} best or good"), inaccuracy: one ? t("1 inaccuracy") : t("{n} inaccuracies"),
    mistake: one ? t("1 mistake") : t("{n} mistakes"), blunder: one ? t("1 blunder") : t("{n} blunders"),
    only: one ? t("1 with no choice") : t("{n} with no choice") }[c.kind];
  return one ? s : C.fill(s, { n: c.n });
}

/** The game's verdicts counted: {moves, best, good, inaccuracy, mistake, blunder, only, worst: [ply of each blunder]}. */
export function summary(reviews) {
  const out = { moves: reviews.length, best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0, only: 0, blunders: [], mistakes: [] };
  for (const r of reviews) {
    out[r.verdict]++;
    if (r.verdict === "blunder") out.blunders.push(r.ply);
    if (r.verdict === "mistake") out.mistakes.push(r.ply);
  }
  return out;
}

// --- what it says -----------------------------------------------------------------------------------------------------
// C, from the page: t, fill, en, hans, name(p) (red chariot, 紅俥), where(x, y) (file 9, rank 1), written(pos, m) (the
// move in the traditional notation, 炮二平五).

const num = v => String(v).replace(".5", "½");
const andList = (C, items) => (!C.en ? items.join("、") : items.length < 3 ? items.join(" and ") : `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`);
const the = (C, p) => C.fill(C.t("the {piece} on {pos}"), { piece: C.name(p), pos: C.where(p.x, p.y) });
const join = (C, list) => list.filter(Boolean).join(C.en ? " " : "");
const cap = (C, s) => (C.en && s ? s[0].toUpperCase() + s.slice(1) : s);
/** A move counted as the move record numbers it: the pair of moves it belongs to, from 1. */
export const moveNumber = ply => Math.floor(ply / 2) + 1;

/** One fact as a sentence. */
export function fact(f, C) {
  const t = C.t, fill = C.fill, nm = p => C.name(p);
  switch (f.type) {
    case "escape": return {
      general: fill(t("It moves your general out of check from the {piece}."), { piece: nm(f.checker) }),
      take: fill(t("It takes the {piece} that was giving check."), { piece: nm(f.checker) }),
      block: fill(t("It blocks the check from the {piece}."), { piece: nm(f.checker) }),
      screen: fill(t("It moves the piece the {piece} was checking over out of its line."), { piece: nm(f.checker) }),
    }[f.how];
    case "mate-stop": return fill(t("It stops a checkmate: {piece} could have moved to {pos} and your general would have had no way out."),
      { piece: the(C, f.piece), pos: C.where(f.to.x, f.to.y) });
    case "save": return {
      moves: fill(t("Your {piece} was attacked and could have been taken at a profit; it moves where nothing can take it."), { piece: nm(f.piece) }),
      "moves-guarded": fill(t("Your {piece} was attacked and could have been taken at a profit; it moves where it is guarded."), { piece: nm(f.piece) }),
      takes: fill(t("It takes the {attacker}, which was attacking your {piece}."), { attacker: nm(f.attacker), piece: nm(f.piece) }),
      guards: fill(t("It guards your {piece}, which was attacked."), { piece: nm(f.piece) }),
      safe: fill(t("After it, nothing attacks your {piece}."), { piece: nm(f.piece) }),
    }[f.how];
    case "fork-stop": return fill(t("It takes the {piece}, which was attacking {targets} at once."),
      { piece: nm(f.piece), targets: andList(C, f.targets.map(q => fill(t("your {piece}"), { piece: nm(q) }))) });
    case "takes": return fill(t("It takes the {piece}."), { piece: nm(f.piece) });
    case "wins": return f.free ? t("Nothing can take back, so it is a piece for nothing.")
      : fill(t("Even after the trades on that point, it comes out about {n} ahead."), { n: num(f.net) });
    case "mate": return f.stalemate ? t("Stalemate. The other side has no legal move, and in xiangqi that loses.") : t("Checkmate. The other general has nowhere to go.");
    case "check": return f.discovered ? fill(t("It gives check with the {piece}, by moving out of its way."), { piece: nm(f.by[0]) }) : t("It gives check.");
    case "mate-threat": return fill(t("It threatens checkmate next move, with {piece} to {pos}."), { piece: the(C, f.piece), pos: C.where(f.to.x, f.to.y) });
    case "fork": return fill(t("It attacks {targets} at once."), { targets: andList(C, f.targets.map(q => the(C, q))) });
    case "attack": return f.discovered
      ? fill(f.free ? t("It lets your {piece} attack {target}, which nothing guards.") : f.cheaper ? t("It lets your {piece} attack {target}, a piece worth more.")
        : t("It lets your {piece} attack {target}, and trading on that point would cost the other side."), { piece: nm(f.attacker), target: the(C, f.target) })
      : fill(f.free ? t("It attacks {target}, which nothing guards.") : f.cheaper ? t("It attacks {target} with a piece worth less.")
        : t("It attacks {target}, and trading on that point would cost the other side."), { target: the(C, f.target) });
    case "cannon-line": return fill(f.between ? t("The cannon now stands on the {piece}'s file, with two pieces between them.")
      : t("The cannon now faces the {piece} with nothing between them."), { piece: nm(f.general) });
    case "opening": {
      // the gloss as it reads for the move played (asPlayed): never the book's move when its mirror is on the board
      const o = f.opening, name = C.hans ? o.name : o.trad, gloss = asPlayed(C.en ? o.en : (C.hans && o.en_zh_hans) || (C.yue && o.en_yue) || o.en_zh, f.as);
      return fill(t("It opens with {name} ({reading}). {gloss}"), { name, reading: o.pinyin, gloss });
    }
    case "develops": return fill(t("It brings the {piece} out. From home it could reach {before}; now it reaches {after}."),
      { piece: nm(f.piece), before: pointsN(C, f.before), after: pointsN(C, f.after) });
    case "connects": return t("It connects the two chariots. With nothing between them, each guards the other.");
    case "mobility": return fill(t("The {piece} now reaches {after} instead of {before}."), { piece: nm(f.piece), before: pointsN(C, f.before), after: pointsN(C, f.after) });
    case "crosses": return f.piece.kind === "soldier" ? t("It crosses the river, so the soldier can step sideways from now on.") : t("It crosses the river.");
    case "open-file": return t("It puts the chariot on a file with nothing ahead of it.");
    case "elephants": return t("The two elephants now guard each other.");
    case "advisors": return t("The two advisors now guard each other.");
    case "blocks": return f.why === "leg" ? fill(t("It stands on the {piece}'s leg, so that horse can't jump past it."), { piece: nm(f.piece) })
      : f.why === "eye" ? fill(t("It stands on the {piece}'s eye, so that elephant can't move past it."), { piece: nm(f.piece) })
      : fill(t("It stands in the {piece}'s line to your {target}."), { piece: nm(f.piece), target: nm(f.target) });
    default: return "";
  }
}
const pointsN = (C, n) => (n === 1 ? C.t("one point") : C.fill(C.t("{n} points"), { n }));

/** The kind, as the lead of a hint's "why". */
export function kindLead(kind, C) {
  const t = C.t;
  return { mate: t("Checkmate."), defence: t("A defensive move."), capture: t("A capture."), opening: t("A named opening."),
    attack: t("An attacking move."), development: t("A developing move."), position: t("A positional move.") }[kind] || "";
}

/**
 * A hint's "why", or a move's purpose: the kind and up to `n` of its facts, "" when nothing true is worth saying.
 * lead: false leaves the kind out (for the computer's alternative, after a sentence that names it).
 */
export function why(p, C, n = 3, lead = true) {
  if (!p || !p.kind) return "";
  const facts = told(p.facts).filter(f => f.type !== "mate").slice(0, n).map(f => fact(f, C)).filter(Boolean);
  return join(C, [lead || p.kind === "mate" ? kindLead(p.kind, C) : "", ...facts]);
}

/** The verdict word, with its symbol: "An inaccuracy (?!)." */
export function verdictWord(v, C) {
  const t = C.t;
  return { best: t("The best move (!)."), good: t("A good move."), inaccuracy: t("An inaccuracy (?!)."), mistake: t("A mistake (?)."),
    blunder: t("A blunder (??)."), only: t("The only legal move.") }[v] || "";
}

/** What the engine's line after a weaker move does: "After 砲八進四 俥九平八, your chariot on file 9, rank 1 is lost." */
export function punishLine(r, game, C) {
  const pu = r.punish;
  if (!pu) return "";
  const line = written(C, game, r.ply, pu.moves.slice(0, pu.mate ? pu.moves.length : Math.max(2, pu.piece.at + 1)));
  if (pu.mate) return C.fill(C.t("After {line}, it is checkmate."), { line });
  const shown = Math.max(2, pu.piece.at + 1), got = pu.gained.filter(q => q.at < shown).map(q => C.fill(C.t("the {piece}"), { piece: C.name(q.piece) }));
  const o = { line, piece: C.name(pu.piece.piece), pos: C.where(pu.piece.piece.x, pu.piece.piece.y), pieces: andList(C, got) };
  return C.fill(got.length ? C.t("After {line}, you have given your {piece} on {pos} for {pieces}.") : C.t("After {line}, your {piece} on {pos} is lost."), o);
}

// moves after the one at ply, in the traditional notation
function written(C, game, ply, ms) {
  let g = { positions: game.positions.slice(0, ply + 2), moves: game.moves.slice(0, ply + 1) };
  const out = [];
  for (const q of ms) {
    out.push(C.written(g.positions[g.positions.length - 1], q));
    g = move(g, q.from.x, q.from.y, q.x, q.y);
  }
  return out.join(" ");
}

/** The engine's account of a weaker move: "The computer, looking 5 moves ahead, prefers 炮八平五. By its count, yours gives up about 4 points." */
export function better(r, game, C) {
  if (!r.best) return "";
  const pre = game.positions[r.ply], name = C.written(pre, r.best.move);
  const prefers = C.fill(C.t("Looking {n} moves ahead, the computer would rather play {move}."), { n: r.depth, move: name });
  const cost = r.decided === "missed-win" ? C.t("It sees a forced checkmate there that your move lets go.")
    : r.decided === "into-loss" ? C.t("By its search, your move lets the other side force checkmate.")
    : r.points >= 0.5 ? C.fill(r.points === 1 ? C.t("By its count, yours gives up about one point.") : C.t("By its count, yours gives up about {n} points."), { n: num(r.points) })
    : "";
  const reason = why(r.best.purpose, C, 2, false);
  return join(C, [prefers, reason, cost, punishLine(r, game, C)]);
}

/**
 * The comment after a move, from reviewMove()'s review of it in `game` (any game whose first moves are the reviewed
 * ones): the verdict, what the move did, and for a weaker one the computer's preference and why.
 */
export function comment(r, game, C) {
  const head = verdictWord(r.verdict, C);
  if (r.verdict === "best") return join(C, [head, C.fill(C.t("Looking {n} moves ahead, the computer would have played it too."), { n: r.depth }), why(r.purpose, C, 2)]);
  if (r.verdict === "good" && r.decided === "won") return join(C, [head, C.t("It keeps a forced win the computer can see."), why(r.purpose, C, 2)]);
  if (r.verdict === "good" && r.decided === "lost") return join(C, [head, C.t("The computer sees no way to avoid checkmate here, whatever is played.")]);
  if (r.verdict === "good") return join(C, [head, C.fill(C.t("Looking {n} moves ahead, the computer rates it close to its own choice."), { n: r.depth }), why(r.purpose, C, 2)]);
  if (r.verdict === "only") return head;
  return join(C, [head, why(r.purpose, C, 1), better(r, game, C)]);
}

/** The counts alone, where they show (the ending's card and the review's head, which a line more would grow): "12 moves: 7 best or good, 3 inaccuracies, 1 mistake, 1 blunder (move 14)." */
export function summaryCounts(s, C) {
  const t = C.t, fill = C.fill, parts = [];
  const at = list => (list.length ? (C.en ? " " : "") + fill(list.length === 1 ? t("(move {list})") : t("(moves {list})"), { list: list.map(moveNumber).join(C.en ? ", " : "、") }) : "");
  parts.push(fill(s.best + s.good === 1 ? t("1 best or good") : t("{n} best or good"), { n: s.best + s.good }));
  if (s.inaccuracy) parts.push(fill(s.inaccuracy === 1 ? t("1 inaccuracy") : t("{n} inaccuracies"), { n: s.inaccuracy }));
  if (s.mistake) parts.push(fill(s.mistake === 1 ? t("1 mistake") : t("{n} mistakes"), { n: s.mistake }) + at(s.mistakes));
  if (s.blunder) parts.push(fill(s.blunder === 1 ? t("1 blunder") : t("{n} blunders"), { n: s.blunder }) + at(s.blunders));
  if (s.only) parts.push(fill(s.only === 1 ? t("1 with no choice") : t("{n} with no choice"), { n: s.only }));
  const head = fill(s.moves === 1 ? t("1 move:") : t("{n} moves:"), { n: s.moves });
  return head + (C.en ? " " : "") + parts.join(C.en ? ", " : "，") + (C.en ? "." : "。");
}

/**
 * The reader's game in a sentence, for the live region: "Of your 7 moves, 3 were good or better; the
 * rest were 2 inaccuracies, a mistake (move 5), and a blunder (move 4)." "All 12 of your moves were good or better."
 * (good or better: best or good)
 */
export function summaryLine(s, C) {
  const t = C.t, fill = C.fill, good = s.best + s.good;
  if (s.moves === 1) {
    return good ? t("Your one move was good or better.") : s.inaccuracy ? t("Your one move was an inaccuracy.")
      : s.mistake ? t("Your one move was a mistake.") : s.blunder ? t("Your one move was a blunder.") : t("Your one move was the only legal one.");
  }
  if (good === s.moves) return fill(t("All {n} of your moves were good or better."), { n: s.moves });
  const at = list => (list.length ? (C.en ? " " : "") + fill(list.length === 1 ? t("(move {list})") : t("(moves {list})"), { list: list.map(moveNumber).join(C.en ? ", " : "、") }) : "");
  const rest = [];
  if (s.inaccuracy) rest.push(s.inaccuracy === 1 ? t("an inaccuracy") : fill(t("{n} inaccuracies"), { n: s.inaccuracy }));
  if (s.mistake) rest.push((s.mistake === 1 ? t("a mistake") : fill(t("{n} mistakes"), { n: s.mistake })) + at(s.mistakes));
  if (s.blunder) rest.push((s.blunder === 1 ? t("a blunder") : fill(t("{n} blunders"), { n: s.blunder })) + at(s.blunders));
  if (s.only) rest.push(s.only === 1 ? t("a forced move") : fill(t("{n} forced moves"), { n: s.only }));
  const list = andList(C, rest);
  if (!good) return fill(t("Your {n} moves were {list}."), { n: s.moves, list });
  return fill(good === 1 ? t("Of your {n} moves, 1 was good or better") : t("Of your {n} moves, {g} were good or better"), { n: s.moves, g: good }) +
    fill(s.moves - good === 1 ? t("; the other was {list}.") : t("; the rest were {list}."), { list });
}
