// The board itself, for every 2D board on the site: the printed board seen from above (grid()), its pieces as printed
// (piece.js), the symbols of the lid's move guide (MARK, arrow()), each piece's move diagram (diagram(), from
// data/move-guide.json, which src/guide.py inlays in the lid), and the reader's studio design on it (lookNow()).
// What a reader does with a board's pieces (a piece's moves in a position, how the others answer it, its card and the
// hold that opens it, the pieces chapter's boards to try) is board-ui.js's, which draws with these; so do Play
// (play.js) and the lessons (lessons-ui.js).
// Every sentence and name this writes goes through t() with a literal string, translated in data/i18n/zh-Hant.json
// "js" (tests/moves.test.mjs checks every one).
import { MM, PIECE, TOPS, icon, piece, rim, topId } from "./piece.js?v=2def51342b";
import { LOOK_PREV, cachedLook, onChange, read, wanted } from "./saved.js?v=98dd680ec6";

export const ROOT = document.documentElement.dataset.root || "";
export const LANG = window.XQ_LANG || "en", EN = LANG === "en";
const T = window.XQ_T || {};
export const t = s => T[s] || s;
export const fill = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k]);
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const cap = s => (EN ? s[0].toUpperCase() + s.slice(1) : s);
export const SVG = "http://www.w3.org/2000/svg";
export const REDUCE = matchMedia("(prefers-reduced-motion: reduce)");

// The reader's studio design (js/design.js) colors every board this draws: custom properties on the root (guide.css
// falls back to the site's own colors) and filters for the piece tops. Its cached look goes on now, before any board
// is drawn: the guide's and the play page's heads have done it already, and this does it for a page without. The module
// itself, which reads the design afresh, follows the studio in another tab and runs the note's switch, loads only
// when a design of the reader's own is saved, so a reader without one loads nothing more.
/** The cached look of a saved design (js/saved.js, the one reader of the store), applied to the root as the inline
 * script in a page's head does. */
export function lookNow(storage, root, win) {
  const l = cachedLook(storage), o = read(storage).original;
  // this version's look, or the one before with its two new tokens filled (as the head script does: design.js carried())
  if (!l || !l.custom) return null;
  if (!root.classList.contains("xq-saved")) {
    root.className += " xq-saved " + (o ? "xq-orig" : l.cls);
    const v = l.vars || {};
    if (!o) for (const k in v) root.style.setProperty(k, v[k]);
    if (!o && l.v === LOOK_PREV && v["--face"]) {
      root.style.setProperty("--on-face-prose", v["--on-face-prose"] || v["--on-face"]);
      root.style.setProperty("--face-rubbing", v["--face-rubbing"] || `color-mix(in oklab,${v["--on-face"]} 9%,${v["--face"]})`);
    }
  }
  if (!o && l.defs && !win.document.getElementById("xq-defs")) win.document.body.insertAdjacentHTML("afterbegin", l.defs);
  return l;
}
// whether a saved design needs design.js (js/saved.js: any but one whose cached look is the site's own; the studio saves
// its first theme the moment it opens, so a reader who has only looked at the studio loads nothing more)
export { wanted };
const withDesign = () => import("./design.js?v=d923e2393d").then(m => m.start()).catch(() => {});
if (wanted()) {
  lookNow(undefined, document.documentElement, window);
  withDesign();
} else if (window.addEventListener) {  // a design made in the studio in another tab, while this page is open
  const first = onChange(() => { if (wanted()) { removeEventListener("storage", first); withDesign(); } });
}

export const NAME = {
  red: { general: t("red general"), advisor: t("red advisor"), elephant: t("red elephant"), horse: t("red horse"),
         chariot: t("red chariot"), cannon: t("red cannon"), soldier: t("red soldier") },
  black: { general: t("black general"), advisor: t("black advisor"), elephant: t("black elephant"), horse: t("black horse"),
           chariot: t("black chariot"), cannon: t("black cannon"), soldier: t("black soldier") },
};
// the numerals a point is named with
export const NUM = "一二三四五六七八九十";

// --- the move diagram ----------------------------------------------------------------------------------------
// data/move-guide.json's points are [i, j], j from the bottom rank up; here 40 units a point (the palace's 60, as on
// the lid), and the symbols are the board's own at the size of the key above the cards
const MARK_AT = {
  piece: '<circle class="me" r="13"/><circle class="gap" r="10"/><circle class="pr" r="8.5"/>',
  ring: '<circle class="mv" r="7"/>',
  block: '<circle class="pb" r="8.5"/><rect class="way" x="-12" y="-12" width="24" height="24" rx="3"/>',
  x: '<circle class="ko" r="10"/><path class="no" d="M-4.5 -4.5l9 9M4.5 -4.5l-9 9"/>',
  target: '<circle class="pb" r="8.5"/><circle class="cap" r="13.5"/>',
};
const END = { piece: 17, ring: 12 };  // an arrow leaves the piece's edge and stops short of a ring, as on the lid
const r1 = v => Math.round(v * 10) / 10;
const d = pts => "M" + pts.map(q => q.map(r1).join(" ")).join("L");

export function arrow(pts, s0, s1) {
  const p = pts.map(q => [...q]), n = p.length;
  const unit = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const d0 = unit(p[0], p[1]), d1 = unit(p[n - 2], p[n - 1]), H = 9, W = 5.5;
  p[0] = [p[0][0] + d0[0] * s0, p[0][1] + d0[1] * s0];
  const tip = [p[n - 1][0] - d1[0] * s1, p[n - 1][1] - d1[1] * s1], base = [tip[0] - d1[0] * H, tip[1] - d1[1] * H];
  p[n - 1] = [tip[0] - d1[0] * H * 0.9, tip[1] - d1[1] * H * 0.9];
  const head = [[base[0] - d1[1] * W, base[1] + d1[0] * W], tip, [base[0] + d1[1] * W, base[1] - d1[0] * W]];
  return `<path class="ar" d="${d(p)}"/><path class="ah" d="${d(head)}Z"/>`;
}

// the river, as on the lid: two wavy lines
function river(y, x0, x1, pt) {
  const wave = yy => d(Array.from({ length: 61 }, (_, k) => {
    const x = x0 + (x1 - x0) * k / 60;
    return [x, yy + 0.09 * pt * Math.sin(2 * Math.PI * (x - x0) / (0.6 * pt))];
  }));
  return wave(y - 0.2 * pt) + wave(y + 0.2 * pt);
}

/** The move diagram for one piece of data/move-guide.json, as an SVG string. */
export function diagram(spec) {
  const [n, m] = spec.grid, PT = spec.palace ? 60 : 40, M = 24;
  const X = i => i * PT, Y = j => (m - 1 - j) * PT, w = (n - 1) * PT, h = (m - 1) * PT;
  const above = spec.river_above ? 0.72 * PT + 8 : 0;
  let rv = "", cut = null;
  if (spec.river_between != null) {  // between two ranks: no file line crosses it
    const y = (Y(spec.river_between) + Y(spec.river_between + 1)) / 2;
    rv = river(y, -0.3 * PT, w + 0.3 * PT, PT);
    cut = [y - 0.38 * PT, y + 0.38 * PT];
  } else if (spec.river_above) {
    rv = river(-0.72 * PT, -0.3 * PT, w + 0.3 * PT, PT);
  }
  let g = "";
  for (let j = 0; j < m; j++) g += `M0 ${Y(j)}H${w}`;
  for (let i = 0; i < n; i++) g += cut ? `M${X(i)} 0V${r1(cut[0])}M${X(i)} ${r1(cut[1])}V${h}` : `M${X(i)} 0V${h}`;
  if (spec.palace) g += `M0 0L${w} ${h}M${w} 0L0 ${h}`;
  let arrows = "";
  for (const a of spec.arrows || []) arrows += arrow(a.path.map(([i, j]) => [X(i), Y(j)]), END[a.from] || 0, END[a.to] || 0);
  if (spec.jump) {  // the cannon's capture: an arc over its screen to the target, bowing right
    const [a, b] = [spec.jump.from, spec.jump.to].map(([i, j]) => [X(i), Y(j)]);
    const c = [(a[0] + b[0]) / 2 + spec.jump.bow * PT, (a[1] + b[1]) / 2];
    arrows += arrow(Array.from({ length: 40 }, (_, k) => {
      const s = 0.12 + 0.74 * k / 39, u = 1 - s;
      return [u * u * a[0] + 2 * u * s * c[0] + s * s * b[0], u * u * a[1] + 2 * u * s * c[1] + s * s * b[1]];
    }), 0, 0);
  }
  const vb = [-M, -M - above, w + 2 * M, h + 2 * M + above];
  return `<svg class="mg" viewBox="${vb.map(r1).join(" ")}" style="--w:${r1(vb[2])}" aria-hidden="true" focusable="false">` +
    `<rect class="kb" x="${vb[0]}" y="${r1(vb[1])}" width="${vb[2]}" height="${r1(vb[3])}" rx="14"/>` +
    `<path class="gl" d="${g}"/>${rv ? `<path class="rv" d="${rv}"/>` : ""}${arrows}` +
    spec.marks.map(([k, i, j]) => `<g transform="translate(${X(i)} ${Y(j)})">${MARK_AT[k]}</g>`).join("") + "</svg>";
}

// --- the board -------------------------------------------------------------------------------------------------
// The board seen from above, edge to edge, as the 3D board is: 100 units between points (the printed pitch, 23 mm),
// the face's center at (460, 568), red at the bottom, and the box the whole open board, body and all (src/board.py
// BX, BY; board3d.js BOARD), so the play page's 3D board seen from straight above in the same box matches it point
// for point. Inside it the body, the field and the printed face: the face is data/board-face.svg, the print's own
// outlines (src/face_web.py, from src/boardface.py's out/board/face.json), drawn once and used by every board.
export const X = i => 60 + 100 * i, Y = j => 118 + 100 * j;
export const BODY = { x: 112.5, y: 123 };  // the open board's half-extents, mm
export const VIEW = { x: 460 - BODY.x * MM, y: 568 - BODY.y * MM, w: 2 * BODY.x * MM, h: 2 * BODY.y * MM };
export const VIEWBOX = `${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`;
/** Where a place in the drawing's units lies in its box, as percentages of the box's width and height. */
export const pct = (x, y) => ({ left: (x - VIEW.x) / VIEW.w * 100, top: (y - VIEW.y) / VIEW.h * 100 });
// the face's parts, each printed in slot 3 and each one the studio can leave out (data/studio.json features, by the
// same ids), and the sheet that holds them; src/i18n.py stamps its address with its contents' hash
export const FACE = ["lines", "river", "palace", "numbers", "talk"];
export const SHEET = `${ROOT}data/board-face.svg?v=e5fac314af`;
// The face's words in the reader's script (Alex, 2026-12-04: "choose traditional or simplified modern Chinese script";
// data/studio.json scripts): the river, the palace and the talk come from the script's own sheet (data/board-face-
// <id>.svg, src/face_web.py, the parts src/boardface.py lays out in that script), every other part from the released
// face's. The script is the design's (js/design.js resolve(): the root's xq-script-<id>, which each page's head script
// paints from the cached look before the first board is drawn); without one, or under "Show the original", mixed, the
// released board's. A sheet is fetched only once a board is drawn in its script.
export const WORDS = ["river", "palace", "talk"];
export const SCRIPT_SHEETS = { hans: `${ROOT}data/board-face-hans.svg?v=d2778c2d98`, hant: `${ROOT}data/board-face-hant.svg?v=eccc9a3e36`,
  yue: `${ROOT}data/board-face-yue.svg?v=8b6cc090db` };
const SCRIPT_CLS = /(?:^|\s)xq-script-(hans|hant|yue)(?=\s|$)/;
/** The script the boards on this page are drawn in: the root's xq-script-<id>, or mixed. */
export const scriptNow = (root = typeof document !== "undefined" && document.documentElement) => {
  const m = root && SCRIPT_CLS.exec(root.className || "");
  return m ? m[1] : "mixed";
};
/** A face part's address in a script: the script's sheet for its words, the released face's for the rest. */
export const faceHref = (part, script = scriptNow()) => `${WORDS.includes(part) && SCRIPT_SHEETS[script] ? SCRIPT_SHEETS[script] : SHEET}#${part}`;
// a piece as printed, on a board and standing alone (piece.js)
export { MM, PIECE, TOPS, icon, piece, rim, topId };
/**
 * The board, as the inside of an <svg viewBox="VIEWBOX">: the body (slot 1), the field (slot 2) and the printed face
 * (slot 3), then empty layers for marks under the pieces, the pieces and marks over them. The face is in the sheet's
 * millimeters, y up; `turned` turns it round for black at the bottom.
 */
export const grid = (...args) => {
  const turned = args.includes(true);  // (a clip path's id first, as boards once took, is still accepted and ignored)
  const k = MM / 100, script = scriptNow(), face = ["field", ...FACE].map(f => `<use class="${f}" href="${faceHref(f, script)}"/>`).join("");
  return `<rect class="body" x="${VIEW.x}" y="${VIEW.y}" width="${VIEW.w}" height="${VIEW.h}" rx="${0.8 * MM}"/>
<g class="face"${turned ? ' transform="rotate(180 460 568)"' : ""}><g transform="matrix(${k} 0 0 ${-k} 460 568)">${face}</g></g>
<g class="under"></g><g class="pcs"></g><g class="over"></g>`;
};
// Every board's words follow the script when the design changes (here, in another tab, "Show the original"): design.js
// paints the root's class, and each board's river, palace and talk turn to the new script's sheet in place, so nothing
// is drawn again and a game keeps its state. The new sheet is read first (a hidden word, measured until it is drawn),
// so no board shows its face without words between two scripts; then every board turns at once, and "xqscript:change"
// (detail: {script}) tells what is drawn live.
let shown = scriptNow();
const sheetsIn = new Map();
function preloadFace(script) {
  if (script === "mixed" || !SCRIPT_SHEETS[script]) return Promise.resolve();
  if (!sheetsIn.has(script)) {
    sheetsIn.set(script, new Promise(ok => {
      const box = document.createElementNS(SVG, "svg"), u = document.createElementNS(SVG, "use");
      box.setAttribute("aria-hidden", "true");
      box.setAttribute("style", "position:absolute;left:0;top:0;width:0;height:0;overflow:hidden;pointer-events:none");
      u.setAttribute("href", faceHref("river", script));
      box.append(u);
      document.body.append(box);
      const t0 = Date.now();
      const look = () => {
        let w = 0;
        try { w = u.getBBox().width; } catch (e) { /* not drawn yet */ }
        if (w > 0 || Date.now() - t0 > 4000) { box.remove(); ok(); } else if (document.hidden) setTimeout(look, 50); else requestAnimationFrame(look);
      };
      look();
    }));
  }
  return sheetsIn.get(script);
}
/** Turn every board's words under root to `script` (each use.river, use.palace and use.talk of a face). */
export function turnFace(script, root = document) {
  for (const u of root.querySelectorAll(".face use.river, .face use.palace, .face use.talk")) {
    const part = u.getAttribute("class").split(" ")[0], next = faceHref(part, script);
    if (u.getAttribute("href") !== next) u.setAttribute("href", next);
  }
}
if (typeof MutationObserver !== "undefined" && typeof document !== "undefined") {
  new MutationObserver(() => {
    const script = scriptNow();
    if (script === shown) return;
    shown = script;
    preloadFace(script).then(() => {
      if (shown !== script) return;
      turnFace(script);
      dispatchEvent(new CustomEvent("xqscript:change", { detail: { script } }));
    });
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
}
// the lid's symbols: a ring where it can go, a cross where it can't, a square round a piece in the way, a ring round
// a piece it can capture, and the piece itself on a bronze disc
const at = (x, y) => `transform="translate(${X(x)} ${Y(y)})"`;
export const MARK = {
  ring: (x, y) => `<circle class="mv" cx="${X(x)}" cy="${Y(y)}" r="17"/>`,
  // on a dark disc, so it never reads as a crossing of the board's lines (the palace's diagonals cross in an X)
  cross: (x, y, onPiece) => `<g class="no${onPiece ? " on" : ""}" ${at(x, y)}><circle class="ko" r="${onPiece ? 25 : 23}"/><path d="M-11 -11L11 11M11 -11L-11 11"/></g>`,
  square: (x, y) => `<rect class="way" x="${X(x) - 51}" y="${Y(y) - 51}" width="102" height="102" rx="12"/>`,
  target: (x, y) => `<circle class="cap" cx="${X(x)}" cy="${Y(y)}" r="52"/>`,
};
export const RESET = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 8.5A6 6 0 1 1 5 13.5"/><path d="M4 4v4.5h4.5"/></svg>';
