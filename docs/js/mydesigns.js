// My designs (Alex, 2026-12-04: "make the design page be able to save multiple configurations"; and in the look chip,
// "your saved designs with their names… If it's just an unsaved ad hoc design… It should just show custom one"). The
// reader keeps designs of their own, by name. The site shows one design (localStorage "xq-studio", as before: every
// page, Build's downloads and the other tabs follow it), and the list ("xq-designs", read only by js/saved.js designs())
// says which of the reader's it is, or none: a theme, or Custom, a design not kept (one changed from a theme, or a
// link's), which "xq-own" holds while another shows so the look chip's Custom brings it back.
// - Showing another whole design (a theme, + New design, another of the reader's, Custom, a link) never writes over one of
//   the reader's: the list stops naming the one you were on first (leave()), so it keeps what it was.
// - Unsaved changes first (Alex, 2026-12-04): a change made in the studio to a part (a color, an inscription, the tops)
//   of one of yours shows at once, everywhere, and leaves that design as saved until Save (Revert puts it back on show;
//   Save a copy keeps the changed one as a new design). It is marked, on Design and in the look chip, and survives a
//   reload or another tab (it is the design the site shows; designs() says modified). Showing another whole design with
//   changes unsaved asks first, in the page: Save, Discard or Cancel (guard()). On a theme, a change makes Custom.
// - A link that is one of the reader's shows that one; any other shows as Custom, with Save to My designs.
// The model is pure and tested in node (tests/mydesigns.test.mjs); start() is the Design page's list, beside the link
// line under the stage; the look chip (js/bar.js) lists the same designs among the colorways.
import * as D from "./design.js?v=d923e2393d";
import { MAX_DESIGNS, NAME_MAX, cleanName, designs, keyOf, onChange, onDesigns, read, topsOf } from "./saved.js?v=98dd680ec6";
export { MAX_DESIGNS, NAME_MAX, cleanName, designs };

// --- the model --------------------------------------------------------------------------------------------------------
// A state is designs()' {on, list}; each function returns a new one (or null where it can't), and design.js
// keepDesigns() keeps it. The studio's data (studio.json, bambu-pla.json) tells a theme.

/** The next entry's id: one more than the highest. */
export const nextId = s => String(1 + Math.max(0, ...s.list.map(e => parseInt(e.id, 10) || 0)));
/** Whether the list holds as many as it may. */
export const full = s => s.list.length >= MAX_DESIGNS;
const at = (s, id) => s.list.findIndex(e => e.id === id);

/** A design kept as a new entry, after `after` (else at the end), and the one you're on (unless go is false); null when
 * the list is full. */
export function keep(s, text, { name = null, link = false, after = null, go = true } = {}) {
  if (full(s)) return null;
  const e = { id: nextId(s), name: cleanName(name) || null, text: keyOf(text), ...(link ? { link: true } : {}) };
  const list = [...s.list], i = after === null ? -1 : at(s, after);
  list.splice(i < 0 ? list.length : i + 1, 0, e);
  return { ...s, on: go ? e.id : s.on, list };
}
/** Another of the reader's designs, to show: {state, text}; null for an id the list hasn't. */
export function choose(s, id) {
  const e = s.list.find(x => x.id === id);
  return e ? { state: { ...s, on: id }, text: e.text } : null;
}
/** A design renamed in the reader's words (cleaned); none gives it back the name the site gives. */
export function rename(s, id, name) {
  if (at(s, id) < 0) return null;
  return { ...s, list: s.list.map(e => e.id === id ? { ...e, name: cleanName(name) || null } : e) };
}
/** A name changed by the reader where it is shown (`shown`, the name the entry shows now): renamed, or null when it is
 * that name still (put away untouched, a name the site gives is never frozen into the reader's own words). */
export function renamed(s, id, name, shown) {
  return cleanName(name) === cleanName(shown) ? null : rename(s, id, name);
}
/** A name the reader hasn't given yet: the name itself, else with " 2", " 3"… */
export function unique(s, name) {
  const taken = new Set(s.list.map(e => e.name).filter(Boolean)), base = cleanName(name);
  if (!taken.has(base)) return base;
  const stem = Array.from(base).slice(0, 36).join("").trim();
  for (let k = 2; ; k++) if (!taken.has(`${stem} ${k}`)) return `${stem} ${k}`;
}
/** A copy of a design, right after it, and the one you're on: a name the reader gave, numbered; none, none (the site
 * numbers the names it gives). Its design is `text` (the one shown, its unsaved changes and all), else the saved one;
 * the original keeps what it was saved as. Null when the list is full. */
export function copy(s, id, text = null) {
  const e = s.list.find(x => x.id === id);
  return e ? keep(s, text || e.text, { name: e.name ? unique(s, e.name) : null, link: e.link, after: id }) : null;
}
/** Save: the design shown (`text`, its changes) kept in the one you're on; null when you're on none. */
export function saved(s, text) {
  return s.on && at(s, s.on) >= 0 ? { ...s, list: s.list.map(e => e.id === s.on ? { ...e, text: keyOf(text) } : e) } : null;
}
/** Revert: the one you're on as it was saved, to show again ({state, text}); null when you're on none. */
export function revert(s) {
  const e = s.on && s.list.find(x => x.id === s.on);
  return e ? { state: s, text: e.text } : null;
}
/**
 * A design deleted: {state, text}. Deleting the one you're on moves you to its neighbor (the next, else the one before)
 * and gives its text, which the site then shows; the only one, none: the site goes on showing it, kept by no one
 * (Custom, or its theme). Another, text null. Null for an id the list hasn't.
 */
export function remove(s, id) {
  const i = at(s, id);
  if (i < 0) return null;
  const list = s.list.filter(e => e.id !== id);
  if (s.on !== id || !list.length) return { state: { ...s, on: s.on === id ? null : s.on, list }, text: null };
  const next = list[Math.min(i, list.length - 1)];
  return { state: { ...s, on: next.id, list }, text: next.text };
}
/** A new design (Alex, 2026-12-04: "Just make a new design you can just use a plus"): the studio's first theme, every
 * inscription on, the oldest tops, the board's words in mixed script, as the set was released. */
export const fresh = studio => D.withTheme(null, studio.themes[0]);
/** A design arriving by a link (or a cog's, js/bar.js: `id` the entry it names, or "custom"): when it is one of the
 * reader's (its view aside), that one; else none, Custom. The reader's designs keep what they were. */
export function arrive(s, text, id = null) {
  const k = keyOf(text), hit = s.list.find(e => e.id === id && e.text === k) || s.list.find(e => e.text === k);
  return { ...s, on: hit ? hit.id : null };
}
/** Whether a design is exactly one of the studio's themes: its colors, nothing left off, the oldest tops, the board in
 * the released board's mixed script. */
export function exact(text, studio, catalogue) {
  const d = D.parse(text, studio, catalogue);
  return !!d && D.themeOf(d, studio) !== null && !d.off.size && topsOf(text) === "oldest" && d.script === "mixed";
}
/** The list as the site shows it: before it is kept, the reader's one design (designs()' "1") only when it is their own,
 * not just a theme (the studio saves its first theme the moment it opens). */
export const mine = (s, studio, catalogue) =>
  !s.kept && s.list.length && exact(s.list[0].text, studio, catalogue) ? { on: null, list: [], kept: false, modified: false } : s;
/** What the site shows (text): {kind: "saved", id} one of the reader's; {kind: "theme", id} one of the studio's themes'
 * colors (as the look chip marks a colorway); {kind: "custom"} any other. */
export function where(s, text, studio, catalogue) {
  if (s.on) return { kind: "saved", id: s.on };
  const d = D.parse(text, studio, catalogue), th = d && D.themeOf(d, studio);
  return th ? { kind: "theme", id: th } : { kind: "custom" };
}
/** Before the site shows another whole design: {state: the list naming none, own: the design shown when it is Custom
 * (kept as "xq-own" while another shows), else null}. With keepChanges, one of yours with unsaved changes is kept as
 * Custom too (a link arriving asks nothing, and loses nothing); otherwise its changes were saved or discarded first. */
export function leave(s, text, studio, catalogue, keepChanges = false) {
  const custom = where(s, text || "", studio, catalogue).kind === "custom";
  return { state: { ...s, on: null }, own: text && (custom || (keepChanges && s.modified)) ? keyOf(text) : null };
}
/** The name the site gives an entry the reader hasn't named: its theme's when it is exactly a theme, else words.mine
 * ("My design"), or words.shared ("Shared design") for one first kept from a link. */
export function givenName(e, studio, catalogue, words) {
  const d = D.parse(e.text, studio, catalogue), id = exact(e.text, studio, catalogue) && D.themeOf(d, studio);
  const th = id && studio.themes.find(x => x.id === id);
  return th ? words.theme(th) : e.link ? words.shared : words.mine;
}
/** Each entry's name as shown (a Map, id to name): the reader's, else the one given (given(entry)), numbered where an
 * earlier entry shows the same. */
export function shownNames(s, given) {
  const out = new Map(), seen = new Map();
  for (const e of s.list) {
    const base = e.name || given(e), k = (seen.get(base) || 0) + 1;
    seen.set(base, k);
    out.set(e.id, e.name || k === 1 ? base : `${base} ${k}`);
  }
  return out;
}
/** The Design page at one design, for a cog (js/bar.js): its link, and the entry it is (#…&my=<id>; the studio reads it
 * and leaves it off the address). */
export const studioAt = (root, text, id = null) => `${root}studio.html#${keyOf(text)}${id ? `&my=${encodeURIComponent(id)}` : ""}`;
/** Whether an address is the cog of the design you're on (its my= names it): the Design page opens on it as shown, its
 * unsaved changes and all, never its saved text over them. */
export const cogOnShown = (hash, s = designs()) => { const id = linkOf(hash)[1]; return !!id && id !== "custom" && s.on === id; };
/** A link's text and the entry it names: [text without my=, id or null]. */
export function linkOf(hash) {
  const parts = String(hash || "").replace(/^#/, "").split("&"), my = parts.find(p => p.startsWith("my="));
  return [parts.filter(p => !p.startsWith("my=")).join("&"), my ? decodeURIComponent(my.slice(3)) : null];
}

// --- writing: the list first, then the design --------------------------------------------------------------------------

/** Show another whole design: the one you were on left as it was saved (Custom kept as "xq-own"; unsaved changes too,
 * with keepChanges), then `next(state)` ({state, text}) shown, the list first. Unsaved changes are the caller's to ask
 * about first (guard()). */
export async function go(next, keepChanges = false) {
  await D.load();
  const { studio, catalogue } = D.state, s = mine(designs(), studio, catalogue), l = leave(s, read().text, studio, catalogue, keepChanges);
  const r = next(l.state, s);
  if (!r) return null;
  if (l.own && keyOf(r.text) !== l.own) D.keepOwn(l.own);
  await D.showDesigns(r.state, r.text);
  return r;
}
/** The site's Custom: the design shown when it is one (where().kind), else the one kept while another shows. */
export const customText = (s, studio, catalogue) => {
  const cur = read().text;
  return cur && where(s, cur, studio, catalogue).kind === "custom" ? keyOf(cur) : read().own;
};

// --- on the Design page -----------------------------------------------------------------------------------------------
let o = null;  // the studio's: {studio, catalogue, t, fill, esc, themeName, status}
let fromLink = false;  // this page opened (or was given) a link the reader hasn't kept: the line says so
const $ = id => document.getElementById(id);
const say = (msg, ms = 4000) => { if (o) o.status(msg, ms); };
const words = () => ({ mine: o.t("My design"), shared: o.t("Shared design"), theme: o.themeName });
const now = () => mine(designs(), o.studio, o.catalogue);
const nameOf = (s, id) => shownNames(s, e => givenName(e, o.studio, o.catalogue, words())).get(id);
const fullSaid = () => o.fill(o.t("My designs holds {n}. Delete one to keep another."), { n: MAX_DESIGNS });

/** A design's picture: its case round its face and lines, and each side's piece, its top in its body. */
export function swatch(text, studio, catalogue) {
  const d = text && D.parse(text, studio, catalogue);
  if (!d) return "";
  const m = D.materials(d, catalogue), [b, r, k] = [m.board, m.red, m.black].map(g => g.map(x => x.hex));
  const piece = (x, y, c) => `<circle class="o" cx="${x}" cy="${y}" r="8" fill="${c[0]}"/><circle cx="${x}" cy="${y}" r="5.3" fill="${c[1]}"/>`;
  return `<svg class="mdsw" viewBox="0 0 47 30" aria-hidden="true" focusable="false"><rect class="o" x="1" y="1" width="28" height="28" rx="5" fill="${b[0]}"/>` +
    `<rect x="5" y="5" width="20" height="20" rx="1.5" fill="${b[1]}"/><path d="M5 11.7h20M5 18.3h20M11.7 5v20M18.3 5v20" stroke="${b[2]}" stroke-width="1.2" fill="none"/>` +
    piece(35, 10.5, r) + piece(38, 20.5, k) + "</svg>";
}

let els = null, mode = "acts";  // the panel's foot: its actions, the rename form, or the question before a delete
let asking = null;  // what waits on the question before leaving unsaved changes (guard())
// the quiet mark of unsaved changes: a dot after the name, said as words to a screen reader
const DOT = () => `<span class="mddot"><span class="sr">${o.esc(o.t("unsaved changes"))}</span></span>`;
function render() {
  if (!o) return;
  const s = now(), cur = read().text || "", w = where(s, cur, o.studio, o.catalogue), names = shownNames(s, e => givenName(e, o.studio, o.catalogue, words()));
  const custom = customText(s, o.studio, o.catalogue);
  const th = w.kind === "theme" && o.studio.themes.find(x => x.id === w.id);
  els.sw.innerHTML = swatch(cur, o.studio, o.catalogue);
  els.name.textContent = w.kind === "saved" ? names.get(w.id) : th ? o.themeName(th) : o.t("Custom");
  els.dot.hidden = !s.modified;
  // the list: a radio group of pictures (its arrows below, as the look's colorways have theirs), your designs, then Custom
  const focused = els.list.contains(document.activeElement) && document.activeElement.dataset.id;
  const row = (id, text, name, on) => `<button type="button" role="radio" class="cw-pick md-pick" data-id="${o.esc(id)}" aria-checked="${on}" tabindex="${on ? 0 : -1}">` +
    `<span class="sw-at${on ? " pm" : ""}">${swatch(text, o.studio, o.catalogue)}</span><span class="md-n">${o.esc(name)}</span>` +
    `${on && s.modified && id !== "custom" ? DOT() : ""}</button>`;
  // (each of yours as saved; the one you're on as shown, its unsaved changes and all)
  els.list.innerHTML = s.list.map(e => row(e.id, e.id === s.on ? cur : e.text, names.get(e.id), e.id === s.on)).join("") +
    (custom ? row("custom", custom, o.t("Custom"), w.kind === "custom") : "");
  els.list.hidden = !els.list.firstChild;
  if (!els.list.querySelector('[tabindex="0"]') && els.list.firstChild) els.list.firstChild.tabIndex = 0;
  if (focused) els.list.querySelector(`[data-id="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  // a design not kept: the panel offers to keep it; one from a link says so on the line too
  const saved = w.kind === "saved";
  if (!saved) mode = "acts";
  if (w.kind !== "custom") fromLink = false;
  els.keep.classList.toggle("linked", fromLink);
  els.linkNote.hidden = !fromLink;
  els.acts.hidden = !saved || mode !== "acts";
  els.edits.hidden = !saved || !s.modified || mode !== "acts";
  // the question before leaving unsaved changes, in the sentence's place on the link line
  els.keep.classList.toggle("asking", !!asking);
  els.ask.hidden = !asking;
  els.linked.hidden = saved;
  els.form.hidden = mode !== "rename";
  els.sure.hidden = mode !== "delete";
  els.del.hidden = !saved;
  els.full.hidden = !full(s);
  els.full.textContent = fullSaid();
  els.copy.disabled = els.saveLink.disabled = els.saveLinkRow.disabled = full(s);
}

// the panel: opens over the stage on a wide screen (the link line is at the held column's foot), under the button on a phone
function open(on) {
  els.pop.hidden = !on;
  els.btn.setAttribute("aria-expanded", String(on));
  mode = "acts";
  render();
  if (!on) return;
  (els.list.querySelector('[aria-checked="true"]') || els.list.querySelector("button") || els.close).focus({ preventScroll: true });
  els.pop.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });  // (a phone: under the button, brought into sight)
}
const shut = back => { if (els.pop.hidden) return; open(false); if (back) els.btn.focus({ preventScroll: true }); };

/**
 * Leaving the one you're on for another whole design (another of yours, Custom, a theme, + New design): with changes
 * unsaved, the page asks first (Save, Discard, Cancel: the link line's, never a browser's dialog) and goes on with
 * proceed() after Save or Discard; else at once.
 */
export function guard(proceed) {
  if (!o || !now().modified) return proceed();
  asking = proceed;
  render();
  els.ask.scrollIntoView({ block: "nearest" });
  els.askSave.focus({ preventScroll: true });
  // (a theme chosen by its arrows: the studio's radio group focuses the theme after choosing; the question keeps it)
  requestAnimationFrame(() => { if (asking) els.askSave.focus({ preventScroll: true }); });
}
function answer(how) {
  const proceed = asking;
  asking = null;
  if (how === "save") { const s = now(), n = saved(s, read().text || ""); if (n) D.keepDesigns(n); }
  render();
  if (how === "cancel") { (els.pop.hidden ? els.btn : els.list.querySelector('[aria-checked="true"]') || els.btn).focus({ preventScroll: true }); return; }
  if (proceed) proceed();
}

/** Keep the design shown in My designs (one not kept: Custom, a theme, a link's), as the one you're on; then its name. */
function keepShown() {
  const s = now(), cur = read().text || "", n = keep(s, cur, { link: fromLink });
  if (!n) { say(fullSaid()); return; }
  if (!D.keepDesigns(n)) return;  // (a store that keeps nothing: nothing said kept)
  if (keyOf(read().own) === keyOf(cur)) D.keepOwn(null);  // (kept now: Custom has nothing more to bring back)
  fromLink = false;
  say(o.fill(o.t("Saved as {name}."), { name: nameOf(n, n.on) }));
  if (els.pop.hidden) open(true);
  renaming();
}
/**
 * + New design: one more of yours, the set as released (fresh()), kept, named as a new one is (its theme's name, the
 * site's), and shown everywhere; the one you were on left as it was (Custom kept as it was), its unsaved changes asked
 * about first (guard()). Then its name to change, focused in the tap itself (a phone raises its keyboard only so): Enter
 * keeps a name typed, Cancel or Escape the one given. When My designs is full, it says so instead.
 */
function newDesign() {
  const s = now();
  if (full(s)) { say(fullSaid()); return; }
  const text = fresh(o.studio), l = leave(s, read().text, o.studio, o.catalogue), n = keep(l.state, text);
  if (l.own && keyOf(text) !== l.own) D.keepOwn(l.own);
  D.keepDesigns(n);  // (the list now, so the panel names it at once; the design follows, every page with it)
  D.showDesigns(n, text).then(render);
  fromLink = false;
  say(o.fill(o.t("Saved as {name}."), { name: nameOf(n, n.on) }));
  if (els.pop.hidden) open(true);
  renaming(n);
}
function renaming(s = now()) {
  if (!s.on) return;
  mode = "rename";
  render();
  els.input.value = nameOf(s, s.on);
  els.input.focus({ preventScroll: true });
  els.input.select();
}

export function start(opts) {
  o = opts;
  // the reader's design before My designs, kept once as their first (unless it is just a theme): from here on a change
  // made to a theme's design is Custom, never a design of theirs nobody kept (designs() would read one in every time)
  // (and a list of version 1, saved up to the design shown, written as version 2: from here on a change is unsaved)
  const s0 = designs();
  if (s0.kept !== true) D.keepDesigns(mine(s0, o.studio, o.catalogue));
  els = { keep: $("keep"), btn: $("mdBtn"), sw: $("mdSw"), name: $("mdName"), pop: $("mdPop"), list: $("mdList"), close: $("mdClose"),
    acts: $("mdActs"), copy: $("mdCopy"), del: $("mdDelete"), form: $("mdForm"), input: $("mdInput"), sure: $("mdSure"),
    sureQ: $("mdSureQ"), linked: $("mdLinked"), saveLink: $("mdSaveLink"), saveLinkRow: $("saveLink"), linkNote: $("keepLink"),
    full: $("mdFull"), dot: $("mdDot"), edits: $("mdEdits"), ask: $("keepAsk"), askSave: $("askSave") };
  els.dot.innerHTML = DOT().replace(/^<span class="mddot">|<\/span>$/g, "");
  $("askSave").addEventListener("click", () => answer("save"));
  $("askDiscard").addEventListener("click", () => answer("discard"));
  $("askCancel").addEventListener("click", () => answer("cancel"));
  els.ask.addEventListener("keydown", e => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); answer("cancel"); } });
  // Save: the changes kept in the one you're on; Revert: it shown again as saved
  $("mdSave").addEventListener("click", () => {
    const s = now(), n = saved(s, read().text || "");
    if (!n || !D.keepDesigns(n)) return;
    say(o.fill(o.t("Saved {name}."), { name: nameOf(n, n.on) }));
    render();
    $("mdRename").focus({ preventScroll: true });
  });
  $("mdRevert").addEventListener("click", async () => {
    const r = revert(now());
    if (!r) return;
    await D.showDesigns(r.state, r.text);
    render();
    $("mdRename").focus({ preventScroll: true });
  });
  const md = $("md");
  els.btn.addEventListener("click", () => open(els.pop.hidden));
  els.close.addEventListener("click", () => shut(true));
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape" || els.pop.hidden) return;
    if (mode !== "acts" && els.pop.contains(document.activeElement)) {  // a question or a name put away first
      e.preventDefault();
      const was = mode;
      mode = "acts";
      render();
      (was === "delete" ? els.del : $("mdRename")).focus({ preventScroll: true });
      return;
    }
    shut(true);
  });
  document.addEventListener("pointerdown", e => { if (!els.pop.hidden && !md.contains(e.target)) shut(false); });
  md.addEventListener("focusout", e => { if (!els.pop.hidden && e.relatedTarget && !md.contains(e.relatedTarget)) shut(false); });
  // another design chosen: the one you were on left as it was, then the list and the design (design.js showDesigns():
  // this tab repaints, the studio takes it up as it takes the bar's colorway, every other tab follows its storage event)
  els.list.addEventListener("click", async e => {
    const b = e.target.closest(".md-pick");
    if (!b || b.getAttribute("aria-checked") === "true") return;
    mode = "acts";
    const id = b.dataset.id;
    guard(async () => {
      await go(s => id === "custom" ? { state: s, text: read().own } : choose(s, id));
      render();
    });
  });
  // its arrows: up and down (left and right) choose the next or the one before, Home and End the ends; one tab stop
  els.list.addEventListener("keydown", e => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const rs = [...els.list.querySelectorAll(".md-pick")], i = rs.indexOf(document.activeElement);
    const j = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: rs.length - 1 }[e.key];
    if (i < 0 || j === undefined) return;
    e.preventDefault();
    const next = rs[(j + rs.length) % rs.length];
    next.focus();
    if (next.getAttribute("aria-checked") !== "true") next.click();
  });
  $("mdRename").addEventListener("click", renaming);
  els.copy.addEventListener("click", () => {
    const s = now(), n = s.on && copy(s, s.on, read().text);  // (the design shown, its changes too; the original as saved)
    if (!n) { if (full(s)) say(fullSaid()); return; }
    if (!D.keepDesigns(n)) return;
    say(o.fill(o.t("Saved as {name}."), { name: nameOf(n, n.on) }));
    renaming();
  });
  els.form.addEventListener("submit", e => {
    e.preventDefault();
    const s = now(), n = s.on && renamed(s, s.on, els.input.value, nameOf(s, s.on));
    if (n) D.keepDesigns(n);
    mode = "acts";
    render();
    $("mdRename").focus({ preventScroll: true });
  });
  $("mdCancel").addEventListener("click", () => { mode = "acts"; render(); $("mdRename").focus({ preventScroll: true }); });
  els.del.addEventListener("click", () => {
    const s = now();
    if (!s.on) return;
    mode = "delete";
    els.sureQ.textContent = o.fill(o.t("Delete {name} for good?"), { name: nameOf(s, s.on) });
    render();
    $("mdNo").focus({ preventScroll: true });
  });
  $("mdNo").addEventListener("click", () => { mode = "acts"; render(); els.del.focus({ preventScroll: true }); });
  $("mdYes").addEventListener("click", async () => {
    const s = now(), name = s.on && nameOf(s, s.on), r = s.on && remove(s, s.on);
    mode = "acts";
    if (!r) { render(); return; }
    await D.showDesigns(r.state, r.text);  // (the last one: the list alone, the design shown as it was)
    render();
    say(o.fill(o.t("Deleted {name}."), { name }));
    (els.list.querySelector('[aria-checked="true"]') || els.btn).focus({ preventScroll: true });
  });
  els.saveLink.addEventListener("click", keepShown);
  els.saveLinkRow.addEventListener("click", keepShown);
  $("mdNew").addEventListener("click", () => guard(newDesign));
  // another tab keeping, renaming, deleting or choosing; the design itself changing (here, in the bar, in another tab)
  onDesigns(render);
  onChange(render);
  addEventListener("xqdesign:change", render);
  render();
}

/**
 * A design that came in the page's address (a link opened or pasted into this tab, or a cog's from the look chip):
 * before the studio shows it, the one you were on is left as it was, and the link's design is shown, as one of the
 * reader's when it is one (the cog's entry first), else as Custom, which the line offers to keep.
 */
export async function arriving(hash) {
  const [text, id] = linkOf(hash);
  // (a link asks nothing: unsaved changes to the one you were on are kept as Custom, never lost)
  const r = await go(s => ({ state: arrive(s, text, id), text }), true);
  fromLink = !!r && !r.state.on && !id && where(r.state, text, o.studio, o.catalogue).kind === "custom";
  render();
}
/** Before the studio shows another whole design itself (a theme chosen), once guard() has asked about
 * unsaved changes: the one you were on left as saved, the list naming none (the studio then writes the design). Custom
 * is kept while another shows. */
export function leaving() {
  const s = mine(designs(), o.studio, o.catalogue), l = leave(s, read().text, o.studio, o.catalogue);
  if (!s.on && !l.own) return;
  if (s.on || s.kept) D.keepDesigns(l.state);
  if (l.own) D.keepOwn(l.own);
  fromLink = false;
}
