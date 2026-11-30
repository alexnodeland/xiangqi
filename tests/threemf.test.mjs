// docs/js/threemf.js, the studio's 3MF maker: `node --test tests/` (part of `just test`).
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { FEATURES, leaveOut, recolour, rewrite3mf, unzip, zip } from "../docs/js/threemf.js";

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

test("colours: three slots, written as Bambu Studio writes them", () => {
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
  test(`the released ${group} file: everything left out, recoloured, still a whole 3MF`, { skip: !existsSync(path) }, async () => {
    const all = Object.fromEntries(Object.keys(FEATURES[group]).map(f => [f, false]));
    const { bytes, moved } = await rewrite3mf(readFileSync(path), group, { 1: "#111111", 2: "#222222", 3: "#333333" }, all);
    const want = Object.values(FEATURES[group]).reduce((n, [names]) => n + names.length, 0) * (group === "pieces" ? 16 : 1);
    assert.equal(moved, want, "every left-out part found");
    const before = (await unzip(readFileSync(path))).map(e => e.name), after = await unzip(bytes);
    assert.deepEqual(after.map(e => e.name), before);
    const ps = JSON.parse(new TextDecoder().decode(after.find(e => e.name === "Metadata/project_settings.config").data));
    assert.deepEqual(ps.filament_colour, ["#111111", "#222222", "#333333"]);
  });
}

// the studio's slots against the released files' own: a role in the wrong slot recolours the wrong parts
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
    // and the project block colours the top as the set is printed: red's white, black's black
    const ps = JSON.parse(new TextDecoder().decode((await unzip(readFileSync(path))).find(e => e.name === "Metadata/project_settings.config").data));
    assert.equal(ps.filament_colour[map[2] - 1], which === "red" ? "#FFFFFF" : "#000000", `${which} top's colour`);
  });
}

test("a catalogue colour carries its line's filament; a custom colour keeps the block's", () => {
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
  test(`${file}: each slot names the Bambu line of its colour`, { skip: !existsSync(path) }, async () => {
    const ps = JSON.parse(new TextDecoder().decode((await unzip(readFileSync(path))).find(e => e.name === "Metadata/project_settings.config").data));
    ps.filament_colour.forEach((hex, i) => {
      const lines = new Set(CAT.colours.filter(c => c.hex === hex).map(c => c.line));
      const line = Object.keys(CAT.line_info).find(l => CAT.line_info[l].profile === ps.filament_settings_id[i]);
      assert.ok(line && lines.has(line), `slot ${i + 1}: ${hex} is not a ${ps.filament_settings_id[i]} colour`);
      assert.equal(ps.filament_ids[i], CAT.line_info[line].id);
    });
    assert.equal(ps.inherits_group.length, 5, "process, three filaments, printer");
  });
}
