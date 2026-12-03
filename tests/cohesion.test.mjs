// The site as one thing (DIRECTION.md, "Tying it together"): moving between pages keeps the bar still and carries the
// head over (cross-document view transitions), the bar's running head says where the reader is, and a piece's
// character anywhere opens one character card. `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const SITE = read("docs/css/site.css"), BAR = read("docs/js/bar.js");
const PAGES = ["index.html", "guide.html", "learn-pieces.html", "learn-reading.html", "learn-strategy.html", "learn-talk.html", "play.html",
  "studio.html", "print.html", "build-pauses.html", "build-case.html", "rules-card.html", "sources.html", "404.html"];

test("pages turn into each other: the bar holds, the head goes over, never with reduced motion", () => {
  assert.match(SITE, /@media\(prefers-reduced-motion:no-preference\)\{@view-transition\{navigation:auto\}\}/);
  assert.doesNotMatch(SITE.replace(/@media\(prefers-reduced-motion:no-preference\)\{@view-transition\{navigation:auto\}\}/, ""), /@view-transition/,
    "no transition outside the no-preference query");
  for (const n of ["xq-bar", "xq-head", "xq-mark", "xq-title", "xq-lede", "xq-rub"]) assert.match(SITE, new RegExp(`view-transition-name:${n}\\}`), n);
  // a name is one element's in a document, or the browser drops the transition: one head, and one of each part in it
  for (const page of PAGES) {
    const html = read("docs/" + page), heads = html.match(/<section class="[^"]*\bphead\b/g) || [];
    assert.ok(heads.length <= 1, page + ": one page head");
    if (!heads.length) continue;
    const i = html.indexOf(heads[0]), head = html.slice(i, html.indexOf("</section>", i));
    const count = re => (head.match(re) || []).length;
    assert.ok(count(/<h1[ >]/g) === 1, page + ": its title");
    assert.ok(count(/class="(?:say|tc-readings tc-words) mark disp/g) <= 1, page + ": one mark at display size");
    for (const c of ["lede", "status", "btns"]) assert.ok(count(new RegExp(`class="${c}\\b`, "g")) <= 1, `${page}: one .${c}`);
    assert.ok(count(/class="rub\b/g) + count(/class="lin-box\b/g) <= 1, page + ": one rubbing");
  }
  // the page left from below its head lets go of the head's names (bar.js, pageswap), and takes them back on return
  assert.match(BAR, /addEventListener\("pageswap", e => \{\n  if \(!e\.viewTransition\) return;/);
  assert.match(BAR, /addEventListener\("pagereveal", \(\) => headParts\(\)\.forEach\(el => \{ el\.style\.viewTransitionName = ""; \}\)\);/);
});

test("the running head: shown once the head is gone, the compact index's button, the pages at its foot", () => {
  assert.match(BAR, /bar\.classList\.toggle\("rh-on", !e\.isIntersecting && e\.boundingClientRect\.top < 0\)/);
  assert.match(BAR, /rh\.setAttribute\("aria-controls", railList\.id\)/);
  assert.match(BAR, /li\.className = "rail-pages"/, "every page one tap away on a phone");
  assert.match(SITE, /@media\(max-width:640px\)\{\.rh:not\(\.is-index\)\{display:none\}/, "on a phone only as the index");
  // it is placed only when the bar's own size changes, never on a scroll
  assert.doesNotMatch(BAR.slice(BAR.indexOf("// --- the running head"), BAR.indexOf("// --- leaving for another")), /addEventListener\("scroll"/);
});

test("the character card: every piece's character, its words translated, one module on every page that needs it", async () => {
  globalThis.window = globalThis.window || globalThis;
  globalThis.document = globalThis.document || { documentElement: { dataset: {} } };
  const CC = await import("../docs/js/charcard.js"), SET = JSON.parse(read("docs/data/set.json"));
  // each side's character names its side and kind, as data/set.json has them (Simplified 车 马 炮 are both sides': black's
  // by default, the page that knows saying which)
  for (const p of SET.pieces) for (const k of ["red", "black"]) {
    assert.deepEqual(CC.CHARS[p[k].trad], [p.id, k], `${p[k].trad}`);
    assert.equal(CC.CHARS[p[k].simp][0], p.id, `${p[k].simp}`);
  }
  assert.equal(Object.keys(CC.CHARS).length, 18);
  // what it says is translated
  const zh = JSON.parse(read("data/i18n/zh-Hant.json")).js, src = read("docs/js/charcard.js");
  const said = [...src.matchAll(/\bt\("([^"]+)"\)/g)].map(m => m[1]);
  assert.ok(said.length >= 10);
  for (const s of said) assert.ok(s in zh, `"${s}" has no "js" translation`);
  // a character as a button: its side and kind, a dialog it opens
  assert.match(CC.hook("馬"), /^<button type="button" class="xc" lang="zh-Hant" aria-haspopup="dialog" aria-expanded="false" data-c="馬" data-side="black" data-kind="horse">馬<\/button>$/);
  assert.match(CC.hook("马", "red", "horse"), /data-side="red" data-kind="horse"/);
  // the well floor: a stop for each script, then today's, and the lifted piece
  const horse = SET.pieces.find(p => p.id === "horse"), floor = CC.floor(horse.black, "black", "horse");
  assert.equal((floor.match(/class="ls pm"/g) || []).length, CC.stopsOf(horse.black).length);
  assert.match(floor, /class="lw-piece"[^>]*><svg class="xq-pc"/);
  // its close and its Escape come first (a panel it lies over stays open), and the forms load only when it opens
  assert.match(src, /W\.addEventListener\("keydown", e => \{ if \(e\.key === "Escape" && card && !card\.hidden\) \{ e\.preventDefault\(\); e\.stopImmediatePropagation\(\); close\(\); \} \}, true\);/);
  assert.match(src, /class="xclose" aria-label="\$\{esc\(t\("Close"\)\)\}">\$\{XICON\}<\/button>/);
  assert.equal((src.match(/fetch\(/g) || []).length, 2, "the forms and the pieces, fetched when a card first opens");
  // the pages: Learn's cards (the well floor and their words), Play's moves, Build and Sources
  // a piece's card marks every character, the one it is about too (no list of characters to skip)
  assert.match(read("docs/learn-pieces.html"), /CC\.grow\(card\.querySelector\("\.lw"\), pg\[0\]\[k\]\);\n      CC\.scan\(card\);/);
  assert.match(src, /export function scan\(root\) \{/);
  assert.doesNotMatch(src, /skip\.includes/);
  for (const page of ["learn-pieces.html", "learn-talk.html"]) assert.match(read("docs/" + page), /\n  CC\.scan\(document\.querySelector\("main"\)\);\n/, page + ": once its tray or its table is built");
  assert.match(src, /\.tip,\.opening,/, "a row that is a control keeps its job");
  assert.match(read("docs/js/play.js"), /import \{ hook \} from "\.\/charcard\.js\?v=[0-9a-f]+";/);
  for (const page of ["print.html", "build-pauses.html", "build-case.html", "sources.html", "index.html", "rules-card.html", "guide.html", "learn-reading.html", "learn-strategy.html"]) assert.match(read("docs/" + page), /<script type="module" src="js\/charcard\.js\?v=[0-9a-f]+"><\/script>/, page);
  // the rules card marks its own lines once its script has built them, and its characters print as plain text
  assert.match(read("docs/rules-card.html"), /import\("\.\/" \+ R \+ "js\/charcard\.js\?v=[0-9a-f]+"\)\.then\(CC => CC\.scan\(document\.querySelector\("main"\)\)\)/);
  assert.match(read("docs/css/card.css"), /@media print\{[^}]*(?:\}[^}]*)*\.card \.xc\{text-decoration:none;background:none;padding:0\}/);
});

test("every page's lede is set with care, in one rule", () => {
  // site.css's .lede never ends on one short word or a lone character; no page's own sheet says it again
  assert.match(SITE, /^\.lede\{[^}]*text-wrap:pretty[^}]*\}/m);
  for (const f of ["build", "card", "guide", "play", "sources", "studio"]) {
    const css = read(`docs/css/${f}.css`).replace(/\/\*[\s\S]*?\*\//g, "");
    assert.doesNotMatch(css, /(?:^|\})[^{}]*\.lede[^{}]*\{[^}]*text-wrap/, f);
  }
});

test("Play's popovers never scroll inside themselves, and the piece looked at opens its card, its character the character card", () => {
  const play = read("docs/js/play.js"), css = read("docs/css/play.css"), ui = read("docs/js/board-ui.js"), guide = read("docs/css/guide.css");
  // fitTray(): a popover shows the whole of what it holds, growing over the board rather than scrolling
  const fit = play.slice(play.indexOf("function fitTray()"), play.indexOf('addEventListener("resize", fitTray)'));
  assert.match(fit, /const whole = \(\) => \{ trayView\.style\.maxHeight = "none"; return trayView\.scrollHeight; \};/);
  assert.match(fit, /const top = Math\.max\(ceil, floor - need\);/, "one taller than the room below grows up from the stage's foot");
  assert.match(fit, /if \(!lower && top \+ need > floor\) top = Math\.max\(ceil, floor - need\);/, "a short phone's card grows away from the piece");
  // a narrow card: the saying beside the diagram, the rule across under them (the card is every board's, board-ui.js
  // pieceCard(), drawn by guide.css, which the play page loads too)
  assert.match(guide, /@media\(max-width:480px\)\{\n  \.pcard \.pc-how\{display:contents\}\n  \.pcard \.pc-move\{grid-template-areas:"mg say" "rule rule";/);
  assert.doesNotMatch(css, /\.pcard/, "the card's own rules are guide.css's alone");
  // the context row's piece name is the card's button (one tab stop), its top a pointer's way to the same
  // the context row's name (and its top) opens the piece's card, the one a hold opens (Alex, 2026-12-02: "I didn't want
  // to lose the piece card"); not the character card itself, which opens from the card's own character
  assert.match(play, /class="ctx-pc" data-k="card" lang="\$\{EN \? "en" : ZH_LANG\}" aria-haspopup="dialog" data-side="\$\{p\.side\}" data-kind="\$\{p\.kind\}">/);
  assert.match(play, /if \(e\.target\.closest\("\.ctx-top"\)\) \{ const n = hudCtx\.querySelector\("button\.ctx-pc"\); if \(n\) n\.click\(\); return; \}/);
  assert.match(play, /if \(e\.target\.closest\("button\.ctx-pc"\)\) \{ const p = selected && pieceAt\(current\(game\), selected\.x, selected\.y\); if \(p\) openCard\(p\); return; \}/);
  assert.match(ui, /<button type="button" class="xc pc-char" lang="\$\{ZH_LANG\}" aria-haspopup="dialog" aria-expanded="false" data-c="\$\{esc\(c\.char\)\}" data-side="\$\{p\.side\}" data-kind="\$\{p\.kind\}">/,
    "the card's character opens the character card");
  // and Play's card is that card, laid in its tray
  assert.match(play, /function openCard\(p\) \{[\s\S]*?const c = pieceCard\(p, DATA, GUIDE\);[\s\S]*?el\.innerHTML = c\.html;\n  trayOpen\("card", el, null, \{ x: p\.x, y: p\.y \}\);/);
  assert.match(css, /\.hud-ctx \.ctx-pc\{display:inline-flex;/);
});

// Alex, 2026-12-03: "The coloring of the home button looks wrong here": the 3D view's way home was a fixed dark veil
// under the face's ink, gray with a blue house in a blue design. It is the site's round button on the page's ground
test("the 3D view's home button is the site's round button, in the reader's colors", () => {
  const css = read("docs/css/play.css"), rule = (css.match(/\n\.view-home\{[^}]*\}/) || [""])[0];
  assert.match(rule, /border:1\.5px solid var\(--btn-edge\)/);
  assert.match(rule, /background:var\(--bg\)/);
  assert.match(rule, /color:var\(--ink\)/);
  assert.doesNotMatch(css, /\.view-home[^{]*\{[^}]*(--veil|--on-face)/, "no fixed veil, no face ink: the button sits on the ground");
});

// Alex, 2026-12-03: "when I open the moves and then I click on one to get it explained, the windows overlap and I can't
// read the explanation… it's probably okay for the moves list to just be displayed there all the time… the question
// mark and that help thing could just be another view of this panel". Beside a wide board one panel stays: the score
// sheet at its top, and under it the desk, which says whole what the context row says in a line on a phone and in
// which the tray's views lie. Nothing lies over anything there, so the interim fixes (a list read-out under its row,
// a view closing the list first) are a phone's alone, or gone
test("beside a wide board the score sheet stays and the desk under it says one thing at a time: nothing lies over anything", () => {
  const html = read("docs/play.html"), css = read("docs/css/play.css").replace(/\/\*[\s\S]*?\*\//g, ""), play = read("docs/js/play.js");
  // the panel holds the choices, the score sheet and the tray, in that order (on a phone its parts are the stage's rows)
  const panel = html.slice(html.indexOf('<div class="panel" id="panel">'));
  assert.ok(panel.indexOf('id="setup-pop"') < panel.indexOf('id="record"') && panel.indexOf('id="record"') < panel.indexOf('id="tray"'));
  assert.ok(panel.indexOf('id="tray"') < panel.indexOf('id="playing"'), "the tray is the panel's last");
  assert.match(css, /\n\.panel\{display:contents\}/, "on a phone the panel is no box");
  const wide = css.slice(css.indexOf("@media(min-width:901px) and (min-height:521px),(min-width:1101px){"));
  assert.match(wide, /\.panel\{grid-area:panel;display:grid;grid-template-rows:minmax\(76px,1fr\) minmax\(0,auto\);grid-template-areas:"sheet" "desk";/,
    "the desk takes what it holds, the sheet the rest, at the least its head and its latest move");
  assert.match(wide, /\.game \.record\{grid-area:sheet;/);
  assert.doesNotMatch(wide.slice(0, wide.indexOf("\n}\n")), /\.record\.open|visibility:hidden/, "the sheet never slides away beside a wide board");
  assert.match(wide, /\.tray\{grid-area:desk;container:desk \/ inline-size;position:relative;/);
  assert.match(wide, /\.tray-view\{position:static;/, "a view lies in the desk's flow, over nothing");
  assert.match(wide, /\.moves-btn,\.setup-btn\{display:none!important\}/, "no Moves button: the sheet is there");
  // a move tapped in the list reads out under its row only in a phone's sheet; beside a wide board, in the desk, the
  // row marked
  const ro = play.slice(play.indexOf("function readout("), play.indexOf("function readout(") + 700);
  assert.match(ro, /const inList = from && movesEl\.contains\(from\), inSheet = inList && !WIDE\.matches;/);
  // no view closes the list first: it never lies over the tray
  const open = play.slice(play.indexOf("function trayOpen("), play.indexOf("function trayOpen(") + 300);
  assert.doesNotMatch(open, /closeList/);
  // the desk's home is the context row's state said whole (play-state.js deskState), drawn again only when it changes
  assert.match(play, /if \(WIDE\.matches\) \{ renderDesk\(st, k\); return; \}/);
  assert.match(play, /const d = deskState\(\{ top: view && view\.kind, ctx: st && st\.kind, started, moves: game\.moves\.length \}\);/);
  assert.match(play, /if \(hudCtx\.dataset\.key === key && hudCtx\.firstChild\) return;/);
  for (const k of ["pre", "start", "rest", "flash", "note", "hint", "piece", "check", "verdict", "result"]) assert.match(play, new RegExp(`\\n  ${k}: `), k);
  // beside a wide board a view is neither a popover nor a panel, and fitTray leaves it be
  assert.match(play, /trayView\.classList\.toggle\("is-pop", POP\.has\(v\.kind\) && !WIDE\.matches\);/);
  assert.match(play.slice(play.indexOf("function fitTray()"), play.indexOf("function fitTray()") + 300), /if \(WIDE\.matches\) \{/);
  // the choices before a game are laid out in the panel: a group there, a dialog on a phone
  assert.match(play, /setupPop\.setAttribute\("role", WIDE\.matches \? "group" : "dialog"\);/);
  assert.match(wide, /\.game:not\(\.on\) \.setup-pop\[hidden\]\{display:block\}/);
  // the review takes the whole column; its steps lie where the buttons were
  assert.match(wide, /\.game\[data-desk=review\]\{grid-template-rows:auto minmax\(0,1fr\);grid-template-areas:"board title" "board panel"\}/);
  assert.match(wide, /\.game\[data-desk=review\] :is\(\.hud-turn,\.controls,\.gbar\)\{display:none\}/);
});

// Alex, 2026-12-03, of the ending's summary: "it's just a blob of text right now"; and of the review: "another mode of
// that side panel… takes proper advantage of the size of the panel". The game as a strip (review.js strip()), its marks
// shapes, never hues: a ribbon on the ending's card, a scorecard in the desk and at the review's head; every flagged move
// a tap from its review
test("the game is a strip of shapes: a ribbon on the ending's card, a scorecard in the panel, each a way into the review", () => {
  const play = read("docs/js/play.js"), css = read("docs/css/play.css");
  const end = play.slice(play.indexOf("function renderEnding()"), play.indexOf("endEl.addEventListener"));
  assert.match(end, /\(rs \? `<div class="end-sum end-strip">\$\{ribbon\(rs\)\}\$\{countsOf\(rs, true\)\}<\/div>` : ""\)/, "variant 2 on the card");
  assert.match(play, /el\.insertAdjacentHTML\("beforeend", scorecard\(rs\) \+ countsOf\(rs, false\)\)/, "variant 1 in the desk's result");
  assert.match(play, /`<div class="rv-nav">\$\{scorecard\(v\.rs, v\.i\)\}\$\{countsOf\(v\.rs, false\)\}<\/div>`/, "and at the review's head");
  // the marks are inline SVG shapes (no glyph a font must carry), one per verdict, filled or edged in the ink they lie on
  for (const k of ["dot", "disc", "dash", "ring", "half", "diamond"]) assert.match(play, new RegExp(`\\n  ${k}: '<`), k);
  assert.match(css, /\.gs-ico \.gs-fill\{fill:currentColor\}/);
  assert.doesNotMatch(css.slice(css.indexOf(".gs-ico{"), css.indexOf(".gs-ribbon{")), /(red|green|#[0-9a-f]{3,6})\b/i, "no hue: shape and fill");
  // every mark of the scorecard and every flagged move's number opens its review
  assert.match(play, /if \(b\.dataset\.rv != null\) reviewAt\(\+b\.dataset\.rv\);/);
  assert.match(play, /if \(b\.dataset\.rv != null\) \{ reviewAt\(\+b\.dataset\.rv\); return; \}/);
  assert.match(play, /lineHead\.addEventListener\("click", e => \{ const b = e\.target\.closest\("\[data-rv\]"\); if \(b && reviewing\) reviewStep\(\+b\.dataset\.rv\); \}\);/);
  // the counts are the summary's own sentences (review.js countWords), the best-or-good count with the disc and the dot
  assert.match(play, /review\.countWords\(c, C\)/);
  // a long game keeps the card whole on a phone: past 40 moves the ribbon is two lines of up to 30, and on the card the
  // quiet counts flow first, each flagged count a line of its own (a 59-move game with 16 flagged moves fits 390 x 844)
  assert.match(play, /per = st\.length > 40 \? Math\.ceil\(st\.length \/ Math\.ceil\(st\.length \/ 30\)\)/);
  assert.match(play, /const order = numbers \? \[\.\.\.cs\.filter\(c => !c\.plies\.length\), \.\.\.cs\.filter\(c => c\.plies\.length\)\] : cs;/);
  // beside a wide board the buttons' row is Hint and Take back, then ? and ⋯: 2D / 3D is in the menu, as on a phone
  assert.match(css, /\.gbar \.bar-style\{display:none!important\}\n  \.menu \.menu-style\{display:flex\}/);
  // a short phone or one on its side leaves the strip to Review, as it left the counts (.end-sum)
  assert.match(css, /@media\(max-width:900px\) and \(orientation:portrait\) and \(max-height:740px\)\{[\s\S]*?\.end-sum\{display:none\}/);
});

// found while prototyping Play's wide panel (2026-12-03): the context row's piece name kept the browser's own button
// (a gray box, a border, the system font), and a move read out under its row could open under the sticky Red/Black head
// or under the Latest move button, which sat on its buttons at 1024 px
test("Play's list read-outs open clear of the list's head and the Latest button, and the piece's name is plain text", () => {
  const css = read("docs/css/play.css");
  assert.match(css, /\.hud-ctx \.ctx-pc\{[^}]*border:0;background:none;font:inherit;/);
  assert.match(css, /\.moves \.ro-row\{display:block;padding:2px 0 8px;scroll-margin:36px 0 64px\}/);
  assert.match(css, /\.record:has\(\.ro-row\) \.latest-btn\{display:none\}/);
});
