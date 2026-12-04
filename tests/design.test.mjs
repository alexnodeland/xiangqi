// docs/js/design.js, the reader's studio design everywhere on the site: reading the studio's store, the colors by role
// for the 2D drawings, the marks' contrast on any field, the tops' recoloring, the look cached for the first paint
// (and the inline script in the pages' heads that applies it), and that a reader without a design gets the site's own
// look and loads nothing more. `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as D from "../docs/js/design.js";
import { FINISH as FINISH3D, SOFT as SOFT3D, meshSlot as meshSlot3D, readDesign } from "../docs/js/board3d.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const STUDIO = JSON.parse(read("data/studio.json")), CATALOGUE = JSON.parse(read("data/bambu-pla.json"));
const THEME = STUDIO.themes[0];
const hash = (board, red, black, extra = "") => `d=1&board=${board.join(".")}&red=${red.join(".")}&black=${black.join(".")}${extra}`;
const DEFAULT = hash(THEME.board, THEME.red, THEME.black, "&view=board");
// a white board with black lines, gold red pieces, blue black pieces
const STRONG = hash(["10104", "10100", "10101"], ["13405", "10401", "10205"], ["10604", "11602", "10100"], "&view=red-horse");
const softHex = code => { const h = CATALOGUE.colours.find(e => e.code === code).hex.toUpperCase(); return D.SOFT[h] || h; };

test("the finishes, softened colors and mesh slots are the studio's own, as board3d.js's are", () => {
  const src = read("docs/js/studio.js");
  const lit = name => new Function("return " + src.match(new RegExp(`const ${name} = (\\{[\\s\\S]*?\\});`))[1])();
  assert.deepEqual(D.FINISH, lit("FINISH"));
  assert.deepEqual(D.SOFT, lit("SOFT"));
  assert.deepEqual(D.FINISH, FINISH3D);
  assert.deepEqual(D.SOFT, SOFT3D);
  const names = file => {  // the node names in a .glb's JSON chunk
    const b = readFileSync(new URL("../docs/models/" + file, import.meta.url)), n = b.readUInt32LE(12);
    return JSON.parse(b.subarray(20, 20 + n).toString("utf8")).nodes.map(nd => nd.name).filter(Boolean);
  };
  const offs = [new Set(), new Set(STUDIO.features.map(f => f.id)), new Set(["river", "side"])];
  for (const file of ["board.glb", "red-horse.glb", "black-canon.glb"]) {
    for (const n of [...names(file), "halfA", "board-text-A"]) for (const off of offs) assert.deepEqual(D.meshSlot(n, STUDIO, off), meshSlot3D(n, STUDIO, off), n);
  }
});

test("a missing, old or corrupt store is no design, and the site keeps its own look", () => {
  for (const s of [null, undefined, "", "#", "garbage", "d=2&board=10101.10101.10101", "{\"not\":\"a hash\"}", 42]) {
    assert.equal(D.parse(s, STUDIO, CATALOGUE), null, String(s));
    const l = D.resolve(s, STUDIO, CATALOGUE);
    assert.equal(l.custom, false, String(s));
    assert.deepEqual([l.vars, l.cls, l.defs], [{}, "", ""], String(s));
  }
  // a group it can't read falls back to the first theme's, as the studio's own decode() does
  const d = D.parse("d=1&board=zzz&red=10101.10101&black=10101.10101.ffffff&off=river.nonsense", STUDIO, CATALOGUE);
  assert.deepEqual(d.colours.board, THEME.board);
  assert.deepEqual(d.colours.red, THEME.red);
  assert.deepEqual(d.colours.black, ["10101", "10101", "#ffffff"]);
  assert.deepEqual([...d.off], ["river"]);
  // the same reading as the play page's 3D board
  for (const s of [STRONG, DEFAULT, "d=1&board=10101.zz.10101", null]) {
    const a = D.parse(s, STUDIO, CATALOGUE), b = readDesign(s, STUDIO, CATALOGUE);
    if (!a) { assert.equal(b.saved, false); continue; }
    assert.deepEqual(D.materials(a, CATALOGUE), Object.fromEntries(Object.entries(b.slots).map(([g, l]) =>
      [g, l.map((m, i) => ({ ...m, line: D.materials(a, CATALOGUE)[g][i].line }))])));
    assert.deepEqual([...a.off], [...b.off]);
  }
});

test("the studio's first theme with nothing left off is the site's own look: no colors, no note", () => {
  // the studio saves the design it opens with, so a reader who only looked at the studio has this one saved
  for (const view of ["", "&view=board", "&view=black-canon", "&view=set"]) {
    const l = D.resolve(DEFAULT.replace("&view=board", view), STUDIO, CATALOGUE);
    assert.deepEqual([l.custom, l.vars, l.cls, l.defs], [false, {}, "", ""], view);
  }
  // its colors with an inscription left off: the note shows, the colors stay the site's, the 2D drawings drop it
  const l = D.resolve(DEFAULT + "&off=numbers.saying", STUDIO, CATALOGUE);
  assert.deepEqual([l.custom, l.colours, l.vars, l.cls, l.defs], [true, false, {}, "xq-no-numbers", ""]);
  assert.deepEqual(l.off, ["numbers", "saying"]);
});

test("a look is keyed by the design, not by the piece the studio last showed", () => {
  assert.equal(D.keyOf("#" + STRONG), D.keyOf(STRONG.replace("view=red-horse", "view=board")));
  assert.equal(D.keyOf(STRONG), hash(["10104", "10100", "10101"], ["13405", "10401", "10205"], ["10604", "11602", "10100"]));
  assert.equal(D.keyOf("d=1&view=set&off=river"), "d=1&off=river");
  assert.equal(D.keyOf(null), "");
});

test("a design's colors become the 2D drawings' roles", () => {
  const l = D.resolve(STRONG, STUDIO, CATALOGUE);
  assert.equal(l.custom && l.colours, true);
  // its tops stay legible in the cards; its lineage (Jade White on Light Gray, 1.3:1) would not, so the tiles keep theirs;
  // its face (Jade White) is PLA Basic, the slabs' material
  assert.equal(l.cls, "xq-theme xq-tops-red xq-tops-black xq-mat-basic");
  assert.equal(l.vars["--xq-field"], softHex("10100"), "the field is the board's slot 2");
  assert.equal(l.vars["--xq-line"], softHex("10101"), "lines, river and numbers are slot 3");
  assert.equal(l.vars["--xq-body"], softHex("10104"), "the body rings the field: slot 1");
  assert.equal(l.vars["--xq-red-disc"], softHex("10401"));
  assert.equal(l.vars["--xq-red-body"], softHex("13405"));
  assert.equal(l.vars["--xq-black-disc"], softHex("11602"));
  assert.equal(l.vars["--xq-black-body"], softHex("10604"));
  assert.equal(l.vars["--xq-mark"], D.MARKS.dark.mark, "dark marks on a white field");
  assert.match(l.defs, /<filter id="xq-lin"/);
  assert.doesNotMatch(l.defs, /xq-top/, "a piece is drawn in its colors, never a recolored image");
  assert.match(l.defs, /^<svg id="xq-defs"[^>]*>[\s\S]*<\/svg>$/);
  assert.doesNotMatch(l.defs, /NaN|undefined/);
  // the face's inscriptions leave the 2D boards when the design leaves them off; the tray's and lid's stay theirs
  assert.equal(D.resolve(STRONG + "&off=river.numbers.talk.lineage", STUDIO, CATALOGUE).cls,
    "xq-theme xq-tops-red xq-tops-black xq-mat-basic xq-no-river xq-no-numbers xq-no-talk");
  // every theme of the studio's keeps every figure in its colors (test_studio.py holds their inlays to 3:1)
  for (const th of STUDIO.themes.slice(1)) {
    const c = D.resolve(hash(th.board, th.red, th.black), STUDIO, CATALOGUE).cls;
    const mat = D.MATS[CATALOGUE.colours.find(e => e.code === th.board[1]).line];
    assert.equal(c, `xq-theme xq-tops-red xq-tops-black xq-tiles xq-mat-${mat}`, th.id);
  }
});

test("the marks stand out at 3:1 or more on every catalog color as the field, and on the site's own", () => {
  const fields = [...new Set(CATALOGUE.colours.map(e => D.SOFT[e.hex.toUpperCase()] || e.hex.toUpperCase())), "#6B4420", "#808080", "#767676"];
  for (const f of fields) {
    const m = D.marksFor(f);
    assert.ok(D.contrast(m.mark, f) >= 3, `${f}: mark ${m.mark} at ${D.contrast(m.mark, f).toFixed(2)}`);
    assert.ok(D.contrast(m.accent, f) >= 3, `${f}: accent ${m.accent} at ${D.contrast(m.accent, f).toFixed(2)}`);
    assert.ok(D.contrast(m.mark, m.back) >= 4.5, `${f}: a cross on its backing`);
  }
  // the site's own field keeps the site's own light marks
  assert.deepEqual(D.marksFor("#6b4420"), { set: "light", ...D.MARKS.light });

});

test("the lineage filter maps each rendered tone exactly onto the design's color", () => {
  const apply = (matrix, [r, g, b]) => {
    const m = matrix.split(" ").map(Number), v = [r / 255, g / 255, b / 255, 1];
    return [0, 1, 2].map(i => Math.round(255 * Math.min(1, Math.max(0, m[i * 5] * v[0] + m[i * 5 + 1] * v[1] + m[i * 5 + 2] * v[2] + m[i * 5 + 3] + m[i * 5 + 4]))));
  };
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const t = D.TONES.lineage, mat = D.duotone(t.floor, t.form, "#9D2235", "#E4BD68");
  for (const [a, b] of [[apply(mat, t.floor), rgb("#9D2235")], [apply(mat, t.form), rgb("#E4BD68")]]) {
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(a[i] - b[i]) <= 1, `${a} vs ${b}`);
  }
  // an edge pixel halfway between the tones lands halfway between the colors
  const mid = t.floor.map((v, i) => (v + t.form[i]) / 2), got = apply(mat, mid), want = rgb("#9D2235").map((v, i) => (v + rgb("#E4BD68")[i]) / 2);
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(got[i] - want[i]) <= 2, `edge: ${got} vs ${want}`);
  // the rendered images still have those tones (src/glyphs.py preview(), resized by src/site_assets.py)
  assert.match(read("src/glyphs.py"), /"lineage-%s\.png" % lid\), allp, 23\.0, \(211, 183, 167\), \(90, 62, 20\)/);
});

// --- the first paint -------------------------------------------------------------------------------------------------
const storage = o => ({ getItem: k => (k in o ? o[k] : null), setItem() {}, removeItem() {} });
const page = () => {
  const props = {}, attrs = {}, root = { className: "", style: { setProperty: (k, v) => { props[k] = v; } },
    classList: { contains: c => root.className.split(/\s+/).includes(c) }, setAttribute: (k, v) => { attrs[k] = v; } };
  return { root, props, attrs };
};
// the inline script in a page's head, run as the browser would
function head(file, store) {
  const html = read(file), src = html.match(/<script id="xq-look">([\s\S]*?)<\/script>/)[1];
  const { root, props, attrs } = page(), win = {};
  new Function("localStorage", "document", "window", src)(storage(store), { documentElement: root }, win);
  const out = { cls: root.className.trim().split(/\s+/).filter(Boolean).sort(), props, defs: win.XQ_DEFS || null };
  if (attrs["data-theme"]) out.theme = attrs["data-theme"];
  return out;
}

test("each page's head applies the cached look before the first paint, and only the look of the design saved", () => {
  const look = D.resolve(STRONG, STUDIO, CATALOGUE), json = JSON.stringify(look);
  // every page, so the chrome and the mode are right from the first paint wherever a reader lands
  const pages = ["index", "guide", "learn-pieces", "learn-reading", "learn-strategy", "learn-talk", "play", "print", "studio", "sources", "rules-card"];
  const srcs = [...pages.flatMap(f => [`docs/${f}.html`, `docs/zh-hant/${f}.html`, `docs/zh-hans/${f}.html`, `docs/yue/${f}.html`]), "docs/404.html"]
    .map(f => (read(f).match(/<script id="xq-look">[\s\S]*?<\/script>/) || [f])[0]);
  assert.equal(new Set(srcs).size, 1, "the same script on every page");
  const themed = head("docs/guide.html", { "xq-studio": STRONG.replace("red-horse", "board"), "xq-look": json });
  assert.deepEqual(themed.cls, ["xq-mat-basic", "xq-saved", "xq-theme", "xq-tops-black", "xq-tops-red"]);
  assert.deepEqual(themed.props, look.vars);
  assert.equal(themed.defs, look.defs);
  // the look the version before cached (a returning reader's): painted at once, with the two tokens it lacks filled from
  // what it has, as design.js carried() does, so nothing flashes in the site's own colors before design.js reads it again
  const older = { ...look, v: D.PREVIOUS, vars: Object.fromEntries(Object.entries(look.vars).filter(([k]) => !["--on-face-prose", "--face-rubbing"].includes(k))) };
  const prev = head("docs/guide.html", { "xq-studio": STRONG, "xq-look": JSON.stringify(older) });
  assert.deepEqual(prev.cls, themed.cls);
  assert.deepEqual(prev.props, D.carried(older).vars);
  assert.equal(prev.props["--on-face-prose"], look.vars["--on-face"]);
  assert.match(prev.props["--face-rubbing"], /^color-mix\(in oklab,#[0-9A-F]{6} 9%,#[0-9A-F]{6}\)$/);
  // the reader chose "Show the original": the note stays (to turn it back), nothing else
  const orig = head("docs/guide.html", { "xq-studio": STRONG, "xq-look": json, "xq-original": "1" });
  assert.deepEqual([orig.cls, orig.props, orig.defs], [["xq-orig", "xq-saved"], {}, null]);
  // no design, a look for another design, an old look, a corrupt look, the default design: nothing at all
  const none = [{}, { "xq-look": json }, { "xq-studio": DEFAULT, "xq-look": json }, { "xq-studio": STRONG, "xq-look": json.replace(`"v":${D.VERSION}`, `"v":${D.PREVIOUS - 1}`) },
    { "xq-studio": STRONG, "xq-look": "{not json" }, { "xq-studio": DEFAULT, "xq-look": JSON.stringify(D.resolve(DEFAULT, STUDIO, CATALOGUE)) }];
  for (const s of none) assert.deepEqual(head("docs/index.html", s), { cls: [], props: {}, defs: null }, JSON.stringify(s).slice(0, 60));
  // the reader's light or dark, before the first paint, with or without a design; anything else is the system's
  assert.equal(head("docs/sources.html", { "xq-mode": "dark" }).theme, "dark");
  assert.equal(head("docs/404.html", { "xq-mode": "light", "xq-studio": STRONG, "xq-look": json }).theme, "light");
  for (const m of [null, "", "sepia"]) assert.equal(head("docs/studio.html", m === null ? {} : { "xq-mode": m }).theme, undefined);
  // a storage that throws (blocked site data) is no design either
  const { root } = page();
  new Function("localStorage", "document", "window", read("docs/guide.html").match(/<script id="xq-look">([\s\S]*?)<\/script>/)[1])(
    { getItem() { throw new Error("blocked"); } }, { documentElement: root }, {});
  assert.equal(root.className, "");
});

test("a reader who has only opened the studio (its first theme saved) needs nothing more", async () => {
  globalThis.window = globalThis;
  globalThis.document ??= { documentElement: { dataset: {} } };
  globalThis.matchMedia ??= () => ({ matches: false });
  const { wanted } = await import("../docs/js/try-moves.js");
  const look = s => JSON.stringify(D.resolve(s, STUDIO, CATALOGUE));
  assert.equal(wanted(storage({})), false, "no design");
  assert.equal(wanted(storage({ "xq-studio": DEFAULT, "xq-look": look(DEFAULT) })), false, "the first theme, its look cached");
  assert.equal(wanted(storage({ "xq-studio": DEFAULT.replace("view=board", "view=set"), "xq-look": look(DEFAULT) })), false, "another view of it");
  assert.equal(wanted(storage({ "xq-studio": DEFAULT })), true, "the first theme, not read yet");
  assert.equal(wanted(storage({ "xq-studio": STRONG, "xq-look": look(STRONG) })), true, "a design of the reader's own");
  assert.equal(wanted(storage({ "xq-studio": STRONG, "xq-look": look(DEFAULT) })), true, "a design whose look isn't cached yet");
  assert.equal(wanted(storage({ "xq-studio": DEFAULT + "&off=river", "xq-look": look(DEFAULT) })), true);
  assert.equal(wanted({ getItem() { throw new Error("blocked"); } }), false);
});

test("try-moves.js applies the same cached look for a page without the head script", async () => {
  globalThis.window = globalThis;
  globalThis.document ??= { documentElement: { dataset: {} } };
  globalThis.matchMedia ??= () => ({ matches: false });
  const { lookNow } = await import("../docs/js/try-moves.js");
  const look = D.resolve(STRONG, STUDIO, CATALOGUE), json = JSON.stringify(look);
  for (const store of [{ "xq-studio": STRONG, "xq-look": json }, { "xq-studio": STRONG, "xq-look": json, "xq-original": "1" }, {},
    { "xq-studio": DEFAULT, "xq-look": json }, { "xq-studio": STRONG, "xq-look": "{" }]) {
    const { root, props } = page();
    let inserted = null;
    const win = { document: { getElementById: () => null, body: { insertAdjacentHTML: (_, h) => { inserted = h; } } } };
    lookNow(storage(store), root, win);
    const h = head("docs/guide.html", store);
    assert.deepEqual(root.className.trim().split(/\s+/).filter(Boolean).sort(), h.cls, JSON.stringify(store).slice(0, 50));
    assert.deepEqual(props, h.props);
    assert.equal(inserted, h.defs);
  }
});

test("a reader without a design loads nothing more: design.js only when one is saved", () => {
  const tm = read("docs/js/try-moves.js");
  assert.doesNotMatch(tm, /^\s*import\b[^(]*from\s*"\.\/design\.js/m, "try-moves.js imports design.js statically");
  // the rule is js/saved.js's, the store's one reader (a few lines, which every page loads)
  assert.match(tm, /^import \{[^}]*\bwanted\b[^}]*\} from "\.\/saved\.js\?v=[0-9a-f]{10}";$/m);
  // one dynamic import, run with a design saved, or once the studio saves one in another tab
  assert.equal(tm.match(/import\("\.\/design\.js/g).length, 1);
  assert.match(tm, /const withDesign = \(\) => import\("\.\/design\.js\?v=[0-9a-f]{10}"\)/);
  assert.deepEqual(tm.match(/withDesign\(\)/g).length, 2);
  assert.match(tm, /if \(wanted\(\)\) \{[^}]*?withDesign\(\)/);
  assert.match(tm, /const first = onChange\(\(\) => \{ if \(wanted\(\)\) \{ removeEventListener\("storage", first\); withDesign\(\); \} \}\);/);
  // the landing page's story: the same, and otherwise only for the live set's models (which load on a fast line alone)
  const st = read("docs/js/story.js");
  assert.deepEqual([...st.matchAll(/^\s*import\b.*from\s*"\.\/([\w-]+\.js)/gm)].map(m => m[1]), ["saved.js"], "story.js imports nothing statically but the store's reader");
  assert.equal(st.match(/import\("\.\/design\.js/g).length, 1);
  assert.match(st, /const design = \(\) => import\("\.\/design\.js\?v=[0-9a-f]{10}"\);/);
  assert.match(st, /if \(wanted\(\)\) begin\(\)/);
  assert.match(st, /const first = onChange\(\(\) => \{ if \(wanted\(\)\) \{ removeEventListener\("storage", first\); begin\(\)/);
  // one rule: a design is wanted unless none is saved or its cached look is the site's own; no module keeps its own
  for (const f of ["docs/js/try-moves.js", "docs/js/story.js", "docs/js/bar.js"]) {
    assert.doesNotMatch(read(f), /const wanted = /, f);
    assert.match(read(f), /import \{[^}]*\bwanted\b[^}]*\} from "\.\/saved\.js/, f);
  }
  assert.match(read("docs/js/bar.js"), /^if \(wanted\(\)\) design\(\)\.then\(D => D\.start\(\)\)/m, "the bar's, which reads a design's look afresh on every page");
  // every importer names it by the same stamp, so a page never runs two copies
  const stamps = ["docs/js/try-moves.js", "docs/js/story.js", "docs/js/studio.js", "docs/js/play3d.js", "docs/js/bar.js", "docs/js/renders.js",
    "docs/js/loops.js"].map(f => read(f).match(/\.\/design\.js\?v=([0-9a-f]{10})/)[1]);
  assert.equal(new Set(stamps).size, 1, stamps.join(" "));
  // design.js does nothing on import, and never reaches for three.js
  const src = read("docs/js/design.js");
  assert.doesNotMatch(src, /from\s+"three|^(start|refresh|paint|addEventListener|document|window)\b/m);
});

test("without a design the boards are the studio's first theme, as the 3D board shows it", () => {
  const L = D.defaultLook(STUDIO, CATALOGUE);
  // every custom property a board's color comes from falls back to the first theme's role
  for (const f of ["docs/css/guide.css", "docs/css/play.css"]) {
    for (const m of read(f).matchAll(/var\((--xq-[a-z0-9-]+),((?:[^()]|\([^()]*\))*)\)/g)) {
      if (m[2].trim().startsWith("var(")) continue;  // a UI fallback of its own (the guide board's focus ring)
      assert.equal(m[2].toLowerCase(), L.vars[m[1]].toLowerCase(), `${f}: ${m[0]}`);
    }
  }
  // and the first theme's lineage filter is in the markup of the pages that show tiles
  const tiled = ["guide", "learn-pieces", "learn-reading", "learn-strategy", "learn-talk", "index"];
  for (const f of tiled) assert.ok(read(`docs/${f}.html`).includes(L.defs0), f);
  // (the Chinese pages are written by BeautifulSoup, which sorts attributes and lower-cases the SVG names, as HTML allows)
  for (const f of tiled.flatMap(f => [`docs/zh-hant/${f}.html`, `docs/zh-hans/${f}.html`, `docs/yue/${f}.html`])) {
    const html = read(f);
    assert.match(html, /<svg [^>]*id="xq-defs0"/, f);
    for (const m of L.defs0.matchAll(/<filter id="([^"]+)"[^>]*><feColorMatrix type="matrix" values="([^"]+)"/g)) {
      assert.ok(html.includes(`id="${m[1]}"`) && html.includes(`values="${m[2]}"`), `${f}: ${m[1]}`);
    }
  }
  // the theme's own rules only ever apply under the root's classes, which only a saved design sets
  const css = read("docs/css/guide.css") + read("docs/css/site.css") + read("docs/css/play.css");
  for (const m of css.matchAll(/^([^{}]*(?:filter:url\(#xq-(?!top0-)|xq-no-)[^{}]*)\{/gm)) assert.match(m[1], /^\.xq-(theme|no-river|tops-red|tops-black|tiles) /, m[1]);
  // a piece on a board is its disc, its glyph (data/tops.svg, or a set's sheet where the piece names one: the studio's)
  // and its rim, on every board alike
  const tm = read("docs/js/try-moves.js"), ui = read("docs/js/board-ui.js"), play = read("docs/js/play.js"), guide = read("docs/learn-pieces.html");
  assert.match(read("docs/js/piece.js"), /export const piece = \(p, cx = 0, cy = 0, \.\.\.rest\) => \{[\s\S]*?`<circle class="disc \$\{p\.side\}"[\s\S]*?<use class="glyph \$\{p\.side\}" href="\$\{SHEETS\[own \|\| drawn\]\}#\$\{topId\(p\)\}"[\s\S]*?\$\{rim\(p, cx, cy\)\}`;/);
  assert.match(tm, /^import \{ MM, PIECE, TOPS, icon, piece, rim, topId \} from "\.\/piece\.js\?v=[0-9a-f]{10}";$/m);
  assert.match(ui, /const img = piece\(p\);/, "the board to try's pieces (board-ui.js mount())");
  assert.match(play, /g\.innerHTML = piece\(p\);/);
  assert.match(guide, /\$\{M\.piece\(\{ side: k, kind: id \}, X\(i\), Y\(j\)\)\}/);
  assert.doesNotMatch(tm + ui + play + guide + read("docs/index.html"), /<image href/, "no board draws a top as an image");
});

test("a 2D board's every role is the 3D board's material for the same slot, for every design", () => {
  // the 3D board's colors are board3d.js readDesign()'s (play3d.js), the 2D board's are resolve()'s custom properties,
  // or defaultLook()'s without a design (a piece's disc, glyph and rim among them); the browser measures the same
  const PALE = hash(["10104", "10100", "10101"], ["13405", "10401", "10205"], ["10604", "11602", "10100"]);
  const DARK = hash(["10105", "10101", "13405"], ["10200", "11100", "10101"], ["10103", "10101", "13405"]);
  for (const [name, s] of [["none", null], ["default", DEFAULT], ["default, numbers off", DEFAULT + "&off=numbers"], ["pale", PALE], ["dark", DARK]]) {
    const three = readDesign(s, STUDIO, CATALOGUE).slots, look = D.resolve(s, STUDIO, CATALOGUE), L = D.defaultLook(STUDIO, CATALOGUE);
    const v = look.colours ? look.vars : L.vars;
    const two = {
      field: v["--xq-field"], frame: v["--xq-body"], lines: v["--xq-line"],
      "red disc": v["--xq-red-disc"], "red glyph": v["--xq-red-glyph"], "red rim": v["--xq-red-body"],
      "black disc": v["--xq-black-disc"], "black glyph": v["--xq-black-glyph"], "black rim": v["--xq-black-body"],
    };
    const want = { field: three.board[1].hex, frame: three.board[0].hex, lines: three.board[2].hex, "red disc": three.red[1].hex, "red glyph": three.red[2].hex,
      "red rim": three.red[0].hex, "black disc": three.black[1].hex, "black glyph": three.black[2].hex, "black rim": three.black[0].hex };
    for (const k of Object.keys(want)) assert.equal(two[k].toUpperCase(), want[k].toUpperCase(), `${name}: ${k}`);
  }
});
