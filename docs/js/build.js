// The Build pages (print.html, build-pauses.html, build-case.html: one chapter each, in Learn's pattern), what they
// share, and the first chapter's downloads. Nothing here loads for a reader with no design: design.js (and the
// remaking code after it) only once a design is kept in this browser (js/saved.js, the store's one reader, says so).
import { read, readerScript, readerSet } from "./saved.js?v=98dd680ec6";

const web = typeof document !== "undefined";
const T = (web && window.XQ_T) || {}, t = s => T[s] || s;  // see src/i18n.py
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// --- every picture of the set takes the reader's design: js/renders.js recolors a still as it nears the screen, a loop
// plays live in it, the drawings are in the page's colors. Until a picture has the design css/build.css shows it gray,
// never in the wrong colors; one still waiting after several seconds on screen (the renders can't run here, or were
// refused) is shown as it is, with a word saying so
const designed = () => document.documentElement.matches(".xq-saved:not(.xq-orig)");
const pendingOf = el => el.tagName === "IMG" ? !el.src.startsWith("blob:") : el.tagName === "VIDEO" ? !el.poster.startsWith("blob:") : !el.classList.contains("is-in");
if (web && "IntersectionObserver" in window) {
  const waits = new Map();
  const watch = new IntersectionObserver(es => es.forEach(({ target: el, isIntersecting: on }) => {
    clearTimeout(waits.get(el));
    if (!on || !designed() || !pendingOf(el)) return;
    waits.set(el, setTimeout(() => {
      if (!designed() || !pendingOf(el)) return;
      el.dataset.ownColours = "";
      const word = t("In the set's own colors"), loupe = el.closest(".loupe"), box = el.closest("figure, li");
      if (loupe) { if (!loupe.nextElementSibling?.classList.contains("own-c")) loupe.insertAdjacentHTML("afterend", `<span class="own-c under">${word}</span>`); }  // a loupe clips: its word sits under it
      else if (box && !box.querySelector(":scope > .own-c")) box.insertAdjacentHTML("beforeend", `<span class="own-c">${word}</span>`);
    }, 8000));
  }));
  document.querySelectorAll("main [data-render]:not(#gallery *)").forEach(el => watch.observe(el));
}

// --- the stand-ins: Blender's stills with a top in sight (data-stand), drawn again in the reader's set of tops by the live
// renderer (js/standins.js), for a reader whose design picks a set other than the oldest, and those with the board's
// face in sight (data-face) for one whose design picks a script other than mixed; for any other reader nothing more
// loads, and the stills stay
if (web && document.querySelector("[data-stand]")) {
  // each one's still as the page has it, before js/renders.js may recolor it: what a stand-in gives back
  document.querySelectorAll("[data-stand]").forEach(el => { if (!el.dataset.base) el.dataset.base = (el.tagName === "VIDEO" ? el.dataset.poster : el.getAttribute("src")) || ""; });
  // (one that can't load leaves every still as it is, never gray: css/build.css)
  const stand = () => import("./standins.js?v=22a84e75f1").catch(e => {
    console.warn("stand-ins", e);
    document.querySelectorAll("[data-stand]").forEach(el => { el.dataset.ownTops = ""; });
  });
  if (readerSet() !== "oldest") stand();
  else addEventListener("xqtops:change", function go(e) { if (e.detail && e.detail.set !== "oldest") { removeEventListener("xqtops:change", go); stand(); } });
  if (document.querySelector("[data-stand][data-face]")) {
    if (readerScript() !== "mixed") stand();
    else addEventListener("xqdesign:change", function words() { if (readerScript() !== "mixed") { removeEventListener("xqdesign:change", words); stand(); } });
  }
}

// --- the downloads (print.html, #dl). A design kept in this browser that makes files of its own (design.js
// ownFiles(): its colors, an inscription left off, another set of tops) gives every print's Download that design,
// remade here (js/remake.js, loaded only when one is asked for); otherwise each Download is the release's own file, as
// it is without this script. One switch above the prints chooses, and it is the site's own "Show the original"
// (localStorage "xq-original", design.js), so what the page shows and what it downloads never disagree. Each print says
// which it gives, in a word, beside the filaments it loads, slot by slot: three, or the piece test's, which holds both
// sides' pieces, one a filament the two sides use (design.js testSlots(); the release's file has three).

/** The prints a design remakes, by the release's file name: each one's key in js/remake.js FILES. */
export const REMADE = { "xiangqi-coupon.3mf": "coupon", "xiangqi-hinge-coupon.3mf": "hinge", "xiangqi-pieces-red.3mf": "red",
  "xiangqi-pieces-black.3mf": "black", "xiangqi-board.3mf": "board" };
// the studio's group whose colors each print takes (the hinge test is a piece of the board), as remake.js FILES has it
const GROUP = { hinge: "board" };

/** What a print's Download gives: "design" (remade here) when the reader has a design of their own and hasn't chosen the
 * original, and the print is one a design changes; else "original" (the release's own file, the link as it stands). */
export function gives(file, mine, original) {
  return mine && !original && Object.hasOwn(REMADE, file) ? "design" : "original";
}

const list = web && document.getElementById("dl");
const stored = () => read().text;  // js/saved.js, the one reader of the store
let mine = false, D = null;  // design.js, once a design is kept

// the filaments one print's file loads, slot by slot (the black pieces' file numbers its slots by color; the piece
// test's are the two sides' filaments, each once), as the site draws them (design.js material()); `colours` is a
// design's or a theme's {board, red, black}
export function slotsOf(which, colours, studio, testSlots) {
  if (which === "coupon") return testSlots(colours).order;
  const g = GROUP[which] || which, map = studio.file_slots[g];
  return [1, 2, 3].map(slot => colours[g][+Object.keys(map).find(role => map[role] === slot) - 1]);
}
function swatches(which, colours, data) {
  const byCode = new Map(data.catalogue.colours.map(e => [e.code, e]));
  return slotsOf(which, colours, data.studio, D.testSlots).map(c => `<i style="--c:${D.material(c, byCode).hex}"></i>`).join("");
}

function show(data) {
  const s = stored(), original = !!D.state.original;
  mine = !!s && D.ownFiles(s, data.studio, data.catalogue);
  let which = document.getElementById("dlWhich");
  if (!mine) {
    if (which) which.remove();
    list.querySelectorAll(".dl-as, .dl-said").forEach(e => e.remove());
    list.querySelectorAll(".sq-dl a[aria-describedby]").forEach(a => a.removeAttribute("aria-describedby"));
    return;
  }
  if (!which) {
    list.insertAdjacentHTML("beforebegin", `<div class="dl-which" id="dlWhich"><span class="dl-lbl" id="dlWhichL">${esc(t("Download"))}</span>` +
      `<div class="seg" role="radiogroup" aria-labelledby="dlWhichL"><button type="button" role="radio" data-as="design">${esc(t("Your design"))}</button>` +
      `<button type="button" role="radio" data-as="original">${esc(t("The original"))}</button></div></div>`);
    which = document.getElementById("dlWhich");
  }
  // a choice is the site's own toggle (design.js turns "xq-original" over and repaints): only the other option holds it
  which.querySelectorAll("[data-as]").forEach(b => {
    const on = (b.dataset.as === "original") === original;
    b.setAttribute("aria-checked", String(on));
    b.classList.toggle("xq-toggle", !on);
  });
  const design = D.parse(s, data.studio, data.catalogue), own = data.studio.themes[0];
  list.querySelectorAll("li[data-file]").forEach((li, i) => {
    const file = li.dataset.file, g = REMADE[file], yours = gives(file, mine, original) === "design";
    const row = li.querySelector(".sq-dl"), a = row && row.querySelector("a.btn");
    if (!a) return;
    let tag = row.querySelector(".dl-as");
    if (!tag) {
      row.insertAdjacentHTML("beforeend", `<span class="dl-as" id="dlAs${i}"><span class="dl-sw" aria-hidden="true"></span><span class="t"></span></span>` +
        `<span class="dl-said" role="status"></span>`);
      tag = row.querySelector(".dl-as");
      a.setAttribute("aria-describedby", tag.id);
    }
    tag.classList.toggle("yours", yours);
    tag.querySelector(".t").textContent = yours ? t("Your design") : t("The original");
    tag.querySelector(".dl-sw").innerHTML = g ? swatches(g, yours ? design.colours : own, data) : "";
  });
}

// a Download pressed while the design applies: its file made here and saved, or the release's own if it can't be
async function make(a, which) {
  const row = a.closest(".sq-dl"), said = row.querySelector(".dl-said"), label = a.querySelector(".t"), was = label.textContent;
  a.setAttribute("aria-disabled", "true");
  label.textContent = t("Making the file…");
  said.textContent = "";
  try {
    const { remake } = await import("./remake.js?v=44e2baab7c");
    const { bytes, name } = await remake(which, stored());
    const url = URL.createObjectURL(new Blob([bytes], { type: "model/3mf" }));
    const link = Object.assign(document.createElement("a"), { href: url, download: name });
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    // what the file needs in Bambu Studio, said once, when it's needed: it is a project made for another printer
    said.innerHTML = `<span>${esc(t("Saved:"))} ${esc(name)}</span><span>${esc(t("In Bambu Studio, accept the switch to your X2D, and every part keeps its color."))}</span>`;
  } catch (e) {
    said.textContent = t("Your file couldn't be made here, so this is the release's own.");
    location.href = a.href;
  } finally {
    a.removeAttribute("aria-disabled");
    label.textContent = was;
  }
}

if (list && stored()) {
  import("./design.js?v=d923e2393d").then(m => {
    D = m;
    D.start();
    const go = () => D.load().then(show, () => {});
    go();
    addEventListener("xqdesign:change", go);
  }).catch(() => {});
  list.addEventListener("click", e => {
    const a = e.target.closest(".sq-dl a.btn"), li = a && a.closest("li[data-file]");
    if (!li || !D || gives(li.dataset.file, mine, D.state.original) !== "design") return;
    e.preventDefault();
    if (a.getAttribute("aria-disabled") !== "true") make(a, REMADE[li.dataset.file]);
  });
}
