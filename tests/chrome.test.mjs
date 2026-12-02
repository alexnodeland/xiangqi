// docs/js/design.js's chrome: the whole site's colours from the reader's board and its pieces (DIRECTION.md, "The site
// is the board" and "Light mode is the red side, dark mode is the black side"), and docs/css/materials.css, the slabs'
// texture by filament line. Every pair a reader reads holds its WCAG floor and 3:1 as a protanope and a deuteranope see
// it (Machado 2009), on the studio's themes, on designs built to break it, and on random ones.
// `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import * as D from "../docs/js/design.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const STUDIO = JSON.parse(read("data/studio.json")), CATALOGUE = JSON.parse(read("data/bambu-pla.json"));
const mats = d => D.materials({ colours: { board: d.board, red: d.red, black: d.black }, off: new Set() }, CATALOGUE);
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

// designs built to break the floors ([case, face, lines], each piece [body, top, glyph])
const ADVERSARIAL = {
  "pale on pale": { board: ["10201", "10100", "11100"], red: ["11401", "10100", "10201"], black: ["11401", "10201", "10100"] },
  "pure red face, green lines; red top, green glyph": { board: ["#00a650", "#ff0000", "#00ff00"], red: ["#00a650", "#ff0000", "#00ff00"],
    black: ["#ff0000", "#00ff00", "#ff0000"] },
  "black face, top and glyph both dark": { board: ["10101", "10101", "11101"], red: ["10101", "10101", "11101"], black: ["11101", "10101", "10101"] },
  "white face, top and glyph the same": { board: ["10100", "10100", "10100"], red: ["10100", "10100", "10100"], black: ["10100", "10100", "10100"] },
  "mid-grey": { board: ["#808080", "#777777", "#8a8a8a"], red: ["#7a7a7a", "#777777", "#8a8a8a"], black: ["#7a7a7a", "#8a8a8a", "#777777"] },
  "both pale pieces, dark face": { board: ["10802", "11602", "10100"], red: ["10100", "11100", "10201"], black: ["10100", "10201", "11100"] },
  "both dark pieces, pale face": { board: ["10100", "10201", "10101"], red: ["11101", "10101", "11602"], black: ["11101", "11602", "10101"] },
  "scarlet on black, dark mode": { board: ["10101", "10101", "11200"], red: ["11200", "10100", "11200"], black: ["11200", "10101", "11200"] },
  "green on red": { board: ["10200", "10200", "#2e8b57"], red: ["#2e8b57", "10200", "#2e8b57"], black: ["10200", "#2e8b57", "10200"] },
  "face and lines all but equal": { board: ["10802", "#6f5034", "#735538"], red: ["#6f5034", "#735538", "#6f5034"], black: ["#735538", "#6f5034", "#735538"] },
  "black on black": { board: ["#000000", "#000000", "#000000"], red: ["#000000", "#000000", "#000000"], black: ["#000000", "#000000", "#000000"] },
  "white on white": { board: ["#ffffff", "#ffffff", "#ffffff"], red: ["#ffffff", "#ffffff", "#ffffff"], black: ["#ffffff", "#ffffff", "#ffffff"] },
  "saturated yellow lines on white": { board: ["#ffe600", "10100", "#ffe600"], red: ["#ffe600", "10100", "#ffe600"], black: ["#ffe600", "#ffe600", "10100"] },
  "saturated yellow lines on black": { board: ["10101", "10101", "#ffe600"], red: ["#ffe600", "#ffe600", "10101"], black: ["#ffe600", "10101", "#ffe600"] },
  "a mid-tone face (Bronze) with Gold lines": { board: ["10801", "10801", "13405"], red: ["13405", "13404", "10200"], black: ["13405", "11101", "13405"] },
  "pure blue face, red lines": { board: ["#0000ff", "#0000ff", "#ff0000"], red: ["#ff0000", "#0000ff", "#ff0000"], black: ["#0000ff", "#ff0000", "#0000ff"] },
};
// a seeded generator, so a failing random design is the same design next run: a quarter of its colors custom (any
// hex), the rest the catalog's, or all the catalog's (custom = 0)
function* random(n, seed = 7, custom = 0.25) {
  let s = seed;
  const r = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const codes = CATALOGUE.colours.map(e => e.code);
  const colour = () => r() >= custom ? codes[Math.floor(r() * codes.length)] : "#" + Math.floor(r() * 0xffffff).toString(16).padStart(6, "0");
  for (let i = 0; i < n; i++) yield { board: [colour(), colour(), colour()], red: [colour(), colour(), colour()], black: [colour(), colour(), colour()] };
}
const fails = d => D.audit(D.palette(mats(d))).filter(r => !r.ok)
  .map(r => `${r.where} ${r.fg} on ${r.bg}: ${r.wcag.toFixed(2)} (protan ${r.protan.toFixed(2)}, deutan ${r.deutan.toFixed(2)}), floor ${r.floor}`);

// --- the colour arithmetic -------------------------------------------------------------------------------------------

test("OKLab and OKLCH are Ottosson's, as CSS Color 4 states them", () => {
  const [L, C, h] = D.oklch("#FF0000");  // CSS Color 4: oklch(62.8% 0.2577 29.23)
  near(L, 0.62796, 0.0001, "red L"); near(C, 0.25768, 0.0001, "red C"); near(h, 29.2339, 0.01, "red h");
  near(D.oklch("#FFFFFF")[0], 1, 1e-6, "white"); near(D.oklch("#FFFFFF")[1], 0, 1e-4, "white C"); near(D.oklch("#000000")[0], 0, 1e-9, "black");
  // every catalogue colour comes back from OKLCH as itself
  for (const e of CATALOGUE.colours) assert.equal(D.fromOklch(D.oklch(e.hex)), e.hex.toUpperCase(), e.en);
  // a colour sRGB can't show keeps its lightness and hue, and gives up chroma
  for (const [l, c, hh] of [[0.9, 0.4, 29], [0.3, 0.3, 140], [0.7, 0.5, 265], [0.97, 0.1, 60]]) {
    const back = D.oklch(D.fromOklch([l, c, hh]));
    near(back[0], l, 0.006, `L of ${[l, c, hh]}`);
    if (back[1] > 0.02) near(Math.abs(((back[2] - hh + 540) % 360) - 180), 0, 3, `h of ${[l, c, hh]}`);
    assert.ok(back[1] < c, `chroma given up for ${[l, c, hh]}`);
  }
  assert.equal(D.mix("#6F5034", "#F7E6DE", 0), "#6F5034");
  assert.equal(D.mix("#6F5034", "#F7E6DE", 1), "#F7E6DE");
});

test("colour-blind sight is Machado 2009's at severity 1, in linear RGB", () => {
  for (const [kind, m] of Object.entries(D.CVD)) {
    for (const row of m) near(row.reduce((a, b) => a + b, 0), 1, 2e-6, `${kind} row sums to 1`);
    for (const g of ["#000000", "#777777", "#808080", "#FFFFFF"]) assert.equal(D.simulate(g, kind), g, `${kind} keeps ${g}`);
  }
  // red is far darker to a protanope than to a deuteranope; that is what a red-on-dark mark has to survive
  const Y = h => D.luminance(h);
  assert.ok(Y(D.simulate("#FF0000", "protan")) < Y(D.simulate("#FF0000", "deutan")) / 2);
  // the pair the old site warned against: red against green is a near-match to a deuteranope
  assert.ok(D.cvdContrast("#C12E1F", "#2E8B57", "deutan") < 1.5);
});

test("fit() keeps a colour that reads, and moves one that doesn't in lightness only", () => {
  assert.equal(D.fit("#1E1D1C", "#F6E6DF", 7), "#1E1D1C");
  for (const [fg, bg, floor] of [["#C12E1F", "#F1EEE8", 7], ["#F7E6DE", "#847D48", 4.5], ["#00FF00", "#FF0000", 4.5], ["#8A8A8A", "#777777", 4.5],
    ["#C12E1F", "#1E1D1C", 3], ["#0056B8", "#042F56", 4.5]]) {
    const got = D.fit(fg, bg, floor), [l0, c0, h0] = D.oklch(fg), [l1, c1, h1] = D.oklch(got);
    assert.ok(D.reads(got, bg, floor), `${fg} on ${bg} -> ${got}`);
    assert.notEqual(got, fg);
    if (c1 > 0.03) near(Math.abs(((h1 - h0 + 540) % 360) - 180), 0, 4, `${fg} keeps its hue`);
    assert.ok(c1 <= c0 + 0.002, `${fg} gains no chroma`);
    // the nearest lightness that reads: a step back towards the original doesn't
    const back = D.fromOklch([l1 + Math.sign(l0 - l1) * 0.004, c0, h0]);
    assert.ok(!D.reads(back, bg, floor) || back === got, `${fg}: ${got} is the nearest`);
  }
});

// --- the chrome ------------------------------------------------------------------------------------------------------

test("every pair reads on the studio's themes, on designs built to break it, and on 400 random ones", () => {
  for (const t of STUDIO.themes) assert.deepEqual(fails(t), [], t.id);
  for (const [name, d] of Object.entries(ADVERSARIAL)) assert.deepEqual(fails(d), [], name);
  for (const d of random(400)) assert.deepEqual(fails(d), [], JSON.stringify(d));
  // and every pair the contract names is checked
  const checked = new Set(D.PAIRS.map(p => p[1]));
  for (const k of ["on-face", "on-face-soft", "on-face-prose", "on-face-strong", "reading", "ink", "ink-soft", "mark-ink", "edge", "act-edge",
    "on-act", "bronze", "red"]) {
    assert.ok(checked.has(k), k);
  }
  // the slab's text on the face and on its shade, and the lines' color (the mark) on its rubbing too; the button's
  // text on its fill and pressed
  const on = k => D.PAIRS.filter(p => p[1] === k).map(p => p[2]);
  for (const k of ["on-face-prose", "reading"]) assert.deepEqual(on(k), ["face", "face-lo"], k);
  assert.deepEqual(on("on-face-soft"), ["face", "face-lo", "face-wash"]);
  assert.deepEqual(on("on-face-strong"), ["face", "face-lo"]);
  // the lines' colour on a hovered or pressed thing too, and an outline control's edge on the slab and its shade
  assert.deepEqual(on("on-face"), ["face", "face-lo", "face-rubbing", "face-wash", "face-lo-wash"]);
  assert.deepEqual(on("face-edge"), ["face", "face-lo"]);
  assert.deepEqual(on("on-act"), ["act", "act-hover"]);
  // the page's text and marks are checked on every surface they sit on: the table, its alternate, the colophon and a
  // rubbing they may cross; its outlines on the first three
  for (const k of ["ink", "ink-soft", "mark-ink", "bronze", "red"]) assert.deepEqual(on(k), ["ground", "ground-2", "colophon", "rubbing"], k);
  assert.deepEqual(on("edge"), ["ground", "ground-2", "colophon"]);
  // at the floors: running text 7, secondary 5, the lines and controls' words 4.5, display type and outlines 3
  const floor = (k, bg) => D.PAIRS.find(p => p[1] === k && p[2] === bg)[3];
  assert.deepEqual([floor("ink", "ground"), floor("on-face-prose", "face"), floor("ink-soft", "ground"), floor("reading", "face"),
    floor("on-face", "face"), floor("mark-ink", "ground"), floor("edge", "ground"), floor("bronze", "ground")], [7, 7, 5, 5, 4.5, 3, 3, 5]);
});

test("readable by construction, for any design a reader can make (Alex, 2026-12-02: \"this stuff is hard to read\")", t => {
  // the studio's themes, the designs built to break it, 600 random designs of the catalog's own filaments and 400 with
  // custom colors among them, each in light and dark: every pair at its floor (or, where no color can reach it, black
  // or white, whichever reads best), every watermark between 1.1 and 1.3:1, running text calm
  const designs = [...STUDIO.themes.map(th => [th.id, th]), ...Object.entries(ADVERSARIAL),
    ...[...random(600, 23, 0)].map((d, i) => ["catalog " + i, d]), ...[...random(400, 29)].map((d, i) => ["custom " + i, d])];
  let reached = 0, pairs = 0, marks = 0;
  const reachedBy = new Map();
  for (const [name, d] of designs) {
    const m = mats(d), p = D.palette(m), rows = D.audit(p);
    assert.deepEqual(rows.filter(r => !r.ok).map(r => `${r.where} ${r.fg} on ${r.bg}: ${r.wcag.toFixed(2)}, floor ${r.floor}`), [], name);
    pairs += rows.filter(r => !r.watermark).length; marks += rows.filter(r => r.watermark).length;
    for (const r of rows.filter(r => r.reach && r.bg === "face")) { reached++; reachedBy.set(r.fg, (reachedBy.get(r.fg) || 0) + 1); }
    // the watermarks: each the surface it lies on, moved in lightness only
    for (const [w, k, bg] of [["face", "face-rubbing", "face"], ["light", "rubbing", "ground"], ["dark", "rubbing", "ground"]]) {
      const c = D.contrast(p[w][k], p[w][bg]);
      assert.ok(c >= D.WATERMARK.min && c <= D.WATERMARK.max, `${name}: ${w} ${k} ${p[w][k]} on ${p[w][bg]} at ${c.toFixed(3)}`);
    }
    // the slab's rubbing: the face with a little of its lines' hue (the old 9 %), a step toward them in lightness
    const [fl] = D.oklch(p.face.face), [, tc, th] = D.oklch(D.mix(p.face.face, D.fit(m.board[2].hex, p.face.face, 4.5), 0.09));
    const [rl, rc, rh] = D.oklch(p.face["face-rubbing"]);
    if (tc > 0.02 && rc > 0.02) assert.ok(Math.abs(((rh - th + 540) % 360) - 180) < 6, `${name}: the slab's rubbing keeps the face's hue`);
    assert.ok(rl !== fl, name);
    // running text is calm: the writing's chroma held to CALM (black or white where it had to go that far)
    for (const [w, k] of [["light", "ink"], ["dark", "ink"], ["face", "on-face-prose"]]) {
      const [, c] = D.oklch(p[w][k]);
      assert.ok(c <= Math.max(D.CALM.light, D.CALM.dark) + 0.004, `${name}: ${w} ${k} ${p[w][k]} at chroma ${c.toFixed(3)}`);
    }
  }
  // the share of designs whose slab can't carry 7:1 in any color (a mid-tone face): said, not hidden
  t.diagnostic(`${designs.length} designs x light and dark: ${pairs} pairs at their floors, ${marks} watermarks in 1.1-1.3:1; ` +
    `${reached} face pairs at black or white because no color reaches the floor (${[...reachedBy].map(([k, n]) => `${k} ${n}`).join(", ") || "none"})`);
  // the first theme and Cinnabar and gold (Alex's phone): the slab's running text is the lines' own hue, calm, at 7:1
  for (const id of ["cocoa", "cinnabar"]) {
    const p = D.palette(mats(STUDIO.themes.find(th => th.id === id)));
    assert.ok(D.contrast(p.face["on-face-prose"], p.face.face) >= 7, id);
    assert.ok(!["#000000", "#FFFFFF"].includes(p.face["on-face-prose"]), `${id}: a color of its own`);
  }
  // Cinnabar's dark page: long text a calm gold, its headings and marks the Gold itself
  const cin = D.palette(mats(STUDIO.themes.find(th => th.id === "cinnabar")));
  assert.equal(cin.dark["mark-ink"], "#F4A925");
  assert.ok(D.oklch(cin.dark.ink)[1] <= D.CALM.dark + 0.002 && Math.abs(D.oklch(cin.dark.ink)[2] - D.oklch("#F4A925")[2]) < 8);
});

test("the board's own colours stay true: the face, the case, the buttons, and whatever already reads", () => {
  for (const d of [...STUDIO.themes, ...Object.values(ADVERSARIAL), ...random(150, 11)]) {
    const m = mats(d), p = D.palette(m), tag = JSON.stringify(d.board);
    assert.equal(p.face.face, m.board[1].hex, tag);
    assert.equal(p.face.case, m.board[0].hex, tag);
    assert.equal(p.light.act, m.red[0].hex, tag);
    assert.equal(p.dark.act, m.black[0].hex, tag);
    if (D.reads(m.board[2].hex, m.board[1].hex, 4.5)) assert.equal(p.face["on-face"], m.board[2].hex, tag);
    for (const [w, piece] of [["light", m.red], ["dark", m.black]]) {
      const [body, top, glyph] = piece.map(x => x.hex), lt = D.oklch(top)[0], lg = D.oklch(glyph)[0];
      const writing = lt === lg || (w === "light" ? lt > lg : lt < lg) ? glyph : top;
      const on = [p[w].ground, p[w]["ground-2"], p[w].colophon];
      const rub = p[w].rubbing, quiet = D.calm(writing, D.CALM[w]);
      if (D.reads(writing, [...on, rub], 3)) assert.equal(p[w]["mark-ink"], writing, `${w} mark ${tag}`);
      // running text is the writing made calm, itself where that reads
      if (D.reads(quiet, [on[0], on[1], rub, [on[2], 5]], 7)) assert.equal(p[w].ink, quiet, `${w} ink ${tag}`);
      if (D.reads(body, on.slice(0, 2), 3)) assert.equal(p[w]["act-edge"], body, `${w} button edge ${tag}`);
      if (D.reads(top, body, 4.5)) assert.equal(p[w]["on-act"], top, `${w} button text ${tag}`);
    }
  }
});

test("the page is the table: light mode the red piece's side at L 0.80-0.88, dark the black piece's at L 0.20", () => {
  const dh = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  for (const d of [...STUDIO.themes, ...Object.values(ADVERSARIAL), ...random(150, 13)]) {
    const m = mats(d), p = D.palette(m), tag = JSON.stringify(d);
    const [lL, lC] = D.oklch(p.light.ground), [dL, dC] = D.oklch(p.dark.ground);
    assert.ok(lL >= 0.796 && lL <= 0.884 && lC <= D.GROUND.light.C + 0.004, `light ground ${p.light.ground} ${tag}`);
    assert.ok(Math.abs(dL - 0.2) <= 0.004 && dC <= D.GROUND.dark.C + 0.004, `dark ground ${p.dark.ground} ${tag}`);
    // its hue: the piece's own (light: its paler colour; dark: its darker) where it has one, else the case's, the face's
    for (const [w, piece] of [["light", m.red], ["dark", m.black]]) {
      const [, t, g] = piece.map(x => x.hex), lighter = D.oklch(t)[0] >= D.oklch(g)[0] ? t : g, darker = lighter === t ? g : t;
      const src = [w === "light" ? lighter : darker, m.board[0].hex, m.board[1].hex].map(D.oklch).find(c => c[1] >= 0.02);
      const got = D.oklch(p[w].ground);
      // (at chroma 0.01 an 8-bit colour's hue is good to about 10 degrees)
      if (src && got[1] > 0.01) assert.ok(dh(got[2], src[2]) <= 15, `${w} ground hue ${got[2]} vs ${src[2]} ${tag}`);
      if (!src) assert.ok(got[1] < 0.006, `${w} ground neutral ${tag}`);
      // the rubbing is there, and faint
      const k = D.contrast(p[w].rubbing, p[w].ground);
      assert.ok(k >= D.WATERMARK.min && k <= D.WATERMARK.max, `${w} rubbing at ${k.toFixed(2)} ${tag}`);
    }
  }
  // Cocoa: a black writing on a tan table in light mode (the renders' table), Beige writing on a warm black in dark mode
  const cocoa = D.palette(mats(STUDIO.themes[0])), ok = (a, b) => Math.hypot(...D.oklab(a).map((v, i) => v - D.oklab(b)[i]));
  assert.equal(cocoa.light.ink, "#1E1D1C");
  assert.equal(cocoa.dark.ink, "#F7E6DE");
  assert.ok(ok(cocoa.light.ground, "#D5BDB0") < 0.05, `${cocoa.light.ground} by the renders' table`);
});

test("the chrome's custom properties: the contract's names, the face's as colours, the page's as light-dark() pairs", () => {
  const v = D.chrome(mats(STUDIO.themes[2]));
  assert.deepEqual(Object.keys(v), D.CHROME);
  assert.deepEqual(D.CHROME, ["--face", "--on-face", "--on-face-soft", "--on-face-prose", "--on-face-strong", "--reading", "--case", "--face-lo",
    "--face-edge", "--face-wash", "--face-lo-wash", "--face-rubbing", "--ground",
    "--ground-2", "--colophon", "--ink", "--ink-soft", "--mark-ink", "--rubbing", "--edge", "--act", "--on-act", "--act-edge", "--act-hover",
    "--bronze", "--red", "--tex-damp"]);
  for (const k of D.FACE_TOKENS) assert.match(v["--" + k], /^#[0-9A-F]{6}$/, k);
  for (const k of D.PAGE_TOKENS) assert.match(v["--" + k], /^light-dark\(#[0-9A-F]{6}, #[0-9A-F]{6}\)$/, k);
  assert.match(v["--tex-damp"], /^\d{1,2}%$/);
  // the look carries them: a design's vars and class, and the first paint's cache
  const STRONG = "d=1&board=10104.10100.10101&red=13405.10401.10205&black=10604.11602.10100";
  const look = D.resolve(STRONG, STUDIO, CATALOGUE);
  for (const k of D.CHROME) assert.ok(k in look.vars, k);
  assert.match(look.cls, /(^| )xq-mat-basic( |$)/);
  // paint() clears them as it clears the boards' roles, so "Show the original" leaves none behind
  assert.match(read("docs/js/design.js"), /if \(k\.startsWith\("--xq-"\) \|\| CHROME\.includes\(k\)\) r\.style\.removeProperty\(k\);/);
});

test("without a design the chrome is the first theme's real filaments: Cocoa Brown, Beige, Latte Brown, Bronze", () => {
  const L = D.defaultLook(STUDIO, CATALOGUE);
  for (const k of D.CHROME) assert.ok(k in L.vars, k);
  assert.equal(L.vars["--face"], "#6F5034");
  assert.equal(L.vars["--on-face"], "#F7E6DE");
  assert.equal(L.vars["--case"], "#D3B7A7");
  assert.equal(L.vars["--act"], "light-dark(#847D48, #847D48)");
  assert.equal(L.cls, "xq-mat-basic", "Cocoa Brown is PLA Basic");
  // the first theme with nothing left off is no design: no vars, no classes; site.css and materials.css draw it
  const none = D.resolve("d=1&board=11800.10802.10201&red=10801.10201.10101&black=10801.10101.10201", STUDIO, CATALOGUE);
  assert.deepEqual([none.custom, none.vars, none.cls], [false, {}, ""]);
});

test("site.css's token block is defaultLook()'s chrome: what every reader without a design sees", () => {
  const css = read("docs/css/site.css"), i = css.indexOf(":root{color-scheme:light dark;"), block = css.slice(i, css.indexOf("}", i));
  const L = D.defaultLook(STUDIO, CATALOGUE).vars, flat = v => v.replace(/\s+/g, "").toLowerCase();
  for (const k of D.CHROME.filter(k => k !== "--tex-damp")) {  // (--tex-damp's default is materials.css's)
    const m = block.match(new RegExp(`(?:^|[;{\\s])${k}:([^;]+);`));
    assert.ok(m, `site.css has no ${k}`);
    assert.equal(flat(m[1]), flat(L[k]), k);
  }
  assert.equal(block.match(/--colophon:/g).length, 1, "one colophon");
});

test("the cached look's version is the one every first-paint check names", () => {
  // every page's head script, and every script that reads the cached look (found, not listed: a new one is held too)
  const js = readdirSync(new URL("../docs/js/", import.meta.url)).filter(f => f.endsWith(".js")).map(f => "docs/js/" + f);
  const sites = [...["index", "guide", "learn-pieces", "learn-reading", "learn-strategy", "learn-talk", "play", "print", "studio", "sources", "rules-card", "404"]
    .map(f => `docs/${f}.html`), ...js];
  let n = 0;
  for (const f of sites) {
    const found = [...read(f).matchAll(/\bl\.v ?[!=]== ?(\d+)/g)].map(m => +m[1]);
    if (f.endsWith(".html")) assert.ok(found.length, f);
    // this version, or at first paint the one before as well (design.js carried(): no flash for a returning reader)
    for (const v of found) { assert.ok(v === D.VERSION || v === D.PREVIOUS, `${f}: version ${v}`); n++; }
    if (found.length) assert.ok(found.includes(D.VERSION), f);
    if (f.endsWith(".html")) assert.deepEqual([...new Set(found)].sort(), [D.PREVIOUS, D.VERSION].sort(), `${f}: the first paint takes the look before`);
  }
  assert.ok(n >= 13, `${n} checks of the version`);
});

// --- the materials ---------------------------------------------------------------------------------------------------

const CSS = read("docs/css/materials.css");
const rules = [...CSS.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => [m[1].trim(), m[2]]);

test("every filament line in the catalogue has a material, and every material a texture", () => {
  const lines = new Set([...CATALOGUE.lines, ...CATALOGUE.colours.map(e => e.line)]);
  for (const l of lines) assert.ok(l in D.MATS, `${l} has no material: add it to design.js MATS`);
  for (const l of Object.keys(D.FINISH)) assert.ok(l in D.MATS, l);
  const classes = new Set(Object.values(D.MATS));
  assert.deepEqual([...classes].sort(), ["basic", "marble", "matte", "metal", "silk", "sparkle", "wood"]);
  // a class for each, on any element (the root, or a swatch of another colour)
  const tex = sel => (rules.find(([s, body]) => s === sel && /--tex:/.test(body)) || [])[1];
  for (const c of classes) assert.ok(tex(".xq-mat-" + c), c);
  // with no design (and with "Show the original") the root has no class: the bare :root is the first theme's face, and
  // comes first, so a class on the root outweighs it by order
  assert.equal(rules.filter(([sel, body]) => sel === ":root" && /--tex:/.test(body)).length, 1);
  assert.equal(tex(":root").match(/--tex:(.*)$/s)[1], tex("." + D.defaultLook(STUDIO, CATALOGUE).cls).match(/--tex:(.*)$/s)[1]);
  assert.ok(rules.findIndex(([sel]) => sel === ":root") < rules.findIndex(([sel]) => sel.startsWith(".xq-mat-")));
  const damp = rules.find(([sel, body]) => sel === ":root" && /--tex-damp:/.test(body))[1].match(/--tex-damp:([^;]+)/)[1];
  assert.equal(damp, D.defaultLook(STUDIO, CATALOGUE).vars["--tex-damp"]);
});

test("a texture is grain only: no gradient, nothing a reader could name, and drawn in WebKit too", () => {
  // the only gradients are the veils, each a flat layer of the face's own colour (both its stops the same)
  const grads = [...CSS.matchAll(/linear-gradient\(((?:[^()]|\((?:[^()]|\([^()]*\))*\))*)\)/g)].map(m => m[1]);
  assert.equal(grads.length, 8, "a veil for each line, and the default's");
  for (const g of grads) {
    const stops = [""];
    for (let i = 0, depth = 0; i < g.length; i++) {
      const ch = g[i];
      depth += ch === "(" ? 1 : ch === ")" ? -1 : 0;
      if (ch === "," && !depth) stops.push(""); else stops[stops.length - 1] += ch;
    }
    assert.equal(stops.length, 2); assert.equal(stops[0], stops[1]);
    assert.match(stops[0], /^color-mix\(in srgb,var\(--face\) var\(--tex-damp\),transparent\)$/);
  }
  assert.doesNotMatch(CSS, /radial-gradient|conic-gradient|repeating-/);
  for (const [sel, body] of rules.filter(([, b]) => /--tex:/.test(b))) {
    const tex = body.match(/--tex:(.*)$/s)[1];
    assert.ok(/^linear-gradient\([^"]*\),url\("data:image\/svg\+xml,/.test(tex), sel);
    const svg = decodeURIComponent(tex.match(/url\("data:image\/svg\+xml,([^"]*)"\)/)[1]);
    assert.match(svg, /^<svg xmlns='http:\/\/www\.w3\.org\/2000\/svg' width='\d+' height='\d+'>/, sel);
    assert.match(svg, /stitchTiles='stitch'/, sel);
    for (const m of svg.matchAll(/baseFrequency='([^']+)'/g)) {
      // Perlin noise is zero on the whole-number lattice: at a whole-number frequency WebKit draws nothing
      for (const f of m[1].split(" ").map(Number)) assert.ok(f > 0 && f < 2 && !Number.isInteger(f), `${sel}: baseFrequency ${f}`);
    }
    // each layer's alpha is a straight line in the noise: never more than a few percent across the noise's real range
    for (const m of svg.matchAll(/<feColorMatrix in='[a-z]' values='([^']+)'/g)) {
      const v = m[1].split(" ").map(Number), alpha = n => v[15] * n + v[19];
      const peak = Math.max(alpha(0.15), alpha(0.85));
      assert.ok(peak > 0 && peak <= 0.12, `${sel}: alpha up to ${peak.toFixed(3)}`);
    }
    assert.equal((svg.match(/</g) || []).length, (svg.match(/>/g) || []).length, sel);
  }
});

test("a pale face veils its grain: none to L 0.35, half on white", () => {
  assert.equal(D.texDamp("#1E1D1C"), "0%");
  assert.equal(D.texDamp("#F1EEE8"), "50%");
  assert.equal(D.texDamp("#6F5034"), "9%");
  const n = h => parseInt(D.texDamp(h), 10);
  assert.ok(n("#C12E1F") > n("#6F5034") && n("#C12E1F") < n("#F1EEE8"));
});

// --- the mode (planned: the bar's toggle) ----------------------------------------------------------------------------

test("the mode is the reader's choice where kept, else the system's; applying it sets the root's data-theme", () => {
  assert.equal(D.MODE, "xq-mode");
  assert.equal(D.modeOf("light", true), "light");
  assert.equal(D.modeOf("dark", false), "dark");
  for (const junk of [null, "", "sepia", "1"]) {
    assert.equal(D.modeOf(junk, true), "dark");
    assert.equal(D.modeOf(junk, false), "light");
  }
  const root = { dataset: {} };
  D.applyMode(root, "dark");
  assert.equal(root.dataset.theme, "dark");
  D.applyMode(root, null);
  assert.equal(root.dataset.theme, undefined);
  // site.css turns :root[data-theme] into the color-scheme that picks every light-dark() pair
  const css = read("docs/css/site.css");
  assert.ok(css.includes(":root[data-theme=light]{color-scheme:light}") && css.includes(":root[data-theme=dark]{color-scheme:dark}"));
});

// --- readable whatever paints the page ---------------------------------------------------------------------------------

test("every page says it draws its own light and dark, so a dark-mode extension leaves it alone", () => {
  // Alex's phone, 2026-12-02: a dark-mode extension's dynamic theme (its colors match Dark Reader's formulas) turned the
  // faint rubbings cream under the words and the buttons brown; the site has its own dark mode, and Dark Reader honors
  // the lock (whether his extension does is not proved here)
  const pages = readdirSync(new URL("../docs/", import.meta.url)).filter(f => f.endsWith(".html"));
  for (const dirName of ["", "zh-hant/", "zh-hans/"]) {
    for (const f of pages) {
      const path = "docs/" + dirName + f;
      let html;
      try { html = read(path); } catch (e) { if (dirName) continue; throw e; }
      const head = html.slice(0, html.indexOf("</head>"));
      // (the generated pages write their attributes in another order, and close the tag)
      assert.match(head, /<meta (?=[^>]*\bname="color-scheme")(?=[^>]*\bcontent="light dark")[^>]*>/, path);
      assert.match(head, /<meta name="darkreader-lock"\s*\/?>/, path);
    }
  }
});

test("a rubbing or a drawing in a slab is a watermark: the watermark tokens, never a filament's color or an opacity", () => {
  // every rule that paints a decorative layer (a rubbing, the Build head's drawing, Learn's head hairlines) paints it
  // in --rubbing (on the page) or --face-rubbing (on the slab), which design.js holds to 1.1-1.3:1 on what they lie on
  const css = readdirSync(new URL("../docs/css/", import.meta.url)).filter(f => f.endsWith(".css"))
    .map(f => [f, read("docs/css/" + f).replace(/\/\*[\s\S]*?\*\//g, "")]);
  let n = 0;
  for (const [f, text] of css) {
    for (const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!/(^|[\s,>])\.(rub|bgrid|lgrid)\b/.test(m[1])) continue;
      for (const d of m[2].matchAll(/(?:^|;)\s*(fill|stroke)\s*:\s*([^;]+)/g)) {
        n++;
        assert.match(d[2].trim(), /^(none|var\(--(face-)?rubbing\))$/, `${f}: ${m[1].trim()} ${d[1]}:${d[2]}`);
      }
      assert.doesNotMatch(m[2], /(^|;)\s*(opacity|fill-opacity|stroke-opacity)\s*:/, `${f}: ${m[1].trim()} fades a watermark`);
    }
  }
  assert.ok(n >= 6, `${n} watermark paints`);
});

test("below 1024 px a page head's rubbing adds no height: beside the mark at the slab's top right, the drawing hidden", () => {
  // Alex, 2026-12-02: a room at the slab's foot for the rubbing left a blank stretch under the buttons. The head is as
  // tall as its words: nothing pads a page head for its rubbing, which is placed from the head's top (under the bar, to
  // the mark's foot, 1.58em of a mark at display size) and cut by the slab's right edge; the Build head's drawing is
  // hidden there. (The readability pass measures each head against main's, 320 to 428 px, in three languages.)
  const css = f => read("docs/css/" + f).replace(/\/\*[\s\S]*?\*\//g, "");
  const media = (text, q) => [...text.matchAll(/@media\(([^)]*)\)\{((?:[^{}]|\{[^{}]*\})*)\}/g)].filter(m => m[1] === q).map(m => m[2]).join("");
  const site = css("site.css"), phone = media(site, "max-width:1023px");
  for (const f of readdirSync(new URL("../docs/css/", import.meta.url)).filter(f => f.endsWith(".css"))) {
    assert.doesNotMatch(css(f), /--rub-room/, f);
    for (const m of css(f).matchAll(/([^{}]*\.phead[^{}]*)\{([^{}]*)\}/g)) {
      if (/:has\([^)]*\.rub/.test(m[1])) assert.doesNotMatch(m[2], /padding/, `${f}: ${m[1].trim()} pads a head for its rubbing`);
    }
  }
  const rule = phone.match(/\.phead > \.rub,\.phead > \.wrap > \.rub\{([^}]*)\}/);
  assert.ok(rule, "the phone rule for a head's rubbing");
  assert.match(rule[1], /right:-[\d.]+em/); assert.match(rule[1], /height:calc\(1\.58em \+ var\(--band-top\) - 10px\)/);
  assert.match(phone, /\.phead > \.rub\{top:calc\(var\(--nav-h\) \+ 10px\)\}/);
  assert.match(phone, /\.phead > \.wrap > \.rub\{top:calc\(10px - var\(--band-top\)\)\}/);
  assert.match(media(css("build.css"), "max-width:1023px"), /\.bgrid\{display:none\}/);
});

test("a chapter's rubbing lies wholly inside its chapter: cut only by an outer edge, never by a flat line mid-page", () => {
  // Alex, 2026-12-02 (iPhone, home): Play's ancient 將 was cut by a flat line at its chapter's top until it scrolled
  // under the stage. Outside a page head (whose rubbing the slab's own rounded edge may cut), no rule places a rubbing
  // above or below its box: no negative top or bottom, no transform. (The readability pass checks every rubbing's ink
  // against its clipping box in the browser, every page, 320 to 1440 px, three languages.)
  const HEADS = /\.(phead|lhead|bhead|cphead|srchead|shead)\b/;
  let n = 0;
  for (const f of readdirSync(new URL("../docs/css/", import.meta.url)).filter(f => f.endsWith(".css"))) {
    const text = read("docs/css/" + f).replace(/\/\*[\s\S]*?\*\//g, "");
    for (const m of text.matchAll(/([^{}]*\.rub\b[^{}]*)\{([^{}]*)\}/g)) {
      const sel = m[1].trim().split(",").filter(s => /\.rub\b/.test(s) && !HEADS.test(s));
      if (!sel.length) continue;
      n++;
      assert.doesNotMatch(m[2], /(^|;)\s*(top|bottom)\s*:\s*(-|calc\(\s*-)/, `${f}: ${sel.join(",")} rises out of its box`);
      assert.doesNotMatch(m[2], /(^|;)\s*transform\s*:/, `${f}: ${sel.join(",")} is moved by a transform`);
    }
  }
  assert.ok(n >= 5, `${n} chapter and panel rubbing rules`);
});
