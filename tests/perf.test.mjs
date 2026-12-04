// The site's performance contracts (2026-12-03, Alex: "The website is a bit slow on the homepage on mobile now… do a
// performance optimization across the whole site"). Each was measured in a browser (390 x 844 at DPR 3, 4x CPU, Fast 4G,
// and WebKit) and is held here by the code that keeps it, as the rest of the site's checks are: `node --test
// "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const css = read("docs/css/site.css");
const hero = (() => { const h = read("docs/index.html"), i = h.indexOf("/* 象 grows up."); return h.slice(i, h.indexOf("</script>", i)); })();
const fn = (src, head) => { const i = src.indexOf(head); assert.ok(i >= 0, "found: " + head); let d = 0, j = src.indexOf("{", i); for (let k = j; k < src.length; k++) { if (src[k] === "{") d++; else if (src[k] === "}" && --d === 0) return src.slice(i, k + 1); } return ""; };

// The head's 象 cycle redraws while it's on screen. It had the whole head repainted every frame (Safari's GPU process at a
// quarter of a core, held 1%), and a layout every frame from the scale's cursor (left: calc(… var(--at) …)): now each form
// is a layer of its own, the one receding fades as its layer, only the form being written repaints, and the cursor rides
// a transform (Safari's GPU process 27% -> 3%; Chromium's main thread at 4x 11% -> 8%, 41 layouts a second -> 28).
test("the head's 象: each form its own layer, the cursor moved by a transform, no layout a frame", () => {
  assert.match(hero, /classList\.add\("lin-one"\)|"lin-art lin-one"/, "each form is wrapped in an svg of its own");
  const draw = fn(hero, "const draw = x =>");
  assert.doesNotMatch(draw, /--at/, "draw() writes no custom property for the cursor (a style recalc and a layout a frame)");
  assert.doesNotMatch(draw, /forms\.forEach\([^)]*\)\s*=>[^]*?style\.opacity/, "the forms' opacity is their layers'");
  assert.match(draw, /layers\.forEach/, "draw() fades the layers");
  assert.match(fn(hero, "const place = a =>"), /style\.transform\s*=\s*`translateX\(/, "the cursor is placed by a transform");
  assert.match(hero, /new ResizeObserver\(/, "the scale's width is measured by an observer, never as the cursor moves");
  assert.doesNotMatch(fn(hero, "const place = a =>"), /getBoundingClientRect|clientWidth|offset(Width|Left)/, "place() reads no layout");
  assert.match(css, /\.lin-cur\{[^}]*will-change:transform/, "the cursor is a layer of its own");
  assert.match(css, /\.lin-one\.live\{will-change:opacity\}/, "the moving forms are layers while they move");
  assert.match(hero, /if \(!fontOk\)/, "the font is asked about until it's in, not every frame");
  // and each form's pen (its mask and the strokes' clips) lives in the form's own layer: in iOS Safari a mask in another
  // svg never repainted the form it masks, so the writing showed a dot and then the whole form (Alex's iPhone, 2026-12-04;
  // the iOS 26 simulator showed it, and the fix)
  const pens = fn(hero, "const pens = forms.map(");
  assert.match(pens, /const own = layers\[i\] === f \? defs : layers\[i\]\.insertBefore\(document\.createElementNS\(NS, "defs"\)/);
  assert.match(pens, /el\("mask", [^\n]*, own\);/, "the mask is made in the form's layer");
  assert.match(pens, /el\("clipPath", [^\n]*, own\);/, "the strokes' clips too");
  assert.doesNotMatch(pens, /\}, defs\)/, "nothing of a pen is left in the art's defs");
});

// Build's pauses (pauses.js) wrote their overlay again as markup every frame of a move (a parse, a style for every
// element and a layout a frame), and three.js looked every part's program up again at each of a frame's two passes (the
// normals' target and the screen differed in output space): on a phone the page's scroll kept the main thread half busy.
// The overlay is now patched in place and both passes share one output space (the scroll's main thread 2.7 s -> 1.4 s at
// 4x; every figure pixel-identical in both modes, at every pause).
const pauses = read("docs/js/pauses.js");
test("the pauses' overlay is patched in place, and its two passes keep one program each", () => {
  const ov = fn(pauses, "    function overlay() {");
  assert.doesNotMatch(ov, /innerHTML\s*=\s*o\b|svg\.innerHTML/, "the overlay isn't written again as markup");
  assert.match(ov, /patch\(svg, o\)/, "it is laid on the svg's own elements");
  const p = fn(pauses, "function patch(parent, nodes) {");
  assert.match(p, /was\[k\] !== n\.a\[k\]/, "an attribute is written only when it changed");
  assert.match(p, /e\.xqC !== c/, "a text is written only when it changed");
  assert.match(pauses, /r\.outputColorSpace = THREE\.LinearSRGBColorSpace/, "the screen's output space is the normals' target's");
  assert.doesNotMatch(pauses, /#include <(colorspace|tonemapping)_fragment>|linearToOutputTexel/, "and no shader converts its output, so nothing drawn changes");
  assert.doesNotMatch(ov, /querySelector/, "the overlay finds nothing in the page as it draws");
});

// Every first paint waited on stylesheets from other origins: three from Google Fonts on every page, two more from
// jsDelivr on the Simplified ones (whose mainland font then came in ~60 kB slices, 0.8-1.8 MB a page). The fonts are now
// subsets served with the site (src/fonts.py, src/i18n.py): no page links a stylesheet from anywhere else, and the faces
// a first screen sets are preloaded from its own origin.
test("no page waits on a stylesheet from another origin, and its fonts are its own", () => {
  const pages = ["", "zh-hant/", "zh-hans/", "yue/"].flatMap(d => readdirSync(new URL("../docs/" + d, import.meta.url)).filter(f => f.endsWith(".html")).map(f => "docs/" + d + f));
  assert.ok(pages.length >= 50, "every page in every language: " + pages.length);
  for (const p of pages) {
    const html = read(p);
    for (const l of html.match(/<link\b[^>]*>/g) || []) {
      if (!/\brel="?stylesheet/.test(l)) continue;
      const href = (l.match(/href="([^"]*)"/) || [])[1] || "";
      assert.ok(!/^(https?:)?\/\//.test(href), `${p}: a stylesheet from another origin: ${href}`);
    }
    assert.match(html, /<link rel="preload" href="(\.\.\/)?fonts\/[\w-]+\.woff2\?v=[0-9a-f]+" as="font" type="font\/woff2" crossorigin>/, p + ": its first screen's fonts preloaded");
    assert.doesNotMatch(html, /rel="preconnect"/, p + ": nothing to connect to before the first paint");
  }
});

// Design fetched its 2.4 MB of models, and Build's pauses three.js and theirs, on any line: on Slow 4G at 4x Design's
// main thread was busy half a second with them and the pauses page's 0.4 s. On a slow line (js/line.js, the landing
// page's judgment: Save-Data, 2G or 3G, or the page's own first downloads slow) they now wait for the reader to ask,
// the printed face (Design) and the list (Build) standing for them till then.
test("Design's model and Build's pauses wait for the reader on a slow line", () => {
  const line = read("docs/js/line.js"), studio = read("docs/js/studio.js"), pz = read("docs/build-pauses.html");
  assert.match(line, /saveData/); assert.match(line, /\(2g\|3g\)/); assert.match(line, /rtt > 300 \|\| rate < 250/);
  assert.match(studio, /import \{ slow \} from "\.\/line\.js\?v=[0-9a-f]+";/, "the studio asks the line");
  assert.match(studio, /let askedFor = !slow\(\);/);
  assert.match(studio, /if \(!renderer\) \{ failed\(\); return; \}\n  if \(!askedFor\) \{ offer\(\); return; \}\n  const names = /, "no model before it's asked for");
  assert.match(fn(studio, "function offer() {"), /t\("Load the model"\)/);
  assert.match(pz, /const line = import\(root \+ "js\/line\.js\?v=[0-9a-f]+"\);/, "the pauses fetch the judgment as the page loads");
  assert.match(pz, /line\.then\(L => L\.slow\(\), \(\) => false\)\.then\(slow => \{\s*if \(!slow\) \{ go\(\); return; \}/, "and ask it as the figure nears");
  assert.match(pz, /t\("Draw the pauses from the models"\)/);
});
