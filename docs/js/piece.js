// A piece seen from above, as printed (src/pieces.py), wherever the site draws one: on every 2D board (try-moves.js,
// which re-exports this) and standing alone, in a picker, a card, the play page's tray or the rules card. It is its
// top's disc (the recess, 17.84 mm across), the glyph inlaid in it, drawn from the print's own outlines
// (data/tops.svg, src/face_web.py), and its rim, the body's band out to the piece's edge, 21.4 mm across; each in its
// slot's color by the page's CSS (guide.css for the boards, site.css for a piece standing alone).
// The glyph is in the reader's set of tops (Alex, 2026-12-04: "all the design page changes should be reflected in all
// tabs"): the set the design they made in the studio carries (localStorage "xq-studio", its tops=), drawn from that
// set's sheet (data/tops-<set>.svg), and followed when it changes, here or in another tab (follow(), below). The set is
// read where the site reads the design, js/saved.js. Its functions are pure (node runs them); only follow() touches
// the page, and only in a browser.

import { TOPS_SETS, onChange, readerSet } from "./saved.js?v=894c2ce2c0";

const ROOT = (typeof document !== "undefined" && document.documentElement.dataset.root) || "";
export const MM = 100 / 23;  // a board's units a millimeter: 100 between points, the printed pitch
const r2 = v => Math.round(v * 100) / 100;
export const PIECE = { r: r2(10.704 * MM), disc: r2(8.918 * MM) };
// src/i18n.py stamps the sheet's address with its contents' hash
export const TOPS = `${ROOT}data/tops.svg?v=7f047e4c0d`;
// the studio's sets of tops (js/tops.js), each a sheet like data/tops.svg; a set other than the oldest is fetched only
// once a piece is drawn from it
export const SHEETS = { oldest: TOPS, bronze: `${ROOT}data/tops-bronze.svg?v=75c82f5d65`, seal: `${ROOT}data/tops-seal.svg?v=80b6e32ab3`,
  modern: `${ROOT}data/tops-modern.svg?v=f2936128b5` };
const FILE = { cannon: "canon" };
/** A top's id in data/tops.svg (and its image's name in img/tops/): red-chariot, black-canon, … */
export const topId = p => `${p.side}-${FILE[p.kind] || p.kind}`;

// the set every piece that names none of its own is drawn in: the set the page shows now (the head script marks one
// other than the oldest on the root, data-tops, before the first paint)
let drawn = (() => {
  const r = typeof document !== "undefined" && document.documentElement, marked = r && r.dataset && r.dataset.tops;
  return marked && TOPS_SETS.includes(marked) ? marked : "oldest";
})();
/** The set the pieces on this page are drawn in. */
export const topsNow = () => drawn;

/** A piece's rim: its body's band, from the top's disc to the piece's edge (stroke-width the band, 7.77 units). */
export const rim = (p, cx = 0, cy = 0) => `<circle class="rim ${p.side}" cx="${cx}" cy="${cy}" r="${r2((PIECE.r + PIECE.disc) / 2)}"/>`;
/**
 * A piece at (cx, cy) in a board's units: its disc, its glyph and its rim. The glyph is in the set the page is drawn in
 * (topsNow()), or in the one the piece names (p.tops: the studio's, which shows the design being made), which then
 * keeps it (data-set). (A clip path's id before the coordinates, as pieces drawn from an image once needed, is still
 * accepted and ignored.)
 */
export const piece = (p, cx = 0, cy = 0, ...rest) => {
  if (typeof cx === "string") [cx = 0, cy = 0] = [cy, ...rest];
  const own = p.tops && Object.hasOwn(SHEETS, p.tops) ? p.tops : null;
  return `<circle class="disc ${p.side}" cx="${cx}" cy="${cy}" r="${PIECE.disc}"/>` +
    `<use class="glyph ${p.side}" href="${SHEETS[own || drawn]}#${topId(p)}"${own ? ` data-set="${own}"` : ""} transform="matrix(${MM / 100} 0 0 ${-MM / 100} ${cx} ${cy})"/>${rim(p, cx, cy)}`;
};
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/**
 * A piece standing alone: piece() in an <svg> of its own, edge to edge, sized by its class's CSS. `label` names it for
 * a screen reader (role img); without one it is hidden from them, as a decorative image's empty alt was.
 */
export const icon = (p, label = "", cls = "") => `<svg class="xq-pc${cls ? " " + cls : ""}" viewBox="${-PIECE.r} ${-PIECE.r} ${2 * PIECE.r} ${2 * PIECE.r}"` +
  (label ? ` role="img" aria-label="${esc(label)}"` : ` aria-hidden="true"`) + ` focusable="false">${piece(p)}</svg>`;

/** A glyph's address in another set's sheet, its piece's #id kept (href: the <use>'s own; set: a key of SHEETS). */
export const resheet = (href, set) => SHEETS[set] + href.slice(href.indexOf("#"));

// --- following the reader's set ----------------------------------------------------------------------------------------
// Every glyph on the page that names no set of its own (the boards', the cards', the trays', and the markup's: the look
// chip's generals, Play's sides) is turned to the reader's set in place, so nothing is drawn again and a game keeps its
// state. On a change (the studio, here or in another tab; "Show the original"), the new set's sheet is read first (a
// hidden glyph, measured until it has a size), so no glyph is ever blank between two sets; then every glyph turns at
// once, the root's data-tops with them, and "xqtops:change" (detail: {set}) tells what is drawn live (play3d.js,
// story.js). At the first paint the head script has marked the set already and site.css hides a glyph not yet in it,
// so the markup's glyphs turn before they are ever seen in the oldest.
const SVGNS = "http://www.w3.org/2000/svg";
const sheetsIn = new Map();
function preload(set) {
  if (!sheetsIn.has(set)) {
    sheetsIn.set(set, new Promise(ok => {
      const box = document.createElementNS(SVGNS, "svg"), u = document.createElementNS(SVGNS, "use");
      box.setAttribute("aria-hidden", "true");
      box.setAttribute("style", "position:absolute;left:0;top:0;width:0;height:0;overflow:hidden;pointer-events:none");
      u.setAttribute("href", `${SHEETS[set]}#red-general`);
      box.append(u);
      document.body.append(box);
      const t0 = Date.now();
      // a frame at a time while the page shows, else by the clock (a hidden tab draws no frames, and a design made in
      // another tab should be in place when the reader comes back)
      const look = () => {
        let w = 0;
        try { w = u.getBBox().width; } catch (e) { /* not drawn yet */ }
        if (w > 0 || Date.now() - t0 > 4000) { box.remove(); ok(); } else if (document.hidden) setTimeout(look, 50); else requestAnimationFrame(look);
      };
      look();
    }));
  }
  return sheetsIn.get(set);
}
/** Turn every glyph under root that names no set of its own to `set`. */
export function turn(set, root = document) {
  for (const u of root.querySelectorAll("use.glyph:not([data-set])")) {
    const h = u.getAttribute("href") || "", next = resheet(h, set);
    if (h !== next) u.setAttribute("href", next);
  }
}
function mark(set) {
  const r = document.documentElement;
  if (set === "oldest") delete r.dataset.tops; else r.dataset.tops = set;
}
let want = drawn;
function sync() {
  const set = readerSet();
  if (set === want) return;
  want = set;
  preload(set).then(() => {
    if (want !== set || drawn === set) return;
    drawn = set;
    turn(set);
    mark(set);
    dispatchEvent(new CustomEvent("xqtops:change", { detail: { set } }));
  });
}
let following = false;
/** Turn this page's glyphs to the set it is drawn in, and follow the reader's from now on (once; on import, in a browser). */
export function follow() {
  if (following) return;
  following = true;
  // the markup's glyphs, hidden until now under the head script's mark
  if (drawn !== "oldest") turn(drawn);
  mark(drawn);
  onChange(sync);
  addEventListener("xqdesign:change", sync);
  addEventListener("pageshow", e => { if (e.persisted) sync(); });
  sync();
}
if (typeof window !== "undefined" && typeof addEventListener === "function" && typeof document !== "undefined" && document.querySelectorAll) follow();
