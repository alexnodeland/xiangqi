// The site's performance contracts (2026-12-03, Alex: "The website is a bit slow on the homepage on mobile now… do a
// performance optimization across the whole site"). Each was measured in a browser (390 x 844 at DPR 3, 4x CPU, Fast 4G,
// and WebKit) and is held here by the code that keeps it, as the rest of the site's checks are: `node --test
// "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
});
