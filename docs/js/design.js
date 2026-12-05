// The reader's studio design, everywhere the site draws the set. The studio (studio.js) keeps the design the reader last
// made in localStorage "xq-studio", as the query string of its link: d=1&board=<slot 1>.<slot 2>.<slot 3>&red=…&black=…
// &off=<features left off>&tops=<the set on the tops, none for the oldest>&script=<the board's script, none for mixed>
// &view=…, each color a Bambu product code or
// six hex digits. This module reads it, resolves it into colors by role, and applies them:
// - the 2D drawings (try-moves.js boards and diagrams, pieces standing alone, lineage tiles) take CSS custom
//   properties on the root (--xq-field, --xq-line, --xq-red-disc, …), and an SVG filter that recolors the lineage
//   images (their luminance mapped between the design's two colors, so the traced outlines and their edges stay
//   exactly as rendered). A piece is drawn as printed (piece.js), never a recolored image. A 2D board is the 3D board
//   seen from above: every role is a slot's color as the 3D material has it. Without a design everything shows the
//   studio's first theme, as the 3D board does: the fallbacks in guide.css and play.css, the colors of a piece
//   standing alone in site.css, and the lineage filter in the static #xq-defs0 of the pages that show tiles, are
//   defaultLook() (a test holds them to it);
// - the 3D models (viewer.js) take one material per filament slot, with the studio's finish per Bambu line.
// A design that matches the studio's first theme with nothing left off is no design: no note, no root classes, no
// custom properties (the fallbacks already draw it). Resolving needs data/studio.json and bambu-pla.json, so
// the resolved look is cached in localStorage "xq-look" for the next page's first paint (the inline script in each
// page's head, and try-moves.js lookNow() for the play page, apply it before anything is drawn). "xq-original" set means the
// reader chose "Show the original": the design is kept, and the site shows the first theme until they choose again.
// Nothing here runs on import: the pure functions are tested in node (tests/design.test.mjs), and pages call start().

// the store's keys, and its reading, are js/saved.js's: the one place the site reads the design; this module writes it
// (save(), applyDesign(), and the reader's list of designs: keepDesigns()) and shows it
import { DESIGNS, LOOK, ORIGINAL, OWN, STORE, cachedLook as cached, keyOf, onChange, read, scriptOf, topsOf } from "./saved.js?v=98dd680ec6";
export { DESIGNS, LOOK, ORIGINAL, OWN, STORE, keyOf };
export const VERSION = 3;  // of the cached look; a different one is computed afresh (2: the chrome, the mode; 3: running text and watermarks)
// The version before, still painted at first paint (its colors are near enough), its two missing tokens filled from what
// it has until the look is read afresh and cached again: a returning reader sees one small shift, never the site's own
// colors first (Alex, 2026-12-02: no flash)
export const PREVIOUS = 2;
/** A cached look as this version paints it: itself, or the previous version's with the slab's running text taken from
 * its lines and its rubbing from the old recipe (9 % of the lines in the face). */
export function carried(l) {
  if (!l || l.v !== PREVIOUS || !l.vars || !l.vars["--face"]) return l;
  const v = l.vars;
  return { ...l, vars: { ...v, "--on-face-prose": v["--on-face-prose"] || v["--on-face"],
    "--face-rubbing": v["--face-rubbing"] || `color-mix(in oklab,${v["--on-face"]} 9%,${v["--face"]})` } };
}
export const GROUPS = ["board", "red", "black"];
// how each line's plastic catches the light: [roughness, metalness]; a custom color prints like PLA Basic. The studio's
// own table (studio.js FINISH), as board3d.js's is: tests/design.test.mjs holds all three equal.
export const FINISH = { "PLA Basic": [0.5, 0], "PLA Matte": [0.88, 0], "PLA Silk": [0.3, 0.3], "PLA Silk+": [0.26, 0.35],
  "PLA Metal": [0.36, 0.55], "PLA Wood": [0.82, 0], "PLA Marble": [0.68, 0], "PLA Sparkle": [0.42, 0.2], "PLA Galaxy": [0.42, 0.2] };
// Bambu lists its whites as #FFFFFF and its blacks as #000000; no plastic is that pure, so the site softens them
export const SOFT = { "#FFFFFF": "#F1EEE8", "#000000": "#1E1D1C" };

// The rendered lineage images' own two tones (src/glyphs.py preview(); src/site_assets.py resizes them): a tile's
// floor and inlay. [r, g, b]
export const TONES = {
  lineage: { floor: [211, 183, 167], form: [90, 62, 20] },
};
// The move marks, by contrast against the field: the site's own light set (guide.css) on a dark field, a dark one on a
// pale field. `back` is the disc behind a cross and the gap round the chosen piece.
export const MARKS = {
  light: { mark: "#efe4cf", accent: "#dcb873", back: "#2e1a0a" },
  dark: { mark: "#1f1810", accent: "#5c3d0a", back: "#f4ede1" },
};

// --- reading the store ---------------------------------------------------------------------------------------------


/**
 * The design in a store's text, read as the studio's own decode() does: {colours: {board: [3 codes or #hex], red,
 * black}, off: Set of feature ids, script: the board's script (js/saved.js scriptOf(): mixed for none)}, or null when
 * there is none (no text, or not the studio's d=1). A group that can't be read falls back to the first theme's.
 */
export function parse(stored, studio, catalogue) {
  const p = new URLSearchParams(typeof stored === "string" ? stored.replace(/^#/, "") : "");
  if (p.get("d") !== "1") return null;
  const codes = new Set(catalogue.colours.map(e => e.code)), theme = studio.themes[0];
  const colours = {};
  for (const g of GROUPS) {
    const v = (p.get(g) || "").split(".").map(x => codes.has(x) ? x : /^[0-9a-f]{6}$/i.test(x) ? "#" + x.toLowerCase() : null);
    colours[g] = v.length === 3 && !v.includes(null) ? v : [...theme[g]];
  }
  const ids = studio.features.map(f => f.id);
  return { colours, off: new Set((p.get("off") || "").split(".").filter(id => ids.includes(id))), script: scriptOf(stored) };
}

/** Which of the studio's themes a design's colors are (its id; no design is the first), or null for the reader's own. */
export function themeOf(design, studio) {
  if (!design) return studio.themes[0].id;
  const t = studio.themes.find(th => GROUPS.every(g => th[g].every((c, i) => c === design.colours[g][i])));
  return t ? t.id : null;
}

/** A store's text with a theme's colors, keeping the inscriptions it leaves off, the characters on its tops (tops=, the
 * studio's set: js/tops.js), the board's script (script=) and the piece the studio last showed. */
export function withTheme(stored, theme) {
  const p = new URLSearchParams(typeof stored === "string" ? stored.replace(/^#/, "") : "");
  const q = new URLSearchParams({ d: "1" });
  for (const g of GROUPS) q.set(g, theme[g].join("."));
  for (const k of ["off", "tops", "script", "view"]) if (p.get(k)) q.set(k, p.get(k));
  return q.toString();
}

/** How a design differs from the site's own look: {colours, off, script}, each true when it differs (the script: one
 * other than the released board's mixed). */
export function differs(design, studio) {
  if (!design) return { colours: false, off: false, script: false };
  const theme = studio.themes[0];
  return { colours: GROUPS.some(g => design.colours[g].some((c, i) => c !== theme[g][i])), off: design.off.size > 0,
    script: !!design.script && design.script !== "mixed" };
}

/** Whether a store's design makes print files other than the release's (the Build page's downloads, js/build.js): its
 * colors, an inscription left off, a set of tops other than the oldest (data/studio.json tops.sets), or a script on
 * the board's face other than mixed. The site's look leaves the tops out (resolve()); the files don't. */
export function ownFiles(stored, studio, catalogue) {
  const d = parse(stored, studio, catalogue), x = differs(d, studio);
  if (!d) return false;
  const tops = topsOf(stored), sets = (studio.tops && studio.tops.sets) || {};
  return x.colours || x.off || x.script || (tops !== "oldest" && Object.hasOwn(sets, tops));
}

/** A color of the design as the site shows it: {hex (softened), line, roughness, metalness}. */
export function material(c, byCode) {
  const e = byCode.get(c), raw = (e ? e.hex : c).toUpperCase(), [roughness, metalness] = FINISH[e?.line] || FINISH["PLA Basic"];
  return { hex: SOFT[raw] || raw, line: e ? e.line : null, roughness, metalness };
}

/**
 * The piece test's filament slots (its one file holds both sides' pieces, js/remake.js): each filament the two sides
 * use, once, the bodies first (the bulk: slot 1 goes on the X2D's single-spool nozzle), then the tops, then the glyphs,
 * red before black. A filament is its catalog code or #hex, so two whites of two lines are two slots. Returns {order:
 * [code or #hex by slot], at: {red: [its body's slot, its top's, its glyph's], black}}; the set's own colors come out
 * in the release file's layout (1 the bodies, 2 red's top and black's glyph, 3 red's glyph and black's top).
 */
export function testSlots(colours) {
  const order = [], at = { red: [], black: [] };
  for (const role of [0, 1, 2]) for (const side of ["red", "black"]) {
    const c = colours[side][role];
    if (!order.includes(c)) order.push(c);
    at[side][role] = order.indexOf(c) + 1;
  }
  return { order, at };
}

/** Every slot's material: {board: [slot 1, 2, 3], red, black}. */
export function materials(design, catalogue) {
  const byCode = new Map(catalogue.colours.map(e => [e.code, e]));
  return Object.fromEntries(GROUPS.map(g => [g, design.colours[g].map(c => material(c, byCode))]));
}

/**
 * Which slot's color a mesh of the models wears ({group, slot}, slot 1–3), or null for a mesh the studio doesn't
 * color, by its name (render/export_glb.py names each after its STL), as the studio's role() and dress() do: an
 * inscription left off prints in the slot around it. board3d.js meshSlot() is the same rule (a test holds them equal).
 */
export function meshSlot(name, studio, off = new Set()) {
  const group = name.startsWith("board-") ? "board" : name.split("-")[0];
  if (!GROUPS.includes(group)) return null;
  const model = group === "board" ? "board" : "piece";
  const tmpl = model === "piece" ? name.replace(/^(red|black)-[a-z]+-/, "{side}-{kind}-") : name;
  let slot = null;
  for (const [s, list] of Object.entries(studio.slots[model])) if (list.includes(tmpl)) slot = +s;
  if (slot === null && /^board-text-[AB]$/.test(name)) slot = 3;
  if (!slot) return null;
  const feature = studio.features.find(f => f.meshes.includes(tmpl));
  return { group, slot: feature && off.has(feature.id) ? feature.off : slot };
}

// --- color arithmetic -----------------------------------------------------------------------------------------------
const rgb = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
/** WCAG relative luminance of a #rrggbb color. */
export const luminance = hex => { const [r, g, b] = rgb(hex); return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); };
/** WCAG contrast ratio of two #rrggbb colors (1–21). */
export const contrast = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const rgba = (hex, a) => `rgba(${rgb(hex).join(",")},${a})`;

/**
 * The marks for a field color: the set whose mark and accent stand out more against it, each at least 3:1 (an accent
 * that can't becomes the mark itself; the marks are told apart by shape, never by color).
 */
export function marksFor(field) {
  const k = contrast(MARKS.light.mark, field) >= contrast(MARKS.dark.mark, field) ? "light" : "dark", s = MARKS[k];
  return { set: k, mark: s.mark, accent: contrast(s.accent, field) >= 3 ? s.accent : s.mark, back: s.back };
}

/**
 * An feColorMatrix that maps an image of two tones onto two colors: each pixel's luminance (Rec. 709 weights on the
 * sRGB values, as the filter sees them with color-interpolation-filters="sRGB") placed between the tones' and the
 * color taken the same distance between the two targets. Edges, antialiased between the tones, stay antialiased.
 */
export function duotone(fromA, fromB, toA, toB) {
  const Y = c => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
  const ya = Y(fromA), yb = Y(fromB), a = rgb(toA).map(v => v / 255), b = rgb(toB).map(v => v / 255);
  const rows = [0, 1, 2].map(i => {
    const k = (b[i] - a[i]) / (yb - ya);
    return [k * 0.2126, k * 0.7152, k * 0.0722, 0, a[i] - k * ya];
  });
  return [...rows, [0, 0, 0, 1, 0]].flat().map(v => +v.toFixed(5)).join(" ");
}

// --- OKLab, OKLCH and color-blind sight -----------------------------------------------------------------------------

// OKLab (Bjorn Ottosson, 2020, bottosson.github.io/posts/oklab): [L, a, b] from linear sRGB, and back
const gam = c => c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
const linRGB = hex => rgb(hex).map(lin);
const hexLin = v => "#" + v.map(c => Math.round(255 * gam(Math.min(1, Math.max(0, c)))).toString(16).padStart(2, "0")).join("").toUpperCase();
/** OKLab of a #rrggbb color: [L 0-1, a, b]. */
export function oklab(hex) {
  const [r, g, b] = linRGB(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
}
const labLin = ([L, a, b]) => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3,
    s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
};
/** OKLCH of a #rrggbb color: [L 0-1, C, h in degrees, 0-360]. */
export function oklch(hex) {
  const [L, a, b] = oklab(hex), h = Math.atan2(b, a) * 180 / Math.PI;
  return [L, Math.hypot(a, b), h < 0 ? h + 360 : h];
}
/** The #RRGGBB of an OKLCH color: its lightness and hue kept, its chroma lowered until sRGB can show it. */
export function fromOklch([L, C, h]) {
  const l = Math.min(1, Math.max(0, L)), rad = h * Math.PI / 180;
  const at = c => labLin([l, c * Math.cos(rad), c * Math.sin(rad)]), inside = v => v.every(x => x >= -1e-7 && x <= 1 + 1e-7);
  if (inside(at(C))) return hexLin(at(C));
  let lo = 0, hi = C;
  for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (inside(at(mid))) lo = mid; else hi = mid; }
  return hexLin(at(lo));
}
/** Two colors mixed in OKLab, t of the way from a to b. */
export const mix = (a, b, t) => { const x = oklab(a), y = oklab(b); return hexLin(labLin(x.map((v, i) => v + (y[i] - v) * t))); };

// Color-blind sight, as Machado, Oliveira and Fernandes model it ("A Physiologically-based Model for Simulation of Color
// Vision Deficiency", IEEE TVCG 15(6), 2009): their matrices at severity 1.0 (dichromacy), from the authors' table
// (inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation/CVD_Simulation.html), applied to linear sRGB. Alex is red-green
// color-blind, so every pair the site asks a reader to read is held to 3:1 as a protanope and a deuteranope see it.
export const CVD = {
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
};
export const CVD_FLOOR = 3;
const seen = (hex, kind) => { const v = linRGB(hex); return CVD[kind].map(r => Math.min(1, Math.max(0, r[0] * v[0] + r[1] * v[1] + r[2] * v[2]))); };
/** A color as a protanope or a deuteranope sees it (kind "protan" or "deutan"). */
export const simulate = (hex, kind) => hexLin(seen(hex, kind));
/** The WCAG contrast of two colors as a protanope or a deuteranope sees them. */
export const cvdContrast = (a, b, kind) => {
  const Y = v => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2], x = Y(seen(a, kind)), y = Y(seen(b, kind));
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
/** Whether fg reads on each of bgs: the WCAG floor (or a surface's own, given as [bg, floor]), and 3:1 as a protanope
 * and a deuteranope see them. */
export const reads = (fg, bgs, floor) => [].concat(bgs).every(s => {
  const [bg, f] = Array.isArray(s) ? [s[0], Math.min(s[1], floor)] : [s, floor];
  return contrast(fg, bg) >= f && cvdContrast(fg, bg, "protan") >= CVD_FLOOR && cvdContrast(fg, bg, "deutan") >= CVD_FLOOR;
});

/**
 * fg as it can be drawn on bgs: itself where it reads at the floor; else the nearest OKLCH lightness at which it reads
 * at `aim` (the floor, or more for a color that has to move anyway), its hue and chroma kept where sRGB holds them.
 */
export function fit(fg, bgs, floor, aim = floor) {
  if (reads(fg, bgs, floor)) return fg;
  const [L, C, h] = oklch(fg);
  for (const want of aim > floor ? [aim, floor] : [floor]) {
    let best = null;
    for (const dir of [-1, 1]) {
      for (let s = 1; !best || s < best[0]; s++) {
        const l = Math.min(1, Math.max(0, L + dir * s * 0.004)), c = fromOklch([l, C, h]);
        if (reads(c, bgs, want)) { best = [s, c]; break; }
        if (l === 0 || l === 1) break;
      }
    }
    if (best) return best[1];
  }
  // past any lightness: the end that reads best (no pair of the site's reaches here; the tests hold it)
  const worst = c => Math.min(...[].concat(bgs).map(s => [].concat(s)[0]).map(b => Math.min(contrast(c, b), cvdContrast(c, b, "protan"), cvdContrast(c, b, "deutan"))));
  return worst("#000000") >= worst("#FFFFFF") ? "#000000" : "#FFFFFF";
}

// --- the chrome: the whole site's colors from the board and its pieces ----------------------------------------------
// The site is the board (Alex, 2026-12-01). Its face is the slabs, with its lines as their type; its case rims the
// slabs and tints the colophon. The page is the table the renders stand the set on: a mid-light tone in the board's
// own color family in light mode, the red piece's side (its darker color the ink and display marks, its body the
// buttons), and a dark one in dark mode, the black piece's. The face, the case and the buttons' fill stay the
// filaments' own colors; what is drawn on them moves (fit()) until it reads.

/** The tokens on the face (the same in light and dark: the slab is the board) and on the page (light-dark() pairs). */
export const FACE_TOKENS = ["face", "on-face", "on-face-soft", "on-face-prose", "on-face-strong", "reading", "case", "face-lo", "face-edge",
  "face-wash", "face-lo-wash", "face-rubbing"];
export const PAGE_TOKENS = ["ground", "ground-2", "colophon", "ink", "ink-soft", "mark-ink", "rubbing", "edge", "act", "on-act", "act-edge",
  "act-hover", "bronze", "red"];
export const CHROME = [...FACE_TOKENS, ...PAGE_TOKENS].map(k => "--" + k).concat("--tex-damp");
// What each kind of writing reaches on what it sits on (WCAG 2 contrast), for any design a reader can make (Alex,
// 2026-12-02: "this stuff is hard to read"): long reading text (ledes, paragraphs, notes) 7:1, as AAA asks of body
// text; secondary text (captions, readings, small print) 5:1, a margin over AA's 4.5; a control's words and the lines'
// own color on the slab 4.5:1; display type (marks, headings from 30 px), outlines and edges 3:1. Where no color can
// reach a floor on a surface (a mid-tone face tops out near 5:1, against black or white), the writing is whichever of
// black and white reads best there.
export const FLOOR = { prose: 7, soft: 5, ui: 4.5, display: 3 };
// A watermark (a rubbing, the Build head's drawing) is the other way round: the surface it lies on moved in OKLCH
// lightness toward what is written there, just far enough to be seen (aim) and never past max, so no design can make
// one loud and a word that crosses one loses little (the layout keeps all but display type off them).
export const WATERMARK = { min: 1.1, aim: 1.2, max: 1.3 };
// Running text is the writing's own hue made calm: its OKLCH chroma held to this, on a light surface (dark writing) and
// on a dark one (light writing), so a paragraph in a saturated filament (Gold, a red) reads as that color's ink on its
// paper rather than as a lamp. Display type, marks, links and rules keep the filament's own color.
export const CALM = { light: 0.05, dark: 0.045 };
// the surfaces the page's text, marks and outlines sit on: the table, its alternate, and the colophon
const SURFACES = ["ground", "ground-2", "colophon"];
/** Every pair a reader reads, [where, fg, bg, WCAG floor]; each is also held to 3:1 under protanopia and deuteranopia. */
export const PAIRS = [
  // the slab's text on the face and on its shade (popovers, menus, the play page's panels): the lines' color at 4.5,
  // the slab's running text at 7, its secondary text and readings at 5, its emphasis at 4.5; and on its rubbing the
  // lines' color at 3 (what crosses one there is the mark at display size)
  ...["face", "face-lo"].flatMap(f => [["face", "on-face", f, FLOOR.ui], ["face", "on-face-prose", f, FLOOR.prose],
    ["face", "on-face-soft", f, FLOOR.soft], ["face", "on-face-strong", f, FLOOR.ui], ["face", "reading", f, FLOOR.soft]]),
  ["face", "on-face", "face-rubbing", FLOOR.display],
  // the slab's secondary color on a hovered or pressed thing too (the bar's links and the language switch over a head)
  ["face", "on-face-soft", "face-wash", FLOOR.ui],
  // an outline control's edge on the slab and its shade; the lines' color on a hovered or pressed thing on each
  ["face", "face-edge", "face", FLOOR.display], ["face", "face-edge", "face-lo", FLOOR.display],
  ["face", "on-face", "face-wash", FLOOR.ui], ["face", "on-face", "face-lo-wash", FLOOR.ui],
  // the ink at 7:1 on the table and its alternate, 5:1 on the colophon's small print; secondary text, the bronze
  // (readings, links) and the red at 5, marks and outlines at 3
  ...SURFACES.flatMap(g => [["page", "ink", g, g === "colophon" ? FLOOR.soft : FLOOR.prose], ["page", "ink-soft", g, FLOOR.soft],
    ["page", "mark-ink", g, FLOOR.display], ["page", "edge", g, FLOOR.display], ["page", "bronze", g, FLOOR.soft], ["page", "red", g, FLOOR.soft]]),
  // and every word at its floor on a rubbing it may cross
  ["page", "ink", "rubbing", FLOOR.prose], ["page", "ink-soft", "rubbing", FLOOR.soft], ["page", "mark-ink", "rubbing", FLOOR.display],
  ["page", "bronze", "rubbing", FLOOR.soft], ["page", "red", "rubbing", FLOOR.soft],
  ["page", "act-edge", "ground", FLOOR.display], ["page", "act-edge", "ground-2", FLOOR.display], ["page", "on-act", "act", FLOOR.ui],
  ["page", "on-act", "act-hover", FLOOR.ui],
];
/** The watermarks, [where, token, the surface it lies on]: each held between WATERMARK.min and max against it. */
export const WATERMARKS = [["face", "face-rubbing", "face"], ["page", "rubbing", "ground"]];
// the site's own two colors on the page, kept as near as they read: Mandarin's bronze (the readings, the focus ring)
// and the red side's red
export const BRAND = { bronze: ["#7A5A20", "#D6B26A"], red: ["#A8261C", "#FF8B7C"] };
// The page is the table (Alex, 2026-12-01: the renders' backdrops, "the color that matches the boards"). Its hue is the
// piece's own where it has one (light: the red piece's paler color; dark: the black piece's darker), else the case's,
// else the face's, else none; light at L 0.84 (anywhere in 0.80-0.88 that keeps more of the board's true colors),
// chroma to 0.05; dark at L 0.20, chroma to 0.03. ground-2, an alternate surface, sits a step lighter; the colophon is
// the case mixed into the ground, a little (12 % light, 8 % dark: on a mid-tone table more would darken it past the
// marks).
export const GROUND = { light: { L: [0.84, 0.86, 0.82, 0.88, 0.8], C: 0.05, step: 0.04, colophon: 0.12 },
  dark: { L: [0.2], C: 0.03, step: 0.045, colophon: 0.08 } };
// The face's filament line as the slabs' texture (docs/css/materials.css). Silk and Silk+ are one sheen; Galaxy is
// glitter in a dark base, as Sparkle is; a custom color prints like PLA Basic, as FINISH has it.
export const MATS = { "PLA Basic": "basic", "PLA Matte": "matte", "PLA Silk": "silk", "PLA Silk+": "silk", "PLA Metal": "metal",
  "PLA Wood": "wood", "PLA Marble": "marble", "PLA Sparkle": "sparkle", "PLA Galaxy": "sparkle" };
/** The root's material class for a design's materials: xq-mat-<the face's line>. */
export const matClass = m => "xq-mat-" + (MATS[m.board[1].line] || "basic");
/** How much of the texture a face's own color veils (materials.css): grain shows more on a pale face, so a face gets
 * less of it as it pales, none veiled to OKLCH L 0.35 and half on white. */
export const texDamp = hex => Math.round(50 * Math.min(1, Math.max(0, (oklch(hex)[0] - 0.35) / 0.6))) + "%";

// A surface moved in OKLCH lightness away from what is written on it: a shade that only ever reads better (a button
// pressed, a popover on the slab).
const away = (surface, writing, by) => {
  const [l, c, h] = oklch(surface);
  return fromOklch([l + (oklch(writing)[0] > l ? -by : by), c, h]);
};
// A hover's wash on a surface: toward its writing, as the old 12 % of the lines' color was, only as far as the writing
// still reads on it; where it has no room, away from it.
const wash = (surface, writing) => [0.12, 0.09, 0.06].map(k => mix(surface, writing, k)).find(c => reads(writing, c, 4.5)) ||
  away(surface, writing, 0.05);

/** A color made calm for running text: its OKLCH chroma held to `cap`, its lightness and hue kept. */
export const calm = (c, cap) => { const [l, ch, h] = oklch(c); return ch <= cap ? c : fromOklch([l, cap, h]); };
/** The calm cap for writing on a surface: CALM.dark for light writing on a darker surface, CALM.light for dark on paler. */
export const calmFor = (writing, surface) => CALM[oklch(writing)[0] > oklch(surface)[0] ? "dark" : "light"];

/**
 * A watermark on a surface: the surface's color (or the chroma and hue given) moved in OKLCH lightness toward what is
 * written there, step by step, to the first that reaches WATERMARK.aim against the surface; never past WATERMARK.max.
 * A surface at the end of the scale with no room that way goes the other way.
 */
export function watermark(surface, writing, ch = oklch(surface).slice(1)) {
  const [l0] = oklch(surface), toward = oklch(writing)[0] >= l0 ? 1 : -1;
  for (const dir of [toward, -toward]) {
    let kept = null;
    for (let s = 0.002; s <= 0.5; s += 0.002) {
      const l = l0 + dir * s;
      if (l < 0 || l > 1) break;
      const c = fromOklch([l, ...ch]), k = contrast(c, surface);
      if (k > WATERMARK.max) break;
      kept = c;
      if (k >= WATERMARK.aim) return c;
    }
    if (kept && contrast(kept, surface) >= WATERMARK.min) return kept;
  }
  return surface;  // (no surface in sRGB reaches here; the tests hold it)
}

// One side of the page from one piece ([body, top, glyph] materials) in one mode, on a board of [case, face].
function side(piece, mode, kase, face) {
  const [body, top, glyph] = piece.map(x => x.hex), lt = oklch(top)[0], lg = oklch(glyph)[0];
  const light = mode === "light", g = GROUND[mode];
  // the piece's paler color in light mode and its darker in dark mode gives the table its hue; the other is the writing
  // (the same lightness: the top gives the hue, the glyph writes)
  const [paper, writing] = lt === lg || (light ? lt > lg : lt < lg) ? [top, glyph] : [glyph, top];
  const [, hc, hh] = [paper, kase, face].map(oklch).find(c => c[1] >= 0.02) || [0, 0, 0];
  // the board's hue for the rubbing: the face's; where it is white, gray or black, the writing's, then the table's
  const [, rc, rh] = [face, writing, paper].map(oklch).find(c => c[1] >= 0.03) || [0, 0, 0];
  // the running text: the writing made calm (display type, the marks, keeps the writing itself)
  const quiet = calm(writing, CALM[mode]);
  const onAct = fit(top, body, FLOOR.ui);
  const at = gl => {
    const ground = fromOklch([gl, Math.min(hc, g.C), hh]), ground2 = fromOklch([gl + g.step, Math.min(hc, g.C), hh]);
    const colophon = mix(ground, kase, g.colophon);
    // a rubbing: the table a step toward the writing, in the board's hue, faint by construction
    const rubbing = watermark(ground, quiet, [Math.min(rc, light ? 0.04 : 0.03), rh]);
    // what the page's words sit on: the table, its alternate, the colophon, and a rubbing a word may cross
    const on = [ground, ground2, colophon, rubbing];
    const ink = fit(quiet, [ground, ground2, rubbing, [colophon, FLOOR.soft]], FLOOR.prose);
    return {
      ground, "ground-2": ground2, colophon, ink, "ink-soft": fit(mix(ink, ground, 0.4), on, FLOOR.soft),
      "mark-ink": fit(writing, on, FLOOR.display, FLOOR.ui), rubbing, edge: fit(mix(ink, ground, 0.6), [ground, ground2, colophon], FLOOR.display),
      // a button is the piece's rim: its body, written in its top's color, as the rim's readings are printed
      act: body, "on-act": onAct, "act-edge": fit(body, [ground, ground2], FLOOR.display), "act-hover": away(body, onAct, 0.06),
      // the readings and links' bronze and the red side's red: secondary text, at 5:1
      bronze: fit(BRAND.bronze[light ? 0 : 1], on, FLOOR.soft), red: fit(BRAND.red[light ? 0 : 1], on, FLOOR.soft),
    };
  };
  // the lightness that keeps the most of the board's true colors (the writing, calm, as ink and itself as marks, the
  // body as its own edge); the first of the list on a tie
  const kept = t => (t.ink === quiet) + (t["mark-ink"] === writing) + (t["act-edge"] === body);
  return g.L.map(at).reduce((best, t) => kept(t) > kept(best) ? t : best);
}

/** Every chrome token's color for a design's materials: {face: {token: hex}, light, dark, mat}. */
export function palette(m) {
  const face = m.board[1].hex, line = m.board[2].hex, kase = m.board[0].hex;
  // the slab's shade (popovers, menus, the play page's panels): the face a step away from its lines; its rubbing (and
  // the Build head's drawing): the face a step toward them, in a little of their hue (as the old 9 % of the lines was),
  // faint by construction. Only the mark at display size crosses one (the layout keeps every other word off them: the
  // readability pass proves it), so the lines' color holds 3:1 on it; the slab's other words hold their floors on the
  // face and its shade
  const onFace = fit(line, face, FLOOR.ui), lo = away(face, onFace, 0.1), rub = watermark(face, onFace, oklch(mix(face, onFace, 0.09)).slice(1));
  const slab = [face, lo];
  return {
    face: {
      face, "on-face": fit(line, [face, lo, [rub, FLOOR.display]], FLOOR.ui),
      // the slab's running text (a page head's lede, its note): its lines made calm; its secondary text
      "on-face-prose": fit(calm(line, calmFor(onFace, face)), slab, FLOOR.prose), "on-face-soft": fit(mix(line, face, 0.3), [...slab, [wash(face, onFace), FLOOR.ui]], FLOOR.soft),
      // pinyin and Jyutping on the slab: its lines warmed by the pieces' body, as the readings were bronze on brown
      reading: fit(mix(line, m.red[0].hex, 0.45), slab, FLOOR.soft), case: kase, "face-lo": lo, "face-rubbing": rub,
      // an outline control's edge on the slab, and the wash of a thing hovered or pressed on it and on its shade
      "face-edge": fit(mix(onFace, face, 0.35), [face, lo], FLOOR.display), "face-wash": wash(face, onFace), "face-lo-wash": wash(lo, onFace),
      // emphasis on the slab (the chosen stop, a hover, the focus ring): white or black, whichever reads more strongly on it
      // (where neither reads, the lines' own color, which does)
      "on-face-strong": ["#FFFFFF", "#000000"].filter(c => reads(c, [face, lo], FLOOR.ui)).sort((x, y) => contrast(y, face) - contrast(x, face))[0] ||
        fit(line, [face, lo], FLOOR.ui),
    },
    light: side(m.red, "light", kase, face), dark: side(m.black, "dark", kase, face), mat: MATS[m.board[1].line] || "basic",
  };
}

/** The chrome as CSS custom properties: the face's as colors, the page's as light-dark(light, dark), and how much of
 * the face's texture its color veils (--tex-damp). */
export function chrome(m) {
  const p = palette(m);
  return Object.fromEntries([...FACE_TOKENS.map(k => ["--" + k, p.face[k]]),
    ...PAGE_TOKENS.map(k => ["--" + k, `light-dark(${p.light[k]}, ${p.dark[k]})`]), ["--tex-damp", texDamp(p.face.face)]]);
}

/** Of black and white, the one that reads best on every surface given (the least of WCAG and both color-blind sights). */
export const extreme = bgs => {
  const worst = c => Math.min(...[].concat(bgs).map(s => [].concat(s)[0]).map(b => Math.min(contrast(c, b), cvdContrast(c, b, "protan"), cvdContrast(c, b, "deutan"))));
  return worst("#000000") >= worst("#FFFFFF") ? "#000000" : "#FFFFFF";
};

/**
 * Each pair of a palette as drawn: {where (face, light or dark), fg, bg, floor, wcag, protan, deutan, ok, reach}. A
 * pair is ok at its floor (WCAG, and 3:1 as a protanope and a deuteranope see it); or, where no color reads at the
 * token's floors on all its surfaces (neither black nor white does), when the token is whichever of them reads best
 * there (reach: true). And each watermark, with its contrast against what it lies on, ok within WATERMARK.
 */
export function audit(p) {
  const rows = [];
  for (const w of ["face", "light", "dark"]) {
    const t = p[w], pairs = PAIRS.filter(([where]) => where === (w === "face" ? "face" : "page"));
    for (const fg of [...new Set(pairs.map(r => r[1]))]) {
      const mine = pairs.filter(r => r[1] === fg), top = Math.max(...mine.map(r => r[3])), on = mine.map(r => [t[r[2]], r[3]]);
      const none = !reads("#000000", on, top) && !reads("#FFFFFF", on, top), reach = none && t[fg] === extreme(on);
      for (const [, , bg, floor] of mine) {
        const a = t[fg], b = t[bg], r = { where: w, fg, bg, floor, wcag: contrast(a, b), protan: cvdContrast(a, b, "protan"),
          deutan: cvdContrast(a, b, "deutan"), reach };
        rows.push({ ...r, ok: reach || (r.wcag >= floor && r.protan >= CVD_FLOOR && r.deutan >= CVD_FLOOR) });
      }
    }
    for (const [where, k, bg] of WATERMARKS.filter(([where]) => where === (w === "face" ? "face" : "page"))) {
      const c = contrast(t[k], t[bg]);
      rows.push({ where: w, fg: k, bg, floor: WATERMARK.min, wcag: c, watermark: true, ok: c >= WATERMARK.min && c <= WATERMARK.max });
    }
  }
  return rows;
}

// --- the mode: light is the red side, dark the black ----------------------------------------------------------------
// Planned for the bar's toggle (the two generals, a tap turns the piece over): the reader's choice is kept in
// localStorage "xq-mode" and applied by the head script before the first paint; with none, the system's.
export const MODE = "xq-mode";
/** The mode a page shows: the reader's choice where one is kept, else the system's. */
export const modeOf = (choice, prefersDark) => choice === "light" || choice === "dark" ? choice : prefersDark ? "dark" : "light";
/** Show the reader's choice: :root[data-theme] sets the color-scheme that picks each light-dark() pair (site.css); no
 * choice follows the system. */
export function applyMode(root, choice) {
  if (choice === "light" || choice === "dark") root.dataset.theme = choice; else delete root.dataset.theme;
}

// --- the look --------------------------------------------------------------------------------------------------------

/** The 2D roles of a design's materials, as CSS custom properties: each a slot's color as the 3D material has it, and
 * the marks' set for its field; and the chrome (chrome()), the whole site's colors from the board and its pieces. */
export function roles(m) {
  const field = m.board[1].hex, marks = marksFor(field);
  return {
    "--xq-body": m.board[0].hex, "--xq-field": field, "--xq-line": m.board[2].hex,
    "--xq-mark": marks.mark, "--xq-accent": marks.accent, "--xq-back": marks.back, "--xq-focus": marks.mark,
    "--xq-hit": rgba(marks.mark, 0.16), "--xq-hit2": rgba(marks.mark, 0.28),
    "--xq-red-disc": m.red[1].hex, "--xq-red-body": m.red[0].hex, "--xq-black-disc": m.black[1].hex, "--xq-black-body": m.black[0].hex,
    "--xq-red-glyph": m.red[2].hex, "--xq-black-glyph": m.black[2].hex,
    ...chrome(m),
  };
}

/**
 * The boards' look with no design (or the first theme, or "Show the original"): the studio's first theme, as the 3D
 * board shows it. {vars, cls, defs0}: the custom properties' values, which guide.css and play.css carry as their
 * fallbacks (and site.css as a standing piece's colors, and as its chrome tokens); the material class whose texture
 * materials.css gives the bare :root; and #xq-defs0, the filter that recolors a lineage tile, which the pages that show
 * tiles carry in their markup.
 */
export function defaultLook(studio, catalogue) {
  const t = studio.themes[0], m = materials({ colours: { board: t.board, red: t.red, black: t.black }, off: new Set() }, catalogue);
  return { vars: roles(m), cls: matClass(m), defs0: `<svg id="xq-defs0" width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>` +
    filter("xq-lin0", linMatrix(m)) + "</defs></svg>" };
}

/**
 * Everything a page needs to show a design, from the store's text: {v, key, custom, colours, off, vars, cls, defs}.
 * custom: the design differs from the site's own look (the note shows). vars: CSS custom properties for the 2D roles
 * and the chrome, only when its colors differ. cls: the root's classes (xq-theme when the colors differ; xq-tops-red,
 * xq-tops-black and xq-tiles where the guide's figures stay legible in them; xq-mat-<line>, the face's material;
 * xq-no-<feature> for each of the face's inscriptions, which every 2D board shows; xq-script-<id>, the board's script
 * where it isn't mixed, which every 2D board draws its face in: js/try-moves.js). defs: the SVG filter for the lineage
 * tiles.
 */
export function resolve(stored, studio, catalogue) {
  const design = parse(stored, studio, catalogue), d = differs(design, studio);
  const look = { v: VERSION, key: keyOf(stored), custom: d.colours || d.off || d.script, colours: d.colours, off: design ? [...design.off] : [],
    vars: {}, cls: "", defs: "" };
  if (!look.custom) return look;
  // the face's inscriptions left off leave every 2D board too (the studio's features printed on the face), and its
  // script is theirs (the head script paints the class before the first board is drawn)
  const face = new Set(studio.features.filter(f => f.where === "face").map(f => f.id));
  const cls = look.off.filter(id => face.has(id)).map(id => "xq-no-" + id);
  if (d.script) cls.push("xq-script-" + design.script);
  if (d.colours) {
    const m = materials(design, catalogue);
    look.vars = roles(m);
    // the guide's figures that teach (a top in a card, a lineage tile) follow the design only while their two colors
    // stay as legible as tests/test_studio.py holds a theme's inlays (3:1, on the catalog's own colors); a design
    // that hides them keeps the original's
    const byCode = new Map(catalogue.colours.map(e => [e.code, e])), raw = c => (byCode.get(c)?.hex || c).toUpperCase();
    const legible = (g, a, b) => contrast(raw(design.colours[g][a]), raw(design.colours[g][b])) >= 3;
    cls.unshift("xq-theme", ...[legible("red", 1, 2) && "xq-tops-red", legible("black", 1, 2) && "xq-tops-black",
      legible("board", 0, 1) && "xq-tiles"].filter(Boolean), matClass(m));
    look.defs = defs(m);
  }
  look.cls = cls.join(" ");
  return look;
}

// The filter: a lineage tile's luminance mapped between the design's two colors (the tray's floor is the body, the
// inlay slot 2). A piece is drawn, not filtered: its disc, glyph and rim take the roles' colors (piece.js).
const filter = (id, matrix) => `<filter id="${id}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${matrix}"/></filter>`;
const linMatrix = m => duotone(TONES.lineage.floor, TONES.lineage.form, m.board[0].hex, m.board[1].hex);
function defs(m) {
  return `<svg id="xq-defs" width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>` +
    filter("xq-lin", linMatrix(m)) + "</defs></svg>";
}

// --- in the page -----------------------------------------------------------------------------------------------------
// Everything below touches the page; start() runs it once.

// reading is js/saved.js's (read(), its cached look); writing is this module's own
const store = {
  set(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
};
const cachedLook = () => { const l = cached(); return l ? carried(l) : null; };

/** The studio writes through this: the design's text, and its resolved look for the next page's first paint. */
export function save(text, studio, catalogue) {
  store.set(STORE, text);
  store.set(LOOK, JSON.stringify(resolve(text, studio, catalogue)));
}

const ROOT_CLS = /(^|\s)xq-[a-z-]+/g;
let painted = null;
function paint(look, original) {
  const r = document.documentElement;
  const want = look && look.custom ? ["xq-saved", ...(original ? ["xq-orig"] : look.cls.split(" "))].filter(Boolean) : [];
  r.className = (r.className.replace(ROOT_CLS, "") + " " + want.join(" ")).trim();
  for (const k of [...r.style]) if (k.startsWith("--xq-") || CHROME.includes(k)) r.style.removeProperty(k);
  if (look && look.custom && !original) for (const [k, v] of Object.entries(look.vars)) r.style.setProperty(k, v);
  const old = document.getElementById("xq-defs");
  if (look && look.defs && !original) {
    if (!old || old.outerHTML !== look.defs) {
      if (old) old.remove();
      (document.body || r).insertAdjacentHTML("afterbegin", look.defs);
    }
  } else if (old) old.remove();
  painted = look && look.custom ? look : null;
}

export const state = { look: null, design: null, materials: null, studio: null, catalogue: null, original: false, applied: false };
let started = null;
const ROOTDIR = () => document.documentElement.dataset.root || "";
let data = null;
/** data/studio.json and bambu-pla.json, once a page needs them. */
export const load = () => data || (data = Promise.all(["studio.json", "bambu-pla.json"].map(f => fetch(ROOTDIR() + "data/" + f).then(r => r.json())))
  .then(([studio, catalogue]) => { state.studio = studio; state.catalogue = catalogue; return state; }));

function refresh(dispatch = true) {
  const { text: s, original } = read();
  state.original = original;
  let look = cachedLook();
  if (state.studio) {
    const fresh = resolve(s, state.studio, state.catalogue);
    if (s && JSON.stringify(fresh) !== JSON.stringify(look)) store.set(LOOK, JSON.stringify(fresh));
    look = fresh;
    state.design = parse(s, state.studio, state.catalogue);
    state.materials = state.design && look.colours ? materials(state.design, state.catalogue) : null;
  }
  if (look && look.custom && !state.studio && !data) load().then(() => refresh(), () => {});  // the 3D models need the data
  state.look = look && look.custom ? look : null;
  state.applied = !!state.look && !state.original;
  paint(state.look, state.original);
  if (dispatch) window.dispatchEvent(new CustomEvent("xqdesign:change", { detail: state }));
}

/**
 * Show a design on this page now and keep it, for the studio as each color is picked and for the bar's colorways: the
 * store's text (the studio's link) saved as the studio saves it ("Show the original" turned off when it changes the
 * design), its look cached for the next page's first paint, the
 * chrome and the 2D roles repainted, and "xqdesign:change" fired on the window (detail: state) for whatever is drawn
 * live (renders.js, viewer.js, play3d.js). Modules that only listen for a design saved in another tab get the same
 * storage event they wait for. Resolves with the state.
 */
export async function applyDesign(stored) {
  await load();
  // a design changed here (an edit in the studio, a colorway chosen) shows itself, even after "Show the original"
  if (keyOf(stored) !== keyOf(read().text)) store.set(ORIGINAL, null);
  save(stored, state.studio, state.catalogue);
  await start();
  window.dispatchEvent(new StorageEvent("storage", { key: STORE, newValue: stored }));
  return state;
}

/**
 * Keep the reader's list of designs (js/saved.js designs(): {on, list}), and tell this tab's listeners as another tab's
 * would be told. A design to show goes after it (applyDesign()): the list first, so a tab that hears the design hears
 * which of the reader's designs it is. Returns false when the store can't keep it (private mode, full).
 */
export function keepDesigns(s) {
  const text = JSON.stringify({ v: 2, on: s.on ?? null, list: s.list.map(e => ({ id: e.id, name: e.name ?? null, text: keyOf(e.text),
    ...(e.link ? { link: true } : {}) })) });
  try { localStorage.setItem(DESIGNS, text); } catch (e) { return false; }
  window.dispatchEvent(new StorageEvent("storage", { key: DESIGNS, newValue: text }));
  return true;
}

/** The reader's Custom design (one not kept in My designs) while another shows, for the look chip's Custom and the
 * studio's to bring back: its text, or null to forget it. */
export function keepOwn(text) { store.set(OWN, text); }

/**
 * Keep the list and show one of its designs (js/mydesigns.js: another chosen, the one you were on deleted, a link
 * arriving): the list, then the design as applyDesign() saves it ("Show the original" turned off for another design), in
 * one run, so no tab reads the one without the other; then this page repaints and every listener hears the design, as
 * applyDesign()'s do. With no text, the list alone. Resolves with the state.
 */
export async function showDesigns(s, text = null) {
  await load();
  if (text && keyOf(text) !== keyOf(read().text)) store.set(ORIGINAL, null);
  keepDesigns(s);
  if (!text) return state;
  save(text, state.studio, state.catalogue);
  await start();
  window.dispatchEvent(new StorageEvent("storage", { key: STORE, newValue: text }));
  return state;
}

/** A colorway chosen in the bar: shown at once, with "Show the original" turned off. */
export function use(stored) {
  store.set(ORIGINAL, null);
  return applyDesign(stored);
}

/**
 * Show the reader's design on this page: the cached look at once, then the design read afresh from the data (a
 * changed catalog, or a look not cached yet), and again whenever the studio changes it in another tab or the reader
 * turns it off or on. Resolves with the state once the data is in; "xqdesign:change" fires on the window after.
 */
export function start() {
  if (started) return started;
  refresh(false);
  onChange(() => refresh());
  // a page the back button restores as it was left: what another page changed since
  addEventListener("pageshow", e => { if (e.persisted) refresh(); });
  document.addEventListener("click", e => {
    const b = e.target.closest && e.target.closest(".xq-toggle");
    if (!b) return;
    store.set(ORIGINAL, state.original ? null : "1");
    refresh();
  });
  // the data, to read the design afresh: not for no design, nor for one whose cached look is the site's own (in this
  // version: the previous version's is read afresh and cached again)
  const c = cachedLook();
  started = (read().text && !(c && !c.custom && c.v === VERSION) ? load() : Promise.resolve(state)).then(() => { refresh(); return state; }, () => state);
  return started;
}
