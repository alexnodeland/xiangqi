// Every 2D board on the site is the printed board seen from above (docs/js/try-moves.js grid()): the whole open board in
// its box, its points where the 3D board's are, the body, the field and the face's parts from data/board-face.svg (the
// print's own outlines, src/face_web.py), and each inscription gone when the reader's design leaves it out, as on the
// 3D board. `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as D from "../docs/js/design.js";
import { BOARD, toWorld } from "../docs/js/board3d.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const STUDIO = JSON.parse(read("data/studio.json")), CATALOGUE = JSON.parse(read("data/bambu-pla.json"));
globalThis.window ??= globalThis;
globalThis.document ??= { documentElement: { dataset: {} } };
globalThis.matchMedia ??= () => ({ matches: false });
const TM = await import("../docs/js/try-moves.js");
const SHEET = read("docs/data/board-face.svg");
const FACE_FEATURES = STUDIO.features.filter(f => f.where === "face").map(f => f.id);

test("the board's box is the open board's, the 3D model's and the CAD's", () => {
  assert.equal(TM.BODY.x / 1000, BOARD.x);
  assert.equal(TM.BODY.y / 1000, BOARD.z);
  const [, bx, by] = read("src/board.py").match(/^BX, BY = ([\d.]+), ([\d.]+)/m);
  assert.deepEqual([+bx, +by], [TM.BODY.x, TM.BODY.y]);
  // 100 units a point, the printed pitch
  assert.ok(Math.abs(TM.MM * 23 - 100) < 1e-12);
  // the boxes the pages give the drawing are its shape, so the drawing fills them exactly
  const ratio = `${2 * TM.BODY.x}/${2 * TM.BODY.y}`;
  assert.match(read("docs/css/guide.css"), new RegExp(`\\.try-field\\{position:relative;aspect-ratio:${ratio}\\}`));
  assert.match(read("docs/css/guide.css"), new RegExp(`\\.board\\{aspect-ratio:${ratio}\\}`));
  const play = read("docs/css/play.css");
  assert.equal(play.match(/\* 225 \/ 246\)/g).length, 1, "the stage sizes the board by its box, in one rule every layout feeds");
  assert.doesNotMatch(play + read("docs/css/guide.css"), /809859|920\/1136/);
  // a tap target is a point's pitch wide (at least a fingertip)
  const w = +read("docs/css/guide.css").match(/\.try-hits button\{position:absolute;width:max\(44px,([\d.]+)%\)/)[1];
  assert.ok(Math.abs(w - 100 * 100 / TM.VIEW.w) < 0.01, `${w}%`);
  for (const f of ["docs/js/try-moves.js", "docs/js/play.js", "docs/index.html", "docs/guide.html", "docs/learn-pieces.html", "docs/learn-reading.html", "docs/learn-strategy.html"]) {
    assert.doesNotMatch(read(f), /viewBox="0 0 920 1136"|\/ 9\.2\b|\/ 11\.36\b|\/ 920\b|\/ 1136\b/, f);
  }
});

test("every point lies where the 3D board's lies, as a share of the same box", () => {
  for (let x = 0; x <= 8; x++) for (let y = 0; y <= 9; y++) {
    const q = TM.pct(TM.X(x), TM.Y(y)), w = toWorld(x, y);
    assert.ok(Math.abs(q.left / 100 - (w.x + BOARD.x) / (2 * BOARD.x)) < 1e-9, `${x},${y} across`);
    assert.ok(Math.abs(q.top / 100 - (w.z + BOARD.z) / (2 * BOARD.z)) < 1e-9, `${x},${y} down`);
  }
  // the 3D board's straight-down view scales the same box by the same board (play3d.js topPose)
  assert.match(read("docs/js/play3d.js"), /perMetre = Math\.min\(w \/ \(2 \* BOARD\.x\), h \/ \(2 \* BOARD\.z\)\)/);
  // and the face's millimetres land on the points: the sheet's frame (y up, fold line at 0) under grid()'s transform
  const svg = TM.grid(), [, k] = svg.match(/<g transform="matrix\(([\d.e-]+) 0 0 -[\d.e-]+ 460 568\)">/);
  for (let x = 0; x <= 8; x++) for (let y = 0; y <= 9; y++) {
    const mm = { x: (x - 4) * 23, y: (4.5 - y) * 23 };  // red's half (y 5-9) is y < 0, the face's half A
    assert.ok(Math.abs(460 + +k * 100 * mm.x - TM.X(x)) < 1e-9 && Math.abs(568 - +k * 100 * mm.y - TM.Y(y)) < 1e-9, `${x},${y}`);
  }
});

test("grid() draws the body, the field and every part of the printed face, from the one sheet", () => {
  const svg = TM.grid();
  assert.match(svg, new RegExp(`<rect class="body" x="${TM.VIEW.x}" y="${TM.VIEW.y}" width="${TM.VIEW.w}" height="${TM.VIEW.h}"`));
  const uses = [...svg.matchAll(/<use class="([a-z]+)" href="([^"]+)#([a-z]+)"\/>/g)];
  assert.deepEqual(uses.map(u => u[1]), ["field", ...TM.FACE]);
  for (const [, cls, href, id] of uses) {
    assert.equal(cls, id);
    assert.equal(href, TM.SHEET);
  }
  assert.match(TM.SHEET, /data\/board-face\.svg\?v=[0-9a-f]{10}$/);
  // the layers the pages draw into, over the face
  assert.match(svg, /<\/g>\n<g class="under"><\/g><g class="pcs"><\/g><g class="over"><\/g>$/);
  assert.doesNotMatch(svg, /NaN|undefined|<text/);
  // turned round for black at the bottom, about the board's centre (the point between the two middle ranks)
  assert.doesNotMatch(svg, /rotate\(/);
  assert.match(TM.grid(true), /<g class="face" transform="rotate\(180 460 568\)">/);
  assert.equal((TM.Y(4) + TM.Y(5)) / 2, 568);
  assert.equal(TM.X(4), 460);
});

test("the sheet holds every part grid() draws, each a feature the studio prints on the face", () => {
  const ids = [...SHEET.matchAll(/<g id="([a-z]+)">/g)].map(m => m[1]);
  assert.deepEqual(ids, ["field", ...TM.FACE]);
  // the inscriptions are exactly the studio's face features; the field and lines are always printed
  assert.deepEqual(TM.FACE.filter(f => f !== "lines").sort(), [...FACE_FEATURES].sort());
  for (const id of ids) {
    const slot = id === "field" ? "2" : "3";  // the field in slot 2, lines and inscriptions in slot 3
    for (const half of ["A", "B"]) assert.ok(STUDIO.slots.board[slot].includes(`board-${id}-${half}`), `${id} ${half}`);
    const g = SHEET.match(new RegExp(`<g id="${id}">(.*?)</g>`))[1];
    assert.deepEqual([...g.matchAll(/<path class="([ab])" fill-rule="evenodd" d="M[-\d]/g)].map(m => m[1]), ["a", "b"], id);
  }
  assert.doesNotMatch(SHEET, /\bfill=|stroke|style=/, "the page gives the colours");
});

test("each inscription leaves every 2D board when the design leaves it out, as on the 3D board", () => {
  const css = read("docs/css/guide.css");
  for (const id of FACE_FEATURES) {
    const look = D.resolve(`d=1&board=10104.10100.10101&red=13405.10401.10205&black=10604.11602.10100&off=${id}`, STUDIO, CATALOGUE);
    assert.ok(look.cls.split(" ").includes(`xq-no-${id}`), id);
    const rule = css.match(/([^{}]*)\{display:none\}/g).find(r => r.includes(`.xq-no-${id} `));
    assert.ok(rule && rule.includes(`.xq-no-${id} :is(.try-field,.board) .face .${id}`), id);
    // the 3D board prints it in the field's slot instead: the same as not there
    assert.deepEqual(D.meshSlot(`board-${id}-A`, STUDIO, new Set([id])), { group: "board", slot: 2 });
  }
  // features not on the face (the tray's lineage, the lid's guide, the pieces') leave the boards alone
  const l = D.resolve("d=1&board=10104.10100.10101&red=13405.10401.10205&black=10604.11602.10100&off=lineage.guide.side.saying", STUDIO, CATALOGUE);
  assert.doesNotMatch(l.cls, /xq-no-/);
  // and every part takes its slot's colour: body slot 1, field slot 2, the rest slot 3
  assert.match(css, /:is\(\.try-field,\.board\) \.body\{fill:var\(--xq-body,/);
  assert.match(css, /:is\(\.try-field,\.board\) \.face \.field\{fill:var\(--xq-field,/);
  assert.match(css, /:is\(\.try-field,\.board\) \.face use:not\(\.field\)\{fill:var\(--xq-line,/);
  const m = D.materials(D.parse("d=1&board=10104.10100.10101&red=13405.10401.10205&black=10604.11602.10100", STUDIO, CATALOGUE), CATALOGUE);
  const v = D.roles(m);
  assert.deepEqual([v["--xq-body"], v["--xq-field"], v["--xq-line"]], m.board.map(s => s.hex));
});

test("a piece on a board is the printed piece from above: its disc, its glyph as inlaid, and its rim out to its edge", () => {
  // src/pieces.py: 10.704 mm to the edge, the top's recess (disc and glyph) 8.918 mm
  const [, edge] = read("src/pieces.py").match(/^R_EQ = ([\d.]+)/m), [, recess] = read("src/pieces.py").match(/^RECESS_R, RECESS_Z = ([\d.]+),/m);
  assert.ok(Math.abs(TM.PIECE.r - edge * TM.MM) < 0.01 && Math.abs(TM.PIECE.disc - recess * TM.MM) < 0.01);
  const svg = TM.piece({ side: "red", kind: "cannon" }, 160, 218);
  assert.match(svg, new RegExp(`^<circle class="disc red" cx="160" cy="218" r="${TM.PIECE.disc}"/>`));
  // the glyph is the sheet's, in its millimetres (y up) centred on the point
  const [, href, k] = svg.match(/<use class="glyph red" href="([^"]+)" transform="matrix\(([\d.e-]+) 0 0 -[\d.e-]+ 160 218\)"\/>/);
  assert.equal(href, TM.TOPS + "#red-canon");
  assert.ok(Math.abs(+k * 100 - TM.MM) < 1e-9);
  const TOPS = read("docs/data/tops.svg");
  for (const side of ["red", "black"]) for (const kind of ["general", "advisor", "elephant", "horse", "chariot", "cannon", "soldier"]) {
    assert.match(TOPS, new RegExp(`<g id="${TM.topId({ side, kind })}"><path class="a" fill-rule="evenodd" d="M`));
  }
  assert.doesNotMatch(TOPS, /\bfill=|stroke|style=/, "the page gives the colours");
  const [, r] = svg.match(/<circle class="rim red" cx="160" cy="218" r="([\d.]+)"\/>/);
  const band = +read("docs/css/guide.css").match(/:is\(\.try-field,\.board\) \.rim\{fill:none;stroke-width:([\d.]+)\}/)[1];
  assert.ok(Math.abs(+r - band / 2 - TM.PIECE.disc) < 0.01 && Math.abs(+r + band / 2 - TM.PIECE.r) < 0.01, `${r} ± ${band / 2}`);
  // the marks that ring a piece stay clear of its edge: the chosen piece's halo, a piece in the way, one to capture
  assert.match(TM.MARK.square(0, 0), /x="9" y="67" width="102"/);
  assert.ok(+TM.MARK.target(0, 0).match(/r="([\d.]+)"/)[1] - 3 > TM.PIECE.r);
});

test("boards and pieces drawn the old way, with a clip path's id first, still come out right", () => {
  // pages written before the pieces were drawn as printed passed a clip path's id: it is ignored, never a turn or a place
  assert.doesNotMatch(TM.grid("puck"), /rotate\(/);
  assert.match(TM.grid("puck", true), /rotate\(180 460 568\)/);
  assert.equal(TM.piece({ side: "red", kind: "horse" }, "clip", 60, 118), TM.piece({ side: "red", kind: "horse" }, 60, 118));
  assert.equal(TM.piece({ side: "red", kind: "horse" }, "clip"), TM.piece({ side: "red", kind: "horse" }));
});
