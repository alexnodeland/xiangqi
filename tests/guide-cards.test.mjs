// The guide's piece cards (docs/guide.html #pieces): the page's own script, run here against the site's data with a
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

test("the Learn page's widget: one card per piece, built from the data, each with its diagram, rule, board's place and both sides", async () => {
  const html = read("docs/guide.html");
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
  const M = { diagram, grid, icon, piece, X, Y, VIEWBOX, mount: (target, kind) => mounted.push(kind) };
  // the cards are strings built apart from the page's wiring: the script hands its builders back to the test
  const run = new Function("document", "window", "fetch", "matchMedia", "location", "history", "addEventListener", "__M",
    script.replace(/import\("\.\/" \+ R \+ "js\/try-moves\.js\?v=[0-9a-f]+"\)/, "Promise.resolve(__M)") + "\n;return { cardOf, startOf };");
  const { cardOf, startOf } = run(doc, {}, fetchStub, () => ({ matches: false }), { hash: "" }, { replaceState() {} }, () => {}, M);
  for (let i = 0; i < 20 && !els.pw.innerHTML.includes("pw-pick"); i++) await new Promise(r => setTimeout(r, 5));

  // the picker: the starting position, then each piece in the data's order, each carrying the piece's name as its id,
  // so #horse lands on it; the card starts at the starting position, with no board mounted
  assert.deepEqual([...els.pw.innerHTML.matchAll(/role="tab" id="([\w-]+)" data-p="(\w+)"/g)].map(m => m[2]),
    ["start", ...SET.pieces.map(p => p.id)]);
  assert.deepEqual([...els.pw.innerHTML.matchAll(/role="tab" id="([\w-]+)"/g)].slice(1).map(m => m[1]), SET.pieces.map(p => p.id));
  assert.deepEqual(mounted, [], "no piece's board until one is chosen");
  // the starting position is try-moves.js's board, the printed face and all, with the 32 pieces on it
  const start = startOf(SET, M);
  assert.ok(start.includes(`<div class="board" id="board" aria-label="The board in its starting position"><svg viewBox="${VIEWBOX}" role="img">`), start.slice(0, 300));
  for (const f of ["field", "lines", "river", "palace", "numbers", "talk"]) assert.match(start, new RegExp(`<use class="${f}"`));
  assert.equal((start.match(/class="bp"/g) || []).length, 32, "the starting position: 32 pieces, each choosing itself");

  for (const p of SET.pieces) {
    const g = GUIDE.pieces.find(x => x.id === p.id), body = cardOf(SET, p, g, M), at = s => body.indexOf(s), id = p.id;
    assert.ok(at(`<h3>${p.en}</h3>`) >= 0, id + " name");
    assert.equal((body.match(/<svg class="mg"/g) || []).length, 1, id + " diagram");
    assert.equal((body.match(/<p class="rule">/g) || []).length, 1, id + " rule, stated once");
    assert.ok(body.includes(p.rule.replace(/'/g, "&#39;")), id + " rule text");
    // the board's place comes first, so it sits at one height for every piece
    assert.ok(at('<div class="pw-slot">') >= 0 && at('<div class="pw-slot">') < at('<svg class="mg"'), id + " board first");
    assert.ok(at('<div class="side red">') > at('<p class="rule">') && at('<div class="side black">') > at('<div class="side red">'), id + " sides after the rule");
    // the saying that names the move, with its readings, where the data records one
    const sy = p.move_saying && SET.glossary.find(x => x.id === p.move_saying);
    assert.equal(body.includes('class="msay"'), !!sy, id + " saying");
    if (sy) assert.ok(body.includes(`<span class="sr">${sy.mark}, `), id + " saying " + sy.mark);
    // each side: its top, character and readings in view; its story with the lineage tile, and its saying, one tap away;
    // and every footnote its data cites
    for (const k of ["red", "black"]) {
      const d = p[k], i = at(`<div class="side ${k}">`), part = body.slice(i, body.indexOf("</details></div>", i));
      // the top is the printed piece, named by what its top shows
      assert.ok(part.includes(icon({ side: k, kind: id }, d.top, "topimg")) && part.includes(d.pinyin) && part.includes(d.jyutping), `${id} ${k} head`);
      assert.equal((part.match(/<details class="sd-more">/g) || []).length, 2, `${id} ${k} story and saying folded`);
      assert.ok(part.includes(`img/lineage/${k}-`) && part.includes(d.saying.text), `${id} ${k} tile and saying`);
      for (const key of Object.keys(d.refs || {})) assert.ok(part.includes(`data-term="fn:${id}/${k}/${key}"`), `${id} ${k} footnote ${key}`);
    }
  }
  assert.deepEqual(SET.pieces.filter(p => p.move_saying).map(p => p.id).sort(), ["elephant", "horse"]);
  assert.doesNotMatch(html, /href="#try"|id="try"/);
});
