// The reader's studio design, everywhere the site draws the set. The studio (studio.js) keeps the design the reader last
// made in localStorage "xq-studio", as the query string of its link: d=1&board=<slot 1>.<slot 2>.<slot 3>&red=…&black=…
// &off=<features left off>&view=…, each colour a Bambu product code or six hex digits. This module reads it, resolves
// it into colours by role, and applies them:
// - the 2D drawings (try-moves.js boards and diagrams, the guide's board, piece tops and lineage tiles) take CSS custom
//   properties on the root (--xq-field, --xq-line, …), and SVG filters that recolour the rendered top and lineage images
//   (their luminance mapped between the design's two colours, so the traced outlines and their edges stay exactly as
//   rendered). A 2D board is the 3D board seen from above: every role is a slot's colour as the 3D material has it.
//   Without a design the boards show the studio's first theme, as the 3D board does: the fallbacks in guide.css and
//   play.css, and the filters in the guide's and the play page's static #xq-defs0, are defaultLook() (a test holds it);
// - the 3D models (viewer.js) take one material per filament slot, with the studio's finish per Bambu line.
// A design that matches the studio's first theme with nothing left off is no design: no note, no root classes, no
// custom properties (the fallbacks already draw it). Resolving needs data/studio.json and bambu-pla.json, so
// the resolved look is cached in localStorage "xq-look" for the next page's first paint (the inline script in each
// page's head, and try-moves.js lookNow() for the play page, apply it before anything is drawn). "xq-original" set means the
// reader chose "Show the original": the design is kept, and the site shows the first theme until they choose again.
// Nothing here runs on import: the pure functions are tested in node (tests/design.test.mjs), and pages call start().

export const STORE = "xq-studio", LOOK = "xq-look", ORIGINAL = "xq-original";
export const VERSION = 1;  // of the cached look; a different one is computed afresh
export const GROUPS = ["board", "red", "black"];
// how each line's plastic catches the light: [roughness, metalness]; a custom colour prints like PLA Basic. The studio's
// own table (studio.js FINISH), as board3d.js's is: tests/design.test.mjs holds all three equal.
export const FINISH = { "PLA Basic": [0.5, 0], "PLA Matte": [0.88, 0], "PLA Silk": [0.3, 0.3], "PLA Silk+": [0.26, 0.35],
  "PLA Metal": [0.36, 0.55], "PLA Wood": [0.82, 0], "PLA Marble": [0.68, 0], "PLA Sparkle": [0.42, 0.2], "PLA Galaxy": [0.42, 0.2] };
// Bambu lists its whites as #FFFFFF and its blacks as #000000; no plastic is that pure, so the site softens them
export const SOFT = { "#FFFFFF": "#F1EEE8", "#000000": "#1E1D1C" };

// The rendered images' own two tones (src/glyphs.py preview(); src/site_assets.py resizes them): a red top's off-white
// disc and black glyph, a black top's black disc and off-white glyph, a lineage tile's floor and inlay. [r, g, b]
export const TONES = {
  red: { disc: [225, 222, 214], glyph: [20, 20, 20] },
  black: { disc: [40, 40, 40], glyph: [235, 232, 224] },
  lineage: { floor: [211, 183, 167], form: [90, 62, 20] },
};
// The move marks, by contrast against the field: the site's own light set (guide.css) on a dark field, a dark one on a
// pale field. `back` is the disc behind a cross and the gap round the chosen piece.
export const MARKS = {
  light: { mark: "#efe4cf", accent: "#dcb873", back: "#2e1a0a" },
  dark: { mark: "#1f1810", accent: "#5c3d0a", back: "#f4ede1" },
};

// --- reading the store ---------------------------------------------------------------------------------------------

/** The store's text without its view (the studio rewrites view= at every piece it shows): what a look is keyed by. */
export const keyOf = s => String(s || "").replace(/^#/, "").split("&").filter(p => p.indexOf("view=")).join("&");

/**
 * The design in a store's text, read as the studio's own decode() does: {colours: {board: [3 codes or #hex], red,
 * black}, off: Set of feature ids}, or null when there is none (no text, or not the studio's d=1). A group that can't
 * be read falls back to the first theme's.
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
  return { colours, off: new Set((p.get("off") || "").split(".").filter(id => ids.includes(id))) };
}

/** How a design differs from the site's own look: {colours, off}, each true when it differs. */
export function differs(design, studio) {
  if (!design) return { colours: false, off: false };
  const theme = studio.themes[0];
  return { colours: GROUPS.some(g => design.colours[g].some((c, i) => c !== theme[g][i])), off: design.off.size > 0 };
}

/** A colour of the design as the site shows it: {hex (softened), line, roughness, metalness}. */
export function material(c, byCode) {
  const e = byCode.get(c), raw = (e ? e.hex : c).toUpperCase(), [roughness, metalness] = FINISH[e?.line] || FINISH["PLA Basic"];
  return { hex: SOFT[raw] || raw, line: e ? e.line : null, roughness, metalness };
}

/** Every slot's material: {board: [slot 1, 2, 3], red, black}. */
export function materials(design, catalogue) {
  const byCode = new Map(catalogue.colours.map(e => [e.code, e]));
  return Object.fromEntries(GROUPS.map(g => [g, design.colours[g].map(c => material(c, byCode))]));
}

/**
 * Which slot's colour a mesh of the models wears ({group, slot}, slot 1–3), or null for a mesh the studio doesn't
 * colour, by its name (render/export_glb.py names each after its STL), as the studio's role() and dress() do: an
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

// --- colour arithmetic -----------------------------------------------------------------------------------------------
const rgb = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
/** WCAG relative luminance of a #rrggbb colour. */
export const luminance = hex => { const [r, g, b] = rgb(hex); return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); };
/** WCAG contrast ratio of two #rrggbb colours (1–21). */
export const contrast = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const rgba = (hex, a) => `rgba(${rgb(hex).join(",")},${a})`;

/**
 * The marks for a field colour: the set whose mark and accent stand out more against it, each at least 3:1 (an accent
 * that can't becomes the mark itself; the marks are told apart by shape, never by colour).
 */
export function marksFor(field) {
  const k = contrast(MARKS.light.mark, field) >= contrast(MARKS.dark.mark, field) ? "light" : "dark", s = MARKS[k];
  return { set: k, mark: s.mark, accent: contrast(s.accent, field) >= 3 ? s.accent : s.mark, back: s.back };
}

/**
 * An feColorMatrix that maps an image of two tones onto two colours: each pixel's luminance (Rec. 709 weights on the
 * sRGB values, as the filter sees them with color-interpolation-filters="sRGB") placed between the tones' and the
 * colour taken the same distance between the two targets. Edges, antialiased between the tones, stay antialiased.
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

// --- the look --------------------------------------------------------------------------------------------------------

/** The 2D roles of a design's materials, as CSS custom properties: each a slot's colour as the 3D material has it, and
 * the marks' set for its field. */
export function roles(m) {
  const field = m.board[1].hex, marks = marksFor(field);
  return {
    "--xq-body": m.board[0].hex, "--xq-field": field, "--xq-line": m.board[2].hex,
    "--xq-mark": marks.mark, "--xq-accent": marks.accent, "--xq-back": marks.back, "--xq-focus": marks.mark,
    "--xq-hit": rgba(marks.mark, 0.16), "--xq-hit2": rgba(marks.mark, 0.28),
    "--xq-red-disc": m.red[1].hex, "--xq-red-body": m.red[0].hex, "--xq-black-disc": m.black[1].hex, "--xq-black-body": m.black[0].hex,
    "--xq-red-glyph": m.red[2].hex, "--xq-black-glyph": m.black[2].hex,
  };
}

/**
 * The boards' look with no design (or the first theme, or "Show the original"): the studio's first theme, as the 3D
 * board shows it. {vars, defs0}: the custom properties' values, which guide.css and play.css carry as their fallbacks,
 * and #xq-defs0, the filters that recolour a board's tops, which the guide and the play page carry in their markup.
 */
export function defaultLook(studio, catalogue) {
  const t = studio.themes[0], m = materials({ colours: { board: t.board, red: t.red, black: t.black }, off: new Set() }, catalogue);
  return { vars: roles(m), defs0: `<svg id="xq-defs0" width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>` +
    filter("xq-top0-red", topMatrix(m, "red")) + filter("xq-top0-black", topMatrix(m, "black")) + "</defs></svg>" };
}

/**
 * Everything a page needs to show a design, from the store's text: {v, key, custom, colours, off, vars, cls, defs}.
 * custom: the design differs from the site's own look (the note shows). vars: CSS custom properties for the 2D roles,
 * only when its colours differ. cls: the root's classes (xq-theme when the colours differ; xq-tops-red, xq-tops-black
 * and xq-tiles where the guide's figures stay legible in them; xq-no-<feature> for each of the face's inscriptions,
 * which every 2D board shows). defs: the SVG filters for the tops (on a board and in a card) and the lineage tiles.
 */
export function resolve(stored, studio, catalogue) {
  const design = parse(stored, studio, catalogue), d = differs(design, studio);
  const look = { v: VERSION, key: keyOf(stored), custom: d.colours || d.off, colours: d.colours, off: design ? [...design.off] : [],
    vars: {}, cls: "", defs: "" };
  if (!look.custom) return look;
  // the face's inscriptions left off leave every 2D board too (the studio's features printed on the face)
  const face = new Set(studio.features.filter(f => f.where === "face").map(f => f.id));
  const cls = look.off.filter(id => face.has(id)).map(id => "xq-no-" + id);
  if (d.colours) {
    const m = materials(design, catalogue);
    look.vars = roles(m);
    // the guide's figures that teach (a top in a card, a lineage tile) follow the design only while their two colours
    // stay as legible as tests/test_studio.py holds a theme's inlays (3:1, on the catalogue's own colours); a design
    // that hides them keeps the original's
    const byCode = new Map(catalogue.colours.map(e => [e.code, e])), raw = c => (byCode.get(c)?.hex || c).toUpperCase();
    const legible = (g, a, b) => contrast(raw(design.colours[g][a]), raw(design.colours[g][b])) >= 3;
    cls.unshift("xq-theme", ...[legible("red", 1, 2) && "xq-tops-red", legible("black", 1, 2) && "xq-tops-black",
      legible("board", 0, 1) && "xq-tiles"].filter(Boolean));
    look.defs = defs(m);
  }
  look.cls = cls.join(" ");
  return look;
}

// The filters: a top's or a tile's luminance mapped between the design's two colours. A piece on a board takes its
// top's filter on its image, and its rim is a circle of its own in the body's colour (--xq-red-body, --xq-black-body),
// over the disc's outer band: the 2D board is the 3D board seen from above.
const filter = (id, matrix) => `<filter id="${id}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${matrix}"/></filter>`;
const topMatrix = (m, side) => duotone(TONES[side].glyph, TONES[side].disc, m[side][2].hex, m[side][1].hex);
function defs(m) {
  return `<svg id="xq-defs" width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>` +
    filter("xq-top-red", topMatrix(m, "red")) + filter("xq-top-black", topMatrix(m, "black")) +
    filter("xq-lin", duotone(TONES.lineage.floor, TONES.lineage.form, m.board[0].hex, m.board[1].hex)) + "</defs></svg>";
}

// --- in the page -----------------------------------------------------------------------------------------------------
// Everything below touches the page; start() runs it once.

const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
};
const cachedLook = () => {
  const s = store.get(STORE);
  if (!s) return null;
  try {
    const l = JSON.parse(store.get(LOOK) || "null");
    return l && l.v === VERSION && l.key === keyOf(s) ? l : null;
  } catch (e) { return null; }
};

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
  for (const k of [...r.style]) if (k.startsWith("--xq-")) r.style.removeProperty(k);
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
  const s = store.get(STORE);
  state.original = !!store.get(ORIGINAL);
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
 * Show the reader's design on this page: the cached look at once, then the design read afresh from the data (a
 * changed catalogue, or a look not cached yet), and again whenever the studio changes it in another tab or the reader
 * turns it off or on. Resolves with the state once the data is in; "xqdesign:change" fires on the window after.
 */
export function start() {
  if (started) return started;
  refresh(false);
  addEventListener("storage", e => { if (e.key === STORE || e.key === LOOK || e.key === ORIGINAL || e.key === null) refresh(); });
  document.addEventListener("click", e => {
    const b = e.target.closest && e.target.closest(".xq-toggle");
    if (!b) return;
    store.set(ORIGINAL, state.original ? null : "1");
    refresh();
  });
  // the data, to read the design afresh: not for no design, nor for one whose cached look is the site's own
  const c = cachedLook();
  started = (store.get(STORE) && !(c && !c.custom) ? load() : Promise.resolve(state)).then(() => { refresh(); return state; }, () => state);
  return started;
}
