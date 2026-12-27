// Build (docs/print.html, docs/build-pauses.html, docs/build-case.html: three chapters, each a page, and
// docs/css/build.css): what it draws is what the files are. The pauses chapter's
// measures (its LR) are the CAD scripts' (src/pieces.py, src/board.py; tests/pauses.test.mjs holds its drawing's cut to
// them), its pauses and every print's are the builds' pause
// heights, the kit's counts are the board's hardware, the spools are the release's filaments, every string its script
// builds has a translation, every moving picture has its pause, and its stylesheet takes its colors from the tokens.
// `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const LEARN = ["guide.html", "learn-pieces.html", "learn-reading.html", "learn-strategy.html", "learn-talk.html"];  // Learn's chapters, in order
const BUILD = ["print.html", "build-pauses.html", "build-case.html"];  // Build's chapters, in order
const [ORDER, PAUSES, CASE] = BUILD.map(p => read("docs/" + p)), CSS = read("docs/css/build.css");
const HTML = ORDER;  // the first chapter: the kit and the prints
const inline = h => h.slice(h.indexOf("<script>\n{"), h.indexOf("</script>", h.indexOf("<script>\n{")));
const SCRIPT = inline(PAUSES);  // the pauses' measures and the piece taken apart
const VIEWER = inline(CASE), BUILDJS = read("docs/js/build.js");

/** The numeric constants a FreeCAD script assigns at its top level (NAME = expr, or A, B = x, y), evaluated in order. */
function constants(file) {
  const scope = { math: Math, round: (x, n = 0) => +x.toFixed(n) };  // Python's round(x, n), for these values
  for (const line of read(file).split("\n")) {
    const m = line.match(/^([A-Z_][A-Z0-9_]*(?:, [A-Z_][A-Z0-9_]*)*) = ([^#]+?)\s*(?:#.*)?$/);
    if (!m) continue;
    const names = m[1].split(", "), expr = m[2].replace(/math\.sqrt/g, "Math.sqrt");
    try {
      const v = new Function(...Object.keys(scope), `return [${expr}];`)(...Object.values(scope));
      if (names.length === v.length && v.every(x => typeof x === "number")) names.forEach((n, i) => { scope[n] = v[i]; });
    } catch (e) { /* not a number: skip */ }
  }
  return scope;
}
const P = constants("src/pieces.py"), B = constants("src/board.py");
const LR = new Function(`return ${SCRIPT.match(/const LR = (\{[\s\S]*?\n\});/)[1]};`)();
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 0.006, `${what}: the page draws ${a}, the CAD says ${+b.toFixed(3)}`);

test("the pauses' measures are a piece as src/pieces.py makes it, printed top down", () => {
  const z = v => P.Z1 - v;  // print height: the top lies on the bed
  near(LR.piece.h, P.Z1 - P.Z0, "height");
  near(LR.piece.r, P.R_EQ, "radius");
  near(LR.piece.fillet, P.FILLET, "fillet");
  near(LR.piece.bulge, P.R_BARREL - Math.sqrt(P.R_BARREL ** 2 - (P.Z1 - P.Z0) ** 2 / 4), "the barrel's bulge");
  near(LR.piece.top[1], z(P.RECESS_Z), "the top's recess"); near(LR.piece.top[2], P.RECESS_R, "its radius");
  near(LR.piece.disc[0], z(P.WDISC_CEIL), "the disc pocket's floor"); near(LR.piece.disc[1], z(P.WDISC_FLOOR), "its mouth");
  near(LR.piece.disc[2], P.WDISC_D / 2, "its radius");
  near(LR.piece.mag[0], z(P.WDISC_FLOOR), "the magnet pocket"); near(LR.piece.mag[1], z(P.Z0 + P.BOTTOM_CAP), "its mouth");
  near(LR.piece.mag[2], P.POCKET_R, "its radius");
  // a 1/2-inch disc about 1 mm thick on its pocket's floor; a 4 x 6 magnet snapped onto it
  near(LR.piece.steel[0], LR.piece.disc[0], "the disc"); near(LR.piece.steel[2], 12.7 / 2, "the disc's radius");
  near(LR.piece.magnet[0], LR.piece.steel[1], "the magnet on the disc"); near(LR.piece.magnet[1] - LR.piece.magnet[0], 6, "the magnet's length");
  assert.ok(LR.piece.magnet[1] <= LR.piece.mag[1], "the magnet sealed under the cap");
});

test("the pauses' measures are the board's two halves as src/board.py makes them, printed face down", () => {
  const { lid, tray } = LR.board;
  near(LR.board.h, B.T, "a half's thickness"); near(LR.board.face, B.INLAY, "the face layer");
  near(lid.mag[0], B.LID_SKIN, "the lid's skin over a magnet"); near(lid.mag[1], B.LID_SKIN + B.LID_MAG_POCKET, "the lid pocket's mouth");
  near(lid.mag[2], B.LID_MAG_D / 2, "its radius");
  near(lid.magnet[0], lid.mag[0], "the lid's magnet on its pocket's floor"); near(lid.magnet[1] - lid.magnet[0], B.LID_MAG_L, "its length");
  assert.ok(lid.mag[0] >= LR.board.face - 1e-9, "the lid's magnets sit under the face layer, which stays whole");
  near(lid.floor, B.FLOOR_B, "the lid's floor"); near(lid.guide[1] - lid.guide[0], B.GUIDE_T, "the move guide's inlay");
  near(tray.mag[0], B.SKIN_A, "the skin over a board magnet"); near(tray.mag[1], B.SKIN_A + B.MAG_POCKET, "the magnet pocket's mouth");
  near(tray.mag[2], B.MAG_D / 2, "its radius");
  near(tray.well[0], B.T - B.WELL_D, "a well's floor"); near(tray.well[2], B.PITCH / Math.SQRT2 - B.WELL_R, "the well's edge from the point");
  near(tray.lineage[1] - tray.lineage[0], B.LINEAGE_T, "the lineage inlay");
  near(tray.magnet[0], tray.mag[0], "the magnet on its pocket's floor"); near(tray.magnet[1] - tray.magnet[0], B.MAG_L, "its length");
});

test("every pause the page names is a height the builds pause at", () => {
  const piece = [P.Z1 - P.WDISC_FLOOR, P.Z1 - (P.Z0 + P.BOTTOM_CAP)].map(v => +v.toFixed(2));
  const board = [B.LID_SKIN + B.LID_MAG_POCKET, B.SKIN_A + B.MAG_POCKET].map(v => +v.toFixed(2));
  assert.deepEqual(piece, [2.6, 8.6]); assert.deepEqual(board, [2.4, 7.6]);
  const said = [...PAUSES.matchAll(/<li data-what="(piece|board)" data-k="[a-z-]+" data-h="([\d.]+)"><b class="t">([\d.]+) mm<\/b>/g)];
  assert.deepEqual(said.filter(m => m[1] === "piece").map(m => +m[2]), piece);
  assert.deepEqual(said.filter(m => m[1] === "board").map(m => +m[2]), board);
  for (const m of said) assert.equal(m[2], m[3], "a stop's label is its height");
  // each print's own line: the pieces' files pause as a piece does, the board's as the board
  for (const [file, h] of [["xiangqi-coupon", piece], ["xiangqi-pieces-red", piece], ["xiangqi-pieces-black", piece], ["xiangqi-hinge-coupon", board], ["xiangqi-board", board]]) {
    const li = HTML.slice(HTML.indexOf(`data-file="${file}.3mf"`), HTML.indexOf("</li>", HTML.indexOf(`data-file="${file}.3mf"`)));
    assert.match(li, new RegExp(`<a href="build-pauses\\.html">${h[0]} and ${h[1]} mm</a>`), file);
  }
});

test("the kit's counts are the board's hardware", () => {
  const src = read("src/board.py");
  // the hardware board.py reports: numbers as written, and the counts it derives (a half's 45 points: nine files by
  // five ranks; a catch pair at each of CATCH_X)
  const derived = { 'len(BOARD["pts"])': 9 * 5, "2 * len(CATCH_X)": 2 * src.match(/^CATCH_X = \[([^\]]*)\]/m)[1].split(",").length };
  const at = src.indexOf('"hardware": {') + '"hardware": {'.length, block = src.slice(at, src.indexOf("}", at));
  const hw = Object.fromEntries([...block.matchAll(/"([a-z][^"]*)": ([^,}\n]+)/g)].map(m => [m[1], m[2].trim() in derived ? derived[m[2].trim()] : +m[2]]));
  const n = cls => +HTML.match(new RegExp(`<li class="${cls}">[\\s\\S]*?<p class="k-n">(\\d+)</p>`))[1];
  const of = start => Object.entries(hw).find(([k]) => k.startsWith(start))[1];
  assert.equal(n("k-mag"), of("board magnets 4x6") + of("catch magnets 4x6") + of("piece magnets 4x6"));
  assert.equal(n("k-thin"), of("lid magnets 4 x 1.6"));
  assert.equal(n("k-disc"), of("piece steel discs"));
  assert.equal(n("k-rod"), of("hinge pin"));
  assert.equal(n("k-bump"), of("rubber bumpers"));
  assert.ok(Object.values(hw).every(Number.isInteger) && Object.keys(hw).length === 7, "every piece of hardware counted");
});

test("the spools are the release's filaments: the studio's first theme, in Bambu's catalog", () => {
  const studio = JSON.parse(read("data/studio.json")), cat = JSON.parse(read("data/bambu-pla.json"));
  const hex = code => cat.colours.find(c => c.code === code).hex.toUpperCase(), t = studio.themes[0];
  const pla = Object.fromEntries([...CSS.matchAll(/--pla-([a-z]+):(#[0-9A-Fa-f]{6})/g)].map(m => [m[1], m[2].toUpperCase()]));
  assert.equal(pla.bronze, hex(t.red[0])); assert.equal(pla.beige, hex(t.red[1])); assert.equal(pla.latte, hex(t.board[0]));
  assert.equal(pla.cocoa, hex(t.board[1])); assert.equal(hex(t.board[2]), pla.beige, "the board's lines are the same Beige");
  // Black as every drawing of the set on the site softens it (site.css, a piece standing alone)
  assert.equal(hex(t.red[2]), "#000000"); assert.match(read("docs/css/site.css"), new RegExp(`var\\(--xq-red-glyph,${pla.black}\\)`));
});

test("build.css takes every color from the tokens, but for the set's own materials: its filaments and its metals", () => {
  const css = CSS.replace(/\/\*[\s\S]*?\*\//g, "").replace(/--(?:pla|metal)-[a-z-]+:#[0-9A-Fa-f]{6}/g, "");
  // the metals are grays, whatever the design: no hue a reader could take for a color of the set
  for (const [, h] of CSS.matchAll(/--metal-[a-z-]+:#([0-9A-Fa-f]{6})/g)) {
    const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
    assert.ok(Math.max(r, g, b) - Math.min(r, g, b) <= 10, `#${h} is a gray`);
  }
  assert.deepEqual(css.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|(?:linear|radial|conic)-gradient/g) || [], []);
  for (const v of css.matchAll(/border-radius:([^;}!]+)/g)) assert.ok(v[1].split(/\s+/).every(p => p === "50%" || p === "0" || p.startsWith("var(--r-")), v[1]);
  for (const v of css.matchAll(/box-shadow:([^;}!]+)/g)) assert.doesNotMatch(v[1], /rgba?\(|#/, v[1]);
});

test("every string the chapters' scripts build has its translation, in Cantonese too", () => {
  const zh = JSON.parse(read("data/i18n/zh-Hant.json")).js, yue = JSON.parse(read("data/i18n/yue.json")).js;
  for (const [name, js] of [["build-pauses.html", SCRIPT], ["build-case.html", VIEWER], ["js/build.js", BUILDJS]]) {
    const said = [...js.matchAll(/\bt\("([^"]+)"\)/g)].map(m => m[1]);
    for (const s of said) assert.ok(s in zh && s in yue, `${name}: "${s}" has no "js" translation`);
    assert.doesNotMatch(js, /\bt\((?!")/, `${name}: t() takes a literal, so this test can see it`);
  }
  assert.ok([...SCRIPT.matchAll(/\bt\("/g)].length >= 4);
});

test("every moving picture is in a figure, so its script gives it a pause (WCAG 2.2.2)", () => {
  const body = [ORDER, PAUSES, CASE].map(h => h.slice(h.indexOf("<main>"), h.indexOf("</main>"))).join("\n");
  const moving = [...body.matchAll(/<(video[^>]*data-loop|div class="obj[^"]*" data-shot)/g)];
  assert.ok(moving.length >= 5);
  for (const m of moving) {
    const before = body.slice(0, m.index);
    assert.ok(before.lastIndexOf("<figure") > before.lastIndexOf("</figure>"), `${m[1]}: not in a figure`);
  }
  // the pause is the site's (js/pause.js, site.css .loopbtn), loaded before the page's own script
  const pause = read("docs/js/pause.js"), zh = JSON.parse(read("data/i18n/zh-Hant.json")).js;
  for (const h of [PAUSES, CASE]) assert.match(h, /<script src="js\/pause\.js\?v=[0-9a-f]+"><\/script>\n<script>\n\{/);
  assert.doesNotMatch(ORDER, /js\/pause\.js|js\/story\.js/, "the first chapter has nothing that moves");
  assert.match(pause, /document\.querySelectorAll\("figure video\[data-loop\]"\)\.forEach/);
  assert.match(pause, /document\.querySelectorAll\("figure \.obj\[data-shot\]"\)\.forEach/, "a standing object gets its pause once it moves");
  assert.match(pause, /saveData/, "a slow or metered line keeps the stills");
  // and plays them on demand: a standing object js/story.js won't move by itself (reduced motion, a slow line) is
  // marked data-ask, has its button from the first, held, and moves once it is pressed, as a video's did
  const story = read("docs/js/story.js");
  assert.match(pause, /attributeFilter: \["class", "data-ask"\]/);
  assert.match(pause, /if \(o\.dataset\.ask !== undefined\) add\(true\);/);
  assert.match(story, /if \(!auto\(el\)\) el\.dataset\.ask = "";/);
  assert.match(story, /if \(e\.detail && !e\.detail\.held && el\.dataset\.ask !== undefined\) \{ asked\.add\(el\); want = el; pick\(\); \}/);
  assert.match(story, /if \(reduced && !asked\.has\(el\)\) return;/, "asked, it moves with reduced motion too");
  for (const [, s] of pause.matchAll(/\bt\("([^"]+)"\)/g)) assert.ok(s in zh, `"${s}" has no "js" translation`);
  assert.match(read("docs/css/site.css"), /\.loopbtn\{position:absolute;/, "one pause button, the site's");
  assert.doesNotMatch(CSS, /^\.loopbtn\{/m, "and not the page's own");
});

test("the strip is one component: Learn's and Build's chapter pages share site.css's rail, laid on its side, its script and the close", () => {
  const site = read("docs/css/site.css"), guide = read("docs/css/guide.css"), build = CSS.replace(/\/\*[\s\S]*?\*\//g, "");
  assert.match(site, /\.rail-list a\[aria-current\]\.pm::after\{opacity:1;inset:0\}/);
  for (const [name, css] of [["guide.css", guide.replace(/\/\*[\s\S]*?\*\//g, "")], ["build.css", build]]) {
    assert.doesNotMatch(css, /\.rail(-[a-z]+)?\b[^{]*\{/, `${name}: the rail's rules are site.css's alone`);
    assert.doesNotMatch(css, /\.(lnext|ln-prev|ln-next|ln-mk)\b[^{]*\{/, `${name}: the chapter's close is site.css's alone`);
  }
  assert.match(site, /\n\.lnext\{padding-top:0\}/, "one close for every chapter that is a page");
  // chapters that are pages of their own, the rail laid on its side under each page's head (a strip), the page shown
  // marked; the strip folds into the bar's running head on a phone only (js/bar.js)
  for (const [pages, extra] of [[LEARN, "sources.html"], [BUILD, "rules-card.html"]]) for (const page of pages) {
    const h = read("docs/" + page);
    assert.match(h, /<\/section>\n<!--[\s\S]*?-->\n<div class="rail-pin strip-pin band-x"><div class="wrap">\n  <nav class="rail strip" id="secnav" aria-label="Chapters">/, page);
    const strip = h.slice(h.indexOf('<nav class="rail strip"'), h.indexOf("</nav>", h.indexOf('<nav class="rail strip"')));
    assert.deepEqual([...strip.matchAll(/<a class="pm" href="([\w.-]+)"/g)].map(m => m[1]), [...pages, extra], page);
    assert.deepEqual([...strip.matchAll(/<a class="pm" href="([\w.-]+)" aria-current="page"/g)].map(m => m[1]), [page], page);
  }
  assert.match(site, /@media\(min-width:641px\)\{\n  \.rail\.strip\{view-transition-name:xq-strip\}/, "a row from 641 px, holding its place as pages turn");
  for (const page of [...BUILD, ...LEARN]) {
    const h = read("docs/" + page);
    assert.match(h, /<script src="js\/rail\.js\?v=[0-9a-f]+" defer><\/script>/, page);
    assert.doesNotMatch(h, /getElementById\("secnav"\)/, page + ": no rail script of its own");
    // the compact index is the bar's running head (js/bar.js), not a strip of the rail's own
    assert.doesNotMatch(h.slice(h.indexOf('<nav class="rail'), h.indexOf("</nav>", h.indexOf('<nav class="rail'))), /rail-now|rn-name/, page);
  }
  const bar = read("docs/js/bar.js"), rail = read("docs/js/rail.js");
  assert.match(bar, /rh\.setAttribute\("aria-controls", railList\.id\)/, "the running head opens the rail's list");
  assert.match(bar, /const index = !!railList && \(rail\.classList\.contains\("strip"\) \? PHONE : COMPACT\)\.matches;/, "a strip is the index on a phone only");
  assert.match(rail, /new CustomEvent\("xq:chapter"/, "the rail says which chapter is in view");
  assert.match(bar, /addEventListener\("xq:chapter"/, "and the running head shows it");
});

test("every picture of the set takes a reader's design, and none shows the wrong colors while it waits", () => {
  // the look cached for the design, applied before the first paint: the same script as every page that draws the set
  const look = s => s.match(/<script id="xq-look">[\s\S]*?<\/script>/)[0];
  for (const h of [ORDER, PAUSES, CASE]) assert.equal(look(h), look(read("docs/guide.html")));
  // every still and loop of the set on the pages is one js/renders.js recolors, or a drawing in the page's colors
  for (const h of [ORDER, PAUSES, CASE]) {
    for (const m of h.slice(h.indexOf("<main>"), h.indexOf("</main>")).matchAll(/<(img|video)\b[^>]*>/g)) assert.match(m[0], /data-render="/, m[0].slice(0, 90));
  }
  // the watcher that says so is the chapters' one module, on each of them
  for (const h of [ORDER, PAUSES, CASE]) assert.match(h, /<script type="module" src="js\/build\.js\?v=[0-9a-f]+"><\/script>/);
  const body = HTML.slice(HTML.indexOf("<main>"), HTML.indexOf("</main>"));
  // each print stands on the page as its own still (render/objects.py's, with its alpha), on its shadow's mask, in the
  // reader's design (obj-<shot>), never a picture in a box
  const css = CSS.replace(/\/\*[\s\S]*?\*\//g, "");
  const prints = [...body.matchAll(/<li class="sq[^"]*" data-file="([^"]+)">[\s\S]*?<\/li>/g)];
  assert.equal(prints.length, 5, "the five prints");
  for (const li of prints) {
    const fig = li[0].match(/<figure class="obj sq-obj"><i class="sq-sh ([a-z-]+)"><\/i><img src="img\/obj\/([a-z-]+)\.webp" alt="" loading="lazy" width="\d+" height="\d+" data-render="obj-([a-z-]+)"(?: data-stand="([a-z-]+)")?(?: data-face(?: data-topless)?)?><\/figure>/);
    assert.ok(fig, `${li[1]}: its object`);
    assert.ok(fig[1] === fig[2] && fig[2] === fig[3] && (!fig[4] || fig[4] === fig[1]), li[1]);  // (its stand-in: js/standins.js)
    assert.ok(css.includes(`.sq-sh.${fig[1]}{-webkit-mask-image:url(../img/obj/${fig[1]}-shadow.webp);mask-image:url(../img/obj/${fig[1]}-shadow.webp)}`), `${fig[1]}: its shadow`);
  }
  // until it is recolored a picture is gray, and one the renders never reach says it is in the set's own colors
  assert.match(CSS, /:root\.xq-saved:not\(\.xq-orig\) main :is\(img\[data-render\]:not\(\[src\^="blob:"\]\),video\[data-render\]:not\(\[poster\^="blob:"\]\)\)[^{]*\{filter:grayscale\(1\)/);
  assert.match(BUILDJS, /t\("In the set's own colors"\)/);
});

// Alex, 2026-12-03: "the download button feels a little bit too close to the text above it… the file name there feels
// maybe redundant": .sq-words > p's margin:0 outranked a bare .sq-dl, so the button sat right under the spec; the
// file's format is a quiet part of the button now, and its name only in the button's label
test("each print's download stands clear of its spec, its format inside the button and no file name beside it", () => {
  const css = read("docs/css/build.css"), html = read("docs/print.html");
  assert.match(css, /\.sq-words > \.sq-dl\{margin:clamp\(24px,2\.4vw,30px\) 0 0;/, "a selector that outranks .sq-words > p");
  const rows = html.match(/<p class="sq-dl">.*?<\/p>/g) || [];
  assert.equal(rows.length, 5);
  for (const r of rows) {
    assert.match(r, /<span class="t">Download<\/span><span class="dl-ext" data-i18n-skip>3MF<\/span><\/a><\/p>$/, r.slice(0, 120));
    assert.match(r, /aria-label="Download the [^"]+, xiangqi-[\w-]+\.3mf"/, "the file's name stays in the label");
    assert.doesNotMatch(r, /<code/);
  }
  // the words around the files say what each is for, never that one may fail (Alex: "almost as if it's expecting for
  // it to fail"), and the rules card says plainly where it goes
  assert.doesNotMatch(html, /refuses/);
  assert.match(html, /<span class="t">for Bambu Studio, with each part's filament already set<\/span>/);
  assert.doesNotMatch(html + read("docs/guide.html"), /travel with the set/);
});
