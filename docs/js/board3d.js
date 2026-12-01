// The play page's 3D board, its pure part: where each point lies on the studio's board model, which point a tap
// lands on, how the camera stands for each side, and the colours of the reader's studio design. No three.js and no
// page here, so tests/board3d.test.mjs can hold every rule; play3d.js draws with them.
//
// The model is the studio's full set (docs/js/studio.js buildSet), in metres: points 23 mm apart, files from x −92 mm
// (red's left) to +92 mm, red's back rank at z +103.5 mm and black's at −103.5 mm (ranks at ±(11.5 + 23k) mm), the
// face at y 8 mm and each piece's centre 4.5 mm above it (pieces are 21.4 mm across and 9 mm tall). A point is
// moves.js's {x, y}: x 0–8 from red's left, y 0 at black's back rank to 9 at red's.

export const PITCH = 0.023;
export const FACE = 0.008;
export const PIECE_Y = 0.0125;
export const PIECE_R = 0.0107;
export const PIECE_TOP = PIECE_Y + 0.0045;

/** Where the point (x, y) lies on the face: {x, z} in metres. */
export const toWorld = (x, y) => ({ x: (x - 4) * PITCH, z: (y - 4.5) * PITCH });

/** The point nearest a place on the face, or null when the place is more than `tol` (half a pitch) from every point. */
export function toPoint(wx, wz, tol = PITCH / 2) {
  const x = Math.round(wx / PITCH + 4), y = Math.round(wz / PITCH + 4.5);
  if (x < 0 || x > 8 || y < 0 || y > 9) return null;
  const c = toWorld(x, y);
  return Math.hypot(wx - c.x, wz - c.z) <= tol + 1e-9 ? { x, y } : null;
}

/**
 * The reader's own frame on the board: `right` is the world direction of their right hand, `toward` the direction
 * from their side to the far side. Red sits at +z, black at −z, so black's right is red's left.
 */
export const reader = side => (side === "black" ? { right: [-1, 0, 0], toward: [0, 0, 1] } : { right: [1, 0, 0], toward: [0, 0, -1] });

/** Where the camera stands for a side, `elev` radians above the face and `dist` metres from the board's centre. */
export function cameraAt(side, elev, dist) {
  const back = side === "black" ? -1 : 1;  // behind the reader's own back rank
  return { x: 0, y: FACE + Math.sin(elev) * dist, z: back * Math.cos(elev) * dist };
}

// where a ray meets an upright cylinder of radius r around (cx, cz), between heights y0 and y1 (its side or its top):
// the distance along the ray, or Infinity
function rayCylinder(o, d, cx, cz, r, y0, y1) {
  let best = Infinity;
  const ox = o.x - cx, oz = o.z - cz, a = d.x * d.x + d.z * d.z;
  if (a > 1e-12) {
    const b = 2 * (ox * d.x + oz * d.z), c = ox * ox + oz * oz - r * r, disc = b * b - 4 * a * c;
    if (disc >= 0) {
      for (const t of [(-b - Math.sqrt(disc)) / (2 * a), (-b + Math.sqrt(disc)) / (2 * a)]) {
        const y = o.y + t * d.y;
        if (t > 0 && y >= y0 && y <= y1 && t < best) best = t;
      }
    }
  }
  if (Math.abs(d.y) > 1e-12) {  // the top
    const t = (y1 - o.y) / d.y, x = ox + t * d.x, z = oz + t * d.z;
    if (t > 0 && x * x + z * z <= r * r && t < best) best = t;
  }
  return best;
}

/**
 * The point a tap lands on, for a ray {origin, dir} from the camera through the tap: the nearest piece the ray meets
 * (each an upright cylinder from the face to its top), else the place it meets the face, if that is within half a
 * pitch of a point. `pieces` are the occupied points [{x, y}]. Null when it lands on neither.
 */
export function tapPoint(origin, dir, pieces) {
  let hit = null, near = Infinity;
  for (const p of pieces) {
    const c = toWorld(p.x, p.y), t = rayCylinder(origin, dir, c.x, c.z, PIECE_R, FACE, PIECE_TOP);
    if (t < near) { near = t; hit = { x: p.x, y: p.y }; }
  }
  if (hit) return hit;
  if (dir.y >= 0) return null;
  const t = (FACE - origin.y) / dir.y;
  return t > 0 ? toPoint(origin.x + t * dir.x, origin.z + t * dir.z) : null;
}

// --- the reader's colours -------------------------------------------------------------------------------------------
// The studio keeps the design the reader last made in localStorage "xq-studio", as the query string of its link:
// d=1&board=<slot 1>.<slot 2>.<slot 3>&red=…&black=…&off=<features left off>&view=…, each colour a Bambu product code
// or six hex digits. This reads it as the studio's own decode() does: anything it can't read falls back to the
// studio's first theme, group by group. FINISH and SOFT are the studio's (a test holds them to studio.js).

export const GROUPS = ["board", "red", "black"];
// how each line's plastic catches the light: [roughness, metalness]; a custom colour prints like PLA Basic
export const FINISH = { "PLA Basic": [0.5, 0], "PLA Matte": [0.88, 0], "PLA Silk": [0.3, 0.3], "PLA Silk+": [0.26, 0.35],
  "PLA Metal": [0.36, 0.55], "PLA Wood": [0.82, 0], "PLA Marble": [0.68, 0], "PLA Sparkle": [0.42, 0.2], "PLA Galaxy": [0.42, 0.2] };
// no plastic is pure white or black, so the 3D view softens Bambu's #FFFFFF and #000000
export const SOFT = { "#FFFFFF": "#F1EEE8", "#000000": "#1E1D1C" };

/**
 * The look of the set: {saved, off, slots: {board: [{hex, roughness, metalness}, ×3], red, black}}. `stored` is what
 * localStorage "xq-studio" held (or null); `studio` and `catalogue` are docs/data/studio.json and bambu-pla.json.
 */
export function readDesign(stored, studio, catalogue) {
  const byCode = new Map(catalogue.colours.map(e => [e.code, e]));
  const theme = studio.themes[0];
  const colours = Object.fromEntries(GROUPS.map(g => [g, [...theme[g]]]));
  let off = new Set(), saved = false;
  const p = new URLSearchParams(typeof stored === "string" ? stored.replace(/^#/, "") : "");
  if (p.get("d") === "1") {
    saved = true;
    for (const g of GROUPS) {
      const v = (p.get(g) || "").split(".").map(x => byCode.has(x) ? x : /^[0-9a-f]{6}$/i.test(x) ? "#" + x.toLowerCase() : null);
      if (v.length === 3 && !v.includes(null)) colours[g] = v;
    }
    const ids = studio.features.map(f => f.id);
    off = new Set((p.get("off") || "").split(".").filter(id => ids.includes(id)));
  }
  const look = c => {
    const e = byCode.get(c), hex = (e ? e.hex : c).toUpperCase(), [roughness, metalness] = FINISH[e?.line] || FINISH["PLA Basic"];
    return { hex: SOFT[hex] || hex, roughness, metalness };
  };
  return { saved, off, slots: Object.fromEntries(GROUPS.map(g => [g, colours[g].map(look)])) };
}

/**
 * Which slot's colour a mesh of the models wears ({group, slot}, slot 1–3), or null for a mesh the studio doesn't
 * colour: by its name (render/export_glb.py names each after its STL), as the studio's role() and dress() do, with an
 * inscription the design leaves off printed in the slot around it.
 */
export function meshSlot(name, studio, off = new Set()) {
  const group = name.startsWith("board-") ? "board" : name.split("-")[0];
  if (!GROUPS.includes(group)) return null;
  const model = group === "board" ? "board" : "piece";
  const tmpl = model === "piece" ? name.replace(/^(red|black)-[a-z]+-/, "{side}-{kind}-") : name;
  let slot = null;
  for (const [s, list] of Object.entries(studio.slots[model])) if (list.includes(tmpl)) slot = +s;
  if (slot === null && /^board-text-[AB]$/.test(name)) slot = 3;
  if (!slot) return null;
  const feature = studio.features.find(f => f.meshes.includes(tmpl));
  return { group, slot: feature && off.has(feature.id) ? feature.off : slot };
}

// --- the playing view ------------------------------------------------------------------------------------------------
// The board's box with its pieces on: x ±112.5 mm, z ±123 mm, from the body's underside (y −3.5 mm) to a piece's top.
export const BOARD = { x: 0.1125, z: 0.123, y0: -0.0035, y1: PIECE_TOP };

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };

/** Where the world point p lands in normalised device coordinates (−1 to 1 across the box) for a camera. */
export function project(p, cam) {
  const f = unit(sub(cam.target, cam.position)), r = unit(cross(f, [0, 1, 0])), u = cross(r, f), v = sub(p, cam.position);
  const z = dot(v, f), t = Math.tan(cam.fov * Math.PI / 360);
  return { x: dot(v, r) / (z * t * cam.aspect), y: dot(v, u) / (z * t) };
}

/** A camera `elev` radians above the face, `dist` from its target (0, FACE, tz), behind a side's own back rank. */
export function camera(side, elev, dist, tz, fov, aspect) {
  const back = side === "black" ? -1 : 1;
  return { position: [0, FACE + dist * Math.sin(elev), tz + back * dist * Math.cos(elev)], target: [0, FACE, tz], fov, aspect };
}

/** How the board fills the box from a camera: w, the widest part's share of the width; h and cy, its height's share
 * and its centre (−1 bottom, 1 top). */
export function fill(cam) {
  let w = 0, y0 = Infinity, y1 = -Infinity;
  for (const x of [-BOARD.x, BOARD.x]) for (const y of [BOARD.y0, BOARD.y1]) for (const z of [-BOARD.z, BOARD.z]) {
    const q = project([x, y, z], cam);
    w = Math.max(w, Math.abs(q.x));
    y0 = Math.min(y0, q.y);
    y1 = Math.max(y1, q.y);
  }
  return { w, h: (y1 - y0) / 2, cy: (y1 + y0) / 2 };
}

/**
 * The playing view for a box of this aspect (width / height): the whole board, its widest part (the near edge) at
 * `width` of the box's width, centred top to bottom. The tilt follows the box: the flattest view from LOW to HIGH
 * radians that fills `height` of a tall box, or the steepest when none can. {elev, dist, tz, fov, fill}.
 */
export const VIEW = { fov: 15, width: 0.95, height: 0.85, low: 0.87, high: 1.22 };
export function playView(aspect, side, opt = VIEW) {
  const o = { ...VIEW, ...opt };
  const at = elev => {
    let dist = 0.6, tz = 0;
    for (let i = 0; i < 60; i++) {  // tighten to the width (or the height), and centre, until it holds still
      const f = fill(camera(side, elev, dist, tz, o.fov, aspect));
      tz -= (side === "black" ? -1 : 1) * f.cy * dist * Math.tan(o.fov * Math.PI / 360) / Math.sin(elev) * 0.7;
      dist *= Math.max(f.w / o.width, f.h / 0.98) ** 0.7;
    }
    return { elev, dist, tz, fov: o.fov, fill: fill(camera(side, elev, dist, tz, o.fov, aspect)) };
  };
  let best = null;
  for (let e = o.low; e <= o.high + 1e-9; e += 0.01) {
    best = at(e);
    if (best.fill.h >= o.height) break;
  }
  return best;
}
