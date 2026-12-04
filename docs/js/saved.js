// The reader's design as the studio saved it: the one place the site reads it (Alex, 2026-12-04: "make it an
// invariant that the Design page config is adopted everywhere it should be"). The studio (studio.js, through design.js
// save()) keeps the design the reader last made in localStorage "xq-studio", as its link's query string:
//   d=1&board=<case>.<face>.<lines>&red=<body>.<top>.<glyph>&black=…&off=<inscriptions left off>&tops=<set>&view=<piece>
// every color a Bambu product code or six hex digits; "xq-look", its look resolved for the first paint (design.js);
// "xq-original", "Show the original" (the design kept, the first theme and the oldest tops shown); "xq-own", the
// reader's own design while the bar shows a theme. Every module that shows the set reads the design here, through
// read() and its pure helpers, and follows it through onChange(); tests/design-everywhere.test.mjs fails any other
// script that reads the store (the head's inline script, which can import nothing, keeps its copy of the rules, held
// to these by tests/design.test.mjs). Tiny and pure but for read() and onChange(), so it loads with any page.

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
