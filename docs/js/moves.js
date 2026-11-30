// How each xiangqi piece moves, as pure functions with no page and no dependencies: the board on each of the guide's
// piece cards (try-moves.js) draws what these return, and tests/moves.test.mjs holds them to the rules.
//
// The board is 9 files by 10 ranks of points. A point is {x, y}: x 0–8 left to right as red sees the board (red
// at the bottom), y 0–9 from black's back rank (0) to red's (9). Red's half is y 5–9, black's y 0–4, and the river
// runs between y 4 and y 5. Each palace is files x 3–5 on its side's three back ranks.
// A position is an array of pieces {side: "red" | "black", kind, x, y}; nothing here changes one.
//
// analyse() answers with what the lid's move guide draws: the points a piece can move to (and the pieces it can
// capture), the points its move shape reaches but the rules don't allow, with the reason and the piece in the way, and
// the pieces in the way themselves.

export const KINDS = ["general", "advisor", "elephant", "horse", "chariot", "cannon", "soldier"];

export const onBoard = (x, y) => x >= 0 && x <= 8 && y >= 0 && y <= 9;
export const other = side => (side === "red" ? "black" : "red");
/** On its own side of the river. */
export const ownHalf = (side, y) => (side === "red" ? y >= 5 : y <= 4);
export const inPalace = (side, x, y) => x >= 3 && x <= 5 && (side === "red" ? y >= 7 && y <= 9 : y >= 0 && y <= 2);
const ahead = side => (side === "red" ? -1 : 1);  // a step forward, in y
export const pieceAt = (pos, x, y) => pos.find(p => p.x === x && p.y === y) || null;

const ORTH = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const DIAG = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

/**
 * Where a piece's move shape takes it, before the generals are considered.
 * moves:   [{x, y, capture}]          capture is the enemy piece taken there, or null
 * blocked: [{x, y, why, by}]          why: palace, river, eye, leg, line, sideways or back; by: the piece in the way
 * inWay:   [{x, y, why}]              the pieces that stop a move: leg, eye, own (on its point or in its line), screen
 */
function shape(pos, p) {
  const moves = [], blocked = [], inWay = [];
  const way = (q, why) => { if (q && !inWay.some(w => w.x === q.x && w.y === q.y)) inWay.push({ x: q.x, y: q.y, why }); };
  // a point the shape reaches: empty, an enemy to capture, or a piece of its own side in the way
  const land = (x, y) => {
    const q = pieceAt(pos, x, y);
    if (!q) moves.push({ x, y, capture: null });
    else if (q.side !== p.side) moves.push({ x, y, capture: q });
    else way(q, "own");
  };
  const { x, y, side } = p;
  if (p.kind === "general" || p.kind === "advisor") {  // one point, straight or diagonally, inside the palace
    for (const [dx, dy] of p.kind === "general" ? ORTH : DIAG) {
      const nx = x + dx, ny = y + dy;
      if (!onBoard(nx, ny)) continue;
      if (!inPalace(side, nx, ny)) blocked.push({ x: nx, y: ny, why: "palace", by: null });
      else land(nx, ny);
    }
  } else if (p.kind === "elephant") {  // two points diagonally, over an empty eye, never across the river
    for (const [dx, dy] of DIAG) {
      const nx = x + 2 * dx, ny = y + 2 * dy, eye = pieceAt(pos, x + dx, y + dy);
      if (!onBoard(nx, ny)) continue;
      if (!ownHalf(side, ny)) blocked.push({ x: nx, y: ny, why: "river", by: null });
      else if (eye) { blocked.push({ x: nx, y: ny, why: "eye", by: { x: eye.x, y: eye.y } }); way(eye, "eye"); }
      else land(nx, ny);
    }
  } else if (p.kind === "horse") {  // one point straight (the leg), then one diagonally outward
    for (const [dx, dy] of ORTH) {
      const leg = pieceAt(pos, x + dx, y + dy);
      const ends = dx ? [[x + 2 * dx, y - 1], [x + 2 * dx, y + 1]] : [[x - 1, y + 2 * dy], [x + 1, y + 2 * dy]];
      for (const [nx, ny] of ends) {
        if (!onBoard(nx, ny)) continue;
        if (leg) { blocked.push({ x: nx, y: ny, why: "leg", by: { x: leg.x, y: leg.y } }); way(leg, "leg"); }
        else land(nx, ny);
      }
    }
  } else if (p.kind === "chariot" || p.kind === "cannon") {  // any distance in a straight line
    for (const [dx, dy] of ORTH) {
      let stop = null, screen = null;
      for (let nx = x + dx, ny = y + dy; onBoard(nx, ny); nx += dx, ny += dy) {
        const q = pieceAt(pos, nx, ny);
        if (stop) { blocked.push({ x: nx, y: ny, why: "line", by: { x: stop.x, y: stop.y } }); continue; }
        if (p.kind === "chariot" || !screen) {
          if (!q) { moves.push({ x: nx, y: ny, capture: null }); continue; }
          if (p.kind === "cannon") { screen = q; way(q, "screen"); continue; }  // the first piece is its screen
          if (q.side !== side) moves.push({ x: nx, y: ny, capture: q });
          else way(q, "own");
          stop = q;
        } else {  // a cannon past its screen: it lands only on the first piece behind it, and only an enemy
          if (q && q.side !== side) { moves.push({ x: nx, y: ny, capture: q }); stop = q; continue; }
          blocked.push({ x: nx, y: ny, why: "line", by: { x: screen.x, y: screen.y } });
          if (q) stop = q;
        }
      }
    }
  } else if (p.kind === "soldier") {  // one point forward; across the river, also one sideways; never back
    const f = ahead(side), across = !ownHalf(side, y);
    if (onBoard(x, y + f)) land(x, y + f);
    for (const dx of [-1, 1]) {
      if (!onBoard(x + dx, y)) continue;
      if (across) land(x + dx, y);
      else blocked.push({ x: x + dx, y, why: "sideways", by: null });
    }
    if (onBoard(x, y - f)) blocked.push({ x, y: y - f, why: "back", by: null });
  } else {
    throw new Error("unknown kind: " + p.kind);
  }
  return { moves, blocked, inWay };
}

/** The position after a piece moves to (x, y), taking whatever stood there. */
export function play(pos, from, x, y) {
  return pos.filter(q => !(q.x === x && q.y === y)).map(q => (q === from || (q.x === from.x && q.y === from.y)) ? { ...q, x, y } : q);
}

/** The two generals on one file with nothing between them. */
export function facing(pos) {
  const r = pos.find(p => p.side === "red" && p.kind === "general");
  const b = pos.find(p => p.side === "black" && p.kind === "general");
  if (!r || !b || r.x !== b.x) return false;
  const [lo, hi] = r.y < b.y ? [r.y, b.y] : [b.y, r.y];
  return !pos.some(p => p.x === r.x && p.y > lo && p.y < hi);
}

/** A side's general can be captured by the other side's next move (facing the other general counts). */
export function inCheck(pos, side) {
  const g = pos.find(p => p.side === side && p.kind === "general");
  if (!g) return false;
  if (facing(pos)) return true;
  return pos.some(p => p.side !== side && shape(pos, p).moves.some(m => m.capture && m.capture.x === g.x && m.capture.y === g.y));
}

/**
 * Everything the board shows for the piece on (x, y): its legal moves, the points it can't go to and why, and the
 * pieces in the way. A move that would leave the two generals facing each other is blocked as "face"; one that would
 * leave its own general to be captured, as "check".
 */
export function analyse(pos, x, y) {
  const p = pieceAt(pos, x, y);
  if (!p) throw new Error(`no piece on ${x},${y}`);
  const s = shape(pos, p), moves = [], blocked = [...s.blocked];
  for (const m of s.moves) {
    const after = play(pos, p, m.x, m.y);
    if (facing(after)) blocked.push({ x: m.x, y: m.y, why: "face", by: null });
    else if (inCheck(after, p.side)) blocked.push({ x: m.x, y: m.y, why: "check", by: null });
    else moves.push(m);
  }
  return { piece: p, moves, blocked, inWay: s.inWay };
}

/** Every legal move of one side: [{from, x, y, capture}]. */
export function allMoves(pos, side) {
  return pos.filter(p => p.side === side).flatMap(p => analyse(pos, p.x, p.y).moves.map(m => ({ from: p, ...m })));
}

/** The opening position. */
export function opening() {
  const back = ["chariot", "horse", "elephant", "advisor", "general", "advisor", "elephant", "horse", "chariot"];
  const pos = [];
  back.forEach((kind, x) => { pos.push({ side: "black", kind, x, y: 0 }, { side: "red", kind, x, y: 9 }); });
  for (const x of [1, 7]) pos.push({ side: "black", kind: "cannon", x, y: 2 }, { side: "red", kind: "cannon", x, y: 7 });
  for (const x of [0, 2, 4, 6, 8]) pos.push({ side: "black", kind: "soldier", x, y: 3 }, { side: "red", kind: "soldier", x, y: 6 });
  return pos;
}

// The guide's scenarios: red's piece (the first in each list) where its own rule shows, with a few others to make the
// point. The tests check that each start shows what it is there for.
const R = (kind, x, y) => ({ side: "red", kind, x, y }), B = (kind, x, y) => ({ side: "black", kind, x, y });
export const SCENARIOS = {
  // at the palace's edge, one file from the black general: the palace stops one step and the face-off another
  general: [R("general", 3, 8), B("general", 4, 0)],
  // in a corner of the palace: the only way is back to the centre
  advisor: [R("advisor", 5, 7), R("general", 4, 9)],
  // on its own river bank: the river stops two moves, a black soldier on the eye a third
  elephant: [R("elephant", 2, 5), B("soldier", 3, 6)],
  // developed to its usual point, its own soldier on the leg in front of it; a black chariot to take
  horse: [R("horse", 2, 7), R("soldier", 2, 6), B("chariot", 4, 6)],
  // its own soldier across one line, a black cannon at the end of another
  chariot: [R("chariot", 1, 5), R("soldier", 6, 5), B("cannon", 1, 2)],
  // as in the opening: over the black cannon, its screen, to the black horse behind it
  cannon: [R("cannon", 1, 7), B("cannon", 1, 2), B("horse", 1, 0)],
  // one step from the river; a black horse waits on the far bank, beside where it will land
  soldier: [R("soldier", 2, 5), B("horse", 3, 4)],
};

/**
 * What the line under a card's board says about a position, as keys into try-moves.js's sentences: only what this
 * position shows (the pieces in the way, the river, a capture), never the rule, which the card states above it.
 * The analysis is analyse()'s for the piece that moves, the first in the position.
 */
export function explain(kind, a) {
  const p = a.piece, why = w => a.blocked.some(b => b.why === w), legs = a.inWay.filter(w => w.why === "leg").length;
  const own = a.inWay.some(w => w.why === "own"), take = a.moves.some(m => m.capture);
  switch (kind) {
    case "general": return why("face") ? ["face"] : [];
    case "advisor": return [p.x === 4 && p.y === (p.side === "red" ? 8 : 1) ? "centre" : "corner"];
    case "elephant": return why("eye") || why("river") ? [...(why("eye") ? ["eye"] : []), ...(why("river") ? ["bank"] : [])] : ["open"];
    case "horse": return [legs > 1 ? "legs" : legs ? "leg" : "free"];
    case "chariot": return own || take ? [...(own ? ["own"] : []), ...(take ? ["take"] : [])] : ["clear"];
    case "cannon": return [take ? "jump" : "nothing"];
    case "soldier": return [p.y === (p.side === "red" ? 0 : 9) ? "end" : ownHalf(p.side, p.y) ? "home" : "across"];
    default: throw new Error("unknown kind: " + kind);
  }
}

/** Every position reachable when only the first piece moves (whatever it lands on is taken), the start included. */
export function reachable(start) {
  const key = pos => pos.map(p => `${p.side}${p.kind}${p.x},${p.y}`).join(" ");
  const seen = new Map([[key(start), start]]), todo = [start];
  while (todo.length) {
    const pos = todo.pop(), me = pos[0];
    for (const m of analyse(pos, me.x, me.y).moves) {
      const next = play(pos, me, m.x, m.y), k = key(next);
      if (!seen.has(k)) { seen.set(k, next); todo.push(next); }
    }
  }
  return [...seen.values()];
}
