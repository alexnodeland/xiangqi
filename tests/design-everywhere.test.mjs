// The reader's design on every surface of the site (Alex, 2026-12-04: "all the design page changes should be reflected
// in all tabs, including on the play page"): its colors, the inscriptions it leaves off, the characters on its tops, and
// the script of its board's words (the river, the palace and the table talk: Mixed as released, or one language).
// tests/design-surfaces.json is the audit, a row per surface and a value per setting (yes; by design, with its reason;
// not seen there; or a still, which a set of tops can't reach); each "yes" is checked here by the mechanism that makes
// it so, read from the surface's own files. Then the 2D tops per set (js/piece.js) and the 3D swap (js/tops.js
// applier(), which js/tops3d.js gives each form's geometry). `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { SETS, applier, formsFor, swaps, topsUnder } from "../docs/js/tops.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const AUDIT = JSON.parse(read("tests/design-surfaces.json"));
const STUDIO = JSON.parse(read("docs/data/studio.json")), TOPS = STUDIO.tops.sets;
const IDS = Object.keys(TOPS.oldest);
const SETTINGS = ["colors", "off", "tops", "script"];
const storage = o => ({ getItem: k => (k in o ? o[k] : null), setItem() {}, removeItem() {} });
const FIRST = "board=11800.10802.10201&red=10801.10201.10101&black=10801.10101.10201";

// how each setting reaches a surface, by the mechanism its row names, read from the surface's own files; each returns
// what is missing, or "" for nothing
const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/<!--[\s\S]*?-->/g, "");
const has = (files, re) => files.some(f => re.test(strip(read(f))));
const MECH = {
  // a piece drawn in 2D: piece.js piece() or icon(), in the reader's set (only the studio's name one of their own: below)
  "piece.js": files => has(files, /\b(?:piece|icon)\(/) ? "" : "draws no piece through piece.js",
  // Learn's card: its piece through piece.js, and its Top line naming what the reader's set carries
  "top-line": files => has(files, /\bicon\(/) && has(files, /const topLine = \(p, k\) =>/) ? "" : "no piece or no Top line",
  // the markup's own pieces (a page's <use class="glyph">), turned by piece.js, which the bar loads for a set the head marked
  markup: files => has(files, /<use class="glyph (?:red|black)"/) && /if \(root\.dataset\.tops\) followTops\(\);/.test(read("docs/js/bar.js")) ? "" : "no glyph in the markup, or nothing turns it",
  // the 2D roles as CSS custom properties, on a board's parts or a piece's (guide.css, site.css)
  "css-roles": files => has(files, /\b(?:piece|icon|grid)\(/) ? "" : "no part the roles color",
  // the face's inscriptions left off: a 2D board (grid()), whose face's parts the root's xq-no-<id> hides
  "face-classes": files => has(files, /\bgrid\(/) && /\.xq-no-river /.test(read("docs/css/guide.css") + read("docs/css/site.css") + read("docs/css/play.css")) ? "" : "draws no board",
  // a lineage tile, recolored by the design's filter (xq-tiles)
  tiles: files => has(files, /class="xq-lin"/) ? "" : "no tile",
  // the page's tokens (the chrome every design sets: design.js chrome())
  tokens: files => has(files, /var\(--|tokens\(|class="|<span/) ? "" : "no tokens",
  // the sides' words: the first theme's (white, black) only where it shows
  said: files => has(files, /class="said said-own"/) && has(files, /:root\.xq-theme:not\(\.xq-orig\) \.said-first\{display:none!important\}/) ? "" : "words for the first theme's tops alone",
  // a 3D scene: the design's materials, its inscriptions left off, and its set
  mats: files => has(files, /\bmats\b|readDesign\(/) ? "" : "no materials from the design",
  meshSlot: files => has(files, /meshSlot\([^)]*\boff\b|meshSlot\(o\.name, studio, design\.off\)|off: L\.off/) ? "" : "no inscription left off",
  tops3d: files => has(files, /tops: L\.tops|prepare\(/) ? "" : "no set put on the tops",
  // a still recolored from its passes (js/renders.js), which carry the inscriptions' masks
  renders: files => has(files, /data-render="/) ? "" : "no still marked data-render",
  // a still drawn again in each set (src/story_posters.py --tops), every file there
  "stills-per-set": files => {
    const pages = files.filter(f => f.endsWith(".html")), miss = [];
    let n = 0;
    for (const f of pages) for (const m of read(f).matchAll(/<img (?:data-)?src="(img\/[^"]+\.webp)" data-sets="([a-z ]+)"/g)) {
      n++;
      for (const set of m[2].split(" ")) {
        const p = m[1].replace(/([^/]+\.webp)$/, `${set}/$1`), shot = m[1].replace(/^img\/(story|obj)\/(.+)\.webp$/, (_, d, x) => `${d === "story" ? "story-" : "obj-"}${x}`);
        try { read("docs/" + p); } catch (e) { miss.push(p); }
        // its two masks for the recolored still (none for the mid-sweep state, which no design recolors)
        if (!/s5\.webp$/.test(m[1])) for (const g of ["red", "black"]) try { read(`docs/renders/${shot}/${set}/slots-${g}.webp`); } catch (e) { miss.push(`${shot}/${set}/slots-${g}`); }
      }
    }
    return !n ? "no still drawn in each set" : miss.length ? "missing " + miss.join(", ") : "";
  },
  // a Blender still with a top in sight, drawn again in the reader's set by the live renderer (js/standins.js): every
  // still on the row's pages either names its stand-in (data-stand, a shot of loops.js STANDINS) or is listed as showing
  // no top (the row's topless, each with why); and js/build.js loads the stand-ins for another set alone
  "stand-ins": (files, row) => {
    const loops = read("docs/js/loops.js"), miss = [];
    let n = 0;
    for (const f of files.filter(f => f.endsWith(".html"))) for (const m of strip(read(f)).matchAll(/<(?:img|video)\b[^>]*>/g)) {
      const render = (m[0].match(/data-render="([^"]+)"/) || [])[1], stand = (m[0].match(/data-stand="([^"]+)"/) || [])[1];
      if (!render || / data-sets="/.test(m[0])) continue;  // (a still drawn in each set already: stills-per-set)
      if (stand) {
        n++;
        if (!new RegExp(`^  "${stand}": `, "m").test(loops)) miss.push(`${stand}: no stand-in in loops.js (STANDINS, or the loop it plays)`);
      } else if (!(row.topless && row.topless[render] && row.topless[render].length > 12)) miss.push(`${render}: neither a stand-in nor a still with no top (topless)`);
    }
    if (!n) return "no stand-in";
    if (!/if \(readerSet\(\) !== "oldest"\) stand\(\);/.test(read("docs/js/build.js"))) miss.push("build.js doesn't load the stand-ins for another set");
    if (!/stand\(canvas, \{[^}]*tops: set \}\)/.test(read("docs/js/standins.js"))) miss.push("standins.js draws no stand-in in the set");
    return miss.join("; ");
  },
  // the print files, remade in the design (js/remake.js: colors, inscriptions, tops): each print the row names (prints)
  // is one build.js gives the design for (REMADE) and remake.js has a base file for (FILES)
  remake: (files, row) => {
    if (!has(files, /remake\(/) || !/retop|tops/.test(read("docs/js/remake.js"))) return "no remake";
    if (!(row.prints || []).length) return "names no print it remakes";
    const build = strip(read("docs/js/build.js")), remake = strip(read("docs/js/remake.js"));
    return row.prints.filter(f => !build.includes(`"${f}": "`) || !remake.includes(`file: "${f.replace(/\.3mf$/, "")}"`))
      .map(f => `${f} isn't remade (build.js REMADE, remake.js FILES)`).join("; ");
  },
  // a design's swatch (My designs, the look chip): drawn from that design's own materials (design.js materials())
  swatch: files => has(files, /\bswatch\(/) && has(files, /\bmaterials\(/) ? "" : "no swatch from a design's materials",
  // the studio: the design being made, on every part
  studio: files => has(files, /tops: topsSet\(\)/) && has(files, /T3\.prepare\(/) ? "" : "the studio's pieces don't take its set",
  // --- the script of the board's words (js/saved.js readerScript(), the look's xq-script-<id>) ---
  // a 2D board (grid()) draws its words from the script's sheet (try-moves.js faceHref()) and turns them when it changes
  "face-script": files => {
    const tm = strip(read("docs/js/try-moves.js"));
    if (!has(files, /\bgrid\(/)) return "draws no board";
    if (!/script = scriptNow\(\), face = \["field", \.\.\.FACE\]\.map\(f => `<use class="\$\{f\}" href="\$\{faceHref\(f, script\)\}"\/>`\)/.test(tm)) return "grid() draws no script";
    return /turnFace\(script\);/.test(tm) && /attributeFilter: \["class"\]/.test(tm) ? "" : "nothing turns a board's words";
  },
  // a 3D scene puts the reader's script on its board (js/script3d.js), before its first frame
  script3d: files => has(files, /script: L\.script|prepareScript\(readerScript\(\), studio\)|prepareScript\(script, studio\)/) ? "" : "no script on the board",
  // the studio: its stage, its poster and its radios, the design being made
  "studio-script": files => has(files, /S3\.prepare\(s, studio\)/) && has(files, /function posterWords\(\)/) &&
    /<input type="radio" name="script" value="mixed" checked>/.test(read("docs/studio.html")) ? "" : "the studio doesn't show its script",
  // the print files: the board's and the hinge test's words and field swapped for the script's (js/threemf.js rescript())
  "remake-script": (files, row) => {
    if (!has(files, /remake\(/) || !/fileOf\(design\.script, f\.face\)/.test(read("docs/js/remake.js"))) return "no script in the remake";
    if (!/export function rescript\(entries, file\)/.test(read("docs/js/threemf.js"))) return "no rescript()";
    return (row.prints || []).some(f => /board|hinge/.test(f)) ? "" : "names no print of the board";
  },
  // the Build page's case loops: the live object (story.js stand()) comes in the reader's script, even where it would
  // otherwise stay its still (reduced motion, a slow line); and each still with the board's face in sight (the flyover,
  // the settling set) is drawn again in it (js/standins.js), so a loop held, or not the one playing, never shows Mixed
  "objects-live": () => {
    const story = strip(read("docs/js/story.js")), page = read("docs/build-case.html");
    if (!(/readerScript\(\) !== "mixed"\) && !!el\.querySelector\("\.poster img"\)/.test(story) && /script: L\.script, tops: L\.tops \}\);\n\s*if \(my !== tok\)/.test(story))) return "the live objects don't take the script";
    return ["flyover", "assemble"].every(s => page.includes(`data-render="obj-${s}" data-stand="loop-${s}" data-face>`) &&
      new RegExp(`^  "loop-${s}": \\{ \\.\\.\\.SHOTS\\.${s}, key: `, "m").test(read("docs/js/loops.js"))) ? "" : "a loop's still isn't drawn in the script";
  },
  // a Blender still with the board's face in sight (data-face), drawn again in the reader's script by the live renderer
  // (js/standins.js): every still on the row's pages either does, or is listed with why it needn't (unscripted)
  "stand-ins-script": (files, row) => {
    const loops = read("docs/js/loops.js"), miss = [];
    let n = 0;
    for (const f of files.filter(f => f.endsWith(".html"))) for (const m of strip(read(f)).matchAll(/<(?:img|video)\b[^>]*>/g)) {
      const render = (m[0].match(/data-render="([^"]+)"/) || [])[1], stand = (m[0].match(/data-stand="([^"]+)"/) || [])[1];
      if (!render || render.startsWith("$")) continue;
      if (/ data-face\b/.test(m[0])) {
        n++;
        if (!stand || !new RegExp(`^  "${stand}": `, "m").test(loops)) miss.push(`${render}: its face in sight, and no stand-in`);
      } else if (!(row.unscripted && row.unscripted[render] && row.unscripted[render].length > 12)) miss.push(`${render}: neither a stand-in for the script nor unscripted`);
    }
    if (!n) return "no still of the face";
    if (!/if \(readerScript\(\) !== "mixed"\) stand\(\);/.test(read("docs/js/build.js"))) miss.push("build.js doesn't load the stand-ins for a script");
    if (!/stand\(canvas, \{[^}]*script, tops: set \}\)/.test(read("docs/js/standins.js"))) miss.push("standins.js draws no stand-in in the script");
    return miss.join("; ");
  },
};
// every way the site draws the set, a piece, a top or the board; each one found must be a registered surface's
const ENTRIES = {
  piece2d: /\bimport\s*\{[^}]*\b(?:piece|icon)\b[^}]*\}\s*from\s*"\.\/(?:piece|try-moves)\.js|import\("\.\/" \+ R \+ "js\/(?:piece|try-moves)\.js|\b(?:TM|M|P)\.(?:piece|icon)\(/,
  markup: /<use class="glyph (?:red|black)"/,
  board2d: /\b(?:M\.)?grid\(\)|\bgrid\((?:true|turned|flip|[a-z.]+ === "black")/,
  stand: /\b(?:stand|loop)\(canvas, \{|\.take\(el, \{/,
  scene3d: /models\/\$\{|`\$\{ROOT\}models\/|models\/pauses\.glb|"models\/"/,
  still: /data-render="|img\/story\/|img\/obj\/|<img[^>]*src="img\/(?!icon)/,
  lineage: /img\/lineage\//,
  diagram: /\bM\.diagram\(|\bdiagram\(g\b/,
};
const SITE = [...readdirSync(new URL("../docs/js/", import.meta.url)).filter(f => f.endsWith(".js")).map(f => "docs/js/" + f),
  ...readdirSync(new URL("../docs/", import.meta.url)).filter(f => f.endsWith(".html")).map(f => "docs/" + f)];

test("the registry: every surface, every setting, each value one of the four, and every yes made so by its mechanism", () => {
  const VALUES = ["yes", "by design", "not seen", "still"];
  assert.ok(AUDIT.surfaces.length >= 25);
  for (const row of AUDIT.surfaces) {
    for (const k of SETTINGS) {
      const v = row[k];
      assert.ok(v && VALUES.includes(v.is), `${row.surface}: ${k} ${JSON.stringify(v)}`);
      assert.equal(row.before && typeof row.before[k], "string", `${row.surface}: what ${k} was before`);
      if (v.is !== "yes") { assert.ok(v.why && v.why.length > 12, `${row.surface}: ${k} says why`); continue; }
      assert.ok(MECH[v.by], `${row.surface}: ${k} by ${v.by}`);
      const why = MECH[v.by](row.files, row);
      assert.equal(why, "", `${row.surface}: ${k} by ${v.by}: ${why}`);
    }
    for (const f of row.files) read(f);  // every file named is there
  }
  // the surfaces the brief named, each with a row
  const named = AUDIT.surfaces.map(r => r.surface).join("\n");
  for (const s of ["home: the stills", "home: the live set", "home: the set in hand", "Learn: the pieces' tray", "Learn: a piece's card",
    "Learn: a piece's board to try", "Learn: the strategy board", "Learn: reading a move", "Learn: Table talk", "the piece card", "the character card",
    "Play 2D: the board", "Play 2D: the captured pieces", "Play: the ending", "Play: the review", "Play 3D",
    "Play: the full layout", "Play's app: its Home Screen icon", "Design", "Build: the print cards",
    "Build: the explode", "Build: the pause figures", "Build: the case's loops", "the rules card", "404", "the look chip"]) {
    assert.ok(named.includes(s), s);
  }
});

test("the gate: every place the site draws the set, a piece, a top or the board is a registered surface", () => {
  const listed = new Set(AUDIT.surfaces.flatMap(r => r.entries.map(([f, k]) => `${f} ${k}`)));
  const found = new Set();
  for (const f of SITE) {
    const src = strip(read(f));
    for (const [k, re] of Object.entries(ENTRIES)) if (re.test(src)) found.add(`${f} ${k}`);
  }
  for (const e of found) assert.ok(listed.has(e), `${e}: draws the set outside a registered surface (tests/design-surfaces.json)`);
  for (const e of listed) assert.ok(found.has(e), `${e}: registered, but no longer drawn there`);
});

test("one source of truth: no script or page reads the design from the store but js/saved.js", () => {
  // (the two that can import nothing keep a copy of its rules, held to them: each page's head script, below, and
  // terms.js's renders loader, a classic script that must hold a loop's video back before it can download)
  // (and the reader's list of designs, "xq-designs", My designs: saved.js designs(), which no copy keeps)
  const KEYS = /getItem\(\s*(?:"xq-(?:studio|look|original|own|designs)"|STORE|LOOK|ORIGINAL|OWN|DESIGNS)\s*\)/;
  for (const f of SITE) {
    if (f === "docs/js/saved.js") continue;
    let src = strip(read(f));
    if (f.endsWith(".html")) src = src.replace(/<script id="xq-look">[\s\S]*?<\/script>/, "");
    if (f === "docs/js/terms.js") src = src.replace(/const own = \(\) => \{[\s\S]*?\n {2}\};/, "");
    assert.doesNotMatch(src, KEYS, `${f} reads the design on its own: read it through js/saved.js`);
    // nor the list by any other road: its key named anywhere but saved.js, design.js (which writes it) and its tests
    if (f !== "docs/js/design.js") assert.doesNotMatch(src, /"xq-designs"|\bDESIGNS\b(?!\s*[,}])/, `${f} names My designs' key: read it through js/saved.js designs()`);
  }
  // even the head scripts, which copy saved.js's rules for the first paint, never read it: the list says which design
  // the site shows, and the site shows "xq-studio"
  for (const f of SITE.filter(f => f.endsWith(".html"))) assert.doesNotMatch(read(f), /xq-designs/, f);
  // and no script decides the set on the tops but saved.js (readerSet) and piece.js's mark of it
  for (const f of SITE.filter(f => f.endsWith(".js") && !/\/(saved|tops|piece)\.js$/.test(f))) {
    assert.doesNotMatch(strip(read(f)), /\.get\("tops"\)|tops=\(?bronze/, `${f} picks a set of tops on its own`);
  }
});

test("the copies that can import nothing keep saved.js's rules", async () => {
  globalThis.document = { documentElement: { dataset: {} } };
  const S = await import("../docs/js/saved.js");
  assert.deepEqual(S.TOPS_SETS, SETS);
  const D = await import("../docs/js/design.js");
  assert.equal(S.LOOK_V, D.VERSION);
  assert.equal(S.LOOK_PREV, D.PREVIOUS);
  const look = custom => JSON.stringify({ v: S.LOOK_V, key: `d=1&${FIRST}&off=river`, custom });
  const own = read("docs/js/terms.js").match(/const own = \(\) => \{([\s\S]*?)\n {2}\};/)[1];
  for (const store of [{}, { "xq-studio": `d=1&${FIRST}&off=river&view=board`, "xq-look": look(true) }, { "xq-studio": `d=1&${FIRST}&off=river`, "xq-look": look(false) },
    { "xq-studio": `d=1&${FIRST}&off=river`, "xq-look": look(true), "xq-original": "1" }, { "xq-studio": `d=1&${FIRST}`, "xq-look": look(true) },
    { "xq-studio": `d=1&${FIRST}&off=river`, "xq-look": "{" }]) {
    globalThis.localStorage = storage(store);
    assert.equal(new Function(own)(), S.custom(storage(store)), JSON.stringify(store).slice(0, 80));
  }
  delete globalThis.localStorage;
  delete globalThis.document;
});

test("every 2D piece is drawn in the reader's set: only the studio names a set of its own", () => {
  const js = readdirSync(new URL("../docs/js/", import.meta.url)).filter(f => f.endsWith(".js")).map(f => "docs/js/" + f);
  const pages = readdirSync(new URL("../docs/", import.meta.url)).filter(f => f.endsWith(".html")).map(f => "docs/" + f);
  for (const f of [...js, ...pages]) {
    const src = strip(read(f)), named = [...src.matchAll(/\b(?:piece|icon)\(\{[^}]*\btops\s*:/g)];
    if (f !== "docs/js/studio.js") assert.equal(named.length, 0, `${f} names a set of tops for a piece`);
  }
  // and the studio's are the design being made (its own set, data-set: never turned by the reader's saved one)
  assert.match(read("docs/js/studio.js"), /icon\(\{ side[^}]*tops: topsSet\(\) \}\)/);
});

test("the 2D tops per set: each sheet holds all fourteen tops, a page drawn in a set draws every piece from its sheet", async () => {
  for (const [set, file] of [["oldest", "tops.svg"], ["bronze", "tops-bronze.svg"], ["seal", "tops-seal.svg"], ["modern", "tops-modern.svg"]]) {
    const sheet = read("docs/data/" + file);
    for (const id of IDS) assert.match(sheet, new RegExp(`<g id="${id}">`), `${set}: ${id}`);
  }
  // a page whose head marked a set (data-tops) draws in it from the first piece; a piece naming its own keeps it
  globalThis.window ??= globalThis;
  for (const set of SETS) {
    globalThis.document = { documentElement: { dataset: set === "oldest" ? {} : { tops: set } } };
    const P = await import(`../docs/js/piece.js?${set}`);
    assert.equal(P.topsNow(), set);
    const pc = P.piece({ side: "red", kind: "cannon" }, 60, 118);
    assert.ok(pc.includes(`href="${P.SHEETS[set]}#red-canon"`), `${set}: ${pc}`);
    assert.doesNotMatch(pc, /data-set/, "a piece in the reader's set is turned with it");
    assert.match(P.icon({ side: "black", kind: "general", tops: "oldest" }), /href="data\/tops\.svg\?v=[0-9a-f]{10}#black-general" data-set="oldest"/);
    // the glyphs turn in place: every one naming no set, its piece's id kept
    const uses = [`${P.SHEETS.oldest}#red-horse`, `../${P.SHEETS.seal}#black-canon`, `${P.SHEETS.modern}#red-general`].map(h => {
      const a = { href: h }; return { a, getAttribute: k => a[k], setAttribute: (k, v) => { a[k] = v; } };
    });
    const own = { a: { href: `${P.SHEETS.bronze}#red-horse`, "data-set": "bronze" } };
    P.turn(set, { querySelectorAll: q => (assert.equal(q, "use.glyph:not([data-set])"), uses) });
    assert.deepEqual(uses.map(u => u.a.href), ["red-horse", "black-canon", "red-general"].map(id => `${P.SHEETS[set]}#${id}`));
    assert.equal(own.a.href, `${P.SHEETS.bronze}#red-horse`);
  }
  delete globalThis.document;
});

test("the reader's set: the saved design's tops=, the oldest for none, an unknown one, or Show the original", async () => {
  const { readerSet, topsOf, inSet } = await import("../docs/js/saved.js");
  assert.equal(readerSet(storage({})), "oldest");
  assert.equal(readerSet(null), "oldest");
  assert.equal(readerSet(storage({ "xq-studio": `d=1&${FIRST}&tops=seal&view=board` })), "seal");
  assert.equal(readerSet(storage({ "xq-studio": `#d=1&${FIRST}&tops=modern` })), "modern");
  assert.equal(readerSet(storage({ "xq-studio": `d=1&${FIRST}&tops=gold` })), "oldest");
  assert.equal(readerSet(storage({ "xq-studio": `d=2&${FIRST}&tops=seal` })), "oldest");
  assert.equal(readerSet(storage({ "xq-studio": `d=1&${FIRST}&tops=seal`, "xq-original": "1" })), "oldest");
  assert.equal(readerSet({ getItem() { throw new Error("blocked"); } }), "oldest");
  assert.equal(topsOf(`d=1&${FIRST}&tops=bronze`), "bronze");
  // a still drawn in each set: its picture in the reader's, its own for the oldest or a set it isn't drawn in
  assert.equal(inSet("../img/story/s4.webp", "bronze seal modern", "seal"), "../img/story/seal/s4.webp");
  assert.equal(inSet("img/obj/flyover.webp", "bronze seal modern", "oldest"), "img/obj/flyover.webp");
  assert.equal(inSet("img/story/s0.webp", undefined, "seal"), "img/story/s0.webp");
});

test("each page's head marks the set before the first paint, and hides a glyph not yet in it", () => {
  const src = read("docs/play.html").match(/<script id="xq-look">([\s\S]*?)<\/script>/)[1];
  const run = store => {
    const attrs = {}, root = { className: "", style: { setProperty() {} }, classList: { contains: () => false }, setAttribute: (k, v) => { attrs[k] = v; } };
    new Function("localStorage", "document", "window", src)(storage(store), { documentElement: root }, {});
    return attrs["data-tops"];
  };
  for (const set of SETS.filter(s => s !== "oldest")) assert.equal(run({ "xq-studio": `d=1&${FIRST}&tops=${set}&view=board` }), set);
  for (const s of [{}, { "xq-studio": `d=1&${FIRST}` }, { "xq-studio": `d=1&${FIRST}&tops=oldest` }, { "xq-studio": `d=1&${FIRST}&tops=gold` },
    { "xq-studio": `d=2&${FIRST}&tops=seal` }, { "xq-studio": `d=1&${FIRST}&tops=seal`, "xq-original": "1" }]) assert.equal(run(s), undefined, JSON.stringify(s));
  // its list of sets is the studio's, less the oldest
  assert.deepEqual(src.match(/tops=\(([a-z|]+)\)/)[1].split("|"), SETS.filter(s => s !== "oldest"));
  assert.ok(read("docs/css/site.css").includes(':root[data-tops] use.glyph:not([data-set]):not([href*="tops-"]){visibility:hidden}'));
  // and the bar, on every page, loads piece.js for a page marked so (the look chip's generals are in the markup)
  const bar = read("docs/js/bar.js");
  assert.match(bar, /if \(root\.dataset\.tops\) followTops\(\);/);
  assert.match(bar, /const followTops = \(\) => import\("\.\/piece\.js\?v=[0-9a-f]{10}"\)/);
});

// a scene's tree, as three.js's Object3D has it: a node's children, a mesh's name and geometry
const node = (name, geometry, children = []) => ({ name, isMesh: !!geometry, geometry, children,
  traverse(fn) { fn(this); for (const c of this.children) c.traverse(fn); } });
const model = id => node("piece", null, ["body", "glyph", "disc", "text", "bottom"].map(p => node(`${id}-${p}`, { own: `${id}-${p}` })));

test("the 3D swap: a set's forms on every top it changes, the others their own, and back to the oldest", () => {
  const scene = node("scene", null, IDS.map(model));
  const own = new WeakMap(), formsOf = set => Object.fromEntries(formsFor(TOPS, set).map(f => [f, { glyph: { form: f, p: "glyph" }, disc: { form: f, p: "disc" } }]));
  const wearing = () => Object.fromEntries(IDS.map(id => { let g = null; scene.traverse(o => { if (o.name === `${id}-glyph`) g = o.geometry; }); return [id, g.form || "own"]; }));
  for (const set of ["seal", "modern", "bronze", "oldest", "seal"]) {
    const apply = applier(TOPS, set, formsOf(set), own), want = swaps(TOPS, set);
    apply(scene);
    assert.equal(apply.set, set);
    assert.deepEqual(wearing(), Object.fromEntries(IDS.map(id => [id, want[id] || "own"])), set);
    // the bodies, rims and sayings never change
    scene.traverse(o => { if (o.isMesh && !/-(glyph|disc)$/.test(o.name)) assert.equal(o.geometry.own, o.name); });
    assert.equal(apply(scene), 0, `${set}: applied twice, nothing more changes`);
  }
  // seal changes every top but black's general (將 is seal in the oldest set already); modern every one
  assert.deepEqual(Object.keys(swaps(TOPS, "seal")).sort(), IDS.filter(id => id !== "black-general").sort());
  assert.equal(Object.keys(swaps(TOPS, "modern")).length, 14);
  // a form not fetched (another object's) leaves its top as it was; the studio fetches only the tops it shows
  const one = node("stage", null, [model("red-horse")]);
  assert.deepEqual([...topsUnder(one)], ["red-horse"]);
  assert.deepEqual(formsFor(TOPS, "seal", topsUnder(one)), [swaps(TOPS, "seal")["red-horse"]]);
  applier(TOPS, "seal", {}, new WeakMap())(one);
  one.traverse(o => { if (o.isMesh) assert.equal(o.geometry.own, o.name); });
  // the oldest set fetches nothing
  assert.deepEqual(formsFor(TOPS, "oldest"), []);
});

test("every scene that draws a piece in 3D puts the reader's set on its tops, its forms in before the first frame", () => {
  const loops = read("docs/js/loops.js"), story = read("docs/js/story.js"), play3d = read("docs/js/play3d.js"), studio = read("docs/js/studio.js");
  const renders = read("docs/js/renders.js"), t3 = read("docs/js/tops3d.js");
  // stand() and loop() take the set and put it on before any frame is drawn (before stand()'s programs compile)
  for (const fn of ["stand", "loop"]) assert.match(loops, new RegExp(`export async function ${fn}\\(canvas, \\{[^}]*tops = "oldest" \\}\\)`), fn);
  const put = loops.indexOf("const topsOn = await prepare(tops, studio), swapped = topsOn(root);");
  assert.ok(put > 0 && put < loops.indexOf("r.compileAsync"), "stand(): the tops before the first frame");
  assert.ok(loops.includes("const swapped = (await prepare(tops, studio))(root);"), "loop(): the same");
  // every stand() the pages make passes it, from the reader's set; and builds again when it changes
  assert.equal((story.match(/await stand\(canvas, \{[^}]*tops: L\.tops \}\)/g) || []).length, 2);
  assert.match(story, /tops = readerSet\(\)/);
  assert.match(story, /addEventListener\("xqtops:change", \(\) => \{\s*if \(live && live\.tops === readerSet\(\)\) return;\s*designs\+\+;/);
  // and a change that comes while a set is being built builds it again, in the newest
  assert.match(story, /if \(mine !== designs\) \{ letGo\(\); return build\(\); \}/);
  assert.match(story, /if \(mine !== designs\) \{ again\(\); return; \}/);
  // the live loop (js/renders.js) and Play's 3D board, from the reader's set
  assert.match(renders, /m\.take\(el, \{[^}]*tops \}\)/);
  assert.match(loops, /export async function take\(v, \{[^}]*tops[^}]*\}\)/);
  assert.match(play3d, /let tops = await prepare\(readerSet\(\), studio\);/);
  assert.match(play3d, /tops\(o\);\n\s*scene\.add\(o\);/, "each piece placed");
  assert.match(play3d, /addEventListener\("xqtops:change", restyle\);/);
  // the studio's stage through the same module
  assert.match(studio, /T3\.prepare\(set, studio, root\)/);
  assert.doesNotMatch(studio, /function geoOf|function loadForm/);
  // one module makes the forms' geometry from their top faces alone (flush inlays: their walls and floor lie inside the
  // piece), and fetches nothing for the oldest set
  assert.match(t3, /T = all\.slice\(0, form\[part\]\.t\.length\)/);
  assert.match(read("docs/js/tops.js"), /for \(let k = 0; k < t\.length; k \+= 3\) \{\n\s*const \[a, b, c\] = \[t\[k\], t\[k \+ 1\], t\[k \+ 2\]\];\n\s*triangles\.push\(a, b, c\);/, "prism(): its top face first");
  assert.match(t3, /export async function prepare\(set, studio, only = null\)/);
  for (const f of ["play3d.js", "loops.js", "studio.js"]) assert.match(read("docs/js/" + f), /from "\.\/tops3d\.js\?v=[0-9a-f]{10}"/, f);
});

test("the story's live set and Build's objects keep the inscriptions a design leaves off, with the first theme's colors too", () => {
  // (before 2026-12-04 a design that only left inscriptions off had the first theme's set, every inscription on)
  const story = read("docs/js/story.js");
  assert.match(story, /if \(D\.state\.applied && D\.state\.design\) return \{ mats: D\.state\.materials \|\| first\(\), off: D\.state\.design\.off/);
});

test("Learn's card names what its top carries in the reader's set: the set's own words for the oldest", () => {
  const html = read("docs/learn-pieces.html");
  assert.match(html, /const topLine = \(p, k\) => \{/);
  assert.match(html, /<p class="sd-top">\$\{topLine\(p, k\)\}<\/p>/);
  // the studio's words for a script, which the studio's own top line uses
  for (const w of ["oracle-bone", "bronze", "seal", "regular-script"]) assert.ok(html.includes(`t("${w}")`) && read("docs/js/studio.js").includes(`t("${w}")`), w);
  assert.match(html, /addEventListener\("xqtops:change"/);
});
