// A 3MF made to a studio design: the released print file with features left out and the colours chosen.
//
// Every inscription on the set is a flush inlay, a part of its own printed in one of the file's three filament
// slots. Leaving a feature out means printing its part in the colour around it, so the geometry never changes:
// only each part's slot in Metadata/model_settings.config, and the slots' colours in project_settings.config.
// Checked by slicing: with the pieces' side script and saying left out, the coupon slices with 9 colour changes
// instead of 69, and slot 2 keeps only the top discs (tests/threemf.test.mjs, `just studio-proof`).
//
// No dependencies: a small zip reader and writer on the platform's deflate streams, so the same module runs in the
// browser and in Node.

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

// --- the whole file ---------------------------------------------------------------------------------------------

/**
 * The released 3MF (with its three-filament project settings) made to a design.
 * group: "pieces" or "board"; colours: {1: "#rrggbb", 2: ..., 3: ...}; features: {side: false, ...} (absent = kept);
 * filaments (optional): {1: {id, profile, vendor}, ...} for slots whose colour is a catalogue colour.
 * Returns {bytes, moved}: the new file and how many parts changed slot.
 */
export async function rewrite3mf(buf, group, colours, features, filaments = {}) {
  const entries = await unzip(buf);
  let moved = 0, settings = false;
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
  return { bytes: await zip(entries), moved };
}
