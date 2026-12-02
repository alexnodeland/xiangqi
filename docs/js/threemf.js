// A 3MF made to a studio design: the released print file with features left out and the colours chosen.
//
// Every inscription on the set is a flush inlay, a part of its own printed in one of the file's three filament
// slots. Leaving a feature out means printing its part in the colour around it, so the geometry never changes:
// only each part's slot in Metadata/model_settings.config, and the slots' colours in project_settings.config.
// Checked by slicing: with the pieces' side script and saying left out, the coupon slices with 9 colour changes
// instead of 69, and slot 2 keeps only the top discs (tests/threemf.test.mjs, `just studio-proof`).
//
// A set of tops other than the released one (js/tops.js) changes geometry, but only the tops': each piece's "top disc"
// and "top glyph" meshes are swapped for the set's, made for print as the released ones were, and nothing else in the
// file moves (retop()).
//
// No dependencies beyond js/tops.js: a small zip reader and writer on the platform's deflate streams, so the same
// module runs in the browser and in Node.
import { meshXML, topMeshes } from "./tops.js?v=51362c61ba";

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

/** project_settings.config: the three slots' colours, as Bambu Studio shows and matches them to the AMS, and, for a
 * slot given one, its filament ({id, profile, vendor} of a Bambu line, data/bambu-pla.json line_info), so Bambu Studio
 * uses that line's profile. A slot without one keeps the filament the block names. */
export function recolour(json, colours, filaments = {}) {
  const d = JSON.parse(json);
  if (!Array.isArray(d.filament_colour) || d.filament_colour.length !== 3) {
    throw new Error("expected a project with three filaments");
  }
  d.filament_colour = [1, 2, 3].map(s => String(colours[s]).toUpperCase());
  for (const s of [1, 2, 3]) {
    const f = filaments[s];
    if (!f) continue;
    d.filament_ids[s - 1] = f.id;
    d.filament_settings_id[s - 1] = f.profile;
    if (Array.isArray(d.filament_vendor)) d.filament_vendor[s - 1] = f.vendor;
  }
  return JSON.stringify(d, null, 4);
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
  if (swapped && TOPS_TITLE[set]) {
    main = main.replace(/(<metadata name="Title">[^<]*?)ancient tops/, `$1${TOPS_TITLE[set]}`);
    model.data = enc.encode(main);
  }
  return swapped;
}

// --- the whole file ---------------------------------------------------------------------------------------------

/**
 * The released 3MF (with its three-filament project settings) made to a design.
 * group: "pieces" or "board"; colours: {1: "#rrggbb", 2: ..., 3: ...}; features: {side: false, ...} (absent = kept);
 * filaments (optional): {1: {id, profile, vendor}, ...} for slots whose colour is a catalogue colour.
 * tops (optional, a pieces file): {set, forms: {top id: form}} for a set of tops other than the released (retop()).
 * Returns {bytes, moved, swapped}: the new file, how many parts changed slot and how many top meshes were swapped.
 */
export async function rewrite3mf(buf, group, colours, features, filaments = {}, tops = null) {
  const entries = await unzip(buf);
  let moved = 0, settings = false;
  const swapped = group === "pieces" && tops && Object.keys(tops.forms || {}).length ? retop(entries, tops.forms, tops.set) : 0;
  for (const e of entries) {
    if (e.name === "Metadata/model_settings.config") {
      const [xml, n] = leaveOut(dec.decode(e.data), group, features);
      e.data = enc.encode(xml);
      moved = n;
    } else if (e.name === "Metadata/project_settings.config") {
      e.data = enc.encode(recolour(dec.decode(e.data), colours, filaments));
      settings = true;
    }
  }
  if (!settings) throw new Error("this 3MF has no project settings to carry colours");
  return { bytes: await zip(entries), moved, swapped };
}
