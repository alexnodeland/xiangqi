// The advisor's eyes on the play page (play.js): what a position shows a learner, every claim read off the rules in
// moves.js (horse legs, elephant eyes, cannon screens, the face-off, moves that would leave a general in check). Pure,
// no page, so tests/advise.test.mjs holds each claim to real positions. Material claims (a piece that can be taken
// for nothing, a capture that wins) are also checked by the engine before the page says them (play-worker.js
// "confirm"); where the two disagree, the advisor says nothing.
import { allMoves, analyse, inCheck, other, ownHalf, pieceAt, play } from "./moves.js?v=5b13de99b0";

// the guide's rough values ("Count before you trade"): a soldier is worth more once it has crossed the river
export const WORTH = { soldier: 1, advisor: 2, elephant: 2, horse: 4, cannon: 4.5, chariot: 9, general: 100 };
export const worth = p => (p.kind === "soldier" && !ownHalf(p.side, p.y) ? 2 : WORTH[p.kind]);

// whether a piece's move shape could reach (x, y) at all: a cheap test before asking the rules
function reaches(p, x, y) {
  const dx = Math.abs(p.x - x), dy = Math.abs(p.y - y);
  switch (p.kind) {
    case "chariot": case "cannon": return (dx === 0) !== (dy === 0);
    case "horse": return (dx === 1 && dy === 2) || (dx === 2 && dy === 1);
    case "elephant": return dx === 2 && dy === 2;
    case "advisor": return dx === 1 && dy === 1;
    default: return dx + dy === 1;  // general and soldier
  }
}

/** Every legal capture `side` has on (x, y), the cheapest capturer first: [{from, x, y, capture}]. */
export function capturesOn(pos, x, y, side) {
  const out = [];
  for (const p of pos) {
    if (p.side !== side || !reaches(p, x, y)) continue;
    const m = analyse(pos, p.x, p.y).moves.find(q => q.x === x && q.y === y && q.capture);
    if (m) out.push({ from: p, x, y, capture: m.capture });
  }
  return out.sort((a, b) => worth(a.from) - worth(b.from));
}

/**
 * What `by` comes out with, in points, if it starts trading on (x, y): it takes with its cheapest piece, the other side
 * takes back with its cheapest while that pays, and so on, each step by the rules of the position it leaves (a capture
 * can open or close a cannon's screen or a horse's leg). 0 when starting doesn't pay.
 */
export function exchange(pos, x, y, by) {
  const t = pieceAt(pos, x, y);
  if (!t || t.side === by || t.kind === "general") return 0;
  const caps = capturesOn(pos, x, y, by);
  if (!caps.length) return 0;
  return Math.max(0, worth(t) - exchange(play(pos, caps[0].from, x, y), x, y, other(by)));
}

/**
 * The pieces of `side` that the other side can take at a profit now: [{piece, attackers, defenders, loss}], the
 * biggest loss first. attackers: the other side's pieces that can take it; defenders: `side`'s pieces that could
 * take back after the cheapest attacker takes; loss: what the exchange costs `side`, in points.
 */
export function inDanger(pos, side) {
  const opp = other(side), out = [];
  for (const p of pos) {
    if (p.side !== side || p.kind === "general") continue;
    const loss = exchange(pos, p.x, p.y, opp);
    if (loss <= 0) continue;
    const attackers = capturesOn(pos, p.x, p.y, opp).map(c => c.from);
    const after = play(pos, attackers[0], p.x, p.y);
    out.push({ piece: p, attackers, defenders: capturesOn(after, p.x, p.y, side).map(c => c.from), loss });
  }
  return out.sort((a, b) => b.loss - a.loss || worth(b.piece) - worth(a.piece));
}

/**
 * The captures `side` can make that win material: [{move, target, gain, recapturers}], the biggest gain first. gain:
 * the target's worth less what taking it costs if the other side trades back on that point; recapturers: the other
 * side's pieces that could take back at once.
 */
export function winningCaptures(pos, side) {
  const opp = other(side), out = [];
  for (const m of allMoves(pos, side)) {
    if (!m.capture || m.capture.kind === "general") continue;
    const after = play(pos, m.from, m.x, m.y);
    const gain = worth(m.capture) - exchange(after, m.x, m.y, opp);
    if (gain > 0) out.push({ move: { from: { x: m.from.x, y: m.from.y }, x: m.x, y: m.y }, piece: m.from, target: m.capture, gain,
      recapturers: capturesOn(after, m.x, m.y, opp).map(c => c.from) });
  }
  return out.sort((a, b) => b.gain - a.gain || worth(a.piece) - worth(b.piece));
}

const general = (pos, side) => pos.find(p => p.side === side && p.kind === "general");

/** The other side's pieces giving `side` check now. */
export function checkers(pos, side) {
  const g = general(pos, side);
  return g ? capturesOn(pos, g.x, g.y, other(side)).map(c => c.from) : [];
}

/** A move of the other side's that would checkmate `side` if `side` let it: {from, x, y} or null. */
export function mateThreat(pos, side) {
  const opp = other(side);
  for (const m of allMoves(pos, opp)) {
    const after = play(pos, m.from, m.x, m.y);
    if (inCheck(after, side) && allMoves(after, side).length === 0) return { from: { x: m.from.x, y: m.from.y }, x: m.x, y: m.y, piece: m.from };
  }
  return null;
}

/**
 * A fork by the piece on (x, y): it attacks two or more of the other side's pieces at once, and taking at least two of
 * them would pay (or one is the general, in check). {piece, targets, nets} or null; nets[i]: what taking targets[i]
 * gains, in points, once the other side has traded back on that point (null for the general).
 */
export function fork(pos, x, y) {
  const p = pieceAt(pos, x, y);
  if (!p) return null;
  const targets = [], nets = [];
  for (const m of analyse(pos, x, y).moves) {
    const t = m.capture;
    if (!t) continue;
    const net = t.kind === "general" ? null : worth(t) - exchange(play(pos, p, t.x, t.y), t.x, t.y, t.side);
    if (net === null || net > 0) { targets.push(t); nets.push(net); }
  }
  return targets.length >= 2 ? { piece: p, targets, nets } : null;
}

/**
 * How `side` can answer check, by the rules: {general} (a move of the general), {take} (another piece takes the one
 * checker), {block} (a piece steps onto a checking line or a checking horse's leg), {screen} (a piece of its own that
 * was a checking cannon's screen steps off the line). Each true only when some legal move does it.
 */
export function answers(pos, side) {
  const g = general(pos, side), chk = checkers(pos, side), out = { general: false, take: false, block: false, screen: false };
  if (!g || !chk.length) return out;
  const on = (c, x, y) => {  // (x, y) strictly between the checker and the general, or on a checking horse's leg
    if (c.kind === "horse") return Math.abs(g.x - c.x) === 2 ? x === c.x + Math.sign(g.x - c.x) && y === c.y : y === c.y + Math.sign(g.y - c.y) && x === c.x;
    if (c.x === g.x) return x === g.x && y > Math.min(c.y, g.y) && y < Math.max(c.y, g.y);
    if (c.y === g.y) return y === g.y && x > Math.min(c.x, g.x) && x < Math.max(c.x, g.x);
    return false;
  };
  for (const m of allMoves(pos, side)) {
    if (m.from.kind === "general") { out.general = true; continue; }
    if (chk.length === 1 && m.x === chk[0].x && m.y === chk[0].y) out.take = true;
    else if (chk.some(c => on(c, m.x, m.y))) out.block = true;
    else if (chk.some(c => c.kind === "cannon" && on(c, m.from.x, m.from.y))) out.screen = true;
  }
  return out;
}

/**
 * What a move does, read off the position before and after it: everything here is true of the move.
 * {captures, check, escapes, rescues, saves, attacks, blocks, openFile, crosses}
 * saves: the side's other pieces that were in danger and aren't after it, each with how: "takes" (the move took one
 * of its attackers), "safe" (nothing attacks it now: a line blocked, a screen moved), or "guards" (the moved piece could
 * take back on its point, and couldn't before). rescues: the moved piece was in danger and nothing attacks it where it
 * lands. Which pieces count as in danger is the exchange count's (inDanger); what is said of each is a rule fact.
 */
export function effects(pos, m) {
  const p = pieceAt(pos, m.from.x, m.from.y), side = p.side, opp = other(side);
  const after = play(pos, p, m.x, m.y), moved = pieceAt(after, m.x, m.y);
  const before = new Set(inDanger(pos, side).map(d => `${d.piece.x},${d.piece.y}`));
  const still = new Set(inDanger(after, side).map(d => `${d.piece.x},${d.piece.y}`));
  const could = analyse(pos, p.x, p.y).moves.filter(mm => mm.capture).map(mm => mm.capture);
  const out = {
    captures: pieceAt(pos, m.x, m.y),
    check: inCheck(after, opp),
    escapes: inCheck(pos, side),
    // the moved piece was in danger, and nothing can take it where it lands
    rescues: before.has(`${p.x},${p.y}`) && !capturesOn(after, m.x, m.y, opp).length,
    saves: [],
    // the other side's pieces it can take next, which it couldn't before (not the general: that's check)
    attacks: analyse(after, m.x, m.y).moves.filter(mm => mm.capture && mm.capture.kind !== "general" && !could.includes(mm.capture))
      .map(mm => mm.capture),
    blocks: [],
    openFile: false,
    crosses: ownHalf(side, p.y) && !ownHalf(side, m.y),
  };
  // the side's other pieces that were in danger, and what the move did about it, by the rules alone: took one of its
  // attackers, left nothing attacking it, or guards it now (the moved piece could take back on its point)
  const guards = (where, at, x, y) => {
    const first = capturesOn(where, x, y, opp)[0];
    return !!first && capturesOn(play(where, first.from, x, y), x, y, side).some(c => c.from.x === at.x && c.from.y === at.y);
  };
  for (const q of pos) {
    if (q.side !== side || q === p || !before.has(`${q.x},${q.y}`) || still.has(`${q.x},${q.y}`)) continue;
    const was = capturesOn(pos, q.x, q.y, opp).map(c => c.from);
    const how = out.captures && was.includes(out.captures) ? "takes"
      : !capturesOn(after, q.x, q.y, opp).length ? "safe"
      : guards(after, m, q.x, q.y) && !guards(pos, p, q.x, q.y) ? "guards"
      : null;
    if (how) out.saves.push({ piece: q, how });
  }
  // the other side's pieces it now stands in the way of: a horse's leg, an elephant's eye, or a line to one of ours
  for (const q of after) {
    if (q.side !== opp) continue;
    const was = analyse(pos, q.x, q.y), now = analyse(after, q.x, q.y);
    if (q.kind === "horse" && now.inWay.some(w => w.why === "leg" && w.x === m.x && w.y === m.y) &&
        was.moves.length > now.moves.length) out.blocks.push({ why: "leg", piece: q });
    else if (q.kind === "elephant" && now.inWay.some(w => w.why === "eye" && w.x === m.x && w.y === m.y) &&
        was.moves.length > now.moves.length) out.blocks.push({ why: "eye", piece: q });
    else if (q.kind === "chariot" || q.kind === "cannon") {
      // a capture it had and has lost because the moved piece now stands on the line between
      const between = t => (t.x === q.x && m.x === q.x && (m.y - q.y) * (m.y - t.y) < 0) || (t.y === q.y && m.y === q.y && (m.x - q.x) * (m.x - t.x) < 0);
      const lost = was.moves.filter(w => w.capture && w.capture.side === side && w.capture !== p && between(w.capture) &&
        !now.moves.some(n => n.capture && n.capture.x === w.capture.x && n.capture.y === w.capture.y));
      if (lost.length) out.blocks.push({ why: "line", piece: q, from: lost.map(w => w.capture) });
    }
  }
  if (moved.kind === "chariot") {  // nothing ahead of it on its file, toward the other side
    const ahead = side === "red" ? -1 : 1;
    out.openFile = m.x !== m.from.x && !after.some(q => q.x === m.x && (q.y - m.y) * ahead > 0);
  }
  return out;
}

// --- ideas a learner meets on the board, told once each (play.js) -------------------------------------------------------

/**
 * The ideas a chosen piece's moves show now, from analyse(): leg, eye, river, palace, face, screen (a cannon that can
 * take by jumping), sideways (a soldier across the river).
 */
export function ideasOfChoice(pos, x, y) {
  const a = analyse(pos, x, y), p = a.piece, why = new Set(a.blocked.map(b => b.why)), out = [];
  if (p.kind === "horse" && why.has("leg")) out.push("leg");
  if (p.kind === "elephant" && why.has("eye")) out.push("eye");
  if (p.kind === "elephant" && why.has("river")) out.push("river");
  if ((p.kind === "general" || p.kind === "advisor") && why.has("palace")) out.push("palace");
  if (why.has("face")) out.push("face");
  if (p.kind === "cannon" && a.moves.some(m => m.capture)) out.push("screen");
  if (p.kind === "soldier" && !ownHalf(p.side, p.y) && a.moves.some(m => m.y === p.y)) out.push("sideways");
  return out;
}

/**
 * A cannon of `side` on the other general's file with nothing at all between them (an empty-headed cannon): any piece
 * that steps between becomes its screen and gives check. {cannon, general} or null.
 */
export function emptyCannon(pos, side) {
  const g = general(pos, other(side));
  if (!g) return null;
  for (const c of pos) {
    if (c.side !== side || c.kind !== "cannon" || c.x !== g.x) continue;
    const [lo, hi] = c.y < g.y ? [c.y, g.y] : [g.y, c.y];
    if (!pos.some(q => q.x === g.x && q.y > lo && q.y < hi)) return { cannon: c, general: g };
  }
  return null;
}

/**
 * Checkmate given by a cannon over its own horse (the horse-and-cannon mate): `side` is mated, one checker is a cannon,
 * and the one piece between it and the general is the cannon's own horse. {cannon, horse} or null.
 */
export function horseCannonMate(pos, side) {
  if (!inCheck(pos, side) || allMoves(pos, side).length) return null;
  const g = general(pos, side);
  for (const c of checkers(pos, side)) {
    if (c.kind !== "cannon") continue;
    const between = pos.filter(q => (c.x === g.x && q.x === g.x && q.y > Math.min(c.y, g.y) && q.y < Math.max(c.y, g.y)) ||
      (c.y === g.y && q.y === g.y && q.x > Math.min(c.x, g.x) && q.x < Math.max(c.x, g.x)));
    if (between.length === 1 && between[0].kind === "horse" && between[0].side === c.side) return { cannon: c, horse: between[0] };
  }
  return null;
}

/**
 * Where an idea shows on the board now, for the advisor to mark while it explains it, in the guide's marks:
 * {rings, squares, targets, arrows, crosses}. squares: pieces in the way (on a horse's leg or an elephant's eye, a
 * cannon's screen); rings: other pieces it names (the generals, a cannon); targets: pieces that can be taken; arrows:
 * paths, {from, x, y} (the jump a leg stops, a cannon's line); crosses: points the rule forbids. For the piece on
 * (x, y): a chosen piece's idea, or the cannon of a pattern on the board.
 */
export function ideaMarks(pos, id, x, y) {
  const out = { rings: [], squares: [], targets: [], arrows: [], crosses: [] }, p = pieceAt(pos, x, y);
  if (!p) return out;
  const pt = q => ({ x: q.x, y: q.y }), once = list => q => { if (!list.some(r => r.x === q.x && r.y === q.y)) list.push(pt(q)); };
  const ring = once(out.rings), square = once(out.squares);
  const path = (to, cross) => { out.arrows.push({ from: pt(p), x: to.x, y: to.y }); if (cross) out.crosses.push(pt(to)); };
  const a = () => analyse(pos, x, y);
  switch (id) {
    case "leg": case "eye":  // the piece in the way, and each move it stops
      for (const b of a().blocked.filter(b => b.why === id)) { square(b.by); path(b, true); }
      break;
    case "river": case "palace":  // each move the rule forbids
      for (const b of a().blocked.filter(b => b.why === id)) path(b, true);
      break;
    case "face": {  // the two generals
      for (const g of pos.filter(q => q.kind === "general")) ring(g);
      break;
    }
    case "screen":  // each capture, over its screen: the one piece between
      for (const m of a().moves.filter(m => m.capture)) {
        const between = pos.filter(q => (q.x === p.x && q.x === m.x && (q.y - p.y) * (q.y - m.y) < 0) ||
          (q.y === p.y && q.y === m.y && (q.x - p.x) * (q.x - m.x) < 0));
        if (between.length === 1) square(between[0]);
        out.targets.push(pt(m.capture));
        path(m, false);
      }
      break;
    case "sideways":
      for (const m of a().moves.filter(m => m.y === p.y)) path(m, false);
      break;
    case "empty": {  // the cannon and the general it faces with nothing between
      const g = general(pos, other(p.side));
      if (g) { ring(p); path(g, false); }
      break;
    }
    case "ma-hou-pao": {  // the cannon's check over its own horse
      const g = general(pos, other(p.side));
      if (!g) break;
      const h = pos.find(q => q.kind === "horse" && q.side === p.side && ((q.x === p.x && q.x === g.x && (q.y - p.y) * (q.y - g.y) < 0) ||
        (q.y === p.y && q.y === g.y && (q.x - p.x) * (q.x - g.x) < 0)));
      if (h) square(h);
      out.targets.push(pt(g));
      path(g, false);
      break;
    }
    default:  // perpetual check, stalemate: the general it's about
      ring(p);
  }
  return out;
}
