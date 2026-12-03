// docs/js/bar.js and the bar's markup: the look, one chip on every page and at every width (the general of the side the
// page shows, on a point of the reader's board), opening the mode (the two generals, the one toggle) and the colorways
// (the studio's themes, a quick switch), the same on every page in every language, every word translated, and the
// design helpers the switch saves through. `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import * as D from "../docs/js/design.js";
import { icon } from "../docs/js/piece.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const STUDIO = JSON.parse(read("data/studio.json")), CATALOGUE = JSON.parse(read("data/bambu-pla.json"));
const PAGES = [...readdirSync(new URL("../docs/", import.meta.url)).filter(f => f.endsWith(".html")).map(f => "docs/" + f),
  ...["zh-hant", "zh-hans", "yue"].flatMap(d => readdirSync(new URL(`../docs/${d}/`, import.meta.url)).filter(f => f.endsWith(".html")).map(f => `docs/${d}/${f}`))];
// the bar's own controls, the look's chip and its status, each tag's attributes in one order (the Chinese pages are
// written by BeautifulSoup, which sorts them and writes a bare attribute as ="")
const tags = html => html
  .replace(/<([a-zA-Z]+)((?:\s+[a-zA-Z0-9:_-]+(?:="[^"]*")?)*)\s*(\/?)>/g, (m, tag, attrs, sl) => {
    const a = [...attrs.matchAll(/\s+([a-zA-Z0-9:_-]+)(?:="([^"]*)")?/g)].map(x => ` ${x[1].toLowerCase()}="${x[2] || ""}"`).sort().join("");
    return `<${tag.toLowerCase()}${a}>` + (sl ? `</${tag.toLowerCase()}>` : "");
  });
const controls = html => { const m = html.match(/<details[^>]*class="look-chip"[\s\S]*?<\/details>\s*<span[^>]*mode-said[^>]*><\/span>/); return m && tags(m[0]); };
const header = html => (html.match(/<header class="site-nav[\s\S]*?<\/header>/) || [""])[0];
const footer = html => (html.match(/<footer class="site-foot[\s\S]*?<\/footer>/) || [""])[0];

test("every page's bar has the look, the same markup in every language", () => {
  const en = controls(read("docs/index.html"));
  assert.ok(en, "index.html has the bar's look");
  for (const f of PAGES) {
    const c = controls(read(f));
    assert.ok(c, f);
    // (the Chinese pages sit one folder down, so their tops' sheet is ../data/; BeautifulSoup writes the rest the same)
    assert.equal(c.replace(/\.\.\/data\//g, "data/"), en, f);
    assert.ok(tags(read(f)).includes(`<script src="${/\/(zh-|yue\/)/.test(f) ? "../" : ""}js/bar.js?v=`) && /<script[^>]*type="module"[^>]*js\/bar\.js|<script[^>]*js\/bar\.js[^>]*type="module"/.test(read(f)), f);
  }
  // the chip: the general of the side shown standing on a point of the reader's board (the face in its case, its two
  // lines, all from the page's own custom properties, so it follows the design without any script); the generals are
  // drawn as every piece standing alone is (piece.js icon()), red first: the light mode's (each side in its own box,
  // which the mode shows or hides)
  assert.ok(en.includes(tags('<span class="lk-face"><svg class="lk-pt" viewBox="0 0 28 28" aria-hidden="true" focusable="false">' +
    '<rect class="lk-f" x="1" y="1" width="26" height="26" rx="6"/><path class="lk-l" d="M2 14h24M14 2v24"/></svg>')));
  // the bar's drawings keep classes of their own: the studio's filament chips are .sw, and site.css's bare .sw (the
  // bar's old swatch, 26 px) once squeezed them into ovals and the bar's swatch into the studio's 44 px circle
  const css = read("docs/css/site.css").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(css, /(^|[\s,}])\.sw[{\s,.:\[]/);
  for (const c of ["lk-pt", "lk-sw", "look-chip", "look-menu", "look-mode", "look-ways", "look-studio", "cw-pick", "lk-face"]) {
    for (const f of readdirSync(new URL("../docs/css/", import.meta.url)).filter(f => f !== "site.css")) assert.ok(!read("docs/css/" + f).includes("." + c), `${f} styles the bar's .${c}`);
  }
  assert.ok(en.includes(tags(`<span class="coin"><span class="face">${icon({ side: "red", kind: "general" })}</span>` +
    `<span class="face">${icon({ side: "black", kind: "general" })}</span></span>`)));
  // one side shown by the mode, no 3-D (WebKit drew the far side of a 3-D flip, mirrored)
  assert.doesNotMatch(read("docs/css/site.css").replace(/\/\*[\s\S]*?\*\//g, ""), /rotateY|backface-visibility/);
  // a 44 px target at every width
  assert.ok(read("docs/css/site.css").includes(".look-chip > summary{list-style:none;display:grid;place-items:center;width:44px;height:44px;"));
  // its announcement is a status, and its names come from bar.js (in the page's language)
  assert.ok(en.includes(tags('<span class="sr mode-said" role="status" data-i18n-skip></span>')));
});

test("one look in every page's bar, the mode inside it, and no colorway in the colophon", () => {
  const src = read("docs/js/bar.js"), css = read("docs/css/site.css").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const f of PAGES) {
    const html = read(f), bar = header(html);
    assert.equal(bar.match(/class="look-chip"/g)?.length, 1, `${f}: one look`);
    // no second way to the mode or the colorways: the general and the swatch were two controls, now one
    assert.doesNotMatch(bar, /class="mode"|class="ways|waymenu/, f);
    assert.doesNotMatch(footer(html), /ways|Colou?rway|配色/, `${f}: the colophon says nothing of the colorway`);
  }
  // the popover holds the mode, the one toggle as a radio group with the two generals, then the colorways, a radio
  // group of their own, then the studio; it fills inside the look, and nothing else of bar.js writes into the colophon
  const menu = src.match(/menu\.innerHTML = ([\s\S]*?);\n/)[1];
  assert.match(menu, /<div class="seg look-mode" role="radiogroup"/);
  assert.match(menu, /data-mode="light"[^`]*\$\{gen\[0\]/);
  assert.match(menu, /\$\{gen\[1\][^`]*\$\{esc\(t\("Dark"\)\)\}/);
  assert.match(menu, /<div class="look-ways" role="radiogroup"/);
  assert.match(menu, /<a class="look-studio" href="studio\.html">/);
  assert.match(src, /const menu = look\.querySelector\("\.look-menu"\)/);
  assert.doesNotMatch(src, /site-foot[^\n]*insertAdjacentHTML|ways-foot|Colou?rway: \{name\}/);
  assert.doesNotMatch(css, /ways-foot|\.waymenu|\.navbar > \.ways/);
  // the same chip on a phone: nothing hides it at any width, and on a phone its popover is a sheet from under the bar
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m[1].split(",").some(sel => /^\.look-chip(\s*>\s*summary)?$/.test(sel.trim()))) assert.doesNotMatch(m[2], /display:none|visibility:hidden/, m[1]);
  }
  assert.match(css, /@media\(max-width:640px\)\{\.look-menu\{position:fixed;top:var\(--nav-h\);/);
  // a phone on its side keeps it whole (the colorways in two columns), and a page come back to has it shut
  assert.ok(css.includes("@media(max-height:520px){.look-menu{width:min(560px,calc(100vw - 24px))}.look-ways{grid-template-columns:1fr 1fr}}"));
  assert.match(src, /addEventListener\("pagehide", \(\) => \{ look\.open = false; \}\);/);
  // a choice keeps it open: choosing marks the list in place (the focused option stays), the mode turns the chip
  assert.match(src, /await Promise\.all\(\[\.\.\.document\.querySelectorAll\("\.look-ways"\)\]\.map\(mark\)\);/);
  assert.match(src, /if \(m\) \{ if \(m\.dataset\.mode !== shown\(\)\) turn\(m\.dataset\.mode\); return; \}/);
  assert.doesNotMatch(src.match(/menu\.addEventListener\("click"[\s\S]*?\n {2}\}\);/)[0], /shut\(/, "a choice never closes the look");
});

test("the language switch opens every language at every width, the one shown marked; on a phone, a sheet", () => {
  const src = read("docs/js/bar.js"), css = read("docs/css/site.css").replace(/\/\*[\s\S]*?\*\//g, "");
  // no direct switch on a phone any more (it left the other script out of reach): the summary opens the menu everywhere
  assert.doesNotMatch(src, /a\.click\(\)|PHONE\.matches && a\b/);
  // a title row with the menu's ×, then a row for each language the menu lists, however many
  assert.match(src, /menu\.insertAdjacentHTML\("afterbegin", `<p class="langs-h">\$\{t\("Language"\)\}<\/p>`\)/);
  assert.ok(css.includes(".langs-h{grid-column:1;grid-row:1;") && css.includes(".langmenu .xclose{grid-column:2;grid-row:1;"));
  assert.match(css, /\.langmenu a\{grid-column:1\/-1;/);
  assert.match(css, /@media\(max-width:640px\)\{\n {2}\.langs summary\{[^}]*\}\n {2}\.langmenu\{position:fixed;top:var\(--nav-h\);/);
  for (const f of PAGES) {
    const menu = (header(read(f)).match(/<div class="langmenu">([\s\S]*?)<\/div>/) || [])[1];
    if (!menu) continue;  // (the 404 page has no switch)
    const langs = [...menu.matchAll(/<a [^>]*>/g)].map(m => (m[0].match(/hreflang="([^"]+)"/) || [])[1]);
    for (const l of ["en", "zh-Hans", "zh-Hant", "yue-Hant"]) assert.ok(langs.includes(l), `${f}: ${l}`);
    const cur = [...menu.matchAll(/<a [^>]*aria-current="true"[^>]*>/g)].map(m => m[0].match(/hreflang="([^"]+)"/)[1]);
    assert.deepEqual(cur, [f.includes("/zh-hant/") ? "zh-Hant" : f.includes("/zh-hans/") ? "zh-Hans" : f.includes("/yue/") ? "yue-Hant" : "en"], f);
  }
});

test("every word the bar shows is translated", () => {
  const src = read("docs/js/bar.js"), zh = JSON.parse(read("data/i18n/zh-Hant.json")).js;
  const said = [...src.matchAll(/\bt\("([^"]+)"\)/g)].map(m => m[1]);
  for (const k of ["WORD", "SAID"]) for (const m of src.match(new RegExp(`const ${k} = \\{([^}]*)\\}`))[1].matchAll(/"([^"]+)"/g)) said.push(m[1]);
  assert.ok(said.length >= 11, said.join(" | "));
  for (const s of said) assert.ok(zh[s], `no translation for "${s}"`);
  for (const k of ["Colors: {mode}", "Colors: {mode}, {name}"]) for (const v of ["{mode}", ...k.includes("{name}") ? ["{name}"] : []]) assert.ok(zh[k].includes(v), k);
  // the strings the bar no longer shows are gone with it (their British spellings went too, and just spelling-check holds
  // every key to American: "Colorway", "Colors: {mode}" and "Your own colors" are the bar's own words again)
  for (const k of ["Colorway: {name}", "Turn to the black side (dark)", "Turn to the red side (light)", "Mix your own in the studio"]) assert.equal(zh[k], undefined, k);
});

test("a colorway keeps the reader's inscriptions and view; the first theme is no design at all", () => {
  const stored = "d=1&board=10104.10100.10101&red=13405.10401.10205&black=10604.11602.10100&off=river.numbers&view=red-horse";
  const ink = STUDIO.themes.find(t => t.id === "ink");
  const text = D.withTheme(stored, ink), p = new URLSearchParams(text);
  assert.deepEqual([p.get("board"), p.get("red"), p.get("black"), p.get("off"), p.get("view")],
    [ink.board.join("."), ink.red.join("."), ink.black.join("."), "river.numbers", "red-horse"]);
  assert.equal(D.themeOf(D.parse(text, STUDIO, CATALOGUE), STUDIO), "ink");
  assert.equal(D.themeOf(D.parse(stored, STUDIO, CATALOGUE), STUDIO), null, "the reader's own colors");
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
  // the studio takes a colorway chosen in its bar as it takes a pasted link
  assert.match(read("docs/js/studio.js"), /addEventListener\("hashchange", \(\) => \{/);
  assert.match(read("docs/js/bar.js"), /dispatchEvent\(new HashChangeEvent\("hashchange"\)\)/);
});

test("the mode is site.css's to show: data-theme picks every light-dark() pair, and the chip's general turns with it", () => {
  const css = read("docs/css/site.css");
  assert.ok(css.includes(":root[data-theme=light]{color-scheme:light}") && css.includes(":root[data-theme=dark]{color-scheme:dark}"));
  assert.ok(css.includes(":root[data-theme=dark] .look-chip .coin .face+.face{visibility:visible}"));
  assert.ok(css.includes("@media(prefers-color-scheme:dark){:root:not([data-theme=light]) .look-chip .coin .face{visibility:hidden}"));
  // and nothing else asks the system which mode it is in, which a reader's choice would not reach (the toggle inside the
  // look is checked by bar.js from the mode shown, never by a media query): but the general's coin, and the side the page
  // shows while the reader hasn't chosen one (the color-scheme a dark-mode extension reads, guarded so that a reader's
  // choice still wins)
  for (const f of readdirSync(new URL("../docs/css/", import.meta.url))) {
    const c = read("docs/css/" + f).replace(/\/\*[\s\S]*?\*\//g, "");
    for (const m of c.matchAll(/@media[^{]*prefers-color-scheme:(dark|light)[^{]*\{([^{}]*)\{([^{}]*)\}/g)) {
      if (/\.look-chip \.coin/.test(m[2])) continue;
      assert.equal(m[2], `:root:not([data-theme=${m[1] === "dark" ? "light" : "dark"}])`, f);
      assert.equal(m[3], `color-scheme:${m[1]}`, f);
    }
  }
  assert.match(read("docs/js/bar.js"), /b\.setAttribute\("aria-checked", String\(b\.dataset\.mode === shown\(\)\)\)/);
});

test("an edit shows itself: \"Show the original\" turns off when a design changes, not when the studio only opens", () => {
  const src = read("docs/js/design.js"), body = src.match(/export async function applyDesign\(stored\) \{([\s\S]*?)\n\}/)[1];
  assert.match(body, /if \(keyOf\(stored\) !== keyOf\(store\.get\(STORE\)\)\) store\.set\(ORIGINAL, null\);\n  save\(stored,/);
  // the studio wears what it edits through it
  assert.match(read("docs/js/studio.js"), /D\.applyDesign\(h\)/);
});

test("the one toggle and the colorways are radio groups: arrow keys, one tab stop, and a chosen edge that reads on any ground", () => {
  const css = read("docs/css/site.css"), bar = read("docs/js/bar.js");
  assert.ok(bar.includes(`const GROUP = '[role="radiogroup"]:is(.seg,.look-ways)'`));
  // a closed popover's radios have no box, so the look gives each group its one tab stop as it opens
  assert.match(bar, /rove\(modes\);\n {4}fill\(ways\)\.then\(\(\) => rove\(ways\)\)/);
  assert.ok(css.includes(".seg button[aria-pressed=true],.seg button[aria-checked=true]{background:var(--board);border-color:var(--chosen-edge)"));
  assert.ok(css.includes("--chosen-edge:var(--mark-ink);"), "the marks' ink: 3:1 on the ground in every design (chrome.test.mjs)");
  for (const k of ["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown", "Home", "End"]) assert.ok(bar.includes(k), k);
  assert.match(bar, /if \(e\.defaultPrevented \|\| e\.altKey \|\| e\.ctrlKey \|\| e\.metaKey\) return;/, "a key a page handles stays its own");
  assert.match(bar, /b\.tabIndex = b === on \? 0 : -1/);
});

test("a range is flat: its track one color, its thumb the piece's body edged to read on the ground", () => {
  const css = read("docs/css/site.css").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const m of css.matchAll(/input\[type=range\][^{]*\{([^}]*)\}/g)) assert.doesNotMatch(m[1], /gradient/, m[0].slice(0, 80));
  assert.match(css, /--puck:var\(--act\);/);
  assert.ok(css.includes("background:var(--puck);box-shadow:var(--sh-1),0 0 0 1.5px var(--act-edge)}"));
  assert.doesNotMatch(css, /radial-gradient/, "no radial light anywhere in the chrome");
});

test("the brand is the mark, the same on every page in every language, the home link with its readings for a name", () => {
  // 象棋 with its pinyin above and its Jyutping below each character, drawn from the readings' own data (set.json's
  // site mark), hidden from a screen reader, which hears the name: the characters, their two readings (Jyutping first
  // on the Cantonese pages, as src/i18n.py turns it) and the site's name in English. No plain "xiangqi" word beside it
  const SET = JSON.parse(read("data/set.json")), M = SET.site_marks.find(m => m.text === "象棋");
  const mark = `<span class="bmark" aria-hidden="true" lang="zh-Hant">` + [...M.text].map((ch, i) =>
    `<span class="c"><span class="py">${M.pinyin[i]}</span><b>${ch}</b><span class="jp">${M.jyutping[i]}</span></span>`).join("") + "</span>";
  for (const f of PAGES) {
    const h = header(read(f)), brand = (h.match(/<a [^>]*class="brand"[^>]*>[\s\S]*?<\/a>/) || [""])[0];
    assert.ok(brand, f);
    assert.match(tags(brand), /^<a class="brand" data-i18n-skip="" href="\.\/">/, f);
    const yue = f.startsWith("docs/yue/"), said = yue ? `象棋, ${M.jyutping.join(" ")}, ${SET.title.pinyin}, ` : `象棋, ${SET.title.pinyin}, ${M.jyutping.join(" ")}, `;
    assert.ok(tags(brand).includes(tags(`<span class="sr">${said}</span><span class="sr" lang="en">Xiangqi</span>${mark}</a>`)), f);
    assert.doesNotMatch(brand, />xiangqi</, f);
  }
  // the bar's readings are the reading tokens of the surface under them: the page's (bronze, ink-soft) or the face's
  const css = read("docs/css/site.css").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.ok(css.includes("--bar-py:var(--bronze);--bar-jp:var(--ink-soft);") && css.includes("--bar-py:var(--reading);--bar-jp:var(--on-face-soft);"));
  assert.match(css, /\.bmark \.py\{color:var\(--bar-py\)\}\.bmark \.jp\{color:var\(--bar-jp\)\}/);
  // the river (Alex, 2026-12-02): 象棋 written between two banks, the board's lines, a hairline each in the bar's brand
  // color. Over a head that is --on-face on --face (the board's own lines), on the page --mark-ink on --ground: both
  // pairs the audit holds at their floors (and at 3:1 as a protanope and a deuteranope see them) in every design
  assert.match(css, /\.bmark::before,\.bmark::after\{[^}]*border-top:var\(--w\) solid var\(--bar-brand\)\}/);
  const brand = [...css.matchAll(/\.site-nav[^{]*\{([^}]*--bar-brand:[^}]*)\}/g)].map(m => m[1].match(/--bar-brand:var\(--([a-z-]+)\)/)[1]);
  assert.deepEqual(brand, ["mark", "line", "mark"], "the banks follow the bar's surface");
  assert.ok(css.includes("--mark:var(--mark-ink);") && css.includes("--line:var(--on-face);"));
  const held = (w, fg, bg, floor) => D.PAIRS.some(([a, b, c, f]) => a === w && b === fg && c === bg && f >= floor);
  assert.ok(held("page", "mark-ink", "ground", 3) && held("face", "on-face", "face", 3));
  for (const th of STUDIO.themes) {
    const p = D.palette(D.materials({ colours: { board: th.board, red: th.red, black: th.black }, off: new Set() }, CATALOGUE));
    for (const w of ["light", "dark"]) assert.ok(D.contrast(p[w]["mark-ink"], p[w].ground) >= 3, `${th.id} ${w}`);
    assert.ok(D.contrast(p.face["on-face"], p.face.face) >= 4.5, th.id);
  }
});

test("the colophon is short, on every page in every language, and every attribution stays on each", () => {
  for (const f of PAGES) {
    const html = read(f), foot = (html.match(/<footer class="site-foot[\s\S]*?<\/footer>/) || [""])[0];
    assert.ok(foot, f);
    // one row of what a reader may still want (the bar has the pages, and the mark: Alex, 2026-12-02, the footer's 象棋
    // and its line were the bar's again), and nothing else
    assert.doesNotMatch(foot, /fbrand|class="say|<p[ >]|象棋/, f);
    assert.match(foot, /^<footer class="site-foot band-x"><div class="wrap foot">\s*<nav [^>]*class="fnav"[^>]*>[\s\S]*?<\/nav>\s*<\/div><\/footer>$/, f);
    const row = (foot.match(/<nav [^>]*class="fnav"[^>]*>([\s\S]*?)<\/nav>/) || [])[1];
    assert.ok(row, f);
    const hrefs = [...row.matchAll(/href="([^"]+)"/g)].map(m => m[1].replace(/^\.\.\//, ""));
    assert.deepEqual(hrefs.map(h => h.replace(/\/releases\/tag\/v[\d.]+$/, "/releases/tag/v")),
      ["https://github.com/alexnodeland/xiangqi", "https://github.com/alexnodeland/xiangqi/releases/tag/v",
        "https://github.com/alexnodeland/xiangqi/issues", "sources.html"], f);
    assert.doesNotMatch(foot, /<h4>|aria-label="(The set|Made with|本套棋|製作素材|本套棋|制作素材)"/, f);
    // no small print in the footer: the licenses live on the Sources page, which the footer links (Alex, 2026-12-02)
    assert.doesNotMatch(foot, /class="lic"|class="legal"|creativecommons\.org/, f);
  }
});

// what the set and the site are made with, by its home: each named once on the Sources page (Alex, 2026-12-03: "we're
// referring to the same sources in a few places… giving our thanks and naming sources in the same place"); the
// Commons project's one entry is Glyph forms', where the footnotes link, the rest are the thanks'
const MADE_WITH = {
  "https://makerworld.com/models/153096": "src-credits-josh3d",
  "https://github.com/lxgw/LxgwWenkaiTC": "src-credits-lxgw-wenkai",
  "https://fonts.google.com/noto": "src-credits-noto",
  "https://www.freecad.org/": "src-credits-freecad",
  "https://github.com/xqbase/xqwlight": "xqwlight",
  "https://commons.wikimedia.org/wiki/Commons:Ancient_Chinese_characters_project": "src-glyphs-commons",
};
const SRC_LANGS = ["", "zh-hant/", "zh-hans/", "yue/"];
const srcMain = d => read(`docs/${d}sources.html`).match(/<main>[\s\S]*<\/main>/)[0];
const entry = (main, id) => (main.match(new RegExp(`<li class="bib-e" id="${id}">([\\s\\S]*?)</li>`)) || [])[1];

test("the Sources page names each thing the set is made with once, in one entry with its license", () => {
  for (const d of SRC_LANGS) {
    const main = srcMain(d);
    for (const [href, id] of Object.entries(MADE_WITH)) {
      assert.equal(main.split(`href="${href}"`).length - 1, 1, `${d}sources.html: ${href} more than once`);
      const e = entry(main, id);
      assert.ok(e && e.startsWith(`<a class="bib-t" href="${href}"`), `${d}sources.html: ${href} isn't ${id}'s title`);
      if (id !== "src-credits-freecad") assert.match(e, /<span class="bib-lic">/, `${d}${id}: no license`);  // FreeCAD's doesn't reach the set
    }
    // and by name: the model's maker, the engine and its author, the CAD, the Latin font, the tracings' project
    for (const name of ["Josh-3D", "XQWLight", "Morning Yellow", "FreeCAD", "Noto", "Ancient Chinese Characters"]) {
      assert.equal(main.split(name).length - 1, 1, `${d}sources.html names ${name} more than once`);
    }
    // the old run of thanks and the licenses' paragraph are gone; the thanks are the bibliography's last group
    assert.doesNotMatch(main, /class="bib-g (credits|licenses)"|credit-list|credit-note|id="src-model"/, d);
    const groups = [...main.matchAll(/<div class="bib-g"><h3 id="([\w-]+)">/g)].map(m => m[1]);
    assert.equal(groups.at(-1), "src-credits", d);
    assert.deepEqual([...groups.join(" ").matchAll(/src-credits/g)].length, 1, d);
  }
});

test("the thanks keep every legal fact: the remix's attribution, the engine's GPL notice, the set's own licenses", () => {
  for (const d of SRC_LANGS) {
    const main = srcMain(d), up = d ? "../" : "";
    // every link the thanks and the licenses carried before they were one group (79ce9b5), each still on the page
    for (const href of ["https://makerworld.com/models/153096", "https://commons.wikimedia.org/wiki/Commons:Ancient_Chinese_characters_project",
      "https://github.com/lxgw/LxgwWenKai", "https://github.com/lxgw/LxgwWenkaiTC", "https://fonts.google.com/noto",
      "https://www.freecad.org/", "https://github.com/xqbase/xqwlight", `${up}vendor/xqwlight-6221733/LICENSE`,
      `${up}vendor/xqwlight-6221733/README.md`, "https://creativecommons.org/licenses/by-nc-sa/4.0/",
      "https://github.com/alexnodeland/xiangqi/issues"]) {
      assert.ok(main.includes(`href="${href}"`), `${d}sources.html: ${href}`);
    }
    // the remix: its title and home, its author, its license, and what the set changed (CC BY-NC-SA's attribution)
    const josh = entry(main, "src-credits-josh3d");
    assert.match(josh, /Chinese Chess w\/magnets!/, d);
    assert.match(josh, /<span class="bib-by"><span class="t">Josh-3D[^<]*MakerWorld/, d);
    assert.match(josh, /<span class="bib-lic"><span class="t">CC BY-NC-SA 4\.0<\/span><\/span>/, d);
    // the play menu's About the computer (sources.html#xqwlight): the engine, its author, its license and source as
    // served, the script that runs it under the same license, and that it loads only for a game
    const xq = entry(main, "xqwlight");
    assert.match(xq, /Morning Yellow/, d);
    assert.match(xq, /<span class="bib-lic"><span class="t">GNU GPL[^<]*2[^<]*<\/span>/, d);
    for (const href of [`${up}vendor/xqwlight-6221733/LICENSE`, `${up}vendor/xqwlight-6221733/README.md`]) assert.ok(xq.includes(`href="${href}"`), `${d}: ${href}`);
    // the fonts' license on each font
    for (const id of ["src-credits-lxgw-wenkai", "src-credits-noto"]) assert.match(entry(main, id), /<span class="bib-lic"><span class="t">SIL [^<]*1\.1</, `${d}${id}`);
    // the set's own, stated once: models, renders and guide text under the deed; the code MIT but for the engine's GPL
    const own = (main.match(/<div class="bib-own"><h4 id="licenses">[^<]+<\/h4>([\s\S]*?)<\/div>/) || [])[1];
    assert.ok(own, `${d}sources.html: the set's own licenses`);
    for (const must of ["https://creativecommons.org/licenses/by-nc-sa/4.0/", "MIT", "GPL", "https://github.com/alexnodeland/xiangqi/issues"]) {
      assert.ok(own.includes(must), `${d}sources.html: the set's own licenses without ${must}`);
    }
    assert.equal(main.split("https://creativecommons.org/licenses/by-nc-sa/4.0/").length - 1, 1, d);
  }
});
