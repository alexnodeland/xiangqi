// A page's import map must come before its first module script or module preload: Firefox (143, 2026-12) ignores an
// import map that arrives after a module load has started ("An import map is not allowed after a module load or preload
// has started"), so "three" never resolves and every 3D part of the page fails: the studio stuck on "Loading the model",
// Play's 3D board, the landing page's live set (2026-12-02; bar.js had gone into the head above the map). Chromium and
// Safari accept a late map, which is why only a Firefox reader saw it. `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

const dir = p => new URL("../" + p, import.meta.url);
const pages = ["", "zh-hant/", "zh-hans/", "yue/"].flatMap(d => readdirSync(dir("docs/" + d)).filter(f => f.endsWith(".html")).map(f => "docs/" + d + f));

test("every page's import map comes before any module script or preload", () => {
  let maps = 0;
  for (const p of pages) {
    const html = readFileSync(dir(p), "utf8"), map = html.search(/<script type="importmap"/);
    if (map < 0) continue;
    maps++;
    assert.equal((html.match(/<script type="importmap"/g) || []).length, 1, p + ": one import map");
    const first = html.search(/<script\b[^>]*\btype="module"|<link\b[^>]*\brel="modulepreload"/);
    assert.ok(first < 0 || map < first, `${p}: the import map is after a module load (Firefox ignores it)`);
  }
  assert.ok(maps >= 12, "the pages that use three.js are found in all three languages: " + maps);
});
