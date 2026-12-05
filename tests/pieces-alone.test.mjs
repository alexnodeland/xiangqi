// The set as the site shows it outside the 2D boards: a piece standing alone (a picker, a card, the play page's tray,
// the rules card) is the printed piece, rim and all, drawn by piece.js icon() as the boards draw theirs; a lineage
// tile is round, as the well it lines; and the landing page's 3D models wear the studio's first theme without a
// design, as every board does. `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import * as D from "../docs/js/design.js";
import { meshSlot, readDesign } from "../docs/js/board3d.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const STUDIO = JSON.parse(read("data/studio.json")), CATALOGUE = JSON.parse(read("data/bambu-pla.json"));
globalThis.window ??= globalThis;
globalThis.document ??= { documentElement: { dataset: {} } };
globalThis.matchMedia ??= () => ({ matches: false });
const P = await import("../docs/js/piece.js");
const TM = await import("../docs/js/try-moves.js");

test("a piece standing alone is the boards' piece, edge to edge, named or hidden from screen readers", () => {
  const svg = P.icon({ side: "black", kind: "cannon" }, "Black cannon", "pc-top");
  assert.ok(svg.startsWith(`<svg class="xq-pc pc-top" viewBox="${-P.PIECE.r} ${-P.PIECE.r} ${2 * P.PIECE.r} ${2 * P.PIECE.r}" role="img" aria-label="Black cannon" focusable="false">`), svg);
  assert.ok(svg.endsWith(`${P.piece({ side: "black", kind: "cannon" })}</svg>`));
  assert.match(P.icon({ side: "red", kind: "horse" }), /aria-hidden="true"/);
  // the boards draw the same piece (try-moves.js re-exports piece.js, here under another address)
  assert.equal(TM.piece({ side: "red", kind: "horse" }, 60, 118), P.piece({ side: "red", kind: "horse" }, 60, 118));
  assert.equal(TM.icon({ side: "red", kind: "horse" }, "x"), P.icon({ side: "red", kind: "horse" }, "x"));
});

test("no page or script shows a top as an image any more: every piece is drawn as printed", () => {
  const files = ["docs/index.html", "docs/guide.html", "docs/learn-pieces.html", "docs/learn-reading.html", "docs/learn-strategy.html", "docs/learn-talk.html", "docs/play.html", "docs/studio.html", "docs/print.html", "docs/build-pauses.html", "docs/build-case.html", "docs/rules-card.html", "docs/sources.html",
    ...readdirSync(new URL("../docs/js/", import.meta.url)).filter(f => f.endsWith(".js")).map(f => "docs/js/" + f)];
  for (const f of files) assert.doesNotMatch(read(f), /<img[^>]*img\/tops\/|src="\$\{[^}]*top\(/, f);
  // the play page's setup draws its two generals in its markup: the same markup icon() makes
  const play = read("docs/play.html"), tops = play.match(/data\/tops\.svg\?v=([0-9a-f]{10})/)[1];
  for (const side of ["red", "black"]) {
    assert.ok(play.includes(P.icon({ side, kind: "general" })), side);
  }
  assert.equal(read("docs/js/piece.js").match(/data\/tops\.svg\?v=([0-9a-f]{10})/)[1], tops, "one sheet, one address");
});

test("a piece standing alone wears the first theme, or the design where its top stays legible", () => {
  const L = D.defaultLook(STUDIO, CATALOGUE).vars, css = read("docs/css/site.css");
  const lit = (sel, prop) => css.match(new RegExp(`(?:^|\\})\\.xq-pc ${sel.replace(/\./g, "\\.")}\\{${prop}:(#[0-9A-Fa-f]{6})\\}`, "m"))[1];
  for (const side of ["red", "black"]) {
    assert.equal(lit(`.disc.${side}`, "fill").toUpperCase(), L[`--xq-${side}-disc`].toUpperCase(), side);
    assert.equal(lit(`.glyph.${side}`, "fill").toUpperCase(), L[`--xq-${side}-glyph`].toUpperCase(), side);
    assert.equal(lit(`.rim.${side}`, "stroke").toUpperCase(), L[`--xq-${side}-body`].toUpperCase(), side);
    // the design's colors only under its legibility class, so a rim never wears a design round a first-theme disc
    for (const [part, prop, role] of [["disc", "fill", "disc"], ["glyph", "fill", "glyph"], ["rim", "stroke", "body"]]) {
      // (falling back to the first theme's, for a look cached before the role existed)
      assert.ok(css.includes(`.xq-tops-${side} .xq-pc .${part}.${side}{${prop}:var(--xq-${side}-${role},${L[`--xq-${side}-${role}`]})}`), `${side} ${part}`);
    }
  }
  assert.match(css, /\.xq-pc \.rim\{fill:none;stroke-width:7\.77\}/);
});

test("a lineage tile is round, as the well it lines: 11 mm of the 23 mm tile, in the first theme without a design", () => {
  const css = read("docs/css/site.css"), pct = +css.match(/img\.xq-lin\{clip-path:circle\(([\d.]+)%\);filter:url\(#xq-lin0\)\}/)[1];
  assert.ok(Math.abs(pct / 100 - 11 / 23) < 0.0001, String(pct));
  assert.match(read("src/glyphs.py"), /"lineage-%s\.png" % lid\), allp, 23\.0,/);
  assert.match(css, /\.xq-tiles img\.xq-lin\{filter:url\(#xq-lin\)\}/);
  assert.match(D.defaultLook(STUDIO, CATALOGUE).defs0, /<filter id="xq-lin0"/);
});

test("the landing page's models wear the studio's first theme without a design, slot by slot as the studio has them", () => {
  // js/story.js gives the live set the first theme's materials (design.js materials() of the studio's first theme),
  // which are the 3D board's (board3d.js readDesign() without a design), slot by slot
  const src = read("docs/js/story.js");
  assert.match(src, /const first = \(\) => D\.materials\(theme\(studio\.themes\[0\]\), catalogue\);/);
  assert.match(src, /return \{ mats: first\(\), off: new Set\(\), studio, sweep, script, tops \};/);
  const first = { colours: Object.fromEntries(["board", "red", "black"].map(g => [g, [...STUDIO.themes[0][g]]])), off: new Set() };
  const mats = D.materials(first, CATALOGUE), three = readDesign(null, STUDIO, CATALOGUE).slots;
  for (const g of ["board", "red", "black"]) {
    assert.deepEqual(mats[g].map(m => [m.hex, m.roughness, m.metalness]), three[g].map(m => [m.hex, m.roughness, m.metalness]), g);
  }
  // and every node of every model has the slot the studio gives it
  const names = file => {  // the node names in a .glb's JSON chunk
    const b = readFileSync(new URL("../docs/models/" + file, import.meta.url)), n = b.readUInt32LE(12);
    return JSON.parse(b.subarray(20, 20 + n).toString("utf8")).nodes.map(nd => nd.name).filter(Boolean);
  };
  let n = 0;
  for (const file of readdirSync(new URL("../docs/models/", import.meta.url)).filter(f => f.endsWith(".glb"))) {
    // a sliced piece's sections repeat its parts' names, which Blender suffixes (.001): the site reads them without it;
    // the pauses' cut faces (pauses.glb, "<part>__cut") are their part's
    for (const name of names(file).map(x => x.replace(/__cut$/, "").replace(/(body|text|disc|glyph|bottom)[._]?\d+$/, "$1"))) {
      if (/^(board|red|black)-/.test(name)) { assert.ok(meshSlot(name, STUDIO), `${file}: ${name}`); n++; }
    }
  }
  assert.ok(n > 60, `${n} nodes`);
  // and it lights them as the studio does, design or not
  assert.match(read("docs/js/loops.js"), /r\.toneMapping = THREE\.NeutralToneMapping;/);
});
