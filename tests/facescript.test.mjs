// The script of the words on the board's face (Alex, 2026-12-04): Mixed as released, or Simplified Mandarin,
// Traditional Mandarin or Traditional Cantonese. The link and the store (js/saved.js scriptOf(), design.js), the 3D swap
// (js/facescript.js applier()), the 2D boards (js/try-moves.js faceHref()), and the Build page's files: the board's and
// the hinge test's river, palace, talk and field swapped for the script's (js/threemf.js rescript()), in the same slots,
// every half's inlay layer still whole, "leave one off" as before. `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { DEFAULT, PARTS, PART_MESH, SCRIPTS, applier, fileOf, partMesh, riverWall, scriptOf } from "../docs/js/facescript.js";
import { closed, volume } from "../docs/js/tops.js";
import { leaveOut, rescript, rewrite3mf, unzip } from "../docs/js/threemf.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const json = p => JSON.parse(read(p));
const STUDIO = json("docs/data/studio.json");
const FIRST = "board=11800.10802.10201&red=10801.10201.10101&black=10801.10101.10201";
const storage = o => ({ getItem: k => (k in o ? o[k] : null), setItem() {}, removeItem() {} });

test("one list of scripts: the studio's, saved.js's, facescript.js's, the head script's class's", async () => {
  globalThis.document ??= { documentElement: { dataset: {} } };
  const S = await import("../docs/js/saved.js");
  assert.deepEqual(S.SCRIPTS, SCRIPTS);
  assert.deepEqual(STUDIO.scripts.ids, SCRIPTS);
  assert.equal(DEFAULT, "mixed");
  assert.deepEqual(STUDIO.scripts.features, ["river", "palace", "talk"]);
  // each script but mixed has its 2D sheet and its two print files, each by its hash in the website's studio.json
  for (const s of SCRIPTS.slice(1)) {
    assert.match(STUDIO.scripts.sheets[s], /^[0-9a-f]{10}$/, s);
    for (const k of ["board", "hinge"]) assert.match(STUDIO.scripts.files[`${s}-${k}`], /^[0-9a-f]{10}$/, `${s}-${k}`);
  }
  const TM = read("docs/js/try-moves.js");
  assert.deepEqual([...TM.matchAll(/data\/board-face-([a-z]+)\.svg\?v=[0-9a-f]{10}/g)].map(m => m[1]), SCRIPTS.slice(1));
  assert.match(TM, /xq-script-\(hans\|hant\|yue\)/);
});

test("a design's script: its script=, mixed for none, an unknown one, an old link or Show the original", async () => {
  const { readerScript, scriptOf: of } = await import("../docs/js/saved.js");
  assert.equal(of(`d=1&${FIRST}&script=yue&view=board`), "yue");
  assert.equal(of(`#d=1&${FIRST}&tops=seal&script=hans`), "hans");
  for (const t of [`d=1&${FIRST}`, `d=1&${FIRST}&script=mixed`, `d=1&${FIRST}&script=latin`, `d=2&${FIRST}&script=hant`, "", null]) {
    assert.equal(of(t), "mixed", String(t));
  }
  assert.equal(readerScript(storage({ "xq-studio": `d=1&${FIRST}&script=hant` })), "hant");
  assert.equal(readerScript(storage({ "xq-studio": `d=1&${FIRST}&script=hant`, "xq-original": "1" })), "mixed");
  assert.equal(readerScript(storage({})), "mixed");
  assert.equal(readerScript({ getItem() { throw new Error("blocked"); } }), "mixed");
  assert.equal(scriptOf("hans"), "hans");
  assert.equal(scriptOf("klingon"), "mixed");
  assert.equal(fileOf("mixed", "board"), null);
  assert.equal(fileOf("yue", "hinge"), "yue-hinge");
});

test("design.js: the script is part of the design, its look, its files, and a theme keeps it", async () => {
  globalThis.document ??= { documentElement: { dataset: {} } };
  const D = await import("../docs/js/design.js");
  const CAT = json("docs/data/bambu-pla.json");
  const old = `d=1&${FIRST}&view=board`, yue = `d=1&${FIRST}&script=yue&view=board`;
  assert.equal(D.parse(old, STUDIO, CAT).script, "mixed", "an old link reads as mixed");
  assert.equal(D.parse(yue, STUDIO, CAT).script, "yue");
  // the released board's script is no design of the reader's: no look, no files of its own
  const none = D.resolve(old, STUDIO, CAT);
  assert.equal(none.custom, false);
  assert.equal(D.ownFiles(old, STUDIO, CAT), false);
  // another is: the root's class (each page's head script paints it before a board is drawn), and the files
  const look = D.resolve(yue, STUDIO, CAT);
  assert.equal(look.custom, true);
  assert.equal(look.cls, "xq-script-yue");
  assert.deepEqual(look.vars, {}, "the colors are the first theme's: no custom properties");
  assert.equal(D.ownFiles(yue, STUDIO, CAT), true);
  assert.match(D.resolve(`d=1&${FIRST}&off=river&script=hans`, STUDIO, CAT).cls, /^xq-no-river xq-script-hans$/);
  // a colorway chosen keeps it, as it keeps the tops
  assert.equal(new URLSearchParams(D.withTheme(yue, STUDIO.themes[2])).get("script"), "yue");
  const Mine = await import("../docs/js/mydesigns.js");
  assert.equal(Mine.exact(D.withTheme(null, STUDIO.themes[0]), STUDIO, CAT), true);
  assert.equal(Mine.exact(D.withTheme(yue, STUDIO.themes[0]), STUDIO, CAT), false, "a theme in another script is the reader's own");
  assert.equal(D.parse(Mine.fresh(STUDIO), STUDIO, CAT).script, "mixed", "+ New design is the board as released");
});

test("the 2D boards: each face part from the released sheet, the words from the script's", async () => {
  const cls = { className: "xq-saved xq-script-hant" };
  globalThis.document = { documentElement: { dataset: {}, className: cls.className } };
  globalThis.window ??= globalThis;
  globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
  const TM = await import("../docs/js/try-moves.js?scripts");
  assert.equal(TM.scriptNow(cls), "hant");
  assert.equal(TM.scriptNow({ className: "xq-saved xq-orig" }), "mixed");
  assert.equal(TM.scriptNow({ className: "" }), "mixed");
  for (const part of ["river", "palace", "talk"]) {
    assert.equal(TM.faceHref(part, "hant"), `${TM.SCRIPT_SHEETS.hant}#${part}`);
    assert.equal(TM.faceHref(part, "mixed"), `${TM.SHEET}#${part}`);
  }
  for (const part of ["field", "lines", "numbers"]) assert.equal(TM.faceHref(part, "yue"), `${TM.SHEET}#${part}`, part);
  const g = TM.grid();
  assert.match(g, /<use class="river" href="data\/board-face-hant\.svg\?v=[0-9a-f]{10}#river"\/>/);
  assert.match(g, /<use class="numbers" href="data\/board-face\.svg\?v=[0-9a-f]{10}#numbers"\/>/);
  // the boards turn in place
  const uses = ["river", "palace", "talk", "numbers"].map(c => { const a = { class: c, href: TM.faceHref(c, "hant") }; return { a, getAttribute: k => a[k], setAttribute: (k, v) => { a[k] = v; } }; });
  TM.turnFace("yue", { querySelectorAll: q => (assert.equal(q, ".face use.river, .face use.palace, .face use.talk"), uses.slice(0, 3)) });
  assert.deepEqual(uses.map(u => u.a.href), [...["river", "palace", "talk"].map(p => `${TM.SCRIPT_SHEETS.yue}#${p}`), TM.faceHref("numbers", "mixed")]);
  // each script's sheet holds the three words' groups, one path a half
  for (const s of SCRIPTS.slice(1)) {
    const sheet = read(`docs/data/board-face-${s}.svg`);
    assert.deepEqual([...sheet.matchAll(/<g id="([a-z]+)">/g)].map(m => m[1]), ["river", "palace", "talk"], s);
    assert.equal((sheet.match(/<path class="[ab]"/g) || []).length, 6, s);
  }
  delete globalThis.document;
});

// a scene's tree, as three.js's Object3D has it
const node = (name, geometry, children = []) => ({ name, isMesh: !!geometry, geometry, children,
  traverse(fn) { fn(this); for (const c of this.children) c.traverse(fn); } });

test("the 3D boards draw each script's field with its wall along the river, where the half's face meets the fold", () => {
  const INLAY = +read("src/board.py").match(/^INLAY = ([\d.]+)/m)[1];  // the face layer's depth
  for (const s of SCRIPTS.slice(1)) {
    const file = json(`docs/models/script/${s}-board.json`);
    for (const h of ["A", "B"]) {
      const mesh = partMesh(file, `field ${h}`), wall = riverWall(mesh, file.parts[`field ${h}`].t.length), P = mesh.positions;
      assert.ok(wall.length > 0 && wall.length % 3 === 0, `${s} ${h}`);
      // all at the fold's edge (y = -0.2 for half A, 0.2 for half B), the face layer tall, the whole 210 mm across
      let area = 0;
      for (let k = 0; k < wall.length; k += 3) {
        const [a, b, c] = [wall[k], wall[k + 1], wall[k + 2]].map(v => [P[3 * v], P[3 * v + 1], P[3 * v + 2]]);
        for (const p of [a, b, c]) assert.ok(Math.abs(p[1] - (h === "A" ? -0.2 : 0.2)) < 1e-3, `${s} ${h}: ${p}`);
        const u = [b[0] - a[0], b[2] - a[2]], v = [c[0] - a[0], c[2] - a[2]];
        area += Math.abs(u[0] * v[1] - u[1] * v[0]) / 2;
      }
      assert.ok(Math.abs(area - 210 * INLAY) < 0.5, `${s} ${h}: ${area.toFixed(2)} mm2 of wall`);
    }
  }
  assert.match(read("docs/js/script3d.js"), /concat\(name\.startsWith\("field"\) \? riverWall\(mesh, n\) : \[\]\)/);
});

test("the 3D swap: a script's parts on the board's field and words, the lines and numbers their own, and back to mixed", () => {
  const names = ["body", "field", "lines", "numbers", "river", "palace", "talk"].flatMap(p => ["A", "B"].map(h => `board-${p}-${h}`));
  const scene = node("scene", null, [node("halfA", null, names.filter(n => n.endsWith("A")).map(n => node(n, { own: n }))),
    node("halfB", null, names.filter(n => n.endsWith("B")).map(n => node(n, { own: n })))]);
  const own = new WeakMap(), got = s => Object.fromEntries(PARTS.board.map(p => [p, { s, p }]));
  const wearing = () => Object.fromEntries(names.map(n => { let g; scene.traverse(o => { if (o.name === n) g = o.geometry; }); return [n, g.s || "own"]; }));
  for (const s of ["yue", "hans", "mixed", "hant"]) {
    const apply = applier(s, s === "mixed" ? null : got(s), own);
    apply(scene);
    assert.equal(apply.script, s);
    for (const n of names) assert.equal(wearing()[n], PART_MESH.test(n) && s !== "mixed" ? s : "own", `${s}: ${n}`);
    assert.equal(apply(scene), 0, `${s}: applied twice, nothing more changes`);
  }
  // a part not fetched is left as it is
  applier("yue", {}, new WeakMap())(scene);
  assert.equal(wearing()["board-river-A"], "hant");
});

const BASE = ["docs/print", "out/fallback"].map(d => `${d}/xiangqi-board.3mf`).find(p => existsSync(new URL("../" + p, import.meta.url)));
const HINGE = BASE && BASE.replace("xiangqi-board", "xiangqi-hinge-coupon");
const bin = p => readFileSync(new URL("../" + p, import.meta.url));

// each part's volume in a file, by its name (its mesh found as rescript() finds it)
function volumes(entries) {
  const dec = new TextDecoder(), byName = new Map(entries.map(e => [e.name, e]));
  const ids = new Map([...dec.decode(byName.get("Metadata/model_settings.config").data).matchAll(/<part id="(\d+)"[^>]*>\s*<metadata key="name" value="([^"]*)"\/>/g)].map(m => [m[1], m[2]]));
  const out = {};
  for (const e of entries.filter(x => x.name.startsWith("3D/Objects/"))) {
    const text = dec.decode(e.data);
    for (const m of text.matchAll(/<object id="(\d+)"[^>]*>\s*<mesh>([\s\S]*?)<\/mesh>/g)) {
      if (!ids.has(m[1])) continue;
      const P = [...m[2].matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g)].flatMap(v => [+v[1], +v[2], +v[3]]);
      const T = [...m[2].matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"/g)].flatMap(t => [+t[1], +t[2], +t[3]]);
      out[ids.get(m[1])] = volume({ positions: P, triangles: T });
    }
  }
  return out;
}

test("the board's file in each script: the script's parts in place, each closed, every half's face whole", { skip: !BASE && "no base file (copy out/fallback/ into docs/print/)" }, async () => {
  const before = volumes(await unzip(bin(BASE)));
  const layer = h => ["field", "lines", "numbers", "river", "palace", "talk"].reduce((v, p) => v + before[`${p} ${h}`], 0);
  for (const s of SCRIPTS.slice(1)) {
    const file = json(`docs/models/script/${s}-board.json`);
    for (const name of PARTS.board) assert.ok(closed(partMesh(file, name)), `${s} ${name}: closed`);
    const entries = await unzip(bin(BASE));
    assert.equal(rescript(entries, file), PARTS.board.length, s);
    const after = volumes(entries);
    for (const h of ["A", "B"]) {
      const sum = ["field", "lines", "numbers", "river", "palace", "talk"].reduce((v, p) => v + after[`${p} ${h}`], 0);
      assert.ok(Math.abs(sum - layer(h)) < 0.5, `${s} ${h}: the face's parts fill the layer (${sum.toFixed(2)} of ${layer(h).toFixed(2)} mm3)`);
      for (const p of ["lines", "numbers", "body"]) assert.equal(after[`${p} ${h}`], before[`${p} ${h}`], `${s}: ${p} ${h} as released`);
      for (const p of ["river", "palace", "talk", "field"]) assert.notEqual(after[`${p} ${h}`], before[`${p} ${h}`], `${s}: ${p} ${h} is the script's`);
    }
    for (const p of ["lineage", "guide"]) assert.equal(after[p], before[p], p);
    const title = new TextDecoder().decode(entries.find(e => e.name === "3D/3dmodel.model").data).match(/<metadata name="Title">([^<]*)</)[1];
    assert.match(title, /^Folding xiangqi board \(open, face down\), (Simplified Mandarin|Traditional Mandarin|Traditional Cantonese)$/);
    // "leave one off": the script's words left off print in the field around them, as the release's do
    const settings = new TextDecoder().decode(entries.find(e => e.name === "Metadata/model_settings.config").data);
    const [, moved] = leaveOut(settings, "board", { talk: false, river: false });
    assert.equal(moved, 4);
  }
});

test("the hinge test in each script: its river and field the script's", { skip: !HINGE && "no base file" }, async () => {
  const before = volumes(await unzip(bin(HINGE)));
  for (const s of SCRIPTS.slice(1)) {
    const entries = await unzip(bin(HINGE)), file = json(`docs/models/script/${s}-hinge.json`);
    assert.equal(rescript(entries, file), PARTS.hinge.length, s);
    const after = volumes(entries);
    for (const h of ["A", "B"]) {
      const sum = p => ["field", "lines", "river"].reduce((v, x) => v + p[`${x} ${h}`], 0);
      assert.ok(Math.abs(sum(after) - sum(before)) < 0.3, `${s} ${h}: ${sum(after).toFixed(2)} of ${sum(before).toFixed(2)}`);
      assert.equal(after[`lines ${h}`], before[`lines ${h}`]);
    }
  }
});

test("remake.js: the board's and the hinge test's downloads carry the design's script, the others never", async () => {
  globalThis.document ??= { documentElement: { dataset: {} } };
  const R = await import("../docs/js/remake.js");
  const CAT = json("docs/data/bambu-pla.json");
  const d = R.designOf(`d=1&${FIRST}&script=hant`, STUDIO, CAT);
  assert.equal(R.argsFor(d, "board", STUDIO, CAT).script, "hant-board");
  assert.equal(R.argsFor(d, "hinge", STUDIO, CAT).script, "hant-hinge");
  for (const w of ["red", "black", "coupon"]) assert.equal(R.argsFor(d, w, STUDIO, CAT).script, null, w);
  assert.equal(R.argsFor(R.designOf(`d=1&${FIRST}`, STUDIO, CAT), "board", STUDIO, CAT).script, null, "mixed: the release's own");
  if (!BASE) return;
  // the whole remake, offline: the base and the script's file handed in
  const got = await R.remake("board", `d=1&${FIRST}&script=yue&off=palace`, {
    data: async () => [STUDIO, CAT], base: async () => bin(BASE), script: async f => json(`docs/models/script/${f}.json`) });
  assert.equal(got.swapped, PARTS.board.length);
  const entries = await unzip(got.bytes), settings = new TextDecoder().decode(entries.find(e => e.name === "Metadata/model_settings.config").data);
  for (const h of ["A", "B"]) assert.match(settings, new RegExp(`<metadata key="name" value="palace ${h}"/>\\s*<metadata key="matrix" value="[^"]*"/>\\s*<metadata key="extruder" value="2"/>`), `palace ${h} left off`);
});
