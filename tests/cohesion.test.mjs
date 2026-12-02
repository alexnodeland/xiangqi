// The site as one thing (DIRECTION.md, "Tying it together"): moving between pages keeps the bar still and carries the
// head over (cross-document view transitions), the bar's running head says where the reader is, and a piece's
// character anywhere opens one character card. `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const SITE = read("docs/css/site.css"), BAR = read("docs/js/bar.js");
const PAGES = ["index.html", "guide.html", "play.html", "studio.html", "print.html", "rules-card.html", "sources.html", "404.html"];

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
    assert.ok(count(/class="say mark disp/g) <= 1, page + ": one mark at display size");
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
