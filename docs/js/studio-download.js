// The studio's download: the three print files made to the design on the page (docs/js/threemf.js).
// Each starts from the release's 3MF with project settings, which the site carries in print/ (the Pages workflow
// copies them from the release named in pyproject.toml), so a download is the released geometry with your colours in
// its three filament slots and your inscriptions left in or out, and, for a set of tops other than the released one, the
// pieces' tops swapped for that set's, made for print as the released ones were. Nothing leaves the browser.
// The kit's markup is the page's own (studio.html #studioDownload: each file, what it takes, its button); this only
// makes the file when its button is pressed.
import { rewrite3mf } from "./threemf.js?v=77474bd37e";

const ROOT = document.documentElement.dataset.root || "";
const T = window.XQ_T || {}, t = s => T[s] || s;
const box = document.getElementById("studioDownload");
const status = document.getElementById("dlStatus");
const FILES = [  // [file, the design's colours, threemf.js group]
  ["xiangqi-board", "board", "board"],
  ["xiangqi-pieces-red", "red", "pieces"],
  ["xiangqi-pieces-black", "black", "pieces"],
];
const cache = new Map();
// which file slot holds each of the studio's slots: the black pieces' file numbers its slots by colour (data/studio.json)
const slotsOf = fetch(`${ROOT}data/studio.json`).then(r => r.json()).then(d => d.file_slots);
// each Bambu line's filament id and profile (data/bambu-pla.json), for slots whose colour is a catalogue colour
const linesOf = fetch(`${ROOT}data/bambu-pla.json`).then(r => r.json()).then(d => d.line_info);

async function base(file) {
  if (!cache.has(file)) {
    cache.set(file, fetch(`${ROOT}print/${file}.3mf`).then(r => {
      if (!r.ok) throw new Error(r.status);
      return r.arrayBuffer();
    }));
  }
  return cache.get(file).catch(e => { cache.delete(file); throw e; });
}

async function make(button, [file, which, group]) {
  const label = button.querySelector(".t"), was = label.textContent;
  button.disabled = true;
  label.textContent = t("Making the file…");
  status.textContent = "";
  try {
    await window.XQStudio.ready;
    const d = window.XQStudio.design();
    const map = (await slotsOf)[which], lines = await linesOf, colours = {}, filaments = {};
    for (const role of [1, 2, 3]) {
      colours[map[role]] = d.colours[which][role];
      const name = d.names && d.names[which] && d.names[which][role];  // null for a custom colour
      if (name && lines[name.line]) filaments[map[role]] = lines[name.line];
    }
    // a set of tops other than the released one: the forms it puts on this side's pieces (js/tops.js)
    const tops = group === "pieces" && d.tops && d.tops !== "oldest" ? { set: d.tops, forms: await window.XQStudio.forms(which) } : null;
    const { bytes } = await rewrite3mf(await base(file), group, colours, d.features, filaments, tops);
    const url = URL.createObjectURL(new Blob([bytes], { type: "model/3mf" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `${file}-studio.3mf` });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    status.textContent = t("Saved:") + " " + `${file}-studio.3mf`;
  } catch (e) {
    status.textContent = t("The file couldn't be made here. The release's own files are on the Build page.");
  } finally {
    button.disabled = false;
    label.textContent = was;
  }
}

if (box && status && window.XQStudio) {
  box.querySelectorAll("button[data-i]").forEach(b => b.addEventListener("click", () => make(b, FILES[+b.dataset.i])));
}
