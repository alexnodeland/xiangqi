// Learn's Table talk and the site's one way to set a word Mandarin and Cantonese each say (Alex, 2026-12-03: "Labeled
// lines, as the cards"): a line for each language, its name, its word in the page's script and its reading, from one
// builder (docs/js/terms.js window.XQ_LINES) and one stylesheet (site.css .tc-readings), on the cards, the talk's
// entries and the heads that pair two words. `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const TERMS = read("docs/js/terms.js"), SET = JSON.parse(read("docs/data/set.json"));
const START = "window.XQ_LINES = (() => {";
const block = TERMS.slice(TERMS.indexOf(START), TERMS.indexOf("\n})();", TERMS.indexOf(START)) + 6);
const LANGS = { "": "en", "zh-hant/": "zh-Hant", "zh-hans/": "zh-Hans", "yue/": "yue-Hant" };
const T = { "zh-Hant": JSON.parse(read("data/i18n/zh-Hant.json")).js, "yue-Hant": JSON.parse(read("data/i18n/yue.json")).js };

// the builder, run as a page of each language runs it (its words, its order, its Hear buttons' keys)
function lines(lang, hear = null) {
  const readings = lang === "yue-Hant" ? "jyutping pinyin" : undefined;
  const window = { XQ_LANG: lang, XQ_T: lang === "zh-Hans" ? T["zh-Hant"] : T[lang] || {}, XQ_HEAR: hear };
  const document = { documentElement: { dataset: readings ? { readings } : {} } };
  return new Function("window", "document", block + "\nreturn window.XQ_LINES;")(window, document);
}
const talk = en => SET.talk.find(x => x.en === en);
const order = html => [...html.matchAll(/class="tc-reading (cmn|yue)"/g)].map(m => m[1]);
const wordsOf = html => [...html.matchAll(/<b class="tc-word[^"]*"[^>]*>([^<]+)<\/b>/g)].map(m => m[1]);

test("the lines: each language its own line, its word in the page's script, Cantonese's first on the Cantonese pages", () => {
  const check = talk("check"), capture = talk("capture"), resign = talk("resign");
  // English and Traditional pages: Traditional words, both lines even where the word is the same (將軍 and 將軍)
  const en = lines("en").talk(check);
  assert.deepEqual(order(en), ["cmn", "yue"]);
  assert.deepEqual(wordsOf(en), ["將軍", "將軍"]);
  assert.match(en, /^<div class="tc-readings tc-words"><div class="tc-reading cmn"><span class="tc-label">Mandarin<\/span><b class="tc-word" lang="zh-Hant">將軍<\/b><span class="tc-rd">jiāngjūn<\/span><\/div>/);
  assert.deepEqual(wordsOf(lines("zh-Hant").talk(resign)), ["認輸", "認輸"]);
  assert.match(lines("zh-Hant").talk(resign), /<span class="tc-label">普通話<\/span>/);
  // Simplified pages: Simplified words, both languages
  const hans = lines("zh-Hans").talk(resign);
  assert.deepEqual(wordsOf(hans), ["认输", "认输"]);
  assert.match(hans, /lang="zh-Hans"/);
  assert.doesNotMatch(hans, /lang="zh-Hant"/);
  // Cantonese pages: Cantonese's line first, in its own names
  const yue = lines("yue-Hant").talk(capture);
  assert.deepEqual(order(yue), ["yue", "cmn"]);
  assert.deepEqual(wordsOf(yue), ["食", "吃"]);
  assert.match(yue, /<span class="tc-label">廣東話<\/span>/);
  // a word that opens its card, every line's
  const termed = lines("en").talk(capture, { term: "capture" });
  assert.equal((termed.match(/<b class="tc-word term" data-term="capture"/g) || []).length, 2);
  // readings carry no tone colors
  assert.doesNotMatch(block, /tone-?colou?r|\.t[1-6]\b/);
});

test("a card's Hear it is given the data's own form (Mandarin simplified, Cantonese traditional) and named for what it shows", () => {
  const calls = [], hear = { button: (k, said, named, reading) => { calls.push([k, said, named, reading]); return ""; } };
  lines("en", hear).talk(talk("resign"), { hear: true });
  assert.deepEqual(calls, [["cmn", "认输", "認輸", "rènshū"], ["yue", "認輸", "認輸", "jing6 syu1"]]);
  calls.length = 0;
  lines("zh-Hans", hear).talk(talk("check"), { hear: true });
  assert.deepEqual(calls, [["cmn", "将军", "将军", "jiāngjūn"], ["yue", "將軍", "将军", "zoeng1 gwan1"]]);
  // what say.json holds for each of those (src/sayas.py), so a line never looks up a key that isn't there
  const say = JSON.parse(read("docs/data/say.json"));
  for (const x of SET.talk) {
    assert.ok(`${x.mandarin[0]}|${x.mandarin[1]}` in say.cmn, x.en);
    assert.ok(`${x.cantonese[0]}|${x.cantonese[1]}` in say.yue, x.en);
  }
});

test("every phrase of the talk: a card for its words, both its scripts, and a note in every language", () => {
  for (const x of SET.talk) {
    const g = SET.glossary.filter(e => e.talk === x.en);
    assert.equal(g.length, 1, `${x.en}: one glossary entry, so every word in its row opens its card`);
    assert.ok(g[0].def && g[0].def_zh && g[0].def_zh_hans && g[0].def_yue, `${x.en}: its card's definition, in every language`);
    assert.ok(x.mandarin_hant && x.cantonese_hans, `${x.en}: each word in both scripts`);
    for (const f of ["note", "note_zh", "note_zh_hans", "note_yue"]) assert.ok(x[f] && x[f].trim(), `${x.en}: ${f}`);
    // one or two sentences, and its own: never the card's definition again
    assert.ok((x.note.match(/[.!?](\s|$)/g) || []).length <= 2, `${x.en}: one or two sentences`);
    assert.notEqual(x.note, g[0].def, x.en);
  }
});

test("Table talk's page: an entry a phrase, every word in it a term, its note; no paragraph under it, no table", () => {
  const html = read("docs/learn-talk.html");
  const script = html.slice(html.indexOf("// The talk, built from data/set.json"), html.indexOf("</script>", html.indexOf("// The talk, built")));
  assert.match(html, /<ol id="talk" class="talk"><\/ol>/);
  assert.doesNotMatch(html, /<table|class="note"/, "the old ledger and its paragraph are gone");
  // the English opens the phrase's card, and so does each language's word (the lines' own term)
  assert.match(script, /<li class="tt"><span class="tt-en term" data-term=\$\{q\(id\)\} lang="en">\$\{esc\(x\.en\)\}<\/span>` \+\n {6}L\.talk\(x, \{ term: id, cls: "tt-lines" \}\)/);
  assert.match(script, /<p class="tt-note" data-cc="off">\$\{note\(zh\(x, "note"\)/, "its note, in the page's language");
  assert.match(script, /const RULES = \["perpetual-check", "stalemate", "face-off", "palace"\];/, "the rules' terms a note names open their cards");
  assert.match(script, /\n {2}CC\.scan\(document\.querySelector\("main"\)\);\n/);
  // the styles: the old ledger's and the old pair's are gone everywhere
  for (const f of ["docs/css/site.css", "docs/css/guide.css", "docs/css/play.css", "src/i18n.py"]) {
    const src = read(f);
    assert.doesNotMatch(src, /table\.talk|\.say\.pair|\.pair\b|\.slash\b|\.head \.marks/, f);
  }
  assert.doesNotMatch(read("docs/css/guide.css"), /\.tk\b/, "the old ledger's cells");
});

test("one component everywhere: the heads that pair two words are the builder's markup, written by hand", () => {
  const L = lines("en"), play = talk("play chess");
  // what the builder makes for 下棋 / 捉棋, with the head's own classes; the page's labels carry .t, for the translations
  const made = cls => L.talk(play, { cls }).replace(/<span class="tc-label">/g, '<span class="tc-label t">');
  // (Play's are its title's ornament, as its old pair was: hidden from a screen reader, which reads the H1)
  const head = (page, cls) => { const html = read("docs/" + page).replace('mark" aria-hidden="true">', 'mark">'), at = html.indexOf('<div class="tc-readings');
    return html.slice(at, at + made(cls).length); };
  assert.equal(head("learn-talk.html", "mark disp"), made("mark disp"));
  assert.equal(head("play.html", "mark"), made("mark"));
  assert.match(read("docs/play.html"), /<div class="head play-title"><div class="tc-readings tc-words mark" aria-hidden="true">/);
  // no other way of setting the pair is left on any page, in any language: no slash between two stacks, no .pair
  for (const [d] of Object.entries(LANGS)) {
    for (const f of readdirSync(new URL("../docs/" + d, import.meta.url)).filter(f => f.endsWith(".html"))) {
      const html = read("docs/" + d + f);
      assert.doesNotMatch(html, /class="slash"|class="say[^"]*\bpair\b/, d + f);
    }
  }
  // the Chinese pages: 粵 puts Cantonese's line first in the markup; 简 sets the words in Simplified
  // (the Chinese pages are written by BeautifulSoup, which puts an element's attributes in its own order)
  const lines0 = html => html.slice(html.search(/<div [^>]*class="tc-readings/));
  for (const page of ["learn-talk.html", "play.html"]) {
    assert.deepEqual(order(lines0(read("docs/yue/" + page))).slice(0, 2), ["yue", "cmn"], page);
    assert.match(lines0(read("docs/zh-hans/" + page)), /^<div [^>]*class="tc-readings[^>]*><div class="tc-reading cmn"><span class="tc-label t">普通话<\/span><b class="tc-word" lang="zh-Hans">下棋<\/b>/, page);
  }
  // the character card's lines are the same lines (label, reading, Hear it), without a word: its character stands above
  assert.match(read("docs/js/charcard.js"), /<div class="tc-reading"><span class="tc-label">\$\{esc\(t\(k === "cmn" \? "Mandarin" : "Cantonese"\)\)\}<\/span>` \+\n {2}`<span class="tc-rd">/);
  // and one stylesheet: the page's lines and the card's share every rule but their colors and sizes
  const site = read("docs/css/site.css");
  assert.match(site, /\.tc-readings\{--tl-lab:var\(--ink-soft\);--tl-word:var\(--ink\);--tl-rd:var\(--ink-soft\);/);
  assert.match(site, /:is\(\.termcard,\.cc\) \.tc-readings\{--tl-lab:var\(--line2\);--tl-word:var\(--on-face-strong\);--tl-rd:var\(--on-face-strong\);/);
});

test("Play's result: a word both languages say is one stack; the draw, Mandarin's 和棋 and Cantonese's 打和, is the lines", () => {
  // js/play.js RESULT and resultTerm, run as each page runs them (its lines, its data, the board's stackOf stood in)
  const PLAY = read("docs/js/play.js"), from = PLAY.indexOf("const RESULT = {");
  const src = PLAY.slice(from, PLAY.indexOf("\n}\n", PLAY.indexOf("function resultTerm(", from)) + 3);
  const stack = (t, py, jp) => `STACK ${t} ${py.join(" ")} | ${jp.join(" ")}`;
  const run = lang => new Function("window", "DATA", "HANS", "stackOf", src + "\nreturn resultTerm;")(
    { XQ_LINES: lines(lang) }, SET, lang === "zh-Hans", stack);
  const draw = talk("draw");
  assert.notEqual(draw.mandarin_hant, draw.cantonese[0], "the data still says the draw two ways");
  for (const why of ["repetition", "material"]) {
    const en = run("en")({ why }), yue = run("yue-Hant")({ why }), hans = run("zh-Hans")({ why });
    assert.equal(en.term, "draw");
    assert.deepEqual(order(en.mark), ["cmn", "yue"]);
    assert.deepEqual(wordsOf(en.mark), ["和棋", "打和"]);
    assert.match(en.mark, /^<div aria-hidden="true" class="tc-readings tc-words res-lines">/, "hidden: its .sr says it");
    assert.match(en.mark, /héqí[^]*daa2 wo4/);
    assert.equal(en.chars, "和棋, 打和");
    // the Cantonese pages: Cantonese's line first, and said first
    assert.deepEqual(order(yue.mark), ["yue", "cmn"]);
    assert.equal(yue.chars, "打和, 和棋");
    assert.deepEqual(wordsOf(hans.mark), ["和棋", "打和"]);
  }
  // the others are one word in both languages, so one stack, read from their data
  assert.equal(run("en")({ why: "checkmate" }).mark, "STACK 將死 jiāng sǐ | zoeng1 sei2");
  assert.equal(run("zh-Hans")({ why: "checkmate" }).mark, "STACK 将死 jiāng sǐ | zoeng1 sei2");
  assert.equal(run("en")({ why: "stalemate" }).mark, "STACK 困斃 kùn bì | kwan3 bai6");
  assert.equal(run("en")({ why: "perpetual" }).mark, "STACK 長將 cháng jiāng | coeng4 zoeng1");
  const mate = talk("checkmate");
  assert.equal(mate.mandarin_hant, mate.cantonese[0], "checkmate: one word in both, so one stack");
  // both places a result is shown take the one mark: the ending card and the context row (the desk on a wide screen)
  assert.equal((PLAY.match(/<span class="sr">\$\{esc\(r\.chars\)\}<\/span>\$\{r\.mark\}/g) || []).length, 2);
  assert.doesNotMatch(src.replace(/\/\/.*$/gm, ""), /和棋|打和|wo4/, "the draw's words are the data's, none written into the script");
  // and the lines take the surface's sizes there (the slab's colors are site.css .brown's)
  const css = read("docs/css/play.css");
  for (const sel of [".end-mark .res-lines{", ".ctx-badge .res-lines{", ".desk-result .ctx-badge .res-lines{"]) assert.ok(css.includes(sel), sel);
});
