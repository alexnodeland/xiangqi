// Play in full screen and as an app from the Home Screen (Alex, 2026-12-04: "a full screen mode for play… optimized for
// both desktop and mobile", "a different URL or like a query parameter on the URL so that I can use the add to home
// screen button to treat it sort of like a little web app"): the page's markup, its head, its stylesheet and its script
// hold the parts js/play-state.js's pure rules (tests/play-state.test.mjs) leave to them. `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const HTML = read("docs/play.html"), CSS = read("docs/css/play.css"), JS = read("docs/js/play.js");
const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, "");

test("Full screen is a round button among the tools (and at a wide column's top right), a toggle with its name", () => {
  const btns = [...HTML.matchAll(/<button type="button" class="round-btn full-btn( full-top)?" aria-pressed="false" aria-label="Full screen">([\s\S]*?)<\/button>/g)];
  assert.equal(btns.length, 2);
  assert.ok(/<div class="gbar" id="gbar">[\s\S]*?class="round-btn full-btn" /.test(HTML), "the first of the tools");
  for (const [, , icons] of btns) assert.ok(/class="fs-in"/.test(icons) && /class="fs-out"/.test(icons), "both ways' icons");
  // one shows at a time: the wide column's beside a wide board, the tools' elsewhere; none in the app
  assert.match(CSS, /:root\[data-app\] \.full-btn,\.full-top\{display:none!important\}/);
  assert.match(CSS, /@media\(min-width:901px\) and \(min-height:521px\),\(min-width:1101px\)\{\n {2}:root:not\(\[data-app\]\) \.full-top\{display:grid!important;grid-area:title;/);
  assert.match(CSS, /\.gbar \.full-btn\{display:none\}/);
  assert.match(JS, /fullBtns\.forEach\(b => b\.setAttribute\("aria-pressed", String\(on\)\)\)/);
});

test("its head: the manifest beside it, the Home Screen's label, the status bar, the icon, the static brown", () => {
  assert.match(HTML, /<link rel="manifest" href="play\.webmanifest">/);
  assert.match(HTML, /<meta name="apple-mobile-web-app-title" content="Xiangqi">/);
  assert.match(HTML, /<meta name="mobile-web-app-capable" content="yes">/);
  assert.match(HTML, /<meta name="apple-mobile-web-app-capable" content="yes">/);
  assert.match(HTML, /<meta name="apple-mobile-web-app-status-bar-style" content="default">/);
  assert.match(HTML, /<link rel="apple-touch-icon" href="img\/apple-touch-icon\.png">/);
  assert.match(HTML, /<meta name="theme-color" content="#56351a">/);
  // the Chinese browser's redirect keeps ?full, and leaves the app in the language it was added in
  const redirect = HTML.match(/<script id="lang-redirect">([\s\S]*?)<\/script>/)[1];
  assert.match(redirect, /\+location\.search\+location\.hash/);
  assert.match(redirect, /!navigator\.standalone&&!matchMedia\("\(display-mode: standalone\)"\)\.matches/);
});

test("the full layout: no bar, colophon or lede; the safe areas where the bar was; nothing else of the layouts changed", () => {
  const css = strip(CSS), at = css.indexOf(":root[data-full]{");
  assert.ok(at > 0);
  const block = css.slice(at);
  assert.match(block, /:root\[data-full\]\{--top-in:env\(safe-area-inset-top,0px\);--nav-h:calc\(var\(--top-in\) \+ env\(safe-area-inset-bottom,0px\)\);overscroll-behavior:none\}/);
  // (in the iPhone's app held upright, 36 px more whatever the inset says: iOS 26 blurs a band at the page's top there,
  // reporting no inset for it, and not in Safari's full screen)
  assert.match(block, /@media\(orientation:portrait\)\{:root\[data-app=ios\]\{--top-in:calc\(env\(safe-area-inset-top,0px\) \+ 36px\)\}\}/);
  assert.match(block, /:root\[data-full\] :is\(\.site-nav,\.site-foot,#lede\)\{display:none!important\}/);
  assert.match(block, /:root\[data-full\] \.play-band\{[^}]*padding-top:var\(--top-in\);padding-bottom:env\(safe-area-inset-bottom,0px\)\}/);
  // every rule of the full layout's own is the full layout's, the button's, the tip's or the move's: none rewrites a
  // layout for everyone (the layouts above stay as they are, the bar's height made the screen's safe areas)
  const rules = block.replace(/@media[^{]*\{/g, "").split("}").map(r => r.trim()).filter(r => r.includes("{"));
  for (const r of rules) {
    const sel = r.slice(0, r.indexOf("{"));
    assert.ok(/data-full|data-app|data-morph|full-btn|full-top|full-tip|key-btn|@keyframes|^from|^to|\.play-title|\.hud-turn/.test(sel), sel);
  }
  // the stage is in dvh on a phone held upright and svh elsewhere, as before: the full layout takes the bar's place only
  assert.match(css, /\.game\{--stage-h:calc\(100svh - var\(--nav-h\)\)/);
  assert.match(css, /\.game\{--stage-h:calc\(100dvh - var\(--nav-h\)\)/);
});

test("going in and out is one move: a view transition with unique names, and with reduced motion a dissolve", () => {
  const names = [...CSS.matchAll(/:root\[data-morph\] (\.[a-z-]+)\{view-transition-name:(xq-play-[a-z]+)\}/g)];
  assert.ok(names.length >= 6);
  assert.equal(new Set(names.map(n => n[2])).size, names.length, "each name once");
  assert.ok(names.some(n => n[1] === ".play-obj"), "the board travels");
  const still = CSS.match(/:root\[data-morph=still\] :is\(([^)]*)\)\{view-transition-name:none\}/)[1].split(",");
  for (const [, sel] of names) assert.ok(still.includes(sel), `${sel} still with reduced motion`);
  assert.ok(still.includes(".site-nav"));
  assert.match(JS, /root\.setAttribute\("data-morph", REDUCE\.matches \? "still" : ""\);/);
  assert.match(JS, /document\.startViewTransition\(change\)/);
  // and the 3D board is drawn at its new size in the frame the transition takes its picture of
  assert.match(read("docs/js/play3d.js"), /if \(raf\) \{ cancelAnimationFrame\(raf\); tick\(performance\.now\(\)\); \}/);
});

test("the screen and the layout in step: the Fullscreen API or webkit's, fullscreenchange, the address, theme-color", () => {
  assert.match(JS, /const SCREEN = !!\(document\.fullscreenEnabled \|\| document\.webkitFullscreenEnabled\);/);
  assert.match(JS, /r\.requestFullscreen \|\| r\.webkitRequestFullscreen/);
  assert.match(JS, /document\.exitFullscreen \|\| document\.webkitExitFullscreen/);
  assert.match(JS, /document\.addEventListener\("fullscreenchange", screenChanged\);/);
  assert.match(JS, /document\.addEventListener\("webkitfullscreenchange", screenChanged\);/);
  assert.match(JS, /history\.replaceState\(history\.state, "", fullAddress\(location\.pathname, location\.search, location\.hash, on\)\)/);
  assert.match(JS, /const c = fullNow\(\) \? getComputedStyle\(document\.body\)\.backgroundColor : THEME;/);
  assert.match(JS, /new MutationObserver\(themeColor\)\.observe\(document\.documentElement, \{ attributes: true, attributeFilter: \["class", "style", "data-theme", "data-full"\] \}\);/);
  // the iPhone's tip: a line in the page, never a browser's dialog, once (the cues), closed as everything is
  assert.match(HTML, /<div class="full-tip" id="full-tip" role="note" hidden>\s*<p>[^<]+<\/p>\s*<button type="button" class="adv-x" aria-label="Close">/);
  assert.doesNotMatch(strip(JS), /(?<![.\w])(?:window\.)?(?:alert|confirm|prompt)\(/);
  assert.match(JS, /cues\.home = true;/);
  assert.match(JS, /homeTip\(\{ app: APP, api: SCREEN, addable: "standalone" in navigator, seen: !!cues\.home \}\)/);
});
