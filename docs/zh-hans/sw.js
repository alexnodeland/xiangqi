// Written by src/offline.py from src/sw.js and this language's Play: edit those, then run `just i18n`.
// Play offline (Alex, 2026-12-04: "And yeah, offline play would be nice"): the site's service worker. There is one for
// each language, beside its play.html (docs/sw.js for English, at the site's root; docs/zh-hant/sw.js, …), so its scope
// is the language's directory, which is the scope of Play's app from the Home Screen (its manifest's "./"). src/offline.py
// writes each from this file and that language's list of Play's files (SITE, below), and `just i18n-check` holds them;
// js/offline.js registers it once Play has loaded. It does this, and nothing more: every other request (the site's other
// pages' files, a video's ranges, Build's downloads) goes to the network untouched, as before there was a worker, and no
// response is ever given other headers (the pages aren't cross-origin isolated, and this doesn't change that).
// - install: Play's files in this language into one cache named for the build (the page and the offline page, the
//   stamped CSS and JS, the engine, the data, the fonts of its sheet, the icons, the manifest, the Hear clips); a file the
//   build before kept, the same to its hash, is copied over, the rest fetched (an unstamped one past the HTTP cache, so
//   never the build before's) and held to its hash. One file that fails fails the install, and the build before stays.
// - activate (once no open Play page is of the build before: js/offline.js): this language's other builds' caches
//   deleted (never another language's, the stand-ins' or the renders'), navigation preload on, the pages claimed.
// - a page: the network first, so a page online is always the newest (Play's own past the HTTP cache, and its copy
//   after WAIT ms on a weak line), then the copy kept, then the offline page. A copy is never replaced by the
//   network's: the page kept and its files are one build.
// - a stamped file (?v=, the engine's versioned directory): the copy first. An unstamped one of the list (set.json, the
//   icons, a Hear clip): the network first, the copy when there is none (a clip's range cut from it).
// - the 3D board (three.js's pinned release and its decoder from jsDelivr, the models, the tops' forms), too heavy to
//   fetch for every reader: kept the first time it is seen, then the copy first.
"use strict";

const SITE = {"build": "8cdd48b578", "name": "zh-hans", "pages": ["play.html", "offline.html"], "offline": "offline.html", "cdn": ["https://cdn.jsdelivr.net/npm/three@0.170.0/"], "others": [],
 "files": [
  ["../audio/yue/5148.mp3", "ae4b0418e6", 0],
  ["../audio/yue/5148.ogg", "8a2b147f74", 0],
  ["../audio/yue/5403.mp3", "8a477ffc64", 0],
  ["../audio/yue/5403.ogg", "d256780cdc", 0],
  ["../audio/yue/56f0.mp3", "387419f16c", 0],
  ["../audio/yue/56f0.ogg", "6e8a8a0501", 0],
  ["../audio/yue/5c07-8ecd.mp3", "616163b811", 0],
  ["../audio/yue/5c07-8ecd.ogg", "06614663dc", 0],
  ["../audio/yue/5e25.mp3", "754035dcd5", 0],
  ["../audio/yue/5e25.ogg", "704f284ed8", 0],
  ["../audio/yue/6210-8a9e.mp3", "14d93cbc8e", 0],
  ["../audio/yue/6210-8a9e.ogg", "c3865b6dd3", 0],
  ["../audio/yue/62fc-97f3.mp3", "42580f6c90", 0],
  ["../audio/yue/62fc-97f3.ogg", "5e10dac293", 0],
  ["../audio/yue/666e-901a-8a71.mp3", "8a08dd3409", 0],
  ["../audio/yue/666e-901a-8a71.ogg", "a3f6a8b0f1", 0],
  ["../audio/yue/7c21-9ad4-5b57.mp3", "bcda98eee9", 0],
  ["../audio/yue/7c21-9ad4-5b57.ogg", "2b13a6a3d7", 0],
  ["../audio/yue/7e41-9ad4-5b57.mp3", "6326d2d9bc", 0],
  ["../audio/yue/7e41-9ad4-5b57.ogg", "e64bd4d641", 0],
  ["../audio/yue/8c61-68cb.mp3", "8e5b137c88", 0],
  ["../audio/yue/8c61-68cb.ogg", "0853b65dee", 0],
  ["../audio/yue/99ac.mp3", "472ef8ae31", 0],
  ["../audio/yue/99ac.ogg", "5edc601fd1", 0],
  ["../css/guide.css?v=c27cef55da", "c27cef55da", 1],
  ["../css/materials.css?v=9aa31fc724", "9aa31fc724", 1],
  ["../css/play.css?v=367d5a27a9", "367d5a27a9", 1],
  ["../css/site.css?v=08c9f027ec", "08c9f027ec", 1],
  ["../data/audio.json", "b4006b065e", 0],
  ["../data/bambu-pla.json", "fb49ce0f55", 0],
  ["../data/board-face-hans.svg?v=c926d6d1b9", "c926d6d1b9", 1],
  ["../data/board-face-hant.svg?v=28383f0afd", "28383f0afd", 1],
  ["../data/board-face-yue.svg?v=7f8f55b6c1", "7f8f55b6c1", 1],
  ["../data/board-face.svg?v=e461c780f8", "e461c780f8", 1],
  ["../data/forms.svg?v=9bb28f69c1", "9bb28f69c1", 1],
  ["../data/move-guide.json", "6ab4b4a6ce", 0],
  ["../data/say.json", "ba7e04757e", 0],
  ["../data/set.json", "706a38d0f7", 0],
  ["../data/studio.json", "eaf5b9342f", 0],
  ["../data/tops-bronze.svg?v=75c82f5d65", "75c82f5d65", 1],
  ["../data/tops-modern.svg?v=f2936128b5", "f2936128b5", 1],
  ["../data/tops-seal.svg?v=80b6e32ab3", "80b6e32ab3", 1],
  ["../data/tops.svg?v=7f047e4c0d", "7f047e4c0d", 1],
  ["../fonts/first/play-sc-zh-hans-400.woff2?v=189695f1b7", "189695f1b7", 1],
  ["../fonts/first/play-sc-zh-hans-700.woff2?v=fe16eacd2f", "fe16eacd2f", 1],
  ["../fonts/kai-latin-400.woff2?v=ea40620209", "ea40620209", 1],
  ["../fonts/kai-latin-700.woff2?v=ccf423655a", "ccf423655a", 1],
  ["../fonts/kai-zh-hans-400.woff2?v=015986d85d", "015986d85d", 1],
  ["../fonts/kai-zh-hans-700.woff2?v=3d37018210", "3d37018210", 1],
  ["../fonts/kai-zh-hans-named-400.woff2?v=8343b49beb", "8343b49beb", 1],
  ["../fonts/kai-zh-hans-named-700.woff2?v=e329538d31", "e329538d31", 1],
  ["../fonts/sans-latin-400.woff2?v=e40493c5e0", "e40493c5e0", 1],
  ["../fonts/sans-latin-400i.woff2?v=09010d9a72", "09010d9a72", 1],
  ["../fonts/sans-latin-700.woff2?v=856a543dfe", "856a543dfe", 1],
  ["../fonts/sc-latin-400.woff2?v=2697009660", "2697009660", 1],
  ["../fonts/sc-latin-700.woff2?v=f3f80c7cd8", "f3f80c7cd8", 1],
  ["../fonts/sc-zh-hans-400.woff2?v=ea5334acbf", "ea5334acbf", 1],
  ["../fonts/sc-zh-hans-700.woff2?v=822475b31a", "822475b31a", 1],
  ["../fonts/zh-hans.css?v=3bb64f1ffe", "3bb64f1ffe", 1],
  ["../img/apple-touch-icon.png", "734f28816e", 0],
  ["../img/icon-192.png", "e561c6bb62", 0],
  ["../img/icon-48.png", "5963751e09", 0],
  ["../img/icon-512.png", "d1155c74f2", 0],
  ["../img/icon-maskable-512.png", "e4b5047f40", 0],
  ["../img/icon.svg", "511132be4f", 0],
  ["../js/advise.js?v=a4a5029a29", "a4a5029a29", 1],
  ["../js/advisor.js?v=5eb6b8b78f", "5eb6b8b78f", 1],
  ["../js/bar.js?v=a1aaaca070", "a1aaaca070", 1],
  ["../js/board-ui.js?v=dc593606dd", "dc593606dd", 1],
  ["../js/board3d.js?v=e29388ab3f", "e29388ab3f", 1],
  ["../js/charcard.js?v=a624d1cbe1", "a624d1cbe1", 1],
  ["../js/design.js?v=d923e2393d", "d923e2393d", 1],
  ["../js/facescript.js?v=94f46a9a20", "94f46a9a20", 1],
  ["../js/moves.js?v=6cd081f23e", "6cd081f23e", 1],
  ["../js/mydesigns.js?v=d700705c9d", "d700705c9d", 1],
  ["../js/offline.js?v=5dc338d4ce", "5dc338d4ce", 1],
  ["../js/piece.js?v=f2aee2e8bf", "f2aee2e8bf", 1],
  ["../js/play-state.js?v=8be5e99e9e", "8be5e99e9e", 1],
  ["../js/play-worker.js?v=5580ce44dd", "5580ce44dd", 1],
  ["../js/play.js?v=5bd772e431", "5bd772e431", 1],
  ["../js/play3d.js?v=7d979551aa", "7d979551aa", 1],
  ["../js/review.js?v=2abdf63a7b", "2abdf63a7b", 1],
  ["../js/saved.js?v=98dd680ec6", "98dd680ec6", 1],
  ["../js/script3d.js?v=30ea38ce62", "30ea38ce62", 1],
  ["../js/terms.js?v=b8ce8a8b34", "b8ce8a8b34", 1],
  ["../js/tops.js?v=3d71b2372b", "3d71b2372b", 1],
  ["../js/tops3d.js?v=42284e8cda", "42284e8cda", 1],
  ["../js/try-moves.js?v=f9dfb24375", "f9dfb24375", 1],
  ["../vendor/xqwlight-6221733/book.js", "877e8c7d5a", 1],
  ["../vendor/xqwlight-6221733/position.js", "4075706c7a", 1],
  ["../vendor/xqwlight-6221733/search.js", "86f24a539f", 1],
  ["offline.html", "a7309e31bb", 0],
  ["play.html", "efb25c43d9", 0],
  ["play.webmanifest", "337d36dd8a", 0]],
 "runtime": [
  ["../models/board.glb", "be90262217"],
  ["../models/red-general.glb", "8b6ad154b9"],
  ["../models/red-advisor.glb", "eaef64bf19"],
  ["../models/red-elephant.glb", "80edf1458f"],
  ["../models/red-horse.glb", "0f2eedb2d6"],
  ["../models/red-chariot.glb", "78fb225eff"],
  ["../models/red-canon.glb", "0b71cf3aeb"],
  ["../models/red-soldier.glb", "fba99216b7"],
  ["../models/black-general.glb", "14bacec62e"],
  ["../models/black-advisor.glb", "2de9e97361"],
  ["../models/black-elephant.glb", "a93550cd60"],
  ["../models/black-horse.glb", "a689d1e54a"],
  ["../models/black-chariot.glb", "1957ac3758"],
  ["../models/black-canon.glb", "6bfdc0a9e8"],
  ["../models/black-soldier.glb", "9601be6bcb"],
  ["../models/tops/bronze-5175.json?v=0cf4e90b4d", "0cf4e90b4d"],
  ["../models/tops/bronze-77f3.json?v=d556cb469f", "d556cb469f"],
  ["../models/tops/bronze-8c61.json?v=4223e512d9", "4223e512d9"],
  ["../models/tops/bronze-8eca.json?v=b4d4da1e41", "b4d4da1e41"],
  ["../models/tops/bronze-99ac.json?v=e5d347286e", "e5d347286e"],
  ["../models/tops/modern-4ed5.json?v=4dc8a712ba", "4dc8a712ba"],
  ["../models/tops/modern-4fe5.json?v=0d21db5e5e", "0d21db5e5e"],
  ["../models/tops/modern-508c.json?v=a0f2a12c3a", "a0f2a12c3a"],
  ["../models/tops/modern-5175.json?v=f2d5f6fa3b", "f2d5f6fa3b"],
  ["../models/tops/modern-5352.json?v=8f239a89cd", "8f239a89cd"],
  ["../models/tops/modern-58eb.json?v=b696d8f960", "b696d8f960"],
  ["../models/tops/modern-5c07.json?v=92b47d42aa", "92b47d42aa"],
  ["../models/tops/modern-5e25.json?v=b372a1abe2", "b372a1abe2"],
  ["../models/tops/modern-70ae.json?v=8ce360d2b8", "8ce360d2b8"],
  ["../models/tops/modern-76f8.json?v=268d133c8c", "268d133c8c"],
  ["../models/tops/modern-7832.json?v=1b31ff6343", "1b31ff6343"],
  ["../models/tops/modern-8c61.json?v=f8300fff27", "f8300fff27"],
  ["../models/tops/modern-8eca.json?v=7e8a6ec3fe", "7e8a6ec3fe"],
  ["../models/tops/modern-99ac.json?v=f97e3463a0", "f97e3463a0"],
  ["../models/tops/seal-5175.json?v=b00a89367a", "b00a89367a"],
  ["../models/tops/seal-5352.json?v=4f4890c9e1", "4f4890c9e1"],
  ["../models/tops/seal-58eb.json?v=949dedd39a", "949dedd39a"],
  ["../models/tops/seal-5e25.json?v=e427ae3232", "e427ae3232"],
  ["../models/tops/seal-70ae.json?v=e4f0b02f8d", "e4f0b02f8d"],
  ["../models/tops/seal-76f8.json?v=3417ed597b", "3417ed597b"],
  ["../models/tops/seal-77f3.json?v=26485c0604", "26485c0604"],
  ["../models/tops/seal-8c61.json?v=0e05d4f933", "0e05d4f933"],
  ["../models/tops/seal-8eca.json?v=7734e179d0", "7734e179d0"],
  ["../models/tops/seal-99ac.json?v=de2f1f1d2c", "de2f1f1d2c"],
  ["../models/script/hans-board.json?v=8bc56b8ded", "8bc56b8ded"],
  ["../models/script/hant-board.json?v=3bc8cef096", "3bc8cef096"],
  ["../models/script/yue-board.json?v=4840b36e82", "4840b36e82"]]};

const NAME = `xq-offline-${SITE.name}-${SITE.build}`;  // this build's cache
const MINE = `xq-offline-${SITE.name}-`;               // this language's builds' caches, and only theirs
const WAIT = 4000;
const at = u => new URL(u, self.location).href;
const FILES = new Map(SITE.files.map(([u, rev, stamped]) => [at(u), { rev, stamped: !!stamped }]));
const PAGES = new Set(SITE.pages.map(at));
const RUNTIME = new Map(SITE.runtime.map(([u, rev]) => [at(u), rev]));
const OTHERS = SITE.others.map(at);  // the other languages' directories, inside the English scope: theirs, not this one's
const seenFile = url => RUNTIME.has(url) || SITE.cdn.some(p => url.startsWith(p));

const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
/** A response's sha-256, as src/i18n.py digest() writes a file's: the first 10 hex digits. */
const sha = async res => hex(await crypto.subtle.digest("SHA-256", await res.arrayBuffer())).slice(0, 10);
// (this build's cache is never opened but by its install: a worker a newer build has replaced, still answering an old
// page, must not make it again, empty, once the newer one has deleted it)
const match = url => caches.match(url, { cacheName: NAME, ignoreVary: true });
const keeping = async () => ((await caches.has(NAME)) ? caches.open(NAME) : null);

async function install() {
  const cache = await caches.open(NAME);
  const before = await Promise.all((await caches.keys()).filter(k => k.startsWith(MINE) && k !== NAME).map(k => caches.open(k)));
  // a copy that is this file: kept by a build before (or by this install tried before), the same to its hash
  const same = async (url, rev) => {
    for (const c of [cache, ...before]) {
      const r = await c.match(url);
      if (r && (rev == null || await sha(r.clone()) === rev)) return r;
    }
    return null;
  };
  await Promise.all([...FILES].map(async ([url, { rev, stamped }]) => {
    let res = await same(url, rev);
    if (!res) {
      res = await fetch(url, { cache: stamped ? "default" : "reload" });
      if (!res.ok || res.redirected) throw new Error(`${url}: ${res.status}`);
      if (await sha(res.clone()) !== rev) throw new Error(`${url}: not this build's file`);
    }
    await cache.put(url, res);
  }));
  // the 3D board as the reader has seen it, where its files are still the same
  for (const c of before) {
    for (const req of await c.keys()) {
      if (!seenFile(req.url) || await cache.match(req.url)) continue;
      const res = await same(req.url, RUNTIME.has(req.url) ? RUNTIME.get(req.url) : null);
      if (res) await cache.put(req.url, res);
    }
  }
}

async function activate() {
  for (const k of await caches.keys()) if (k.startsWith(MINE) && k !== NAME) await caches.delete(k);
  if (self.registration.navigationPreload) await self.registration.navigationPreload.enable().catch(() => {});
  await self.clients.claim();
}

/** A page: the network's, Play's own copy if the network is down or slower than WAIT, else the offline page. Play's
 * own page is asked for past the HTTP cache (GitHub Pages' max-age=600), so a launch after a deploy is the deploy's;
 * another page as the browser asks for it (navigation preload), as fast as it was before there was a worker. */
async function page(e) {
  const u = new URL(e.request.url), mine = PAGES.has(u.origin + u.pathname), own = mine ? await match(u.origin + u.pathname) : null;
  const preload = Promise.resolve(e.preloadResponse);
  e.waitUntil(preload.then(() => {}, () => {}));
  const net = mine ? fetch(e.request, { cache: "no-cache" }) : preload.then(r => r || fetch(e.request));
  e.waitUntil(net.then(() => {}, () => {}));
  try {
    return await (own ? Promise.race([net, new Promise(ok => setTimeout(() => ok(own), WAIT))]) : net);
  } catch (err) {
    return own || (await match(at(SITE.offline))) || Response.error();
  }
}

/** The copy first; one not kept yet comes from the network, and is kept if it is the 3D board's (e: the fetch). */
async function first(req, url, e) {
  const hit = await match(url);
  if (hit) return hit;
  const res = await fetch(req);
  if (e && res.ok && (res.type === "basic" || res.type === "cors")) {
    const copy = res.clone();
    e.waitUntil(keeping().then(c => c && c.put(url, copy)).catch(() => {}));
  }
  return res;
}

/** The network first, the copy when the network fails (or answers with an error). */
async function fresh(req, url) {
  let res;
  try { res = await fetch(req); } catch (err) {
    const hit = await match(url);
    if (hit) return hit;
    throw err;
  }
  return res.ok ? res : (await match(url)) || res;
}

/** A media element's range of a file kept (a Hear clip): the network's, else cut from the copy. */
async function part(req, url) {
  try { return await fetch(req); } catch (err) {
    const hit = await match(url);
    if (!hit) throw err;
    return slice(hit, req.headers.get("range"));
  }
}

/** The bytes a Range header asks for, as a 206 (or a 416 for a range past the end). */
async function slice(res, range) {
  const buf = await res.arrayBuffer(), n = buf.byteLength;
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
  let a = 0, b = n - 1;
  if (m && m[1] !== "") { a = +m[1]; if (m[2] !== "") b = Math.min(+m[2], n - 1); } else if (m && m[2] !== "") a = Math.max(0, n - +m[2]);
  if (!m || (m[1] === "" && m[2] === "") || a > b || a >= n) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${n}` } });
  return new Response(buf.slice(a, b + 1), { status: 206, headers: {
    "Content-Type": res.headers.get("Content-Type") || "application/octet-stream", "Content-Range": `bytes ${a}-${b}/${n}`,
    "Content-Length": String(b - a + 1), "Accept-Ranges": "bytes" } });
}

self.addEventListener("install", e => e.waitUntil(install()));
self.addEventListener("activate", e => e.waitUntil(activate()));
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || (req.cache === "only-if-cached" && req.mode !== "same-origin")) return;
  const url = req.url.split("#")[0];
  if (req.mode === "navigate") { e.respondWith(page(e)); return; }
  if (req.headers.has("range")) { if (FILES.has(url)) e.respondWith(part(req, url)); return; }
  const f = FILES.get(url);
  if (f) e.respondWith(f.stamped ? first(req, url) : fresh(req, url));
  else if (seenFile(url)) e.respondWith(first(req, url, e));
});

/** Whether a page's stylesheets and scripts (js/offline.js identity()) are all this build's. */
const ours = me => Array.isArray(me) && me.length > 0 && me.every(u => FILES.has(u));

/** Which build a page is (null: it doesn't say, so it isn't a page with files of the list). */
const buildOf = client => new Promise(done => {
  const ch = new MessageChannel();
  const end = v => { clearTimeout(t); ch.port1.close(); done(v); }, t = setTimeout(() => end(null), 2000);
  ch.port1.onmessage = ev => end(ev.data);
  try { client.postMessage({ type: "build?" }, [ch.port2]); } catch (err) { end(null); }
});

/** A page of this build asks this worker, installed and waiting, to take over: it does once every other Play page open in
 * its scope is this build too (else the build before stays until they are closed or loaded again). */
async function takeOver(me, source, port) {
  const mine = ours(me);
  let took = false;
  if (mine) {
    const scope = self.registration.scope;
    const others = (await self.clients.matchAll({ type: "window", includeUncontrolled: true }))
      .filter(c => c.id !== (source && source.id) && c.url.startsWith(scope) && !OTHERS.some(o => c.url.startsWith(o)));
    const builds = await Promise.all(others.map(buildOf));
    if (builds.every(b => b === null || ours(b))) { await self.skipWaiting(); took = true; }
  }
  if (port) port.postMessage({ mine, took });
}

/** What a page loaded before this worker saw it: the 3D board's files, kept. */
async function keep(urls) {
  const cache = await keeping();
  if (!cache) return;
  for (const url of new Set(urls.map(u => String(u).split("#")[0]))) {
    if (!seenFile(url) || await cache.match(url)) continue;
    try {
      const res = await fetch(url, { mode: "cors", credentials: "omit" });
      if (res.ok) await cache.put(url, res);
    } catch (err) { /* not now: the next time it is seen */ }
  }
}

self.addEventListener("message", e => {
  const d = e.data || {}, port = e.ports && e.ports[0];
  if (d.type === "seen" && Array.isArray(d.urls)) e.waitUntil(keep(d.urls));
  else if (d.type === "take-over") e.waitUntil(takeOver(d.me, e.source, port));
});
