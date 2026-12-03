// The pauses drawn from the real models (docs/js/pauses.js, docs/models/pauses.glb from src/cut_pauses.py), on Build's
// pauses chapter (docs/build-pauses.html): the cut the drawing shows is the page's measures (its LR, which
// tests/build.test.mjs holds to the CAD), its pauses are the page's own list, nothing is copied into the script by hand,
// its words are translated, it draws nothing behind the section (Alex, 2026-12-03: "weird ghosting behind this"), and it
// loads only on that page, as it nears the screen. `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import test from "node:test";

const url = p => new URL("../" + p, import.meta.url);
const read = p => readFileSync(url(p), "utf8");
const HTML = read("docs/build-pauses.html"), JS = read("docs/js/pauses.js");
const SCRIPT = HTML.slice(HTML.indexOf("<script>\n{"), HTML.indexOf("</script>", HTML.indexOf("<script>\n{")));
const LR = new Function(`return ${SCRIPT.match(/const LR = (\{[\s\S]*?\n\});/)[1]};`)();

// the glb, as src/cut_pauses.py writes it: positions (u, v, print z) and indices, each block a node with its frame
function glb(path) {
  const b = readFileSync(url(path)), jl = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + jl).toString());
  const bin = b.subarray(20 + jl + 8);
  const acc = i => {
    const a = j.accessors[i], v = j.bufferViews[a.bufferView], C = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array }[a.componentType];
    return new C(bin.buffer, bin.byteOffset + v.byteOffset, a.count * (a.type === "VEC3" ? 3 : 1));
  };
  const blocks = {};
  for (const n of j.nodes.filter(n => n.children)) {
    blocks[n.name] = { extras: n.extras, parts: Object.fromEntries(n.children.map(c => {
      const m = j.meshes[j.nodes[c].mesh].primitives[0];
      return [j.nodes[c].name, { pos: acc(m.attributes.POSITION), idx: acc(m.indices) }];
    })) };
  }
  return { j, blocks };
}
const G = glb("docs/models/pauses.glb");
// what the section shows at (u, print z): which parts' cut faces (on the plane v = 0) cover it
function at(block, u, z) {
  const hit = [];
  for (const [name, { pos, idx }] of Object.entries(G.blocks[block].parts)) {
    if (!name.endsWith("__cut")) continue;
    for (let i = 0; i < idx.length; i += 3) {
      const P = [0, 1, 2].map(k => [pos[idx[i + k] * 3], pos[idx[i + k] * 3 + 1], pos[idx[i + k] * 3 + 2]]);
      if (P.some(p => Math.abs(p[1]) > 1e-3)) continue;
      const [a, b, c] = P.map(p => [p[0], p[2]]);
      const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
      if (Math.abs(d) < 1e-12) continue;
      const l1 = ((b[1] - c[1]) * (u - c[0]) + (c[0] - b[0]) * (z - c[1])) / d, l2 = ((c[1] - a[1]) * (u - c[0]) + (a[0] - c[0]) * (z - c[1])) / d;
      if (l1 >= 0 && l2 >= 0 && l1 + l2 <= 1) { hit.push(name.replace(/__cut$/, "")); break; }
    }
  }
  return hit;
}
const M = 0.25;  // how far inside a wall or a pocket each look is taken (decimation moves an edge far less)
const solid = (block, u, z, what) => assert.ok(at(block, u, z).length, `${block}: plastic at u ${u}, z ${z} (${what})`);
const open = (block, u, z, what) => assert.deepEqual(at(block, u, z), [], `${block}: open at u ${u}, z ${z} (${what})`);
const body = (block, u, z, part, what) => assert.ok(at(block, u, z).some(n => n.endsWith(part)), `${block}: ${part} at u ${u}, z ${z} (${what})`);

test("the piece's cut is the page's: the top's inlays, the disc's pocket, the magnet's, the underside", () => {
  const P = LR.piece;
  for (const s of [-1, 1]) {
    open("piece", s * (P.disc[2] - M), (P.disc[0] + P.disc[1]) / 2, "inside the disc's pocket");
    body("piece", s * (P.disc[2] + M), (P.disc[0] + P.disc[1]) / 2, "body", "beside the disc's pocket");
    open("piece", s * (P.mag[2] - M), (P.mag[0] + P.mag[1]) / 2, "inside the magnet's pocket");
    body("piece", s * (P.mag[2] + M), (P.mag[0] + P.mag[1]) / 2, "body", "beside the magnet's pocket");
  }
  body("piece", 0, (P.top[1] + P.disc[0]) / 2, "body", "between the top's recess and the disc");
  solid("piece", 0, P.top[1] / 2, "the top's inlays in their recess");
  body("piece", P.top[2] + M, P.top[1] / 2, "body", "the body round the top's recess");
  solid("piece", 0, (P.mag[1] + P.h) / 2, "the cap over the magnet");
  open("piece", 0, P.h + M, "nothing over the piece");
});

test("the board's two strips are the page's: the lid's disc pocket and floor, the other half's magnet pocket and well", () => {
  const { lid, tray } = LR.board;
  open("lid", 0, (lid.disc[0] + lid.disc[1]) / 2, "inside the disc's pocket");
  open("lid", lid.disc[2] - M, (lid.disc[0] + lid.disc[1]) / 2, "inside the disc's pocket, by its wall");
  body("lid", lid.disc[2] + M, (lid.disc[0] + lid.disc[1]) / 2, "body-B", "beside the disc's pocket");
  solid("lid", 0, (lid.disc[1] + lid.guide[0]) / 2, "the cap over the disc");
  open("lid", 0, lid.floor + M, "nothing over the lid's floor");
  solid("lid", 0, LR.board.face / 2, "the face");
  open("tray", 0, (tray.mag[0] + tray.mag[1]) / 2, "inside the magnet's pocket");
  body("tray", tray.mag[2] + M, (tray.mag[0] + tray.mag[1]) / 2, "body-A", "beside the magnet's pocket");
  solid("tray", 0, (tray.mag[1] + LR.board.h) / 2, "the cap over the magnet");
  open("tray", tray.well[2] + M, (tray.well[0] + tray.well[1]) / 2, "inside the well");
  body("tray", tray.well[2] - M, (tray.well[0] + tray.well[1]) / 2, "body-A", "the wall between the magnet and the well");
  solid("tray", 0, LR.board.face / 2, "the face");
  // each strip's frame: cut along the diagonal through a point of its own half (the lid's y > 0, the other half's < 0)
  assert.ok(G.blocks.lid.extras.at[1] > 0 && G.blocks.tray.extras.at[1] < 0 && G.blocks.lid.extras.turn === 45);
});

test("the drawing's data is small, and the piece is decimated", () => {
  assert.ok(statSync(url("docs/models/pauses.glb")).size < 350e3, "pauses.glb under 350 kB");
  const tris = b => Object.values(G.blocks[b].parts).reduce((a, p) => a + p.idx.length / 3, 0);
  assert.ok(tris("piece") < 15000, `the piece's half in ${tris("piece")} triangles`);
  for (const p of Object.values(G.blocks).flatMap(b => Object.values(b.parts))) for (const v of p.pos) assert.ok(Number.isFinite(v));
});

test("the script takes the page's measures and pauses, copies none of them, and its words are translated", () => {
  assert.doesNotMatch(JS, /\bLR\s*=\s*\{/, "no LR of its own");
  assert.match(JS, /export async function draw\(root, \{ lr, say \}\)/);
  for (const v of ["6.6", "2.05", "2.045", "6.35", "8.6", "7.6", "2.4", "2.6", "8.8", "5.26", "23 /", "SQRT2"]) assert.ok(!JS.includes(v), `${v} is the page's or the model's, not the script's`);
  const zh = JSON.parse(read("data/i18n/zh-Hant.json")).js, yue = JSON.parse(read("data/i18n/yue.json")).js;
  const said = [...JS.matchAll(/\bt\("([^"]+)"\)/g)].map(m => m[1]);
  assert.ok(said.length >= 10);
  for (const s of said) { assert.ok(s in zh, `"${s}" has no "js" translation`); assert.ok(s in yue, `"${s}" has no Cantonese "js" decision`); }
  assert.doesNotMatch(JS, /\bt\((?!")/, "t() takes a literal, so this test can see it");
});

test("nothing is drawn behind the section but the page's ground, and the opening turn waits for a reader who wants motion", () => {
  const code = JS.replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(code, /ghost|opacity\s*:/i, "no ghost of the part still to print");
  assert.equal([...code.matchAll(/transparent: true/g)].length, 1, "only the edges' ink is blended over the drawing");
  assert.match(JS, /prefers-reduced-motion: reduce/);
  assert.match(JS, /if \(reduced\) \{ turn = 1;/, "with reduced motion it starts face down, at its first pause");
  // one WebGL context for both figures, each copied into its own canvas
  assert.equal([...JS.matchAll(/new THREE\.WebGLRenderer\(/g)].length, 1);
});

// the script's pure parts, by their source (it imports three by a bare name, which Node can't): each top-level
// function, run as it stands
const pure = (...names) => new Function(`${names.map(n => JS.match(new RegExp(`^function ${n}\\([\\s\\S]*?^\\}`, "m"))[0]).join("\n")}\nreturn { ${names} };`)();
const STOPS = [...HTML.matchAll(/<li data-what="(\w+)" data-k="([\w-]+)" data-h="([\d.]+)">/g)].map(m => ({ what: m[1], k: m[2], h: Number(m[3]) }));

test("an earlier pause goes straight back to it: the print never runs backwards; a later one prints on to it", () => {
  const { course, timeline } = pure("course", "timeline");
  assert.equal(STOPS.length, 4);
  for (const what of ["piece", "board"]) {
    const stops = STOPS.filter(s => s.what === what), line = timeline(stops, LR[what].h), holds = stops.map(s => line.holds[s.k]);
    // the print only rises as it plays on: its height never falls from one moment to the next
    let z = -1;
    for (let i = 0; i <= 2000; i++) { const h = line.at(i / 2000).z; assert.ok(h >= z - 1e-9, `${what}: the height falls at p ${i / 2000}`); z = h; }
    assert.deepEqual(holds, holds.slice().sort((a, b) => a - b), `${what}: its pauses come in order`);
    // every press, from every pause and the finished print, to every pause: back is a cut (no time, so nothing in
    // between is drawn), dipped out and in with motion and not at all without; on is printed, over time with motion
    for (const from of [...holds, 1]) for (const to of [...holds, 1]) {
      if (from === to) continue;
      for (const still of [false, true]) {
        const c = course(from, to, still);
        if (to < from) {
          assert.ok(c.back && c.dur === 0, `${what}: back from ${from} to ${to} is a cut`);
          assert.ok(still ? c.dip === 0 : c.dip > 0 && c.dip <= 400, `${what}: its dip is short, and none with reduced motion`);
        } else {
          assert.ok(!c.back && c.dip === 0, `${what}: on from ${from} to ${to} prints`);
          assert.ok(still ? c.dur === 0 : c.dur > 0, `${what}: printed over time, at once with reduced motion`);
        }
      }
    }
  }
  // every press goes through play(), and play() takes course()'s word: back, the state is set once, never stepped
  const play = JS.slice(JS.indexOf("function play(to) {"), JS.indexOf("el.querySelector(\".pz-stops\").addEventListener"));
  assert.match(play, /const from = pNow, \{ back, dur, dip \} = course\(from, to, reduced\);\s*if \(back\) \{/);
  const back = play.slice(play.indexOf("if (back) {"), play.indexOf("const t0 = performance.now();\n      printing = true;"));
  assert.ok(back.length > 50);
  assert.doesNotMatch(back, /from \+ \(to - from\)|setP\((?!to\))/, "going back, the print stands at its pause, nothing between");
  assert.match(JS, /\.pz-stops"\)\.addEventListener\("click", [\s\S]*?play\(Math\.abs\(pNow - hold\) < 1e-3/);
});

test("on a phone the piece is framed by its own outline, so it reads larger; a wider figure is framed as it was", () => {
  // the drawing's projection, the script's own: x = u + k cos(a) v
  const [, k, a] = JS.match(/const OB = \{ k: ([\d.]+), a: (\d+) \* Math\.PI \/ 180 \}/), KC = Number(k) * Math.cos(Number(a) * Math.PI / 180);
  const widths = b => {
    let x0 = Infinity, x1 = -Infinity;
    for (const { pos } of Object.values(G.blocks[b].parts)) for (let i = 0; i < pos.length; i += 3) { const x = pos[i] + KC * pos[i + 1]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
    const e = G.blocks[b].extras;
    return { outline: x1 - x0, box: e.u[1] + KC * e.v[1] - e.u[0] };
  };
  // the piece's box (its frame till now) is about 5 mm wider than the piece as drawn; the board's strips fill theirs,
  // so they keep their frame
  const p = widths("piece");
  assert.ok(p.box - p.outline > 4 && p.box - p.outline < 7, `the piece: box ${p.box.toFixed(2)} mm, outline ${p.outline.toFixed(2)} mm`);
  for (const b of ["lid", "tray"]) { const w = widths(b); assert.ok(Math.abs(w.box - w.outline) < 1e-3, `${b}: its outline is its box`); }
  // the outline frames a figure under 600 px wide only; a wider one keeps its box's corners, its 46 px thumb and its
  // balloons; on a phone the grip, the ruler's column, is never under 44 px, a finger's target
  assert.match(JS, /W = w; phone = w < 600;/);
  assert.match(JS, /if \(phone\) \{ const o = outline\(b\); pts\.push\(\[off\[0\] \+ o\.x0, off\[1\]\], \[off\[0\] \+ o\.x1, off\[1\] \+ top \+ KS \* o\.v1\]\); \}\s*else for \(const u of e\.u\) for \(const v of e\.v\) for \(const z of \[0, top\]\)/);
  assert.match(JS, /\[TW, BX, BY\] = phone \? \[38, 12, 26\] : \[46, 22, 22\];/);
  assert.match(JS, /grip\.style\.width = phone \? `\$\{Math\.max\(44, TW \+ 8\)\}px` : "";/);
  assert.match(read("docs/css/pauses.css"), /\.pz-grip\{[^}]*width:72px/, "a wider figure's grip as it was");
  // every mark on the ruler goes through the projection (scr()), so the ruler stays true on its cut face
  assert.match(JS, /const \[x0, yb\] = scr\(b, u, 0, 0\), \[, yt\] = scr\(b, u, 0, 9\)/);
});

test("the pauses chapter mounts it in place of the old ruler, with its own measures, and loads it only as it nears", () => {
  const main = HTML.slice(HTML.indexOf("<main>"), HTML.indexOf("</main>"));
  // the mount, inside the chapter's .bpause (its metals and drawn ink), holding the page's list of pauses
  const sec = main.slice(main.indexOf('<section class="band bpause" id="pauses">'));
  assert.match(sec, /<div class="pz" id="ruler">\n    <ul class="pz-list" id="lrSay">/);
  assert.ok(sec.indexOf('class="bx-explode"') < sec.indexOf('class="pz"'), "the piece taken apart stays above it");
  assert.doesNotMatch(HTML, /id="lrStage"|id="lrStops"|id="lrCap"|class="lr"|lr-stage|lr-what|lr-range/, "the old ruler is gone");
  assert.doesNotMatch(SCRIPT, /function (half|drawing|draw)\(/, "and its drawing");
  // its stylesheet and three.js's import map in the head, before any module; the module by a dynamic import, through
  // the page's root (the Chinese pages are a folder down), given the page's LR and its words, when the figure nears
  const head = HTML.slice(0, HTML.indexOf("</head>"));
  assert.match(head, /<link rel="stylesheet" href="css\/pauses\.css\?v=[0-9a-f]+">/);
  assert.match(head, /<script type="importmap">/);
  assert.match(SCRIPT, /new IntersectionObserver\([\s\S]*?import\(\(document\.documentElement\.dataset\.root \|\| "\.\/"\) \+ "js\/pauses\.js\?v=[0-9a-f]+"\)\.then\(m => m\.draw\(pz, \{ lr: LR, say: SAY \}\)\)/);
  assert.match(SCRIPT, /navigator\.connection\.saveData/, "not for a reader saving data: the list stays");
  // nowhere else
  for (const f of readdirSync(url("docs/")).filter(f => f.endsWith(".html") && f !== "build-pauses.html")) assert.doesNotMatch(read("docs/" + f), /js\/pauses\.js|css\/pauses\.css/, f);
  for (const f of readdirSync(url("docs/js/")).filter(f => f.endsWith(".js") && f !== "pauses.js")) assert.doesNotMatch(read("docs/js/" + f), /pauses\.js/, f);
});
