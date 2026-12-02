// The play page's taps and its tray, as pure functions (play.js draws; tests/play-state.test.mjs holds them):
// - look(): where any piece can go from here, yours or the computer's, as if it were its turn (moves.js analyse: no
//   move into check, none that leaves the generals facing), and which of the other side's pieces it could take.
// - tap(): what a tap on a point does. A tap on a piece lifts it, showing its moves, the computer's as well as the
//   reader's; a tap on one of the reader's own points plays the move when it's their turn; a tap on another piece lifts
//   that one; a tap on the lifted piece again, or on any other point, puts it down (Alex, 2026-12-02: "when I pick up
//   a piece, I can't put it back down"). hinted(): a hint's piece is shown at once, so its point is one tap away, and
//   the reader's first tap on that piece picks it up rather than putting it down (a hint once cost three taps so).
// - wordsFor() and readings(): the move record's words in the page's script, and each character of a move's record
//   with its one pinyin and one Jyutping (a piece from its side's entry, the rest from set.json notation).
// - trayOpen(), trayClose() and closing(): the tray's views as a stack, and what one close (its ×, Escape, a tap on an
//   empty point or off the panel) does. A move read out from a notation inside a view opens over it, and closing it
//   brings that view back; the hint's whole view closes to the hint's own row, Play it still one tap away; a close
//   there puts the hint away, and the status shows.
import { analyse, pieceAt } from "./moves.js?v=5b13de99b0";

/** The piece on (x, y), its legal moves now and the pieces it could take: {piece, moves, threats}, or null. */
export function look(pos, x, y) {
  const piece = pieceAt(pos, x, y);
  if (!piece) return null;
  const moves = analyse(pos, x, y).moves;
  return { piece, moves, threats: moves.filter(m => m.capture).map(m => m.capture) };
}

/**
 * A tap on (x, y). state: {sel: {x, y} | null, hint: bool (sel is a hint's piece the reader hasn't touched)}; env: {pos,
 * you, canMove (it's the reader's turn), legal(fx, fy, x, y)}. Returns the next {sel, hint} and play: the reader's move
 * to make, or null.
 */
export function tap(state, x, y, { pos, you, canMove, legal }) {
  const { sel, hint = false } = state;
  if (sel && canMove) {
    const p = pieceAt(pos, sel.x, sel.y);
    if (p && p.side === you && legal(sel.x, sel.y, x, y)) return { sel: null, hint: false, play: { from: { x: sel.x, y: sel.y }, x, y } };
  }
  if (sel && sel.x === x && sel.y === y) return { sel: hint ? sel : null, hint: false, play: null };
  if (pieceAt(pos, x, y)) return { sel: { x, y }, hint: false, play: null };
  return { sel: null, hint: false, play: null };
}

/** A hint has come: its piece is shown, ready for the one tap that plays it, and not yet touched by the reader. */
export const hinted = (state, m) => ({ sel: { x: m.from.x, y: m.from.y }, hint: true, play: null });

/**
 * The move record's words (moves.js notation()) from data/set.json, in Traditional or (hans) Simplified. Both sides
 * write their files in Chinese numerals, 一 to 九 (many books write black's as figures, 1 to 9: set.json keeps them as
 * `figure`, and readings() still reads one).
 */
export function wordsFor(data, hans) {
  const pieces = { red: {}, black: {} }, word = r => data.notation.words.find(w => w.role === r)[hans ? "simp" : "text"];
  for (const p of data.pieces) for (const side of ["red", "black"]) pieces[side][p.id] = hans ? p[side].simp : p[side].trad;
  const n = data.notation.numerals;
  return {
    pieces, files: { red: n.map(x => x.text), black: n.map(x => x.text) }, count: n.slice(0, 5).map(x => x.text),
    forward: word("forward"), back: word("back"), across: word("across"), front: word("front"), middle: word("middle"), rear: word("rear"),
  };
}

/**
 * Each character of a move's record (moves.js notationParts) with its readings: [{ch, py, jp, role}]. The piece reads
 * as its side's entry in set.json (車 jū, 將 jiàng), the record's words and numbers as set.json notation (a figure,
 * as in a book's record, as the number it stands for).
 */
export function readings(np, data) {
  const out = [];
  for (const q of np.parts) {
    for (const ch of q.text) {
      let r;
      if (q.role === "piece") r = data.pieces.find(p => p.id === np.kind)[np.side];
      else r = data.notation.words.find(w => w.text === ch || w.simp === ch) || data.notation.numerals.find(x => x.text === ch || x.figure === ch);
      out.push({ ch, py: r.pinyin, jp: r.jyutping, role: q.role });
    }
  }
  return out;
}

// --- the tray's views ---------------------------------------------------------------------------------------------------
/**
 * Open view `v` in the tray, as a stack of views (the one on show last): `over` the one on show (a move read out from a
 * notation inside it), or in place of all of them. {stack, dropped}: dropped, the views that go (each told it was
 * replaced, not closed by the reader).
 */
export function trayOpen(stack, v, over = false) {
  if (over && stack.length) return { stack: [...stack, v], dropped: [] };
  return { stack: [v], dropped: [...stack].reverse() };
}
/**
 * Close the view on show. byReader: the reader closed it (its ×, Escape, a tap off it), and the view under it, if any,
 * comes back; otherwise (another view takes the tray, the board changes) every view goes. {stack, closed, back}:
 * closed, the views that go, the one on show first; back, the view on show now, or null for the tray's home row.
 */
export function trayClose(stack, byReader = true) {
  if (!stack.length) return { stack, closed: [], back: null };
  if (byReader) { const rest = stack.slice(0, -1); return { stack: rest, closed: [stack[stack.length - 1]], back: rest[rest.length - 1] || null }; }
  return { stack: [], closed: [...stack].reverse(), back: null };
}
/**
 * What one close does now: "line" (a line or the review on show goes back where it came from), "view" (the view on
 * show closes), "note" (the advisor's note in the home row goes), "hint" (the hint's own row: the hint goes, and the
 * status shows), "piece" (the piece lifted is put down), or null (nothing is open). top: the kind of the view on show,
 * or null; piece: a piece is lifted.
 */
export function closing({ top = null, note = false, hint = false, piece = false }) {
  if (top) return top === "line" || top === "review" ? "line" : "view";
  if (note) return "note";
  if (hint) return "hint";
  if (piece) return "piece";
  return null;
}

/**
 * Where focus goes when `closed` ("hint", "list", "menu", "setup" (the choices) or "end" (the ending's card)) has closed
 * and taken the focused control with it: the id of
 * the control that opens it if it's on show and enabled (`on(id)`), else the next that is, else "board" (the board's
 * focused point). opener: the id of the control that opened the list (the strip or Moves).
 */
export function focusAfter(closed, on, opener = null) {
  const order = { hint: ["hint", "back", "moves-btn"], list: [opener, "moves-btn", "strip"], menu: ["menu-btn"], setup: ["setup-btn", "start"],
    end: ["ctx-again", "review-game", "hint"] }[closed] || [];
  return order.find(id => id && on(id)) || "board";
}
