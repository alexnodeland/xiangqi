// The set's renders in the reader's design (docs/js/renders.js, docs/js/loops.js): the shots' files, the loop's keys
// against render/animate.py, the cache's key, and that a reader without a design loads none of it.
// `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import test from "node:test";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const STUDIO = JSON.parse(read("data/studio.json"));

test("every shot a page names has its passes, masks, LUT and manifest, the sizes the manifest says", () => {
  const names = new Set();
  for (const page of ["docs/index.html", "docs/zh-hant/index.html", "docs/zh-hans/index.html"]) {
    for (const m of read(page).matchAll(/data-xq-render="([a-z]+)"/g)) names.add(m[1]);
  }
  assert.deepEqual([...names].sort(), ["play", "tops"]);
  for (const shot of names) {
    const man = JSON.parse(read(`docs/renders/${shot}/manifest.json`));
    assert.deepEqual(man.rough, [0.26, 0.5, 0.88], "the catalogue's extremes and PLA Basic's own roughness");
    assert.deepEqual(man.features.sort(), STUDIO.features.map(f => f.id).sort(), "a mask for every inscription the studio leaves off");
    for (const [f, n] of Object.entries(man.bytes)) {
      if (f === "total") continue;
      assert.equal(statSync(new URL(`../docs/renders/${shot}/${f}`, import.meta.url)).size, n, `${shot}/${f}`);
    }
    // what renders.js reads, every one shipped
    const src = read("docs/js/renders.js"), tex = JSON.parse(src.match(/const TEX = (\[[^\]]+\])/)[1].replace(/\s+/g, " "));
    for (const t of tex) assert.ok(existsSync(new URL(`../docs/renders/${shot}/${t}.webp`, import.meta.url)), `${shot}/${t}`);
    // the passes' finishes reach every line's: the passes span the catalogue's roughnesses
    const lines = Object.values(JSON.parse(read("docs/js/design.js").match(/export const FINISH = (\{[\s\S]*?\});/)[1].replace(/"/g, '"')));
    for (const [r] of lines) assert.ok(r >= man.rough[0] && r <= man.rough[2], `roughness ${r} inside the passes`);
  }
});

test("the live fold is render/animate.py's: its frames, its keys and its camera", async () => {
  globalThis.document ??= { documentElement: { dataset: {} } };
  const anim = read("render/animate.py"), fold = anim.slice(anim.indexOf("def fold():"), anim.indexOf("def flyover():"));
  const n = 7 * 24;
  assert.match(fold, /n = 7 \* FPS/);
  // the hinge's keys: (frame, degrees) as fractions of the loop
  const keys = [...fold.matchAll(/\((1|n|int\(([\d.]+) \* n\)), (-?\d+)\)/g)].map(m => [m[1] === "1" ? 1 : m[1] === "n" ? n : Math.floor(+m[2] * n), +m[3]]);
  const loopsSrc = read("docs/js/loops.js");
  const fn = new Function("n", "return " + loopsSrc.match(/keys: n => (\[\[1, 0\][^\n]*\]),\n/)[1]);
  assert.deepEqual(fn(n), keys);
  const cam = fold.match(/camera\(Vector\(\(([-\d., ]+)\)\), \(([-\d., ]+)\), lens=(\d+)\)/);
  assert.ok(loopsSrc.includes(`camera: [[${cam[1]}], [${cam[2]}], ${cam[3]}]`), "the camera");
  assert.match(loopsSrc, /frames: 7 \* FPS, exposure: -0\.7/);
  assert.match(anim, /sc\.view_settings\.exposure = -0\.7/);
});

test("a render is cached by the design's own key, so another page or a later visit shows it at once", () => {
  const src = read("docs/js/renders.js");
  assert.match(src, /const key = custom \? state\.look\.key : "first-theme";/, "the look's key: the design without its view");
  assert.match(src, /const name = `\$\{DIR\(shot\)\}__design\?\$\{encodeURIComponent\(key\)\}&v=\$\{v\}`;/, "and the passes' version");
  assert.match(src, /blob = await serial\(\(\) => composite\(shot, mats, off\)\);/, "one composite at a time");
  assert.match(src, /caches\.open\(CACHE\)/);
});

test("a reader without a design loads none of it, and the switch for everyone is off", () => {
  for (const page of ["docs/index.html", "docs/zh-hant/index.html"]) {
    const html = read(page), loader = html.match(/<script type="module">\n\/\/ The set's renders[\s\S]*?<\/script>/)[0];
    assert.match(loader, /const RENDERS_FOR_ALL = false,/);
    assert.match(loader, /const want = \(\) => RENDERS_FOR_ALL \|\| \(cl\.contains\("xq-saved"\) && !cl\.contains\("xq-orig"\)\);/);
    assert.match(loader, /if \(want\(\)\) go\(\); else addEventListener\("xqdesign:change"/);
    assert.equal((loader.match(/import\(/g) || []).length, 1, "one import, inside go()");
    assert.doesNotMatch(html, /<script[^>]+src="[^"]*(renders|loops)\.js/, "never a static script");
  }
  // three.js and the models reach the page only through loops.js, which renders.js imports only for a marked video
  assert.match(read("docs/js/renders.js"), /if \(document\.querySelector\("video\[data-xq-loop\]"\)\) \{\n\s+loops = loops \|\| import\("\.\/loops\.js\?v=[0-9a-f]+"\);/);
});
