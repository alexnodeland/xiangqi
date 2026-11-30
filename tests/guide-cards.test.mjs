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
const { diagram } = await import("../docs/js/try-moves.js");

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

test("the guide builds one card per piece: name, diagram, saying, rule, board and both sides", async () => {
  const html = read("docs/guide.html");
  const script = html.match(/<script>\n\{\n([\s\S]*?)\n\}\n<\/script>/)[1];
  assert.match(script, /import\("\.\/" \+ R \+ "js\/try-moves\.js\?v=[0-9a-f]+"\)/, "the module is imported by a ./ path");
  // the page, as far as the script touches it
  const el = () => ({ innerHTML: "", html: "", insertAdjacentHTML(_, h) { this.html += h; } });
  const els = { board: el(), pieces: el(), jump: el(), open: el() }, tbody = el(), mounted = [];
  const doc = {
    documentElement: { dataset: {} },
    getElementById: id => els[id],
    querySelector: sel => (sel === "#talk tbody" ? tbody : { sel }),
    querySelectorAll: () => [],
  };
  const files = { "data/set.json": SET, "data/move-guide.json": GUIDE };
  const fetchStub = async url => ({ json: async () => files[url] });
  const M = { diagram, mount: (target, kind) => mounted.push([target.sel, kind]) };
  const run = new Function("document", "window", "fetch", "matchMedia", "location", "__M",
    script.replace(/import\("\.\/" \+ R \+ "js\/try-moves\.js\?v=[0-9a-f]+"\)/, "Promise.resolve(__M)"));
  run(doc, {}, fetchStub, () => ({ matches: false }), { hash: "" }, M);
  for (let i = 0; i < 20 && !els.jump.innerHTML.includes("soldier"); i++) await new Promise(r => setTimeout(r, 5));

  const cards = [...els.pieces.html.matchAll(/<article class="piece" id="(\w+)">([\s\S]*?)<\/article>/g)];
  assert.deepEqual(cards.map(c => c[1]), SET.pieces.map(p => p.id), "one card per piece, in the data's order");
  for (const [, id, body] of cards) {
    const p = SET.pieces.find(x => x.id === id);
    const at = s => body.indexOf(s);
    assert.ok(at(`<h3>${p.en}</h3>`) >= 0, id + " name");
    assert.equal((body.match(/<svg class="mg"/g) || []).length, 1, id + " diagram");
    assert.equal((body.match(/<p class="rule">/g) || []).length, 1, id + " rule, stated once");
    assert.ok(body.includes(p.rule.replace(/'/g, "&#39;")), id + " rule text");
    assert.ok(at('<div class="side red">') > at('<p class="rule">') && at('<div class="side black">') > at('<div class="side red">'), id + " sides after the rule");
    // the saying that names the move, with its readings, where the data records one
    const sy = p.move_saying && SET.glossary.find(g => g.id === p.move_saying);
    assert.equal(body.includes('class="msay"'), !!sy, id + " saying");
    if (sy) assert.ok(body.includes(`<span class="sr">${sy.mark}, `), id + " saying " + sy.mark);
  }
  assert.deepEqual(SET.pieces.filter(p => p.move_saying).map(p => p.id).sort(), ["elephant", "horse"]);
  // each card's board is mounted in its own card
  assert.deepEqual(mounted, SET.pieces.map(p => [`#${p.id} .move`, p.id]));
  // the jump list: how to play, then the pieces in the cards' order; no "Try the moves"
  assert.deepEqual([...els.jump.innerHTML.matchAll(/href="#(\w+)"/g)].map(m => m[1]), SET.pieces.map(p => p.id));
  assert.doesNotMatch(html, /href="#try"|id="try"/);
});
