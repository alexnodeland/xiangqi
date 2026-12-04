// The set's renders in the reader's design (docs/js/renders.js, docs/js/loops.js, the loader in docs/js/terms.js): the
// shots' files, each shot's script, the loop's keys against render/animate.py, the cache's key, and that a reader
// without a design loads none of it. `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import test from "node:test";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const STUDIO = JSON.parse(read("data/studio.json"));
const PAGES = ["index.html", "guide.html", "learn-pieces.html", "learn-reading.html", "learn-strategy.html", "learn-talk.html", "print.html", "build-pauses.html", "build-case.html"]
  .flatMap(p => [p, `zh-hant/${p}`, `zh-hans/${p}`, `yue/${p}`]);
const PASSES = read("render/passes.py");

/** Every shot a page marks: data-render on its pictures and loops (a loop standing on the page, js/story.js's
 * .obj[data-shot], is the same shot in the reader's design). */
function marked() {
  const shots = new Set();
  for (const page of PAGES) {
    const html = read("docs/" + page);
    for (const m of html.matchAll(/data-(?:render|shot)="([a-z0-9-]+)"/g)) shots.add(m[1]);
  }
  return shots;
}
// the shots the live renderer draws (src/story_posters.py): the story's states and the loops standing on the Build page
const POSTERS = read("src/story_posters.py");
const LIVE_DRAWN = new Set([...Object.keys(JSON.parse(POSTERS.match(/^LOOPS = (\{[^}]*\})/m)[1])).map(l => `obj-${l}`),
  ...[...read("docs/index.html").matchAll(/<div class="poster (s\d+)[^"]*" data-at=/g)].map(m => `story-${m[1]}`)]);
const OBJECTS = JSON.parse(PASSES.match(/^OBJECTS = (\[[^\]]*\])/m)[1].replace(/\s+/g, " "));

test("the pages mark every still and loop the reader's design changes", () => {
  const shots = marked();
  for (const s of ["board-play", "board-open", "board-closed", "board-tray-lineage", "board-lid-guide", "pieces-tops",
    "pieces-undersides", "obj-pieces-coupon", "obj-hinge-coupon", "obj-pieces-turn-red-horse", "obj-pieces-turn-black-general",
    "obj-board-closed", "anatomy-top", "anatomy-bottom", "anatomy-board", "anatomy-side", "fold", "flyover", "assemble",
    "obj-fold", "obj-flyover", "obj-assemble", "explode", "story-s0", "story-s4", "story-s7"]) assert.ok(shots.has(s), s);
  // a picture's shot is its own image (img/anatomy/top.jpg is anatomy-top, img/obj/fold.webp obj-fold, a story's
  // img/story/s1.webp story-s1, from its src or the data-src it waits in), so the attribute can't name another
  let n = 0;
  for (const page of PAGES) {
    for (const [img] of read("docs/" + page).matchAll(/<img [^>]*data-render="[^"]*"[^>]*>/g)) {
      const src = img.match(/ (?:src|data-src)="(?:\.\.\/)?img\/([a-z0-9/-]+)\.(?:jpg|webp)"/), shot = img.match(/data-render="([a-z0-9-]+)"/)[1];
      assert.ok(src, `${page}: ${img.slice(0, 80)}`);
      assert.equal(src[1].replace("/", "-"), shot, page);
      n++;
    }
  }
  assert.ok(n >= 90, String(n));
});

test("a still that stands on the page keeps its alpha in the reader's design, the same size as the still it replaces", () => {
  // a WebP's canvas: VP8X (24-bit width and height less one; a still with alpha has it), or VP8L / VP8's own
  const imageSize = f => {
    const b = readFileSync(new URL(`../docs/${f}`, import.meta.url)), c = b.toString("ascii", 12, 16);
    if (c === "VP8X") return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
    if (c === "VP8L") { const v = b.readUInt32LE(21); return [1 + (v & 0x3fff), 1 + ((v >> 14) & 0x3fff)]; }
    return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  };
  const renders = read("docs/js/renders.js");
  assert.match(renders, /uniform float keepAlpha;/);
  // a hot shot (its median diffuse light on the slots over HOT, read from its passes) shows its slots' light exposed
  // through NeutralToneMapping, as the live renderer does (Cinnabar's case had washed to a pale coral), its table in its
  // own view; a shot lit as the objects are keeps its own
  assert.match(renders, /const HOT = 2;/);
  assert.match(renders, /return median > HOT \? 1 \/ median : 0;/);
  assert.match(renders, /const hot = exposure\(bmps\[names\.indexOf\("diff"\)\]/);
  assert.match(renders, /const CACHE = "xq-renders-2";/);
  // (its light unpremultiplied by its coverage, the slots' and the rest's apart: a hot shot's slots are exposed, shown())
  assert.match(renders, /o = a < 0\.002 \? vec4\(0\.0\) : vec4\(shown\(col, own, rest, a\), a\);/);
  assert.match(renders, /vec3 shown\(vec3 slotsL, float own, vec3 restL, float k\) \{\n  vec3 s = slotsL \/ k, b = restL \/ k;\n  if \(neutral < 0\.5\) return view\(s \+ b\);/);
  let n = 0;
  for (const shot of marked()) {
    const man = JSON.parse(read(`docs/renders/${shot}/manifest.json`));
    if (!shot.startsWith("obj-") && !shot.startsWith("story-")) { assert.ok(!man.alpha, shot); continue; }
    n++;
    assert.equal(man.alpha, true, shot);
    assert.ok(man.probe[0] >= 0 && man.probe[0] < man.w && man.probe[1] >= 0 && man.probe[1] < man.h, `${shot}: its probe`);
    const still = shot.startsWith("obj-") ? `img/obj/${shot.slice(4)}.webp` : `img/story/${shot.slice(6)}.webp`;
    assert.deepEqual(imageSize(still), [man.w, man.h], `${shot}: the composite is the still's own size`);
    assert.ok(existsSync(new URL(`../docs/${still.replace(".webp", "-shadow.webp")}`, import.meta.url)), `${shot}: its shadow`);
  }
  assert.ok(n >= 16, n);
});

test("every marked shot is rendered by its own script, and has its passes, masks, LUT and manifest", () => {
  const tex = JSON.parse(read("docs/js/renders.js").match(/const TEX = (\[[^\]]+\])/)[1].replace(/\s+/g, " "));
  const finishes = Object.values(JSON.parse(read("docs/js/design.js").match(/export const FINISH = (\{[\s\S]*?\});/)[1]));
  for (const shot of marked()) {
    // Blender's (render/passes.py's SHOTS, its objects as obj-<shot>), or the live renderer's (src/story_posters.py)
    if (!LIVE_DRAWN.has(shot) && !(shot.startsWith("obj-") && OBJECTS.includes(shot.slice(4)))) {
      assert.match(PASSES, new RegExp(`"${shot}": \\("(render_board|render_pieces|anatomy|animate)\\.py"`), `${shot} in passes.py's SHOTS`);
    }
    const man = JSON.parse(read(`docs/renders/${shot}/manifest.json`));
    assert.equal(man.shot, shot);
    assert.deepEqual(man.rough, [0.26, 0.5, 0.88], "the catalog's extremes and PLA Basic's own roughness");
    assert.deepEqual([...man.features].sort(), STUDIO.features.map(f => f.id).sort(), "a mask for every inscription");
    for (const [f, n] of Object.entries(man.bytes)) {
      if (f === "total") continue;
      assert.equal(statSync(new URL(`../docs/renders/${shot}/${f}`, import.meta.url)).size, n, `${shot}/${f}`);
    }
    for (const t of [...tex, ...(man.flat || man.alpha ? ["alpha"] : [])]) assert.ok(existsSync(new URL(`../docs/renders/${shot}/${t}.webp`, import.meta.url)), `${shot}/${t}`);
    for (const [r] of finishes) assert.ok(r >= man.rough[0] && r <= man.rough[2], `roughness ${r} inside the passes`);
  }
});

test("a loop's still is its key frame, and the anatomy pictures lie on the lineage tiles' cream as the site lays them", () => {
  const key = JSON.parse(PASSES.match(/^KEY = (\{[^}]*\})/m)[1].replace(/"/g, '"'));
  for (const [loop, frame] of Object.entries(key)) assert.equal(JSON.parse(read(`docs/renders/${loop}/manifest.json`)).key, frame, loop);
  assert.match(read("src/site_assets.py"), /"-background", "#d8c3b2"/);
  for (const s of ["anatomy-top", "anatomy-bottom", "anatomy-side"]) assert.equal(JSON.parse(read(`docs/renders/${s}/manifest.json`)).flat, "#d8c3b2", s);
  assert.equal(JSON.parse(read("docs/renders/anatomy-board/manifest.json")).flat, null, "the board view is rendered on its own table");
});

test("the live fold is render/animate.py's: its frames, its keys and its camera", () => {
  const anim = read("render/animate.py"), fold = anim.slice(anim.indexOf("def fold():"), anim.indexOf("def flyover():"));
  const n = 7 * 24;
  assert.match(fold, /n = 7 \* FPS/);
  const keys = [...fold.matchAll(/\((1|n|int\(([\d.]+) \* n\)), (-?\d+)\)/g)].map(m => [m[1] === "1" ? 1 : m[1] === "n" ? n : Math.floor(+m[2] * n), +m[3]]);
  const loopsSrc = read("docs/js/loops.js");
  const fn = new Function("n", "return " + loopsSrc.match(/keys: n => (\[\[1, 0\][^\n]*\]),\n/)[1]);
  assert.deepEqual(fn(n), keys);
  const cam = fold.match(/camera\(Vector\(\(([-\d., ]+)\)\), \(([-\d., ]+)\), lens=(\d+)\)/);
  assert.ok(loopsSrc.includes(`camera: [[${cam[1]}], [${cam[2]}], ${cam[3]}]`), "the camera");
  assert.match(loopsSrc, /frames: 7 \* FPS, exposure: -0\.7/);
  assert.match(anim, /sc\.view_settings\.exposure = -0\.7/);
});

test("a render is cached by the design's own key and the passes' version, one composite at a time", () => {
  const src = read("docs/js/renders.js");
  assert.match(src, /const key = custom \? state\.look\.key\.replace\(\/\(\^\|&\)tops=\[\^&\]\*\/, ""\) : "first-theme";/, "the look's key: the design without its view (nor its tops, which a still can't show)");
  // (and by the set on its tops, for a still drawn in each set: its masks are that set's)
  assert.match(src, /const name = `\$\{DIR\(shot\)\}__design\?\$\{encodeURIComponent\(key\)\}\$\{set \? "&tops=" \+ set : ""\}&v=\$\{v\}`;/);
  assert.match(src, /blob = await serial\(\(\) => composite\(shot, mats, off, set\)\);/);
  assert.match(src, /caches\.open\(CACHE\)/);
});

test("a reader without a design loads none of it, and the switch for everyone is off", () => {
  const terms = read("docs/js/terms.js"), boot = terms.slice(terms.indexOf("// The set's renders in the reader's studio design"));
  assert.match(boot, /const RENDERS_FOR_ALL = false;/);
  assert.match(boot, /if \(!document\.querySelector\("\[data-render\]"\)\) return;/);
  assert.match(boot, /const want = \(\) => RENDERS_FOR_ALL \|\| own\(\);/);
  assert.match(boot, /if \(want\(\)\) go\(\);/);
  assert.equal((boot.match(/import\(/g) || []).length, 1, "one import, inside go()");
  // the test the look script in each page's head makes, so the two can't disagree about whose design is shown
  assert.ok(read("docs/index.html").includes('l.key===d.replace(/^#/,"").split("&").filter(function(p){return p.indexOf("view=")}).join("&")'));
  assert.ok(boot.includes('l.key === d.replace(/^#/, "").split("&").filter(p => p.indexOf("view=")).join("&")'));
  for (const page of PAGES) {
    const html = read("docs/" + page);
    assert.match(html, /<script[^>]* src="(\.\.\/)?js\/terms\.js\?v=[0-9a-f]+"[^>]*><\/script>/, `${page} loads the loader`);
    assert.doesNotMatch(html, /<script[^>]+src="[^"]*(renders|loops)\.js/, "never a static script");
  }
});

test("no shader names a variable with a word GLSL ES 3.00 reserves (\"flat\" once failed to compile, in every browser)", () => {
  // GLSL ES 3.00 section 3.7: its keywords that aren't types, and the words reserved for future use
  const RESERVED = new Set(("attribute const uniform varying layout centroid flat smooth break continue do for while switch case " +
    "default if else in out inout invariant discard return lowp mediump highp precision struct true false coherent volatile " +
    "restrict readonly writeonly resource atomic_uint noperspective patch sample subroutine common partition active asm class " +
    "union enum typedef template this goto inline noinline public static extern external interface long short double half " +
    "fixed unsigned superp input output filter sizeof cast namespace using").split(" "));
  const TYPES = "(?:float|int|uint|bool|vec[234]|ivec[234]|uvec[234]|bvec[234]|mat[234]|sampler2D|sampler3D|samplerCube)";
  for (const file of ["docs/js/renders.js", "docs/js/loops.js"]) {
    const src = read(file);
    for (const glsl of src.matchAll(/`(#version 300 es[\s\S]*?|[^`]*gl_FragColor[^`]*|[^`]*void main\(\)[^`]*)`/g)) {
      for (const d of glsl[1].matchAll(new RegExp(`\\b${TYPES}\\s+([\\w\\s,\\[\\]0-9=.()+*\\/-]+?);`, "g"))) {
        for (const part of d[1].split(",")) {
          const name = part.trim().match(/^(\w+)/);
          if (name) assert.ok(!RESERVED.has(name[1]), `${file}: "${name[1]}" is reserved in GLSL ES 3.00`);
        }
      }
    }
  }
  // and the one that did it, by name: the flat color is flatColour
  assert.match(read("docs/js/renders.js"), /uniform vec4 flatColour;/);
});

test("the note beside the renders is the guide's own, translated, and the one way back to the originals", () => {
  const src = read("docs/js/renders.js"), loops = read("docs/js/loops.js"), zh = JSON.parse(read("data/i18n/zh-Hant.json")).js;
  const note = src.match(/^const NOTE = '([^']+)';$/m)[1];
  assert.ok(read("docs/learn-pieces.html").includes(`<p class="xq-note">${note}</p>`), "Learn's note by the tray, word for word");
  assert.ok(zh[note], "its translation, for the Chinese pages");
  // no button on a loop (it read as a status, and played the old colors): the note's "Show the original" is the way
  for (const s of ["The original colors", "Play it in the original colors", "Back to your colors"]) {
    assert.ok(!src.includes(s) && !loops.includes(s) && !(s in zh), `"${s}" is gone`);
  }
  assert.doesNotMatch(src, /createElement\("button"\)/, "renders.js makes no button");
  assert.doesNotMatch(loops, /export function hold\(/, "nor does a live loop hold for one");
  // and "Show the original" (no design: restore) stops the live loops and gives every video back
  assert.match(src, /function restore\(\) \{\n  seq\+\+;\n  if \(loops\) loops\.then\(m => m\.stop\(\)\)/);
  assert.match(src, /document\.querySelectorAll\("video\[data-render\]"\)\.forEach\(release\);/);
});

test("a live loop takes over its still at the still's own frame, never with reduced motion, with three.js's own map", () => {
  const renders = read("docs/js/renders.js"), loops = read("docs/js/loops.js"), terms = read("docs/js/terms.js");
  const live = JSON.parse(renders.match(/export const LIVE = new Set\((\[[^\]]*\])\);/)[1]);
  assert.deepEqual(JSON.parse(terms.match(/const LIVE = (\[[^\]]*\]);/)[1]), live, "the loader's list is renders.js's");
  const key = JSON.parse(PASSES.match(/^KEY = (\{[^}]*\})/m)[1]);
  for (const l of live) {
    assert.ok(new RegExp(`^  "?${l}"?: \\{`, "m").test(loops), `${l}: its scene in loops.js's SHOTS`);
    // its still is its key frame: animate.py's loops a frame passes.py names, the guide's turning piece its first
    assert.ok(key[l] || JSON.parse(read(`docs/renders/${l}/manifest.json`)).key === null, `${l}: a key frame, or its first`);
  }
  // the still is the key frame; the loop is handed it, draws it first, and plays on from it
  assert.match(renders, /m\.take\(el, \{ mats, off, studio: state\.studio, key: man\.key \|\| 1, tops \}\)/);
  assert.match(loops, /l\.frame\(key\);  \/\/ the still's own frame/);
  assert.match(loops, /s\.t0 = t - \(\(s\.f \|\| s\.key\) - 1\) \/ FPS \* 1000;/);
  // reduced motion: renders.js never hands one over, and loops.js wouldn't take it
  assert.match(renders, /if \(LIVE\.has\(shot\) && !reduced\(\)\)/);
  assert.match(loops, /if \(reduced \|\| live\.has\(v\)\) return;/);
  // the map the loader gives a page without one is the home page's, so three.js is the same file everywhere
  const map = JSON.parse(read("docs/index.html").match(/<script type="importmap">([^<]*)<\/script>/)[1]);
  const given = new Function(`return ${terms.match(/const THREE_MAP = (\{[\s\S]*?\} \});/)[1]}`)();
  assert.deepEqual(given, map);
});

test("a loop's fetch that fails is tried once more and never kept, so the next design or visit asks again", () => {
  const loops = read("docs/js/loops.js"), renders = read("docs/js/renders.js");
  assert.match(loops, /\.catch\(e => \{ models\.delete\(name\); throw e; \}\)/, "a model that failed isn't cached");
  assert.match(loops, /\.catch\(e => \{ cells = null; throw e; \}\)/, "nor the fold's cells");
  assert.doesNotMatch(loops.replace(/const get = url => again\(\(\) => fetch\(url\)/, ""), /[^.]fetch\(/, "every fetch goes through get()");
  assert.match(renders, /\.catch\(e => \{ manifests\.delete\(shot\); throw e; \}\)/, "nor a shot's manifest");
  assert.match(renders, /\.catch\(e => \{ loops = null; throw e; \}\)/, "nor loops.js (three.js from its CDN)");
});

test("the live flyover is render/animate.py's: its frames, its camera on its pivot, the board set up as it sets it", async () => {
  const anim = read("render/animate.py"), fly = anim.slice(anim.indexOf("def flyover():"), anim.indexOf("def assemble():"));
  const loops = read("docs/js/loops.js"), shot = loops.slice(loops.indexOf("  flyover: {"), loops.indexOf("// the start position"));
  assert.match(fly, /n = 8 \* FPS/);
  assert.match(shot, /frames: 8 \* FPS, exposure: -0\.7/);
  // the camera, parented to a pivot at the origin that turns about z from 0 at frame 1 to 360 degrees at n + 1
  const cam = fly.match(/camera_add\(location=\(([-\d., ]+)\)\)/)[1], lens = fly.match(/cam\.data\.lens = (\d+)/)[1];
  assert.ok(shot.includes(`camera: [[${cam.replace(/\s+/g, "").split(",").map(Number).join(", ")}], [0, 0, 0], ${lens}]`), "the camera");
  assert.match(fly, /key\(pivot, "rotation_euler", 1, \(0, 0, 0\)\)/);
  assert.match(fly, /key\(pivot, "rotation_euler", n \+ 1, \(0, 0, math\.radians\(360\)\)\)/);
  // linear, as the script keys it (tests/test_animate.py holds Blender to that): a steady turn, (f - 1) / n of the way
  assert.match(fly, /for fc in fcurves\(pivot\):\n\s+for kp in fc\.keyframe_points:\n\s+kp\.interpolation = "LINEAR"/);
  assert.match(shot, /return \{ orbit: f => 2 \* Math\.PI \* \(f - 1\) \/ n \};/);
  // the start position: animate.py's files, ranks, turns and height, on the lift of the board's feet
  assert.match(fly, /lift\.location = \(0, 0, R_K \* S\)/); assert.match(shot, /lift\.position\.z = R_K \* S/);
  assert.match(fly, /z = T \+ 4\.5/); assert.match(shot, /\(T \+ 4\.5\) \* S/);
  // the board's dimensions, as its build report says (out/ is built, not kept: only where it has been)
  const built = new URL("../out/board/report.json", import.meta.url);
  if (existsSync(built)) {
    const report = JSON.parse(readFileSync(built, "utf8")).params;
    for (const k of ["T", "WELL_D", "PIECE_H", "R_K"]) assert.ok(loops.includes(`${k} = ${report[k].toFixed(1)}`), `${k} as the board's report says`);
  }
  globalThis.document ??= { documentElement: { dataset: {} } };
  globalThis.matchMedia ??= () => ({ matches: false });
  const want = [];
  for (const [side, sgn, rot] of [["red", -1, 0], ["black", 1, 180]]) {
    const back = ["Chariot", "Horse", "Elephant", "Advisor", "General", "Advisor", "Elephant", "Horse", "Chariot"];
    back.forEach((k, i) => want.push([side, k, 23 * (i - 4), sgn * 103.5, rot]));
    for (const x of [-69, 69]) want.push([side, "Canon", x, sgn * 57.5, rot]);
    for (let i = 0; i < 9; i += 2) want.push([side, "Soldier", 23 * (i - 4), sgn * 34.5, rot]);
  }
  assert.match(fly, /\(\("red", -1, 0\.0\), \("black", 1, 180\.0\)\)/);
  assert.match(fly, /\(x, sgn \* 103\.5, z\)/); assert.match(fly, /\(x, sgn \* 57\.5, z\)/); assert.match(fly, /\(x, sgn \* 34\.5, z\)/);
  const start = new Function(`${loops.match(/const BACK = [^\n]+/)[0]}\n${loops.match(/const FILES = [^\n]+/)[0]}\nreturn ${loops.slice(loops.indexOf("export const START = ") + 21, loops.indexOf("\n", loops.indexOf("...FILES.filter")) )};`)();
  assert.deepEqual(start.map(r => r.map(v => typeof v === "number" ? +v.toFixed(1) : v)), want.map(r => r.map(v => typeof v === "number" ? +v.toFixed(1) : v)));
});

test("the live settling set is render/animate.py's assemble(): each piece's delay, height and landing, and the camera", () => {
  const anim = read("render/animate.py"), asm = anim.slice(anim.indexOf("def assemble():"), anim.indexOf("\nfor name, fn in"));
  const loops = read("docs/js/loops.js"), shot = loops.slice(loops.indexOf("  assemble: {"), loops.indexOf("// the start position"));
  assert.match(asm, /n = 8 \* FPS/); assert.match(shot, /frames: 8 \* FPS, exposure: -0\.7/);
  // a piece's timing, formula for formula
  assert.ok(asm.includes("delay = int((0.06 + 0.22 * (ay - 34.5) / 69.0 + 0.04 * abs(x) / 92.0) * n)"));
  assert.ok(shot.includes("delay = F(0.06 + 0.22 * (ay - 34.5) / 69.0 + 0.04 * Math.abs(x) / 92.0)"));
  assert.ok(asm.includes("high = z + 70 + 0.25 * ay")); assert.ok(shot.includes("high = z + 70 + 0.25 * ay"));
  assert.ok(asm.includes("land = min(delay + int(0.22 * n), int(0.62 * n))")); assert.ok(shot.includes("land = Math.min(delay + F(0.22), F(0.62))"));
  assert.ok(asm.includes("for f, zz, spin in ((1, high, 90), (delay, high, 90), (land, z, 0), (int(0.78 * n), z, 0),\n                            (int(0.96 * n), high, 90), (n, high, 90)):"));
  assert.ok(shot.includes("const at = [1, delay, land, F(0.78), F(0.96), n];"));
  assert.ok(shot.includes("[high, high, z, z, high, high]")); assert.ok(shot.includes("[90, 90, 0, 0, 90, 90]"));
  assert.match(asm, /z = T \+ 4\.5/); assert.match(shot, /z = T \+ 4\.5/);
  // the camera: wide and close, keyed at the same fractions, lens 42
  const wide = asm.match(/wide = \(Vector\(\(([-\d., ]+)\)\), Vector\(\(([-\d., ]+)\)\)\)/), close = asm.match(/close = \(Vector\(\(([-\d., ]+)\)\), Vector\(\(([-\d., ]+)\)\)\)/);
  assert.ok(shot.includes(`wide = [[${wide[1]}], [${wide[2]}]]`), "the wide view");
  assert.ok(shot.includes(`close = [[${close[1]}], [${close[2]}]]`), "the close view");
  assert.match(asm, /cam = camera\(\*wide, lens=42\)/); assert.match(shot, /camera: \[\[0\.26, -0\.40, 0\.33\], \[0, 0, 0\.035\], 42\]/);
  assert.ok(asm.includes("for f, (loc, tgt) in ((1, wide), (int(0.08 * n), wide), (int(0.62 * n), close), (int(0.80 * n), close),\n                          (int(0.97 * n), wide), (n, wide)):"));
  assert.ok(shot.includes("const W = track(wide), C = track(close), at = [1, F(0.08), F(0.62), F(0.80), F(0.97), n], by = [W, W, C, C, W, W];"));
  // and its still is a frame the pieces hold on their points, with the camera close
  const key = JSON.parse(PASSES.match(/^KEY = (\{[^}]*\})/m)[1]).assemble, n = 192;
  assert.ok(key >= Math.floor(0.62 * n) && key <= Math.floor(0.78 * n), "landed (by 0.62 n) and not yet lifting (0.78 n)");
});

test("one loop plays at a time, and loops as visible as each other take turns, a whole loop each", () => {
  const loops = read("docs/js/loops.js");
  // the most visible plays; a tie goes to the one that has played fewer turns, then the one nearer the middle
  assert.match(loops, /if \(s\.visible < most - 0\.01\) continue;/);
  assert.match(loops, /if \(!rank \|\| s\.turns < rank\[0\] \|\| \(s\.turns === rank\[0\] && d < rank\[1\]\)\)/);
  // a turn is a loop back at its start; then the choice is made again
  assert.match(loops, /const round = f < s\.f;/);
  assert.match(loops, /if \(round\) \{ s\.turns\+\+; choose\(\); return; \}/);
  // and only one draws: tick draws the playing loop alone
  assert.match(loops, /const s = live\.get\(playing\);/);
});

test("the designs the renders are made and scored in are design.js's: the first theme (the originals) and the strong one", async () => {
  const D = await import("../docs/js/design.js");
  const designs = JSON.parse(read("render/designs.json")), catalogue = JSON.parse(read("data/bambu-pla.json"));
  const first = STUDIO.themes[0];
  assert.equal(designs.default_hash, `d=1&board=${first.board.join(".")}&red=${first.red.join(".")}&black=${first.black.join(".")}`,
    "the first theme's own filaments");
  for (const name of ["default", "strong"]) {
    const m = D.materials(D.parse(designs[name + "_hash"], STUDIO, catalogue), catalogue);
    const slots = ["board", "red", "black"].flatMap(g => m[g]).map(s => [s.hex.toUpperCase(), s.roughness, s.metalness]);
    assert.deepEqual(designs[name].map(([h, r, mt]) => [h.toUpperCase(), r, mt]), slots, `${name}: render/designs.json is design.js's materials`);
  }
  // and render/theme.py, which the render scripts take the originals' materials from, reads the first of them
  assert.match(read("render/theme.py"), /DESIGN = os\.environ\.get\("XQ_DESIGN", "default"\)/);
});

test("the live exploded piece is the print: three sections cut at the pauses, the steel disc and the magnet", () => {
  // Alex, 2026-12-01: not the colors parting, but the slices at the pauses and the disc and magnet put in. (The
  // original video, render/animate.py's explode(), is still the earlier one: a Blender re-render will follow.)
  const loops = read("docs/js/loops.js"), shot = loops.slice(loops.indexOf("  explode: {"), loops.indexOf("  story: {"));
  assert.match(shot, /const P = await printed\("black", dress, zUp\)/);
  assert.match(loops, /const sliced = zUp\(await model\(`\$\{side\}-chariot-sliced`\)\);/);
  assert.match(loops, /opens: \["s3", "magnet", "s2", "disc"\], closes: \["disc", "s2", "magnet", "s3"\]/, "apart last made first, closed in build order");
  // never played live over animate.py's video (its poster and the video are the earlier explode): it stands instead
  assert.ok(!/"explode"/.test(read("docs/js/renders.js").match(/export const LIVE = new Set\((\[[^\]]*\])\);/)[1]));
  for (const side of ["red", "black"]) {
    const glb = readFileSync(new URL(`../docs/models/${side}-chariot-sliced.glb`, import.meta.url));
    const names = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString()).nodes.map(n => n.name);
    for (const s of ["s1", "s2", "s3"]) assert.ok(names.includes(s), `${side} ${s}`);
  }
});

test("the Build page's live turning piece is render/anatomy.py's, laid on the lineage tiles' cream as src/site_assets.py lays it", () => {
  const an = read("render/anatomy.py"), assets = read("src/site_assets.py"), loops = read("docs/js/loops.js");
  const shot = loops.slice(loops.indexOf('  "anatomy-side": {'), loops.indexOf("// the start position"));
  // one turn about the piece's axis, linear, in anatomy.py's frames
  assert.match(an, /FRAMES = int\(argv\[argv\.index\("--frames"\) \+ 1\]\) if "--frames" in argv else 72/);
  assert.match(an, /root\.rotation_euler = \(0, 0, 2 \* math\.pi \* f \/ FRAMES\)/);
  assert.match(shot, /frames: 72, exposure: -1\.3,/); assert.match(an, /scene\.view_settings\.exposure = -1\.3/);
  assert.match(shot, /turn\.rotation\.z = 2 \* Math\.PI \* \(f - 1\) \/ n;/);
  // the camera, the lights aimed at the piece's middle, the world
  assert.ok(an.includes("aim((0, -0.080, 0.016), (0, 0, H * 0.42))") && an.includes("cam.data.lens = 85"));
  assert.ok(shot.includes("camera: [[0, -0.080, 0.016], [0, 0, PIECE_H * 0.42 * S], 85]"));
  for (const [loc, w, size] of [["0.06, -0.12, 0.16", "2.4", "0.2"], ["-0.14, -0.02, 0.08", "0.8", "0.25"], ["0.0, 0.12, 0.2", "0.8", "0.3"]]) {
    assert.ok(an.includes(`area((${loc}), ${w}, ${size})`), loc);
    assert.ok(shot.includes(`[[${loc}], ${w}, ${size}]`), loc);
  }
  assert.ok(an.includes("(Vector((0, 0, H / 2)) - light.location).to_track_quat(\"-Z\", \"Y\")")); assert.ok(shot.includes("lightsAt: [0, 0, PIECE_H / 2 * S]"));
  assert.match(an, /TILE = \(0\.69, 0\.60, 0\.53\)/); assert.match(an, /inputs\["Strength"\]\.default_value = 0\.15/);
  assert.ok(shot.includes("world: [[0.69, 0.60, 0.53], 0.15]"));
  // a shadow catcher on film made transparent, laid on the tile cream: the site's frames and the live loop alike
  assert.match(an, /is_shadow_catcher = True/); assert.match(an, /film_transparent = True/);
  assert.ok(assets.includes('TILE = "0xd8c3b2"')); assert.ok(shot.includes('flat: "#d8c3b2"'));
  // the piece stands on the table by its underside (the models are centered: half its height up)
  assert.match(an, /root\.location = \(0, 0, -Z0\)/); assert.match(shot, /turn\.position\.z = PIECE_H \/ 2 \* S/);
});

// Alex, 2026-12-03: at the story's foot on a wide screen "I can still see a little clip of the build it call to action
// button": the last chapter's room (stage less 160 px) left its button's last 32-50 px under the bar at every wide size.
// It has 80 px more, so the words pass wholly under the bar however the set is doing, and while the set is the reader's
// they step aside with it. (2026-12-04: 30 px more again when the colophon became one line, 30 px shorter.)
test("the story's foot is all set: the last words clear the bar on a wide screen and step aside while the set is in hand", () => {
  const site = readFileSync(new URL("../docs/css/site.css", import.meta.url), "utf8");
  assert.match(site, /@media\(min-width:1024px\)\{\.story-b > \.chapter:last-child\{padding-bottom:calc\(var\(--stage-h\) - 50px\)\}\}/);
  assert.match(site, /\.story-b:has\(\.hands\.on\) \.ch-build \.ch-words\{opacity:0;visibility:hidden;/);
  assert.match(site, /@media\(prefers-reduced-motion:reduce\)\{\.story-b \.ch-build \.ch-words\{transition:none\}\}/);
});
