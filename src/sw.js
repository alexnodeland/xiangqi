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

const SITE = /* src/offline.py writes this language's build here */ {};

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
