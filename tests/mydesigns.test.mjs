// My designs (js/mydesigns.js, js/saved.js designs()): the reader's designs, the one the site shows among them, and
// Custom, a design not kept. The model is pure: each case here is a state, a step, and what the store would hold. The
// pages are tests/design-everywhere.test.mjs's (no script but saved.js reads the list) and just design-check's (two
// designs switched on the Design page and in the look chip, another tab following). `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { DESIGNS, MAX_DESIGNS, NAME_MAX, cleanName, designs } from "../docs/js/saved.js";
import * as M from "../docs/js/mydesigns.js";
import * as D from "../docs/js/design.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const STUDIO = JSON.parse(read("docs/data/studio.json")), CATALOGUE = JSON.parse(read("docs/data/bambu-pla.json"));
const storage = o => ({ getItem: k => (k in o ? o[k] : null), setItem(k, v) { o[k] = String(v); }, removeItem(k) { delete o[k]; } });
const theme = id => D.withTheme(null, STUDIO.themes.find(t => t.id === id));
const INK = theme("ink"), CINNABAR = theme("cinnabar"), FIRST = theme(STUDIO.themes[0].id);
const GOLD = "d=1&board=10200.11101.13405&red=13404.10200.11101&black=13404.11101.13405&tops=modern";  // Cinnabar's colors, Modern tops
const MINE = "d=1&board=11101.11100.10101&red=13500.5a1e2a.10200&black=10801.11101.11100&off=river&tops=seal";  // a custom red top
const listOf = v => (on, ...texts) => JSON.stringify({ v, on, list: texts.map((t, i) => ({ id: String(i + 1), name: null, text: t })) });
const list = listOf(2), list1 = listOf(1);
const words = { mine: "My design", shared: "Shared design", theme: th => th.name };
const given = e => M.givenName(e, STUDIO, CATALOGUE, words);

test("before My designs: the design the reader had is their first, unless it is just a theme", () => {
  // none at all
  const none = { on: null, list: [], kept: false, modified: false };
  assert.deepEqual(designs(storage({})), none);
  assert.deepEqual(designs(null), none);
  assert.deepEqual(designs({ getItem() { throw new Error("blocked"); } }), none);
  // the one design kept before (its view aside): entry "1", unnamed, the one you're on; named by the site
  const s = designs(storage({ "xq-studio": MINE + "&view=red-horse" }));
  assert.deepEqual(s, { on: "1", list: [{ id: "1", name: null, text: MINE }], kept: false, modified: false });
  assert.equal(given(s.list[0]), "My design");
  assert.deepEqual(M.mine(s, STUDIO, CATALOGUE), s);
  // the studio saves its first theme the moment it opens: a theme alone isn't one of the reader's
  for (const t of [FIRST, INK, INK + "&view=board"]) assert.deepEqual(M.mine(designs(storage({ "xq-studio": t })), STUDIO, CATALOGUE), none, t);
  // a theme's colors with Modern tops, or an inscription left off, is the reader's own
  assert.equal(M.mine(designs(storage({ "xq-studio": INK + "&tops=modern" })), STUDIO, CATALOGUE).list.length, 1);
  assert.equal(M.mine(designs(storage({ "xq-studio": INK + "&off=river" })), STUDIO, CATALOGUE).list.length, 1);
  // a list that can't be read is as none; the design the site shows is still the reader's first
  assert.equal(designs(storage({ "xq-studio": MINE, [DESIGNS]: "{" })).list[0].text, MINE);
  assert.equal(designs(storage({ "xq-studio": "d=2&board=1.2.3" })).list.length, 0, "not the studio's d=1");
});

test("the list as stored, made sound: ids once, designs only, at most twenty, names clean", () => {
  const raw = { v: 2, on: "9", list: [{ id: "1", name: " Gold\u0000 for\n Dad ", text: "#" + GOLD + "&view=board" }, { id: "1", name: "twice", text: INK },
    { id: "2", name: 5, text: "d=2&x" }, { name: "no id", text: INK }, { id: "3", name: "", text: INK }, null] };
  const s = designs(storage({ [DESIGNS]: JSON.stringify(raw) }));
  assert.deepEqual(s, { on: null, list: [{ id: "1", name: "Gold for Dad", text: GOLD }, { id: "3", name: null, text: INK }], kept: true, modified: false });
  const many = { v: 1, on: "25", list: Array.from({ length: 25 }, (_, i) => ({ id: String(i + 1), name: null, text: INK })) };
  const m = designs(storage({ [DESIGNS]: JSON.stringify(many) }));
  assert.equal(m.list.length, MAX_DESIGNS);
  assert.equal(m.on, null, "an entry past the limit isn't one");
  // names: one line, collapsed, trimmed, NAME_MAX characters by code point (never half a surrogate pair)
  assert.equal(cleanName("  a\tb c  "), "a b c");
  assert.equal(Array.from(cleanName("象".repeat(60))).length, NAME_MAX);
  assert.equal(cleanName("😀".repeat(50)), "😀".repeat(NAME_MAX));
  assert.equal(cleanName("<b>Gold</b>"), "<b>Gold</b>", "kept as text; the pages escape it");
  assert.equal(cleanName(null), "");
});

test("unsaved changes first: a change to the one you're on shows at once and leaves it as saved, marked modified", () => {
  // (Alex, 2026-12-04, "Unsaved changes first"): the list keeps each as saved; the design the site shows is the changed one
  const st = { "xq-studio": GOLD + "&off=palace&view=board", [DESIGNS]: list("2", INK + "&tops=seal", GOLD) };
  const s = designs(storage(st));
  assert.deepEqual(s.list.map(e => e.text), [INK + "&tops=seal", GOLD], "saved as it was");
  assert.equal(s.on, "2");
  assert.equal(s.modified, true);
  // the same design (its view aside) is no change; none named (a theme, Custom) is never modified
  assert.equal(designs(storage({ ...st, "xq-studio": GOLD + "&view=red-horse" })).modified, false);
  const t = designs(storage({ "xq-studio": INK + "&tops=seal", [DESIGNS]: list(null, INK + "&tops=seal", GOLD) }));
  assert.equal(t.on, null);
  assert.equal(t.modified, false);
  // a list of version 1 (My designs' first days, every change kept in the one you were on): saved up to the design
  // shown, as it was then; the studio writes it again as version 2 (kept !== true)
  const v1 = designs(storage({ ...st, [DESIGNS]: list1("2", INK + "&tops=seal", GOLD) }));
  assert.deepEqual(v1.list.map(e => e.text), [INK + "&tops=seal", GOLD + "&off=palace"]);
  assert.equal(v1.modified, false);
  assert.equal(v1.kept, "v1");
  // survival: the changes are the design the site shows, so a reload or another tab reads them the same
  assert.deepEqual(designs(storage(st)), s);
});

test("Save keeps the changes in the one you're on; Revert shows it as saved; Save a copy keeps the changed one apart", () => {
  const s = { on: "1", list: [{ id: "1", name: "Gold", text: GOLD }, { id: "2", name: null, text: INK }], kept: true, modified: true };
  const changed = GOLD + "&off=palace&view=board";
  assert.deepEqual(M.saved(s, changed).list.map(e => e.text), [GOLD + "&off=palace", INK]);
  assert.equal(M.saved({ ...s, on: null }, changed), null);
  assert.deepEqual(M.revert(s), { state: s, text: GOLD });
  assert.equal(M.revert({ ...s, on: null }), null);
  // a copy of what you see: the new one has the changes (and is the one you're on); the original stays as saved
  const c = M.copy(s, "1", changed);
  assert.deepEqual(c.list.map(e => [e.id, e.name, e.text]), [["1", "Gold", GOLD], ["3", "Gold 2", GOLD + "&off=palace"], ["2", null, INK]]);
  assert.equal(c.on, "3");
  // leaving it for another whole design: as saved (the changes were saved or discarded first); a link arriving keeps
  // them as Custom instead (keepChanges), so nothing is lost without a question
  assert.deepEqual(M.leave(s, changed, STUDIO, CATALOGUE), { state: { ...s, on: null }, own: null });
  assert.deepEqual(M.leave(s, changed, STUDIO, CATALOGUE, true), { state: { ...s, on: null }, own: GOLD + "&off=palace" });
  assert.equal(M.leave({ ...s, modified: false }, GOLD, STUDIO, CATALOGUE, true).own, null);
});

test("keep, choose, rename, copy: each a new state, the limits held", () => {
  const s0 = { on: "1", list: [{ id: "1", name: "Gold", text: GOLD }, { id: "2", name: null, text: MINE }], kept: true };
  // kept: after the one named, the one you're on; or beside, the one you're on unchanged
  const k = M.keep(s0, INK + "&view=red-horse", { name: "  Jade  ", after: "1" });
  assert.deepEqual(k.list.map(e => [e.id, e.name, e.text]), [["1", "Gold", GOLD], ["3", "Jade", INK], ["2", null, MINE]]);
  assert.equal(k.on, "3");
  assert.equal(M.keep(s0, INK, { go: false }).on, "1");
  assert.equal(M.keep(s0, INK, { link: true }).list[2].link, true);
  assert.deepEqual(s0.list.length, 2, "the state given is never changed");
  // chosen: its text, for the site to show
  assert.deepEqual(M.choose(s0, "2"), { state: { ...s0, on: "2" }, text: MINE });
  assert.equal(M.choose(s0, "9"), null);
  // renamed: the reader's words, cleaned; none gives back the name the site gives
  assert.equal(M.rename(s0, "1", " Gold  for Dad ").list[0].name, "Gold for Dad");
  assert.equal(M.rename(s0, "1", "   ").list[0].name, null);
  assert.equal(M.rename(s0, "9", "x"), null);
  // copied: right after it, the one you're on, a name the reader gave numbered; an unnamed one stays unnamed
  const c = M.copy(s0, "1");
  assert.deepEqual(c.list.map(e => [e.id, e.name]), [["1", "Gold"], ["3", "Gold 2"], ["2", null]]);
  assert.equal(c.on, "3");
  assert.equal(M.copy(c, "1").list[1].name, "Gold 3");
  assert.equal(M.copy(s0, "2").list[2].name, null);
  // the limit: twenty, then nothing more is kept or copied
  let f = { on: "1", list: [], kept: true };
  for (let i = 0; i < MAX_DESIGNS; i++) f = M.keep(f, INK, { go: false });
  assert.equal(f.list.length, MAX_DESIGNS);
  assert.ok(M.full(f));
  assert.equal(M.keep(f, MINE), null);
  assert.equal(M.copy(f, "1"), null);
  assert.equal(M.nextId(f), "21");
});

test("delete: the one you're on moves to its neighbor, whose design the site then shows; the last, kept by no one", () => {
  const s = { on: "2", list: [{ id: "1", name: "A", text: GOLD }, { id: "2", name: "B", text: MINE }, { id: "3", name: "C", text: INK }], kept: true };
  assert.deepEqual(M.remove(s, "2"), { state: { ...s, on: "3", list: [s.list[0], s.list[2]] }, text: INK });
  assert.deepEqual(M.remove({ ...s, on: "3" }, "3"), { state: { ...s, on: "2", list: s.list.slice(0, 2) }, text: MINE }, "the last: the one before");
  assert.deepEqual(M.remove(s, "1"), { state: { ...s, list: s.list.slice(1) }, text: null }, "another: the site's design stays");
  // the only one: the list empty, none named, and no text, so the site goes on showing it, as Custom (or its theme)
  const one = { on: "1", list: [s.list[0]], kept: true };
  assert.deepEqual(M.remove(one, "1"), { state: { on: null, list: [], kept: true }, text: null });
  assert.equal(M.where(M.remove(one, "1").state, GOLD, STUDIO, CATALOGUE).kind, "theme", "Cinnabar's colors: the colorway");
  assert.equal(M.where(M.remove({ on: "1", list: [{ id: "1", name: null, text: MINE }] }, "1").state, MINE, STUDIO, CATALOGUE).kind, "custom");
  assert.deepEqual(M.remove({ ...one, on: null }, "1").state.list, [], "not the one shown: it may go");
  assert.equal(M.remove(s, "9"), null);
});

test("a link arriving: one of the reader's when it is one (view aside; a cog's entry first), else Custom; theirs untouched", () => {
  const s = { on: "1", list: [{ id: "1", name: "A", text: GOLD }, { id: "2", name: "B", text: INK }, { id: "3", name: "B again", text: INK }], kept: true };
  assert.deepEqual(M.arrive(s, INK + "&view=red-horse"), { ...s, on: "2" });
  assert.deepEqual(M.arrive(s, INK, "3"), { ...s, on: "3" }, "the cog's own entry, of two the same");
  assert.deepEqual(M.arrive(s, INK, "1"), { ...s, on: "2" }, "a cog's id that isn't that design: by the design");
  assert.deepEqual(M.arrive(s, MINE), { ...s, on: null });
  assert.deepEqual(M.arrive(s, MINE, "custom"), { ...s, on: null }, "Custom's cog: none of theirs");
  // the cog's address and back: the design and the entry, my= never left on the design
  const at = M.studioAt("", INK + "&view=board", "3");
  assert.equal(at, `studio.html#${INK}&my=3`);
  assert.deepEqual(M.linkOf(at.split("#")[1]), [INK, "3"]);
  assert.deepEqual(M.linkOf("#" + MINE), [MINE, null]);
});

test("another whole design shown: the one you were on keeps what it was; Custom is kept while another shows", () => {
  const s = { on: "1", list: [{ id: "1", name: "A", text: GOLD }], kept: true };
  assert.deepEqual(M.where(s, GOLD, STUDIO, CATALOGUE), { kind: "saved", id: "1" });
  assert.deepEqual(M.leave(s, GOLD, STUDIO, CATALOGUE), { state: { ...s, on: null }, own: null }, "one of yours: kept as it is");
  const off = { ...s, on: null };
  assert.deepEqual(M.where(off, INK + "&tops=modern", STUDIO, CATALOGUE), { kind: "theme", id: "ink" }, "a theme's colors: the colorway");
  assert.deepEqual(M.leave(off, INK, STUDIO, CATALOGUE).own, null);
  assert.deepEqual(M.where(off, MINE, STUDIO, CATALOGUE), { kind: "custom" });
  assert.equal(M.leave(off, MINE + "&view=board", STUDIO, CATALOGUE).own, MINE, "Custom, kept as xq-own");
});

test("a name put away as it showed is no change: the site's own names are never frozen into the reader's words", () => {
  const s = { on: "1", list: [{ id: "1", name: null, text: MINE }, { id: "2", name: "Gold", text: GOLD }], kept: true };
  assert.equal(M.renamed(s, "1", "My design", "My design"), null);
  assert.equal(M.renamed(s, "1", "  My  design ", "My design"), null, "cleaned alike");
  assert.equal(M.renamed(s, "2", "Gold", "Gold"), null);
  assert.equal(M.renamed(s, "1", "Mine", "My design").list[0].name, "Mine");
  assert.equal(M.renamed(s, "2", "", "Gold").list[1].name, null, "emptied: the site's name back");
  // and the pages commit through it: the panel's form and the look's name in place
  assert.match(read("docs/js/mydesigns.js"), /renamed\(s, s\.on, els\.input\.value, nameOf\(s, s\.on\)\)/);
  assert.match(read("docs/js/bar.js"), /M\.renamed\(st, key\.slice\(3\), v, was\)/);
});

test("+ New design: the set as released, one more of yours, named as a new one is; the one you were on as it was", () => {
  // the studio's first theme, every inscription on, the oldest tops: exactly a theme, so it takes the theme's name
  const text = M.fresh(STUDIO);
  assert.equal(text, FIRST);
  assert.ok(M.exact(text, STUDIO, CATALOGUE));
  assert.equal(given({ text }), STUDIO.themes[0].name);
  // kept after the others and shown; Custom (the design shown when it is one) kept while it shows; another "Cocoa and
  // bronze" numbered
  const s = { on: null, list: [{ id: "1", name: null, text: FIRST }, { id: "2", name: "Gold", text: GOLD }], kept: true, modified: false };
  const l = M.leave(s, MINE + "&view=board", STUDIO, CATALOGUE), n = M.keep(l.state, text);
  assert.equal(l.own, MINE, "Custom kept as it was");
  assert.deepEqual(n.list.map(e => e.id), ["1", "2", "3"]);
  assert.equal(n.on, "3");
  assert.deepEqual([...M.shownNames(n, given).values()], [STUDIO.themes[0].name, "Gold", `${STUDIO.themes[0].name} 2`]);
  // one of yours left as saved; the list full: nothing kept
  assert.deepEqual(M.leave({ ...s, on: "2" }, GOLD, STUDIO, CATALOGUE).state.list, s.list);
  let f = { on: null, list: [], kept: true };
  for (let i = 0; i < MAX_DESIGNS; i++) f = M.keep(f, INK, { go: false });
  assert.equal(M.keep(f, text), null);
});

test("the names the site gives: a theme's own, My design, Shared design; numbered where they meet", () => {
  assert.equal(given({ text: CINNABAR }), "Cinnabar and gold");
  assert.equal(given({ text: GOLD }), "My design", "Cinnabar's colors with Modern tops are the reader's own");
  assert.equal(given({ text: MINE, link: true }), "Shared design");
  const s = { list: [{ id: "1", name: null, text: MINE }, { id: "2", name: "Jade", text: INK }, { id: "3", name: null, text: GOLD }, { id: "4", name: null, text: MINE },
    { id: "5", name: null, text: CINNABAR }] };
  assert.deepEqual([...M.shownNames(s, given).values()], ["My design", "Jade", "My design 2", "My design 3", "Cinnabar and gold"]);
});

test("the list is kept as version 2, and this tab hears it as another would", () => {
  const o = {}, heard = [];
  globalThis.localStorage = storage(o);
  globalThis.window = { dispatchEvent: e => heard.push(e) };
  globalThis.StorageEvent = class { constructor(type, init) { Object.assign(this, { type }, init); } };
  try {
    assert.ok(D.keepDesigns({ on: "2", list: [{ id: "1", name: null, text: GOLD + "&view=board" }, { id: "2", name: "Jade", text: INK, link: true }] }));
    assert.deepEqual(JSON.parse(o[DESIGNS]), { v: 2, on: "2", list: [{ id: "1", name: null, text: GOLD }, { id: "2", name: "Jade", text: INK, link: true }] });
    assert.deepEqual(heard.map(e => [e.type, e.key]), [["storage", DESIGNS]]);
    D.keepOwn(MINE);
    assert.equal(o["xq-own"], MINE);
    D.keepOwn(null);
    assert.equal(o["xq-own"], undefined);
  } finally { delete globalThis.localStorage; delete globalThis.window; delete globalThis.StorageEvent; }
});

test("the pages: the list's names escaped, its writes in order, and every choice of a whole design leaving yours as it was", () => {
  const my = read("docs/js/mydesigns.js"), bar = read("docs/js/bar.js"), studio = read("docs/js/studio.js"), design = read("docs/js/design.js");
  // a name is the reader's text: escaped wherever it is drawn as markup, set as text elsewhere
  assert.match(my, /<span class="md-n">\$\{o\.esc\(name\)\}<\/span>/);
  assert.match(bar, /<span class="cw-n">\$\{esc\(label\)\}<\/span>/);
  assert.match(bar, /aria-label="\$\{esc\(fillIn\(t\("Edit \{name\} on the Design page"\), \{ name: label \}\)\)\}"/);
  assert.doesNotMatch(my, /innerHTML = [^;]*fill\(/, "a message with a name is text, never markup");
  // the list first, then the design, in one run
  assert.match(design, /keepDesigns\(s\);\n {2}if \(!text\) return state;\n {2}save\(text, state\.studio, state\.catalogue\);/);
  // a theme chosen in the studio, + New design, and a choice in the look all leave the one you were on first
  // (each asked first when the one you're on has unsaved changes: Mine.guard())
  assert.match(studio, /if \(D\.themeOf\(design, studio\) === b\.dataset\.theme\) return;\n {4}Mine\.guard\(\(\) => \{\n {6}Mine\.leaving\(\);/);
  assert.doesNotMatch(studio + read("docs/studio.html"), /\$\("reset"\)|id="reset"|Start over/, "Start over is gone: + New design");
  assert.match(my, /\$\("mdNew"\)\.addEventListener\("click", \(\) => guard\(newDesign\)\);/);
  // + New design: full says so; else the one you were on left (Custom kept), the new one kept and shown, its name
  // focused in the tap (nothing awaited before the focus)
  const nd = my.slice(my.indexOf("function newDesign()"), my.indexOf("function renaming("));
  assert.match(nd, /if \(full\(s\)\) \{ say\(fullSaid\(\)\); return; \}/);
  assert.match(nd, /l = leave\(s, read\(\)\.text, o\.studio, o\.catalogue\), n = keep\(l\.state, text\);/);
  assert.match(nd, /D\.keepDesigns\(n\);[\s\S]*D\.showDesigns\(n, text\)[\s\S]*renaming\(n\);/);
  assert.doesNotMatch(nd, /\bawait\b/);
  // a row after the radio group, not a radio in it
  assert.match(read("docs/studio.html"), /role="radiogroup" aria-labelledby="mdH"><\/div><button class="cw-pick md-new" id="mdNew" type="button">/);
  assert.match(my, /guard\(async \(\) => \{\n {6}await go\(/, "another of yours, chosen on Design");
  assert.match(bar, /if \(M\.mine\(M\.designs\(\), s\.studio, s\.catalogue\)\.modified && b\) return asking\(b,/, "chosen in the look");
  // a link asks nothing and keeps the changes as Custom
  assert.match(my, /const r = await go\(s => \(\{ state: arrive\(s, text, id\), text \}\), true\);/);
  // a cog: the one you're on opens on Design as shown, its changes kept (cogOnShown()); another's asks first in the look
  const on = { on: "2", list: [{ id: "1", text: GOLD }, { id: "2", text: INK }] };
  assert.equal(M.cogOnShown(M.studioAt("", INK, "2").split("#")[1], on), true);
  assert.equal(M.cogOnShown(M.studioAt("", GOLD, "1").split("#")[1], on), false);
  assert.equal(M.cogOnShown(M.studioAt("", MINE, "custom").split("#")[1], { ...on, on: null }), false);
  assert.equal(M.cogOnShown("#" + INK, on), false, "a plain link names no entry");
  assert.match(studio, /const own = \(history\.state && history\.state\.xq === "own"\) \|\| Mine\.cogOnShown\(location\.hash\);/);
  assert.match(studio, /if \(e\.isTrusted && studio && Mine\.cogOnShown\(location\.hash\)\) d = decode\(read\(\)\.text\) \|\| d;/);
  assert.match(bar, /b\.getAttribute\("aria-checked"\) !== "true" && M\.mine\(M\.designs\(\), D\.state\.studio, D\.state\.catalogue\)\.modified\) \{\n {6}e\.preventDefault\(\);\n {6}return asking\(b,/);
  // never a browser's dialog
  for (const src of [my, bar, studio]) assert.doesNotMatch(src, /\b(?:confirm|alert|prompt)\(/);
  assert.match(bar, /await M\.go\(\(st, before\) => \{/);
  assert.match(my, /const r = next\(l\.state, s\);[\s\S]*?await D\.showDesigns\(r\.state, r\.text\);/);
  // a link (trusted: the address bar's, not the bar's own) and a cog's come in through arriving(); the studio's own
  // address restored is never taken for one
  assert.match(studio, /if \(e\.isTrusted && studio && D\.keyOf\(location\.hash\) !== D\.keyOf\(read\(\)\.text \|\| ""\)\) await Mine\.arriving\(location\.hash\.slice\(1\)\);/);
  assert.match(studio, /history\.replaceState\(\{ xq: "own" \}, "", "#" \+ h\);/);
  assert.match(studio, /if \(linked && !own\) await Mine\.arriving\(location\.hash\.slice\(1\)\);/);
  // the cog: on every one of the reader's and on Custom, to the Design page at that design; the checked one's name changes in place
  assert.match(bar, /cog: M\.studioAt\("", e\.text, e\.id\)/);
  // (Custom's names no entry, my=custom, so the Design page doesn't take it for a link from elsewhere)
  assert.match(bar, /cog: M\.studioAt\("", c\.custom, "custom"\)/);
  assert.match(bar, /else naming\(b\);/);
  // made and focused in the tap itself (a phone raises its keyboard only for a focus inside the gesture): nothing awaited first
  assert.match(bar, /\nfunction naming\(b\) \{/);
  assert.doesNotMatch(bar.slice(bar.indexOf("\nfunction naming(b)"), bar.indexOf("input.focus({ preventScroll: true });", bar.indexOf("\nfunction naming(b)"))), /await /);
  assert.match(bar, /if \(e\.key === "Enter"\)[\s\S]*?else if \(e\.key === "Escape"\)/);
  assert.match(bar, /input\.addEventListener\("blur", \(\) => end\(true\)\);/);
});
