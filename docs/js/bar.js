// The bar's own controls, on every page (DIRECTION.md, "Light mode is the red side, dark mode is the black side").
// - The look: one chip, at every width (Alex, 2026-12-02), the general of the side the page shows (red 帥 for light,
//   black 將 for dark) standing on a point of the reader's board, so the mode and the colorway both read off it. It
//   opens one popover (on a phone a sheet from under the bar): the mode as the one toggle, the two generals facing
//   across it; the studio's five themes and the reader's own design; and the way to the studio, the full editor.
//   A choice applies at once and the popover stays open, so both can be set in one visit.
// - The mode: the reader's choice is kept in localStorage "xq-mode" and applied as :root[data-theme] by each page's head
//   script before the first paint (site.css turns it into the color-scheme that picks every light-dark() pair); until
//   they choose, and again once they choose the system's own mode, the system's.
// - The colorway: a choice is saved as the studio saves a design (design.js use()) and the whole page follows at once:
//   the chrome, the boards, the 3D models, the renders. The reader's own design is kept ("xq-own") while a theme shows
//   instead.
// - The language: at every width the switch opens every language, the one shown marked (on a phone as a sheet).
// - The bar itself: over a page's head slab it is the slab's, and it turns to the page's glass the moment anything
//   scrolls under it, so no text passes behind its links.
// - The running head: once the page's head has gone, where the reader is (the chapter in view, or the page's mark), as
//   a book's; where a long page's rail is the compact index, its button.
// - And, being on every page, the site's radio groups (the one toggle, .seg, and the colorways): their arrow keys and
//   their one tab stop.
// design.js loads only when it is needed: a design saved whose look isn't cached yet, or the look opened (or about to
// be: a hand over the chip, or the keyboard on it).
import { onChange, read, readerSet, wanted } from "./saved.js?v=8821f300ec";

const T = window.XQ_T || {}, t = s => T[s] || s;
let store = null;
try { store = localStorage; } catch (e) { /* no storage: the system's mode, no design */ }
const root = document.documentElement, bar = document.querySelector(".site-nav");
const design = () => import("./design.js?v=61b3ca4fd8");
const PHONE = matchMedia("(max-width: 640px)");

// --- the mode ------------------------------------------------------------------------------------------------------
const sys = matchMedia("(prefers-color-scheme: dark)");
const MODES = ["light", "dark"];
const system = () => sys.matches ? "dark" : "light";
/** The mode the page shows: the reader's choice where one is kept, else the system's. */
const shown = () => MODES.includes(root.getAttribute("data-theme")) ? root.getAttribute("data-theme") : system();
const WORD = { light: "Light", dark: "Dark" };
const SAID = { light: "Light, red side up", dark: "Dark, black side up" };
const look = bar && bar.querySelector("details.look-chip"), chip = look && look.querySelector("summary");
const said = bar && bar.querySelector(".mode-said");
let wayName = "";  // the colorway shown, once its name is known (the studio's data, which loads with the look)
/** The chip says what it opens and the look the page shows; the toggle inside it, the mode. */
const name = () => {
  if (!chip) return;
  const mode = t(WORD[shown()]);
  chip.setAttribute("aria-label", (wayName ? t("Colors: {mode}, {name}").replace("{name}", wayName) : t("Colors: {mode}")).replace("{mode}", mode));
  look.querySelectorAll(".look-mode [data-mode]").forEach(b => b.setAttribute("aria-checked", String(b.dataset.mode === shown())));
};
/** Apply a mode: "light", "dark", or none for the system's. Choosing the system's own mode is choosing none. */
function apply(m) {
  if (!MODES.includes(m) || m === system()) m = null;
  try { if (m) store.setItem("xq-mode", m); else store.removeItem("xq-mode"); } catch (e) { /* kept for this page only */ }
  if (m) root.setAttribute("data-theme", m); else root.removeAttribute("data-theme");
  name();
}
const fromStore = () => {
  let m = null;
  try { m = store.getItem("xq-mode"); } catch (e) { /* none */ }
  if (MODES.includes(m)) root.setAttribute("data-theme", m); else root.removeAttribute("data-theme");
  name();
};
/** Turn the chip's general over to the other side, and say so. */
function turn(next) {
  chip.classList.remove("turning");
  void chip.offsetWidth;  // the turn again, from its start
  chip.classList.add("turning");
  apply(next);
  if (said) { said.textContent = ""; setTimeout(() => { said.textContent = t(SAID[next]); }, 60); }
}
if (chip) {
  chip.addEventListener("animationend", () => chip.classList.remove("turning"));
  name();
}
if (sys.addEventListener) sys.addEventListener("change", name);
addEventListener("storage", e => { if (e.key === "xq-mode" || e.key === null) fromStore(); });
addEventListener("pageshow", e => { if (e.persisted) fromStore(); });

// --- the bar over a slab: opaque as soon as anything is under it ---------------------------------------------------
if (bar) {
  let busy = false;
  const under = () => { busy = false; bar.classList.toggle("under", scrollY > 1); };
  addEventListener("scroll", () => { if (!busy) { busy = true; requestAnimationFrame(under); } }, { passive: true });
  under();
}

// --- the running head: where the reader is, as a book's running head --------------------------------------------
// Once the page's head has gone up under the bar, the bar shows beside the brand the chapter in view (a long page's
// rail: its mark in kaishu with its readings, and its name), or, on a page without one, the chapter in view of a page
// of chapters (the landing page's), else the page's own mark. The rail, the heads and the bar tell one story: the
// chapter is the rail's (js/rail.js marks it and says so with xq:chapter). Where the rail is the compact index (under
// 1024 px, or a short screen) the running head is its button and opens the list under the bar; on a phone, with no
// room beside the page links, it shows only then, and the links give way to it while it shows.
const navbar = bar && bar.querySelector(".navbar"), brand = navbar && navbar.querySelector(".brand");
const links = navbar && navbar.querySelector(":scope > nav"), main = document.querySelector("main");
const rail = document.querySelector("nav.rail"), railList = rail && rail.querySelector(".rail-list");
const COMPACT = matchMedia("(max-width: 1023px), (max-height: 620px)");
const CHEV = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.5 8l4.5 4.5L14.5 8"/></svg>';
if (navbar && brand && links && main && "IntersectionObserver" in window) {
  const head = [...main.children].find(e => e.matches("section, div"));
  const rh = document.createElement(railList ? "button" : "span");
  rh.className = "rh";
  if (railList) {
    rh.type = "button";
    rh.setAttribute("aria-controls", railList.id);
    rh.setAttribute("aria-expanded", "false");
  } else rh.setAttribute("aria-hidden", "true");
  rh.innerHTML = `<span class="say rh-mark" lang="zh-Hant" aria-hidden="true"></span><span class="rh-name"></span>` +
    (railList ? `<span class="rh-all" aria-hidden="true">${CHEV}</span>` : "");
  brand.after(rh);
  // the site's pages at the index's foot: on a phone the links give way to the running head, so every page stays one
  // tap away from anywhere in the page, the one shown marked as the bar marks it (site.css shows the row on a phone)
  if (railList) {
    const li = document.createElement("li"), nav = document.createElement("nav");
    li.className = "rail-pages";
    nav.setAttribute("aria-label", links.getAttribute("aria-label") || "Site");
    nav.innerHTML = [...links.querySelectorAll("a")].map(a => a.outerHTML).join("");
    li.appendChild(nav); railList.appendChild(li);
  }
  const mark = rh.querySelector(".rh-mark"), name = rh.querySelector(".rh-name");
  const text = el => { if (!el) return ""; const c = el.cloneNode(true); c.querySelectorAll(".sr").forEach(x => x.remove()); return c.textContent.replace(/\s+/g, " ").trim(); };
  // a mark as the running head sets it: its characters with their readings, nothing else of the stack it came from
  let shown = "";
  // the name goes where too little of it would show (the mark says it, and the button's name is whole)
  const fit = () => { rh.classList.remove("rh-noname"); if (name.scrollWidth > name.clientWidth && name.clientWidth < 56) rh.classList.add("rh-noname"); };
  const show = (say, n) => {
    const m = [...(say ? say.querySelectorAll(":scope > .c") : [])].map(c => c.outerHTML).join("");
    if (m + "|" + n === shown) return;
    const first = !shown;
    shown = m + "|" + n;
    mark.innerHTML = m; name.textContent = n;
    if (say && say.lang) mark.lang = say.lang;
    if (!first) { rh.classList.remove("rh-new"); void rh.offsetWidth; rh.classList.add("rh-new"); }  // the next chapter comes in
    if (railList) rh.setAttribute("aria-label", `${rail.getAttribute("aria-label")}: ${n}`);
    fit();
  };
  // the chapter: the rail's, or a page of chapters' (the landing page), or the page's own mark
  if (rail) {
    const fromLink = a => a && show(a.querySelector(".rk"), text(a.querySelector(".rl")));
    fromLink(rail.querySelector(".rail-list a[aria-current]") || rail.querySelector(".rail-list a"));
    document.addEventListener("xq:chapter", e => fromLink(e.detail && e.detail.link));
  } else {
    const chapters = [...main.querySelectorAll("section[id]")].filter(s => s !== head && s.querySelector(".head .say.mark"));
    if (chapters.length >= 2) {
      const from = s => show(s.querySelector(".head .say.mark"), text(s.querySelector(".head :is(h2,h1)")));
      from(chapters[0]);
      const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) from(e.target); }), { rootMargin: "-40% 0px -55% 0px" });
      chapters.forEach(s => io.observe(s));
    } else {
      const say = main.querySelector(".phead .say.mark") || main.querySelector(".say.mark");
      const cur = links.querySelector("a[aria-current]");
      show(say, cur ? text(cur) : text(main.querySelector("h1")));
    }
  }
  // where it sits: from the brand to the page links (or, on a phone, where the links give way, to the look); laid out
  // again only when the bar's own size changes
  const place = () => {
    const nb = navbar.getBoundingClientRect(), b = brand.getBoundingClientRect(), lk = navbar.querySelector(".look-chip");
    const swap = PHONE.matches;
    const right = swap ? (lk ? lk.getBoundingClientRect().left + 2 : nb.right) : links.getBoundingClientRect().left - 14;
    navbar.style.setProperty("--rh-l", Math.round(b.right - nb.left + 12) + "px");
    document.body.style.setProperty("--rh-x", Math.round(b.right + 12) + "px");  // where the compact index's sheet opens
    navbar.style.setProperty("--rh-r", Math.round(nb.right - right) + "px");
    bar.classList.toggle("rh-tight", right - b.right < 64);
    fit();
  };
  const mode = () => {
    // (a strip, chapters that are pages of their own, is a row under the head from 641 px: the index only on a phone)
    const index = !!railList && (rail.classList.contains("strip") ? PHONE : COMPACT).matches;
    rh.classList.toggle("is-index", index);
    bar.classList.toggle("rh-swap", index && PHONE.matches);
    if (railList) { rh.tabIndex = index ? 0 : -1; rh.toggleAttribute("aria-hidden", !index); }
    place();
  };
  [COMPACT, PHONE].forEach(q => q.addEventListener && q.addEventListener("change", mode));
  if ("ResizeObserver" in window) new ResizeObserver(place).observe(navbar);
  if (document.fonts) document.fonts.ready.then(place);
  mode();
  // shown once the page's head has gone up under the bar
  if (head) {
    new IntersectionObserver(([e]) => bar.classList.toggle("rh-on", !e.isIntersecting && e.boundingClientRect.top < 0),
      { rootMargin: `-${bar.offsetHeight}px 0px 0px 0px` }).observe(head);
  }
}

// --- leaving for another of the site's pages (cross-document view transitions: site.css names the bar and the head's
// slab, mark, title and rubbing): the head goes over into the next page's only from a page whose head is still well on
// screen; left from further down, the head lets go of its names, so nothing flies in from off the screen, and only the
// bar holds. A page come back to from the history (the back-forward cache) takes its names back
const HEAD_PARTS = ".say.mark.disp, .tc-readings.mark.disp, h1, .lede, .status, .btns, .lin-box";
const headParts = () => { const h = document.querySelector("main > .phead"); return h ? [h, ...h.querySelectorAll(HEAD_PARTS), ...document.querySelectorAll("main > .strip-pin .rail")] : []; };
addEventListener("pageswap", e => {
  if (!e.viewTransition) return;
  const h = document.querySelector("main > .phead");
  if (h && h.getBoundingClientRect().bottom < innerHeight * 0.35) headParts().forEach(el => { el.style.viewTransitionName = "none"; });
});
addEventListener("pagereveal", () => headParts().forEach(el => { el.style.viewTransitionName = ""; }));

// --- the language: at every width the switch opens every language the site is in, the one shown marked --------------
// (a title row with its ×, which terms.js adds, then a row for each of the menu's links, however many; on a phone a
// sheet from under the bar, site.css), so the other script is one tap away from a Chinese page too. Its links remember
// the choice ("xq-lang") and keep the reader's place (terms.js)
document.querySelectorAll(".site-nav details.langs .langmenu").forEach(menu => {
  if (!menu.querySelector(".langs-h")) menu.insertAdjacentHTML("afterbegin", `<p class="langs-h">${t("Language")}</p>`);
});

// --- a design saved: its look read afresh when it isn't cached (a look of an older version) -------------------------
// (js/saved.js's rule, the one every page follows)
if (wanted()) design().then(D => D.start()).catch(() => {});

// --- the set on the reader's tops: js/piece.js turns every piece's glyph on the page to it (the markup's too: the look
// chip's generals) and follows it. Loaded here, on every page, only for a set other than the oldest (the head script
// marks it on the root) or once a design saved in another tab carries one; every page that draws a piece loads it anyway
const followTops = () => import("./piece.js?v=5e13ac7be7").catch(() => {});
if (root.dataset.tops) followTops();
else {
  const tops = onChange(() => { if (readerSet() !== "oldest") { removeEventListener("storage", tops); followTops(); } });
}

// --- the colorways ------------------------------------------------------------------------------------------------
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const LANG = window.XQ_LANG || root.lang || "en";
const themeName = th => LANG === "zh-Hant" || LANG === "yue-Hant" ? th.name_zh || th.name : LANG === "zh-Hans" ? th.name_zh_hans || th.name_zh || th.name : th.name;
/** A design's colors as a tiny board and piece: the face in its case, two of its lines, the red general's disc and rim. */
const swatch = m => `<svg class="lk-sw" viewBox="0 0 28 28" aria-hidden="true" focusable="false">` +
  `<rect x="1" y="1" width="26" height="26" rx="6" fill="${m.board[1].hex}" stroke="${m.board[0].hex}" stroke-width="2"/>` +
  `<path d="M2 14h24M14 2v24" stroke="${m.board[2].hex}" stroke-width="1.4"/>` +
  `<circle cx="19" cy="19" r="5.6" fill="${m.red[1].hex}" stroke="${m.red[0].hex}" stroke-width="2.2"/></svg>`;
const getOwn = () => read().own;
const stored = () => read().text;

let D = null, data = null;
const ready = () => data || (data = design().then(async m => { D = m; await m.load(); return m.state; }));
/** The colorway shown: {id (a theme's, or null for the reader's own), name}. */
async function current() {
  const s = await ready(), cur = D.parse(stored(), s.studio, s.catalogue), id = D.themeOf(cur, s.studio);
  return { id, name: id === null ? t("Your own colors") : themeName(s.studio.themes.find(th => th.id === id)) };
}
/** Name the chip for the colorway shown, once the studio's data is in (it never loads only for this). */
const named = () => { if (data) current().then(c => { wayName = c.name; name(); }).catch(() => {}); else if (wayName) { wayName = ""; name(); } };

/** The colorways as one radio group: each its swatch and name, the one shown checked and marked by the position marks
 * round its swatch (a choice of pictures). */
async function fill(list) {
  const s = await ready(), text = stored(), cur = D.parse(text, s.studio, s.catalogue), id = D.themeOf(cur, s.studio);
  const own = id === null ? text : getOwn(), ownPlan = own && D.parse(own, s.studio, s.catalogue);
  const item = (key, m, label, on) => `<button type="button" role="radio" class="cw-pick" data-way="${esc(key)}" aria-checked="${on}" tabindex="${on ? 0 : -1}">` +
    `<span class="sw-at${on ? " pm" : ""}">${swatch(m)}</span><span>${esc(label)}</span></button>`;
  const mats = d => D.materials({ colours: { board: d.board, red: d.red, black: d.black }, off: new Set() }, s.catalogue);
  let html = s.studio.themes.map(th => item(th.id, mats(th), themeName(th), th.id === id)).join("");
  if (ownPlan && D.themeOf(ownPlan, s.studio) === null) html += item("own", D.materials(ownPlan, s.catalogue), t("Your own colors"), id === null);
  list.innerHTML = html;
  named();
}
/** Mark the colorway shown in a list already drawn, in place, so the button a key or a hand is on keeps its focus. */
async function mark(list) {
  const s = await ready(), id = D.themeOf(D.parse(stored(), s.studio, s.catalogue), s.studio), key = id === null ? "own" : id;
  const picks = [...list.querySelectorAll(".cw-pick")];
  if (!picks.some(b => b.dataset.way === key)) return fill(list);
  for (const b of picks) {
    const on = b.dataset.way === key;
    b.setAttribute("aria-checked", String(on));
    b.querySelector(".sw-at").classList.toggle("pm", on);
  }
  named();
}

async function choose(key) {
  const s = await ready(), text = stored(), cur = D.parse(text, s.studio, s.catalogue);
  let next;
  if (key === "own") next = D.themeOf(cur, s.studio) === null ? text : getOwn();
  else {
    if (cur && D.themeOf(cur, s.studio) === null) try { store.setItem("xq-own", text); } catch (e) { /* not kept */ }
    next = D.withTheme(text, s.studio.themes.find(th => th.id === key));
  }
  if (!next) return;
  // on the studio the design is the editor's: it takes a chosen colorway as it takes a pasted link (its hashchange)
  if (/(^|\/)studio\.html$/.test(location.pathname)) {
    history.replaceState(null, "", "#" + next);
    dispatchEvent(new HashChangeEvent("hashchange"));
  }
  await D.use(next);
  await Promise.all([...document.querySelectorAll(".look-ways")].map(mark));
}

const XICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg>';
const ON = '<svg class="on" viewBox="0 0 20 20" aria-hidden="true"><path d="M8 5.5l4.5 4.5L8 14.5"/></svg>';
// the look's popover: the mode (the two generals, drawn as the chip draws them), the colorways, the studio. It closes
// as every panel on the site does (its ×, Escape, a tap elsewhere; the focus back to the chip), and when the keyboard
// leaves it; it fills its colorways when it opens
if (look) {
  const menu = look.querySelector(".look-menu"), gen = [...chip.querySelectorAll(".coin .face svg")].map(g => g.outerHTML);
  const onStudio = /(^|\/)studio\.html$/.test(location.pathname);
  menu.innerHTML = `<div class="look-top"><div class="seg look-mode" role="radiogroup" aria-label="${esc(t("Light or dark"))}">` +
    `<button type="button" role="radio" data-mode="light" aria-checked="false"><span>${esc(t("Light"))}</span>${gen[0] || ""}</button>` +
    `<button type="button" role="radio" data-mode="dark" aria-checked="false">${gen[1] || ""}<span>${esc(t("Dark"))}</span></button></div>` +
    `<button type="button" class="xclose" aria-label="${esc(t("Close"))}">${XICON}</button></div>` +
    `<div class="look-ways" role="radiogroup" aria-label="${esc(t("Colorway"))}"></div>` +
    (onStudio ? "" : `<a class="look-studio" href="studio.html">${esc(t("Design your own set"))}${ON}</a>`);
  const ways = menu.querySelector(".look-ways"), modes = menu.querySelector(".look-mode");
  const shut = back => { look.open = false; if (back) chip.focus({ preventScroll: true }); };
  menu.querySelector(".xclose").addEventListener("click", () => shut(true));
  menu.addEventListener("click", e => {
    const m = e.target.closest("[data-mode]");
    if (m) { if (m.dataset.mode !== shown()) turn(m.dataset.mode); return; }
    const b = e.target.closest("button.cw-pick");
    if (b && b.getAttribute("aria-checked") !== "true") choose(b.dataset.way).catch(() => {});
  });
  look.addEventListener("toggle", () => {
    if (!look.open) return;
    name();
    rove(modes);
    fill(ways).then(() => rove(ways)).catch(() => {});
  });
  // the studio's data on its way before the look opens: a hand over the chip, or the keyboard on it
  const soon = () => ready().then(named).catch(() => {});
  chip.addEventListener("pointerenter", soon, { once: true });
  chip.addEventListener("focus", soon, { once: true });
  document.addEventListener("pointerdown", e => { if (look.open && !look.contains(e.target)) shut(false); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && look.open) shut(true); });
  look.addEventListener("focusout", e => { if (look.open && e.relatedTarget && !look.contains(e.relatedTarget)) shut(false); });
  addEventListener("xqdesign:change", named);
  onChange(() => { named(); if (look.open) mark(ways).catch(() => {}); });
  // a page left for another (the studio, say) comes back from the history with its look shut
  addEventListener("pagehide", () => { look.open = false; });
}

// --- the site's radio groups: the one toggle (.seg) and the look's colorways -----------------------------------------
// A .seg with role="radiogroup" whose buttons are role="radio" (aria-checked), and the colorways (.look-ways), move
// their choice with the arrow keys, Home and End, as a radio group does, and only the chosen option is a tab stop. A page
// that handles a key itself (the studio's lists) keeps it: a key already handled is left alone.
const GROUP = '[role="radiogroup"]:is(.seg,.look-ways)', RADIO = GROUP + ' [role="radio"]';
const radios = g => [...g.querySelectorAll('[role="radio"]')].filter(b => !b.disabled && b.getClientRects().length);
function rove(g) {
  const rs = radios(g), on = rs.find(b => b.getAttribute("aria-checked") === "true") || rs[0];
  for (const b of rs) b.tabIndex = b === on ? 0 : -1;
}
document.addEventListener("keydown", e => {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  const b = e.target.closest && e.target.closest(RADIO);
  if (!b) return;
  const rs = radios(b.closest('[role="radiogroup"]')), i = rs.indexOf(b);
  const j = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: rs.length - 1 }[e.key];
  if (j === undefined || i < 0) return;
  e.preventDefault();
  const next = rs[(j + rs.length) % rs.length];
  next.focus();
  if (next.getAttribute("aria-checked") !== "true") next.click();
});
document.querySelectorAll(GROUP).forEach(rove);
new MutationObserver(ms => {
  const gs = new Set(ms.map(m => m.target.closest && m.target.closest(GROUP)).filter(Boolean));
  gs.forEach(rove);
}).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["aria-checked"] });
