// A piece seen from above, as printed (src/pieces.py), wherever the site draws one: on every 2D board (try-moves.js,
// which re-exports this) and standing alone, in a picker, a card, the play page's tray or the rules card. It is its
// top's disc (the recess, 17.84 mm across), the glyph inlaid in it, drawn from the print's own outlines
// (data/tops.svg, src/face_web.py), and its rim, the body's band out to the piece's edge, 21.4 mm across; each in its
// slot's colour by the page's CSS (guide.css for the boards, site.css for a piece standing alone). Pure: no page
// touched beyond reading where the site's root is.

const ROOT = (typeof document !== "undefined" && document.documentElement.dataset.root) || "";
export const MM = 100 / 23;  // a board's units a millimetre: 100 between points, the printed pitch
const r2 = v => Math.round(v * 100) / 100;
export const PIECE = { r: r2(10.704 * MM), disc: r2(8.918 * MM) };
// src/i18n.py stamps the sheet's address with its contents' hash
export const TOPS = `${ROOT}data/tops.svg?v=301083f295`;
// the studio's other sets of tops (js/tops.js), each a sheet like data/tops.svg: only a piece that names its set
// ({tops: "seal"}, the studio's) draws from one, so every other page keeps the oldest forms it teaches
export const SHEETS = { oldest: TOPS, bronze: `${ROOT}data/tops-bronze.svg?v=e02652a6ff`, seal: `${ROOT}data/tops-seal.svg?v=9dfba3a942`,
  modern: `${ROOT}data/tops-modern.svg?v=878a1e306c` };
const FILE = { cannon: "canon" };
/** A top's id in data/tops.svg (and its image's name in img/tops/): red-chariot, black-canon, … */
export const topId = p => `${p.side}-${FILE[p.kind] || p.kind}`;
/** A piece's rim: its body's band, from the top's disc to the piece's edge (stroke-width the band, 7.77 units). */
export const rim = (p, cx = 0, cy = 0) => `<circle class="rim ${p.side}" cx="${cx}" cy="${cy}" r="${r2((PIECE.r + PIECE.disc) / 2)}"/>`;
/**
 * A piece at (cx, cy) in a board's units: its disc, its glyph (from its set's sheet, when it names one: p.tops) and its
 * rim. (A clip path's id before the coordinates, as pieces drawn from an image once needed, is still accepted and
 * ignored.)
 */
export const piece = (p, cx = 0, cy = 0, ...rest) => {
  if (typeof cx === "string") [cx = 0, cy = 0] = [cy, ...rest];
  return `<circle class="disc ${p.side}" cx="${cx}" cy="${cy}" r="${PIECE.disc}"/>` +
    `<use class="glyph ${p.side}" href="${SHEETS[p.tops] || TOPS}#${topId(p)}" transform="matrix(${MM / 100} 0 0 ${-MM / 100} ${cx} ${cy})"/>${rim(p, cx, cy)}`;
};
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/**
 * A piece standing alone: piece() in an <svg> of its own, edge to edge, sized by its class's CSS. `label` names it for
 * a screen reader (role img); without one it is hidden from them, as a decorative image's empty alt was.
 */
export const icon = (p, label = "", cls = "") => `<svg class="xq-pc${cls ? " " + cls : ""}" viewBox="${-PIECE.r} ${-PIECE.r} ${2 * PIECE.r} ${2 * PIECE.r}"` +
  (label ? ` role="img" aria-label="${esc(label)}"` : ` aria-hidden="true"`) + ` focusable="false">${piece(p)}</svg>`;
