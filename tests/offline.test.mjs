// Play offline: the service worker (docs/sw.js and each language's, written by src/offline.py from src/sw.js) run in a
// stand-in of the browser's worker scope, its caches, network and pages; and the page's side, docs/js/offline.js.
// tests/test_offline.py holds the list it keeps; `just offline-check` runs the whole in a browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { identity, reloadNow, settled, ask } from "../docs/js/offline.js";

const DOCS = new URL("../docs/", import.meta.url);
const ORIGIN = "https://x.test/";
const read = f => readFileSync(new URL(f, DOCS));
const siteOf = src => {
  const m = src.match(/^const SITE = (\{[\s\S]*?\});$/m);
  return JSON.parse(m[1]);
};

/** The site as served: each file of docs/, by its address (a query ignored); a few made to differ or to fail. */
function server({ differ = {}, missing = new Set() } = {}) {
  return url => {
    const u = new URL(url);
    if (u.origin + "/" !== ORIGIN) return url.startsWith("https://cdn.jsdelivr.net/") ? Buffer.from("cdn " + url) : null;
    const path = decodeURIComponent(u.pathname.slice(1));
    if (missing.has(path)) return null;
    if (differ[path] !== undefined) return Buffer.from(differ[path]);
    try { return read(path); } catch (e) { return null; }
  };
}

/** A worker scope for docs/<lang>sw.js: its caches, its network (net: url -> bytes, or null for a 404; online false:
 * every fetch fails), its pages (clients), and what it fetched and how. */
function scope(lang = "", { net = server(), clients = [], caches: start = {} } = {}) {
  const src = readFileSync(new URL(lang + "sw.js", DOCS), "utf8");
  const store = new Map(Object.entries(start).map(([k, v]) => [k, new Map(Object.entries(v))]));
  const box = name => ({
    match: async (u, o) => { const r = store.get(name).get(typeof u === "string" ? u : u.url); return r ? r.clone() : undefined; },
    put: async (u, r) => { store.get(name).set(typeof u === "string" ? u : u.url, r.clone()); await r.arrayBuffer(); },
    keys: async () => [...store.get(name).keys()].map(url => ({ url })),
  });
  const caches = {
    open: async n => { if (!store.has(n)) store.set(n, new Map()); return box(n); },
    keys: async () => [...store.keys()], delete: async n => store.delete(n), has: async n => store.has(n),
    match: async (u, o = {}) => {
      const url = typeof u === "string" ? u : u.url;
      for (const n of o.cacheName ? [o.cacheName] : [...store.keys()]) {
        const m = store.get(n);
        if (m && m.has(url)) return m.get(url).clone();
      }
      return undefined;
    },
  };
  const w = { online: true, fetched: [], skipped: false, claimed: false, listeners: {} };
  const fetch = async (req, opts = {}) => {
    const url = typeof req === "string" ? req : req.url;
    w.fetched.push({ url, cache: opts.cache || (req.cache) || "default", range: req.headers && req.headers.get && req.headers.get("range") });
    if (w.hang && w.hang(url)) return new Promise(() => {});
    if (!w.online) throw new TypeError("Failed to fetch");
    const body = net(url);
    if (body == null) return new Response("not found", { status: 404 });
    const r = new Response(body, { status: 200, headers: { "Content-Type": /\.mp3/.test(url) ? "audio/mpeg" : "text/plain" } });
    Object.defineProperty(r, "type", { value: url.startsWith(ORIGIN) ? "basic" : "cors" });
    return r;
  };
  const self = {
    location: new URL(lang + "sw.js", ORIGIN),
    registration: { scope: ORIGIN + lang, navigationPreload: { enable: async () => { w.preload = true; } } },
    clients: { claim: async () => { w.claimed = true; }, matchAll: async () => clients },
    skipWaiting: async () => { w.skipped = true; },
    addEventListener: (t, f) => { w.listeners[t] = f; },
  };
  vm.runInContext(src, vm.createContext({ self, caches, fetch, crypto: globalThis.crypto, Response, Request, Headers, URL,
    MessageChannel, setTimeout, clearTimeout, console }));
  const extend = async (type, ev = {}) => {
    const waits = [];
    let answer;
    w.listeners[type]({ ...ev, waitUntil: p => waits.push(p), respondWith: p => { answer = p; } });
    if (type === "fetch") return answer === undefined ? undefined : await answer;
    await Promise.all(waits);
  };
  w.install = () => extend("install");
  w.activate = () => extend("activate");
  w.message = (data, source = { id: "me" }) => new Promise(done => {
    const ch = new MessageChannel();
    ch.port1.onmessage = e => { ch.port1.close(); done(e.data); };
    extend("message", { data, source, ports: [ch.port2] }).then(() => { if (data.type !== "take-over") { ch.port1.close(); done(null); } });
  });
  /** A request as the browser makes it: mode navigate for a page, a Range header for a media element's. */
  w.get = (url, { mode = "cors", range = null, method = "GET" } = {}) => extend("fetch", { request: {
    url: new URL(url, ORIGIN + lang).href, method, mode, cache: "default",
    headers: new Headers(range ? { range } : {}), preloadResponse: undefined,
  }, preloadResponse: undefined });
  w.store = store;
  w.site = siteOf(src);
  w.name = `xq-offline-${w.site.name}-${w.site.build}`;
  return w;
}
const text = async r => (r ? Buffer.from(await r.arrayBuffer()).toString("utf8") : null);
const abs = (lang, u) => new URL(u, ORIGIN + lang).href;

test("install: every file on the list, fetched once (an unstamped one past the HTTP cache), into this build's cache", async () => {
  for (const lang of ["", "zh-hant/", "zh-hans/", "yue/"]) {
    const w = scope(lang);
    await w.install();
    const kept = w.store.get(w.name);
    assert.equal(kept.size, w.site.files.length, lang);
    for (const [u, , stamped] of w.site.files) {
      const url = abs(lang, u), got = w.fetched.filter(f => f.url === url);
      assert.equal(got.length, 1, url);
      assert.equal(got[0].cache, stamped ? "default" : "reload", url);
      assert.ok(kept.has(url), url);
    }
    // the page kept is this language's Play, its links in this language's directory
    assert.match(await text(kept.get(abs(lang, "play.html"))), new RegExp(`<html[^>]* lang="${{ "": "en", "zh-hant/": "zh-Hant", "zh-hans/": "zh-Hans", "yue/": "yue-Hant" }[lang]}"`));
    assert.equal(w.store.size, 1, "no other cache made");
  }
});

test("install: a file not the build's (a stale copy, a 404) fails the whole install, so the build before stays", async () => {
  let w = scope("", { net: server({ differ: { "data/set.json": "{}" } }) });
  await assert.rejects(w.install(), /set\.json: not this build's file/);
  w = scope("", { net: server({ missing: new Set(["js/play.js"]) }) });
  await assert.rejects(w.install(), /play\.js\?v=[0-9a-f]+: 404/);
});

test("install: a file the build before kept, the same to its hash, is copied, not fetched; the 3D board's too", async () => {
  const first = scope("");
  await first.install();
  const old = Object.fromEntries(first.store.get(first.name));
  old[abs("", "data/set.json")] = new Response("{\"old\": true}");  // the build before's set.json: not this one's
  const board = abs("", "models/board.glb"), cdn = first.site.cdn[0] + "build/three.module.js";
  old[board] = new Response(read("models/board.glb"));                 // seen, and still the same model
  old[abs("", "models/red-horse.glb")] = new Response("an older horse"); // seen, but the model has changed since
  old[cdn] = new Response("three");                                     // three.js's pinned release
  const w = scope("", { caches: { "xq-offline-en-0000000000": old } });
  await w.install();
  const fetched = new Set(w.fetched.map(f => f.url));
  assert.deepEqual([...fetched], [abs("", "data/set.json")], "only the file that changed is fetched");
  const kept = w.store.get(w.name);
  assert.equal(kept.size, w.site.files.length + 2);
  assert.ok(kept.has(board) && kept.has(cdn) && !kept.has(abs("", "models/red-horse.glb")));
});

test("activate: this language's other builds dropped, never another language's, the stand-ins' or the renders'", async () => {
  const w = scope("", { caches: { "xq-offline-en-0000000000": {}, "xq-offline-zh-hant-1111111111": {},
    "xq-standins-1": {}, "xq-renders-2": {}, "xq-renders-1": {} } });
  await w.install();
  await w.activate();
  assert.deepEqual([...w.store.keys()].sort(), ["xq-offline-zh-hant-1111111111", "xq-renders-1", "xq-renders-2", "xq-standins-1", w.name].sort());
  assert.ok(w.claimed && w.preload);
  const z = scope("zh-hant/", { caches: { "xq-offline-zh-hans-2222222222": {}, "xq-offline-zh-hant-0000000000": {} } });
  await z.install();
  await z.activate();
  assert.deepEqual([...z.store.keys()].sort(), ["xq-offline-zh-hans-2222222222", z.name].sort());
});

test("a page: the network's when online (the newest), Play's copy offline, the offline page for one not kept", async () => {
  for (const lang of ["", "yue/"]) {
    const w = scope(lang);
    await w.install();
    await w.activate();
    const play = abs(lang, "play.html?full"), kept = await text(w.store.get(w.name).get(abs(lang, "play.html")).clone());
    w.fetched = [];
    assert.equal(await text(await w.get(play, { mode: "navigate" })), kept);
    assert.ok(w.fetched.some(f => f.url === play && f.cache === "no-cache"),
      "online, the network is asked first, past the HTTP cache (GitHub Pages' max-age=600): a deploy is seen at once");
    w.fetched = [];
    await w.get(abs(lang, "guide.html"), { mode: "navigate" });
    assert.deepEqual(w.fetched.map(f => f.cache), ["default"], "another page: as the browser asks for it");
    w.online = false;
    assert.equal(await text(await w.get(play, { mode: "navigate" })), kept, "offline: the copy, for ?full too");
    const off = await text(await w.get(abs(lang, "learn-pieces.html"), { mode: "navigate" }));
    assert.match(off, new RegExp(`<base href="/${lang}"/?>`), "its base, its own directory");
    assert.equal(off, await text(w.store.get(w.name).get(abs(lang, "offline.html")).clone()), "a page not kept: the offline page");
    // the copy is never replaced by the network's (a newer page with the older files would be a broken one)
    w.online = true;
    await w.get(play, { mode: "navigate" });
    assert.equal(await text(w.store.get(w.name).get(abs(lang, "play.html")).clone()), kept);
  }
});

test("a page on a weak line: Play's copy once the network has taken 4 s; another page waits for the network", async () => {
  const w = scope("");
  await w.install();
  w.hang = url => url.endsWith(".html") || url.endsWith("?full");
  const t0 = Date.now();
  const r = await w.get(abs("", "play.html?full"), { mode: "navigate" });
  assert.ok(Date.now() - t0 >= 3900 && Date.now() - t0 < 6000);
  assert.match(await text(r), /<title>象棋 Xiangqi · Play<\/title>/);
  const other = Promise.race([w.get(abs("", "guide.html"), { mode: "navigate" }), new Promise(ok => setTimeout(() => ok("waiting"), 4500))]);
  assert.equal(await other, "waiting");
});

test("a file: a stamped one from the copy; an unstamped one from the network, the copy offline; others untouched", async () => {
  const w = scope("");
  await w.install();
  await w.activate();
  const css = w.site.files.find(([u]) => u.startsWith("css/play.css?v="))[0];
  w.fetched = [];
  await w.get(css);
  assert.equal(w.fetched.length, 0, "a stamped file: the copy, no network");
  assert.equal(JSON.parse(await text(await w.get("data/set.json"))).notation !== undefined, true);
  assert.equal(w.fetched.length, 1, "an unstamped file: the network first");
  w.online = false;
  assert.ok((await text(await w.get("data/set.json"))).length > 1000, "offline: its copy");
  // not Play's: the network's, untouched (no answer from the worker at all)
  for (const u of ["js/story.js?v=0123456789", "media/explode.mp4", "img/board-play.jpg", "https://example.com/x.js", "css/play.css?v=0000000000"]) {
    assert.equal(await w.get(u), undefined, u);
  }
  assert.equal(await w.get(css, { method: "POST" }), undefined);
  assert.equal(await w.get("media/explode.mp4", { range: "bytes=0-" }), undefined, "a video's range: untouched");
});

test("the 3D board: kept the first time it is seen, then from the copy, offline too; three.js's release only", async () => {
  const w = scope("");
  await w.install();
  await w.activate();
  const cdn = w.site.cdn[0], three = cdn + "build/three.module.js", board = abs("", "models/board.glb");
  assert.equal(cdn, "https://cdn.jsdelivr.net/npm/three@0.170.0/");
  await w.get(three);
  await w.get(board);
  await new Promise(r => setTimeout(r, 50));
  w.online = false;
  assert.equal(await text(await w.get(three)), "cdn " + three);
  assert.ok((await (await w.get(board)).arrayBuffer()).byteLength > 1e6);
  assert.equal(await w.get("https://cdn.jsdelivr.net/npm/three@0.169.0/build/three.module.js"), undefined, "another release: untouched");
  assert.equal(await w.get("models/pauses.glb"), undefined, "Build's model: untouched");
  // what a first visit loaded before the worker was there, handed to it (js/offline.js seen()): only the 3D board's kept
  const x = scope("");
  await x.install();
  await x.activate();
  await x.message({ type: "seen", urls: [three + "#x", abs("", "models/red-horse.glb"), abs("", "img/board-play.jpg"), "https://example.com/a.js"] });
  const kept = [...x.store.get(x.name).keys()];
  assert.ok(kept.includes(three) && kept.includes(abs("", "models/red-horse.glb")));
  assert.ok(!kept.includes(abs("", "img/board-play.jpg")) && !kept.some(k => k.startsWith("https://example.com")));
});

test("a worker a newer build replaced, still answering an old page, never makes its deleted cache again", async () => {
  const w = scope("");
  await w.install();
  await w.activate();
  w.store.delete(w.name);  // (a newer build's worker took over and deleted it)
  w.online = false;
  await assert.rejects(Promise.resolve(w.get("data/set.json")));
  await w.get("https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js").catch(() => {});
  await w.message({ type: "seen", urls: ["https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js"] });
  await new Promise(r => setTimeout(r, 30));
  assert.equal(w.store.has(w.name), false);
});

test("a Hear clip's range: the network's online, cut from the copy offline (206, or 416 past its end)", async () => {
  const w = scope("");
  await w.install();
  await w.activate();
  const clip = w.site.files.find(([u]) => u.endsWith(".mp3"))[0], whole = read(clip);
  w.online = false;
  let r = await w.get(clip, { range: "bytes=0-99" });
  assert.equal(r.status, 206);
  assert.equal(r.headers.get("content-range"), `bytes 0-99/${whole.length}`);
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), whole.subarray(0, 100));
  r = await w.get(clip, { range: "bytes=100-" });
  assert.equal(Buffer.from(await r.arrayBuffer()).length, whole.length - 100);
  r = await w.get(clip, { range: "bytes=-10" });
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), whole.subarray(whole.length - 10));
  assert.equal((await w.get(clip, { range: `bytes=${whole.length}-` })).status, 416);
});

test("take-over: only from a page of this build, and only once every other Play page open in its scope is too", async () => {
  const w0 = scope("");
  const mine = w0.site.files.filter(([u]) => /^(css|js|fonts)\/.*\?v=/.test(u) && !/woff2/.test(u)).map(([u]) => abs("", u));
  const old = mine.map(u => u.replace(/css\/play\.css\?v=[0-9a-f]+/, "css/play.css?v=0000000000"));
  const page = (url, build) => ({ id: url, url, postMessage: (m, [port]) => port.postMessage(build) });
  const cases = [
    ["alone, of this build", mine, [], true],
    ["a page of the build before", old, [], false],
    ["nothing said", [], [], false],
    ["beside another page of this build", mine, [page(ORIGIN + "play.html", mine)], true],
    ["beside a Play page of the build before, mid-game", mine, [page(ORIGIN + "play.html", old)], false],
    ["beside a page that isn't Play's (it doesn't answer)", mine, [page(ORIGIN + "guide.html", null)], true],
    ["beside the Traditional Play of another build (its own worker's)", mine, [page(ORIGIN + "zh-hant/play.html", old)], true],
  ];
  for (const [what, me, others, took] of cases) {
    const w = scope("", { clients: others });
    const answer = await w.message({ type: "take-over", me });
    assert.equal(w.skipped, took, what);
    assert.deepEqual(answer, { mine: me.length > 0 && me === mine, took }, what);
  }
  // the Traditional's worker counts a page in its own directory only
  const z = scope("zh-hant/");
  const zmine = z.site.files.filter(([u]) => /\.(css|js)\?v=/.test(u)).map(([u]) => abs("zh-hant/", u));
  const zw = scope("zh-hant/", { clients: [page(ORIGIN + "zh-hant/play.html", old), page(ORIGIN + "play.html", old)] });
  await zw.message({ type: "take-over", me: zmine });
  assert.equal(zw.skipped, false);
  const zw2 = scope("zh-hant/", { clients: [page(ORIGIN + "play.html", old)] });
  await zw2.message({ type: "take-over", me: zmine });
  assert.equal(zw2.skipped, true, "an English page isn't the Traditional worker's to wait for");
});

test("each language's worker: its own cache name, files beside its page, the same engine and the same 3D board", () => {
  const sites = Object.fromEntries(["", "zh-hant/", "zh-hans/", "yue/"].map(l => [l, siteOf(readFileSync(new URL(l + "sw.js", DOCS), "utf8"))]));
  assert.deepEqual(Object.values(sites).map(s => s.name), ["en", "zh-hant", "zh-hans", "yue"]);
  assert.equal(new Set(Object.values(sites).map(s => s.build)).size, 4);
  for (const [l, s] of Object.entries(sites)) {
    assert.deepEqual(s.pages, ["play.html", "offline.html"]);
    assert.deepEqual(s.others, l ? [] : ["zh-hans/", "zh-hant/", "yue/"]);
    const urls = s.files.map(([u]) => abs(l, u));
    for (const f of ["js/play-worker.js", "vendor/xqwlight-6221733/search.js", "data/set.json", "js/offline.js"]) {
      assert.ok(urls.some(u => u.startsWith(ORIGIN + f)), l + f);
    }
    assert.deepEqual(s.runtime.map(([u]) => abs(l, u)), sites[""].runtime.map(([u]) => abs("", u)));
  }
});

test("the worker gives no response other headers than the network's: the pages stay as cross-origin isolated as before (not)", () => {
  const src = readFileSync(new URL("../src/sw.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /Cross-Origin-(Opener|Embedder|Resource)-Policy|headers\.(set|append|delete)\(/i);
  // a response it makes itself is only a clip's range offline; every other is the network's or a copy of one
  assert.equal(src.match(/new Response\(/g).length, 2);
  // its caches are named apart from the stand-ins' and the renders' (js/standins.js, js/renders.js)
  for (const f of ["js/standins.js", "js/renders.js"]) assert.doesNotMatch(read(f).toString().match(/const CACHE = "([^"]+)"/)[1], /^xq-offline-/);
});

test("the page's side: its build is its own stylesheets and scripts by their stamps; a reload only before a game", async () => {
  const el = (href, src) => ({ href, src });
  const doc = { baseURI: "https://x.test/zh-hant/play.html?full",
    querySelectorAll: () => [el("https://x.test/css/site.css?v=1"), el(undefined, "https://x.test/js/play.js?v=2"),
      el(undefined, "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js"), el("https://x.test/fonts/zh-hant.css?v=3")] };
  assert.deepEqual(identity(doc), ["https://x.test/css/site.css?v=1", "https://x.test/fonts/zh-hant.css?v=3", "https://x.test/js/play.js?v=2"]);
  assert.equal(reloadNow({ answer: { mine: false }, busy: false, visible: true }), true);
  assert.equal(reloadNow({ answer: { mine: false }, busy: true, visible: true }), false, "never mid-game");
  assert.equal(reloadNow({ answer: { mine: true, took: true }, busy: false, visible: true }), false, "already the new build");
  assert.equal(reloadNow({ answer: null, busy: false, visible: true }), false, "no new build, or no answer");
  assert.equal(reloadNow({ answer: { mine: false }, busy: false, visible: false }), false);
  // a worker settling: installed (or active) is yes, dropped is no
  const worker = state => { const w = new EventTarget(); w.state = state; return w; };
  const a = worker("installing"), p = settled(a);
  a.state = "installed"; a.dispatchEvent(new Event("statechange"));
  assert.equal(await p, true);
  const b = worker("installing"), q = settled(b);
  b.state = "redundant"; b.dispatchEvent(new Event("statechange"));
  assert.equal(await q, false);
  assert.equal(await settled(worker("activated")), true);
  // a question no worker answers is a no, in time
  assert.equal(await ask({ postMessage() {} }, { type: "take-over" }, 30), null);
});

test("Play registers its worker once loaded, never in the first paint's path, and keeps 3D's choice offline", () => {
  const play = read("js/play.js").toString();
  assert.doesNotMatch(play, /^import[^;]*offline\.js/m, "no static import: the module isn't fetched before the page loads");
  const tail = play.slice(play.indexOf("const offline = () => import("));
  assert.match(tail, /if \(document\.readyState === "complete"\) register\(\); else addEventListener\("load", register, \{ once: true \}\);/);
  assert.match(tail, /m\.start\(\{ busy: \(\) => started \}\)/);
  assert.match(play, /if \(navigator\.onLine !== false\) remember\("2d"\);/);
  const off = read("js/offline.js").toString();
  assert.match(off, /SW\.register\("sw\.js"\)/, "the worker beside the page: its scope the language's directory");
  assert.match(off, /watch\(reg\.installing\);/, "a worker already installing when the page starts is watched too");
  assert.doesNotMatch(off, /skipWaiting|location\.reload\(\)[^;]*;\s*\}\s*\)\s*;\s*$/m);
  assert.doesNotMatch(off, /controllerchange/, "a worker taking over never reloads a page");
});
