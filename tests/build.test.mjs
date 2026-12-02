// The Build page (docs/print.html, docs/css/build.css): what it draws is what the files are. The layer ruler's
// measures are the CAD scripts' (src/pieces.py, src/board.py), its pauses and every print's are the builds' pause
// heights, the kit's counts are the board's hardware, the spools are the release's filaments, every string its script
// builds has a translation, every moving picture has its pause, and its stylesheet takes its colours from the tokens.
// `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const HTML = read("docs/print.html"), CSS = read("docs/css/build.css");
const SCRIPT = HTML.slice(HTML.indexOf("<script>\n{"), HTML.indexOf("</script>", HTML.indexOf("<script>\n{")));

/** The numeric constants a FreeCAD script assigns at its top level (NAME = expr, or A, B = x, y), evaluated in order. */
function constants(file) {
  const scope = { math: Math };
  for (const line of read(file).split("\n")) {
    const m = line.match(/^([A-Z_][A-Z0-9_]*(?:, [A-Z_][A-Z0-9_]*)*) = ([^#]+?)\s*(?:#.*)?$/);
    if (!m) continue;
    const names = m[1].split(", "), expr = m[2].replace(/math\.sqrt/g, "Math.sqrt");
    try {
      const v = new Function(...Object.keys(scope), `return [${expr}];`)(...Object.values(scope));
      if (names.length === v.length && v.every(x => typeof x === "number")) names.forEach((n, i) => { scope[n] = v[i]; });
    } catch (e) { /* not a number: skip */ }
  }
  return scope;
}
const P = constants("src/pieces.py"), B = constants("src/board.py");
const LR = new Function(`return ${SCRIPT.match(/const LR = (\{[\s\S]*?\n\});/)[1]};`)();
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 0.006, `${what}: the page draws ${a}, the CAD says ${+b.toFixed(3)}`);

test("the layer ruler draws a piece as src/pieces.py makes it, printed top down", () => {
  const z = v => P.Z1 - v;  // print height: the top lies on the bed
  near(LR.piece.h, P.Z1 - P.Z0, "height");
  near(LR.piece.r, P.R_EQ, "radius");
  near(LR.piece.fillet, P.FILLET, "fillet");
  near(LR.piece.bulge, P.R_BARREL - Math.sqrt(P.R_BARREL ** 2 - (P.Z1 - P.Z0) ** 2 / 4), "the barrel's bulge");
  near(LR.piece.top[1], z(P.RECESS_Z), "the top's recess"); near(LR.piece.top[2], P.RECESS_R, "its radius");
  near(LR.piece.disc[0], z(P.WDISC_CEIL), "the disc pocket's floor"); near(LR.piece.disc[1], z(P.WDISC_FLOOR), "its mouth");
  near(LR.piece.disc[2], P.WDISC_D / 2, "its radius");
  near(LR.piece.mag[0], z(P.WDISC_FLOOR), "the magnet pocket"); near(LR.piece.mag[1], z(P.Z0 + P.BOTTOM_CAP), "its mouth");
  near(LR.piece.mag[2], P.MAG_R, "its radius");
  // a 1/2-inch disc about 1 mm thick on its pocket's floor; a 4 x 6 magnet snapped onto it
  near(LR.piece.steel[0], LR.piece.disc[0], "the disc"); near(LR.piece.steel[2], 12.7 / 2, "the disc's radius");
  near(LR.piece.magnet[0], LR.piece.steel[1], "the magnet on the disc"); near(LR.piece.magnet[1] - LR.piece.magnet[0], 6, "the magnet's length");
  assert.ok(LR.piece.magnet[1] <= LR.piece.mag[1], "the magnet sealed under the cap");
});

test("the layer ruler draws the board's two halves as src/board.py makes them, printed face down", () => {
  const { lid, tray } = LR.board;
  near(LR.board.h, B.T, "a half's thickness");
  near(lid.disc[0], B.SKIN_B, "the lid's skin over a disc"); near(lid.disc[1], B.SKIN_B + B.DISC_POCKET, "the disc pocket's mouth");
  near(lid.disc[2], B.DISC_D / 2, "its radius");
  near(lid.floor, B.FLOOR_B, "the lid's floor"); near(lid.guide[1] - lid.guide[0], B.GUIDE_T, "the move guide's inlay");
  near(tray.mag[0], B.SKIN_A, "the skin over a board magnet"); near(tray.mag[1], B.SKIN_A + B.MAG_POCKET, "the magnet pocket's mouth");
  near(tray.mag[2], B.MAG_D / 2, "its radius");
  near(tray.well[0], B.T - B.WELL_D, "a well's floor"); near(tray.well[2], B.PITCH / Math.SQRT2 - B.WELL_R, "the well's edge from the point");
  near(tray.lineage[1] - tray.lineage[0], B.LINEAGE_T, "the lineage inlay");
  near(tray.magnet[0], tray.mag[0], "the magnet on its pocket's floor"); near(tray.magnet[1] - tray.magnet[0], B.MAG_L, "its length");
});

test("every pause the page names is a height the builds pause at", () => {
  const piece = [P.Z1 - P.WDISC_FLOOR, P.Z1 - (P.Z0 + P.BOTTOM_CAP)].map(v => +v.toFixed(2));
  const board = [B.SKIN_B + B.DISC_POCKET, B.SKIN_A + B.MAG_POCKET].map(v => +v.toFixed(2));
  assert.deepEqual(piece, [2.6, 8.6]); assert.deepEqual(board, [2.4, 7.6]);
  const said = [...HTML.matchAll(/<li data-what="(piece|board)" data-k="[a-z-]+" data-h="([\d.]+)"><b class="t">([\d.]+) mm<\/b>/g)];
  assert.deepEqual(said.filter(m => m[1] === "piece").map(m => +m[2]), piece);
  assert.deepEqual(said.filter(m => m[1] === "board").map(m => +m[2]), board);
  for (const m of said) assert.equal(m[2], m[3], "a stop's label is its height");
  // each print's own line: the pieces' files pause as a piece does, the board's as the board
  for (const [file, h] of [["xiangqi-coupon", piece], ["xiangqi-pieces-red", piece], ["xiangqi-pieces-black", piece], ["xiangqi-hinge-coupon", board], ["xiangqi-board", board]]) {
    const li = HTML.slice(HTML.indexOf(`data-file="${file}.3mf"`), HTML.indexOf("</li>", HTML.indexOf(`data-file="${file}.3mf"`)));
    assert.match(li, new RegExp(`<a href="#pauses">${h[0]} and ${h[1]} mm</a>`), file);
  }
});

test("the kit's counts are the board's hardware", () => {
  const hw = Object.fromEntries([...read("src/board.py").matchAll(/"([a-z][^"]*)": (\d+)/g)].map(m => [m[1], +m[2]]));
  const n = cls => +HTML.match(new RegExp(`<li class="${cls}">[\\s\\S]*?<p class="k-n">(\\d+)</p>`))[1];
  assert.equal(n("k-mag"), hw["board magnets 4x6 (half A, sealed)"] + hw["catch magnets 4x6"] + hw["piece magnets 4x6"]);
  assert.equal(n("k-disc"), Object.entries(hw).find(([k]) => k.startsWith("steel discs"))[1] + hw["piece magnets 4x6"]);
  assert.equal(n("k-bump"), hw["rubber bumpers 8 mm x 2-2.5 mm (feet)"]);
});

test("the spools are the release's filaments: the studio's first theme, in Bambu's catalogue", () => {
  const studio = JSON.parse(read("data/studio.json")), cat = JSON.parse(read("data/bambu-pla.json"));
  const hex = code => cat.colours.find(c => c.code === code).hex.toUpperCase(), t = studio.themes[0];
  const pla = Object.fromEntries([...CSS.matchAll(/--pla-([a-z]+):(#[0-9A-Fa-f]{6})/g)].map(m => [m[1], m[2].toUpperCase()]));
  assert.equal(pla.bronze, hex(t.red[0])); assert.equal(pla.beige, hex(t.red[1])); assert.equal(pla.latte, hex(t.board[0]));
  assert.equal(pla.cocoa, hex(t.board[1])); assert.equal(hex(t.board[2]), pla.beige, "the board's lines are the same Beige");
  // Black as every drawing of the set on the site softens it (site.css, a piece standing alone)
  assert.equal(hex(t.red[2]), "#000000"); assert.match(read("docs/css/site.css"), new RegExp(`var\\(--xq-red-glyph,${pla.black}\\)`));
});

test("build.css takes every colour from the tokens, but for the set's own materials: its filaments and its metals", () => {
  const css = CSS.replace(/\/\*[\s\S]*?\*\//g, "").replace(/--(?:pla|metal)-[a-z-]+:#[0-9A-Fa-f]{6}/g, "");
  // the metals are greys, whatever the design: no hue a reader could take for a colour of the set
  for (const [, h] of CSS.matchAll(/--metal-[a-z-]+:#([0-9A-Fa-f]{6})/g)) {
    const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
    assert.ok(Math.max(r, g, b) - Math.min(r, g, b) <= 10, `#${h} is a grey`);
  }
  assert.deepEqual(css.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|(?:linear|radial|conic)-gradient/g) || [], []);
  for (const v of css.matchAll(/border-radius:([^;}!]+)/g)) assert.ok(v[1].split(/\s+/).every(p => p === "50%" || p === "0" || p.startsWith("var(--r-")), v[1]);
  for (const v of css.matchAll(/box-shadow:([^;}!]+)/g)) assert.doesNotMatch(v[1], /rgba?\(|#/, v[1]);
});

test("every string the page's script builds has its translation", () => {
  const zh = JSON.parse(read("data/i18n/zh-Hant.json")).js;
  const said = [...SCRIPT.matchAll(/\bt\("([^"]+)"\)/g)].map(m => m[1]);
  assert.ok(said.length >= 4);
  for (const s of said) assert.ok(s in zh, `"${s}" has no "js" translation`);
  assert.doesNotMatch(SCRIPT, /\bt\((?!")/, "t() takes a literal, so this test can see it");
});

test("every moving picture is in a figure, so its script gives it a pause (WCAG 2.2.2)", () => {
  const body = HTML.slice(HTML.indexOf("<main>"), HTML.indexOf("</main>"));
  const moving = [...body.matchAll(/<(video[^>]*data-loop|div class="obj[^"]*" data-shot)/g)];
  assert.ok(moving.length >= 5);
  for (const m of moving) {
    const before = body.slice(0, m.index);
    assert.ok(before.lastIndexOf("<figure") > before.lastIndexOf("</figure>"), `${m[1]}: not in a figure`);
  }
  assert.match(SCRIPT, /document\.querySelectorAll\("video\[data-loop\], \.obj\[data-shot\]"\)\.forEach/);
  assert.match(SCRIPT, /saveData/, "a slow or metered line keeps the stills");
});
