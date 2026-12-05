// The reader's design as the studio saved it: the one place the site reads it (Alex, 2026-12-04: "make it an
// invariant that the Design page config is adopted everywhere it should be"). The studio (studio.js, through design.js
// save()) keeps the design the reader last made in localStorage "xq-studio", as its link's query string:
//   d=1&board=<case>.<face>.<lines>&red=<body>.<top>.<glyph>&black=…&off=<inscriptions left off>&tops=<set>
//   &script=<the board's script>&view=<piece>
// every color a Bambu product code or six hex digits; "xq-look", its look resolved for the first paint (design.js);
// "xq-original", "Show the original" (the design kept, the first theme and the oldest tops shown); "xq-own", the
// reader's own design while the bar shows a theme. Every module that shows the set reads the design here, through
// read() and its pure helpers, and follows it through onChange(); tests/design-everywhere.test.mjs fails any other
// script that reads the store (the head's inline script, which can import nothing, keeps its copy of the rules, held
// to these by tests/design.test.mjs). Tiny and pure but for read(), designs() and the two listeners, so it loads with
// any page. And "xq-designs", the reader's designs (My designs, below): which of them the site shows.

export const STORE = "xq-studio", LOOK = "xq-look", ORIGINAL = "xq-original", OWN = "xq-own";
// the sets of characters on the tops (js/tops.js SETS, the studio's: data/studio.json tops.sets), the oldest the default
export const TOPS_SETS = ["oldest", "bronze", "seal", "modern"];
// the version of the cached look (design.js VERSION) and the one before, which a first paint still shows
export const LOOK_V = 3, LOOK_PREV = 2;

const local = () => { try { return typeof localStorage !== "undefined" ? localStorage : null; } catch (e) { return null; } };
/** What the store holds: {text: the design's link text or null, original: "Show the original" on, look: the cached
 * look (parsed) or null, own: the reader's own design while a theme shows}. A storage that throws holds nothing. */
export function read(storage = local()) {
  try {
    if (!storage) return { text: null, original: false, look: null, own: null };
    const text = storage.getItem(STORE);
    let look = null;
    try { look = text ? JSON.parse(storage.getItem(LOOK) || "null") : null; } catch (e) { /* corrupt: none */ }
    return { text, original: !!storage.getItem(ORIGINAL), look, own: storage.getItem(OWN) };
  } catch (e) { return { text: null, original: false, look: null, own: null }; }
}
const params = text => new URLSearchParams(String(text || "").replace(/^#/, ""));
/** The store's text without its view (the studio rewrites view= at every piece it shows): what a look is keyed by. */
export const keyOf = s => String(s || "").replace(/^#/, "").split("&").filter(p => p.indexOf("view=")).join("&");
/** The set a design's text carries on its tops: its tops= for d=1, else (none, or unknown) the oldest. */
export const topsOf = text => { const p = params(text), v = p.get("d") === "1" && p.get("tops"); return TOPS_SETS.includes(v) ? v : "oldest"; };
/** The set the site shows on the tops: the saved design's, or the oldest under "Show the original" or with none. */
export const readerSet = (storage = local()) => { const r = read(storage); return !r.text || r.original ? "oldest" : topsOf(r.text); };
/** The design's text as the site shows it: none under "Show the original" (the first theme, the oldest tops). */
export const shownText = (storage = local()) => { const r = read(storage); return r.original ? null : r.text; };
/** The cached look of the design saved, as a first paint may show it (this version's or the one before), or null. */
export function cachedLook(storage = local()) {
  const r = read(storage), l = r.look;
  return l && (l.v === LOOK_V || l.v === LOOK_PREV) && l.key === keyOf(r.text) ? l : null;
}
/**
 * Whether a saved design needs design.js: any but one whose cached look, of this version, is the site's own (the studio
 * saves its first theme the moment it opens, so a reader who has only looked at the studio needs nothing more).
 */
export const wanted = (storage = local()) => {
  const r = read(storage), l = r.look;
  return !!r.text && !(l && l.v === LOOK_V && !l.custom && l.key === keyOf(r.text));
};
// the scripts of the words on the board's face (data/studio.json scripts: the river, the palace and the table talk):
// mixed, the released board's and the default; hans, Simplified Mandarin; hant, Traditional Mandarin; yue, Traditional
// Cantonese (Alex, 2026-12-04)
export const SCRIPTS = ["mixed", "hans", "hant", "yue"];
/** The script a design's text carries on the board's face: its script= for d=1, else (none, or unknown) mixed, so old
 * links and saved designs keep the released board. */
export const scriptOf = text => { const p = params(text), v = p.get("d") === "1" && p.get("script"); return SCRIPTS.includes(v) ? v : "mixed"; };
/** The script the site shows on the board's face: the saved design's, or mixed under "Show the original" or with none. */
export const readerScript = (storage = local()) => { const r = read(storage); return !r.text || r.original ? "mixed" : scriptOf(r.text); };
/** A still's picture in a set of tops: drawn again in each set it names (data-sets, "bronze seal modern":
 * src/story_posters.py --tops), img/story/<set>/s4.webp for img/story/s4.webp; its own for the oldest, or one it isn't
 * drawn in. */
export const inSet = (src, sets, set) => set !== "oldest" && String(sets || "").split(" ").includes(set) ? String(src).replace(/([^/]+\.webp)$/, `${set}/$1`) : src;
/** Whether the site shows a design of the reader's own now: its cached look differs from the site's and the original isn't on. */
export const custom = (storage = local()) => { const l = cachedLook(storage); return !!(l && l.custom) && !read(storage).original; };
/** Call fn(event) whenever the design saved changes: in another tab (the storage event), or here (design.js fires a
 * storage event of its own as it shows one). Returns the listener, for removeEventListener("storage", it). */
export function onChange(fn) {
  const it = e => { if (!e.key || e.key === STORE || e.key === ORIGINAL || e.key === LOOK) fn(e); };
  addEventListener("storage", it);
  return it;
}

// --- My designs (Alex, 2026-12-04: "make the design page be able to save multiple configurations") -----------------
// The reader's designs, in localStorage "xq-designs": {v: 2, on: the id of the one the site shows, or null when it
// shows a theme or a design the reader hasn't kept (Custom: a link's, or one changed from a theme), list: [{id, name
// (the reader's own words, or null for a name the site gives it in the page's language), text (its link text, without
// view=, as last saved), link (true for one first kept from a link)}]}. The one the site shows stays "xq-studio", so
// every page, the head scripts and Build follow it as before; the list says which of the reader's designs it is, and
// keeps each as saved. Unsaved changes first (Alex, 2026-12-04): a change made to the one you're on shows at once,
// everywhere, and stays unsaved until Save; it is the design the site shows ("xq-studio"), so a reload or another tab
// keeps it, and designs() says so (modified). Read here alone (tests/design-everywhere.test.mjs); js/mydesigns.js and
// the bar change it, through design.js keepDesigns().
export const DESIGNS = "xq-designs", MAX_DESIGNS = 20, NAME_MAX = 40;
const isDesign = text => /^d=1(&|$)/.test(keyOf(text));
/** A name as the list keeps it: plain text on one line, its spaces collapsed, trimmed, at most NAME_MAX characters (by
 * code point, so a character outside the BMP is never cut in half); "" for none. */
export const cleanName = s => Array.from(String(s ?? "").normalize("NFC").replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ")
  .replace(/\s+/g, " ").trim()).slice(0, NAME_MAX).join("").trim();
/** The list as stored, made sound: entries with an id and a design, each id once, at most MAX_DESIGNS, names clean;
 * null when there is none or it can't be read. */
function tidy(raw) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.list)) return null;
  const seen = new Set(), list = [];
  for (const e of raw.list) {
    if (!e || typeof e.id !== "string" || !e.id || seen.has(e.id) || typeof e.text !== "string" || !isDesign(e.text)) continue;
    seen.add(e.id);
    const name = typeof e.name === "string" ? cleanName(e.name) : "";
    list.push({ id: e.id, name: name || null, text: keyOf(e.text), ...(e.link ? { link: true } : {}) });
    if (list.length === MAX_DESIGNS) break;
  }
  return { on: seen.has(raw.on) ? raw.on : null, list, v: raw.v === 2 ? 2 : 1 };
}
/**
 * The reader's designs: {on, list, kept, modified}. kept: the list is stored; before it is (a reader who had one design
 * before My designs), the design the site shows is its one entry, "1", unnamed (js/mydesigns.js mine() leaves out one
 * that is just a theme). modified: the design the site shows is the one `on` names with changes not saved into it.
 * A list of version 1 (My designs' first days, when every change was kept in the one you were on) is read as saved up
 * to the design the site shows, as it was then; the next write makes it version 2. Whatever shows another whole design
 * (a theme, another of the reader's, a link) names it, or none, first (js/mydesigns.js leave()).
 */
export function designs(storage = local()) {
  const none = { on: null, list: [], kept: false, modified: false };
  try {
    if (!storage) return none;
    const text = storage.getItem(STORE), key = text && isDesign(text) ? keyOf(text) : null;
    let s = null;
    try { s = tidy(JSON.parse(storage.getItem(DESIGNS) || "null")); } catch (e) { /* unreadable: as if none */ }
    if (!s) return key ? { on: "1", list: [{ id: "1", name: null, text: key }], kept: false, modified: false } : none;
    const i = s.list.findIndex(e => e.id === s.on), { v, ...rest } = s;
    if (key && i >= 0 && v === 1) rest.list[i] = { ...rest.list[i], text: key };
    return { ...rest, kept: v === 2 ? true : "v1", modified: !!key && i >= 0 && rest.list[i].text !== key };
  } catch (e) { return none; }
}
/** Call fn(event) when the list changes (a design kept, renamed, deleted, or another chosen) in another tab, or here
 * (design.js keepDesigns() fires one too). The site's own repaint needs none of it: onChange() hears the design. */
export function onDesigns(fn) {
  const it = e => { if (!e.key || e.key === DESIGNS) fn(e); };
  addEventListener("storage", it);
  return it;
}
