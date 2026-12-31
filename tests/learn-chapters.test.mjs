// Chapters that are pages of their own, one pattern for Learn and Build. Learn in five (Alex, 2026-12-02: "break up the
// learn page … each of the sections should be their own scrollable subpages … click through it with buttons on the
// page"): how to play (guide.html, where the bar's Learn opens), the pieces, reading a move, first strategy, the table
// talk. Build in three (Alex, 2026-12-03: "the build page can adopt the same layout and structure as the subpages within
// the learn page"): the prints in order (print.html, where the bar's Build opens), the two pauses, the board that is its
// case. Every old link to a place on either one long page still lands where its content went; each page has its own
// head, the strip of its book's chapters, and its way back and on at its foot; and each loads only what it shows.
// `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import test from "node:test";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const SET = JSON.parse(read("docs/data/set.json"));
const PIECES = SET.pieces.map(p => p.id);
const LEARN = ["guide.html", "learn-pieces.html", "learn-reading.html", "learn-strategy.html", "learn-talk.html"];
const BUILD = ["print.html", "build-pauses.html", "build-case.html"];
// each book of chapters: its pages and their names in the strip, the head's hook class, the page after its strip (the
// strip's extra: Learn's Sources, Build's table talk card), where its last chapter goes on to, and the bar's link it is part of
const BOOKS = {
  Learn: { pages: LEARN, names: ["How to play", "The pieces", "Reading a move", "Strategy", "Table talk"], hook: "lhead",
    extra: "sources.html", after: "play.html", bar: "guide.html" },
  Build: { pages: BUILD, names: ["Print order", "Pauses", "The case"], hook: "bhead", extra: "rules-card.html",
    after: "learn-pieces.html", bar: "print.html" },
};
// every language the generator writes (src/i18n.py): English here, each other language in its folder
const LANGS = ["", ...readdirSync(new URL("../docs/", import.meta.url), { withFileTypes: true })
  .filter(d => d.isDirectory() && existsSync(new URL(`../docs/${d.name}/guide.html`, import.meta.url))).map(d => d.name + "/")];
assert.ok(LANGS.includes("zh-hant/") && LANGS.includes("zh-hans/"));

// every place the one long page had (guide.html at 86567a3, the last commit before the split): the ids in its markup,
// the ones its script built (the tray's wells, red's by the piece's name and black's black-<name>; the starting
// position; the card; the strategy line's gloss), and the anchors it already forwarded (Try the moves, the two figures
// before it, The set itself, the Sources and each entry), with where each must land now
const OLD = {
  play: "guide.html#play", secnav: "guide.html#secnav", "rail-list": "guide.html#rail-list",
  pieces: "learn-pieces.html", pw: "learn-pieces.html", "pw-card": "learn-pieces.html", "pw-start": "learn-pieces.html",
  board: "learn-pieces.html", try: "learn-pieces.html", shapes: "learn-pieces.html",
  ...Object.fromEntries(PIECES.flatMap(id => [[id, `learn-pieces.html#${id}`], [`black-${id}`, `learn-pieces.html#black-${id}`]])),
  reading: "learn-reading.html", rm: "learn-reading.html",
  strategy: "learn-strategy.html", sb: "learn-strategy.html", "sb-gloss": "learn-strategy.html", open: "learn-strategy.html#open",
  "table-talk": "learn-talk.html", talk: "learn-talk.html",
  set: "build-case.html#parts", sources: "sources.html", "src-glyphs-commons": "sources.html#src-glyphs-commons",
};
assert.equal(PIECES.length, 7);

// every place Build's one long page had (print.html at 79ce9b5, the last commit before the split: the ids in its markup
// that are places, not drawing parts), and the anchors other pages forwarded to it (the landing page's #board, guide.html's
// #set to Up close), with where each must land now
const OLD_BUILD = {
  order: "print.html#order", kit: "print.html#kit", dl: "print.html#dl", secnav: "print.html#secnav", "rail-list": "print.html#rail-list",
  // (the old ruler's parts go to the drawing that took its place, which keeps its id)
  pauses: "build-pauses.html", bxDraw: "build-pauses.html#bxDraw", ruler: "build-pauses.html#ruler", lrStage: "build-pauses.html#ruler",
  lrStops: "build-pauses.html#ruler", lrSay: "build-pauses.html#lrSay", lrCap: "build-pauses.html#ruler",
  board: "build-case.html", viewer: "build-case.html", close: "build-case.html#close", parts: "build-case.html#parts",
  gallery: "build-case.html#gallery",
};
const FORWARDS = { Learn: ["guide.html", "Learn was one long page", OLD], Build: ["print.html", "Build was one long page", OLD_BUILD] };

// a book's first page's first script, run with an address: where it sends the reader (null: it stays), and whether the
// page was hidden first, so nothing of its first chapter paints on the way
function forward(html, hash, says = "Learn was one long page") {
  const src = html.match(new RegExp(`<script>(\\/\\* ${says}[\\s\\S]*?)<\\/script>`))[1];
  let to = null;
  const style = {};
  new Function("location", "document", src)({ hash, replace: u => { to = u; } }, { documentElement: { style } });
  return { to, hidden: style.visibility === "hidden" };
}

for (const [book, [first, says, old]] of Object.entries(FORWARDS)) test(`every place ${book}'s one long page had goes to the chapter that holds it, in every language, before anything paints`, () => {
  for (const d of LANGS) {
    const html = read(`docs/${d}${first}`);
    // first in the head: before the language redirect (so a Chinese browser lands there too) and every stylesheet
    const at = html.indexOf(`/* ${says}`);
    assert.ok(at > 0 && at < html.indexOf('rel="stylesheet"') && (d || at < html.indexOf('id="lang-redirect"')), d);
    for (const [id, want] of Object.entries(old)) {
      const { to, hidden } = forward(html, "#" + id, says);
      if (want.startsWith(first + "#")) {  // it stays, and the place is there
        assert.equal(to, null, `${d}#${id} stays`);
        assert.match(html, new RegExp(`id="${id}"`), `${d}${want}`);
        continue;
      }
      assert.equal(to, want, `${d}${first}#${id}`);
      assert.ok(hidden, `${d}#${id}: hidden as it goes`);
      // the page is there in this language, and so is the place in it
      const [page, place] = to.split("#");
      assert.ok(existsSync(new URL(`../docs/${d}${page}`, import.meta.url)), `${d}${page}`);
      if (!place) continue;
      const target = read(`docs/${d}${page}`);
      // a piece's well is built by the page's script (id="${wid(p.id, k)}": red's by its name, black's black-<name>)
      if (page === "learn-pieces.html") assert.ok(PIECES.includes(place.replace(/^black-/, "")) && target.includes('id="${wid(p.id, k)}"'), `${d}${to}`);
      else assert.match(target, new RegExp(`id="${place}"`), `${d}${to}`);
    }
    // an address of its own, or none, stays: the first chapter is here
    for (const h of ["", "#", "#play", "#order", "#nothing-here"]) assert.equal(forward(html, h, says).to, null, `${d}${h || "(none)"}`);
    // an escaped address is read as written
    if (book === "Learn") assert.equal(forward(html, "#black%2Dhorse", says).to, "learn-pieces.html#black-horse", d);
    else assert.equal(forward(html, "#lr%53tage", says).to, "build-pauses.html#ruler", d);
  }
});

test("every link into a Build chapter, from any page in any language, lands on a place that page has", () => {
  for (const d of LANGS) {
    for (const f of readdirSync(new URL(`../docs/${d}`, import.meta.url)).filter(f => f.endsWith(".html"))) {
      const html = read(`docs/${d}${f}`);
      for (const m of html.matchAll(/(?:href="|location\.replace\("|to=")((?:print|build-pauses|build-case)\.html)(#[\w-]+)?"/g)) {
        const page = read(`docs/${d}${m[1]}`);
        if (m[2]) assert.match(page, new RegExp(`id="${m[2].slice(1)}"`), `${d}${f}: ${m[1]}${m[2]}`);
      }
    }
  }
  // the old forwards go straight to the chapter: the landing page's #board, and guide.html's #set to Up close
  assert.match(read("docs/index.html"), /location\.hash==="#board"\)location\.replace\("build-case\.html"\)/);
  assert.match(read("docs/guide.html"), /p==="set"\)to="build-case\.html#parts"/);
  // and the prints' pauses link to the chapter that has them, in every language
  for (const d of LANGS) {
    const html = read(`docs/${d}print.html`);
    assert.equal((html.match(/<a href="build-pauses\.html">/g) || []).length, 5, d);
    assert.doesNotMatch(html, /href="#(pauses|board|parts|close|ruler)"/, d);
  }
});

for (const [book, { pages, names, hook, extra, after, bar }] of Object.entries(BOOKS)) test(`${book}, each chapter: its own head, the strip of all its chapters with it marked, and its way back and on at the foot`, () => {
  for (const d of LANGS) {
    pages.forEach((page, i) => {
      const html = read(`docs/${d}${page}`);
      // its own head: the face slab with the mark at display size, the title, the lede (no rubbing: Alex, 2026-12-03); one mark at
      // display size on the page (Table talk's mark is its two words, a line each: the site's lines, site.css .tc-readings)
      const start = html.indexOf(`<section class="band brown phead slab top ${hook}"`), head = html.slice(start, html.indexOf("</section>", start));
      assert.ok(start > 0, `${d}${page}: the head`);
      const mark = page === "learn-talk.html" ? 'class="tc-readings tc-words mark disp' : 'class="say mark disp';
      for (const part of [mark, "<h1>", 'class="lede"']) assert.ok(head.includes(part), `${d}${page}: ${part}`);
      assert.equal((html.match(/class="(?:say|tc-readings tc-words) mark disp/g) || []).length, 1, `${d}${page}: one display mark`);
      assert.ok(!head.includes('class="rub"'), `${d}${page}: no rubbing`);
      // the strip, right under the head: the chapters in order and the extra page, this one marked
      // (the Chinese pages are written by BeautifulSoup, which puts an element's attributes in its own order)
      const at = html.search(/<nav [^>]*class="rail strip"/), strip = html.slice(at, html.indexOf("</nav>", at));
      assert.ok(at > start, `${d}${page}`);
      assert.doesNotMatch(html.slice(html.indexOf("</section>", start), at), /<section/, `${d}${page}: nothing between the head and the strip`);
      const links = [...strip.matchAll(/<a [^>]*>/g)].map(m => m[0]), href = a => a.match(/href="([\w.-]+)"/)[1];
      assert.deepEqual(links.map(href), [...pages, extra], `${d}${page}`);
      assert.deepEqual(links.filter(a => a.includes('aria-current="page"')).map(href), [page], `${d}${page}`);
      // the bar: the book's own link is the page on its first chapter, its section on the others
      const nav = html.match(/<header class="site-nav[\s\S]*?<nav[^>]*>([\s\S]*?)<\/nav>/)[1];
      const own = [...nav.matchAll(/<a [^>]*>/g)].map(m => m[0]).find(a => a.includes(`href="${bar}"`));
      assert.match(own, new RegExp(`aria-current="${i ? "true" : "page"}"`), `${d}${page}: the bar`);
      // the foot: the chapter before (none for the first) and the one after (Play, after the last), and no closing
      // words above them (Alex, 2026-12-03: "they don't add much and are kind of redundant")
      const foot = html.slice(html.indexOf('<div class="band lnext">'));
      assert.ok(!/class="ln-say"/.test(html), `${d}${page}`);
      const prev = foot.match(/<a [^>]*class="btn line ln-prev"[^>]*>|<a [^>]*rel="prev"[^>]*>/), next = foot.match(/<a [^>]*class="btn dark ln-next"[^>]*>/);
      if (i === 0) assert.equal(prev, null, page); else assert.match(prev[0], new RegExp(`href="${pages[i - 1].replace(".", "\\.")}"`), page);
      assert.match(next[0], new RegExp(`href="${(pages[i + 1] || after).replace(".", "\\.")}"`), `${d}${page}`);
      if (!d) {  // the English buttons name the chapter they go to, and say which way for a reader who can't see them
        if (i > 0) assert.match(prev[0], new RegExp(`aria-label="Previous chapter: ${names[i - 1]}"`), page);
        if (pages[i + 1]) assert.match(next[0], new RegExp(`aria-label="Next chapter: ${names[i + 1]}"`), page);
      }
    });
  }
});

test("each chapter loads only what it shows", () => {
  const loads = page => {
    const html = read(`docs/${page}`);
    return { html, tray: /js\/try-moves\.js\?v=/.test(html), lessons: /js\/lessons-ui\.js\?v=/.test(html), cards: /js\/charcard\.js\?v=/.test(html) };
  };
  for (const page of LEARN) {
    const { html, tray, lessons, cards } = loads(page);
    // nothing of the set's 3D: no three.js, no models, no loops or stills to recolor
    assert.doesNotMatch(html, /vendor\/three|three(\.module)?(\.min)?\.js|\.glb|js\/(loops|story|renders|studio|play3d)\.js/, page);
    assert.ok(cards, page + ": its characters open their cards");
    // the tray and its boards only with the pieces; the move explainer and the strategy board only on their own pages
    assert.equal(tray, page === "learn-pieces.html", page);
    assert.equal(lessons, page === "learn-reading.html" || page === "learn-strategy.html", page);
    assert.equal(html.includes('id="pw"'), page === "learn-pieces.html", page);
    assert.equal(html.includes('id="rm"'), page === "learn-reading.html", page);
    assert.equal(html.includes('id="sb"'), page === "learn-strategy.html", page);
    assert.equal(html.includes('id="talk"'), page === "learn-talk.html", page);
  }
  // lessons-ui.js runs only the part its page has, each fetching only its own data
  const ui = read("docs/js/lessons-ui.js");
  assert.match(ui, /\nif \(root\) \{\n  json\("set\.json"\)\.then\(d => \{/);
  assert.match(ui, /\nif \(sb\) \{\n  Promise\.all\(\[json\("set\.json"\), json\("lessons\.json"\)\]\)/);
});

test("every link to a chapter goes straight to its page", () => {
  // Meet the … on Learn (the character card), the play page's piece card and its advisor, How to read a move
  assert.match(read("docs/js/charcard.js"), /href="learn-pieces\.html#\$\{id\}"/);
  assert.match(read("docs/js/board-ui.js"), /href="learn-pieces\.html#\$\{c\.id\}"/);  // a piece's card, on Play and the strategy board
  assert.match(read("docs/js/advisor.js"), /const card = id => `learn-pieces\.html#\$\{id\}`;/);
  assert.match(read("docs/play.html"), /id="how-read" href="learn-reading\.html"/);
  assert.match(read("docs/build-case.html"), /<a href="learn-reading\.html">how to read them<\/a>/);
  // "Learn the pieces", wherever it is a button, opens the pieces (on Build, the last chapter's way on)
  for (const page of ["index.html", "build-case.html", "404.html"]) {  // (Sources ends on its licenses, with no button since 2026-12-02)
    const html = read("docs/" + page), btns = [...html.matchAll(/<a class="btn [^"]+" href="([^"]+)">(?:<svg[\s\S]*?<\/svg>)?(?:<span class="t">)?Learn the pieces/g)];
    assert.ok(btns.length, page);
    for (const m of btns) assert.equal(m[1], "learn-pieces.html", page);
  }
  // and nothing anywhere links a place on the old page
  for (const f of ["docs/js/charcard.js", "docs/js/play.js", "docs/js/advisor.js", "docs/js/terms.js", "docs/index.html", "docs/play.html", ...BUILD.map(b => "docs/" + b), "docs/sources.html", "docs/rules-card.html", "docs/404.html"]) {
    assert.doesNotMatch(read(f), /guide\.html#/, f);
  }
});

test("an English word never breaks inside: keep-all keeps to the runs of characters, never a paragraph's English", async () => {
  // WebKit's word-break:keep-all breaks an English word after its apostrophe ("chess'|s", "don'|t"), text-wrap:pretty or
  // not (2026-12-03). So keep-all is set only where the text is Chinese: a run's own lang on an English page, or a
  // Chinese page's own text
  const rules = [];
  for (const f of readdirSync(new URL("../docs/css", import.meta.url)).filter(f => f.endsWith(".css"))) {
    const css = read("docs/css/" + f).replace(/\/\*[^]*?\*\//g, "");
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*word-break:\s*keep-all[^{}]*)\}/g)) rules.push([f, m[1].trim()]);
  }
  assert.ok(rules.length, "the runs' rule is still there");
  for (const [f, sel] of rules) {
    for (const one of sel.split(/,(?![^(]*\))/)) {
      assert.ok(/:lang\(zh\)/.test(one) || /^html:not\(\[lang=en\]\)/.test(one.trim()), `${f}: keep-all on ${one.trim()}`);
    }
  }
  assert.ok(rules.some(([f, sel]) => f === "guide.css" && sel === "html[lang=en] :is(.lhead,.lbody) :lang(zh)"));
  assert.match(read("docs/css/guide.css"), /:is\(\.lhead,\.lbody\) :is\(\.mv-nb,\.term\)\{white-space:nowrap\}/, "a move or a term, whole");
  // the data's sentences set into an English page give each run its lang (charcard.js zhRuns()): the talk's notes, the
  // pieces' stories and sayings, the openings
  const { zhRuns: runs } = await import("../docs/js/charcard.js");  // (the module itself, as a page loads it)
  assert.equal(runs("A Cantonese player might say 一開始就食咗我幾隻棋: you ate. Here 將 is read jiāng."),
    'A Cantonese player might say <span lang="zh-Hant">一開始就食咗我幾隻棋</span>: you ate. Here 將 is read jiāng.');
  assert.match(read("docs/learn-talk.html"), /const note = s => named\.reduce\([^\n]*, CC\.zhRuns\(esc\(s\)\)\);/);
  const pieces = read("docs/learn-pieces.html");
  assert.match(pieces, /<p class="story">\$\{CC\.zhRuns\(esc\(zh\(d, "story"\)\)\)\}/);
  assert.match(pieces, /<p>\$\{CC\.zhRuns\(esc\(zh\(s, "meaning"\)\)\)\}/);
  assert.match(read("docs/js/lessons-ui.js"), /<span>\$\{zhRuns\(esc\(zh\(o, "en"\)\)\)\}<\/span><\/li>/);
  assert.doesNotMatch(read("docs/css/guide.css"), /text-wrap:wrap/, "no note held to the plain wrap for it");
});
