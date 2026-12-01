// The play page's taps and its piece card, as pure functions (play.js draws; tests/play-state.test.mjs holds them):
// - look(): where any piece can go from here, yours or the computer's, as if it were its turn (moves.js analyse: no
//   move into check, none that leaves the generals facing), and which of the other side's pieces it could take.
// - tap(): what a tap on a point does. A tap on a piece shows its moves, the computer's as well as the reader's; a
//   second tap on the same piece opens its card (a third closes it) and the moves stay; a tap on one of the reader's
//   own points plays the move when it's their turn, card open or not; any other tap clears the view, or shows the
//   reader's own piece if one stands there. hinted(): a hint's piece is shown at once, so its point is one tap away.
// - card(): what the piece card says, every word from data/set.json and data/move-guide.json.
import { analyse, pieceAt } from "./moves.js?v=b5fda53e1f";

/** The piece on (x, y), its legal moves now and the pieces it could take: {piece, moves, threats}, or null. */
export function look(pos, x, y) {
  const piece = pieceAt(pos, x, y);
  if (!piece) return null;
  const moves = analyse(pos, x, y).moves;
  return { piece, moves, threats: moves.filter(m => m.capture).map(m => m.capture) };
}

/**
 * A tap on (x, y). state: {sel: {x, y} | null, card: bool}; env: {pos, you, canMove (it's the reader's turn),
 * legal(fx, fy, x, y)}. Returns the next {sel, card} and play: the reader's move to make, or null.
 */
export function tap(state, x, y, { pos, you, canMove, legal }) {
  const { sel, card } = state;
  if (sel && canMove) {
    const p = pieceAt(pos, sel.x, sel.y);
    if (p && p.side === you && legal(sel.x, sel.y, x, y)) return { sel: null, card: false, play: { from: { x: sel.x, y: sel.y }, x, y } };
  }
  if (sel && sel.x === x && sel.y === y) return { sel, card: !card, play: null };
  if (pieceAt(pos, x, y)) return { sel: { x, y }, card: false, play: null };
  return { sel: null, card: false, play: null };
}

/** A hint has come: its piece is shown, ready for the one tap that plays it, and any card closes. */
export const hinted = (state, m) => ({ sel: { x: m.from.x, y: m.from.y }, card: false, play: null });

// a field in the page's language: English, Traditional (the "_zh" fields) or Simplified ("_zh_hans")
const zh = (o, f, lang) => (lang === "zh-Hans" && o[f + "_zh_hans"]) || (lang === "zh-Hant" && o[f + "_zh"]) || o[f];
// the start of a story, as the card has room for: its first sentence, or two when the first is only a few words
// ("Its origin is contested.")
function first(s, lang) {
  const parts = lang === "en" ? s.split(/(?<=\.)\s+(?=[A-Z0-9傌俥仕砲帥將相象車馬炮兵卒士])/) : s.split(/(?<=。)/).filter(Boolean);
  let out = parts[0];
  for (let i = 1; i < parts.length && out.length < (lang === "en" ? 60 : 20); i++) out += (lang === "en" ? " " : "") + parts[i];
  return out;
}

/**
 * What the card for `side`'s `kind` says, in `lang` ("en", "zh-Hant", "zh-Hans"): {id, side, char, pinyin, jyutping,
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
