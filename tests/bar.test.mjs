// docs/js/bar.js and the bar's markup: the mode (the two generals, a tap turns the piece over) and the colourway (the
// studio's themes, a quick switch), the same on every page in every language, every word translated, and the design
// helpers the switch saves through. `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import * as D from "../docs/js/design.js";
import { icon } from "../docs/js/piece.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const STUDIO = JSON.parse(read("data/studio.json")), CATALOGUE = JSON.parse(read("data/bambu-pla.json"));
const PAGES = [...readdirSync(new URL("../docs/", import.meta.url)).filter(f => f.endsWith(".html")).map(f => "docs/" + f),
  ...["zh-hant", "zh-hans"].flatMap(d => readdirSync(new URL(`../docs/${d}/`, import.meta.url)).filter(f => f.endsWith(".html")).map(f => `docs/${d}/${f}`))];
// the bar's own controls, from the mode's button to the colourway's dropdown, each tag's attributes in one order (the
// Chinese pages are written by BeautifulSoup, which sorts them and writes a bare attribute as ="")
const tags = html => html
  .replace(/<([a-zA-Z]+)((?:\s+[a-zA-Z0-9:_-]+(?:="[^"]*")?)*)\s*(\/?)>/g, (m, tag, attrs, sl) => {
    const a = [...attrs.matchAll(/\s+([a-zA-Z0-9:_-]+)(?:="([^"]*)")?/g)].map(x => ` ${x[1].toLowerCase()}="${x[2] || ""}"`).sort().join("");
    return `<${tag.toLowerCase()}${a}>` + (sl ? `</${tag.toLowerCase()}>` : "");
  });
const controls = html => { const m = html.match(/<button[^>]*class="mode"[\s\S]*?<\/details>/); return m && tags(m[0]); };

test("every page's bar has the mode and the colourway, the same markup in every language", () => {
  const en = controls(read("docs/index.html"));
  assert.ok(en, "index.html has the bar's controls");
  for (const f of PAGES) {
    const c = controls(read(f));
    assert.ok(c, f);
    // (the Chinese pages sit one folder down, so their tops' sheet is ../data/; BeautifulSoup writes the rest the same)
    assert.equal(c.replace(/\.\.\/data\//g, "data/"), en, f);
    assert.ok(tags(read(f)).includes(`<script src="${f.includes("/zh-") ? "../" : ""}js/bar.js?v=`) && /<script[^>]*type="module"[^>]*js\/bar\.js|<script[^>]*js\/bar\.js[^>]*type="module"/.test(read(f)), f);
  }
  // the generals are drawn as every piece standing alone is (piece.js icon()), red first: the light mode's
  // (each side in its own box, which the mode shows or hides)
  assert.ok(en.includes(tags(`<span class="coin"><span class="face">${icon({ side: "red", kind: "general" })}</span>` +
    `<span class="face">${icon({ side: "black", kind: "general" })}</span></span>`)));
  // one side shown by the mode, no 3-D (WebKit drew the far side of a 3-D flip, mirrored)
  assert.doesNotMatch(read("docs/css/site.css").replace(/\/\*[\s\S]*?\*\//g, ""), /rotateY|backface-visibility/);
  // its announcement is a status, and its names come from bar.js (in the page's language)
  assert.ok(en.includes(tags('<span class="sr mode-said" role="status" data-i18n-skip></span>')));
});

test("every word the bar shows is translated", () => {
  const src = read("docs/js/bar.js"), zh = JSON.parse(read("data/i18n/zh-Hant.json")).js;
  const said = [...src.matchAll(/\bt\("([^"]+)"\)/g)].map(m => m[1]);
  for (const k of ["SWITCH", "SAID"]) for (const m of src.match(new RegExp(`const ${k} = \\{([^}]*)\\}`))[1].matchAll(/"([^"]+)"/g)) said.push(m[1]);
  assert.ok(said.length >= 9, said.join(" | "));
  for (const s of said) assert.ok(zh[s], `no translation for "${s}"`);
  assert.equal(zh["Colourway: {name}"].includes("{name}"), true);
});

test("a colourway keeps the reader's inscriptions and view; the first theme is no design at all", () => {
  const stored = "d=1&board=10104.10100.10101&red=13405.10401.10205&black=10604.11602.10100&off=river.numbers&view=red-horse";
  const ink = STUDIO.themes.find(t => t.id === "ink");
  const text = D.withTheme(stored, ink), p = new URLSearchParams(text);
  assert.deepEqual([p.get("board"), p.get("red"), p.get("black"), p.get("off"), p.get("view")],
    [ink.board.join("."), ink.red.join("."), ink.black.join("."), "river.numbers", "red-horse"]);
  assert.equal(D.themeOf(D.parse(text, STUDIO, CATALOGUE), STUDIO), "ink");
  assert.equal(D.themeOf(D.parse(stored, STUDIO, CATALOGUE), STUDIO), null, "the reader's own colours");
  assert.equal(D.themeOf(null, STUDIO), STUDIO.themes[0].id, "no design: the first theme");
  // choosing the first theme, nothing left off, is the site's own look: no note, no classes, no custom properties
  const first = D.resolve(D.withTheme("d=1&view=board", STUDIO.themes[0]), STUDIO, CATALOGUE);
  assert.deepEqual([first.custom, first.vars, first.cls], [false, {}, ""]);
  // every theme reads as itself
  for (const t of STUDIO.themes) assert.equal(D.themeOf(D.parse(D.withTheme(null, t), STUDIO, CATALOGUE), STUDIO), t.id);
});

test("a design is shown at once through one door, which the studio and the bar share", () => {
  const src = read("docs/js/design.js");
  assert.match(src, /export async function applyDesign\(stored\) \{/);
  assert.match(src, /export function use\(stored\) \{\n  store\.set\(ORIGINAL, null\);\n  return applyDesign\(stored\);/);
  // what follows a design saved in another tab follows one shown on this page too: the same storage event
  assert.match(src, /window\.dispatchEvent\(new StorageEvent\("storage", \{ key: STORE, newValue: stored \}\)\)/);
  // the studio takes a colourway chosen in its bar as it takes a pasted link
  assert.match(read("docs/js/studio.js"), /addEventListener\("hashchange", \(\) => \{/);
  assert.match(read("docs/js/bar.js"), /dispatchEvent\(new HashChangeEvent\("hashchange"\)\)/);
});

test("the mode is site.css's to show: data-theme picks every light-dark() pair, and the general turns with it", () => {
  const css = read("docs/css/site.css");
  assert.ok(css.includes(":root[data-theme=light]{color-scheme:light}") && css.includes(":root[data-theme=dark]{color-scheme:dark}"));
  assert.ok(css.includes(":root[data-theme=dark] .mode .coin .face+.face{visibility:visible}"));
  assert.ok(css.includes("@media(prefers-color-scheme:dark){:root:not([data-theme=light]) .mode .coin .face{visibility:hidden}"));
  // and nothing else asks the system which mode it is in, which a reader's choice would not reach
  for (const f of readdirSync(new URL("../docs/css/", import.meta.url))) {
    const c = read("docs/css/" + f).replace(/\/\*[\s\S]*?\*\//g, "");
    for (const m of c.matchAll(/@media[^{]*prefers-color-scheme[^{]*\{([^{}]*)\{/g)) assert.match(m[1], /\.mode \.coin/, f);
  }
});

test("an edit shows itself: \"Show the original\" turns off when a design changes, not when the studio only opens", () => {
  const src = read("docs/js/design.js"), body = src.match(/export async function applyDesign\(stored\) \{([\s\S]*?)\n\}/)[1];
  assert.match(body, /if \(keyOf\(stored\) !== keyOf\(store\.get\(STORE\)\)\) store\.set\(ORIGINAL, null\);\n  save\(stored,/);
  // the studio wears what it edits through it
  assert.match(read("docs/js/studio.js"), /D\.applyDesign\(h\)/);
});

test("the one toggle is a radio group too: arrow keys, one tab stop, and a chosen edge that reads on any ground", () => {
  const css = read("docs/css/site.css"), bar = read("docs/js/bar.js");
  assert.ok(css.includes(".seg button[aria-pressed=true],.seg button[aria-checked=true]{background:var(--board);border-color:var(--chosen-edge)"));
  assert.ok(css.includes("--chosen-edge:var(--mark-ink);"), "the marks' ink: 3:1 on the ground in every design (chrome.test.mjs)");
  for (const k of ["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown", "Home", "End"]) assert.ok(bar.includes(k), k);
  assert.match(bar, /if \(e\.defaultPrevented \|\| e\.altKey \|\| e\.ctrlKey \|\| e\.metaKey\) return;/, "a key a page handles stays its own");
  assert.match(bar, /b\.tabIndex = b === on \? 0 : -1/);
});

test("a range is flat: its track one colour, its thumb the piece's body edged to read on the ground", () => {
  const css = read("docs/css/site.css").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const m of css.matchAll(/input\[type=range\][^{]*\{([^}]*)\}/g)) assert.doesNotMatch(m[1], /gradient/, m[0].slice(0, 80));
  assert.match(css, /--puck:var\(--act\);/);
  assert.ok(css.includes("background:var(--puck);box-shadow:var(--sh-1),0 0 0 1.5px var(--act-edge)}"));
  assert.doesNotMatch(css, /radial-gradient/, "no radial light anywhere in the chrome");
});

test("the colophon is short, on every page in every language, and every attribution stays on each", () => {
  for (const f of PAGES) {
    const html = read(f), foot = (html.match(/<footer class="site-foot[\s\S]*?<\/footer>/) || [""])[0];
    assert.ok(foot, f);
    // the mark and its one line; one row of what a reader may still want (the bar has the pages)
    assert.match(foot, /<div class="fbrand"><span [^>]*class="say"/, f);
    const row = (foot.match(/<nav [^>]*class="fnav"[^>]*>([\s\S]*?)<\/nav>/) || [])[1];
    assert.ok(row, f);
    const hrefs = [...row.matchAll(/href="([^"]+)"/g)].map(m => m[1].replace(/^\.\.\//, ""));
    assert.deepEqual(hrefs.map(h => h.replace(/\/releases\/tag\/v[\d.]+$/, "/releases/tag/v")),
      ["https://github.com/alexnodeland/xiangqi", "https://github.com/alexnodeland/xiangqi/releases/tag/v",
        "https://github.com/alexnodeland/xiangqi/issues", "sources.html"], f);
    assert.doesNotMatch(foot, /<h4>|aria-label="(The set|Made with|本套棋|製作素材|本套棋|制作素材)"/, f);
    // the small print, folded on a phone (bar.js opens it on a wider screen): the model's licence and its author, the
    // code's, the engine's GPL, the fonts'
    const legal = (foot.match(/<details[^>]*class="lic"[^>]*>[\s\S]*?<p class="legal">([\s\S]*?)<\/p>\s*<\/details>/) || [])[1];
    assert.ok(legal, f);
    for (const must of ["https://makerworld.com/models/153096", "https://creativecommons.org/licenses/by-nc-sa/4.0/", "MIT", "GPL", "OFL"]) {
      assert.ok(legal.includes(must), `${f}: the small print without ${must}`);
    }
  }
});

test("the Sources page carries the credits the footer gave up, and the play page's engine notice with its links", () => {
  for (const d of ["", "zh-hant/", "zh-hans/"]) {
    const html = read(`docs/${d}sources.html`), credits = (html.match(/<div class="bib-g credits" id="credits">([\s\S]*?)<\/div>/) || [])[1];
    assert.ok(credits, d);
    for (const href of ["https://makerworld.com/models/153096", "https://commons.wikimedia.org/wiki/Commons:Ancient_Chinese_characters_project",
      "https://github.com/lxgw/LxgwWenKai", "https://fonts.google.com/noto", "https://www.freecad.org/", "https://github.com/xqbase/xqwlight"]) {
      assert.ok(credits.includes(`href="${href}"`), `${d}sources.html: ${href}`);
    }
    const note = (credits.match(/<p class="credit-note" id="xqwlight">([\s\S]*?)<\/p>/) || [])[1];  // the play menu's About the computer
    assert.ok(note, d);
    for (const href of ["vendor/xqwlight-6221733/LICENSE", "vendor/xqwlight-6221733/README.md"]) assert.ok(note.includes(href), `${d}: ${href}`);
  }
});
