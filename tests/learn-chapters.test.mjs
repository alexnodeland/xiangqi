// Learn in five chapters, each a page of its own (Alex, 2026-12-02: "break up the learn page … each of the sections
// should be their own scrollable subpages … click through it with buttons on the page"): how to play (guide.html, where
// the bar's Learn opens), the pieces, reading a move, first strategy, the table talk. Every old link to a place on the
// one long page still lands where its content went; each page has its own head, the strip of all five, and its way
// back and on at its foot; and each loads only what it shows. `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import test from "node:test";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const SET = JSON.parse(read("docs/data/set.json"));
const PIECES = SET.pieces.map(p => p.id);
const LEARN = ["guide.html", "learn-pieces.html", "learn-reading.html", "learn-strategy.html", "learn-talk.html"];
const NAMES = ["How to play", "The pieces", "Reading a move", "Strategy", "Table talk"];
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
  set: "print.html#parts", sources: "sources.html", "src-glyphs-commons": "sources.html#src-glyphs-commons",
};
assert.equal(PIECES.length, 7);

// guide.html's first script, run with an address: where it sends the reader (null: it stays), and whether the page was
// hidden first, so nothing of How to play paints on the way
function forward(html, hash) {
  const src = html.match(/<script>(\/\* Learn was one long page[\s\S]*?)<\/script>/)[1];
  let to = null;
  const style = {};
  new Function("location", "document", src)({ hash, replace: u => { to = u; } }, { documentElement: { style } });
  return { to, hidden: style.visibility === "hidden" };
}

test("every place the one long page had goes to the chapter that holds it, in every language, before anything paints", () => {
  for (const d of LANGS) {
    const html = read(`docs/${d}guide.html`);
    // first in the head: before the language redirect (so a Chinese browser lands there too) and every stylesheet
    const at = html.indexOf("/* Learn was one long page");
    assert.ok(at > 0 && at < html.indexOf('rel="stylesheet"') && (d || at < html.indexOf('id="lang-redirect"')), d);
    for (const [id, want] of Object.entries(OLD)) {
      const { to, hidden } = forward(html, "#" + id);
      if (want.startsWith("guide.html#")) { assert.equal(to, null, `${d}#${id} stays`); continue; }
      assert.equal(to, want, `${d}guide.html#${id}`);
      assert.ok(hidden, `${d}#${id}: hidden as it goes`);
      // the page is there in this language, and so is the place in it
      const [page, place] = to.split("#");
      assert.ok(existsSync(new URL(`../docs/${page === "print.html" || page === "sources.html" || LEARN.includes(page) ? d : ""}${page}`, import.meta.url)), `${d}${page}`);
      if (!place) continue;
      const target = read(`docs/${d}${page}`);
      // a piece's well is built by the page's script (id="${wid(p.id, k)}": red's by its name, black's black-<name>)
      if (page === "learn-pieces.html") assert.ok(PIECES.includes(place.replace(/^black-/, "")) && target.includes('id="${wid(p.id, k)}"'), `${d}${to}`);
      else assert.match(target, new RegExp(`id="${place}"`), `${d}${to}`);
    }
    // an address of its own, or none, stays: How to play is here
    for (const h of ["", "#", "#play", "#nothing-here"]) assert.equal(forward(html, h).to, null, `${d}${h || "(none)"}`);
    // an escaped address is read as written
    assert.equal(forward(html, "#black%2Dhorse").to, "learn-pieces.html#black-horse", d);
  }
});

test("each chapter: its own head, the strip of all five with it marked, and its way back and on at the foot", () => {
  for (const d of LANGS) {
    LEARN.forEach((page, i) => {
      const html = read(`docs/${d}${page}`);
      // its own head: the face slab with the mark at display size and its rubbing, the title, the lede
      const head = html.slice(html.indexOf('<section class="band brown phead slab top lhead"'), html.indexOf("</section>", html.indexOf("lhead")));
      // (Table talk's mark is its two words, a line each: the site's lines, site.css .tc-readings)
      const mark = page === "learn-talk.html" ? 'class="tc-readings tc-words mark disp' : 'class="say mark disp';
      for (const part of [mark, 'class="rub"', "<h1>", 'class="lede"']) assert.ok(head.includes(part), `${d}${page}: ${part}`);
      // the strip, right under the head: the five in order and Sources, this one marked
      // (the Chinese pages are written by BeautifulSoup, which puts an element's attributes in its own order)
      const at = html.search(/<nav [^>]*class="rail strip"/), strip = html.slice(at, html.indexOf("</nav>", at));
      assert.ok(at > html.indexOf("lhead"), `${d}${page}`);
      const links = [...strip.matchAll(/<a [^>]*>/g)].map(m => m[0]), href = a => a.match(/href="([\w.-]+)"/)[1];
      assert.deepEqual(links.map(href), [...LEARN, "sources.html"], `${d}${page}`);
      assert.deepEqual(links.filter(a => a.includes('aria-current="page"')).map(href), [page], `${d}${page}`);
      // the foot: the chapter before (none for the first) and the one after (Play, after the last), and no closing
      // words above them (Alex, 2026-12-03: "they don't add much and are kind of redundant")
      const foot = html.slice(html.indexOf('<div class="band lnext">'));
      assert.ok(!/class="ln-say"/.test(html), `${d}${page}`);
      const prev = foot.match(/<a [^>]*class="btn line ln-prev"[^>]*>|<a [^>]*rel="prev"[^>]*>/), next = foot.match(/<a [^>]*class="btn dark ln-next"[^>]*>/);
      if (i === 0) assert.equal(prev, null, page); else assert.match(prev[0], new RegExp(`href="${LEARN[i - 1].replace(".", "\\.")}"`), page);
      assert.match(next[0], new RegExp(`href="${(LEARN[i + 1] || "play.html").replace(".", "\\.")}"`), `${d}${page}`);
      if (!d) {  // the English buttons name the chapter they go to, and say which way for a reader who can't see them
        if (i > 0) assert.match(prev[0], new RegExp(`aria-label="Previous chapter: ${NAMES[i - 1]}"`), page);
        if (LEARN[i + 1]) assert.match(next[0], new RegExp(`aria-label="Next chapter: ${NAMES[i + 1]}"`), page);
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
  assert.match(read("docs/print.html"), /<a href="learn-reading\.html">how to read them<\/a>/);
  // "Learn the pieces", wherever it is a button, opens the pieces
  for (const page of ["index.html", "print.html", "404.html"]) {  // (Sources ends on its licenses, with no button since 2026-12-02)
    const html = read("docs/" + page), btns = [...html.matchAll(/<a class="btn [^"]+" href="([^"]+)">(?:<svg[\s\S]*?<\/svg>)?(?:<span class="t">)?Learn the pieces/g)];
    assert.ok(btns.length, page);
    for (const m of btns) assert.equal(m[1], "learn-pieces.html", page);
  }
  // and nothing anywhere links a place on the old page
  for (const f of ["docs/js/charcard.js", "docs/js/play.js", "docs/js/advisor.js", "docs/js/terms.js", "docs/index.html", "docs/play.html", "docs/print.html", "docs/sources.html", "docs/rules-card.html", "docs/404.html"]) {
    assert.doesNotMatch(read(f), /guide\.html#/, f);
  }
});
