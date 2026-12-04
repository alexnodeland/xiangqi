// Build's downloads in the reader's design (docs/js/build.js, docs/js/remake.js; Alex, 2026-12-03: the studio's "Print
// your design" was "a reconstruction of information that all exists in the build tab", so the downloads live on Build).
// A design kept in the browser that makes files of its own gives every print's Download that design, remade in the
// page; the original otherwise, or when the reader chooses it with the site's own "Show the original". The two tests
// too (Alex, 2026-12-04: "the test prints should also print in whatever filament is in the design, because that might
// be what people actually have"): the hinge test in the board's slots, the piece test in a slot for each filament its
// two sides use. The studio keeps no download. `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { meshSlot, ownFiles, testSlots } from "../docs/js/design.js";
import { gives, REMADE, slotsOf } from "../docs/js/build.js";
import { argsFor, designOf, FILES, PIECE_TEST, remake } from "../docs/js/remake.js";
import { ROLE, unzip, zip } from "../docs/js/threemf.js";
import { swaps } from "../docs/js/tops.js";
import { block, COUPON, coupon, hinge } from "./miniature-3mf.mjs";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const STUDIO = JSON.parse(read("docs/data/studio.json")), CAT = JSON.parse(read("docs/data/bambu-pla.json"));
const BY_CODE = new Map(CAT.colours.map(e => [e.code, e]));
// Ink and jade, the brief's saved design; the site's own colors (the studio's first theme) as a store keeps them
const INK = "d=1&board=11101.11100.10101&red=13500.11100.10200&black=13500.11101.11100";
const own = STUDIO.themes[0], FIRST = `d=1&board=${own.board.join(".")}&red=${own.red.join(".")}&black=${own.black.join(".")}`;
const enc = new TextEncoder(), dec = new TextDecoder();

test("a design makes files of its own when its colors, an inscription or its tops differ from the release's", () => {
  assert.equal(ownFiles(INK, STUDIO, CAT), true);
  assert.equal(ownFiles(FIRST, STUDIO, CAT), false, "the bar's first colorway is the release's colors");
  assert.equal(ownFiles(FIRST + "&view=red-horse", STUDIO, CAT), false, "what the studio last showed is no design");
  assert.equal(ownFiles(FIRST + "&off=saying", STUDIO, CAT), true, "an inscription left off");
  assert.equal(ownFiles(FIRST + "&tops=seal", STUDIO, CAT), true, "the seal tops: the site's look ignores them, the files don't");
  assert.equal(ownFiles(FIRST + "&tops=oldest", STUDIO, CAT), false);
  assert.equal(ownFiles(FIRST + "&tops=gold", STUDIO, CAT), false, "an unknown set is the oldest");
  for (const none of [null, "", "d=2&board=1.2.3", "#view=board"]) assert.equal(ownFiles(none, STUDIO, CAT), false, String(none));
});

test("each Download gives the design or the original, as the reader chooses", () => {
  const files = [...document_files()];
  assert.deepEqual(files, ["xiangqi-coupon.3mf", "xiangqi-hinge-coupon.3mf", "xiangqi-pieces-red.3mf", "xiangqi-pieces-black.3mf", "xiangqi-board.3mf"]);
  assert.deepEqual(Object.keys(REMADE), files, "every print, the two tests too");
  for (const f of files) {
    assert.equal(gives(f, true, false), "design", `${f}, a design, not the original`);
    assert.equal(gives(f, true, true), "original", `${f}, the original chosen`);
    assert.equal(gives(f, false, false), "original", `${f}, no design`);
  }
  // REMADE names each print by its key in remake.js FILES, which names the same file for it
  for (const [f, g] of Object.entries(REMADE)) assert.equal(FILES[g].file + ".3mf", f);
  assert.deepEqual(Object.keys(FILES).sort(), Object.values(REMADE).sort());
});
function* document_files() {  // the prints, in the page's order, by the file each downloads
  for (const m of read("docs/print.html").matchAll(/<li class="sq[^"]*" data-file="([^"]+)">[\s\S]*?href="https:\/\/github\.com\/alexnodeland\/xiangqi\/releases\/download\/v[\d.]+\/([^"]+)"/g)) {
    assert.equal(m[1], m[2], "a print's Download is its own file");
    yield m[1];
  }
}

// a base file as the release's project-settings 3MFs are, in miniature: three filaments in project_settings.config and
// a part in each slot in model_settings.config, with the inscriptions a design can leave off
const part = (name, slot) => `<part id="1" subtype="normal_part">\n<metadata key="name" value="${name}"/>\n<metadata key="extruder" value="${slot}"/>\n</part>`;
async function base(kind) {
  const parts = kind === "board" ? [part("body", 1), part("field A", 2), part("lines A", 3), part("river A", 3), part("lineage", 2), part("guide", 2)]
    : [part("body", 1), part("top disc", 2), part("top glyph", 3), part("side text", 2), part("underside saying", 2)];
  const settings = { filament_colour: ["#000000", "#000000", "#000000"], filament_ids: ["GFA00", "GFA00", "GFA00"],
    filament_settings_id: ["p", "p", "p"], filament_vendor: ["Bambu Lab", "Bambu Lab", "Bambu Lab"] };
  return zip([{ name: "3D/3dmodel.model", data: enc.encode("<model/>") },
    { name: "Metadata/model_settings.config", data: enc.encode(`<config>\n<object id="2">\n${parts.join("\n")}\n</object>\n</config>`) },
    { name: "Metadata/project_settings.config", data: enc.encode(JSON.stringify(settings)) }]);
}
async function made(which, stored, forms = []) {
  const kind = FILES[which].kind;
  const { bytes, name } = await remake(which, stored, { data: async () => [STUDIO, CAT], base: async file => {
    assert.equal(file, FILES[which].file); return which === "coupon" ? coupon() : which === "hinge" ? hinge() : base(kind);
  }, form: async (file, v) => { forms.push([file, v]); return null; } });
  const entries = await unzip(bytes), get = n => dec.decode(entries.find(e => e.name === n).data);
  const slots = Object.fromEntries([...get("Metadata/model_settings.config").matchAll(/value="([^"]+)"\/>\n<metadata key="extruder" value="(\d)"/g)].map(m => [m[1], +m[2]]));
  return { name, entries, settings: JSON.parse(get("Metadata/project_settings.config")), slots };
}

test("the remaking path: a saved design remakes each print's file, its colors and filaments slot by slot", async () => {
  const design = designOf(INK, STUDIO, CAT);
  for (const which of ["board", "red", "black"]) {
    const { name, settings, slots } = await made(which, INK);
    assert.equal(name, `${FILES[which].file}-studio.3mf`);
    // each role's color in the slot the file gives it (the black pieces' file numbers its slots by color), as the
    // catalog has it, and its Bambu line's filament profile
    const map = STUDIO.file_slots[which];
    for (const role of [1, 2, 3]) {
      const e = BY_CODE.get(design.colours[which][role - 1]), slot = map[role];
      assert.equal(settings.filament_colour[slot - 1], e.hex.toUpperCase(), `${which} role ${role} -> slot ${slot}`);
      assert.equal(settings.filament_settings_id[slot - 1], CAT.line_info[e.line].profile, `${which} slot ${slot}`);
      assert.equal(settings.filament_ids[slot - 1], CAT.line_info[e.line].id);
    }
    // nothing left off: every part where the release prints it
    assert.ok(Object.values(slots).length >= 5 && slots.body === 1, which);
  }
  // Ink and jade's black pieces, written out: Oxide Green Metallic, then the glyph's Ivory White in slot 2 and the top's
  // Charcoal in slot 3
  assert.deepEqual((await made("black", INK)).settings.filament_colour, ["#1D7C6A", "#FFFFFF", "#000000"]);
  assert.deepEqual((await made("black", INK)).settings.filament_settings_id, ["Bambu PLA Metal @BBL X1C", "Bambu PLA Matte @BBL X1C", "Bambu PLA Matte @BBL X1C"]);
});

test("an inscription left off prints in the color around it; a custom color keeps the file's filament", async () => {
  const { slots } = await made("red", INK + "&off=saying.side");
  assert.equal(slots["underside saying"], 1); assert.equal(slots["side text"], 1); assert.equal(slots["top disc"], 2);
  const board = await made("board", INK + "&off=river.lineage");
  assert.equal(board.slots["river A"], 2); assert.equal(board.slots.lineage, 1); assert.equal(board.slots["lines A"], 3);
  const custom = await made("board", "d=1&board=847d48.11100.10101&red=13500.11100.10200&black=13500.11101.11100");
  assert.equal(custom.settings.filament_colour[0], "#847D48");
  assert.equal(custom.settings.filament_settings_id[0], "p", "a color not in the catalog keeps the file's own filament");
});

test("a set of tops other than the oldest brings its forms to the pieces' files, each side its own, never the board's", async () => {
  const sw = swaps(STUDIO.tops.sets, "seal");
  assert.ok(Object.keys(sw).length > 0);
  for (const which of ["red", "black"]) {
    const want = Object.entries(sw).filter(([id]) => id.startsWith(which + "-"));
    assert.deepEqual(Object.entries(argsFor(designOf(INK + "&tops=seal", STUDIO, CAT), which, STUDIO, CAT).tops), want, which);
    const forms = [];
    await made(which, INK + "&tops=seal", forms).catch(() => {});  // (the miniature file has no pieces to put them on)
    assert.deepEqual(forms, want.map(([, f]) => [f, STUDIO.tops.forms[f]]), `${which}: each form fetched once, by its hash as served`);
  }
  assert.deepEqual(argsFor(designOf(INK + "&tops=seal", STUDIO, CAT), "board", STUDIO, CAT).tops, {});
  assert.deepEqual(argsFor(designOf(INK, STUDIO, CAT), "red", STUDIO, CAT).tops, {}, "the oldest set swaps nothing");
  await assert.rejects(remake("red", FIRST.replace("d=1", "d=0"), { data: async () => [STUDIO, CAT] }), /no design/);
});

// the release's own project-settings files, where they are here: docs/print/ as the Pages workflow fills it, or `just
// fallbacks`' out/fallback/ (neither is in CI, which runs the miniature above)
for (const which of Object.keys(FILES)) {
  const file = FILES[which].file, path = ["docs/print", "out/fallback"].map(d => `${d}/${file}.3mf`).find(p => existsSync(new URL("../" + p, import.meta.url)));
  test(`${file}: remade from the release's own file in a design, whole and in its colors`, { skip: !path }, async () => {
    const buf = readFileSync(new URL("../" + path, import.meta.url));
    const forms = (f, v) => JSON.parse(read(`docs/models/tops/${f}.json`));
    const { bytes } = await remake(which, INK + "&tops=seal", { data: async () => [STUDIO, CAT], base: async () => buf, form: async f => forms(f) });
    const was = await unzip(buf), now = await unzip(bytes);
    assert.deepEqual(now.map(e => e.name), was.map(e => e.name), "every part of the file, in its order");
    const ps = JSON.parse(dec.decode(now.find(e => e.name === "Metadata/project_settings.config").data));
    assert.notDeepEqual(ps.filament_colour, JSON.parse(dec.decode(was.find(e => e.name === "Metadata/project_settings.config").data)).filament_colour);
    if (FILES[which].kind !== "board") {  // the seal tops, swapped into the pieces' meshes
      const model = e => e.name.startsWith("3D/Objects/");
      assert.ok(now.filter(model).some((e, i) => e.data.length !== was.filter(model)[i].data.length), "a top's mesh changed");
    }
  });
}

test("Build loads the remaking code only when a Download asks for it, and the studio keeps none", () => {
  for (const page of ["print.html", "build-pauses.html", "build-case.html", "studio.html"]) {
    const html = read("docs/" + page);
    assert.doesNotMatch(html, /<script[^>]*src="js\/(threemf|remake|tops|studio-download)\.js/, page);
  }
  const js = read("docs/js/build.js");
  assert.doesNotMatch(js, /^import [^\n]*(remake|threemf|tops|design)\.js/m, "no static import: a reader with no design loads none of it");
  assert.match(js, /\nif \(list && stored\(\)\) \{\n  import\("\.\/design\.js\?v=[0-9a-f]+"\)\.then\(m => \{/, "design.js only once a design is kept");
  assert.match(js, /await import\("\.\/remake\.js\?v=[0-9a-f]+"\)/, "one dynamic import, as a Download is pressed");
  assert.ok(!existsSync(new URL("../docs/js/studio-download.js", import.meta.url)));
  // the switch is the site's own "Show the original": only the option not chosen turns it over (design.js)
  assert.match(js, /b\.classList\.toggle\("xq-toggle", !on\)/);
  assert.match(js, /const s = stored\(\), original = !!D\.state\.original;/);
  // without a design or the script, every Download is the release's own file, the link as it stands
  for (const m of read("docs/print.html").matchAll(/<p class="sq-dl"><a class="btn line" href="([^"]+)"/g)) assert.match(m[1], /^https:\/\/github\.com\/alexnodeland\/xiangqi\/releases\/download\//);
});

// --- the two tests -------------------------------------------------------------------------------------------------

const hexOf = c => (BY_CODE.get(c) ? BY_CODE.get(c).hex : c).toUpperCase();
// a remade file read back: its block, and each object's own extruder and parts' slots by name
async function opened(bytes) {
  const entries = await unzip(bytes), get = n => dec.decode(entries.find(e => e.name === n).data);
  const objects = [...get("Metadata/model_settings.config").matchAll(/<object id="\d+">\s*<metadata key="name" value="([^"]*)"\/>\s*<metadata key="extruder" value="(\d+)"\/>([\s\S]*?)<\/object>/g)]
    .map(m => ({ name: m[1], extruder: +m[2], parts: [...m[3].matchAll(/key="name" value="([^"]*)"\/>[\s\S]*?key="extruder" value="(\d+)"/g)].map(p => [p[1], +p[2]]) }));
  return { entries, settings: JSON.parse(get("Metadata/project_settings.config")), objects };
}
const mini = (which, forms = []) => ({ data: async () => [STUDIO, CAT], base: async f => {
  assert.equal(f, FILES[which].file); return which === "coupon" ? coupon() : hinge();
}, form: async (f, v) => { forms.push([f, v]); return null; } });
const BOARD = "board=11101.11100.10101";
// designs whose two sides use three to six filaments: [what, store, the filaments by slot, red's slots, black's]
const SPREAD = [
  ["the set's own colors", FIRST, ["10801", "10201", "10101"], [1, 2, 3], [1, 3, 2]],
  ["Ink and jade", INK, ["13500", "11100", "11101", "10200"], [1, 2, 4], [1, 3, 2]],
  ["two bodies, black's glyph red's top", `d=1&${BOARD}&red=10801.10100.10200&black=10802.10101.10100`, ["10801", "10802", "10100", "10101", "10200"], [1, 3, 5], [2, 4, 3]],
  ["six, two whites of two lines among them", `d=1&${BOARD}&red=10801.10100.10200&black=10802.10101.11100`, ["10801", "10802", "10100", "10101", "10200", "11100"], [1, 3, 5], [2, 4, 6]],
];

test("the piece test in three to six filaments: each filament once, bodies first, every part in its side's slot for its role", async () => {
  for (const [what, store, order, red, black] of SPREAD) {
    const n = order.length, design = designOf(store, STUDIO, CAT);
    assert.deepEqual(testSlots(design.colours), { order, at: { red, black } }, what);
    const { bytes, name, slots } = await remake("coupon", store, mini("coupon"));
    assert.equal(name, "xiangqi-coupon-studio.3mf");
    assert.equal(slots, n, what);
    const { settings: d, objects } = await opened(bytes);
    // each slot its filament's color and Bambu line, none twice
    assert.deepEqual(d.filament_colour, order.map(hexOf), what);
    assert.deepEqual(d.filament_settings_id, order.map(c => CAT.line_info[BY_CODE.get(c).line].profile), what);
    assert.deepEqual(d.filament_ids, order.map(c => CAT.line_info[BY_CODE.get(c).line].id), what);
    assert.equal(new Set(order).size, n);
    for (const side of ["red", "black"]) for (const c of design.colours[side]) assert.ok(order.includes(c), `${what}: ${side}'s ${c} has a slot`);
    // the block as long as its filaments, every list of one a filament, and nothing else
    for (const [k, v] of Object.entries(block())) {
      if (!Array.isArray(v)) continue;
      const want = k === "flush_volumes_matrix" ? n * n : k === "flush_volumes_vector" ? 2 * n
        : k === "inherits_group" || k === "different_settings_to_system" ? n + 2 : v.length === 3 ? n : v.length;
      assert.equal(d[k].length, want, `${what}: ${k}`);
    }
    for (let i = 0; i < n; i++) assert.equal(d.flush_volumes_matrix[i * n + i], "0");
    assert.equal(d.different_settings_to_system[n + 1], "printer", "the printer last");
    // every part of every piece in its side's slot for its role; each object's own extruder its body's
    assert.deepEqual(objects.map(o => o.name), COUPON);
    for (const o of objects) {
      const at = o.name.startsWith("Red ") ? red : black;
      assert.equal(o.extruder, at[0], `${what}: ${o.name}`);
      assert.equal(o.parts.length, 5);
      for (const [part, slot] of o.parts) assert.equal(slot, at[ROLE[part] - 1], `${what}: ${o.name} ${part}`);
    }
    // every slot prints something
    const used = new Set(objects.flatMap(o => o.parts.map(([, s]) => s)));
    assert.deepEqual([...used].sort(), order.map((_, i) => i + 1), what);
  }
});

test("an inscription left off the piece test prints in the body of its own side", async () => {
  const [, store, , red, black] = SPREAD[3];
  const { objects } = await opened((await remake("coupon", store + "&off=side.saying", mini("coupon"))).bytes);
  for (const o of objects) {
    const at = o.name.startsWith("Red ") ? red : black, slot = Object.fromEntries(o.parts);
    assert.equal(slot["side text"], at[0], o.name);
    assert.equal(slot["underside saying"], at[0], o.name);
    assert.equal(slot["top disc"], at[1], o.name);
  }
});

test("the piece test's tops: its four pieces' forms in the set, each fetched once, and no others", async () => {
  for (const set of ["seal", "modern", "bronze"]) {
    const want = Object.entries(swaps(STUDIO.tops.sets, set)).filter(([id]) => PIECE_TEST.includes(id)).map(([, f]) => [f, STUDIO.tops.forms[f]]);
    const forms = [];
    await remake("coupon", INK + `&tops=${set}`, mini("coupon", forms)).catch(() => {});  // (the miniature has no meshes)
    assert.deepEqual(forms, want, set);
  }
  assert.equal(Object.keys(argsFor(designOf(INK + "&tops=modern", STUDIO, CAT), "coupon", STUDIO, CAT).tops).length, 4);
  assert.deepEqual(argsFor(designOf(INK + "&tops=modern", STUDIO, CAT), "hinge", STUDIO, CAT).tops, {}, "the hinge test has no tops");
});

test("the piece test's four pieces are the ones its still and its stand-in show", () => {
  const ids = names => names.map(n => n.split(" ").slice(0, 2).join("-").toLowerCase());
  assert.deepEqual(ids(COUPON), PIECE_TEST, "the file's objects (src/pieces.py), as tests/miniature-3mf.mjs copies them");
  const loops = read("docs/js/loops.js").match(/"pieces-coupon": \{[\s\S]*?standing\(root, dress, zUp, \[([\s\S]*?)\]\);/)[1];
  assert.deepEqual([...loops.matchAll(/\["(red|black)", "([A-Za-z]+)"/g)].map(m => `${m[1]}-${m[2].toLowerCase()}`), PIECE_TEST, "loops.js's stand-in");
  const still = read("render/objects.py").match(/shot == "pieces-coupon":[^\n]*\n\s*pieces_at\(\[([\s\S]*?)\]\)/)[1];
  assert.deepEqual([...still.matchAll(/\("(red|black)", "([a-z]+)"/g)].map(m => `${m[1]}-${m[2]}`), PIECE_TEST, "render/objects.py's still");
});

test("the hinge test is a piece of the board: the board's colors in its slots, its inscriptions as the board's", async () => {
  const design = designOf(INK, STUDIO, CAT), map = STUDIO.file_slots.board;
  const { bytes, name, slots } = await remake("hinge", INK + "&off=river.lineage&tops=seal", mini("hinge"));
  assert.equal(name, "xiangqi-hinge-coupon-studio.3mf");
  assert.equal(slots, 3);
  const { settings: d, objects } = await opened(bytes);
  for (const role of [1, 2, 3]) assert.equal(d.filament_colour[map[role] - 1], hexOf(design.colours.board[role - 1]), `the case, face, lines: ${role}`);
  assert.deepEqual(d.flush_volumes_matrix, block().flush_volumes_matrix, "three slots, as the board's file keeps them");
  const slot = Object.fromEntries(objects[0].parts);
  assert.deepEqual([slot["body A"], slot["field A"], slot["lines A"], slot.guide], [1, 2, 3, 2]);
  assert.deepEqual([slot["river A"], slot["river B"], slot.lineage], [2, 2, 1], "the river into the face, the lineage into the body");
});

// what each print's card lists, slot by slot, is what its file loads: the design's, or the set's own for the original
test("each card's filaments are its file's, slot by slot", async () => {
  for (const store of [INK, SPREAD[3][1]]) {
    const design = designOf(store, STUDIO, CAT);
    for (const which of Object.keys(FILES)) {
      const { settings } = which === "coupon" || which === "hinge" ? await opened((await remake(which, store, mini(which))).bytes) : await made(which, store);
      assert.deepEqual(slotsOf(which, design.colours, STUDIO, testSlots).map(hexOf), settings.filament_colour, `${which}, ${store}`);
    }
  }
  const own = STUDIO.themes[0];
  assert.deepEqual(slotsOf("coupon", own, STUDIO, testSlots), ["10801", "10201", "10101"], "the original's three: the bodies, the pale, the dark");
  assert.deepEqual(slotsOf("hinge", own, STUDIO, testSlots), own.board);
  assert.deepEqual(slotsOf("black", own, STUDIO, testSlots), [own.black[0], own.black[2], own.black[1]], "the black pieces' file numbers its slots by color");
});

// the pictures the cards show (each part of a still or a stand-in colored by design.js meshSlot(), the inscriptions
// left off in the color around them) and the files the Downloads give agree, part for part
const MESH = { "body": "body", "top disc": "disc", "side text": "text", "underside saying": "bottom", "top glyph": "glyph" };
test("each test's picture and its file agree, part for part", async () => {
  for (const store of [INK + "&off=side.river.lineage", SPREAD[2][1] + "&off=saying.guide"]) {
    const design = designOf(store, STUDIO, CAT);
    for (const which of ["coupon", "hinge"]) {
      const { settings, objects } = await opened((await remake(which, store, mini(which))).bytes);
      let n = 0;
      for (const o of objects) for (const [part, slot] of o.parts) {
        const mesh = which === "coupon" ? `${o.name.split(" ").slice(0, 2).join("-").toLowerCase()}-${MESH[part]}` : `board-${part.replace(" ", "-")}`;
        const seen = meshSlot(mesh, STUDIO, design.off);
        assert.ok(seen, `${mesh}: a part the pictures color`);
        assert.equal(settings.filament_colour[slot - 1], hexOf(design.colours[seen.group][seen.slot - 1]), `${which} ${o.name} ${part} (${mesh})`);
        n++;
      }
      assert.equal(n, which === "coupon" ? 20 : 10);
    }
  }
});

// the site's base files: the Pages workflow unzips every print remake.js remakes from the release's project-settings zip
test("the Pages workflow puts every print's base file in print/", () => {
  const line = read(".github/workflows/pages.yml").match(/unzip -o -j "\$RUNNER_TEMP\/p\.zip" ([^\n]*?) -d docs\/print/)[1];
  assert.deepEqual([...line.matchAll(/'([^']+)'/g)].map(m => m[1]).sort(), Object.values(FILES).map(f => f.file + ".3mf").sort());
});

// the piece test as released, where its file is here: remade whole, in the design's slots, its tops the set's
const REAL_COUPON = ["docs/print", "out/fallback"].map(d => `${d}/xiangqi-coupon.3mf`).find(p => existsSync(new URL("../" + p, import.meta.url)));
test("the released piece test, remade: four and six filaments, Modern's and Seal's tops", { skip: !REAL_COUPON }, async () => {
  const buf = readFileSync(new URL("../" + REAL_COUPON, import.meta.url)), was = await unzip(buf);
  const get = { data: async () => [STUDIO, CAT], base: async () => buf, form: async f => JSON.parse(read(`docs/models/tops/${f}.json`)) };
  const names = dec.decode(was.find(e => e.name === "Metadata/model_settings.config").data).match(/<object id="\d+">\s*<metadata key="name" value="[^"]*"/g)
    .map(m => m.match(/value="([^"]*)"/)[1]);
  assert.deepEqual(names, COUPON, "the miniature's pieces are the release's");
  for (const [store, set, n, swapped] of [[INK, "modern", 4, 8], [SPREAD[3][1], "seal", 6, 6]]) {
    const r = await remake("coupon", store + `&tops=${set}`, get), now = await opened(r.bytes);
    assert.equal(r.slots, n);
    assert.equal(r.swapped, swapped, `${set}: two meshes a piece whose top the set changes (Seal keeps black's general)`);
    assert.deepEqual(now.entries.map(e => e.name), was.map(e => e.name));
    const [, , order, red, black] = SPREAD.find(x => x[1] === store);
    assert.deepEqual(now.settings.filament_colour, order.map(hexOf));
    for (const [k, v] of Object.entries(JSON.parse(dec.decode(was.find(e => e.name === "Metadata/project_settings.config").data)))) {
      if (Array.isArray(v) && v.length === 3) assert.equal(now.settings[k].length, n, k);
    }
    for (const o of now.objects) for (const [part, slot] of o.parts) assert.equal(slot, (o.name.startsWith("Red ") ? red : black)[ROLE[part] - 1], `${o.name} ${part}`);
  }
});
