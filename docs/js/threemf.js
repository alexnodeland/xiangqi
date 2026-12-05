// A 3MF made to a studio design: the released print file with features left out and the colors chosen.
//
// Every inscription on the set is a flush inlay, a part of its own printed in one of the file's three filament
// slots. Leaving a feature out means printing its part in the color around it, so the geometry never changes:
// only each part's slot in Metadata/model_settings.config, and the slots' colors in project_settings.config.
// Checked by slicing: with the pieces' side script and saying left out, the coupon slices with 9 color changes
// instead of 69, and slot 2 keeps only the top discs (tests/threemf.test.mjs, `just studio-proof`).
//
// The piece test holds both sides' pieces, whose six parts' filaments (each side's body, top and glyph) a design may
// make six: its file is made in as many slots as the design has filaments (assign(), widen()), every list of the
// project block that runs one a filament made that long, and the flushing volumes between them Bambu Studio's own.
//
// A set of tops other than the released one (js/tops.js) changes geometry, but only the tops': each piece's "top disc"
// and "top glyph" meshes are swapped for the set's, made for print as the released ones were, and nothing else in the
// file moves (retop()). So does a script on the board's face other than the released Mixed (js/facescript.js): each
// half's river, palace and talk, and the field whose pockets they fill, swapped for the script's, in the same slots
// (rescript()); the lines, the file numbers and every other byte stay the release's.
//
// No dependencies beyond js/tops.js and js/facescript.js: a small zip reader and writer on the platform's deflate
// streams, so the same module runs in the browser and in Node.
import { meshXML, topMeshes } from "./tops.js?v=3d71b2372b";
import { partMesh } from "./facescript.js?v=94f46a9a20";

// feature -> [part names in the file, the slot it prints in when left out]
export const FEATURES = {
  pieces: {
    side: [["side text"], 1],            // the rim's two scripts -> the body
    saying: [["underside saying"], 1],   // the underside's saying -> the body
  },
  board: {
    lineage: [["lineage"], 1],           // the tray inscriptions -> the body they're inlaid in
    guide: [["guide"], 1],               // the move guide on the lid's floor -> the body
    river: [["river A", "river B"], 2],  // the face's text -> the face (the field) around it
    palace: [["palace A", "palace B"], 2],
    talk: [["talk A", "talk B"], 2],
    numbers: [["numbers A", "numbers B"], 2],
  },
};

const enc = new TextEncoder(), dec = new TextDecoder();

// --- the two edits -------------------------------------------------------------------------------------------

/** model_settings.config: every part of a left-out feature prints in its surrounding slot. Returns [xml, moved]. */
export function leaveOut(xml, group, features) {
  const off = new Map();
  for (const [f, [names, slot]] of Object.entries(FEATURES[group])) {
    if (features[f] === false) for (const n of names) off.set(n, slot);
  }
  let moved = 0;
  const out = xml.replace(/<part [^>]*>[\s\S]*?<\/part>/g, block => {
    const name = (block.match(/<metadata key="name" value="([^"]*)"\/>/) || [])[1];
    if (!off.has(name)) return block;
    moved++;
    return block.replace(/(<metadata key="extruder" value=")\d+("\/>)/, `$1${off.get(name)}$2`);
  });
  return [out, moved];
}

/** project_settings.config: the slots' colors, as Bambu Studio shows and matches them to the AMS, and, for a slot
 * given one, its filament ({id, profile, vendor} of a Bambu line, data/bambu-pla.json line_info), so Bambu Studio uses
 * that line's profile. A slot without one keeps the filament the block names. The release's block has three; `from`
 * (the piece test's, assign()) makes it as many, each new slot taking the settings of the release's slot it names
 * (widen()), and the flushing volumes between them are worked out from their colors. */
export function recolour(json, colours, filaments = {}, from = null) {
  const d = JSON.parse(json);
  if (!Array.isArray(d.filament_colour) || d.filament_colour.length !== 3) {
    throw new Error("expected a project with three filaments");
  }
  if (from) widen(d, from);
  const slots = d.filament_colour.map((_, i) => i + 1);
  d.filament_colour = slots.map(s => String(colours[s]).toUpperCase());
  for (const s of slots) {
    const f = filaments[s];
    if (!f) continue;
    d.filament_ids[s - 1] = f.id;
    d.filament_settings_id[s - 1] = f.profile;
    if (Array.isArray(d.filament_vendor)) d.filament_vendor[s - 1] = f.vendor;
  }
  if (from) {
    const min = Math.round(parseFloat([].concat(d.nozzle_volume ?? 107)[0])) || 107;
    d.flush_volumes_matrix = slots.flatMap(a => slots.map(b =>
      String(a === b ? 0 : flushVolume(d.filament_colour[a - 1], d.filament_colour[b - 1], min))));
  }
  return JSON.stringify(d, null, 4);
}

// --- the piece test: both sides' pieces in one file, in as many slots as the design's filaments ---------------------

// each part of a piece by its role (data/studio.json slots.piece): 1 the body, 2 the top and the text in its color, 3
// the glyph
export const ROLE = { "body": 1, "top disc": 2, "side text": 2, "underside saying": 2, "top glyph": 3 };

/**
 * model_settings.config of a file with both sides' pieces (the piece test): every part in its side's slot for its role
 * (`at`: {red: [the body's slot, the top's, the glyph's], black}, design.js testSlots()), an inscription left out in
 * its side's body slot (as a side's own file prints it), and each object's own extruder its body's. A piece's side is
 * the first word of its object's name ("Red Horse 马 …"). Returns [xml, moved, from]: how many parts were left out, and
 * for each new slot the release's slot that held its first role (by the order testSlots() fills them), whose filament
 * settings it takes (widen()). Throws on a part or a piece it can't place, or a slot no part prints in.
 */
export function assign(xml, at, features) {
  const inlays = new Map(Object.entries(FEATURES.pieces).flatMap(([f, [names]]) => names.map(n => [n, f])));
  const base = { red: [], black: [] };
  let moved = 0;
  const out = xml.replace(/<object id="\d+">[\s\S]*?<\/object>/g, obj => {
    const side = ((obj.match(/<metadata key="name" value="([A-Za-z]+)/) || [])[1] || "").toLowerCase();
    if (!at[side]) throw new Error(`a piece of no side: ${obj.slice(0, 80)}`);
    return obj.replace(/(<object id="\d+">\s*<metadata key="name" value="[^"]*"\/>\s*<metadata key="extruder" value=")\d+/, `$1${at[side][0]}`)
      .replace(/<part [^>]*>[\s\S]*?<\/part>/g, block => {
        const name = (block.match(/<metadata key="name" value="([^"]*)"\/>/) || [])[1], role = ROLE[name];
        const was = block.match(/<metadata key="extruder" value="(\d+)"\/>/);
        if (!role || !was) throw new Error(`a part the piece test doesn't have: ${side} ${name}`);
        const left = inlays.has(name) && features[inlays.get(name)] === false;
        if (!inlays.has(name)) base[side][role - 1] = +was[1];  // where the release prints this side's role
        if (left) moved++;
        return block.replace(was[0], `<metadata key="extruder" value="${at[side][left ? 0 : role - 1]}"/>`);
      });
  });
  const n = Math.max(...at.red, ...at.black), from = [];
  for (const role of [0, 1, 2]) for (const side of ["red", "black"]) from[at[side][role] - 1] ??= base[side][role];
  if (from.length !== n || [...from].some(s => !(s >= 1 && s <= 3))) throw new Error("a slot the piece test doesn't print in");
  return [out, moved, from];
}

/**
 * The release's three-filament project block made as many filaments as `from` is long, in place: every list that
 * runs one value a filament (as long as the release's filaments: src/fallbacks.py trimmed it so) takes, for each new
 * slot, the value of the release's slot `from` names; the flushing vector two a filament; and inherits_group and
 * different_settings_to_system, the process first, then each filament, then the printer last. The flushing matrix is
 * the colors' (recolour()).
 */
export function widen(d, from) {
  const n = d.filament_colour.length;
  for (const [k, v] of Object.entries(d)) {
    if (!Array.isArray(v) || k === "flush_volumes_matrix") continue;
    if (k === "inherits_group" || k === "different_settings_to_system") d[k] = [v[0], ...from.map(s => v[s] ?? ""), v[v.length - 1]];
    else if (k === "flush_volumes_vector" && v.length === 2 * n) d[k] = from.flatMap(s => [v[2 * s - 2], v[2 * s - 1]]);
    else if (v.length === n) d[k] = from.map(s => v[s - 1]);
  }
  return d;
}

/**
 * How much Bambu Studio flushes going from one filament's color to another's, in cubic millimeters: its own rule
 * (src/slic3r/Utils/FlushVolCalculator.cpp, calc_flush_vol(): the hue and saturation apart, and how much lighter the
 * new color is, weighed together, at least 60, plus the nozzle's volume, at most 800), which gives the original
 * project's six-filament matrix exactly from its six colors (tests/threemf.test.mjs).
 */
export function flushVolume(src, dst, min = 107, max = 800) {
  const rgb = h => { h = h.replace("#", ""); const a = h.length === 8 ? parseInt(h.slice(6), 16) : 255;
    return a === 0 ? [1, 1, 1] : [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255); };
  const hsv = ([r, g, b]) => {
    const hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo;
    const h = Math.abs(d) < 0.001 ? 0 : hi === r ? 60 * (((g - b) / d) % 6) : hi === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
    return [h, Math.abs(hi) < 0.001 ? 0 : d / hi, hi];
  };
  const lum = ([r, g, b]) => r * 0.3 + g * 0.59 + b * 0.11, rad = x => x / 180 * Math.PI;
  const s = rgb(src), t = rgb(dst), [h1, s1, v1] = hsv(s), [h2, s2, v2] = hsv(t);
  let hs = Math.min(1.2, Math.hypot(Math.cos(rad(h1)) * s1 * v1 - Math.cos(rad(h2)) * s2 * v2,
    Math.sin(rad(h1)) * s1 * v1 - Math.sin(rad(h2)) * s2 * v2));
  const from = lum(s), to = lum(t);
  let light;
  if (to >= from) light = Math.pow(to - from, 0.7) * 560;
  else { light = (from - to) * 80; hs = Math.min(0.67 * v2 + 0.33 * v1, hs); }
  const a = 230 * hs, vol = Math.sqrt(a * a + light * light - 2 * a * light * Math.cos(rad(120)));
  return Math.min(Math.trunc(Math.max(vol, 60) + min), max);
}

// --- zip ------------------------------------------------------------------------------------------------------

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
async function stream(bytes, transform) {
  const s = new Blob([bytes]).stream().pipeThrough(transform);
  return new Uint8Array(await new Response(s).arrayBuffer());
}
const inflate = b => stream(b, new DecompressionStream("deflate-raw"));
const deflate = b => stream(b, new CompressionStream("deflate-raw"));

/** [{name, data}] in the archive's order. */
export async function unzip(buf) {
  const b = new Uint8Array(buf), v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let e = b.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;  // end of central directory
  if (e < 0) throw new Error("not a zip");
  const count = v.getUint16(e + 10, true);
  let p = v.getUint32(e + 16, true);
  const out = [];
  for (let i = 0; i < count; i++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error("bad central directory");
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true);
    const nlen = v.getUint16(p + 28, true), xlen = v.getUint16(p + 30, true), clen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true), name = dec.decode(b.subarray(p + 46, p + 46 + nlen));
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const raw = b.subarray(start, start + size);
    out.push({ name, data: method === 0 ? raw.slice() : await inflate(raw) });
    p += 46 + nlen + xlen + clen;
  }
  return out;
}

/** A zip of [{name, data}], deflated. */
export async function zip(entries) {
  const parts = [], central = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const n = enc.encode(name), z = await deflate(data), crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true);  // UTF-8 names
    h.setUint16(8, 8, true); h.setUint32(14, crc, true); h.setUint32(18, z.length, true);
    h.setUint32(22, data.length, true); h.setUint16(26, n.length, true);
    parts.push(new Uint8Array(h.buffer), n, z);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true); c.setUint16(10, 8, true); c.setUint32(16, crc, true);
    c.setUint32(20, z.length, true); c.setUint32(24, data.length, true); c.setUint16(28, n.length, true);
    c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), n);
    offset += 30 + n.length + z.length;
  }
  const size = central.reduce((s, a) => s + a.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
  end.setUint32(12, size, true); end.setUint32(16, offset, true);
  return new Uint8Array(await new Blob([...parts, ...central, new Uint8Array(end.buffer)]).arrayBuffer());
}

// --- the tops -----------------------------------------------------------------------------------------------------

// how the file's title names its tops (src/pieces.py writes "Xiangqi pieces: ancient tops, …")
const TOPS_TITLE = { bronze: "bronze and seal tops", seal: "seal-script tops", modern: "regular-script tops" };
const PARTS = { "top disc": "disc", "top glyph": "glyph" };
const ascii = s => enc.encode(s);
function find(hay, needle, from = 0) {  // a byte string's first place in a file, from `from`; -1 if it isn't there
  for (let i = hay.indexOf(needle[0], from); i !== -1 && i <= hay.length - needle.length; i = hay.indexOf(needle[0], i + 1)) {
    let k = 1;
    while (k < needle.length && hay[i + k] === needle[k]) k++;
    if (k === needle.length) return i;
  }
  return -1;
}

/**
 * The pieces' file's tops made a set's: `forms` is {top id (red-general, black-canon, …): a form as js/tops.js reads it},
 * and every piece whose top it names gets that form's disc and glyph in place of its own, in the piece's own frame;
 * a piece it doesn't name keeps its top. Each piece's object is found by its name in Metadata/model_settings.config
 * ("Red General 帥 …"), its two parts by theirs, their meshes through 3D/3dmodel.model's components. Returns how many
 * meshes were swapped.
 */
export function retop(entries, forms, set) {
  const byName = new Map(entries.map(e => [e.name, e]));
  const settings = dec.decode(byName.get("Metadata/model_settings.config").data);
  const model = byName.get("3D/3dmodel.model");
  let main = dec.decode(model.data);
  const where = new Map();  // part id -> its object file, from the build's components
  for (const m of main.matchAll(/<component p:path="\/([^"]+)" objectid="(\d+)"/g)) where.set(m[2], m[1]);
  const edits = new Map();  // object file -> [[object id, mesh xml]]
  const made = new Map();
  for (const m of settings.matchAll(/<object id="\d+">\s*<metadata key="name" value="([^"]*)"\/>([\s\S]*?)<\/object>/g)) {
    const [side, kind] = m[1].split(" ").map(w => w.toLowerCase()), id = `${side}-${kind}`, form = forms[id];
    if (!form) continue;
    if (!made.has(form)) made.set(form, topMeshes(form));
    for (const p of m[2].matchAll(/<part id="(\d+)"[^>]*>\s*<metadata key="name" value="([^"]*)"\/>/g)) {
      const part = PARTS[p[2]];
      if (!part) continue;
      const file = where.get(p[1]);
      if (!file) throw new Error(`no mesh for part ${p[1]} of ${m[1]}`);
      if (!edits.has(file)) edits.set(file, []);
      edits.get(file).push([p[1], meshXML(made.get(form)[part])]);
    }
  }
  const swapped = swapMeshes(byName, edits);
  if (swapped && TOPS_TITLE[set]) {
    main = main.replace(/(<metadata name="Title">[^<]*?)ancient tops/, `$1${TOPS_TITLE[set]}`);
    model.data = enc.encode(main);
  }
  return swapped;
}

/** Each object's mesh in the edits ({object file: [[object id, mesh xml]]}) swapped in place, every other byte kept.
 * Returns how many meshes were swapped. */
function swapMeshes(byName, edits) {
  let swapped = 0;
  for (const [file, list] of edits) {
    const e = byName.get(file), b = e.data, cuts = [];
    for (const [oid, xml] of list) {
      const at = find(b, ascii(`<object id="${oid}" `));
      const from = at < 0 ? -1 : find(b, ascii("<mesh>"), at), to = from < 0 ? -1 : find(b, ascii("</mesh>"), from);
      if (to < 0) throw new Error(`no mesh for object ${oid} in ${file}`);
      cuts.push([from, to + "</mesh>".length, ascii(xml)]);
    }
    cuts.sort((x, y) => x[0] - y[0]);
    const parts = [];
    let pos = 0;
    for (const [from, to, xml] of cuts) { parts.push(b.subarray(pos, from), xml); pos = to; }
    parts.push(b.subarray(pos));
    const out = new Uint8Array(parts.reduce((n, a) => n + a.length, 0));
    let o = 0;
    for (const a of parts) { out.set(a, o); o += a.length; }
    e.data = out;
    swapped += cuts.length;
  }
  return swapped;
}

// --- the board's script -------------------------------------------------------------------------------------------

// how the file's title names the board's script (src/board.py writes "Folding xiangqi board (open, face down)")
const SCRIPT_TITLE = { hans: "Simplified Mandarin", hant: "Traditional Mandarin", yue: "Traditional Cantonese" };
/**
 * The board's file (or the hinge test's) with its face in a script: `file` is that script's models/script/<script>-
 * <board|hinge>.json (js/facescript.js), and every part it names ("field A", "river A", …) gets the script's closed
 * mesh in place of its own, in the board's frame; every other part keeps its mesh, every part its slot. Each part is
 * found by its name in Metadata/model_settings.config, its mesh through 3D/3dmodel.model's components. Throws on a part
 * the file doesn't have. Returns how many meshes were swapped.
 */
export function rescript(entries, file) {
  const byName = new Map(entries.map(e => [e.name, e]));
  const settings = dec.decode(byName.get("Metadata/model_settings.config").data);
  const model = byName.get("3D/3dmodel.model");
  let main = dec.decode(model.data);
  const where = new Map();
  for (const m of main.matchAll(/<component p:path="\/([^"]+)" objectid="(\d+)"/g)) where.set(m[2], m[1]);
  const ids = new Map();
  for (const p of settings.matchAll(/<part id="(\d+)"[^>]*>\s*<metadata key="name" value="([^"]*)"\/>/g)) ids.set(p[2], p[1]);
  const edits = new Map();
  for (const name of Object.keys(file.parts)) {
    const id = ids.get(name), f = id && where.get(id);
    if (!f) throw new Error(`no part ${name} in this file`);
    if (!edits.has(f)) edits.set(f, []);
    edits.get(f).push([id, meshXML(partMesh(file, name))]);
  }
  const swapped = swapMeshes(byName, edits);
  if (swapped && SCRIPT_TITLE[file.script]) {
    main = main.replace(/(<metadata name="Title">[^<]*?)(<\/metadata>)/, `$1, ${SCRIPT_TITLE[file.script]}$2`);
    model.data = enc.encode(main);
  }
  return swapped;
}

// --- the whole file ---------------------------------------------------------------------------------------------

/**
 * The released 3MF (with its three-filament project settings) made to a design.
 * group: "pieces", "board" or "coupon" (the piece test: both sides' pieces); colors: {1: "#rrggbb", 2: ..., 3: ...}, one
 * a slot; features: {side: false, ...} (absent = kept); filaments (optional): {1: {id, profile, vendor}, ...} for slots
 * whose color is a catalog color.
 * tops (optional, a file of pieces): {set, forms: {top id: form}} for a set of tops other than the released (retop()).
 * at (the piece test's): each side's slot for each role, design.js testSlots(); its file has as many slots as colors.
 * script (optional, the board's or the hinge test's file): its script's models/script file, for a script other than
 * the released Mixed (rescript()).
 * Returns {bytes, moved, swapped, slots}: the new file, how many parts changed slot, how many meshes were swapped (the
 * tops', or the board's face's) and how many filament slots it has.
 */
export async function rewrite3mf(buf, group, colours, features, filaments = {}, tops = null, at = null, script = null) {
  const entries = await unzip(buf), get = n => entries.find(e => e.name === n);
  const swapped = group === "board" ? (script ? rescript(entries, script) : 0)
    : tops && Object.keys(tops.forms || {}).length ? retop(entries, tops.forms, tops.set) : 0;
  const ms = get("Metadata/model_settings.config"), ps = get("Metadata/project_settings.config");
  if (!ps) throw new Error("this 3MF has no project settings to carry colors");
  if (group === "coupon" && !(ms && at)) throw new Error("the piece test needs its parts and its slots");
  let moved = 0, from = null;
  if (ms) {
    let xml;
    if (group === "coupon") [xml, moved, from] = assign(dec.decode(ms.data), at, features);
    else [xml, moved] = leaveOut(dec.decode(ms.data), group, features);
    ms.data = enc.encode(xml);
  }
  ps.data = enc.encode(recolour(dec.decode(ps.data), colours, filaments, from));
  return { bytes: await zip(entries), moved, swapped, slots: from ? from.length : 3 };
}
