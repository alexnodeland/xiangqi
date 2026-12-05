// Play offline, the page's side. The worker is sw.js beside each language's play.html (src/sw.js, written for each
// language with the build's list by src/offline.py); Play (js/play.js) calls start() once the page has loaded, never in
// the first paint's path. It registers this language's worker (its scope the language's directory, the app's), and:
// - a new build's worker, once installed, takes over from the one before only when every Play page open in its scope is
//   that build: this page says which it is (its own stylesheets and scripts, each by its stamp, identity()), and so does
//   any other when the worker asks. No open page loses the files it was built with, so none is ever reloaded for it;
// - coming back to a page (the app from the Home Screen brought back, a tab shown again) looks for a new build, and when
//   one is ready and the page isn't it, loads the page again, the new build's, but only with no game on (busy());
//   mid-game, never: the game goes on in the build it began in, and the next launch has the new one;
// - what the page loaded before the worker had it (on a first visit, the 3D board's three.js, decoder and models) is
//   handed to the worker, which keeps the 3D board's (seen()).
// The offline page (offline.html) loads this file too, for its Try again.

const SW = typeof navigator !== "undefined" ? navigator.serviceWorker : undefined;
const WAIT = 4000;  // ms: a worker that doesn't answer (a page busy loading) is taken as no

/** This page's build: the address of each stylesheet and script it was served with (its own origin's), sorted. */
export function identity(doc = document) {
  const here = new URL(doc.baseURI).origin + "/";
  return [...doc.querySelectorAll('link[rel="stylesheet"][href], script[src]')].map(e => e.href || e.src)
    .filter(u => u.startsWith(here)).sort();
}

/** A question to a worker, answered on a channel of its own; null if it doesn't answer in time. */
export function ask(worker, message, wait = WAIT) {
  return new Promise(done => {
    const ch = new MessageChannel();
    const end = v => { clearTimeout(t); ch.port1.close(); done(v); }, t = setTimeout(() => end(null), wait);
    ch.port1.onmessage = e => end(e.data);
    try { worker.postMessage(message, [ch.port2]); } catch (e) { end(null); }
  });
}

/** A worker settled: true once installed (or active), false if it was dropped (an install that failed). */
export function settled(w) {
  return new Promise(done => {
    const s = () => {
      if (w.state === "installing") return;
      w.removeEventListener("statechange", s);
      done(w.state !== "redundant");
    };
    w.addEventListener("statechange", s);
    s();
  });
}

/** Whether coming back should load the new build: one is ready, this page isn't it, no game is on, the page is shown. */
export const reloadNow = ({ answer, busy, visible }) => !!answer && answer.mine === false && !busy && visible;

/** The resources this page loaded, handed to the active worker (it keeps the 3D board's, which a first visit loaded
 * before the worker was there to see them). */
export function seen() {
  if (!SW) return;
  SW.ready.then(reg => {
    if (reg.active) reg.active.postMessage({ type: "seen", urls: performance.getEntriesByType("resource").map(e => e.name) });
  }).catch(() => {});
}

/** Registers this language's worker; busy(): a game is on (Play's own), when the page is never loaded again. */
export function start({ busy = () => false } = {}) {
  if (!SW || !window.isSecureContext) return Promise.resolve(null);
  // a new build's worker asks every page in its scope which build it is, before it takes over
  SW.addEventListener("message", e => {
    if (e.data && e.data.type === "build?" && e.ports && e.ports[0]) e.ports[0].postMessage(identity());
  });
  SW.startMessages();
  // (offline, the worker kept is the one there is: asking the network for a new one would only fail, aloud)
  const got = navigator.onLine === false ? SW.getRegistration() : SW.register("sw.js");
  return got.then(reg => {
    if (!reg) return null;
    const offer = () => (reg.waiting ? ask(reg.waiting, { type: "take-over", me: identity() }) : Promise.resolve(null));
    // a new build's worker, once installed (one already installing when the page got here too: the browser's own look
    // at the launch may have found it before this listener was there)
    const watch = w => { if (w) settled(w).then(ok => { if (ok && reg.waiting === w) offer(); }); };
    offer();
    watch(reg.installing);
    reg.addEventListener("updatefound", () => watch(reg.installing));
    seen();
    // back to the page: a new build looked for, and loaded once it is ready, unless a game is on
    let away = false, looking = false;
    const back = async () => {
      if (looking) return;
      looking = true;
      try {
        await reg.update();
        const w = reg.installing || reg.waiting;
        if (w && await settled(w)) {
          const answer = reg.waiting ? await offer() : null;
          if (reloadNow({ answer, busy: busy(), visible: document.visibilityState === "visible" })) location.reload();
        }
      } catch (e) { /* offline, or the worker's file didn't come: the build this page has goes on */ }
      looking = false;
    };
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") away = true;
      else if (away) { away = false; back(); }
    });
    addEventListener("pageshow", e => { if (e.persisted) back(); });
    return reg;
  }).catch(() => null);
}

// the offline page's Try again: this address again, the page itself once the line is back
if (typeof document !== "undefined") {
  const again = document.getElementById("offline-again");
  if (again) again.addEventListener("click", () => location.reload());
}
