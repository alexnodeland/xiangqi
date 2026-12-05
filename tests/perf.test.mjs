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
    assert.match(html, /<link rel="preload" href="(\.\.\/)?fonts\/(first\/)?[\w-]+\.woff2\?v=[0-9a-f]+" as="font" type="font\/woff2" crossorigin>/, p + ": its first screen's fonts preloaded");
    assert.doesNotMatch(html, /rel="preconnect"/, p + ": nothing to connect to before the first paint");
  }
});

// A Chinese page's Chinese faces are ~300 kB a weight: the 400 preloaded whole held up its first paint, and till they
// came its first screen stood in a fallback font (0.6-1.3 s in Chromium on Fast 4G at 4x CPU, 0.16 s in WebKit). Each
// Chinese page now preloads small faces of its own with just what its first screen shows (src/fonts.py, from
// data/first-screen.json), before anything else, and declares them after its language's sheet: of faces whose ranges
// overlap the last declared is asked first, so they draw what they hold, and the whole faces the rest as they come.
test("a Chinese page's first screen comes in faces of its own, preloaded first and declared after its sheet", () => {
  const manifest = JSON.parse(read("docs/fonts/fonts.json"));
  const whole = new Set(manifest.faces.filter(f => [...f.chars].some(c => c.codePointAt(0) >= 0x2e80) && f.langs[0] !== "en").map(f => f.file));
  let n = 0;
  for (const d of ["zh-hant", "zh-hans", "yue"]) {
    for (const f of readdirSync(new URL("../docs/" + d, import.meta.url)).filter(f => f.endsWith(".html"))) {
      const html = read(`docs/${d}/${f}`), p = `${d}/${f}`;
      // (the offline page has none: only Play's worker serves it, from its cache, with its language's whole faces;
      // src/i18n.py UNMEASURED)
      if (f === "offline.html") { assert.ok(!html.includes("<script>(function(f,w)"), p); continue; }
      const block = html.slice(html.indexOf("<!-- fonts:"), html.indexOf("<!-- /fonts -->"));
      const own = JSON.parse(block.match(/<script>\(function\(f,w\)[\s\S]*?\)\((\[[^\]]*\]),\[[^\]]*\]\)<\/script>/)[1]).map(h => h.replace(/^\.\.\/fonts\/|\?v=.*$/g, ""));
      const links = [...block.matchAll(/<link rel="preload" href="\.\.\/fonts\/([^"?]+)\?v=[0-9a-f]+"/g)].map(m => m[1]);
      const pre = [...own, ...links];
      assert.ok(own.length && own.every(x => x.startsWith("first/")) && block.indexOf("<script>") < block.indexOf("<link"), p + ": its own first-screen faces preloaded first");
      assert.deepEqual(pre.filter(x => whole.has(x)), [], p + ": no whole Chinese face preloaded");
      const sheet = block.indexOf('rel="stylesheet"'), style = block.indexOf("<style>");
      assert.ok(sheet > 0 && style > sheet, p + ": its own faces declared after its language's sheet");
      for (const x of pre.filter(x => x.startsWith("first/"))) {
        assert.match(block.slice(style), new RegExp(`font-display:swap;src:url\\(\\.\\./fonts/${x.replace(/[.]/g, "\\.")}\\?v=`), p + ": " + x + ", swap: a whole face from the cache draws its characters till it comes");
      }
      n++;
    }
  }
  assert.ok(n >= 39, "every Chinese page: " + n);
  // the preloads are a script's: none when every whole face they stand in for came over the line in the last 10
  // minutes (the cache has it, and draws their characters till they come: a warm navigation's first paint was 90-120
  // ms later for them), else all; each whole face that comes over the line is stamped
  const g = read("docs/zh-hant/guide.html"), m = g.match(/<script>(\(function\(f,w\)[\s\S]*?\}\))\((\[[^\]]*\]),(\[[^\]]*\])\)<\/script>/);
  const run = (store, entries) => {
    const added = [], d = { createElement: () => ({}), head: { appendChild: l => added.push(l.href) } };
    let seen = null;
    const PO = function (cb) { this.observe = () => { seen = () => cb({ getEntries: () => entries }); }; };
    new Function("document", "localStorage", "PerformanceObserver", "Date", "return " + m[1])(d, store, PO, { now: () => 1e9 })(JSON.parse(m[2]), JSON.parse(m[3]));
    return { added, seen };
  };
  const store = (o = {}) => ({ getItem: k => o[k] ?? null, setItem: (k, v) => { o[k] = String(v); }, o });
  const wf = JSON.parse(m[3]);
  assert.equal(run(store(), []).added.length, JSON.parse(m[2]).length, "cold: every own face preloaded");
  assert.equal(run(store(Object.fromEntries(wf.map(u => ["xq-font:" + u, 1e9 - 6e4]))), []).added.length, 0, "the whole faces a minute old: none");
  assert.equal(run(store(Object.fromEntries(wf.map(u => ["xq-font:" + u, 1e9 - 9e5]))), []).added.length, JSON.parse(m[2]).length, "fifteen minutes old: all");
  const st = store(), r = run(st, [{ name: "https://x/fonts/" + wf[0], transferSize: 300000 }, { name: "https://x/fonts/first/a.woff2?v=1", transferSize: 9000 }, { name: "https://x/fonts/" + wf[1], transferSize: 0 }]);
  r.seen();
  assert.deepEqual(Object.keys(st.o), ["xq-font:" + wf[0]], "a whole face that came over the line is stamped as it ends (a resource observer: WebKit fires no loadingdone); a first face, or one from the cache, isn't");
  // the head's kaishu is written with its pen once a face that draws 象 is in: document.fonts.check() waits for every
  // face whose range holds it, and a Simplified page needs its whole named face for nothing else (so it never came)
  assert.doesNotMatch(hero, /document\.fonts\.check\(/, "the head asks for a face that draws 象, not for every face that could");
  assert.match(hero, /\[\.\.\.document\.fonts\]\.some\(f => f\.status === "loaded" && f\.family\.replace\(\/"\/g, ""\) === "LXGW WenKai TC" && [^;]*holds\(f\.unicodeRange, 0x8C61\)\)/);
  const holds = eval(hero.match(/const holds = (\(range, c\) => .*);\n/)[1]);
  assert.ok(holds("U+20-7E,U+8C61", 0x8c61) && holds("U+8000-8FFF", 0x8C61) && holds("u+8c61", 0x8C61) && !holds("U+4E00-8C60,U+8C62", 0x8C61));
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
