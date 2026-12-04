// Dictionary popovers. A word marked <span class="term" data-term="id"> opens a small card: the word in both
// scripts, its Mandarin reading above and Cantonese below, the English, and what it means. Everything in the card
// comes from data/set.json (the "glossary", which points at the pieces, the table talk and the reading marks where
// it can). Hover or focus shows it, a tap toggles it, Escape or a tap elsewhere closes it. There is one card, kept on
// <body>, so no scrolling box or sticky bar can clip it.
// The language links remember a choice, so the English pages don't send a Chinese browser back to Chinese, and keep
// the reader's place: the pages in the three languages are built from the same markup, block for block, so the block
// at the top of the screen (and how far into it) is found again on the other page, whatever the length of its text.
// the language dropdown closes as every panel on the site does: its ×, Escape, or a tap anywhere else; the keyboard's
// focus goes back to its button
document.querySelectorAll("details.langs").forEach(d => {
  const shut = () => { d.open = false; d.querySelector("summary").focus({ preventScroll: true }); };
  const menu = d.querySelector(".langmenu");
  if (menu && !menu.querySelector(".xclose")) {
    menu.insertAdjacentHTML("afterbegin", '<button type="button" class="xclose"><svg viewBox="0 0 20 20" aria-hidden="true">' +
      '<path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg></button>');
    const x = menu.querySelector(".xclose");
    x.setAttribute("aria-label", (window.XQ_T || {}).Close || "Close");
    x.addEventListener("click", shut);
  }
  document.addEventListener("pointerdown", e => { if (d.open && !d.contains(e.target)) d.open = false; });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && d.open) shut(); });
});
// the bar (site.css): over the brown head a page opens with, it is the head's own brown; once the head has gone up
// under it, the paper ground with a hairline (.past)
(() => {
  const bar = document.querySelector(".site-nav"), head = document.querySelector("main > section");
  if (!bar || !head || !head.classList.contains("brown") || !("IntersectionObserver" in window)) return;
  new IntersectionObserver(([e]) => bar.classList.toggle("past", !e.isIntersecting),
    { rootMargin: `-${bar.offsetHeight}px 0px 0px 0px` }).observe(head);
})();
(() => {
  const BLOCKS = "h1,h2,h3,h4,p,li,dt,dd,figure,figcaption,section,article,div,img,table,tr";
  const blocks = () => [...document.body.querySelectorAll(BLOCKS)].filter(el => !el.closest(".termcard, .site-nav"));
  const line = () => (document.querySelector(".site-nav")?.getBoundingClientRect().bottom || 0) + 8;
  const here = p => p.replace(/index\.html$/, "");
  document.querySelectorAll(".langs a[hreflang]").forEach(a => a.addEventListener("click", () => {
    try {
      localStorage.setItem("xq-lang", a.hreflang);
      const y = line(), all = blocks();
      let i = -1, frac = 0;
      all.forEach((el, k) => {  // the deepest block across the line: descendants come after their ancestors
        const r = el.getBoundingClientRect();
        if (r.height > 0 && r.top <= y && r.bottom > y) { i = k; frac = (y - r.top) / r.height; }
      });
      if (i >= 0 && scrollY > 0) {
        const to = here(new URL(a.href, location.href).pathname);
        sessionStorage.setItem("xq-place", JSON.stringify({ to, i, frac, n: all.length, at: Date.now() }));
      }
    } catch (e) { /* private mode */ }
  }));
  let place = null;
  try { place = JSON.parse(sessionStorage.getItem("xq-place")); sessionStorage.removeItem("xq-place"); } catch (e) { /* none */ }
  if (!place || place.to !== here(location.pathname) || Date.now() - place.at > 15000) return;
  // the guide and the landing page build some of their sections from data after loading, and fonts and images settle
  // late, so the place is kept for a few seconds as the layout grows, and let go at the reader's first scroll or touch
  let done = false;
  const go = () => {
    if (done) return;
    const el = blocks()[place.i];
    if (!el || blocks().length < place.n) return;  // not built yet
    const r = el.getBoundingClientRect();
    window.scrollTo({ top: scrollY + r.top + place.frac * r.height - line(), behavior: "instant" });
  };
  const stop = () => { done = true; ro.disconnect(); };
  const ro = new ResizeObserver(go);
  ro.observe(document.body);
  go();
  ["wheel", "touchstart", "keydown", "pointerdown"].forEach(t => addEventListener(t, stop, { once: true, passive: true }));
  setTimeout(stop, 4000);
})();

// Hear it (Alex, 2026-12-02): a dictionary card and a character card each say their word aloud, in Mandarin and in
// Cantonese, in the device's own voices (the Web Speech API, so nothing downloads). A button shows where the device has
// a voice for its language (Mandarin zh-CN, else zh-TW; Cantonese zh-HK or yue) or lists no voices yet; the voices
// arrive late (voiceschanged), so the buttons on the page are checked again then, and each card checks as it is built.
// Nothing plays by itself, the sound starts inside the tap (iOS speaks and plays only there), the button is lit only
// while it sounds, and a card that closes stops it; nothing Hear does ever closes a card. A voice
// reads a character in its own commonest reading (車 alone is chē / ce1, never the chess's jū / geoi1), so the voice is
// given what src/sayas.py worked out from Unihan for the line (docs/data/say.json): each character as it is where the
// line's reading is its only one or its default, else a common homophone with that one reading (將 jiàng: 匠, zoeng3:
// 醬); a line with no safe text has no device-voice button. Where a person's recording of the word in that reading is
// bundled and Alex has heard it (docs/data/audio.json, src/audio.py: Lingua Libre, CC0), the Cantonese button plays it
// instead, fetched only at the tap, and says whose voice it is. One copy for the page: js/charcard.js uses it too
// (window.XQ_HEAR).
window.XQ_HEAR = (() => {
  const S = window.speechSynthesis, T = window.XQ_T || {}, t = s => T[s] || s;
  const ROOT = (document.documentElement && document.documentElement.dataset.root) || "";
  const red = w => w.replace(/俥/g, "車").replace(/傌/g, "馬");  // read as, and recorded as, black's characters
  let clips = {}, sayAs = {};
  const get = f => fetch(ROOT + f).then(r => r.ok ? r.json() : null).catch(() => null);
  const ready = typeof fetch === "function" ? Promise.all([get("data/audio.json"), get("data/say.json")])
    .then(([a, s]) => { clips = (a && a.yue) || {}; sayAs = s || {}; }) : Promise.resolve();
  // what the device's voice is given for a line (src/sayas.py), or nothing where no text says it safely
  const textOf = (k, said, reading) => (sayAs[k] || {})[said + "|" + reading] || "";
  // a recording of this word in this reading, cleared to play (src/audio.py's usable())
  const clipOf = (k, said, reading) => { const c = k === "yue" && clips[red(said)]; return c && c.use && c.jyutping === reading ? c : null; };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const TAGS = { cmn: ["zh-cn", "cmn", "zh-hans", "zh-sg", "zh-tw", "zh-hant-tw"], yue: ["zh-hk", "yue", "zh-yue", "zh-hant-hk"] };
  const NOVELTY = /^(Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley)\b/;  // macOS's character voices, after the plain ones
  const score = v => (/enhanced|premium/i.test(v.name) ? 4 : 0) - (NOVELTY.test(v.name) ? 4 : 0) + (v.localService ? 1 : 0) + (v.default ? 1 : 0);
  const norm = l => String(l || "").replace(/_/g, "-").toLowerCase();
  // the device's voices; none listed yet (iOS can answer an empty list until it has spoken once) counts as unknown, not
  // as none: then the language is spoken by its tag alone
  const voices = () => { try { return (S && S.getVoices()) || []; } catch (e) { return []; } };
  const voice = k => {
    for (const tag of TAGS[k]) {
      const hits = voices().filter(v => { const l = norm(v.lang); return l === tag || l.startsWith(tag + "-"); });
      if (hits.length) return hits.sort((a, b) => score(b) - score(a))[0];
    }
    return null;
  };
  const LANG_OF = { cmn: "zh-CN", yue: "zh-HK" };
  // On a Mac the device's voice is never used, in any browser: only the recordings play. Firefox's engine there (Firefox,
  // Zen) spoke each line through a macOS speech synthesizer that ended every word in a loud, sharp pop (Alex's Mac,
  // 2026-12-03: every voice, speed and volume popped, a recording didn't), and the pops may have damaged his MacBook's
  // speakers (2026-12-04). Safari and Chrome on a Mac speak through the same system and were never proven safe, so
  // none speaks there (Alex: "Off on all Macs") until recordings replace the voice. An iPad says Macintosh too, but
  // has touch: it keeps its voice, as an iPhone does. Known by the browser's name, and by Firefox's voices' address
  // (urn:moz-tts:osx:) as well
  const NAV = window.navigator || {}, UA = NAV.userAgent || "";
  const POPS = /\bMacintosh\b/.test(UA) && !(NAV.maxTouchPoints > 1);
  const pops = () => POPS || voices().some(v => /^urn:moz-tts:osx:/.test(v.voiceURI || ""));
  const can = k => !!S && typeof SpeechSynthesisUtterance === "function" && !pops() && (!voices().length || !!voice(k));
  // the button sounding is lit from the start to the end (or an error, a stop, another tap), then back at rest; a
  // voice that never says it has ended lets go after a while
  let lit = null, litT = 0;
  const light = (b, on) => {
    clearTimeout(litT);
    if (lit && lit !== b) lit.classList.remove("on");
    b.classList.toggle("on", on);
    lit = on ? b : null;
    if (on) litT = setTimeout(() => light(b, false), 8000);
  };
  let audio = null, utter = null;
  const stop = () => {
    if (audio) { try { audio.pause(); } catch (e) { /* none */ } audio = null; }
    try { if (S && (S.speaking || S.pending)) S.cancel(); } catch (e) { /* none */ }
    utter = null;
    if (lit) light(lit, false);
  };
  // spoken at once, inside the tap that asked (iOS speaks only there): nothing is awaited between the tap and speak()
  const say = (text, k, b) => {
    if (!text || !can(k)) return false;
    stop();
    const u = utter = new SpeechSynthesisUtterance(text);  // held, so nothing collects it mid-word
    const v = voice(k);
    if (v) u.voice = v;
    u.lang = v ? v.lang : LANG_OF[k]; u.rate = 0.8;
    if (b) { light(b, true); u.onend = u.onerror = () => { if (utter === u) { utter = null; if (lit === b) light(b, false); } }; }
    S.speak(u);
    return true;
  };
  const ICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 7.6h2.8l4.2-3.6v12l-4.2-3.6H3.5z"/>' +
    '<path class="hear-w" d="M13.4 7.3a3.7 3.7 0 0 1 0 5.4M15.7 5a7 7 0 0 1 0 10"/></svg>';
  // a recording: one <audio> with the Ogg (Opus) and the MP3 as its sources, so the browser picks the one it plays and
  // play() is called once, inside the tap (iOS plays only there); the device's voice if neither will play
  const play = b => {
    stop();
    const a = audio = document.createElement("audio");
    for (const [f, type] of [[b.dataset.ogg, 'audio/ogg; codecs="opus"'], [b.dataset.mp3, "audio/mpeg"]]) {
      const src = document.createElement("source");
      src.src = ROOT + f; src.type = type;
      a.appendChild(src);
    }
    const off = () => { if (audio === a) { audio = null; if (lit === b) light(b, false); } };
    a.addEventListener("ended", off); a.addEventListener("pause", off);
    light(b, true);
    const p = a.play();
    if (p && p.catch) p.catch(() => { if (audio === a) { audio = null; light(b, false); say(b.dataset.say, b.dataset.hear, b); } });
  };
  // its name says what it speaks, and whose voice: a person's recording, or the device's synthetic one; a recording
  // also says so in a quiet word beside it (never by a fill, which read as a button stuck down: Alex, 2026-12-02)
  const LABEL = { cmn: "Hear {w} in Mandarin (synthetic voice)", yue: "Hear {w} in Cantonese (synthetic voice)",
    rec: "Hear {w} in Cantonese, recorded by {by}" };
  /** One cell, as markup, for the end of a reading's line (Pleco's way: each reading its own speaker): k "cmn" or
   * "yue", said the word in the script its voice is given, named what its label calls it (the character, never the
   * homophone spoken for it), reading the line's own. A recording plays only in the reading the line shows; with
   * neither a recording nor a safe text the cell is empty (no button rather than a wrong sound); the button is hidden
   * where the device lists voices but none for the language, until one comes. */
  const button = (k, said, named, reading) => { const c = clipOf(k, said, reading), w = named || said, text = textOf(k, said, reading);
    if (!c && !text) return '<span class="hear-cell"></span>';
    const label = c ? t(LABEL.rec).replace("{w}", w).replace("{by}", c.by) : t(LABEL[k]).replace("{w}", w);
    return `<span class="hear-cell">${c ? `<span class="hear-rec" aria-hidden="true">${esc(t("recorded"))}</span>` : ""}` +
      `<button type="button" class="hear-b${c ? " rec" : ""}" data-hear="${k}" data-say="${esc(text)}"` +
      (c ? ` data-ogg="${esc(c.ogg)}" data-mp3="${esc(c.mp3)}"` : "") +
      ` aria-label="${esc(label)}" title="${esc(label)}"${c || can(k) ? "" : " hidden"}>${ICON}</button></span>`; };
  // each button speaks at its own tap, inside the tap (no await, no .then, between the tap and speak() or play())
  const tap = b => { if (b.dataset.mp3) play(b); else say(b.dataset.say, b.dataset.hear, b); };
  const wire = root => root.querySelectorAll(".hear-b:not([data-wired])").forEach(b => {
    b.dataset.wired = "1";
    b.addEventListener("click", () => tap(b));
  });
  // voices that come late show their buttons; nothing else changes (a card never redraws, or closes, for them)
  const recheck = () => document.querySelectorAll(".hear-b").forEach(b => { b.hidden = !(b.dataset.mp3 || can(b.dataset.hear)); });
  if (S && typeof S.addEventListener === "function") S.addEventListener("voiceschanged", recheck);
  else if (S) S.onvoiceschanged = recheck;
  addEventListener("pagehide", stop);
  return { button, wire, stop, say, voice, can, recheck, ready, tap };
})();

// The lines (Alex, 2026-12-03: "Labeled lines, as the cards"): wherever the site shows how Mandarin and Cantonese say a
// thing, each language has a line of its own, as Pleco sets an entry: its name, its word in the page's script
// (Traditional, Simplified on the Simplified pages; none where a card's headword stands above the lines), its reading
// (tone marks and digits, never tone colors) and, on a card, its Hear it button. The two lines hold even where both
// languages use the same word (將軍 and 將軍). One markup and one stylesheet (site.css, .tc-readings) for the term and
// character cards, Learn's table talk and a head that pairs two words (Table talk's, Play's: written by hand to the same
// markup, which tests/talk.test.mjs holds them to). The Cantonese pages put Cantonese's line first (html[data-readings];
// src/i18n.py moves a head's lines the same way).
window.XQ_LINES = (() => {
  const T = window.XQ_T || {}, t = s => T[s] || s;
  const HANS = window.XQ_LANG === "zh-Hans";
  const JP_FIRST = /^jyutping/.test((document.documentElement && document.documentElement.dataset.readings) || "");
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  /** One language's line: k "cmn" or "yue"; its reading; its word as the page shows it (none on a card whose headword
   * stands above), the glossary entry the word opens (term), and what its Hear it button says ([said, named]: the
   * voice is given the data's own form, Mandarin simplified and Cantonese traditional, named for what is shown) */
  const line = (k, reading, { word = "", term = "", hear = null } = {}) => !reading ? "" :
    `<div class="tc-reading ${k}"><span class="tc-label">${esc(t(k === "cmn" ? "Mandarin" : "Cantonese"))}</span>` +
    (word ? `<b class="tc-word${term ? " term" : ""}"${term ? ` data-term="${esc(term)}"` : ""} lang="${HANS ? "zh-Hans" : "zh-Hant"}">${esc(word)}</b>` : "") +
    `<span class="tc-rd">${esc(reading)}</span>${hear && window.XQ_HEAR ? window.XQ_HEAR.button(k, hear[0], hear[1], reading) : ""}</div>`;
  /** The lines together, Cantonese's first on the Cantonese pages; lines that carry their own words are .tc-words */
  const lines = (ls, cls = "") => `<div class="tc-readings${cls ? " " + cls : ""}">${(JP_FIRST ? ls.reverse() : ls).join("")}</div>`;
  /** A phrase of the table talk (data/set.json talk): each language its own word, in the page's script */
  const words = x => HANS ? [x.mandarin[0], x.cantonese_hans || x.cantonese[0]] : [x.mandarin_hant || x.mandarin[0], x.cantonese[0]];
  const talk = (x, { term = "", hear = false, cls = "" } = {}) => {
    const [md, cn] = words(x);
    return lines([line("cmn", x.mandarin[1], { word: md, term, hear: hear && [x.mandarin[0], md] }),
      line("yue", x.cantonese[1], { word: cn, term, hear: hear && [x.cantonese[0], cn] })], "tc-words" + (cls ? " " + cls : ""));
  };
  return { line, lines, talk, words, JP_FIRST };
})();

(() => {
  const ROOT = document.documentElement.dataset.root || "";  // "../" on the Chinese pages
  const LANG = window.XQ_LANG || "en";
  const T = window.XQ_T || {};
  const t = s => T[s] || s;
  const tr = t;
  // a data field in the page's language; the English word itself stays English, so each card is bilingual
  const zh = (o, f) => (LANG === "zh-Hans" && o[f + "_zh_hans"]) || (LANG === "yue-Hant" && o[f + "_yue"]) ||
    ((LANG === "zh-Hant" || LANG === "yue-Hant") && o[f + "_zh"]) || o[f];
  // the site's one close mark, as the play page's panels draw it
  const XICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg>';
  const HEAR = window.XQ_HEAR;
  const card = document.createElement("div");
  card.className = "termcard";
  card.id = "termcard";
  card.setAttribute("role", "tooltip");
  card.hidden = true;
  document.body.appendChild(card);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // a word as Pleco, the dictionary app, sets an entry: the characters large, in the page's script, and the
  // other script beside them in its dash notation where it differs (楚河漢界 [--汉-]); then a line for each language,
  // its name, its reading (tone marks and digits, never tone colors) and its own Hear it button (window.XQ_HEAR, above:
  // Mandarin is given the simplified form, Cantonese the traditional)
  const HANS = LANG === "zh-Hans", ZH = HANS ? "zh-Hans" : "zh-Hant";
  const big = (trad, simp) => HANS && simp ? simp : trad;
  const dash = (shown, other) => !other || other === shown ? "" : `<span class="tc-dash" lang="${HANS ? "zh-Hant" : "zh-Hans"}" ` +
    `title="${esc(t(HANS ? "traditional" : "simplified"))}">[${esc([...other].map((c, i) => c === [...shown][i] ? "-" : c).join(""))}]</span>`;
  const word = (trad, simp) => `<div class="tc-big"><b lang="${ZH}">${esc(big(trad, simp))}</b>${dash(big(trad, simp), HANS ? trad : simp)}</div>`;
  // (the lines are window.XQ_LINES's, above, as everywhere the site sets the two languages; Cantonese's first on the
  // Cantonese pages)
  const L = window.XQ_LINES;
  const lines = (trad, simp, py, jp) => L.lines([L.line("cmn", py, { hear: [simp || trad, big(trad, simp)] }), L.line("yue", jp, { hear: [trad, big(trad, simp)] })]);
  const join = r => Array.isArray(r) ? r.join(" ") : r;
  const entry = html => `<div class="tc-entry">${html}</div>`;  // the word and its lines: side by side on a phone on its side
  let data = null;
  const loaded = fetch(ROOT + "data/set.json").then(r => r.json()).then(d => { data = d; }).catch(() => {});

  function content(id) {
    if (data && id.startsWith("fn:")) {  // a footnote in the guide: the sources behind one part of an entry
      const [pid, side, key] = id.slice(3).split("/");
      const p = data.pieces.find(x => x.id === pid), list = p && p[side].refs && p[side].refs[key];
      if (!list) return null;
      const KEY = { readings: "Readings", top: "Top", lineage: "Lineage", story: "Story", saying: "Saying" };
      // one line per character (or saying, or traced form): what it is, then its sources
      const rows = new Map();
      for (const s of list) {
        const head = s.what + (s.script ? " " + t(s.script) : "") + (s.note ? " " + s.note : "");
        rows.set(head, (rows.get(head) || []).concat(s));
      }
      // and each source's entry on the Sources page (src/refs.py gives every record its entry's id, and every footnote's
      // sources their entries), in the page's own language beside it
      const bib = [...new Map(list.filter(s => s.bib).map(s => [s.bib, s])).values()];
      return { en: t(KEY[key]), kind: t("Sources"), def: "", body: `<ul class="tc-src">` + [...rows].map(([head, ss]) =>
        `<li><span class="w" lang="zh-Hant">${esc(head)}</span> ` + ss.map(s =>
          `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(t(s.name))}</a>`).join(" · ") + "</li>").join("") + "</ul>" +
        (bib.length ? `<p class="tc-bib">${esc(t("In Sources:"))} ` + bib.map(s => `<a href="sources.html#${esc(s.bib)}">${esc(t(s.name))}</a>`).join(" · ") + "</p>" : "") };
    }
    const g = data && data.glossary.find(x => x.id === id);
    if (!g) return null;
    if (g.piece) {
      const p = data.pieces.find(x => x.id === g.piece);
      // each side its character, and its two readings
      const side = (label, d) => `<div class="tc-piece"><div class="tc-side"><span class="tc-label">${esc(t(label))}</span>${word(d.trad, d.simp)}</div>` +
        lines(d.trad, d.simp, d.pinyin, d.jyutping) + `</div>`;
      return { en: p.en, kind: t("piece"), body: `<div class="tc-pieces">${side("Red", p.red)}${side("Black", p.black)}</div>`, def: zh(p, "rule") };
    }
    if (g.talk) {
      // each language its own word, in the page's script: Mandarin's 吃, Cantonese's 食
      const x = data.talk.find(x => x.en === g.talk);
      return { en: x.en, kind: "", def: zh(g, "def"), body: L.talk(x, { hear: true }) };
    }
    if (g.mark) {
      const m = data.site_marks.find(x => x.text === g.mark);
      return { en: "", kind: "", body: entry(word(m.text, m.hans) + lines(m.text, m.hans, join(m.pinyin), join(m.jyutping))), def: zh(g, "def") };
    }
    if (g.saying) {
      const [pid, side] = g.saying.split("/");
      const sy = data.pieces.find(x => x.id === pid)[side].saying;
      return { en: "", kind: "", body: entry(word(sy.hant, sy.hans) + lines(sy.hant, sy.hans, sy.pinyin, sy.jyutping)), def: zh(sy, "meaning") };
    }
    if (g.river) {
      const [a, b] = [data.river.a, data.river.b];
      // its two banks as one word, 楚河漢界 [--汉-]
      return { en: "the river", kind: "", def: zh(g, "def"), body: entry(word(a[0] + b[0], a[0] + b[1]) + lines(a[0] + b[0], a[0] + b[1], a[1] + " " + b[2], a[2] + " " + b[3])) };
    }
    return { en: g.en, kind: "", body: entry(word(g.trad, g.simp) + lines(g.trad, g.simp, join(g.pinyin), join(g.jyutping))), def: zh(g, "def") };
  }

  let current = null, showT = 0, hideT = 0;
  // the visible part of the page: on a phone the visual viewport, less a strip at the bottom where Safari's floating
  // toolbar sits over the page
  const COARSE = matchMedia("(pointer: coarse)");
  function place(term) {
    const r = term.getBoundingClientRect(), cw = card.offsetWidth, ch = card.offsetHeight;
    const vv = window.visualViewport, vw = vv ? vv.width : innerWidth, vh = (vv ? vv.height : innerHeight) - (COARSE.matches ? 72 : 0);
    let left = Math.min(Math.max(8, r.left + r.width / 2 - cw / 2), vw - cw - 8);
    let top = r.bottom + 10;
    // below its word, or above it clear of the bar; where neither has the room (a short phone, the word mid-screen), the
    // card stays whole on the screen and lies over its word, as the character card does
    if (top + ch > vh - 8) top = r.top - ch - 10 > 60 ? r.top - ch - 10 : Math.max(60, Math.min(top, vh - ch - 8));
    card.style.left = `${left}px`;
    card.style.top = `${top}px`;
  }
  async function show(term) {
    clearTimeout(hideT);
    await loaded;
    if (HEAR) await HEAR.ready;
    const c = content(term.dataset.term);
    if (!c) return;
    if (current && current !== term) current.setAttribute("aria-expanded", "false");
    current = term;
    term.setAttribute("aria-expanded", "true");
    // every card closes the same way as the site's other panels: its ×, Escape or a tap elsewhere, focus back on its word
    card.innerHTML = `<button type="button" class="xclose" aria-label="${esc(tr("Close"))}">${XICON}</button>` +
      (c.en ? `<div class="tc-head"><b>${esc(c.en)}</b>${c.kind ? `<span>${esc(c.kind)}</span>` : ""}</div>` : "") +
      c.body + (c.def ? `<p class="tc-def">${esc(c.def)}</p>` : "");
    if (HEAR) HEAR.wire(card);
    card.hidden = false;
    place(term);
  }
  function hide() {
    if (HEAR) HEAR.stop();
    if (current) current.setAttribute("aria-expanded", "false");
    current = null;
    card.hidden = true;
  }
  // a word is wired up whenever it appears: the guide builds its board and piece entries from data after loading
  function wire(t) {
    if (t.dataset.wired) return;
    t.dataset.wired = "1";
    t.tabIndex = 0;
    t.setAttribute("role", "button");
    t.setAttribute("aria-expanded", "false");
    t.setAttribute("aria-describedby", "termcard");
    t.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") { clearTimeout(hideT); showT = setTimeout(() => show(t), 110); } });
    // leaving the word starts a short close, which the card cancels if the pointer reaches it, so its links can be
    // clicked; it closes once the pointer has left both
    t.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") { clearTimeout(showT); hideT = setTimeout(hide, 260); } });
    // focus opens the card only from the keyboard: a tap focuses the word too, and opening on that focus let the
    // tap's own click close the card again, so a phone needed two taps
    t.addEventListener("focus", () => { if (!refocus && t.matches(":focus-visible")) show(t); });
    // focus that leaves for another element outside the card (the keyboard's Tab) closes it; focus that goes nowhere
    // never does: iOS takes focus from the word to nothing a beat after a button in the card is tapped (a Hear tap
    // closed the card and cut its word off: Alex, 2026-12-02), and a tap elsewhere is pointerdown's to handle
    t.addEventListener("blur", e => { const to = e.relatedTarget; if (to && to !== t && !card.contains(to)) hideT = setTimeout(hide, 120); });
    t.addEventListener("click", e => { e.preventDefault(); clearTimeout(showT); current === t && !card.hidden ? hide() : show(t); });
    t.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); current === t ? hide() : show(t); }
      // Tab from a word whose card has links (the footnotes) or Hear it goes into the card
      const first = current === t && !card.hidden && card.querySelector("a[href], .hear-b:not([hidden])");
      if (e.key === "Tab" && !e.shiftKey && first) { e.preventDefault(); first.focus(); }
    });
  }
  const wireAll = root => root.querySelectorAll && root.querySelectorAll(".term[data-term]").forEach(wire);
  wireAll(document);
  new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => {
    if (n.nodeType !== 1) return;
    if (n.matches(".term[data-term]")) wire(n);
    wireAll(n);
  }))).observe(document.body, { childList: true, subtree: true });
  let refocus = false;  // Escape hands focus back to the word without reopening its card
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && current) { const t = current; hide(); refocus = true; t.focus({ preventScroll: true }); refocus = false; }
  });
  card.addEventListener("click", e => {
    if (e.target.closest('a[href^="#"]')) hide();  // to a place on this page
    if (e.target.closest(".xclose") && current) { const t = current; hide(); refocus = true; t.focus({ preventScroll: true }); refocus = false; }
  });
  card.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") clearTimeout(hideT); });
  // the pointer leaving the card closes it, unless the keyboard is working inside it (a clicked link doesn't count)
  card.addEventListener("pointerleave", e => {
    const a = document.activeElement;
    if (e.pointerType === "mouse" && !(card.contains(a) && a.matches(":focus-visible"))) hideT = setTimeout(hide, 260);
  });
  card.addEventListener("focusout", e => { const to = e.relatedTarget; if (to && !card.contains(to) && to !== current) hideT = setTimeout(hide, 120); });
  // a press inside the card is the card's: whatever close was on its way (a mouse leaving) is called off
  card.addEventListener("pointerdown", () => clearTimeout(hideT));
  document.addEventListener("pointerdown", e => { if (current && !e.target.closest(".term") && !e.target.closest("#termcard")) hide(); });
  addEventListener("scroll", () => { if (current) place(current); }, { passive: true });
  addEventListener("resize", () => { if (current) place(current); });
  if (window.visualViewport) visualViewport.addEventListener("resize", () => { if (current) place(current); });
})();
// The set's renders in the reader's studio design (js/renders.js): on a page that marks a picture or a loop
// data-render="<shot>", for a reader with a design of their own (the test the look script in each page's head makes),
// and for every reader once RENDERS_FOR_ALL is true. A marked loop gives up its video at once, before it can download
// or play, for the still of its key frame; if the renders can't run, the video gets it back.
(() => {
  const RENDERS_FOR_ALL = false;
  if (!document.querySelector("[data-render]")) return;
  const own = () => {
    try {
      const s = localStorage, d = s.getItem("xq-studio"), l = d && JSON.parse(s.getItem("xq-look") || "null");
      return !!(l && (l.v === 3 || l.v === 2) && l.custom && !s.getItem("xq-original") &&  // (the one before too: design.js carried())
        l.key === d.replace(/^#/, "").split("&").filter(p => p.indexOf("view=")).join("&"));
    } catch (e) { return false; }
  };
  const want = () => RENDERS_FOR_ALL || own();
  const videos = () => document.querySelectorAll("video[data-render]");
  const srcs = v => [v, ...v.querySelectorAll("source")];
  const hold = v => {
    let held = false;
    for (const el of srcs(v)) if (el.hasAttribute("src")) { el.dataset.src = el.getAttribute("src"); el.removeAttribute("src"); held = true; }
    if (held) v.load();
  };
  const release = v => {
    let back = false;
    for (const el of srcs(v)) if (el.dataset.src) { el.setAttribute("src", el.dataset.src); delete el.dataset.src; back = true; }
    if (back) v.load();
  };
  // three.js for the loops played live (js/renders.js's LIVE), by the import map index.html has: given to a page
  // without one before its first module loads, which is the only time a browser takes one
  const LIVE = ["anatomy-side"];
  const THREE_MAP = { imports: { three: "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js",
    "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/" } };
  let started = false;
  const go = () => {
    if (started) return;
    started = true;
    videos().forEach(hold);
    if (!document.querySelector('script[type="importmap"]') && LIVE.some(l => document.querySelector(`video[data-render="${l}"]`))) {
      const map = document.createElement("script");
      map.type = "importmap";
      map.textContent = JSON.stringify(THREE_MAP);
      document.head.append(map);
    }
    import("./renders.js?v=4f2cec5f9b").then(m => m.start({ forAll: RENDERS_FOR_ALL })).catch(() => videos().forEach(release));
  };
  if (want()) go();
  else {  // a design saved or shown later: on this page (design.js) or in another tab (the studio's)
    const later = () => { if (want()) go(); };
    addEventListener("xqdesign:change", later);
    addEventListener("storage", e => { if (!e.key || e.key.startsWith("xq-")) later(); });
  }
})();
