// Learn's piece cards (docs/learn-pieces.html #pieces): the page's own script, run here against the site's data with a
// stand-in for the page, builds one card per piece holding its move diagram, its rule, its board and its two sides;
// and try-moves.js draws every diagram in data/move-guide.json (the file src/guide.py inlays in the lid) with all
// its marks and arrows. `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const GUIDE = JSON.parse(read("data/move-guide.json"));
const SET = JSON.parse(read("docs/data/set.json"));

// try-moves.js reads the page as it loads: a bare stand-in is enough to draw diagrams (no IntersectionObserver, so a
// mounted board would be drawn at once; the cards' boards are checked in a browser, not here)
globalThis.window = globalThis;
globalThis.document = { documentElement: { dataset: {} } };
globalThis.matchMedia = () => ({ matches: false });
const { diagram, grid, icon, piece, X, Y, VIEWBOX } = await import("../docs/js/try-moves.js");
// the well floor is js/charcard.js's (the character card's too): the page imports it beside try-moves.js
const CC = await import("../docs/js/charcard.js"), { stopsOf } = CC;

test("the move guide's data covers the seven pieces, in the lid's order, on their own grids", () => {
  assert.deepEqual(GUIDE.pieces.map(d => d.id), ["general", "advisor", "elephant", "horse", "chariot", "cannon", "soldier"]);
  assert.deepEqual([...GUIDE.pieces.map(d => d.id)].sort(), SET.pieces.map(p => p.id).sort());
  for (const d of GUIDE.pieces) {
    const [n, m] = d.grid, inside = ([i, j]) => i >= 0 && i < n && j >= 0 && j < m;
    for (const [kind, i, j] of d.marks) {
      assert.ok(["piece", "ring", "block", "x", "target"].includes(kind), d.id + " " + kind);
      assert.ok(inside([i, j]), `${d.id}: ${kind} at ${i},${j}`);
    }
    const at = (kind, [i, j]) => d.marks.some(([k, a, b]) => k === kind && a === i && b === j);
    for (const a of d.arrows || []) {
      assert.ok(a.path.length >= 2 && a.path.every(inside), d.id);
      // a named end is the mark it leaves or reaches
      if (a.from) assert.ok(at(a.from, a.path[0]), `${d.id}: arrow from ${a.from}`);
      if (a.to) assert.ok(at(a.to, a.path[a.path.length - 1]), `${d.id}: arrow to ${a.to}`);
    }
    assert.ok(d.marks.some(([k]) => k === "piece"), d.id);
  }
});

test("the site draws every diagram, with every mark and arrow the lid has", () => {
  for (const d of GUIDE.pieces) {
    const svg = diagram(d);
    assert.match(svg, /^<svg class="mg" viewBox="[-\d. ]+"/, d.id);
    assert.doesNotMatch(svg, /\bid="/, d.id + ": a card's diagram must not claim an id (seven share the page)");
    assert.doesNotMatch(svg, /NaN|undefined/, d.id);
    assert.equal((svg.match(/<g transform="translate/g) || []).length, d.marks.length, d.id + " marks");
    assert.equal((svg.match(/class="ah"/g) || []).length, (d.arrows || []).length + (d.jump ? 1 : 0), d.id + " arrows");
    assert.equal(svg.includes('class="rv"'), !!(d.river_above || d.river_between != null), d.id + " river");
  }
});

test("the Learn page's widget: a tray of fourteen wells and one card per piece and side, built from the data, each with its well floor, diagram, rule, board's place and words", async () => {
  const html = read("docs/learn-pieces.html");
  const script = html.match(/<script>\n\{\n([\s\S]*?)\n\}\n<\/script>/)[1];
  assert.match(script, /import\("\.\/" \+ R \+ "js\/try-moves\.js\?v=[0-9a-f]+"\)/, "the module is imported by a ./ path");
  // the page, as far as the script touches it before its data arrives: a stand-in that records what's written
  const node = () => ({ innerHTML: "", children: [], dataset: {}, style: {}, classList: { add() {}, remove() {}, toggle() {} },
    setAttribute() {}, addEventListener() {}, querySelector: () => node(), querySelectorAll: () => [], insertAdjacentHTML() {}, scrollIntoView() {} });
  const els = { pw: node(), open: node(), secnav: null }, mounted = [];
  const doc = { documentElement: { dataset: {} }, body: node(), getElementById: id => (id in els ? els[id] : node()),
    querySelector: () => node(), querySelectorAll: () => [] };
  const files = { "data/set.json": SET, "data/move-guide.json": GUIDE };
  const fetchStub = async url => ({ json: async () => files[url] });
  const M = { diagram, grid, icon, piece, X, Y, VIEWBOX }, B = { mount: (target, kind) => mounted.push(kind) };
  // the cards are strings built apart from the page's wiring: the script hands its builders back to the test
  assert.match(script, /import\("\.\/" \+ R \+ "js\/charcard\.js\?v=[0-9a-f]+"\)/, "the well floor's module, by a ./ path");
  // each card's board to try is board-ui.js's (mount()), imported beside them the same way
  assert.match(script, /import\("\.\/" \+ R \+ "js\/board-ui\.js\?v=[0-9a-f]+"\)/, "the board to try's module, by a ./ path");
  const run = new Function("document", "window", "fetch", "matchMedia", "location", "history", "addEventListener", "__M", "__CC", "__B",
    script.replace(/import\("\.\/" \+ R \+ "js\/try-moves\.js\?v=[0-9a-f]+"\)/, "Promise.resolve(__M)")
      .replace(/import\("\.\/" \+ R \+ "js\/charcard\.js\?v=[0-9a-f]+"\)/, "Promise.resolve(__CC)")
      .replace(/import\("\.\/" \+ R \+ "js\/board-ui\.js\?v=[0-9a-f]+"\)/, "Promise.resolve(__B)") + "\n;return { cardOf, startOf, trayOf };");
  const { cardOf, startOf, trayOf } = run(doc, {}, fetchStub, () => ({ matches: false }), { hash: "" }, { replaceState() {} }, () => {}, M, CC, B);
  for (let i = 0; i < 20 && !els.pw.innerHTML.includes("tray"); i++) await new Promise(r => setTimeout(r, 5));

  // the tray: each kind in the data's order, black's well over red's (as the board has them), then the starting
  // position; red's well carries the piece's name as its id (so #horse lands on it) and black's black-<name>; one
  // radio group, every well named; no board mounted until a piece is lifted
  const tray = trayOf(SET, M);
  assert.equal(els.pw.innerHTML.indexOf(tray), 0, "the tray heads the widget");
  assert.deepEqual([...tray.matchAll(/role="radio" class="well[^"]*" id="([\w-]+)" data-p="(\w+)"/g)].map(m => m[1]),
    [...SET.pieces.flatMap(p => ["black-" + p.id, p.id]), "pw-start"]);
  assert.equal((tray.match(/role="radiogroup"/g) || []).length, 1);
  assert.equal((tray.match(/role="radio"[^>]*aria-label="[^"]+"/g) || []).length, 15, "every well named");
  assert.deepEqual(mounted, [], "no piece's board until one is chosen");
  // the starting position is try-moves.js's board, the printed face and all, with the 32 pieces on it, a named group
  // with one stop for the keyboard
  const start = startOf(SET, M);
  assert.ok(start.includes(`<div class="board" id="board"><svg viewBox="${VIEWBOX}" role="group" aria-label="The board in its starting position">`), start.slice(0, 400));
  for (const f of ["field", "lines", "river", "palace", "numbers", "talk"]) assert.match(start, new RegExp(`<use class="${f}"`));
  assert.equal((start.match(/class="bp"/g) || []).length, 32, "the starting position: 32 pieces, each choosing itself");
  assert.equal((start.match(/class="bp" tabindex="0"/g) || []).length, 1, "one stop for the keyboard");

  const forms = read("docs/data/forms.svg");
  const SCRIPT = { "oracle bone": "oracle", bronze: "bronze", seal: "seal" };
  for (const p of SET.pieces) {
    const g = GUIDE.pieces.find(x => x.id === p.id), id = p.id;
    for (const k of ["red", "black"]) {
      const d = p[k], body = cardOf(SET, p, g, M, k), at = s => body.indexOf(s), who = `${id} ${k}`;
      assert.ok(at(`<h2>${p.en}</h2>`) >= 0, who + " name");
      assert.equal((body.match(/<svg class="mg"/g) || []).length, 1, who + " diagram");
      assert.equal((body.match(/<p class="rule">/g) || []).length, 1, who + " rule, stated once");
      assert.ok(body.includes(p.rule.replace(/'/g, "&#39;")), who + " rule text");
      // the board's place heads its column, so it sits at one height for every piece
      assert.ok(at('<div class="pw-r"><div class="pw-slot">') >= 0 && at('<div class="pw-slot">') < at('<svg class="mg"'), who + " board first");
      // the saying that names the move, with its readings, where the data records one
      const sy = p.move_saying && SET.glossary.find(x => x.id === p.move_saying);
      assert.equal(body.includes('class="msay"'), !!sy, who + " saying");
      if (sy) assert.ok(body.includes(`<span class="sr">${sy.mark}, `), who + " saying " + sy.mark);
      // the side lifted: its top, character and readings, its story and its saying; the other side one tap away; and
      // every footnote its data cites
      const i = at(`<div class="side ${k}">`), part = body.slice(i);
      assert.ok(i > 0 && !body.includes(`<div class="side ${k === "red" ? "black" : "red"}">`), who + " one side");
      // (a run of characters in the English story, in its own lang, keeps whole: charcard.js zhRuns())
      assert.ok(part.includes(d.pinyin) && part.includes(d.jyutping) && part.includes(d.saying.text) && part.includes(CC.zhRuns(d.story.replace(/'/g, "&#39;"))), who + " words");
      assert.ok(part.includes(`class="sd-other" data-side="${k === "red" ? "black" : "red"}"`), who + " the other side");
      for (const key of Object.keys(d.refs || {})) assert.ok(body.includes(`data-term="fn:${id}/${k}/${key}"`), `${who} footnote ${key}`);
      // the well floor: a stop for each script its lineage sources name, in their order, then today's; each stop's
      // forms are on the forms sheet as well forms (red's elephant: 木 and 目, each in its place)
      const st = stopsOf(d), lin = (d.refs && d.refs.lineage) || [];
      assert.deepEqual(st.map(s => s.script), [...["oracle bone", "bronze", "seal"].filter(s => lin.some(f => f.script === s)), "today"], who + " stops");
      assert.equal((body.match(/class="ls pm"/g) || []).length, st.length, who + " stop buttons");
      for (const s of st.slice(0, -1)) for (const c of s.chars) {
        assert.match(forms, new RegExp(`<path id="f-well-[a-z-]+" data-char="${c}" data-script="${SCRIPT[s.script]}" data-use="well"`), `${who}: ${c} ${s.script}`);
      }
    }
  }
  assert.deepEqual(SET.pieces.filter(p => p.move_saying).map(p => p.id).sort(), ["elephant", "horse"]);
  assert.doesNotMatch(html, /href="#try"|id="try"/);
});
