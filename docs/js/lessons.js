// The Learn page's illustrated lessons, as data and pure functions (no DOM: lessons-ui.js draws them, and
// tests/lessons.test.mjs holds them):
// - EXAMPLES and example(): the moves that "Reading a move" explains, each played from the opening through moves.js,
//   so every one is legal; between them they cover every rule of the record: 平 with a file after it, 進 and 退 with
//   points after them, black's own count, and a piece that names the file it lands on.
// - marks(): what each part of a move's record (moves.js notationParts) points at on the board: the piece on its
//   point, the file it stands on counted from the mover's right, the three ways it can go with its own lit, and the
//   number, a file counted the same way or the points along the way, counted one by one.
import { current, fromIccs, move, newGame, notationParts, pieceAt } from "./moves.js?v=5b13de99b0";
import { readings, wordsFor } from "./play-state.js?v=8b7802d445";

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
  const np = notationParts(pos, m, wordsFor(data, hans));
  return { id: e.id, pos, m, np, chars: readings(np, data), text: np.parts.map(q => q.text).join(""), marks: marks(pos, m, np) };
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
