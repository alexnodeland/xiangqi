// Hear it (Alex, 2026-12-02): every dictionary card and character card says its word in Mandarin and in Cantonese, in
// the device's own voices (docs/js/terms.js window.XQ_HEAR; docs/js/charcard.js uses it). Headless browsers have no
// voices, so speechSynthesis is a stand-in here, as it is in the browser checks. `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const TERMS = read("docs/js/terms.js"), CC = read("docs/js/charcard.js");
const block = TERMS.slice(TERMS.indexOf("window.XQ_HEAR = (() => {"), TERMS.indexOf("\n})();", TERMS.indexOf("window.XQ_HEAR = (() => {")) + 6);

// the module, run against a stand-in window: its voices, what it spoke, what it canceled
function hear(voices, T = {}, clips = null, say = SAY, ua = "", touch = 0) {
  const log = [], listeners = {};
  const S = { speaking: false, pending: false, getVoices: () => voices,
    speak: u => { log.push(["speak", u.text, u.lang, u.rate, u.voice && u.voice.name]); S.speaking = true; },
    cancel: () => { log.push(["cancel"]); S.speaking = false; }, addEventListener: (t, f) => { listeners[t] = f; } };
  const buttons = [];
  const window = { speechSynthesis: S, XQ_T: T, navigator: { userAgent: ua, maxTouchPoints: touch } };
  // a stand-in <audio> (and its <source>s) that records what it was asked to play
  const el = tag => tag === "audio" ? { kids: [], on: {}, appendChild(k) { this.kids.push(k); }, addEventListener(t, f) { this.on[t] = f; },
    play() { log.push(["play", this.kids.map(k => k.src + " " + k.type)]); media.push(this); return Promise.resolve(); },
    pause() { log.push(["pause"]); if (this.on.pause) this.on.pause(); } } : {};
  const media = [];
  const document = { querySelectorAll: () => buttons, documentElement: { dataset: { root: "../" } }, createElement: el };
  function SpeechSynthesisUtterance(text) { this.text = text; }
  // the recordings' list, as docs/data/audio.json gives it
  const fetch = async url => { log.push(["fetch", url]); const d = url.endsWith("say.json") ? say : clips; return { ok: !!d, json: async () => d }; };
  const H = new Function("window", "document", "SpeechSynthesisUtterance", "addEventListener", "fetch", block + "\nreturn window.XQ_HEAR;")(
    window, document, SpeechSynthesisUtterance, () => {}, fetch);
  return { H, log, listeners, S, buttons, media };
}
// a stand-in button: what a card's markup would give, wired as wire() wires it
const btn = data => ({ dataset: { ...data }, listeners: {}, cls: new Set(), addEventListener(t, f) { this.listeners[t] = f; },
  classList: { toggle(c, on) { on ? this.o.cls.add(c) : this.o.cls.delete(c); }, remove(c) { this.o.cls.delete(c); }, o: null } });
const wired = (H, data) => { const b = btn(data); b.classList.o = b; H.wire({ querySelectorAll: () => [b] }); return b; };
const V = (name, lang, extra = {}) => ({ name, lang, localService: true, default: false, ...extra });
// what the voice is given for a line (docs/data/say.json, src/sayas.py): the real file, as the site has it
const SAY = JSON.parse(read("docs/data/say.json"));

test("a voice for each language, the device's own: Mandarin zh-CN before zh-TW, Cantonese zh-HK or yue", () => {
  let { H } = hear([V("Samantha", "en-US"), V("Meijia", "zh_TW"), V("Sinji", "zh-HK"), V("Tingting", "zh-CN")]);
  assert.equal(H.voice("cmn").name, "Tingting");
  assert.equal(H.voice("yue").name, "Sinji");
  ({ H } = hear([V("Meijia", "zh_TW"), V("Yue", "yue-Hant-HK")]));
  assert.equal(H.voice("cmn").name, "Meijia", "Taiwan's Mandarin when there is no mainland voice; zh_TW read as zh-tw");
  assert.equal(H.voice("yue").name, "Yue");
  ({ H } = hear([V("Eddy (Chinese (China mainland))", "zh-CN"), V("Tingting", "zh-CN"), V("Lili (Enhanced)", "zh-CN")]));
  assert.equal(H.voice("cmn").name, "Lili (Enhanced)", "an enhanced voice first, macOS's character voices last");
  ({ H } = hear([V("Sinji", "zh-HK")]));
  assert.equal(H.voice("cmn"), null, "Hong Kong's voice is Cantonese, never taken for Mandarin");
});

test("a button for each reading, only where a voice is, named for the character and as a synthetic voice, saying the line's reading; late voices show theirs", async () => {
  const voices = [V("Tingting", "zh-CN")];
  const { H, listeners, buttons } = hear(voices, { "Hear {w} in Mandarin (synthetic voice)": "聽「{w}」的普通話讀音（合成語音）" });
  await H.ready;
  // the piece's jiàng, which 将 alone would not get from a voice: its homophone 匠 is spoken, the label names 將
  assert.match(H.button("cmn", "将", "將", "jiàng"), /^<span class="hear-cell"><button type="button" class="hear-b" data-hear="cmn" data-say="匠" aria-label="聽「將」的普通話讀音（合成語音）" title="聽「將」的普通話讀音（合成語音）"><svg[^>]*aria-hidden="true">/);
  assert.match(H.button("yue", "將", "將", "zoeng3"), /data-hear="yue" data-say="醬" aria-label="Hear 將 in Cantonese \(synthetic voice\)" title="[^"]+" hidden>/, "no Cantonese voice yet: hidden");
  assert.match(H.button("yue", "車", "車", "geoi1"), /data-say="居"/);
  // an empty cell, so the line keeps its three columns (the Cantonese pages put this line first)
  assert.equal(H.button("yue", "相", "相", "soeng3"), '<span class="hear-cell"></span>', "no homophone with that one reading: no button rather than a wrong sound");
  assert.equal(H.button("cmn", "将", "將", "qiāng"), '<span class="hear-cell"></span>', "a line the site doesn't show: nothing to say safely");
  // voiceschanged: every button on the page checked again
  const b = { dataset: { hear: "yue" }, hidden: true };
  buttons.push(b);
  assert.equal(typeof listeners.voiceschanged, "function");
  listeners.voiceschanged();
  assert.equal(b.hidden, true, "still no Cantonese voice");
  voices.push(V("Sinji", "zh-HK"));
  listeners.voiceschanged();
  assert.equal(b.hidden, false, "Cantonese's voice came, and its button with it");
});

test("a tap says the word, slowly, in the voice's language, and stops what was playing; nothing plays by itself", () => {
  const { H, log, S } = hear([V("Tingting", "zh-CN"), V("Sinji", "zh-HK")]);
  assert.deepEqual(log.filter(x => x[0] !== "fetch"), [], "nothing plays on load");
  assert.equal(H.say("吃", "cmn"), true);
  assert.deepEqual(log.at(-1), ["speak", "吃", "zh-CN", 0.8, "Tingting"]);
  H.say("居", "yue");
  assert.deepEqual(log.slice(-2), [["cancel"], ["speak", "居", "zh-HK", 0.8, "Sinji"]], "the text as given: the line's homophones are chosen at build time");
  S.speaking = true; H.stop();
  assert.deepEqual(log.at(-1), ["cancel"]);
  // no voices listed yet (iOS can answer empty until it has spoken): the language by its tag, not silence
  const early = hear([]);
  assert.equal(early.H.can("yue"), true);
  assert.equal(early.H.say("醬", "yue"), true);
  assert.deepEqual(early.log.at(-1), ["speak", "醬", "zh-HK", 0.8, undefined]);
  // voices listed, none for the language: no button, no sound
  const none = hear([V("Samantha", "en-US")]);
  assert.equal(none.H.can("cmn"), false);
  assert.equal(none.H.say("吃", "cmn"), false, "no voice, no sound");
  assert.deepEqual(none.log.filter(x => x[0] !== "fetch"), []);
});

test("a person's recording, where one is bundled in the line's reading: named for its speaker, fetched at the tap, the device's voice behind it", async () => {
  const clips = { yue: {
    "帥": { jyutping: "seoi3", ogg: "audio/yue/5e25.ogg", mp3: "audio/yue/5e25.mp3", by: "Luilui6666", use: true },
    "馬": { jyutping: "maa5", ogg: "audio/yue/99ac.ogg", mp3: "audio/yue/99ac.mp3", by: "Luilui6666", use: true },
    "吃": { jyutping: "hek3", ogg: "audio/yue/5403.ogg", mp3: "audio/yue/5403.mp3", by: "Luilui6666", use: false } } };
  const { H, log } = hear([V("Samantha", "en-US")], {}, clips);
  await H.ready;
  assert.deepEqual(log, [["fetch", "../data/audio.json"], ["fetch", "../data/say.json"]], "the lists, once; no clip until a tap");
  const rec = H.button("yue", "帥", "帥", "seoi3");
  assert.match(rec, /^<span class="hear-cell"><span class="hear-rec" aria-hidden="true">recorded<\/span><button type="button" class="hear-b rec" data-hear="yue" data-say="帥" data-ogg="audio\/yue\/5e25\.ogg" data-mp3="audio\/yue\/5e25\.mp3" aria-label="Hear 帥 in Cantonese, recorded by Luilui6666" title="Hear 帥 in Cantonese, recorded by Luilui6666">/);
  assert.doesNotMatch(rec, / hidden>/, "a recording needs no device voice");
  assert.match(H.button("yue", "傌", "傌", "maa5"), /data-mp3="audio\/yue\/99ac\.mp3"/, "red's 傌, recorded as the 馬 it reads as");
  assert.equal(H.button("yue", "帥", "帥", "seot1"), '<span class="hear-cell"></span>', "a recording plays only in the reading its line shows");
  assert.match(H.button("yue", "吃", "吃", "hek3"), /\(synthetic voice\)" title="[^"]+" hidden>/, "a clip not yet heard stays off the cards (and this device has no Cantonese voice)");
  assert.doesNotMatch(H.button("yue", "吃", "吃", "hek3"), /hear-rec/, "only a recording says recorded");
  assert.match(H.button("cmn", "帅", "帥", "shuài"), /Mandarin \(synthetic voice\)/, "no Mandarin recordings: the device's voice");
  // a tap plays one <audio> holding both files, the browser choosing (one play(), inside the tap), from the page's root
  const b = wired(H, { hear: "yue", say: "帥", ogg: "audio/yue/5e25.ogg", mp3: "audio/yue/5e25.mp3" });
  b.listeners.click();
  assert.deepEqual(log.at(-1), ["play", ['../audio/yue/5e25.ogg audio/ogg; codecs="opus"', "../audio/yue/5e25.mp3 audio/mpeg"]]);
  assert.equal(log.filter(x => x[0] === "play").length, 1, "one play()");
  H.stop();
  assert.deepEqual(log.at(-1), ["pause"], "a card that closes stops the recording too");
});

// Alex, 2026-12-03: in Zen (Firefox 160) on his Mac every device-voice word ended in a loud pop, at any voice, speed or
// volume and with a pause after it; the recording didn't. Firefox's engine makes a macOS speech synthesizer for each
// line and lets go of it as the word ends. There the device's voice is never used, and no tap can reach it
test("Firefox's engine on a Mac pops as each device-voice word ends: there only the recordings play", async () => {
  const clips = { yue: { "帥": { jyutping: "seoi3", ogg: "audio/yue/5e25.ogg", mp3: "audio/yue/5e25.mp3", by: "Luilui6666", use: true } } };
  const ZEN = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:160.0) Gecko/20100101 Firefox/160.0";
  const osx = (name, lang, id) => V(name, lang, { voiceURI: "urn:moz-tts:osx:com.apple.voice.super-compact." + id });
  const MAC = [osx("Tingting", "zh-CN", "zh-CN.Tingting"), osx("Sinji", "yue-HK", "zh-HK.Sinji"), osx("Meijia", "zh-TW", "zh-TW.Meijia")];
  for (const [voices, ua, why] of [[MAC, ZEN, "known by its voices and its name"], [MAC, "", "known by its voices' address alone"],
    [[], ZEN, "known by its name before its voices are listed"]]) {
    const { H, log } = hear(voices, {}, clips, SAY, ua);
    await H.ready;
    assert.equal(H.can("cmn"), false, why);
    assert.equal(H.can("yue"), false, why);
    assert.match(H.button("cmn", "帅", "帥", "shuài"), /\(synthetic voice\)" title="[^"]+" hidden>/, "the Mandarin button stays hidden: " + why);
    assert.equal(H.say("吃", "cmn"), false);
    const s = wired(H, { hear: "cmn", say: "帅" });
    s.listeners.click();
    assert.equal(log.filter(x => x[0] === "speak").length, 0, "a synthetic button tapped all the same says nothing: " + why);
    assert.doesNotMatch(H.button("yue", "帥", "帥", "seoi3"), / hidden>/, "a recording still shows");
    const r = wired(H, { hear: "yue", say: "帥", ogg: "audio/yue/5e25.ogg", mp3: "audio/yue/5e25.mp3" });
    r.listeners.click();
    assert.equal(log.at(-1)[0], "play", "and plays: " + why);
  }
  // and on a Mac no browser speaks (Alex, 2026-12-04: the pops may have damaged his MacBook's speakers; "Off on all
  // Macs"): Safari and Chrome there use the same speech system, never proven safe
  const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ";
  for (const ua of [mac + "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15",
    mac + "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36"]) {
    const { H, log } = hear([V("Tingting", "zh-CN"), V("Sinji", "zh-HK")], {}, clips, SAY, ua);
    await H.ready;
    assert.equal(H.can("cmn"), false, ua); assert.equal(H.can("yue"), false, ua);
    assert.equal(H.say("吃", "cmn"), false, ua);
    assert.equal(log.filter(x => x[0] === "speak").length, 0, ua);
    assert.doesNotMatch(H.button("yue", "帥", "帥", "seoi3"), / hidden>/, "the recording still plays on a Mac: " + ua);
  }
  // an iPad says Macintosh too, but has touch: it keeps its voice, as an iPhone does; Firefox elsewhere keeps it
  for (const [ua, touch] of [[mac + "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15", 5],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1", 5],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:160.0) Gecko/20100101 Firefox/160.0", 0]]) {
    const { H } = hear([V("Tingting", "zh-CN")], {}, null, SAY, ua, touch);
    assert.equal(H.can("cmn"), true, ua);
  }
});

test("the cards set their readings as Pleco does: the word large, its other script in dashes, a line and a button for each language", () => {
  // the dictionary card: every kind of entry but a footnote, each language's line with its button; stopped on hide
  assert.match(TERMS, /const dash = \(shown, other\) => !other \|\| other === shown \? "" : /);
  assert.match(TERMS, /\[\.\.\.other\]\.map\(\(c, i\) => c === \[\.\.\.shown\]\[i\] \? "-" : c\)/, "楚河漢界 [--汉-]");
  // (the site's lines, window.XQ_LINES: Mandarin's line first, Cantonese's on the Cantonese pages, where Jyutping
  // leads: html[data-readings]; tests/talk.test.mjs runs them)
  assert.match(TERMS, /const lines = \(trad, simp, py, jp\) => L\.lines\(\[L\.line\("cmn", py, \{ hear: \[simp \|\| trad, big\(trad, simp\)\] \}\), L\.line\("yue", jp, \{ hear: \[trad, big\(trad, simp\)\] \}\)\]\);/);
  assert.match(TERMS, /const JP_FIRST = \/\^jyutping\/\.test\(\(document\.documentElement && document\.documentElement\.dataset\.readings\) \|\| ""\);/);
  assert.match(TERMS, /\$\{hear && window\.XQ_HEAR \? window\.XQ_HEAR\.button\(k, hear\[0\], hear\[1\], reading\) : ""\}/);
  const cardBlock = TERMS.slice(TERMS.indexOf('card.className = "termcard";'));
  assert.equal((cardBlock.match(/(?<![.\w])lines\(/g) || []).length, 5, "a piece's sides, a mark, a saying, the river, a word");
  assert.match(TERMS, /body: L\.talk\(x, \{ hear: true \}\)/, "the table talk: each language its own word");
  assert.doesNotMatch(TERMS, /tone-?colou?r|\.t[1-6]\b/, "no tone colors");
  assert.match(TERMS, /if \(HEAR\) HEAR\.wire\(card\);/);
  assert.match(TERMS, /function hide\(\) \{\n    if \(HEAR\) HEAR\.stop\(\);/);
  // what closes a dictionary card: its ×, Escape, a tap elsewhere, or focus moving to another element outside it. Focus
  // that goes nowhere never closes it: iOS takes focus from the word to nothing a beat after a button in the card is
  // tapped, and that closed the card and cut its word off (Alex, 2026-12-02)
  assert.match(TERMS, /t\.addEventListener\("blur", e => \{ const to = e\.relatedTarget; if \(to && to !== t && !card\.contains\(to\)\) hideT = setTimeout\(hide, 120\); \}\);/);
  assert.match(TERMS, /card\.addEventListener\("focusout", e => \{ const to = e\.relatedTarget; if \(to && !card\.contains\(to\) && to !== current\) hideT = setTimeout\(hide, 120\); \}\);/);
  assert.doesNotMatch(TERMS, /\bpressing\b/, "no timing flag between the tap and the focus change");
  // nothing the Hear tap sets off (voiceschanged, the audio's events, speech ending) touches the card: recheck() only
  // shows or hides buttons, and the audio's and the utterance's handlers only light or unlight the button
  assert.doesNotMatch(block, /\bhide\(|termcard|close\(/, "the Hear module never closes a card");
  // the character card: the character large, its other script, Mandarin (simplified) and Cantonese (traditional) lines;
  // stopped when it closes
  assert.match(CC, /<div class="cc-head"><b class="cc-c" lang="\$\{ZH\}">\$\{esc\(ch\(d\)\)\}<\/b>\$\{other\(d\)\}/);
  assert.match(CC, /const l = \[reading\("cmn", d\.pinyin, d\.simp, d\), reading\("yue", d\.jyutping, d\.trad, d\)\];\n {2}return `<div class="tc-readings cc-readings">\$\{\(JP_FIRST \? l\.reverse\(\) : l\)\.join\(""\)\}<\/div>`;/);
  assert.match(CC, /W\.XQ_HEAR\.button\(k, said, ch\(d\), r\)/, "a line's recording in its own reading");
  assert.match(CC, /function close\(back = true\) \{\n  if \(!card \|\| card\.hidden\) return;\n  if \(W\.XQ_HEAR\) W\.XQ_HEAR\.stop\(\);/);
  // its words translated
  const js = JSON.parse(read("data/i18n/zh-Hant.json")).js;
  for (const s of ["Mandarin", "Cantonese", "Hear {w} in Mandarin (synthetic voice)", "Hear {w} in Cantonese (synthetic voice)",
    "Hear {w} in Cantonese, recorded by {by}", "simplified", "traditional"]) assert.ok(s in js, s);
});

test("Hear starts inside the tap: no await, no .then, between the click and speak() or play() (iOS speaks only there)", () => {
  const body = name => { const i = block.indexOf(`const ${name} = `); return block.slice(i, block.indexOf("\n  };", i) + 5); };
  assert.match(block, /const tap = b => \{ if \(b\.dataset\.mp3\) play\(b\); else say\(b\.dataset\.say, b\.dataset\.hear, b\); \};/);
  assert.match(block, /b\.addEventListener\("click", \(\) => tap\(b\)\);/);
  const say = body("say"), play = body("play");
  assert.ok(say.includes("S.speak(u);") && play.includes("const p = a.play();"));
  for (const [name, src, call] of [["say", say, "S.speak(u);"], ["play", play, "const p = a.play();"]]) {
    const before = src.slice(0, src.indexOf(call));
    assert.doesNotMatch(before, /\bawait\b|\.then\(|setTimeout|requestAnimationFrame|queueMicrotask/, name + ": nothing deferred before it sounds");
  }
  // and run: a click speaks before the click's handler has returned, in the same task
  const { H, log } = hear([V("Tingting", "zh-CN")]);
  const b = wired(H, { hear: "cmn", say: "匠" });
  b.listeners.click();
  assert.deepEqual(log.filter(x => x[0] === "speak"), [["speak", "匠", "zh-CN", 0.8, "Tingting"]], "spoken synchronously, inside the click");
  const r = hear([V("Sinji", "zh-HK")]);
  const rb = wired(r.H, { hear: "yue", say: "帥", ogg: "audio/yue/5e25.ogg", mp3: "audio/yue/5e25.mp3" });
  rb.listeners.click();
  assert.equal(r.log.filter(x => x[0] === "play").length, 1, "played synchronously, inside the click");
});

test("a button is lit only while it sounds, the same for a voice and a recording, and back at rest after", () => {
  const { H, S, media } = hear([V("Tingting", "zh-CN"), V("Sinji", "zh-HK")]);
  let spoken = null;
  const speak = S.speak; S.speak = u => { spoken = u; speak(u); };
  const m = wired(H, { hear: "cmn", say: "匠" });
  m.listeners.click();
  assert.ok(m.cls.has("on"), "lit as it speaks");
  spoken.onend();
  assert.ok(!m.cls.has("on"), "at rest when the voice ends");
  m.listeners.click(); spoken.onerror();
  assert.ok(!m.cls.has("on"), "at rest when the voice fails");
  const y = wired(H, { hear: "yue", say: "帥", ogg: "audio/yue/5e25.ogg", mp3: "audio/yue/5e25.mp3" });
  y.listeners.click();
  assert.ok(y.cls.has("on"), "a recording lit as it plays");
  media.at(-1).on.ended();
  assert.ok(!y.cls.has("on"), "at rest when it ends");
  y.listeners.click(); m.listeners.click();
  assert.ok(!y.cls.has("on") && m.cls.has("on"), "another tap: the first lets go");
  H.stop();
  assert.ok(!m.cls.has("on"), "a closed card leaves nothing lit");
  // no fill marks a recording any more: a quiet word does, and the lit state is the only fill
  const css = read("docs/css/site.css");
  assert.doesNotMatch(css, /\.hear-b\.rec\{/);
  assert.match(css, /\.hear-b\.on\{background:/);
  assert.match(css, /\.hear-rec\{/);
});
