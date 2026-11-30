// The studio's download: the three print files made to the design on the page (docs/js/threemf.js).
// Each starts from the release's 3MF with project settings, which the site carries in print/ (the Pages workflow
// copies them from the release named in pyproject.toml), so a download is the released geometry with your colours in
// its three filament slots and your inscriptions left in or out. Nothing leaves the browser.
import { rewrite3mf } from "./threemf.js";

const ROOT = document.documentElement.dataset.root || "";
const T = window.XQ_T || {}, t = s => T[s] || s;
const box = document.getElementById("studioDownload");
const FILES = [  // [file, the design's colours, threemf.js group, label]
  ["xiangqi-board", "board", "board", "Board"],
  ["xiangqi-pieces-red", "red", "pieces", "Red pieces"],
  ["xiangqi-pieces-black", "black", "pieces", "Black pieces"],
];
const cache = new Map();
// which file slot holds each of the studio's slots: the black pieces' file numbers its slots by colour (data/studio.json)
const slotsOf = fetch(`${ROOT}data/studio.json`).then(r => r.json()).then(d => d.file_slots);
// each Bambu line's filament id and profile (data/bambu-pla.json), for slots whose colour is a catalogue colour
const linesOf = fetch(`${ROOT}data/bambu-pla.json`).then(r => r.json()).then(d => d.line_info);
const icon = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M10 3v10m-4-4 4 4 4-4M4 17h12"/></svg>';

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
  const status = box.querySelector(".dlstatus");
  const label = button.innerHTML;
  button.disabled = true;
  button.textContent = t("Making the file…");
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
    const { bytes } = await rewrite3mf(await base(file), group, colours, d.features, filaments);
    const url = URL.createObjectURL(new Blob([bytes], { type: "model/3mf" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `${file}-studio.3mf` });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    status.textContent = t("Saved:") + " " + `${file}-studio.3mf`;
  } catch (e) {
    status.textContent = t("The file couldn't be made here. The release's own files are on the Print page.");
  } finally {
    button.disabled = false;
    button.innerHTML = label;
  }
}

if (box && window.XQStudio) {
  box.innerHTML = `<h3 class="t">${t("Print your design")}</h3>` +
    `<p class="pnote">${t("Each file is the release's print file with your colours in its three filament slots and your inscriptions left in or out. Bambu Studio opens it as a project for another printer and offers to switch to your X2D; switch, and every part keeps its colour.")}</p>` +
    `<div class="dlbtns">${FILES.map((f, i) => `<button class="btn dark" type="button" data-i="${i}">${icon}<span>${t(f[3])}</span></button>`).join("")}</div>` +
    `<p class="dlstatus pnote" role="status" aria-live="polite"></p>`;
  box.querySelectorAll("button[data-i]").forEach(b => b.addEventListener("click", () => make(b, FILES[+b.dataset.i])));
}
