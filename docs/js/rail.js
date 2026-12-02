// The rail (site.css .rail): a long page's chapters, on the Learn and Build pages. The chapter in view is marked (its
// link aria-current, the position marks round it) and said (the xq:chapter event, which the bar's running head shows:
// js/bar.js). Where the rail is the compact index (under 1024 px, or a short screen) the running head is its button and
// the list opens as a sheet under the bar; a choice, Escape or a tap elsewhere closes it, Escape giving the keyboard
// back to the button. Plain links work without it.
(() => {
  for (const rail of document.querySelectorAll("nav.rail")) {
    const list = rail.querySelector(".rail-list"), links = [...list.querySelectorAll("a[href^='#']")];
    const TRIGGER = `[aria-controls="${list.id}"]`;
    let opener = null;
    const isOpen = () => rail.classList.contains("open");
    const open = (on, from) => {
      rail.classList.toggle("open", on);
      document.querySelectorAll(TRIGGER).forEach(b => b.setAttribute("aria-expanded", String(on)));
      if (from) opener = from;
    };
    const current = a => {
      if (!a || a.hasAttribute("aria-current")) return;
      links.forEach(x => x.toggleAttribute("aria-current", x === a));
      document.dispatchEvent(new CustomEvent("xq:chapter", { detail: { link: a } }));
    };
    if ("IntersectionObserver" in window) {
      const seen = new IntersectionObserver(es => es.forEach(en => {
        if (en.isIntersecting) current(links.find(a => a.hash === "#" + en.target.id));
      }), { rootMargin: "-40% 0px -55% 0px" });
      links.forEach(a => { const el = document.getElementById(a.hash.slice(1)); if (el) seen.observe(el); });
    }
    // the button: opened from the keyboard, the list takes the focus at the chapter in view
    document.addEventListener("click", e => {
      const b = e.target.closest(TRIGGER);
      if (!b) return;
      open(!isOpen(), b);
      if (isOpen() && e.detail === 0) (list.querySelector("a[aria-current]") || list.querySelector("a")).focus({ preventScroll: true });
    });
    rail.addEventListener("click", e => { if (e.target.closest(".rail-list a")) open(false); });
    addEventListener("keydown", e => { if (e.key === "Escape" && isOpen()) { open(false); if (opener) opener.focus(); } });
    addEventListener("pointerdown", e => { if (isOpen() && !rail.contains(e.target) && !e.target.closest(TRIGGER)) open(false); });
  }
})();
