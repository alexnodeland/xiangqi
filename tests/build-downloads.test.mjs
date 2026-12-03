// Build's downloads in the reader's design (docs/js/build.js, docs/js/remake.js; Alex, 2026-12-03: the studio's "Print
// your design" was "a reconstruction of information that all exists in the build tab", so the downloads live on Build).
// A design kept in the browser that makes files of its own gives the pieces' and the board's Download that design,
// remade in the page; the original otherwise, or when the reader chooses it with the site's own "Show the original".
// The studio keeps no download. `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { ownFiles } from "../docs/js/design.js";
import { gives, REMADE } from "../docs/js/build.js";
import { argsFor, designOf, FILES, remake } from "../docs/js/remake.js";
import { unzip, zip } from "../docs/js/threemf.js";
import { swaps } from "../docs/js/tops.js";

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
  assert.deepEqual(Object.keys(REMADE).sort(), ["xiangqi-board.3mf", "xiangqi-pieces-black.3mf", "xiangqi-pieces-red.3mf"]);
  for (const f of files) {
    const remade = f in REMADE;
    assert.equal(gives(f, true, false), remade ? "design" : "original", `${f}, a design, not the original`);
    assert.equal(gives(f, true, true), "original", `${f}, the original chosen`);
    assert.equal(gives(f, false, false), "original", `${f}, no design`);
  }
  // REMADE names each print by the studio's group, and remake.js names the same file for it
  for (const [f, g] of Object.entries(REMADE)) assert.equal(FILES[g].file + ".3mf", f);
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
    assert.equal(file, FILES[which].file); return base(kind);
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
for (const which of ["board", "red", "black"]) {
  const file = FILES[which].file, path = ["docs/print", "out/fallback"].map(d => `${d}/${file}.3mf`).find(p => existsSync(new URL("../" + p, import.meta.url)));
  test(`${file}: remade from the release's own file in a design, whole and in its colors`, { skip: !path }, async () => {
    const buf = readFileSync(new URL("../" + path, import.meta.url));
    const forms = (f, v) => JSON.parse(read(`docs/models/tops/${f}.json`));
    const { bytes } = await remake(which, INK + "&tops=seal", { data: async () => [STUDIO, CAT], base: async () => buf, form: async f => forms(f) });
    const was = await unzip(buf), now = await unzip(bytes);
    assert.deepEqual(now.map(e => e.name), was.map(e => e.name), "every part of the file, in its order");
    const ps = JSON.parse(dec.decode(now.find(e => e.name === "Metadata/project_settings.config").data));
    assert.notDeepEqual(ps.filament_colour, JSON.parse(dec.decode(was.find(e => e.name === "Metadata/project_settings.config").data)).filament_colour);
    if (which !== "board") {  // the seal tops, swapped into the pieces' meshes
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
