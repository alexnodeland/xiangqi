// docs/js/threemf.js, the studio's 3MF maker: `node --test tests/` (part of `just test`).
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { assign, FEATURES, flushVolume, leaveOut, recolour, rewrite3mf, ROLE, unzip, widen, zip } from "../docs/js/threemf.js";
import { block, couponSettings } from "./miniature-3mf.mjs";

const part = (name, slot) => `    <part id="1" subtype="normal_part">
      <metadata key="name" value="${name}"/>
      <metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/>
      <metadata key="extruder" value="${slot}"/>
    </part>`;

test("a feature left out prints in the slot around it; the rest keep theirs", () => {
  const xml = [part("body", 1), part("side text", 2), part("top disc", 2), part("underside saying", 2)].join("\n");
  const [out, moved] = leaveOut(xml, "pieces", { side: false, saying: true });
  assert.equal(moved, 1);
  assert.match(out, /value="side text"\/>\s*<metadata key="matrix"[^>]*>\s*<metadata key="extruder" value="1"/);
  assert.match(out, /value="top disc"\/>\s*<metadata key="matrix"[^>]*>\s*<metadata key="extruder" value="2"/);
  assert.match(out, /value="underside saying"\/>\s*<metadata key="matrix"[^>]*>\s*<metadata key="extruder" value="2"/);
});

test("the board's face text goes to the face, its inlays in the body go to the body", () => {
  const xml = ["river A", "palace B", "lineage", "guide", "lines A"].map(n => part(n, 3)).join("\n");
  const [out, moved] = leaveOut(xml, "board", { river: false, palace: false, lineage: false, guide: false });
  assert.equal(moved, 4);
  const slot = n => out.match(new RegExp(`value="${n}"/>[\\s\\S]*?key="extruder" value="(\\d)"`))[1];
  assert.deepEqual(["river A", "palace B", "lineage", "guide", "lines A"].map(slot), ["2", "2", "1", "1", "3"]);
  for (const [, [names, s]] of Object.entries(FEATURES.board)) assert.ok(names.length && [1, 2].includes(s));
});

test("colors: three slots, written as Bambu Studio writes them", () => {
  const out = JSON.parse(recolour(JSON.stringify({ filament_colour: ["#000000", "#000000", "#000000"], x: 1 }),
    { 1: "#847d48", 2: "#ffffff", 3: "#000000" }));
  assert.deepEqual(out.filament_colour, ["#847D48", "#FFFFFF", "#000000"]);
  assert.equal(out.x, 1);
  assert.throws(() => recolour(JSON.stringify({ filament_colour: ["#000000"] }), {}), /three filaments/);
});

test("zip round trip keeps names, order and bytes", async () => {
  const entries = [{ name: "a.txt", data: new TextEncoder().encode("hello ".repeat(500)) },
                   { name: "Metadata/項目.config", data: new Uint8Array([0, 1, 2, 255]) }];
  const back = await unzip(await zip(entries));
  assert.deepEqual(back.map(e => e.name), entries.map(e => e.name));
  back.forEach((e, i) => assert.deepEqual(e.data, entries[i].data));
});

// the released files themselves, where they've been built (`just fallbacks`)
const REAL = { pieces: "out/fallback/xiangqi-pieces-red.3mf", board: "out/fallback/xiangqi-board.3mf" };
for (const [group, path] of Object.entries(REAL)) {
  test(`the released ${group} file: everything left out, recolored, still a whole 3MF`, { skip: !existsSync(path) }, async () => {
    const all = Object.fromEntries(Object.keys(FEATURES[group]).map(f => [f, false]));
    const { bytes, moved } = await rewrite3mf(readFileSync(path), group, { 1: "#111111", 2: "#222222", 3: "#333333" }, all);
    const want = Object.values(FEATURES[group]).reduce((n, [names]) => n + names.length, 0) * (group === "pieces" ? 16 : 1);
    assert.equal(moved, want, "every left-out part found");
    const given = await unzip(readFileSync(path)), before = given.map(e => e.name), after = await unzip(bytes);
    assert.deepEqual(after.map(e => e.name), before);
    // its print pauses, byte for byte: a download without them seals its pockets empty (src/bambu3mf.py)
    const pauses = es => es.find(e => e.name === "Metadata/custom_gcode_per_layer.xml");
    assert.ok(pauses(given), `${path} carries its pauses`);
    assert.deepEqual(pauses(after).data, pauses(given).data);
    const ps = JSON.parse(new TextDecoder().decode(after.find(e => e.name === "Metadata/project_settings.config").data));
    assert.deepEqual(ps.filament_colour, ["#111111", "#222222", "#333333"]);
  });
}

// the studio's slots against the released files' own: a role in the wrong slot recolors the wrong parts
const STUDIO = JSON.parse(readFileSync("data/studio.json", "utf8"));
const ROLES = { pieces: { "body": 1, "top disc": 2, "side text": 2, "underside saying": 2, "top glyph": 3 } };
for (const [which, file] of [["red", "xiangqi-pieces-red"], ["black", "xiangqi-pieces-black"]]) {
  const path = `out/fallback/${file}.3mf`;
  test(`the ${which} pieces' parts sit in the file slots data/studio.json maps their roles to`, { skip: !existsSync(path) }, async () => {
    const xml = new TextDecoder().decode((await unzip(readFileSync(path))).find(e => e.name === "Metadata/model_settings.config").data);
    const map = STUDIO.file_slots[which];
    for (const block of xml.match(/<part [^>]*>[\s\S]*?<\/part>/g)) {
      const name = block.match(/key="name" value="([^"]*)"/)[1], slot = +block.match(/key="extruder" value="(\d+)"/)[1];
      assert.equal(slot, map[ROLES.pieces[name]], `${which} ${name}`);
    }
    // and the project block colors the top as the set is printed: red's white, black's black
    const ps = JSON.parse(new TextDecoder().decode((await unzip(readFileSync(path))).find(e => e.name === "Metadata/project_settings.config").data));
    assert.equal(ps.filament_colour[map[2] - 1], which === "red" ? "#FFFFFF" : "#000000", `${which} top's color`);
  });
}

test("a catalog color carries its line's filament; a custom color keeps the block's", () => {
  const block = JSON.stringify({ filament_colour: ["#000000", "#000000", "#000000"], filament_ids: ["GFA00", "GFL01", "GFA01"],
    filament_settings_id: ["Bambu PLA Basic @BBL X1C", "PolyTerra PLA @BBL X1C", "Bambu PLA Matte @BBL X1C"],
    filament_vendor: ["Bambu Lab", "Polymaker", "Bambu Lab"] });
  const silk = { id: "GFA06", profile: "Bambu PLA Silk+ @BBL X1C", vendor: "Bambu Lab" };
  const out = JSON.parse(recolour(block, { 1: "#111111", 2: "#222222", 3: "#333333" }, { 2: silk }));
  assert.deepEqual(out.filament_ids, ["GFA00", "GFA06", "GFA01"]);
  assert.deepEqual(out.filament_settings_id, ["Bambu PLA Basic @BBL X1C", "Bambu PLA Silk+ @BBL X1C", "Bambu PLA Matte @BBL X1C"]);
  assert.deepEqual(out.filament_vendor, ["Bambu Lab", "Bambu Lab", "Bambu Lab"]);
});

const CAT = JSON.parse(readFileSync("data/bambu-pla.json", "utf8"));
for (const file of ["xiangqi-board", "xiangqi-pieces-red", "xiangqi-pieces-black", "xiangqi-coupon", "xiangqi-hinge-coupon"]) {
  const path = `out/fallback/${file}.3mf`;
  test(`${file}: each slot names the Bambu line of its color`, { skip: !existsSync(path) }, async () => {
    const ps = JSON.parse(new TextDecoder().decode((await unzip(readFileSync(path))).find(e => e.name === "Metadata/project_settings.config").data));
    ps.filament_colour.forEach((hex, i) => {
      const lines = new Set(CAT.colours.filter(c => c.hex === hex).map(c => c.line));
      const line = Object.keys(CAT.line_info).find(l => CAT.line_info[l].profile === ps.filament_settings_id[i]);
      assert.ok(line && lines.has(line), `slot ${i + 1}: ${hex} is not a ${ps.filament_settings_id[i]} color`);
      assert.equal(ps.filament_ids[i], CAT.line_info[line].id);
    });
    assert.equal(ps.inherits_group.length, 5, "process, three filaments, printer");
  });
}

// --- the piece test: both sides' pieces in one file, a slot for each filament the design gives them ------------------

test("flushing volumes: Bambu Studio's own rule gives the original project's matrix from its six colors", () => {
  // Josh-3D's project (ref/unz, not in the repo): its six filaments' colors, and the matrix Bambu Studio wrote for them
  const colours = ["#84754E", "#E1DFD7FE", "#000000", "#E1DFD7FE", "#84620D", "#D3B7A7"];
  const want = [0, 430, 172, 430, 168, 348, 170, 0, 181, 167, 229, 167, 458, 620, 0, 620, 461, 583, 170, 167, 181, 0, 229, 167,
    235, 503, 168, 503, 0, 420, 167, 259, 193, 259, 196, 0];
  colours.forEach((a, i) => colours.forEach((b, j) => {
    if (i !== j) assert.equal(flushVolume(a, b), want[i * 6 + j], `${i + 1} -> ${j + 1}`);
  }));
  assert.equal(flushVolume("#FFFFFF", "#FFFFFF"), 167, "two slots of one color still flush the least");
  assert.equal(flushVolume("#000000", "#FFFFFF", 107, 500), 500, "never more than the most it flushes");
  assert.equal(flushVolume("#000000", "#FFFFFF", 90), flushVolume("#000000", "#FFFFFF") - 17, "the nozzle's volume, added");
});

test("a project block widened from three filaments to five: each new slot the settings of the release's slot it names", () => {
  const d = widen(block(), [1, 3, 2, 1, 3]);
  assert.deepEqual(d.nozzle_temperature, ["220", "222", "221", "220", "222"]);
  assert.deepEqual(d.filament_density, ["1.26", "1.32", "1.31", "1.26", "1.32"]);
  assert.equal(d.filament_colour.length, 5);
  assert.deepEqual(d.flush_volumes_vector, ["140", "141", "144", "145", "142", "143", "140", "141", "144", "145"], "two a filament");
  assert.deepEqual(d.inherits_group, ["0.20mm Standard @BBL X1C", "", "", "", "", "", ""], "the process, five filaments, the printer");
  assert.deepEqual(d.different_settings_to_system, ["process", "f1", "f3", "f2", "f1", "f3", "printer"], "the printer last, from the original's eight");
  // lists that aren't the filaments' keep their own lengths, even where five long
  assert.deepEqual(d.printable_area, block().printable_area);
  assert.deepEqual(d.machine_max_speed_x, ["500", "200"]);
  assert.deepEqual(d.upward_compatible_machine, block().upward_compatible_machine);
  assert.deepEqual(d.flush_volumes_matrix, block().flush_volumes_matrix, "the matrix is the colors' (recolour())");
});

test("colors in more slots than three: each slot its color and line, the flushing between them Bambu Studio's own", () => {
  const colours = { 1: "#1d7c6a", 2: "#FFFFFF", 3: "#000000", 4: "#C12E1F" };
  const silk = { id: "GFA06", profile: "Bambu PLA Silk+ @BBL X1C", vendor: "Bambu Lab" };
  const d = JSON.parse(recolour(JSON.stringify(block()), colours, { 1: silk }, [1, 2, 3, 3]));
  assert.deepEqual(d.filament_colour, ["#1D7C6A", "#FFFFFF", "#000000", "#C12E1F"]);
  assert.deepEqual(d.filament_settings_id, ["Bambu PLA Silk+ @BBL X1C", "Bambu PLA Basic @BBL X1C", "Bambu PLA Basic @BBL X1C", "Bambu PLA Basic @BBL X1C"],
    "a slot with no line given keeps the release slot's filament");
  assert.equal(d.flush_volumes_matrix.length, 16);
  for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
    assert.equal(+d.flush_volumes_matrix[a * 4 + b], a === b ? 0 : flushVolume(d.filament_colour[a], d.filament_colour[b], 107), `${a + 1} -> ${b + 1}`);
  }
  for (const [k, v] of Object.entries(block())) {
    if (Array.isArray(v) && v.length === 3) assert.equal(d[k].length, 4, k);
  }
  // three slots and no `from`: the release's block, its matrix as it was (the armies', the board's and the hinge test's)
  assert.deepEqual(JSON.parse(recolour(JSON.stringify(block()), { 1: "#111111", 2: "#222222", 3: "#333333" })).flush_volumes_matrix, block().flush_volumes_matrix);
});

test("the piece test's parts by side and role: each in its side's slot, an inscription left out in its side's body", () => {
  const at = { red: [1, 2, 4], black: [1, 3, 2] };  // Ink and jade (design.js testSlots())
  const [xml, moved, from] = assign(couponSettings(), at, { side: false });
  assert.equal(moved, 4, "four pieces' side text");
  assert.deepEqual(from, [1, 2, 3, 3], "slot 4 (red's glyph) takes the release's slot 3, where red's glyph printed");
  for (const obj of xml.match(/<object id="\d+">[\s\S]*?<\/object>/g)) {
    const side = obj.match(/value="(Red|Black) /)[1].toLowerCase();
    assert.match(obj, new RegExp(`^<object id="\\d+">\\s*<metadata key="name" value="[^"]*"/>\\s*<metadata key="extruder" value="${at[side][0]}"/>`));
    for (const p of obj.matchAll(/key="name" value="([^"]*)"\/>\s*<metadata key="matrix"[^>]*>\s*<metadata key="extruder" value="(\d+)"/g)) {
      const want = p[1] === "side text" ? at[side][0] : at[side][ROLE[p[1]] - 1];
      assert.equal(+p[2], want, `${side} ${p[1]}`);
    }
  }
  // six filaments: every slot its own
  const six = assign(couponSettings(), { red: [1, 3, 5], black: [2, 4, 6] }, {});
  assert.deepEqual(six[2], [1, 1, 2, 3, 3, 2]);
  assert.throws(() => assign(couponSettings(), { red: [1, 2, 5], black: [1, 3, 2] }, {}), /a slot the piece test doesn't print in/);
  assert.throws(() => assign(couponSettings().replace("Red Horse", "Blue Horse"), at, {}), /a piece of no side/);
  assert.throws(() => assign(couponSettings().replace('"top glyph"', '"top gem"'), at, {}), /a part the piece test doesn't have/);
});

// the two tests as released, where they've been built (`just fallbacks`): the piece test's parts sit where each side's
// own file puts them (data/studio.json file_slots), the hinge test's where the board's same-named parts are
const COUPON = "out/fallback/xiangqi-coupon.3mf", HINGE = "out/fallback/xiangqi-hinge-coupon.3mf", BOARD = "out/fallback/xiangqi-board.3mf";
const settingsOf = async path => new TextDecoder().decode((await unzip(readFileSync(path))).find(e => e.name === "Metadata/model_settings.config").data);
test("the released piece test: each side's parts in the slots its own file gives them", { skip: !existsSync(COUPON) }, async () => {
  const xml = await settingsOf(COUPON);
  let n = 0;
  for (const obj of xml.match(/<object id="\d+">[\s\S]*?<\/object>/g)) {
    const side = obj.match(/value="(Red|Black) /)[1].toLowerCase(), map = STUDIO.file_slots[side];
    for (const block of obj.match(/<part [^>]*>[\s\S]*?<\/part>/g)) {
      const name = block.match(/key="name" value="([^"]*)"/)[1], slot = +block.match(/key="extruder" value="(\d+)"/)[1];
      assert.equal(slot, map[ROLE[name]], `${side} ${name}`);
      n++;
    }
  }
  assert.equal(n, 20, "four pieces, five parts each");
});
test("the released hinge test: every part in the slot of the board's part of that name", { skip: !existsSync(HINGE) || !existsSync(BOARD) }, async () => {
  const slots = xml => new Map([...xml.matchAll(/<part [^>]*>\s*<metadata key="name" value="([^"]*)"\/>[\s\S]*?key="extruder" value="(\d+)"/g)].map(m => [m[1], +m[2]]));
  const hinge = slots(await settingsOf(HINGE)), board = slots(await settingsOf(BOARD));
  assert.equal(hinge.size, 10);
  for (const [name, slot] of hinge) assert.equal(slot, board.get(name), name);
});
// every list the piece test widens is a filament's: none of Bambu Studio's X2D machine or process settings (out/x2d,
// `just presets`)
test("the release's block: every list three long is a filament's", { skip: !existsSync(COUPON) || !existsSync("out/x2d/machine-0.2.json") }, async () => {
  const d = JSON.parse(new TextDecoder().decode((await unzip(readFileSync(COUPON))).find(e => e.name === "Metadata/project_settings.config").data));
  const other = { ...JSON.parse(readFileSync("out/x2d/machine-0.2.json", "utf8")), ...JSON.parse(readFileSync("out/x2d/process-0.2.json", "utf8")) };
  const three = Object.keys(d).filter(k => Array.isArray(d[k]) && d[k].length === 3);
  assert.ok(three.length > 60);
  assert.deepEqual(three.filter(k => k in other), []);
  assert.equal(d.flush_volumes_matrix.length, 9);
  assert.equal(d.flush_volumes_vector.length, 6);
});
