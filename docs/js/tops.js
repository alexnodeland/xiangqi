// The characters on the pieces' tops: the studio's sets (data/studio.json tops.sets, held to src/glyphs.py TOPS and
// TOP_SETS) and each set's print meshes, for the studio's 3D view (js/studio.js) and its downloads (js/threemf.js).
//
// "oldest" is the set every released file and every page carries. A set's top that differs from a piece's own is a
// form, its character and script, shipped once as models/tops/<script>-<code point>.json by src/top_sets.py: the
// glyph's and the disc's top faces as FreeCAD meshed them for print (src/piece_top.py, the released tops' own
// construction), in micrometres in the piece's frame, each number kept as its difference from the one before. A top
// is a prism, so prism() makes the whole closed mesh from that face: the face at the piece's top, the same face turned
// over on the recess floor, and a wall down each edge of its outline, as src/top_sets.py made and checked it. Pure: no
// page touched, so node runs it too (tests/tops.test.mjs).

export const DEFAULT = "oldest";
export const SETS = ["oldest", "bronze", "seal", "modern"];
/** A set's id from a link or a store: anything unknown, or none, is the oldest set (old links keep their tops). */
export const setOf = v => SETS.includes(v) ? v : DEFAULT;
/** A form's file name: its script and the character's code point (seal-76f8 is seal 相). */
export const formFile = (char, script) => `${script}-${char.codePointAt(0).toString(16).padStart(4, "0")}`;
/** The tops (ids as src/glyphs.py names them, red-canon …) whose form in `set` isn't the piece's own: {id: file}. */
export function swaps(sets, set) {
  const own = sets[DEFAULT], mine = sets[setOf(set)] || own, out = {};
  for (const [id, [char, script]] of Object.entries(mine)) {
    if (char !== own[id][0] || script !== own[id][1]) out[id] = formFile(char, script);
  }
  return out;
}

// the files keep each value less the one `stride` before it (src/top_sets.py deltas())
const undelta = (v, stride) => { const out = v.slice(); for (let i = stride; i < out.length; i++) out[i] += out[i - stride]; return out; };

/**
 * The closed mesh of one part of a top ({p, t}: its top face's points, x y in micrometres, and triangles) between the
 * recess floor z0 and the top face z1 (mm). Returns {positions: [x, y, z, …] mm, triangles: [a, b, c, …]}, every
 * triangle counter-clockwise seen from outside.
 */
export function prism({ p: dp, t: dt }, z0, z1, unit = 0.001) {
  const p = undelta(dp, 2), t = undelta(dt, 1), n = p.length / 2, positions = new Array(n * 6), triangles = [];
  for (let i = 0; i < n; i++) {
    const x = p[2 * i] * unit, y = p[2 * i + 1] * unit, a = 3 * i, b = 3 * (n + i);
    positions[a] = positions[b] = x;
    positions[a + 1] = positions[b + 1] = y;
    positions[a + 2] = z1;
    positions[b + 2] = z0;
  }
  const edges = new Set();
  for (let k = 0; k < t.length; k += 3) {
    const [a, b, c] = [t[k], t[k + 1], t[k + 2]];
    triangles.push(a, b, c);
    edges.add(a * n + b).add(b * n + c).add(c * n + a);
  }
  for (let k = 0; k < t.length; k += 3) triangles.push(t[k] + n, t[k + 2] + n, t[k + 1] + n);
  for (let k = 0; k < t.length; k += 3) {
    for (const [a, b] of [[t[k], t[k + 1]], [t[k + 1], t[k + 2]], [t[k + 2], t[k]]]) {
      if (!edges.has(b * n + a)) triangles.push(a, a + n, b + n, a, b + n, b);  // an edge of the outline: its wall
    }
  }
  return { positions, triangles };
}

/** Both parts of a form as prisms: {glyph, disc}. */
export const topMeshes = form => ({ glyph: prism(form.glyph, ...form.z_mm, form.unit_mm),
  disc: prism(form.disc, ...form.z_mm, form.unit_mm) });

/** A mesh as a 3MF object's <mesh>, as src/bambu3mf.py writes the released files. */
export function meshXML({ positions, triangles }) {
  const out = ["<mesh>\n    <vertices>\n"];
  for (let i = 0; i < positions.length; i += 3) {
    out.push(`     <vertex x="${positions[i].toFixed(5)}" y="${positions[i + 1].toFixed(5)}" z="${positions[i + 2].toFixed(5)}"/>\n`);
  }
  out.push("    </vertices>\n    <triangles>\n");
  for (let i = 0; i < triangles.length; i += 3) out.push(`     <triangle v1="${triangles[i]}" v2="${triangles[i + 1]}" v3="${triangles[i + 2]}"/>\n`);
  out.push("    </triangles>\n   </mesh>");
  return out.join("");
}

/** Is a mesh closed and consistently wound: every edge in two triangles, once each way? */
export function closed({ triangles }) {
  const seen = new Map();
  for (let k = 0; k < triangles.length; k += 3) {
    for (const [a, b] of [[triangles[k], triangles[k + 1]], [triangles[k + 1], triangles[k + 2]], [triangles[k + 2], triangles[k]]]) {
      const key = `${a},${b}`;
      seen.set(key, (seen.get(key) || 0) + 1);
    }
  }
  for (const [key, v] of seen) {
    const [a, b] = key.split(",");
    if (v !== 1 || seen.get(`${b},${a}`) !== 1) return false;
  }
  return true;
}

/** A closed mesh's volume in cubic millimetres (positive when wound outward). */
export function volume({ positions: P, triangles: T }) {
  let v = 0;
  for (let k = 0; k < T.length; k += 3) {
    const a = 3 * T[k], b = 3 * T[k + 1], c = 3 * T[k + 2];
    v += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c])
      + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]);
  }
  return v / 6;
}
