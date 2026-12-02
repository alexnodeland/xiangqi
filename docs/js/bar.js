// The bar's own controls, on every page (DIRECTION.md, "Light mode is the red side, dark mode is the black side").
// - The mode: the two generals, red for light and black for dark, drawn as printed in the reader's colours; a tap turns
//   the piece over and the site changes mode, at every width. The reader's choice is kept in localStorage "xq-mode" and
//   applied as :root[data-theme] by each page's head script before the first paint (site.css turns it into the
//   color-scheme that picks every light-dark() pair); until they choose, and again once they choose the system's own
//   mode, the system's.
// - The colourway: the studio's five themes and the reader's own design, a quick switch beside the studio's full
//   editor, in the bar on a wide screen and in the colophon ("Colourway: …") on every one. A colourway chosen here is
//   saved as the studio saves a design (design.js use()) and the whole page follows at once: the chrome, the boards,
//   the 3D models, the renders. The reader's own design is kept ("xq-own") while a theme shows instead.
// - The language: on a phone the mark is a direct switch to the other language, with no panel.
// - The bar itself: over a page's head slab it is the slab's, and it turns to the page's glass the moment anything
//   scrolls under it, so no text passes behind its links.
// - The running head: once the page's head has gone, where the reader is (the chapter in view, or the page's mark), as
//   a book's; where a long page's rail is the compact index, its button.
// - And, being on every page, the site's one toggle (.seg) as a radio group: its arrow keys and its tab stop.
// design.js loads only when it is needed: a design saved whose look isn't cached yet, or the colourways opened.
const T = window.XQ_T || {}, t = s => T[s] || s;
let store = null;
try { store = localStorage; } catch (e) { /* no storage: the system's mode, no design */ }
const root = document.documentElement, bar = document.querySelector(".site-nav");
const design = () => import("./design.js?v=ca60d10b52");
const PHONE = matchMedia("(max-width: 640px)");

// --- the mode ------------------------------------------------------------------------------------------------------
const sys = matchMedia("(prefers-color-scheme: dark)");
const MODES = ["light", "dark"];
const system = () => sys.matches ? "dark" : "light";
/** The mode the page shows: the reader's choice where one is kept, else the system's. */
const shown = () => MODES.includes(root.getAttribute("data-theme")) ? root.getAttribute("data-theme") : system();
const SWITCH = { light: "Turn to the black side (dark)", dark: "Turn to the red side (light)" };
const SAID = { light: "Light, red side up", dark: "Dark, black side up" };
const toggle = bar && bar.querySelector(".mode"), said = bar && bar.querySelector(".mode-said");
const name = () => { if (toggle) toggle.setAttribute("aria-label", t(SWITCH[shown()])); };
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
if (toggle) {
  toggle.addEventListener("click", () => {
    const next = shown() === "dark" ? "light" : "dark";
    toggle.classList.remove("turning");
    void toggle.offsetWidth;  // the turn again, from its start
    toggle.classList.add("turning");
    apply(next);
    if (said) { said.textContent = ""; setTimeout(() => { said.textContent = t(SAID[next]); }, 60); }
  });
  toggle.addEventListener("animationend", () => toggle.classList.remove("turning"));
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
  // where it sits: from the brand to the page links (or, on a phone, where the links give way, to the general); laid out
  // again only when the bar's own size changes
  const place = () => {
    const nb = navbar.getBoundingClientRect(), b = brand.getBoundingClientRect(), mode = navbar.querySelector(".mode");
    const swap = PHONE.matches;
    const right = swap ? (mode ? mode.getBoundingClientRect().left + 2 : nb.right) : links.getBoundingClientRect().left - 14;
    navbar.style.setProperty("--rh-l", Math.round(b.right - nb.left + 12) + "px");
    document.body.style.setProperty("--rh-x", Math.round(b.right + 12) + "px");  // where the compact index's sheet opens
    navbar.style.setProperty("--rh-r", Math.round(nb.right - right) + "px");
    bar.classList.toggle("rh-tight", right - b.right < 64);
    fit();
  };
  const mode = () => {
    const index = !!railList && COMPACT.matches;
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
const HEAD_PARTS = ".say.mark.disp, h1, .lede, .status, .btns, .rub, .lin-box";
const headParts = () => { const h = document.querySelector("main > .phead"); return h ? [h, ...h.querySelectorAll(HEAD_PARTS)] : []; };
addEventListener("pageswap", e => {
  if (!e.viewTransition) return;
  const h = document.querySelector("main > .phead");
  if (h && h.getBoundingClientRect().bottom < innerHeight * 0.35) headParts().forEach(el => { el.style.viewTransitionName = "none"; });
});
addEventListener("pagereveal", () => headParts().forEach(el => { el.style.viewTransitionName = ""; }));

// --- the language on a phone: the mark is the other language, one tap away ------------------------------------------
// (the panel's own link is followed, so terms.js keeps the reader's place and their choice)
document.querySelectorAll(".site-nav details.langs").forEach(d => {
  const sum = d.querySelector("summary"), links = [...d.querySelectorAll("a[hreflang]")];
  const here = (root.lang || "en").toLowerCase();
  const other = () => {
    if (!here.startsWith("en")) return links.find(a => a.hreflang === "en");
    let pick = null;
    try { pick = store.getItem("xq-lang"); } catch (e) { /* none */ }
    if (!pick || pick === "en") pick = (navigator.languages || []).some(l => /^zh-(hans|cn|sg)/i.test(l)) ? "zh-Hans" : "zh-Hant";
    return links.find(a => a.hreflang === pick) || links.find(a => a.hreflang !== "en");
  };
  const label = () => {
    const a = other();
    if (PHONE.matches && a) sum.setAttribute("aria-label", a.textContent); else sum.setAttribute("aria-label", d.dataset.label || sum.getAttribute("aria-label"));
  };
  d.dataset.label = sum.getAttribute("aria-label");
  sum.addEventListener("click", e => {
    if (!PHONE.matches) return;
    const a = other();
    if (a) { e.preventDefault(); a.click(); }
  });
  if (PHONE.addEventListener) PHONE.addEventListener("change", label);
  label();
});

// --- a design saved: its look read afresh when it isn't cached (a look of an older version) -------------------------
// (the rule is try-moves.js's and story.js's; tests/design.test.mjs holds the three equal)
const wanted = storage => {
  try {
    const s = storage.getItem("xq-studio"), l = s && JSON.parse(storage.getItem("xq-look") || "null");
    return !!s && !(l && l.v === 2 && !l.custom && l.key === s.replace(/^#/, "").split("&").filter(p => p.indexOf("view=")).join("&"));
  } catch (e) { return false; }
};
if (store && wanted(store)) design().then(D => D.start()).catch(() => {});

// --- the colourways ------------------------------------------------------------------------------------------------
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const LANG = window.XQ_LANG || root.lang || "en";
const themeName = th => LANG === "zh-Hant" ? th.name_zh || th.name : LANG === "zh-Hans" ? th.name_zh_hans || th.name_zh || th.name : th.name;
/** A design's colours as a tiny board and piece: the face in its case, two of its lines, the red general's disc and rim. */
const swatch = m => `<svg class="sw" viewBox="0 0 28 28" aria-hidden="true" focusable="false">` +
  `<rect x="1" y="1" width="26" height="26" rx="6" fill="${m.board[1].hex}" stroke="${m.board[0].hex}" stroke-width="2"/>` +
  `<path d="M2 14h24M14 2v24" stroke="${m.board[2].hex}" stroke-width="1.4"/>` +
  `<circle cx="19" cy="19" r="5.6" fill="${m.red[1].hex}" stroke="${m.red[0].hex}" stroke-width="2.2"/></svg>`;
// the current colourway's swatch, in the page's own custom properties, so it follows the design without any script
const CURRENT = `<svg class="sw cur" viewBox="0 0 28 28" aria-hidden="true" focusable="false"><rect class="sw-f" x="1" y="1" width="26" height="26" rx="6"/>` +
  `<path class="sw-l" d="M2 14h24M14 2v24"/><circle class="sw-p" cx="19" cy="19" r="5.6"/></svg>`;
const getOwn = () => { try { return store.getItem("xq-own"); } catch (e) { return null; } };
const stored = () => { try { return store.getItem("xq-studio"); } catch (e) { return null; } };

let D = null, data = null;
const ready = () => data || (data = design().then(async m => { D = m; await m.load(); return m.state; }));
/** The colourway shown: {id (a theme's, or null for the reader's own), name}. */
async function current() {
  const s = await ready(), cur = D.parse(stored(), s.studio, s.catalogue), id = D.themeOf(cur, s.studio);
  return { id, name: id === null ? t("Your own colours") : themeName(s.studio.themes.find(th => th.id === id)) };
}

/** A list of the colourways: each a button with its swatch and name, the one shown marked by the position marks round
 * its swatch (a choice of pictures) and pressed. */
async function fill(list) {
  const s = await ready(), text = stored(), cur = D.parse(text, s.studio, s.catalogue), id = D.themeOf(cur, s.studio);
  const own = id === null ? text : getOwn(), ownPlan = own && D.parse(own, s.studio, s.catalogue);
  const item = (key, m, label, on) => `<li><button type="button" class="cw-pick" data-way="${esc(key)}" aria-pressed="${on}">` +
    `<span class="sw-at${on ? " pm" : ""}">${swatch(m)}</span><span>${esc(label)}</span></button></li>`;
  const mats = d => D.materials({ colours: { board: d.board, red: d.red, black: d.black }, off: new Set() }, s.catalogue);
  let html = s.studio.themes.map(th => item(th.id, mats(th), themeName(th), th.id === id)).join("");
  if (ownPlan && D.themeOf(ownPlan, s.studio) === null) html += item("own", D.materials(ownPlan, s.catalogue), t("Your own colours"), id === null);
  list.innerHTML = html;
}

/** Name the colophon's line for the colourway shown. */
async function line() {
  const el = document.querySelector(".ways-foot .ways-now");
  if (el) el.textContent = t("Colourway: {name}").replace("{name}", (await current()).name);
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
  // on the studio the design is the editor's: it takes a chosen colourway as it takes a pasted link (its hashchange)
  if (/(^|\/)studio\.html$/.test(location.pathname)) {
    history.replaceState(null, "", "#" + next);
    dispatchEvent(new HashChangeEvent("hashchange"));
  }
  await D.use(next);
  await Promise.all([...document.querySelectorAll(".waylist")].map(fill));
  line();
}

const XICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg>';
/** A colourway dropdown: closes as every panel on the site does (its ×, Escape, a tap elsewhere; the focus back to its
 * button), and fills its list when it opens. */
function dropdown(d) {
  const sum = d.querySelector("summary"), menu = d.querySelector(".waymenu");
  const shut = () => { d.open = false; sum.focus({ preventScroll: true }); };
  menu.innerHTML = `<button type="button" class="xclose" aria-label="${esc(t("Close"))}">${XICON}</button>` +
    `<p class="ways-h">${esc(t("Colourway"))}</p><ul class="waylist"></ul><a class="ways-studio" href="studio.html">${esc(t("Mix your own in the studio"))}</a>`;
  menu.querySelector(".xclose").addEventListener("click", shut);
  menu.addEventListener("click", e => {
    const b = e.target.closest("button.cw-pick");
    if (b) choose(b.dataset.way).catch(() => {});
  });
  d.addEventListener("toggle", () => { if (d.open) fill(menu.querySelector(".waylist")).catch(() => {}); });
  document.addEventListener("pointerdown", e => { if (d.open && !d.contains(e.target)) d.open = false; });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && d.open) shut(); });
}
document.querySelectorAll(".site-nav details.ways").forEach(d => {
  d.querySelector("summary").setAttribute("aria-label", t("Colourway"));
  dropdown(d);
});
// the colophon's line (a phone's colourway, the bar having no room for it), named once the footer nears the screen (the
// names are the studio's data); and the colophon's licences, folded on a phone, open on a wider screen
const foot = document.querySelector(".site-foot .foot"), lic = foot && foot.querySelector(".lic");
if (lic) {
  const WIDE = matchMedia("(min-width: 641px)"), fold = () => { lic.open = WIDE.matches; };
  if (WIDE.addEventListener) WIDE.addEventListener("change", fold);
  fold();
}
if (foot) {
  (lic || foot).insertAdjacentHTML(lic ? "beforebegin" : "beforeend", `<details class="ways ways-foot"><summary>${CURRENT}` +
    `<span class="ways-now">${esc(t("Colourway"))}</span></summary><div class="waymenu"></div></details>`);
  dropdown(foot.querySelector(".ways-foot"));
  const named = () => line().catch(() => {});
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); named(); } }, { rootMargin: "400px" });
    io.observe(foot);
  } else named();
  addEventListener("xqdesign:change", named);
  addEventListener("storage", e => { if (!e.key || e.key === "xq-studio") named(); });
}

// --- the site's one toggle (.seg) as a radio group -----------------------------------------------------------------
// A .seg with role="radiogroup" whose buttons are role="radio" (aria-checked) moves its choice with the arrow keys, Home
// and End, as a radio group does, and only its chosen option is a tab stop. A page that handles a key itself (the
// studio's lists) keeps it: a key already handled is left alone.
const RADIO = '.seg[role="radiogroup"] [role="radio"]';
const radios = g => [...g.querySelectorAll('[role="radio"]')].filter(b => !b.disabled && b.getClientRects().length);
const rove = g => {
  const rs = radios(g), on = rs.find(b => b.getAttribute("aria-checked") === "true") || rs[0];
  for (const b of rs) b.tabIndex = b === on ? 0 : -1;
};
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
document.querySelectorAll('.seg[role="radiogroup"]').forEach(rove);
new MutationObserver(ms => {
  const gs = new Set(ms.map(m => m.target.closest && m.target.closest('.seg[role="radiogroup"]')).filter(Boolean));
  gs.forEach(rove);
}).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["aria-checked"] });
