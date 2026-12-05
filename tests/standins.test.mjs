// The Build pages' stand-ins (Alex, 2026-12-04: "live stand-ins"): for a reader whose design picks a set of tops other
// than the oldest, every Blender still with a top in sight is drawn again by the live renderer (js/loops.js stand(),
// STANDINS) in the reader's design, from the still's own camera and at its shape, once, into an image in its place
// (js/standins.js), with one WebGL context for the page given back after the last. And the rules card prints the
// reader's pieces as drawn. `node --test "tests/*.test.mjs"`; the browser's side is src/design_check.py's.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const bytes = p => readFileSync(new URL("../" + p, import.meta.url));
const LOOPS = read("docs/js/loops.js"), STAND = read("docs/js/standins.js");
const PRINT = read("docs/print.html"), CASE = read("docs/build-case.html");
const num = s => s.split(",").map(x => Number(x.trim()));

// a stand-in's definition in loops.js, as text: from its key to the next top-level key
function shotOf(name) {
  const from = LOOPS.indexOf("export const STANDINS"), at = LOOPS.indexOf(`  "${name}": `, from);
  assert.ok(at > from, `${name}: a stand-in in loops.js STANDINS`);
  if (/^  "[^"]+": turned\(/.test(LOOPS.slice(at, at + 80))) return LOOPS.slice(LOOPS.indexOf("const turned = "), LOOPS.indexOf("export const STANDINS"));
  const next = LOOPS.slice(at + 4).search(/\n {2}"[a-z-]+": |\n};/);
  return LOOPS.slice(at, at + 4 + next);
}
// an image's size in pixels: a JPEG's frame header, or a WebP's VP8X canvas
function size(p) {
  const b = bytes(p);
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i < b.length;) {
      const m = b[i + 1], len = b.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
      i += 2 + len;
    }
  }
  if (b.toString("ascii", 12, 16) === "VP8X") return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  throw new Error(`${p}: no size read`);
}

// each still's camera in its Blender script, and where the page shows it
const BLENDER = {
  "pieces-coupon": { script: "render/objects.py", camera: "camera(Vector((0.03, -0.17, 0.11)), (0, 0, 0.003), lens=70)", frame: "WIDTH, WIDTH * 10 // 18", still: "docs/img/obj/pieces-coupon.webp" },
  "pieces-turn-red-horse": { script: "render/objects.py", camera: "camera(Vector((0, -0.40, 0.11)), (0, 0, 0.004), ortho=0.106)", frame: "WIDTH, WIDTH * 620 // 1800", still: "docs/img/obj/pieces-turn-red-horse.webp" },
  "pieces-turn-black-general": { script: "render/objects.py", camera: "camera(Vector((0, -0.40, 0.11)), (0, 0, 0.004), ortho=0.106)", frame: "WIDTH, WIDTH * 620 // 1800", still: "docs/img/obj/pieces-turn-black-general.webp" },
  "board-tray-lineage": { script: "render/render_board.py", camera: "camera(Vector((0.0, -0.20, 0.22)), (0, -0.07, 0), lens=60)", still: "docs/img/board-tray-lineage.jpg" },
  "board-open": { script: "render/render_board.py", camera: "camera(Vector((0.0, -0.42, 0.40)), (0, -0.02, 0), lens=48)", still: "docs/img/board-open.jpg" },
  "board-play": { script: "render/render_board.py", camera: "camera(Vector((0.0, -0.50, 0.42)), (0, -0.01, 0), lens=48)", still: "docs/img/board-play.jpg" },
  "pieces-tops": { script: "render/render_pieces.py", camera: "camera(Vector((0, 0, 0.5)), (0, 0, 0), ortho=0.19)", still: "docs/img/pieces-tops.jpg" },
  "anatomy-top": { script: "render/anatomy.py", camera: "aim((0, 0, 0.3), (0, 0, 0), ortho=0.032)", still: "docs/img/anatomy/top.jpg" },
  // (the board's face, for the script of its words: js/standins.js draws these only for another script, data-topless)
  "board-closed": { script: "render/objects.py", camera: "camera(Vector((0.30, -0.30, 0.25)), (0, 0.06, 0.005), lens=55)", frame: "WIDTH, WIDTH * 2 // 3", still: "docs/img/obj/board-closed.webp" },
  "board-shut": { script: "render/render_board.py", camera: "camera(Vector((0.30, -0.30, 0.25)), (0, 0.06, 0.005), lens=55)", still: "docs/img/board-closed.jpg" },
};
// anatomy.py's board, red's palace straight down: its camera is placed and scaled by hand there
const ANATOMY_BOARD = { script: "render/anatomy.py", still: "docs/img/anatomy/board.jpg",
  lines: ["bpy.ops.object.camera_add(location=(0.0, -0.081, 0.3))", 'scene.camera.data.type, scene.camera.data.ortho_scale = "ORTHO", 0.070', "RES = 480"] };

test("each stand-in is its still's own shot: the camera, the crop, the frame's shape", () => {
  const objects = read("render/objects.py");
  for (const [name, B] of Object.entries(BLENDER)) {
    const src = read(B.script), D = shotOf(name);
    assert.ok(src.includes(B.camera), `${name}: ${B.script} still has ${B.camera}`);
    // the same location, target and lens or orthographic scale
    const [, loc, tgt, lens] = B.camera.match(/\(+([-\d., ]+?)\)+, \(([-\d., ]+)\), (?:lens|ortho)=([\d.]+)/);
    const cam = D.match(/camera: \[\[([-\d., ]+)\], \[([-\d., ]+)\], (null|[\d.]+)\]/);
    assert.deepEqual(num(cam[1]), num(loc), `${name}: the camera's location`);
    assert.deepEqual(num(cam[2]), num(tgt), `${name}: what it looks at`);
    if (/ortho=/.test(B.camera)) { assert.equal(cam[3], "null"); assert.match(D, new RegExp(`ortho: ${lens}\\b`), `${name}: its ortho scale`); }
    else assert.equal(Number(cam[3]), Number(lens), `${name}: its lens`);
    // the crop (render/objects.py CROP, held equal) and the frame it is a part of
    const crop = objects.match(new RegExp(`"${name}": \\(([-\\d., ]+)\\)`));
    const frame = D.match(/frame: \[(\d+), (\d+)\]/).map(Number);
    if (crop) {
      assert.deepEqual(num(LOOPS.match(new RegExp(`"${name}": \\[([-\\d., ]+)\\]`))[1]), num(crop[1]), `${name}: CROP as render/objects.py's`);
      const [w, h] = B.frame.split(", ").map(e => Function("WIDTH", `return ${e.replace("//", "/")}`)(1600)).map(Math.floor);
      assert.deepEqual([frame[1], frame[2]], [w, h], `${name}: its whole frame`);
    }
    // drawn at the still's shape (a box and a loupe frame it as they framed the still)
    const [sw, sh] = D.match(/size: \[(\d+), (\d+)\]/).slice(1).map(Number), [iw, ih] = size(B.still);
    assert.ok(Math.abs(sw / sh - iw / ih) / (iw / ih) < 0.005, `${name}: ${sw}x${sh} against the still's ${iw}x${ih}`);
    const [x0, y0, x1, y1] = crop ? num(crop[1]) : [0, 0, 1, 1];
    const fw = frame[1] * (x1 - x0), fh = frame[2] * (y1 - y0);
    assert.ok(Math.abs(sw / sh - fw / fh) / (fw / fh) < 0.005, `${name}: its frame's shape, as cropped`);
  }
  // a still that stands on the page is the object alone (its shadow is the page's own mask); one on a table has it
  for (const n of ["pieces-coupon", "pieces-turn-red-horse", "pieces-turn-black-general", "board-closed"]) assert.match(shotOf(n), /alone: true/, n);
  for (const n of ["board-tray-lineage", "board-open", "board-play", "pieces-tops", "anatomy-top", "board-shut", "anatomy-board"]) assert.match(shotOf(n), /ground: /, n);
  // anatomy.py's board: the same place, straight down, the same orthographic scale, at its still's shape
  const ab = read(ANATOMY_BOARD.script), D = shotOf("anatomy-board");
  for (const l of ANATOMY_BOARD.lines) assert.ok(ab.includes(l), l);
  assert.match(D, /camera: \[\[0, -0\.081, 0\.3\], \[0, -0\.081, 0\], null\]/);
  assert.match(D, /view: \{ frame: \[480, 480\], ortho: 0\.070, up: \[0, 1, 0\] \}/);
  assert.deepEqual(size(ANATOMY_BOARD.still), [360, 360]);
  assert.match(D, /size: \[360, 360\]/);
  // the case shut: half A folded under half B about the hinge, on the table on half A's face, as both scripts lay it
  assert.match(read("render/render_board.py"), /case\.location = \(0, 0, T \* S\)[\s\S]{0,80}roots\["A"\]\.rotation_euler = \(math\.pi, 0, 0\)/);
  assert.match(read("render/objects.py"), /case\.location = \(0, 0, T \* S\)[\s\S]{0,40}halves\["A"\]\.rotation_euler = \(math\.pi, 0, 0\)/);
  assert.match(LOOPS, /lift\.position\.z = T \* S; root\.add\(lift\);\n\s*const board = zUp\(await lite\("board"\)\); dress\(board\); lift\.add\(board\);\n\s*board\.getObjectByName\("halfA"\)\.rotation\.x = Math\.PI;/);
});

test("the pages: each still with a top in sight names its stand-in, and the loop's poster is its own first frame", () => {
  const named = [...(PRINT + CASE).matchAll(/data-stand="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual([...new Set(named)].sort(), [...Object.keys(BLENDER), "anatomy-side", "anatomy-board", "loop-flyover", "loop-assemble"].sort());
  // the case loops' stills (src/story_posters.py's, drawn per set of tops), drawn again only for the board's script: the
  // loop's own shot, at the frame its still is (js/story.js KEYS, src/story_posters.py LOOPS), the object alone
  const keys = read("docs/js/story.js").match(/const KEYS = \{([^}]*)\}/)[1];
  for (const s of ["flyover", "assemble"]) {
    const k = keys.match(new RegExp(`${s}: (\\d+)`))[1];
    assert.match(LOOPS, new RegExp(`^  "loop-${s}": \\{ \\.\\.\\.SHOTS\\.${s}, key: ${k}, alone: true, size: \\[1200, 675\\] \\},$`, "m"), s);
    assert.match(CASE, new RegExp(`<img src="img/obj/${s}\\.webp" data-sets="[a-z ]+"[^>]* width="1200" height="675" data-render="obj-${s}" data-stand="loop-${s}" data-face>`), s);
  }
  assert.match(STAND, /l\.frame\(D\.key \|\| 1\);/);
  // the stills drawn again only for the board's script are its face's: marked so, and no top in sight
  for (const m of (PRINT + CASE).matchAll(/<img [^>]*data-topless[^>]*>/g)) assert.match(m[0], / data-face /, m[0]);
  // every stand-in drawn is one the pages name
  const start = LOOPS.indexOf("export const STANDINS"), end = LOOPS.indexOf("Object.assign(SHOTS, STANDINS)");
  for (const m of LOOPS.slice(start, end).matchAll(/^ {2}"([a-z-]+)": /gm)) assert.ok(named.includes(m[1]), m[1]);
  // the viewer's copy of the tray (its loupe's crop shows only bare wells, and keeps the still)
  assert.match(CASE, /<li data-view="board-tray-lineage"><img [^>]*data-stand="board-tray-lineage">/);
  assert.doesNotMatch(CASE, /<button[^>]*data-view="board-tray-lineage"[^>]*><img [^>]*data-stand=/);
  // the turning piece: its poster drawn by the renderer that plays it, then live in the set
  assert.match(STAND, /M\.loop\(canvas, \{[^}]*tops: set \}\)/);
  assert.match(STAND, /M\.take\(el, \{[^}]*tops: set \}\)/);
  // a page that stands them gives three.js its import map, and loads js/build.js
  for (const page of [PRINT, CASE]) { assert.match(page, /<script type="importmap">/); assert.match(page, /js\/build\.js\?v=/); }
  // and the turning piece's loupe is square, under the loops' 16:9
  assert.match(read("docs/css/build.css"), /\.pt-loop video\[data-loop\]\{[^}]*aspect-ratio:1;/);
});

test("loaded only for another set, one context for the page, each stand-in drawn once into an image", () => {
  // js/build.js imports it for a reader whose design picks another set, now or later; nothing for any other reader
  const build = read("docs/js/build.js");
  assert.match(build, /const stand = \(\) => import\("\.\/standins\.js\?v=[0-9a-f]{10}"\)/);
  assert.match(build, /if \(readerSet\(\) !== "oldest"\) stand\(\);\n\s*else addEventListener\("xqtops:change"/);
  // and for a reader whose design picks a script other than mixed, where a still shows the board's face
  assert.match(build, /if \(document\.querySelector\("\[data-stand\]\[data-face\]"\)\) \{\n\s*if \(readerScript\(\) !== "mixed"\) stand\(\);/);
  // and one that can't load, or a stand-in that can't be drawn, leaves the still as it is, never gray
  assert.match(build, /document\.querySelectorAll\("\[data-stand\]"\)\.forEach\(el => \{ el\.dataset\.ownTops = ""; \}\)/);
  assert.match(STAND, /el\.dataset\.ownTops = ""; delete el\.dataset\.standing;/);
  assert.match(STAND, /isContextLost\(\)\) throw/);
  // one renderer, on a canvas never on the page, given back once the queue is drawn
  assert.match(LOOPS, /export function stillRenderer\(\) \{\n\s*const r = new THREE\.WebGLRenderer\(\{ canvas: document\.createElement\("canvas"\)/);
  assert.match(STAND, /renderer = renderer \|\| M\.stillRenderer\(\);/);
  assert.match(STAND, /if \(renderer\) \{ renderer\.dispose\(\); renderer\.forceContextLoss\(\); renderer = null; \}/);
  assert.doesNotMatch(STAND, /\.(append|appendChild|after|before|prepend)\(canvas/, "no stand-in's canvas on the page");
  assert.match(STAND, /M\.stand\(canvas, \{[^}]*renderer, pixelRatio: 1, script, tops: set \}\)/);
  // stand() with a renderer given leaves it to its caller
  assert.match(LOOPS, /const r = renderer \|\| new THREE\.WebGLRenderer\(/);
  assert.match(LOOPS, /if \(renderer\) \{ if \(key\.shadow\.map\) key\.shadow\.map\.dispose\(\); r\.renderLists\.dispose\(\); return; \}/);
  // the reader's set (js/saved.js), and an image kept by the design, its set and this script's version
  assert.match(STAND, /const set = readerSet\(\), script = readerScript\(\), text = shownText\(\);/);
  assert.match(STAND, /const needs = \(el, n = now\) => !!n && \(\(n\.set !== "oldest" && !\("topless" in el\.dataset\) && !\("sets" in el\.dataset\)\) \|\|\n\s*\(n\.script !== "mixed" && "face" in el\.dataset\)\);/);
  assert.match(STAND, /standins\/\$\{shot\}\?d=\$\{encodeURIComponent\(key\)\}&v=\$\{await sources\(\)\}/);
  // (and what it was drawn from: this script, the models and the tops' forms)
  assert.match(STAND, /fetch\(ROOT \+ "models\/lite\/lite\.json"\)/);
  assert.match(STAND, /JSON\.stringify\(S\.studio\.tops\.forms\)/);
  assert.match(STAND, /JSON\.stringify\(\(S\.studio\.scripts \|\| \{\}\)\.files\)/);
  // the still each gives back is the page's own, kept before js/renders.js may recolor it
  assert.match(read("docs/js/build.js"), /document\.querySelectorAll\("\[data-stand\]"\)\.forEach\(el => \{ if \(!el\.dataset\.base\) el\.dataset\.base = /);
  assert.match(STAND, /base: el\.dataset\.base \|\| /);
  // js/renders.js leaves them to it (it recolors the still for the oldest set, or where a stand-in couldn't be drawn)
  assert.match(read("docs/js/renders.js"), /const standing = el => !!el\.dataset\.stand && !\("ownTops" in el\.dataset\) &&\n\s*\(\(readerSet\(\) !== "oldest" && !\("topless" in el\.dataset\) && !\("sets" in el\.dataset\)\) \|\|\n\s*\(readerScript\(\) !== "mixed" && "face" in el\.dataset\)\);/);
  assert.match(read("docs/js/renders.js"), /async function one\(el, key, mats, off\) \{\n\s*if \(standing\(el\)\) return;/);
  // gray until in: never the oldest tops in the colors shown (a still drawn again only for its face's words stays itself)
  assert.ok(read("docs/css/build.css").includes(':root[data-tops] main :is(img[data-stand]:not([data-topless]):not([data-sets]):not([src^="blob:"]),video[data-stand]:not([poster^="blob:"])):not([data-own-tops]),main [data-stand][data-standing]{filter:grayscale(1)'));
  // the viewer asks for its still and the ones beside it: a stand-in, or a recolored still, made next
  assert.match(CASE, /dispatchEvent\(new CustomEvent\("xq:want", \{ bubbles: true \}\)\)/);
  assert.match(STAND, /document\.addEventListener\("xq:want"/);
  assert.match(read("docs/js/renders.js"), /document\.addEventListener\("xq:want"/);
  // a still made already (or fading in) isn't made again: the viewer asks each time it shows one
  assert.match(read("docs/js/renders.js"), /\(s && s\.key === current\.key\)\) return;/);
  // and a recolored still that comes once a stand-in has its place gives way to it
  assert.match(read("docs/js/renders.js"), /if \(my !== seq \|\| standing\(el\)\) return;/);
});

test("the rules card prints the reader's pieces as drawn, on its A6 pages cut to 98 x 140 mm", () => {
  const css = read("docs/css/card.css"), print = css.slice(css.indexOf("@media print{"));
  assert.match(print, /html,body,\.card,\.card \*\{-webkit-print-color-adjust:exact;print-color-adjust:exact\}/);
  assert.match(css, /@page\{size:105mm 148mm;margin:0\}/);
  assert.match(print, /\.card\{font-size:7\.4pt;width:98mm;height:140mm;/);
  // its pieces from js/piece.js, in the reader's set (no set of their own), and the print waits for their tops to be drawn
  const card = read("docs/rules-card.html");
  assert.match(card, /P\.icon\(\{ side: "red", kind: p\.id \}\)/);
  assert.match(card, /while \(!drawn\(\) && Date\.now\(\) - t0 < 3000\)/);
});
