// The release's print files in miniature, for the tests that remake them where the real ones aren't (CI builds none):
// each file's parts by name and slot as src/pieces.py and src/board.py write them, and a project block as
// src/fallbacks.py writes it, three filaments long. Not a test itself: tests/threemf.test.mjs and
// tests/build-downloads.test.mjs import it.
import { zip } from "../docs/js/threemf.js";

const enc = new TextEncoder();

/** A project block as the release's: lists one a filament (three), the flushing matrix (3 x 3) and vector (two a
 * filament), inherits_group (the process, each filament, the printer) and different_settings_to_system (still the
 * original project's eight: its six filaments), and lists that aren't the filaments' (a bed's four corners, a machine's
 * two modes, five printers), which a widened block must keep as they are. */
export const block = () => ({
  filament_colour: ["#847D48", "#FFFFFF", "#000000"], filament_ids: ["GFA00", "GFA00", "GFA00"],
  filament_settings_id: ["Bambu PLA Basic @BBL X1C", "Bambu PLA Basic @BBL X1C", "Bambu PLA Basic @BBL X1C"],
  filament_vendor: ["Bambu Lab", "Bambu Lab", "Bambu Lab"], filament_type: ["PLA", "PLA", "PLA"],
  nozzle_temperature: ["220", "221", "222"], filament_density: ["1.26", "1.31", "1.32"],
  flush_volumes_matrix: ["0", "430", "172", "170", "0", "181", "458", "620", "0"],
  flush_volumes_vector: ["140", "141", "142", "143", "144", "145"],
  inherits_group: ["0.20mm Standard @BBL X1C", "", "", "", ""],
  different_settings_to_system: ["process", "f1", "f2", "f3", "f4", "f5", "f6", "printer"],
  printable_area: ["0x0", "256x0", "256x256", "0x256"], machine_max_speed_x: ["500", "200"],
  upward_compatible_machine: ["P1P", "X1", "X1C", "X1E", "A1"], nozzle_volume: "107", single_extruder_multi_material: "1",
});

const part = (id, name, slot) => `    <part id="${id}" subtype="normal_part">
      <metadata key="name" value="${name}"/>
      <metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/>
      <metadata key="extruder" value="${slot}"/>
    </part>`;
const object = (id, name, extruder, parts) => `  <object id="${id}">
    <metadata key="name" value="${name}"/>
    <metadata key="extruder" value="${extruder}"/>
${parts.map(([n, s], i) => part(id * 10 + i, n, s)).join("\n")}
  </object>`;

// a piece's five parts in the release's slots: red's top and its text in 2 (off-white), its glyph in 3; black's the
// other way round
const PIECE = { red: [["body", 1], ["side text", 2], ["top disc", 2], ["top glyph", 3], ["underside saying", 2]],
  black: [["body", 1], ["side text", 3], ["top disc", 3], ["top glyph", 2], ["underside saying", 3]] };
/** The piece test's four pieces, by their objects' names in the release (src/pieces.py), in its order. */
export const COUPON = ["Black General 将 將 jiàng zoeng3", "Red Horse 马 傌 mǎ maa5", "Red Chariot 车 俥 jū geoi1",
  "Black Soldier 卒 卒 zú zeot1"];
/** The hinge test's ten parts in the release's slots (src/board.py: the board's own names). */
export const HINGE = [["lineage", 2], ["body A", 1], ["field A", 2], ["lines A", 3], ["river A", 3], ["guide", 2],
  ["body B", 1], ["field B", 2], ["lines B", 3], ["river B", 3]];

const file = async (objects, settings = block()) => zip([
  { name: "3D/3dmodel.model", data: enc.encode("<model/>") },
  { name: "Metadata/model_settings.config", data: enc.encode(`<?xml version="1.0" encoding="UTF-8"?>\n<config>\n${objects.join("\n")}\n</config>`) },
  { name: "Metadata/project_settings.config", data: enc.encode(JSON.stringify(settings, null, 4)) }]);

/** The piece test in miniature: four pieces, two a side, each object's own extruder 1, as the release has them. */
export const coupon = () => file(COUPON.map((n, i) => object(i + 1, n, 1, PIECE[n.split(" ")[0].toLowerCase()])));
/** The hinge test in miniature: one object of the board's parts. */
export const hinge = () => file([object(1, "hinge-coupon", 2, HINGE)]);
/** model_settings.config of the piece test, alone (threemf.js assign()). */
export const couponSettings = () => COUPON.map((n, i) => object(i + 1, n, 1, PIECE[n.split(" ")[0].toLowerCase()])).join("\n");
