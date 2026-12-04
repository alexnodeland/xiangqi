// Design's held column (docs/css/studio.css): from 860 px the stage, its tools, the pieces and the link are held beside
// the controls, under the bar, the stage taking what the window leaves. Alex, 2026-12-03: at 1024 x 640 "the held
// controls column is taller than the window", and at 860 x 640 too: the stage's floor, 250 px, pushed the link's row
// under the window's foot. The floor is 170 px now, and a window too short even for that isn't held: the column scrolls
// with the page as one. This reads those rules and lays the column out at every window height, as the CSS does. The
// column under the stage (the turn and fold row, the pieces, the link's row) was measured in a browser (Chromium in EN,
// 繁 and 粵, WebKit in EN; the board and the full set; a piece chosen, the link copied; 2026-12-03): at most 345 px from
// 1024 px wide, and at most 392 px between 860 and 1023, where it is tallest near 1023 in English (the pieces at their
// full 54 px, the link's sentence and its buttons on two rows, a chosen piece's line ten pixels taller than the fold's).
// The link copied takes its sentence's place, so it adds nothing. My designs (2026-12-04) added its button to the link's
// row, which wraps under the sentence from 1024 px: measured again (Chromium in EN, 繁 and 粵, a design named with 40
// characters and Custom, the board, the full set and a piece; WebKit in EN), at most 374 px from 1024 wide (the link's
// row 29 px taller; --keep 88, the stage at 1024 x 640 193 px) and 393 between 860 and 1023 (Start over moved into My
// designs' panel, so the row is the sentence and two buttons, as it was). `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const CSS = read("docs/css/studio.css").replace(/\/\*[\s\S]*?\*\//g, ""), SITE = read("docs/css/site.css");
const NAV = +SITE.match(/--nav-h:(\d+)px/)[1];
const GAP = 10;  // the held column's top: calc(var(--nav-h) + 10px)
const REST = { narrow: 393, wide: 374 };  // measured: the column under the stage (above)

function block(query) {
  const i = CSS.indexOf(`@media${query}{`);
  assert.ok(i >= 0, `no block @media${query}`);
  let d = 0;
  const j = CSS.indexOf("{", i);
  for (let k = j; k < CSS.length; k++) {
    if (CSS[k] === "{") d++;
    else if (CSS[k] === "}" && --d === 0) return CSS.slice(j + 1, k);
  }
  throw new Error("unclosed " + query);
}

test("Design's held column fits the window down to its floor, and below that it isn't held", () => {
  const held = block("(min-width:860px)"), wide = block("(min-width:1024px)");
  const m = held.match(/\.studio\{--keep:(\d+)px;--stage-h:clamp\((\d+)px,calc\(100svh - var\(--nav-h\) - (\d+)px - var\(--keep\)\),(\d+)px\)/);
  assert.ok(m, "the held stage's height: what the window leaves, between a floor and a ceiling");
  const [, keepNarrow, FLOOR, TOOLS, CEIL] = m.map(Number);
  const keepWide = +wide.match(/\.studio\{--keep:(\d+)px;/)[1];
  assert.match(held, /\.viewcol\{position:sticky;top:calc\(var\(--nav-h\) \+ 10px\)\}/);
  // where it isn't held: a short window, by the band's width
  const q = CSS.match(/@media\(min-width:860px\) and \(max-width:1023px\) and \(max-height:(\d+)px\),\(min-width:1024px\) and \(max-height:(\d+)px\)\{/);
  assert.ok(q, "the short window's query");
  const [, shortNarrow, shortWide] = q.map(Number);
  const loose = block(q[0].slice(6, -1));
  assert.match(loose, /\.viewcol\{position:relative;top:auto\}/, "not held: it scrolls with the page as one");
  assert.match(loose, /\.studio\{--stage-h:clamp\(\d+px,\d+svh,\d+px\)\}/, "its stage most of the window");
  const stage = (vh, keep) => Math.min(CEIL, Math.max(FLOOR, vh - NAV - TOOLS - keep));
  for (const [band, keep, rest, short] of [["860-1023", keepNarrow, REST.narrow, shortNarrow], ["1024+", keepWide, REST.wide, shortWide]]) {
    // every window tall enough to hold it: the whole column, its link's row last, inside the window
    for (let vh = short + 1; vh <= 1600; vh++) {
      const foot = NAV + GAP + stage(vh, keep) + rest;
      assert.ok(foot <= vh, `${band} x ${vh}: the held column's foot at ${foot}`);
    }
    // and the short window is where the floor no longer leaves room (a few pixels to spare, no more)
    const need = NAV + GAP + FLOOR + rest;
    assert.ok(short >= need - 1 && short <= need + 8, `${band}: held from ${short + 1} px tall, whole from ${need}`);
  }
  // the windows Alex named: 1024 x 640 and 860 x 640 held, the stage above the floor at 1024; 1440 x 900 as it was
  assert.equal(stage(640, keepWide), 193);
  assert.ok(640 > shortNarrow && 640 > shortWide);
  assert.equal(stage(900, keepWide), 453, "1440 x 900: its stage 8 px shorter than before My designs");
  assert.ok(FLOOR <= 170);
  // the link copied takes its sentence's place, so the held column never grows by a row while it shows
  assert.match(CSS, /\.keep:has\(\.copied:not\(:empty\)\) \.keepnote\{display:none\}/);
  assert.match(CSS, /\.copied\{order:-1;flex:1 1 17em;/);
  // the held column's narrowest stage (860-899 px) leaves no room beside the turn buttons for the English hint's two
  // lines (it ran 10 px under them at 860); the Chinese hint is one line, and stays
  assert.match(CSS, /@media\(min-width:860px\) and \(max-width:899px\)\{html\[lang=en\] \.sstage \.hint\{display:none\}\}/);
});
