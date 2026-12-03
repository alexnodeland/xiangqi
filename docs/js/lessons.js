// The Learn page's illustrated lessons, as data and pure functions (no DOM: lessons-ui.js draws them, and
// tests/lessons.test.mjs holds them):
// - EXAMPLES and example(): the moves that "Reading a move" explains, each played from the opening through moves.js,
//   so every one is legal; between them they cover every rule of the record: 平 with a file after it, 進 and 退 with
//   points after them, black's own count, and a piece that names the file it lands on.
// - marks(): what each part of a move's record (moves.js notationParts) points at on the board: the piece on its
//   point, the file it stands on counted from the mover's right, the three ways it can go with its own lit, and the
//   number, a file counted the same way or the points along the way, counted one by one.
// - readFen(), legalPosition() and tipBoard(): the strategy board's positions (data/lessons.json), each a legal position
//   with its marks resolved to points and checked against the rules as they are drawn, and opening(): an opening's
//   moves stepped through from the start.
import { analyse, current, facing, fromIccs, inCheck, inPalace, move, newGame, notationParts, other, outcome, pieceAt, play } from "./moves.js?v=6cd081f23e";
import { readings, wordsFor } from "./play-state.js?v=4bec41108f";

/**
 * The examples: the moves before each (ICCS, from the opening) and the move itself. Their order is the page's.
 * - across: 炮二平五, the most common first move; after 平 the number is a file.
 * - steps: 兵七進一 (仙人指路, one of the four openings); after 進 a piece that moves straight counts points.
 * - black: 馬八進七 after 炮二平五, black's usual reply; black counts from its own right, and a horse names a file.
 * - back: 俥二退二, from the central cannon against the screen horses (中炮過河車 對 屏風馬); after 退 the
 *   chariot counts its points back.
 */
export const EXAMPLES = [
  { id: "across", before: [], move: "h2e2" },
  { id: "steps", before: [], move: "c3c4" },
  { id: "black", before: ["h2e2"], move: "h9g7" },
  { id: "back", before: ["h2e2", "h9g7", "h0g2", "i9h9", "i0h0", "g6g5", "h0h6", "b9c7"], move: "h6h4" },
];

/** A game from the opening through ICCS moves; an illegal one throws (moves.js move()). */
export function line(list) {
  let g = newGame();
  for (const s of list) { const m = fromIccs(s); g = move(g, m.from.x, m.from.y, m.x, m.y); }
  return g;
}

/**
 * Example i, ready to draw: {id, pos (before the move), m, np (notationParts), chars ([{ch, py, jp, role}]: each
 * character with its readings), text (the record), marks}. data: data/set.json; hans: the Simplified page.
 */
export function example(i, data, hans = false) {
  const e = EXAMPLES[i], g = line(e.before), m0 = fromIccs(e.move);
  const after = move(g, m0.from.x, m0.from.y, m0.x, m0.y), m = after.moves[after.moves.length - 1], pos = current(g);
  const r = record(pos, m, data, hans);
  return { id: e.id, pos, m, ...r, marks: marks(pos, m, r.np) };
}

// a file numbered from the mover's own right, and back: red's right is x = 8, black's x = 0
export const fileX = (side, n) => (side === "red" ? 9 - n : n - 1);
const fileOf = (side, x) => (side === "red" ? 9 - x : x + 1);

/** The points a move passes over, after its start and up to its end: a straight move's; a diagonal mover's is its end. */
export function path(pos, m) {
  const p = pieceAt(pos, m.from.x, m.from.y), dx = Math.sign(m.x - m.from.x), dy = Math.sign(m.y - m.from.y);
  if (["horse", "elephant", "advisor"].includes(p.kind)) return [{ x: m.x, y: m.y }];
  const out = [];
  for (let x = m.from.x + dx, y = m.from.y + dy; ; x += dx, y += dy) { out.push({ x, y }); if (x === m.x && y === m.y) break; }
  return out;
}

/** The line an arrow draws for a move: start, the horse's leg where it has one, end. */
export function track(pos, m) {
  const p = pieceAt(pos, m.from.x, m.from.y);
  if (p.kind !== "horse") return [m.from, { x: m.x, y: m.y }];
  const dx = m.x - m.from.x, dy = m.y - m.from.y;
  const leg = Math.abs(dy) === 2 ? { x: m.from.x, y: m.from.y + Math.sign(dy) } : { x: m.from.x + Math.sign(dx), y: m.from.y };
  return [m.from, leg, { x: m.x, y: m.y }];
}

// a file counted from the mover's right, one mark a file: {k: "count", side, x, n (1 at the mover's right), last}
const count = (side, upTo) => Array.from({ length: upTo }, (_, i) => ({ k: "count", side, x: fileX(side, i + 1), n: i + 1, last: i + 1 === upTo }));

/**
 * What each part of the record points at, by role (only the roles the record has):
 * - piece: {k: "piece", x, y}, the piece on its point;
 * - which (前 中 後, or a soldier's count): {k: "piece"} for each of its kind on the file, the mover's marked `me`;
 * - from: {k: "file", x}, the file it stands on, and its count from the mover's right;
 * - act: {k: "ways", x, y, side, act}, the three ways it can go (進 forward, 退 back, 平 across) with its own lit, and
 *   {k: "arrow"}, the move's own arrow;
 * - to: a file, {k: "file", x} and its count, and {k: "end", x, y}; or points, {k: "step", x, y, n, last} along the way.
 */
export function marks(pos, m, np) {
  const p = pieceAt(pos, m.from.x, m.from.y), side = p.side, out = {};
  for (const q of np.parts) {
    if (q.role === "piece") out.piece = [{ k: "piece", x: p.x, y: p.y }];
    else if (q.role === "which") out.which = pos.filter(o => o.side === side && o.kind === p.kind && o.x === p.x).map(o => ({ k: "piece", x: o.x, y: o.y, me: o === p }));
    else if (q.role === "from") out.from = [{ k: "file", x: p.x }, ...count(side, q.n)];
    else if (q.role === "act") out.act = [{ k: "ways", x: p.x, y: p.y, side, act: q.act }, { k: "arrow" }];
    else if (q.means === "file") out.to = [{ k: "file", x: m.x }, ...count(side, q.n), { k: "end", x: m.x, y: m.y }];
    else out.to = path(pos, m).map((s, i, all) => ({ k: "step", x: s.x, y: s.y, n: i + 1, last: i === all.length - 1 }));
  }
  return out;
}

/** A file as the mover counts it, for a point: the same numbering marks() counts with. */
export const counted = (side, x) => fileOf(side, x);

// --- the strategy board ---------------------------------------------------------------------------------------------
const KIND_OF = { k: "general", a: "advisor", b: "elephant", n: "horse", r: "chariot", c: "cannon", p: "soldier" };
const MOST = { general: 1, advisor: 2, elephant: 2, horse: 2, chariot: 2, cannon: 2, soldier: 5 };

/** A position in FEN (black's back rank first, as moves.js fen() writes it) and its side to move: {pos, side}. */
export function readFen(f) {
  const [rows, s] = f.trim().split(/\s+/), pos = [];
  const ranks = rows.split("/");
  if (ranks.length !== 10) throw new Error(`a FEN has ten ranks: ${f}`);
  ranks.forEach((row, y) => {
    let x = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { x += +ch; continue; }
      const kind = KIND_OF[ch.toLowerCase()];
      if (!kind) throw new Error(`no piece ${ch} in ${f}`);
      pos.push({ side: ch === ch.toUpperCase() ? "red" : "black", kind, x, y });
      x++;
    }
    if (x !== 9) throw new Error(`rank ${y} of ${f} has ${x} points`);
  });
  return { pos, side: s === "b" ? "black" : "red" };
}

/** A point in ICCS coordinates (e2, as moves.js iccs() writes a move's ends): {x, y}. */
export const point = s => { const m = fromIccs(s + s); if (!m) throw new Error(`no point ${s}`); return m.from; };

/**
 * Why a position can't come about in a game, or null: a side without exactly one general, too many of a kind, a piece
 * where its moves can never take it (a general or advisor out of its palace, an advisor off the palace's diagonals, an
 * elephant off its seven points, a soldier behind where it starts or off its file before the river), two pieces on a
 * point, the generals facing, or the side that has just moved in check.
 */
export function illegal(pos, side) {
  for (const s of ["red", "black"]) {
    for (const [kind, n] of Object.entries(MOST)) {
      const k = pos.filter(p => p.side === s && p.kind === kind).length;
      if (kind === "general" ? k !== 1 : k > n) return `${s} has ${k} ${kind}s`;
    }
  }
  const seen = new Set();
  for (const p of pos) {
    const at = `${p.x},${p.y}`, up = y => (p.side === "red" ? 9 - y : y);  // ranks from its own side
    if (seen.has(at)) return `two pieces on ${at}`;
    seen.add(at);
    if (p.kind === "general" && !inPalace(p.side, p.x, p.y)) return `the ${p.side} general off its palace`;
    if (p.kind === "advisor" && !(inPalace(p.side, p.x, p.y) && (p.x + up(p.y)) % 2 === 1)) return `a ${p.side} advisor off its points`;
    if (p.kind === "elephant" && !(up(p.y) <= 4 && up(p.y) % 2 === 0 && p.x % 4 === (up(p.y) % 4 ? 0 : 2))) return `a ${p.side} elephant off its points`;
    if (p.kind === "soldier" && (up(p.y) < 3 || (up(p.y) <= 4 && p.x % 2))) return `a ${p.side} soldier where it can't be`;
  }
  if (facing(pos)) return "the generals face each other";
  if (inCheck(pos, other(side))) return `${other(side)}, which has just moved, is in check`;
  return null;
}

/** The game's verdict on a position with `side` to move (moves.js outcome()), as if it had just come about. */
export const verdict = (pos, side) => outcome({ positions: side === "black" ? [pos, pos] : [pos], moves: side === "black" ? [null] : [] });

// a piece's rough worth, in soldiers (a soldier across the river counts double)
export const VALUE = { chariot: "9", cannon: "4½", horse: "4", advisor: "2", elephant: "2", soldier: "1" };
const across = p => (p.side === "red" ? p.y <= 4 : p.y >= 5);

/**
 * A tip ready to draw: {id, pos (the position shown), side, arrows: [{kind: "move" | "cover" | "jump", from, to, n}],
 * points: [{k: "ring" | "cross" | "square" | "target", x, y}], palace (a side, or null), face ([a, b] or null),
 * labels: [{x, y, text}], end (the position its moves lead to), mate}. Every mark is checked against the rules as it
 * is resolved: an untrue one throws.
 */
export function tipBoard(t) {
  let pos, side;
  const arrows = [], points = [], labels = [];
  let palace = null, face = null;
  if (t.fen) ({ pos, side } = readFen(t.fen));
  else {
    const g = line(t.line);
    pos = current(g); side = g.moves.length % 2 ? "black" : "red";
    const n = t.show || 0;
    g.moves.slice(g.moves.length - n).forEach((m, i) => arrows.push({ kind: "move", from: m.from, to: { x: m.x, y: m.y }, n: i + 1 }));
  }
  const why = illegal(pos, side);
  if (why) throw new Error(`${t.id}: ${why}`);
  let work = pos, shown = pos, k = arrows.length;
  const at = s => point(s), piece = (q, what) => { const p = pieceAt(work, q.x, q.y); if (!p) throw new Error(`${t.id}: no piece for ${what}`); return p; };
  for (const mk of t.marks || []) {
    if (mk.move || mk.jump || mk.cover) {
      const m = fromIccs(mk.move || mk.jump || mk.cover), p = piece(m.from, JSON.stringify(mk)), to = { x: m.x, y: m.y };
      if (mk.cover) {  // it reaches that point: its move there, or, on one of its own pieces, the move it would have to take one there
        const own = pieceAt(work, m.x, m.y), test = own && own.side === p.side ? work.map(q => (q === own ? { ...q, side: other(p.side), kind: own.kind === "general" ? "advisor" : own.kind } : q)) : work;
        if (!analyse(test, p.x, p.y).moves.some(q => q.x === m.x && q.y === m.y)) throw new Error(`${t.id}: ${mk.cover} doesn't reach`);
        arrows.push({ kind: "cover", from: m.from, to });
        continue;
      }
      const legal = analyse(work, p.x, p.y).moves.find(q => q.x === m.x && q.y === m.y);
      if (!legal) throw new Error(`${t.id}: ${mk.move || mk.jump} isn't a legal move`);
      if (mk.jump && !(p.kind === "cannon" && legal.capture)) throw new Error(`${t.id}: ${mk.jump} isn't a cannon's capture`);
      arrows.push({ kind: mk.jump ? "jump" : "move", from: m.from, to, n: mk.move ? ++k : 0 });
      if (mk.move) { work = play(work, p, m.x, m.y); if (mk.after) shown = work; }
    } else if (mk.square || mk.target) {
      const q = at(mk.square || mk.target);
      if (!pieceAt(shown, q.x, q.y)) throw new Error(`${t.id}: nothing on ${mk.square || mk.target}`);
      points.push({ k: mk.square ? "square" : "target", ...q });
    } else if (mk.reach) {
      const q = at(mk.reach), p = piece(q, mk.reach), a = analyse(work, p.x, p.y);
      for (const m of a.moves) points.push({ k: m.capture ? "target" : "ring", x: m.x, y: m.y });
      for (const b of a.blocked) if (b.why !== "line") points.push({ k: "cross", x: b.x, y: b.y, on: !!pieceAt(work, b.x, b.y) });
      for (const w of a.inWay) points.push({ k: "square", x: w.x, y: w.y });
    } else if (mk.palace) palace = mk.palace;
    else if (mk.face) {
      const r = work.find(p => p.side === "red" && p.kind === "general"), b = work.find(p => p.side === "black" && p.kind === "general");
      const between = work.filter(p => p.x === r.x && p.y > b.y && p.y < r.y);
      if (r.x !== b.x || between.length !== 1) throw new Error(`${t.id}: the generals don't face over one piece`);
      face = [{ x: b.x, y: b.y }, { x: r.x, y: r.y }];
    } else if (mk.values) {
      for (const p of shown) if (p.side === mk.values && p.kind !== "general") labels.push({ x: p.x, y: p.y, text: p.kind === "soldier" && across(p) ? "2" : VALUE[p.kind] });
    } else throw new Error(`${t.id}: unknown mark ${JSON.stringify(mk)}`);
  }
  if (t.mate) {
    const v = verdict(work, t.mate);
    if (!v || v.why !== "checkmate" || v.winner !== other(t.mate)) throw new Error(`${t.id}: not checkmate`);
  }
  return { id: t.id, pos: shown, side, arrows, points, palace, face, labels, end: work, mate: t.mate || null };
}

/** An opening's moves from the start: [{pos (before the move), after (the position it makes), m, n}], each legal. */
export function opening(moves) {
  const g = line(moves);
  return g.moves.map((m, i) => ({ pos: g.positions[i], after: g.positions[i + 1], m, n: i + 1 }));
}

/** A move's record in the page's script: {np (notationParts), chars (each with its readings), text}. */
export function record(pos, m, data, hans = false) {
  const np = notationParts(pos, m, wordsFor(data, hans));
  return { np, chars: readings(np, data), text: np.parts.map(q => q.text).join("") };
}
