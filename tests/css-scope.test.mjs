// site.css is on every page, and SVG2 makes a shape's geometry (width, height, x, y, r, rx, cx, cy, transform) CSS
// properties: so a bare class rule there that sizes or places an HTML control also sizes every board shape that shares
// its class. The colourway's buttons were `.way` with width:100%, and the board's square round a piece in the way
// (`<rect class="way">`, try-moves.js MARK.square) stretched across the whole board on Play and Learn. No bare class
// rule in site.css may set geometry on a class the scripts or pages draw on an SVG shape.
// `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

const dir = p => new URL("../" + p, import.meta.url);
const read = p => readFileSync(dir(p), "utf8");
const files = [
  ...readdirSync(dir("docs/js")).filter(f => f.endsWith(".js")).map(f => "docs/js/" + f),
  ...readdirSync(dir("docs")).filter(f => f.endsWith(".html")).map(f => "docs/" + f),
];
const SHAPE = /<(rect|circle|ellipse|line|polyline|polygon|path|text|tspan|use|g)\b[^>]*?\bclass="([^"]+)"/g;
const GEOMETRY = /(?<![-\w])(width|height|x|y|r|rx|ry|cx|cy|transform|display)\s*:/;
// a selector that is one class alone, perhaps with attribute and pseudo-class tests: it reaches every element with it
const BARE = /^\.([\w-]+)((?:\[[^\]]*\]|:{1,2}[\w-]+(?:\([^)]*\))?)*)$/;

const svgClasses = () => {
  const names = new Set();
  for (const f of files) for (const m of read(f).matchAll(SHAPE))
    for (const c of m[2].split(/\s+/)) if (/^[\w-]+$/.test(c)) names.add(c);
  return names;
};

test("no bare class rule in site.css sets geometry on a class drawn on an SVG shape", () => {
  const svg = svgClasses(), css = read("docs/css/site.css").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.ok(svg.has("mv") && svg.has("cap"), "the board's marks are found");
  const hits = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!GEOMETRY.test(m[2])) continue;
    for (const sel of m[1].split(",").map(s => s.trim())) {
      const b = sel.match(BARE);
      if (b && svg.has(b[1])) hits.push(`${sel} {${m[2].slice(0, 60)}…}`);
    }
  }
  assert.deepEqual(hits, [], "scope these rules or rename the HTML control's class");
});
