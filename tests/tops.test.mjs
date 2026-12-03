// The characters on the tops (docs/js/tops.js): the studio's sets, the print meshes each form ships as
// (docs/models/tops/, src/top_sets.py) and their swap into a pieces file (docs/js/threemf.js retop()). Everything here
// reads the shipped bytes, so it holds in CI, where nothing is built; the released files are checked where they are.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { retop, rewrite3mf, unzip } from "../docs/js/threemf.js";
import { withTheme } from "../docs/js/design.js";
import { closed, DEFAULT, formFile, prism, SETS, setOf, swaps, topMeshes, volume } from "../docs/js/tops.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const STUDIO = JSON.parse(read("data/studio.json")), TOPS = STUDIO.tops.sets;
const SITE = JSON.parse(read("docs/data/studio.json")).tops;
const IDS = ["red", "black"].flatMap(s => ["general", "advisor", "elephant", "chariot", "horse", "canon", "soldier"].map(k => `${s}-${k}`));
const form = file => JSON.parse(read(`docs/models/tops/${file}.json`));
// src/pieces.py: the top's recess, its floor and the piece's top face
const [, R, Z0] = read("src/pieces.py").match(/^RECESS_R, RECESS_Z = ([\d.]+), ([\d.]+)/m).map(Number);
const Z1 = Number(read("src/pieces.py").match(/^Z0, Z1 = -?[\d.]+, ([\d.]+)/m)[1]);

test("the sets: the oldest first and the default, then bronze, seal and modern, each fourteen tops", () => {
  assert.deepEqual(SETS, ["oldest", "bronze", "seal", "modern"]);
  assert.equal(DEFAULT, "oldest");
  assert.deepEqual(Object.keys(TOPS), SETS);
  for (const set of SETS) assert.deepEqual(Object.keys(TOPS[set]).sort(), [...IDS].sort(), set);
  assert.deepEqual(swaps(TOPS, "oldest"), {}, "the oldest set is the released tops: nothing to swap");
});

test("an old link, or one naming no set or an unknown one, gets the oldest set", () => {
  const old = "d=1&board=11800.10802.10201&red=10801.10201.10101&black=10801.10101.10201&off=saying&view=red-horse";
  assert.equal(setOf(new URLSearchParams(old).get("tops")), "oldest");
  assert.equal(setOf(new URLSearchParams(old + "&tops=gold").get("tops")), "oldest");
  assert.equal(setOf(new URLSearchParams(old + "&tops=seal").get("tops")), "seal");
  assert.deepEqual(swaps(TOPS, "gold"), {});
});

test("the bar's colorway keeps the set on the tops, and a design without one stays without", () => {
  const ink = STUDIO.themes.find(t => t.id === "ink");
  const kept = new URLSearchParams(withTheme("d=1&board=10104.10100.10101&red=13405.10401.10205&black=10604.11602.10100&tops=seal&view=red-horse", ink));
  assert.equal(kept.get("tops"), "seal");
  assert.equal(kept.get("board"), ink.board.join("."));
  assert.equal(new URLSearchParams(withTheme("d=1&view=board", ink)).get("tops"), null);
});

test("every set gives fourteen valid tops: a piece keeps its own or takes a shipped form, closed and inside its top", () => {
  const used = new Set();
  for (const set of SETS) {
    const sw = swaps(TOPS, set);
    let valid = 0;
    for (const id of IDS) {
      const [char, script] = TOPS[set][id];
      if (!sw[id]) { assert.deepEqual(TOPS[set][id], TOPS.oldest[id], `${set} ${id}`); valid++; continue; }
      assert.equal(sw[id], formFile(char, script));
      used.add(sw[id]);
      const f = form(sw[id]);
      assert.deepEqual([f.char, f.script], [char, script], sw[id]);
      assert.deepEqual(f.z_mm, [Z0, Z1]);
      assert.equal(f.recess_r_mm, R);
      const m = topMeshes(f);
      for (const part of ["glyph", "disc"]) {
        assert.ok(closed(m[part]), `${sw[id]} ${part}: every edge in two triangles, once each way`);
        const v = volume(m[part]);
        assert.ok(Math.abs(v - f[part].volume_mm3) < 0.002 * f[part].volume_mm3 + 0.001,
          `${sw[id]} ${part}: ${v} mm3 as shipped against FreeCAD's ${f[part].volume_mm3}`);
      }
      // the two fill the recess (its circle as meshed: within half a percent of the true one)
      const full = Math.PI * R * R * (Z1 - Z0), both = volume(m.glyph) + volume(m.disc);
      assert.ok(both < full && both > 0.995 * full, `${sw[id]}: glyph and disc ${both} of the recess's ${full}`);
      let reach = 0;
      for (let i = 0; i < m.glyph.positions.length; i += 3) reach = Math.max(reach, Math.hypot(m.glyph.positions[i], m.glyph.positions[i + 1]));
      assert.ok(reach < R - 1.0, `${sw[id]}: the glyph keeps 1 mm inside the disc (${reach})`);
      valid++;
    }
    assert.equal(valid, 14, set);
  }
  // every form shipped is one a set uses, and the site knows each by its hash
  const files = readdirSync(new URL("../docs/models/tops/", import.meta.url)).filter(f => f.endsWith(".json")).map(f => f.slice(0, -5));
  assert.deepEqual(files.sort(), [...used].sort());
  assert.deepEqual(Object.keys(SITE.forms).sort(), [...used].sort());
});

test("a prism from a face: a square's two triangles make a closed box of the right volume", () => {
  // micrometers, each pair and each corner kept as its difference from the one before (src/top_sets.py deltas())
  const p = [0, 0, 1000, 0, 0, 1000, -1000, 0], t = [0, 1, 1, -2, 2, 1];  // (0,0) (1,0) (1,1) (0,1); (0,1,2) (0,2,3)
  const m = prism({ p, t }, 3.5, 4.5);
  assert.ok(closed(m));
  assert.equal(m.triangles.length / 3, 2 + 2 + 4 * 2);
  assert.ok(Math.abs(volume(m) - 1) < 1e-9);
});

// a pieces file as src/bambu3mf.py writes one: two pieces, each with its five parts in an object file of its own
function tinyPiecesFile() {
  const mesh = z => `<mesh>\n    <vertices>\n     <vertex x="0" y="0" z="${z}"/>\n    </vertices>\n    <triangles>\n    </triangles>\n   </mesh>`;
  const names = ["body", "side text", "top disc", "top glyph", "underside saying"];
  const enc = new TextEncoder(), files = [], comps = [], cfg = [];
  let id = 1;
  for (const [k, piece] of ["Red Chariot 俥 车 jū geoi1", "Red Canon 炮 炮 pào paau3"].entries()) {
    const objs = [], parts = [];
    for (const n of names) {
      objs.push(`  <object id="${id}" p:UUID="u${id}" type="model">\n   ${mesh(id)}\n  </object>\n`);
      parts.push(`    <part id="${id}" subtype="normal_part">\n      <metadata key="name" value="${n}"/>\n    </part>\n`);
      comps.push(`    <component p:path="/3D/Objects/object_${k + 1}.model" objectid="${id}" p:UUID="c${id}" transform="1 0 0 0 1 0 0 0 1 0 0 0"/>\n`);
      id++;
    }
    files.push({ name: `3D/Objects/object_${k + 1}.model`, data: enc.encode(`<model>\n <resources>\n${objs.join("")} </resources>\n</model>\n`) });
    cfg.push(`  <object id="${100 + k}">\n    <metadata key="name" value="${piece}"/>\n${parts.join("")}  </object>\n`);
  }
  return [
    { name: "3D/3dmodel.model", data: enc.encode(`<model>\n <metadata name="Title">Xiangqi pieces: ancient tops, pinyin and Jyutping (red)</metadata>\n <resources>\n  <object id="100"><components>\n${comps.join("")}  </components></object>\n </resources>\n</model>\n`) },
    ...files,
    { name: "Metadata/model_settings.config", data: enc.encode(`<config>\n${cfg.join("")}</config>\n`) },
    { name: "Metadata/project_settings.config", data: enc.encode(JSON.stringify({ filament_colour: ["#000000", "#000000", "#000000"] })) },
  ];
}

test("the swap: only the named pieces' disc and glyph meshes change, in place, and the title says which tops", async () => {
  const entries = tinyPiecesFile(), before = entries.map(e => ({ name: e.name, data: e.data.slice() }));
  const seal = form(formFile("車", "seal"));
  const n = retop(entries, { "red-chariot": seal }, "seal");
  assert.equal(n, 2, "the chariot's disc and glyph");
  const dec = new TextDecoder(), text = name => dec.decode(entries.find(e => e.name === name).data);
  const chariot = text("3D/Objects/object_1.model"), canon = text("3D/Objects/object_2.model");
  assert.equal(canon, dec.decode(before[2].data), "a piece the set doesn't change keeps every byte");
  const m = topMeshes(seal);
  for (const [oid, part] of [[3, "disc"], [4, "glyph"]]) {
    const block = chariot.match(new RegExp(`<object id="${oid}" [^>]*>\\s*(<mesh>[\\s\\S]*?</mesh>)`))[1];
    assert.equal((block.match(/<vertex /g) || []).length, m[part].positions.length / 3, part);
    assert.equal((block.match(/<triangle /g) || []).length, m[part].triangles.length / 3, part);
  }
  for (const oid of [1, 2, 5]) assert.match(chariot, new RegExp(`<object id="${oid}" [^>]*>\\s*<mesh>\\s*<vertices>\\s*<vertex x="0" y="0" z="${oid}"/>`));
  assert.match(text("3D/3dmodel.model"), /Xiangqi pieces: seal-script tops, pinyin/);
  assert.deepEqual(entries.slice(3).map(e => e.data), before.slice(3).map(e => e.data), "the settings are untouched");
});

// the released red pieces, where they've been built (`just fallbacks`): a set's file is the release's with only the
// swapped meshes and the title changed
const RED = "out/fallback/xiangqi-pieces-red.3mf";
test("the released red pieces in the seal set: sixteen pieces' tops swapped, every other entry as it was", { skip: !existsSync(RED) }, async () => {
  const forms = Object.fromEntries(Object.entries(swaps(TOPS, "seal")).filter(([id]) => id.startsWith("red-")).map(([id, f]) => [id, form(f)]));
  const { bytes, swapped } = await rewrite3mf(readFileSync(RED), "pieces", { 1: "#111111", 2: "#222222", 3: "#333333" }, {}, {},
    { set: "seal", forms });
  assert.equal(swapped, 2 * 16, "every red piece's disc and glyph");
  const before = await unzip(readFileSync(RED)), after = await unzip(bytes);
  assert.deepEqual(after.map(e => e.name), before.map(e => e.name));
  const dec = new TextDecoder(), settings = dec.decode(before.find(e => e.name === "Metadata/model_settings.config").data);
  const tops = new Set([...settings.matchAll(/<part id="(\d+)"[^>]*>\s*<metadata key="name" value="top (?:disc|glyph)"\/>/g)].map(m => m[1]));
  assert.equal(tops.size, 32);
  const objects = b => new Map([...dec.decode(b).matchAll(/<object id="(\d+)"[\s\S]*?<\/object>/g)].map(m => [m[1], m[0]]));
  let changed = 0;
  for (const [i, e] of after.entries()) {
    if (!e.name.startsWith("3D/Objects/")) {
      if (!/project_settings|3dmodel\.model$/.test(e.name)) assert.deepEqual(e.data, before[i].data, e.name);
      continue;
    }
    const a = objects(e.data), b = objects(before[i].data);
    assert.deepEqual([...a.keys()], [...b.keys()], e.name);
    for (const [oid, xml] of a) {
      if (tops.has(oid)) { assert.notEqual(xml, b.get(oid)); changed++; } else assert.equal(xml, b.get(oid), `${e.name} object ${oid}`);
    }
  }
  assert.equal(changed, 32);
  assert.match(dec.decode(after.find(e => e.name === "3D/3dmodel.model").data), /seal-script tops/);
});
