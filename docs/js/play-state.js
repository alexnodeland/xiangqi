// The play page's taps and its piece card, as pure functions (play.js draws; tests/play-state.test.mjs holds them):
// - look(): where any piece can go from here, yours or the computer's, as if it were its turn (moves.js analyse: no
//   move into check, none that leaves the generals facing), and which of the other side's pieces it could take.
// - tap(): what a tap on a point does. A tap on a piece lifts it, showing its moves, the computer's as well as the
//   reader's; a tap on one of the reader's own points plays the move when it's their turn; a tap on another piece lifts
//   that one; a tap on the lifted piece again, or on any other point, puts it down (Alex, 2026-12-02: "when I pick up
//   a piece, I can't put it back down"). hinted(): a hint's piece is shown at once, so its point is one tap away, and
//   the reader's first tap on that piece picks it up rather than putting it down (a hint once cost three taps so).
// - press(): a press on the board, as a tap or a hold (Alex, 2026-12-02: "I didn't want to lose the piece card… maybe
//   press and hold gives the piece card"). Held on a piece for HOLD ms, either side's, lifted or not, it opens the
//   piece's card and does nothing else; let go sooner and it is the tap it always was; move more than SLOP px and it
//   is no hold.
// - card(): what the piece card says, every word from data/set.json and data/move-guide.json.
// - wordsFor() and readings(): the move record's words in the page's script, and each character of a move's record
//   with its one pinyin and one Jyutping (a piece from its side's entry, the rest from set.json notation).
// - trayOpen(), trayClose() and closing(): the tray's views as a stack, and what one close (its ×, Escape, a tap on an
//   empty point or off the panel) does. A move read out from a notation inside a view opens over it, and closing it
//   brings that view back; the hint's whole view closes to the hint's own row, Play it still one tap away; a close
//   there puts the hint away, and the status shows.
// - deskState(): what the desk beside a wide board shows, under the score sheet: the view on show, else the context
//   row's one thing said whole, else the last move read out.
// - fullAsked(), fullAddress(), keeper(), fullWay() and homeTip(): Play in full screen and as an app from the Home
//   Screen (below).
import { analyse, pieceAt } from "./moves.js?v=6cd081f23e";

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
 * A press on the board: what each of its events does. state: null, or {x, y, at: [sx, sy], t, fired}. ev: {type:
 * "down", x, y, piece (a piece stands there), at, t} | {type: "move", at} | {type: "time", t} | {type: "up"} | {type:
 * "cancel"}. Returns {state, act}: "ring" (a hold begins: its cue on the piece), "card" (held long enough: the piece's
 * card opens), "drop" (the hold is off: its cue goes), "swallow" (a hold let go: the tap that follows is not a tap),
 * "tap" (let go before the hold: the tap goes on as ever) or null.
 */
export const HOLD = 450, SLOP = 8;
export function press(state, ev) {
  if (ev.type === "down") return ev.piece ? { state: { x: ev.x, y: ev.y, at: ev.at, t: ev.t, fired: false }, act: "ring" } : { state: null, act: null };
  if (!state) return { state: null, act: ev.type === "up" ? "tap" : null };
  if (ev.type === "move") {
    if (state.fired || Math.hypot(ev.at[0] - state.at[0], ev.at[1] - state.at[1]) <= SLOP) return { state, act: null };
    return { state: null, act: "drop" };
  }
  if (ev.type === "time") return !state.fired && ev.t - state.t >= HOLD - 1 ? { state: { ...state, fired: true }, act: "card" } : { state, act: null };
  if (ev.type === "up") return { state: null, act: state.fired ? "swallow" : "tap" };
  return { state: null, act: state.fired ? "swallow" : "drop" };
}

// a field in the page's language: English, Traditional (the "_zh" fields), Simplified ("_zh_hans") or Cantonese
// ("_yue", else the Traditional)
const zh = (o, f, lang) => (lang === "zh-Hans" && o[f + "_zh_hans"]) || (lang === "yue-Hant" && o[f + "_yue"]) ||
  ((lang === "zh-Hant" || lang === "yue-Hant") && o[f + "_zh"]) || o[f];
// the start of a story, as the card has room for: its first sentence, or two when the first is only a few words
// ("Its origin is contested.")
function first(s, lang) {
  const parts = lang === "en" ? s.split(/(?<=\.)\s+(?=[A-Z0-9傌俥仕砲帥將相象車馬炮兵卒士])/) : s.split(/(?<=。)/).filter(Boolean);
  let out = parts[0];
  for (let i = 1; i < parts.length && out.length < (lang === "en" ? 60 : 20); i++) out += (lang === "en" ? " " : "") + parts[i];
  return out;
}

/**
 * What the card for `side`'s `kind` says, in `lang` ("en", "zh-Hant", "zh-Hans", "yue-Hant"): {id, side, char, pinyin, jyutping,
 * top (what the top shows), story (its first sentence), rule, saying ({text, pinyin, jyutping, def}, for the horse and
 * the elephant), guide (the move diagram's spec)}. data: data/set.json; guide: data/move-guide.json.
 */
export function card(data, guide, side, kind, lang) {
  const p = data.pieces.find(q => q.id === kind), d = p[side];
  const sy = p.move_saying && data.glossary.find(g => g.id === p.move_saying);
  const m = sy && data.site_marks.find(s => s.text === sy.mark);
  return {
    id: p.id, side,
    char: lang === "zh-Hans" ? d.simp : d.trad, pinyin: d.pinyin, jyutping: d.jyutping,
    top: zh(d, "top", lang), story: first(zh(d, "story", lang), lang), rule: zh(p, "rule", lang),
    saying: m ? { text: lang === "zh-Hans" ? m.hans : m.text, pinyin: m.pinyin, jyutping: m.jyutping, def: zh(sy, "def", lang) } : null,
    guide: guide.pieces.find(g => g.id === p.id) || null,
  };
}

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
export function closing({ top = null, note = false, hint = false, piece = false, full = false }) {
  if (top) return top === "line" || top === "review" ? "line" : "view";
  if (note) return "note";
  if (hint) return "hint";
  if (piece) return "piece";
  if (full) return "full";  // Escape, with nothing else to close: out of the full layout (never a tap: play.js closeOne)
  return null;
}

/**
 * What the desk beside a wide board shows (Alex, 2026-12-03: the score sheet stays there, and under it one place says
 * whole whatever is up, nothing over anything). top: the kind of the view on show, or null; ctx: the context row's
 * state (play.js ctxState(): "note", "hint", "flash", "piece", "result", "check", "verdict"), or null; started: a game is
 * on; moves: the moves played. Returns "review" (the review takes the whole column), "view" (the view on show: a card, a
 * move read out, the marks, a line), the ctx kind (said whole), "rest" (nothing to say: the last move, read out), "start"
 * (a game on, no move yet: what to do) or "pre" (before a game: what to do).
 */
export function deskState({ top = null, ctx = null, started = false, moves = 0 }) {
  if (top) return top === "review" ? "review" : "view";
  if (ctx) return ctx;
  if (!started) return "pre";
  return moves ? "rest" : "start";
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

// --- full screen, and the app from the Home Screen (Alex, 2026-12-04: "Can we also make a full screen mode for play?
// This should be optimized for both desktop and mobile", then "a different URL or like a query parameter on the URL so
// that I can use the add to home screen button to treat it sort of like a little web app"). The address is the mode:
// play.html?full, in every language. Play's head script (play.html #xq-full, a copy of these rules, held to them by
// tests/play-state.test.mjs) marks the root before the first paint: xq-full for the full layout, and xq-app when the
// page was opened from the Home Screen, which is decided once, at load, and is always full.
export const FULL = "full";

/** Whether a query string asks for the full layout: `full` among its parts, with a value or none. */
export const fullAsked = search => String(search || "").replace(/^\?/, "").split("&").some(p => p.split("=")[0] === FULL);

/**
 * The address with the full layout asked for (on) or not: the path, the query's other parts as they were with `full`
 * bare at its end, then the hash. Play writes it with history.replaceState, so a reload, a bookmark or Add to Home
 * Screen from there keeps the mode, and leaving it gives the address back as it was.
 */
export function fullAddress(path, search, hash, on) {
  const rest = String(search || "").replace(/^\?/, "").split("&").filter(p => p && p.split("=")[0] !== FULL);
  if (on) rest.push(FULL);
  return path + (rest.length ? "?" + rest.join("&") : "") + (hash || "");
}

/**
 * Opened from the Home Screen: iOS says so in navigator.standalone, the others by the manifest's display (standalone).
 * Never the fullscreen display mode, which a browser tab in full screen can match too.
 */
export const installed = ({ standalone = false, display = false } = {}) => !!(standalone || display);

/**
 * Where the game in progress is kept: a browser tab keeps it for the tab (sessionStorage), so the bar's language switch
 * carries it to the other page and a new tab starts fresh; the app keeps it for good (localStorage), so a game survives
 * the app being closed and opened again. One key, "xq-play-game", the same code either way (play.js keep()).
 */
export const keeper = app => (app ? "localStorage" : "sessionStorage");

/**
 * How the Full screen button takes Play full. "app": opened from the Home Screen, always full, with no way back to a
 * browser's layout (the button isn't there); "screen": the Fullscreen API, prefixed or not (desktop browsers, Android,
 * iPad), the screen and the layout together, kept in step by fullscreenchange; "layout": the layout alone (an iPhone,
 * whose Safari has no Fullscreen API for a page). A page opened at ?full is the layout alone either way: only a tap may
 * ask for the screen.
 */
export const fullWay = ({ app = false, api = false } = {}) => (app ? "app" : api ? "screen" : "layout");

/**
 * The Home Screen tip: once, the first time the full layout is all a browser can give and it can add the page to its
 * Home Screen for no bars at all (iOS Safari: "standalone" in navigator), never in the app or once seen.
 */
export const homeTip = ({ app = false, api = false, addable = false, seen = false } = {}) => !app && !api && addable && !seen;
