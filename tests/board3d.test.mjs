// docs/js/board3d.js, the pure part of the play page's 3D board: points and the studio's model, taps, the camera's
// side, and the reader's studio colors. `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { BOARD, FACE, FINISH, PIECE_TOP, PITCH, SOFT, VIEW, camera, cameraAt, fill, meshSlot, playView, project, readDesign, reader, tapPoint, toPoint, toWorld } from "../docs/js/board3d.js";
import { opening } from "../docs/js/moves.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const STUDIO = JSON.parse(read("data/studio.json")), CATALOGUE = JSON.parse(read("data/bambu-pla.json"));
const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} vs ${b}`);

test("each point lies where the studio's full set puts it, and back again", () => {
  // studio.js buildSet: files at 23 mm, red's back rank at z +103.5 mm, black's at −103.5, the river between ±11.5
  close(toWorld(0, 9).x, -0.092, "red's left chariot, x");
  close(toWorld(0, 9).z, 0.1035, "red's left chariot, z");
  close(toWorld(8, 0).x, 0.092, "black's chariot on file a's far side, x");
  close(toWorld(8, 0).z, -0.1035, "black's back rank, z");
  close(toWorld(4, 5).z, 0.0115, "red's river bank");
  close(toWorld(4, 4).z, -0.0115, "black's river bank");
  close(toWorld(1, 7).z, 0.0575, "red's cannon rank");
  close(toWorld(0, 6).z, 0.0345, "red's soldier rank");
  for (let x = 0; x <= 8; x++) for (let y = 0; y <= 9; y++) {
    const w = toWorld(x, y);
    assert.deepEqual(toPoint(w.x, w.z), { x, y });
  }
});

test("a place on the face counts as its nearest point only within half a pitch", () => {
  const c = toWorld(4, 9);
  assert.deepEqual(toPoint(c.x + 0.011, c.z), { x: 4, y: 9 });
  assert.deepEqual(toPoint(c.x + 0.012, c.z), { x: 5, y: 9 }, "past half a pitch, the next point is nearer");
  // between four points, diagonally: more than half a pitch from each
  assert.equal(toPoint(c.x + 0.0115, c.z - 0.0115), null);
  assert.deepEqual(toPoint(c.x + 0.008, c.z - 0.008), { x: 4, y: 9 });
  // off the grid's edges
  assert.equal(toPoint(-0.092 - 0.012, 0.1035), null);
  assert.equal(toPoint(0, 0.1035 + 0.012), null);
});

test("the reader's right hand and the camera turn round for black", () => {
  const dot = (v, w) => v[0] * w.x + v[2] * w.z;
  // each side's left corner on its own back rank is on its left: red's a0 is (0, 9), black's (as black sees it) (8, 0)
  assert.ok(dot(reader("red").right, toWorld(0, 9)) < 0);
  assert.ok(dot(reader("black").right, toWorld(8, 0)) < 0);
  assert.ok(dot(reader("black").right, toWorld(0, 0)) > 0);
  // and each side's own back rank is the near one
  assert.ok(dot(reader("red").toward, toWorld(4, 9)) < 0 && dot(reader("black").toward, toWorld(4, 0)) < 0);
  const r = cameraAt("red", 1, 0.5), b = cameraAt("black", 1, 0.5);
  assert.ok(r.z > 0 && b.z < 0 && r.y > FACE && Math.abs(r.z + b.z) < 1e-12);
});

test("a tap lands on the piece it meets first, then on the face's nearest point", () => {
  const pieces = opening().map(p => ({ x: p.x, y: p.y }));
  const down = (x, z) => ({ origin: { x, y: 0.5, z }, dir: { x: 0, y: -1, z: 0 } });
  // straight down onto a piece, near its rim
  const h = toWorld(7, 9);
  let r = down(h.x + 0.010, h.z);
  assert.deepEqual(tapPoint(r.origin, r.dir, pieces), { x: 7, y: 9 });
  // onto an empty point, within half a pitch
  const e = toWorld(4, 5);
  r = down(e.x - 0.009, e.z + 0.005);
  assert.deepEqual(tapPoint(r.origin, r.dir, pieces), { x: 4, y: 5 });
  // between points: nothing
  r = down(e.x + 0.0115, e.z - 0.0115);
  assert.equal(tapPoint(r.origin, r.dir, pieces), null);
  // from a tilted camera behind red, a ray that grazes the front of red's horse on h0 and would reach the face behind
  // it: the piece wins
  const from = { x: h.x, y: PIECE_TOP + 0.3, z: h.z + 0.3 }, to = { x: h.x, y: FACE + 0.002, z: h.z + 0.01 };
  const len = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
  const dir = { x: (to.x - from.x) / len, y: (to.y - from.y) / len, z: (to.z - from.z) / len };
  assert.deepEqual(tapPoint(from, dir, pieces), { x: 7, y: 9 });
  // the same ray with no piece there lands on the face beyond, on the point behind
  assert.deepEqual(tapPoint(from, dir, []), { x: 7, y: 9 }, "the face behind the rim is still h0's point");
  // a ray going up never lands
  assert.equal(tapPoint({ x: 0, y: 0.5, z: 0 }, { x: 0, y: 1, z: 0 }, pieces), null);
});

test("the reader's studio colors: a saved design, or the studio's first theme when there is none or it's unreadable", () => {
  const hex = code => CATALOGUE.colours.find(e => e.code === code).hex.toUpperCase();
  const theme = STUDIO.themes[0];
  const plain = readDesign(null, STUDIO, CATALOGUE);
  assert.equal(plain.saved, false);
  assert.deepEqual(plain.slots.board.map(s => s.hex), theme.board.map(c => SOFT[hex(c)] || hex(c)));
  for (const junk of ["", "garbage", "d=2&board=1.2.3", "%%%", 42, undefined]) {
    assert.deepEqual(readDesign(junk, STUDIO, CATALOGUE), plain, String(junk));
  }
  // a design as the studio saves it: one group with a custom color, one with a catalog color, one unreadable
  const code = CATALOGUE.colours.find(e => e.line === "PLA Matte" && !SOFT[e.hex.toUpperCase()]).code;
  const d = readDesign(`d=1&board=${theme.board.join(".")}&red=ff8800.${code}.${theme.red[2]}&black=nonsense&off=river.bogus&view=set`,
    STUDIO, CATALOGUE);
  assert.equal(d.saved, true);
  assert.deepEqual(d.slots.red[0], { hex: "#FF8800", roughness: 0.5, metalness: 0 }, "a custom color prints like PLA Basic");
  assert.deepEqual(d.slots.red[1], { hex: SOFT[hex(code)] || hex(code), roughness: FINISH["PLA Matte"][0], metalness: FINISH["PLA Matte"][1] });
  assert.deepEqual(d.slots.black, plain.slots.black, "an unreadable group keeps the theme");
  assert.deepEqual([...d.off], ["river"], "only features the studio has");
  // the white and black no plastic is are softened, as the studio does
  const white = CATALOGUE.colours.find(e => e.hex.toUpperCase() === "#FFFFFF").code;
  assert.equal(readDesign(`d=1&board=${white}.${white}.${white}&red=${theme.red.join(".")}&black=${theme.black.join(".")}`, STUDIO, CATALOGUE)
    .slots.board[0].hex, "#F1EEE8");
});

test("every mesh of the models wears a slot, as in the studio, and a feature left off wears the slot around it", () => {
  const names = file => {  // the node names in a .glb's JSON chunk
    const b = readFileSync(new URL("../docs/models/" + file, import.meta.url)), n = b.readUInt32LE(12);
    return JSON.parse(b.subarray(20, 20 + n).toString("utf8")).nodes.map(nd => nd.name).filter(Boolean);
  };
  const meshes = file => names(file).filter(n => !["halfA", "halfB", "piece"].includes(n));
  for (const file of ["board.glb", "red-horse.glb", "black-canon.glb"]) {
    for (const n of meshes(file)) assert.ok(meshSlot(n, STUDIO), `${file}: ${n} has no slot`);
  }
  assert.deepEqual(meshSlot("board-river-A", STUDIO), { group: "board", slot: 3 });
  assert.deepEqual(meshSlot("board-river-A", STUDIO, new Set(["river"])), { group: "board", slot: 2 });
  assert.deepEqual(meshSlot("red-horse-glyph", STUDIO), { group: "red", slot: 3 });
  assert.deepEqual(meshSlot("black-canon-text", STUDIO, new Set(["side"])), { group: "black", slot: 1 });
  assert.equal(meshSlot("halfA", STUDIO), null);
});

test("the 3D board's finishes and softened colors are the studio's own", () => {
  // the studio keeps these in docs/js/studio.js; play3d.js must never drift from them
  const src = read("docs/js/studio.js");
  const lit = name => new Function("return " + src.match(new RegExp(`const ${name} = (\\{[\\s\\S]*?\\});`))[1])();
  assert.deepEqual(FINISH, lit("FINISH"));
  assert.deepEqual(SOFT, lit("SOFT"));
  assert.match(read("docs/js/saved.js"), /export const STORE = "xq-studio"/, "the studio still keeps its design under xq-studio");
  assert.equal(PITCH, 0.023);
});

test("the playing view fills its box: the near edge at 92–96% of the width, centered, tilted by the box's shape", () => {
  const BOX = 2 * BOARD.x / (2 * BOARD.z);  // the play page's board box, the same in 2D and 3D: the whole open board
  for (const side of ["red", "black"]) {
    const v = playView(BOX, side), f = v.fill;
    assert.ok(f.w >= 0.92 && f.w <= 0.96, `${side}: width ${f.w}`);
    assert.ok(Math.abs(f.cy) < 0.005, `${side}: centered top to bottom (${f.cy})`);
    // the box is the board's own shape, so the view fills 85% of its height before the steepest tilt, at about 66°
    assert.ok(f.h >= VIEW.height && v.elev < VIEW.high - 0.05 && v.elev > 1.1, `${side}: ${v.elev}, height ${f.h}`);
  }
  // a taller box can't be filled to 85% of its height with the whole board in view, so the view tilts as steeply as
  // allowed, about 70°
  const tall = playView(920 / 1136, "red");
  assert.ok(Math.abs(tall.elev - VIEW.high) < 0.011 && tall.fill.h > 0.76, JSON.stringify(tall));
  assert.ok(Math.abs(playView(BOX, "red").tz + playView(BOX, "black").tz) < 1e-6, "black's view is red's turned round");
  // a squarer box reaches 85% of its height before the steepest tilt; a wide one tilts as flat as allowed
  const square = playView(1, "red"), wide = playView(1.6, "red");
  assert.ok(square.fill.h >= 0.85 && square.elev < VIEW.high - 0.05, JSON.stringify(square));
  assert.ok(wide.elev <= square.elev && Math.abs(wide.elev - VIEW.low) < 0.011, JSON.stringify(wide));
  // and every point is bigger on screen than in the first 3D view (58° behind a 22° lens), the far rank most of all
  const gap = (cam, x0, y0, x1, y1) => {
    const a = project([toWorld(x0, y0).x, FACE, toWorld(x0, y0).z], cam), b = project([toWorld(x1, y1).x, FACE, toWorld(x1, y1).z], cam);
    return Math.hypot((b.x - a.x) * BOX, b.y - a.y);  // in box heights
  };
  const now = camera("red", playView(BOX, "red").elev, playView(BOX, "red").dist, playView(BOX, "red").tz, VIEW.fov, BOX);
  const old = (() => {  // the first view: aimed at the center, at a distance that fit every corner of the board with 3% to spare
    const E = 1.02, tv = Math.tan(11 * Math.PI / 180), th = tv * BOX;
    let d = 0;
    for (const x of [-0.1125, 0.1125]) for (const y of [0, 0.018]) for (const z of [-0.123, 0.123]) {
      d = Math.max(d, y * Math.sin(E) + z * Math.cos(E) + Math.abs(x) * 1.03 / th, y * Math.sin(E) + z * Math.cos(E) + Math.abs(-y * Math.cos(E) + z * Math.sin(E)) * 1.03 / tv);
    }
    return { position: [0, d * Math.sin(E), d * Math.cos(E)], target: [0, 0, 0], fov: 22, aspect: BOX };
  })();
  assert.ok(gap(now, 4, 0, 4, 1) > gap(old, 4, 0, 4, 1) * 1.15, "the far rank's depth gap grows by over 15%");
  assert.ok(gap(now, 0, 0, 1, 0) > gap(old, 0, 0, 1, 0), "the far rank's file gap grows");
  assert.ok(fill(now).h > fill(old).h + 0.05);
  // the projection itself: the target lands in the middle
  const c = project(now.target, now);
  assert.ok(Math.abs(c.x) < 1e-9 && Math.abs(c.y) < 1e-9);
});
